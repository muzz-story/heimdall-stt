"""허깅페이스 공개 데이터셋(parquet)을 사람이 만든 정답째 가져와요.

공개 데이터는 이미 발화 단위로 잘려 있고 정답도 있어요. 그래서 VAD 로 다시 자르지 않고
발화 하나를 클립 하나로, 정답은 확정(confirmed)으로 넣어요. 검수 화면에서 고칠 수는 있어요.

parquet 파일 하나를 원본 녹음 하나로 기록해요 (raw/<출처>/<녹음 id>.parquet). 그래서 같은 파일은
두 번 받지 않고, 클립의 start 는 0 · end 는 발화 길이예요.

열 이름은 데이터셋마다 달라요 (정답: text · sentence · transcription …, 화자: speaker_id ·
client_id …). 이름을 주지 않으면 흔한 이름을 차례로 찾고, 화자 열이 없으면 parquet 파일마다
화자 하나로 봐요 (공개 데이터는 화자로 나누는 dev · test 에 들어가지 않아요). 받기 전에 데이터셋
카드의 열 목록으로 먼저 확인해서, 맞지 않는 저장소는 내려받지 않아요.

받기 전에 디스크 공간을 어림해 보고 모자라면 시작하지 않아요 (파일마다 다시 봐요). 테스트처럼 일부만
필요하면 앞에서 N 개 파일만 가져와요. N 을 늘려 다시 하면 받은 파일은 건너뛰고 이어서 가져와요.
"""

import io
import json
import platform
import shutil
import tempfile
from collections.abc import Iterator
from dataclasses import dataclass
from fnmatch import fnmatch
from pathlib import Path
from typing import Final

import pyarrow.parquet as pq
import soundfile as sf
from huggingface_hub import HfApi, hf_hub_download
from huggingface_hub.hf_api import RepoFile

from heimdall.core.config import data_path
from heimdall.core.data import SAMPLE_RATE
from heimdall.core.i18n import t
from heimdall.data.ingest import MAX_CLIP_SECONDS, Labels, check_labels, decode
from heimdall.data.records import AudioFile, ClipRecord, add_audio, load_index
from heimdall.data.transcript import Cleaned, clean_transcript

AUDIO: Final = 'audio'
"""음성 열 (허깅페이스 Audio 형식이라 이름이 거의 같아요)."""

TEXT_NAMES: Final = (
	'text',
	'sentence',
	'transcription',
	'transcripts',
	'transcript',
	'normalized_text',
)
"""정답 열을 비우면 이 순서로 찾아요 (Zeroth · Common Voice · FLEURS 등)."""

SPEAKER_NAMES: Final = ('speaker_id', 'client_id', 'speaker')
"""화자 열을 비우면 이 순서로 찾아요. 없으면 parquet 파일마다 화자 하나로 봐요."""

NEED_FACTOR: Final = 4
"""받을 parquet 1바이트마다 디스크에 드는 어림이에요 (받은 parquet 그대로 + 16kHz wav 클립)."""
# 전화 음성은 parquet 72GB → wav 클립 185GB 였어요 (합쳐 3.6배). 넉넉히 4배로 봐요

RESERVE: Final = 10 * 1024**3
"""가져온 뒤에도 남겨 둘 디스크 (WSL · DB · 로그가 멈추지 않게)."""


@dataclass(frozen=True)
class Columns:
	"""읽을 열 이름이에요. 화자 열이 없으면 speaker 는 None 이에요."""

	text: str
	speaker: str | None


def pick_columns(repo: str, names: list[str], text: str = '', speaker: str = '') -> Columns:
	"""데이터셋 열 목록에서 정답 · 화자 열을 골라요.

	Args:
		repo: 데이터셋 이름 (안내에 써요).
		names: 데이터셋에 있는 열 이름.
		text: 정답 열 이름. 비우면 TEXT_NAMES 순서로 찾아요.
		speaker: 화자 열 이름. 비우면 SPEAKER_NAMES 순서로 찾고, 없으면 None.

	Returns:
		고른 열.

	Raises:
		ValueError: audio 열이 없거나, 준 열이 없거나, 정답 열을 찾지 못했을 때.
	"""
	found = ' · '.join(names)
	chosen = text or next((name for name in TEXT_NAMES if name in names), '')
	problem = ''
	if AUDIO not in names:
		problem = t('audio 열이 없어요', 'no audio column')
	elif not chosen:
		problem = t(
			'정답 열을 찾지 못했어요. "정답 열" 에 이름을 직접 넣어요',
			'no text column found. Enter its name in "Text column"',
		)
	elif chosen not in names:
		problem = t(f'정답 열 {chosen} 이 없어요', f'no text column {chosen}')
	elif speaker and speaker not in names:
		problem = t(f'화자 열 {speaker} 이 없어요', f'no speaker column {speaker}')
	if problem:
		raise ValueError(
			t(f'{repo}: {problem} (있는 열: {found})', f'{repo}: {problem} (columns: {found})')
		)
	return Columns(chosen, speaker or next((name for name in SPEAKER_NAMES if name in names), None))


