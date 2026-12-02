"""사람이 확정한 클립으로 평가셋 · 데이터셋 버전을 만들어요.

한 번 만든 버전 폴더는 읽기 전용으로 잠그고, 같은 이름으로 다시 만들지 않아요.

- evalsets/<이름>/{dev,test}.jsonl: 화자 단위로 나눈 평가셋. 직접 녹음(own)만 들어가요.
- evalsets/<이름>/general.jsonl: 일반 성능 체크셋 (공개 데이터 등, 학습 뒤 망각 확인).
- evalsets/<이름>/longform.jsonl: 긴 파일 체크셋 (30분 이상 녹음 통째로, 반복 · 환각 확인).
- datasets/<이름>/manifest.jsonl: 학습 데이터. 평가셋의 화자 · 녹음은 모두 빠져요.
"""

import json
import random
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

import soundfile as sf

from heimdall.core.config import data_path
from heimdall.core.data import SAMPLE_RATE
from heimdall.core.i18n import t
from heimdall.data.ingest import decode
from heimdall.data.records import (
	DONE,
	AudioFile,
	ClipRecord,
	Source,
	all_records,
	load_index,
	load_sources,
	write_manifest,
)


def pick_speakers(
	seconds: dict[str, float], test_ratio: float, dev_ratio: float, seed: int
) -> tuple[list[str], list[str]]:
	"""화자를 섞어서 test · dev 가 전체 길이의 정한 비율을 채울 때까지 화자를 통째로 넣어요.

	Args:
		seconds: 화자 → 확정 클립 길이 합(초).
		test_ratio: test 에 넣을 길이 비율.
		dev_ratio: dev 에 넣을 길이 비율.
		seed: 화자를 섞는 난수 시드.

	Returns:
		(test 화자, dev 화자). 나머지 화자는 학습에 써요.

	Raises:
		ValueError: 화자가 적어서 test · dev · 학습이 모두 한 명 이상이 되지 않을 때.
	"""
	speakers = sorted(seconds)
	random.Random(seed).shuffle(speakers)
	total = sum(seconds.values())
	test: list[str] = []
	dev: list[str] = []
	test_seconds = dev_seconds = 0.0
	for speaker in speakers:
		if test_seconds < test_ratio * total:
			test.append(speaker)
			test_seconds += seconds[speaker]
		elif dev_seconds < dev_ratio * total:
			dev.append(speaker)
			dev_seconds += seconds[speaker]
	if not test or not dev or len(test) + len(dev) == len(speakers):
		raise ValueError(
			t(
				f'화자가 {len(speakers)}명이라 test · dev · 학습으로 나눌 수 없어요. '
				'화자(녹음)를 더 모으거나 비율을 줄여 주세요',
				f"With {len(speakers)} speakers it can't be split into test, dev and training. "
				'Collect more speakers (recordings) or lower the ratio',
			)
		)
	return test, dev


def _new_version(kind: str, name: str) -> Path:
	"""새 버전 폴더를 만들어요.

	Args:
		kind: datasets 또는 evalsets.
		name: 버전 이름 (예: eval-v1).

	Returns:
		만든 폴더.

	Raises:
		FileExistsError: 같은 이름의 버전이 이미 있을 때.
	"""
	folder = data_path(kind) / name
	# 버전은 실험이 참조하는 불변 기록이라, 고치려면 새 이름으로 만들어요
	if folder.exists():
		raise FileExistsError(f'{folder} 가 이미 있어요. 버전은 고치지 않고 새 이름으로 만들어요')
	folder.mkdir(parents=True)
	return folder


def _lock(folder: Path) -> None:
	"""버전 폴더 안의 파일을 읽기 전용으로 바꿔요.

	Args:
		folder: 잠글 폴더.
	"""
	for path in folder.rglob('*'):
		if path.is_file():
			path.chmod(0o444)


def _summary(records: list[ClipRecord]) -> dict[str, object]:
	"""클립 묶음의 클립 수 · 2차 검수 수 · 길이 · 화자 · 녹음을 정리해요.

	Args:
		records: 클립 기록.

	Returns:
		info.json 에 적을 요약.
	"""
	return {
		'clips': len(records),
		'reviewed': sum(r.status == 'reviewed' for r in records),
		'hours': round(sum(r.end - r.start for r in records) / 3600, 3),
		'speakers': sorted({r.speaker for r in records}),
		'audio': sorted({r.audio for r in records}),
	}


def _write_info(folder: Path, info: dict[str, object]) -> None:
	"""버전 정보(info.json)를 써요.

	Args:
		folder: 버전 폴더.
		info: 적을 내용. 만든 시각은 여기서 더해요.
	"""
	info = {'created': datetime.now(UTC).isoformat(), **info}
	text = json.dumps(info, ensure_ascii=False, indent=2)
	(folder / 'info.json').write_text(text + '\n', encoding='utf-8')