def _card_columns(repo: str) -> list[str]:
	"""데이터셋 카드(dataset_info.features)에 적힌 열 이름이에요. 카드에 없으면 빈 목록이에요."""
	card = HfApi().dataset_info(repo).card_data
	info = card.get('dataset_info') if card else None
	configs = info if isinstance(info, list) else [info] if isinstance(info, dict) else []
	names = [
		feature['name']
		for config in configs
		for feature in config.get('features', [])
		if isinstance(feature, dict) and 'name' in feature
	]
	return list(dict.fromkeys(names))


def _rows(path: Path, columns: Columns) -> Iterator[dict]:
	"""parquet 파일을 조금씩 읽어 한 줄씩 돌려줘요. 파일 전체를 메모리에 올리지 않아요.

	Args:
		path: parquet 파일.
		columns: 읽을 정답 · 화자 열.

	Yields:
		{'audio': {'bytes': ...}, <정답 열>: ..., <화자 열>: ...} 한 줄.
	"""
	wanted = [AUDIO, columns.text, *([columns.speaker] if columns.speaker else [])]
	for batch in pq.ParquetFile(path).iter_batches(batch_size=64, columns=wanted):
		yield from batch.to_pylist()


def import_shard(
	path: Path, origin: str, digest: str, labels: Labels, columns: Columns, language: str = 'ko'
) -> dict[str, int]:
	"""받아 둔 parquet 파일 하나를 클립과 확정 정답으로 기록해요.

	한국어면 정답의 전사 표시(AI Hub 전사 규칙)를 clean_transcript 로 정리해요. 다른 언어는 괄호 안
	글자를 지우면 안 돼서 그대로 둬요. 30초가 넘거나 정리한 정답이
	빈 발화는 건너뛰고, 들리지 않은 구간이 있는 발화는 draft 로 넣어 학습에서 빼요.
	녹음과 클립은 한 번에 기록해요.

	Args:
		path: raw/<출처>/ 아래 parquet 파일.
		origin: 어디서 받았는지 (예: hf://kresnik/zeroth_korean/data/test-00000-of-00001.parquet).
		digest: 파일 sha256.
		labels: 클립에 붙일 정보 (화자는 데이터셋의 화자 번호를 써요).
		columns: 읽을 정답 · 화자 열. 화자 열이 없으면 이 파일을 화자 하나로 봐요.
		language: 데이터의 언어 코드.

	Returns:
		만든 클립 수 · 건너뛴 발화 수.
	"""
	audio_id = digest[:16]
	data_path('clips').mkdir(parents=True, exist_ok=True)
	records = []
	skipped = 0
	for number, row in enumerate(_rows(path, columns)):
		audio = decode(io.BytesIO(row['audio']['bytes']))
		seconds = len(audio) / SAMPLE_RATE
		text = row[columns.text] or ''
		answer = clean_transcript(text) if language == 'ko' else Cleaned(text.strip(), True)
		# Whisper 는 30초까지만 들어서, 넘는 발화는 정답 뒷부분을 들을 수 없어요
		if seconds > MAX_CLIP_SECONDS or not answer.text:
			skipped += 1
			continue
		clip = f'clips/{audio_id}-{number:05d}.wav'
		sf.write(data_path(clip), audio, SAMPLE_RATE, subtype='PCM_16')
		records.append(
			ClipRecord(
				clip=clip,
				text=answer.text,
				# 다른 출처의 화자 번호와 겹치지 않게 출처 id 를 앞에 붙여요
				speaker=f'{labels.source}-{row[columns.speaker] if columns.speaker else audio_id}',
				env=labels.env,
				source=labels.source,
				audio=audio_id,
				start=0.0,
				end=round(seconds, 3),
				status='confirmed' if answer.complete else 'draft',
			)
		)
	add_audio(
		AudioFile(
			id=audio_id,
			source=labels.source,
			origin=origin,
			sha256=digest,
			seconds=round(sum(r.end for r in records), 3),
			consent=labels.consent,
		),
		records,
	)
	return {'clips': len(records), 'skipped_rows': skipped}


def _shards(repo: str, split: str) -> list[RepoFile]:
	"""데이터셋 저장소에서 split 의 parquet 파일 목록을 찾아요.

	Args:
		repo: 데이터셋 이름 (예: kresnik/zeroth_korean).
		split: train · test 등.

	Returns:
		이름 순서대로 parquet 파일. 내용 해시(lfs.sha256)가 있는 파일만이에요.

	Raises:
		FileNotFoundError: 그 split 의 parquet 파일이 없을 때.
	"""
	tree = HfApi().list_repo_tree(repo, recursive=True, repo_type='dataset')
	files = [
		f
		for f in tree
		if isinstance(f, RepoFile) and f.lfs and fnmatch(f.path, f'*{split}-*.parquet')
	]
	if not files:
		raise FileNotFoundError(
			t(
				f'{repo} 에 {split} split 의 parquet 파일(열: audio · text · speaker_id)이 없어요. '
				'저장소 가져오기는 parquet 로 올린 사람 정답 데이터만 받아요. '
				'음성 파일 폴더로 올린 저장소는 받아서 폴더 가져오기 · 파일 올리기로 넣고 '
				'AI 초안을 만들어요',
				f'{repo} has no parquet files (columns audio, text, speaker_id) for split {split}. '
				'Repository import takes only human-labelled data uploaded as parquet. For '
				'repositories of audio folders, download them, import with folder import or '
				'uploads, and make AI drafts',
			)
		)
	return sorted(files, key=lambda f: f.path)


def _download(repo: str, file: RepoFile, raw: Path, text: str, speaker: str) -> Columns:
	"""parquet 파일 하나를 raw 로 받고 열을 골라요. 열이 맞지 않으면 받은 파일을 지워요.

	Args:
		repo: 데이터셋 이름.
		file: 받을 저장소 파일.
		raw: 둘 곳 (raw/<출처>/<녹음 id>.parquet).
		text: 정답 열 이름 (비우면 찾아요).
		speaker: 화자 열 이름 (비우면 찾아요).

	Returns:
		받은 파일에서 고른 열.

	Raises:
		ValueError: 받은 파일에 고른 열이 없을 때.
	"""
	with tempfile.TemporaryDirectory(dir=raw.parent) as temp:
		hf_hub_download(repo, file.path, repo_type='dataset', local_dir=temp)
		(Path(temp) / file.path).replace(raw)
	try:
		return pick_columns(repo, pq.read_schema(raw).names, text, speaker)
	except ValueError:
		raw.unlink()
		raise


WSL_HOST_DISK: Final = Path('/mnt/c')
"""WSL 디스크 파일(ext4.vhdx)이 커지는 Windows 드라이브예요."""


def free_bytes() -> int:
	"""데이터 폴더 디스크의 남은 바이트예요. WSL 이면 Windows C: 의 남은 공간과 작은 쪽이에요."""
	root = data_path('.')
	while not root.exists():
		# 처음이라 데이터 폴더가 아직 없으면, 만들어질 디스크(있는 윗 폴더)를 봐요
		root = root.parent
	free = shutil.disk_usage(root).free
	# WSL 안에서는 디스크가 1TB 로 보여도, 실제로는 C: 의 ext4.vhdx 가 커지다 C: 가 차요
	# shortcut: WSL 디스크가 C: 에 있다고 봐요. 다른 드라이브로 옮기면 그 드라이브를 보게 바꿔요
	if WSL_HOST_DISK.is_dir() and 'microsoft' in platform.release().lower():
		free = min(free, shutil.disk_usage(WSL_HOST_DISK).free)
	return free


def _gb(size: int) -> float:
	"""바이트를 GB(소수 한 자리)로 바꿔요."""
	return round(size / 1024**3, 1)


def _check_space(need: int) -> None:
	"""need 바이트를 쓰고도 RESERVE 가 남는지 봐요.

	Args:
		need: 쓸 바이트 어림.

	Raises:
		ValueError: 모자랄 때.
	"""
	free = free_bytes()
	if need + RESERVE > free:
		raise ValueError(
			t(
				f'디스크가 모자라요: 약 {_gb(need)}GB 가 필요하고 '
				f'{_gb(RESERVE)}GB 는 남겨 둬야 하는데 '
				f'남은 공간은 {_gb(free)}GB 예요. "가져올 파일 수" 를 줄여요',
				f'Not enough disk: about {_gb(need)}GB is needed and {_gb(RESERVE)}GB must '
				f'stay free, but only {_gb(free)}GB is left. Lower "Files to import"',
			)
		)