def _long_audio(
	everything: list[ClipRecord], sources: dict[str, Source], minutes: float
) -> list[AudioFile]:
	"""길이가 minutes 이상이고 클립을 다 확정한 직접 녹음을 골라요.

	Args:
		everything: 모든 클립 기록 (상태 상관없이).
		sources: 출처 장부.
		minutes: 긴 파일로 볼 최소 길이(분).

	Returns:
		긴 파일 체크셋에 넣을 녹음.
	"""
	picked = []
	for audio in load_index():
		clips = [r for r in everything if r.audio == audio.id]
		long_own = sources[audio.source].kind == 'own' and audio.seconds >= minutes * 60
		# 한 클립이라도 확정 전이면 이어 붙인 정답에 구멍이 생겨서 빼요
		if not long_own or not clips or any(r.status not in DONE for r in clips):
			continue
		picked.append(audio)
	return picked


def _write_longform(folder: Path, audio: AudioFile, clips: list[ClipRecord]) -> ClipRecord:
	"""녹음 하나를 통째로 16kHz wav 로 쓰고 manifest 한 줄을 만들어요.

	Args:
		folder: 평가셋 폴더.
		audio: 원본 녹음.
		clips: 그 녹음의 확정 클립 (시간 순서).

	Returns:
		긴 파일 한 줄.
	"""
	(raw,) = data_path('raw').glob(f'{audio.source}/{audio.id}.*')
	wav = folder / 'longform' / f'{audio.id}.wav'
	wav.parent.mkdir(exist_ok=True)
	sf.write(wav, decode(raw), SAMPLE_RATE, subtype='PCM_16')
	first = clips[0]
	return ClipRecord(
		clip=str(wav.relative_to(data_path(''))),
		text=' '.join(r.text for r in clips if r.text),
		speaker=first.speaker,
		env=first.env,
		source=audio.source,
		audio=audio.id,
		start=0,
		end=audio.seconds,
		status='confirmed',
	)


def _speaker_splits(
	records: list[ClipRecord], test_ratio: float, dev_ratio: float, seed: int
) -> dict[str, list[ClipRecord]]:
	"""직접 녹음 클립을 화자 단위로 test · dev 로 나눠요.

	Args:
		records: 나눌 직접 녹음 확정 클립.
		test_ratio: test 에 넣을 길이 비율.
		dev_ratio: dev 에 넣을 길이 비율.
		seed: 화자를 섞는 난수 시드.

	Returns:
		split 이름 → 클립.
	"""
	seconds: dict[str, float] = defaultdict(float)
	for record in records:
		seconds[record.speaker] += record.end - record.start
	test_speakers, dev_speakers = pick_speakers(seconds, test_ratio, dev_ratio, seed)
	return {
		'test': [r for r in records if r.speaker in test_speakers],
		'dev': [r for r in records if r.speaker in dev_speakers],
	}


def _plan(
	test_ratio: float,
	dev_ratio: float,
	seed: int,
	general: tuple[str, ...],
	longform_minutes: float,
) -> tuple[dict[str, list[ClipRecord]], list[AudioFile], list[ClipRecord]]:
	"""확정 클립을 dev · test · 일반 체크셋으로 나눠 봐요. 파일은 쓰지 않아요.

	긴 파일로 쓸 녹음은 dev · test 에서 빼요. 같은 녹음이 두 번 채점되지 않게 해요.

	Returns:
		split → 클립 (test · dev · general), 긴 파일 체크셋 녹음, 모든 확정 클립.

	Raises:
		ValueError: 화자가 적어서 나눌 수 없거나, 직접 녹음을 일반 체크셋 출처로 줬을 때.
	"""
	sources = load_sources()
	own_general = [source for source in general if sources[source].kind == 'own']
	if own_general:
		raise ValueError(
			t(
				f'일반 체크셋은 직접 녹음이 아닌 출처로 만들어요: {own_general}',
				f'The general check set uses sources that are not own recordings: {own_general}',
			)
		)
	everything = all_records()
	records = [r for r in everything if r.status in DONE]
	long_audio = _long_audio(everything, sources, longform_minutes)
	long_ids = {audio.id for audio in long_audio}
	# TTS · 외부 데이터는 실제 사용 환경을 대표하지 않아서 dev · test 에 넣지 않아요
	own = [r for r in records if sources[r.source].kind == 'own' and r.audio not in long_ids]
	splits = _speaker_splits(own, test_ratio, dev_ratio, seed)
	splits['general'] = [r for r in records if r.source in general]
	return splits, long_audio, records


def preview_evalset(
	test_ratio: float = 0.1,
	dev_ratio: float = 0.1,
	seed: int = 0,
	general: tuple[str, ...] = (),
	longform_minutes: float = 30,
) -> dict[str, dict[str, object]]:
	"""평가셋을 만들면 어떻게 나뉠지 미리 봐요 (만들지 않아요). 학습은 build_dataset 규칙이에요.

	Returns:
		split(test · dev · general · train) 마다 클립 수 · 시간 · 화자 수 · 녹음 환경별 클립 수,
		긴 파일 체크셋 녹음 수.

	Raises:
		ValueError: 화자가 적어서 나눌 수 없거나, 직접 녹음을 일반 체크셋 출처로 줬을 때.
	"""
	splits, long_audio, records = _plan(test_ratio, dev_ratio, seed, general, longform_minutes)
	speakers = {r.speaker for split in ('dev', 'test') for r in splits[split]}
	held = {r.audio for rows in splits.values() for r in rows} | {a.id for a in long_audio}
	splits['train'] = [r for r in records if r.speaker not in speakers and r.audio not in held]
	preview: dict[str, dict[str, object]] = {}
	for split, rows in splits.items():
		envs: dict[str, int] = defaultdict(int)
		for r in rows:
			envs[r.env] += 1
		preview[split] = {
			'clips': len(rows),
			'hours': round(sum(r.end - r.start for r in rows) / 3600, 3),
			'speakers': len({r.speaker for r in rows}),
			'envs': dict(envs),
		}
	preview['longform'] = {'audio': len(long_audio)}
	return preview


def build_evalset(
	name: str,
	test_ratio: float = 0.1,
	dev_ratio: float = 0.1,
	seed: int = 0,
	general: tuple[str, ...] = (),
	longform_minutes: float = 30,
) -> dict[str, object]:
	"""확정 클립으로 평가셋(dev · test + 체크셋)을 만들고 잠가요.

	Args:
		name: 평가셋 이름 (예: eval-v1).
		test_ratio: test 에 넣을 길이 비율.
		dev_ratio: dev 에 넣을 길이 비율.
		seed: 화자를 섞는 난수 시드.
		general: 일반 성능 체크셋으로 쓸 출처 id. 비면 만들지 않아요.
		longform_minutes: 긴 파일 체크셋에 넣을 최소 녹음 길이(분).

	Returns:
		split 마다 요약.

	Raises:
		ValueError: 화자가 적어서 나눌 수 없거나, 직접 녹음을 일반 체크셋 출처로 줬을 때.
		FileExistsError: 같은 이름의 평가셋이 이미 있을 때.
	"""
	# 폴더를 만들기 전에 나눠 봐서, 화자가 모자라 실패해도 빈 버전 폴더가 남지 않아요
	splits, long_audio, records = _plan(test_ratio, dev_ratio, seed, general, longform_minutes)
	folder = _new_version('evalsets', name)
	splits['longform'] = [
		_write_longform(folder, audio, [r for r in records if r.audio == audio.id])
		for audio in long_audio
	]
	for split, rows in splits.items():
		if rows or split in ('dev', 'test'):
			write_manifest(folder / f'{split}.jsonl', rows)
	info: dict[str, object] = {split: _summary(rows) for split, rows in splits.items()}
	_write_info(folder, {'seed': seed, 'general_sources': list(general), **info})
	_lock(folder)
	return info


def build_dataset(name: str, evalset: str) -> dict[str, object]:
	"""평가셋의 화자 · 녹음을 뺀 확정 클립으로 학습 데이터셋을 만들고 잠가요.

	dev · test 화자는 목소리째 빼고, 체크셋(일반 · 긴 파일)은 그 녹음만 빼요.

	Args:
		name: 데이터셋 이름 (예: data-v1).
		evalset: 빼야 할 평가셋 이름.

	Returns:
		데이터셋 요약.

	Raises:
		FileNotFoundError: 평가셋이 없을 때.
		FileExistsError: 같은 이름의 데이터셋이 이미 있을 때.
		ValueError: 넣을 확정 클립이 없을 때.
	"""
	held = json.loads((data_path('evalsets') / evalset / 'info.json').read_text(encoding='utf-8'))
	speakers = {s for split in ('dev', 'test') for s in held[split]['speakers']}
	audio = {a for split in ('dev', 'test', 'general', 'longform') for a in held[split]['audio']}
	# 평가 화자의 목소리나 같은 녹음이 학습에 들어가면 점수가 실제보다 좋게 나와요
	records = [
		r
		for r in all_records()
		if r.status in DONE and r.speaker not in speakers and r.audio not in audio
	]
	if not records:
		raise ValueError('학습에 넣을 확정 클립이 없어요')
	folder = _new_version('datasets', name)
	write_manifest(folder / 'manifest.jsonl', records)
	info = {'evalset': evalset, **_summary(records)}
	_write_info(folder, info)
	_lock(folder)
	return info