def plan_hub(repo: str, split: str, max_files: int = 0) -> dict[str, int]:
	"""받기 전에 보는 양이에요: 파일 수 · 크기 · 디스크에 드는 어림 · 남은 공간.

	Args:
		repo: 데이터셋 이름.
		split: train · test 등.
		max_files: 앞에서 이만큼만 (0 이면 전부).

	Returns:
		files · total_bytes (split 전체), chosen · already (고른 것 중 이미 받은 것),
		download_bytes · need_bytes (새로 받을 것), free_bytes · reserve_bytes.

	Raises:
		FileNotFoundError: 그 split 의 parquet 파일이 없을 때.
	"""
	files = _shards(repo, split)
	chosen = files[:max_files] if max_files else files
	seen = {audio.sha256 for audio in load_index()}
	download = sum(f.size for f in chosen if f.lfs and f.lfs.sha256 not in seen)
	return {
		'files': len(files),
		'total_bytes': sum(f.size for f in files),
		'chosen': len(chosen),
		'already': sum(1 for f in chosen if f.lfs and f.lfs.sha256 in seen),
		'download_bytes': download,
		'need_bytes': download * NEED_FACTOR,
		'free_bytes': free_bytes(),
		'reserve_bytes': RESERVE,
	}


def import_hub(
	repo: str,
	split: str,
	labels: Labels,
	text: str = '',
	speaker: str = '',
	max_files: int = 0,
	language: str = 'ko',
) -> dict[str, int]:
	"""허깅페이스 데이터셋의 split 하나를 받아서 정답째 가져와요. 이미 가져온 파일은 건너뛰어요.

	Args:
		repo: 데이터셋 이름 (예: kresnik/zeroth_korean).
		split: train · test 등.
		labels: 출처 id · 녹음 환경.
		text: 정답 열 이름. 비우면 흔한 이름(text · sentence · transcription …)을 찾아요.
		speaker: 화자 열 이름. 비우면 흔한 이름을 찾고, 없으면 파일마다 화자 하나.
		max_files: 앞에서 이만큼의 parquet 파일만 (0 이면 전부).
		language: 데이터의 언어 코드. ko 일 때만 AI Hub 전사 표시를 정리해요.

	Returns:
		가져온 파일 수 · 건너뛴 파일 수 · 만든 클립 수 · 건너뛴 발화 수.

	Raises:
		ValueError: 장부에 없는 출처이거나, 정답 · 화자 열이 없거나, 디스크가 모자랄 때.
		FileNotFoundError: 그 split 의 parquet 파일이 없을 때.
	"""
	check_labels(labels)
	card = _card_columns(repo)
	if card:
		# 수백 MB 를 받기 전에 카드의 열 목록으로 먼저 걸러요. 최종 확인은 받은 파일로 해요
		pick_columns(repo, card, text, speaker)
	seen = {audio.sha256 for audio in load_index()}
	files = _shards(repo, split)
	files = files[:max_files] if max_files else files
	_check_space(sum(f.size for f in files if f.lfs and f.lfs.sha256 not in seen) * NEED_FACTOR)
	folder = data_path('raw') / labels.source
	folder.mkdir(parents=True, exist_ok=True)
	result = {'imported': 0, 'skipped': 0, 'clips': 0, 'skipped_rows': 0}
	# 진행률 step 은 끝낸 파일 수예요 (AI 초안과 같아요). 0 을 먼저 내서 화면에 막대가 바로 보여요
	print(json.dumps({'step': 0, 'of': len(files)}), flush=True)
	for step, file in enumerate(files, 1):
		digest = file.lfs.sha256 if file.lfs else ''
		# 파일 하나가 수백 MB 라서, 받기 전에 저장소가 알려 주는 해시로 먼저 걸러요
		if digest in seen:
			result['skipped'] += 1
		else:
			# 가져오는 동안 다른 프로그램도 디스크를 써서, 파일마다 다시 봐요
			_check_space(file.size * NEED_FACTOR)
			raw = folder / f'{digest[:16]}.parquet'
			columns = _download(repo, file, raw, text, speaker)
			origin = f'hf://{repo}/{file.path}'
			counts = import_shard(raw, origin, digest, labels, columns, language)
			result['imported'] += 1
			result['clips'] += counts['clips']
			result['skipped_rows'] += counts['skipped_rows']
		print(json.dumps({'step': step, 'of': len(files), 'file': file.path}), flush=True)
	return result
