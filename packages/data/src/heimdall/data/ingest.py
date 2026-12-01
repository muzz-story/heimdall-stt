"""녹음 폴더를 가져와 16kHz 모노로 바꾸고, 말소리 구간(VAD)으로 30초 이하 클립으로 잘라요.

원본은 raw/<출처>/ 에 그대로 두고 고치지 않아요. 클립은 clips/<클립 id>.wav 에 생겨요.
"""

import hashlib
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO, Final

import av
import numpy as np
import soundfile as sf
from faster_whisper.vad import VadOptions, get_speech_timestamps

from heimdall.core.config import data_path
from heimdall.core.data import SAMPLE_RATE
from heimdall.data.records import AudioFile, ClipRecord, add_audio, load_index, load_sources

AUDIO_SUFFIXES: Final = frozenset(
	{'.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.webm', '.mp4', '.wma'}
)
"""가져올 음성 파일 확장자. 이 밖의 파일은 건너뛰어요."""

MAX_CLIP_SECONDS: Final = 30.0
"""클립 최대 길이(초). Whisper 가 한 번에 듣는 길이예요."""

VAD: Final = VadOptions(
	min_silence_duration_ms=500,
	speech_pad_ms=200,
	max_speech_duration_s=MAX_CLIP_SECONDS,
)
"""말소리 구간 찾기 설정. 0.5초 넘게 조용하면 구간을 나누고, 앞뒤로 0.2초씩 여유를 둬요."""

SILENCE_SECONDS: Final = (3.0, 10.0)
"""말 없음 클립 길이 범위(초) (최소, 최대). 이보다 짧은 쉼에서는 만들지 않아요."""


def group_spans(spans: list[tuple[int, int]], limit: int) -> list[tuple[int, int]]:
	"""이어지는 말소리 구간을 limit 샘플을 넘지 않는 만큼씩 하나로 묶어요.

	짧은 클립이 너무 많으면 문맥이 끊겨서, 30초를 채울 때까지 붙여요. 사이 쉼도 클립에 남아요.

	Args:
		spans: 시간 순서대로 (시작, 끝) 샘플 위치. 하나하나는 limit 이하예요.
		limit: 묶은 구간 하나의 최대 샘플 수.

	Returns:
		묶은 (시작, 끝) 샘플 위치.
	"""
	groups: list[tuple[int, int]] = []
	for start, end in spans:
		if groups and end - groups[-1][0] <= limit:
			groups[-1] = (groups[-1][0], end)
		else:
			groups.append((start, end))
	return groups


def find_clips(audio: np.ndarray) -> list[tuple[int, int]]:
	"""음성에서 클립으로 자를 (시작, 끝) 샘플 위치를 찾아요.

	Args:
		audio: 16kHz 모노 음성.

	Returns:
		30초 이하 클립 위치. 말소리가 없으면 빈 목록이에요.
	"""
	spans = [(span['start'], span['end']) for span in get_speech_timestamps(audio, VAD)]
	return group_spans(spans, int(MAX_CLIP_SECONDS * SAMPLE_RATE))


def decode(path: Path | BinaryIO) -> np.ndarray:
	"""어떤 형식의 음성이든 16kHz 모노 float32 로 풀어요.

	Args:
		path: 음성 파일이나 그 내용 (wav · mp3 · m4a 등 ffmpeg 가 읽는 형식).

	Returns:
		[-1, 1] 범위의 16kHz 모노 음성.
	"""
	# faster_whisper.decode_audio 는 PyAV 19 에서 없어진 인자를 넘겨서 깨져요
	resampler = av.AudioResampler(format='s16', layout='mono', rate=SAMPLE_RATE)
	with av.open(path, mode='r') as container:
		frames = [
			out.to_ndarray()
			for frame in container.decode(audio=0)
			for out in resampler.resample(frame)
		]
	# 리샘플러 안에 남은 마지막 조각까지 꺼내요
	frames += [out.to_ndarray() for out in resampler.resample(None)]
	return (np.concatenate(frames, axis=1).reshape(-1) / 32768).astype(np.float32)


def find_silences(clips: list[tuple[int, int]], length: int) -> list[tuple[int, int]]:
	"""클립 사이의 긴 쉼에서 "말 없음" 클립을 조금 골라요.

	말이 없는 구간에서 글자를 지어내는(환각) 버릇을 줄이려고 학습에 조금 섞어요.
	말소리 클립 10개에 하나꼴로, 긴 쉼부터 골라요.

	Args:
		clips: 시간 순서대로 말소리 클립 (시작, 끝) 샘플 위치.
		length: 녹음 전체 샘플 수.

	Returns:
		시간 순서대로 말 없음 클립 위치. 각각 SILENCE_SECONDS 범위 안이에요.
	"""
	shortest, longest = (int(s * SAMPLE_RATE) for s in SILENCE_SECONDS)
	# 말소리 바로 옆은 숨소리 · 말끝이 남아 있을 수 있어서 0.5초씩 떼요
	margin = SAMPLE_RATE // 2
	edges = [0, *(edge for clip in clips for edge in clip), length]
	gaps = [
		(start + margin, min(end - margin, start + margin + longest))
		for start, end in zip(edges[::2], edges[1::2], strict=True)
		if end - start - 2 * margin >= shortest
	]
	gaps.sort(key=lambda gap: gap[0] - gap[1])
	return sorted(gaps[: max(1, len(clips) // 10)])


def _file_sha256(path: Path) -> str:
	"""파일 내용의 sha256 을 구해요.

	Args:
		path: 파일 경로.

	Returns:
		16진수 해시.
	"""
	with path.open('rb') as file:
		return hashlib.file_digest(file, 'sha256').hexdigest()


@dataclass(frozen=True)
class Labels:
	"""한 번에 가져오는 녹음들에 같이 붙일 정보.

	Attributes:
		source: 출처 id.
		speaker: 화자 id. 비면 녹음 id 를 써서 평가셋을 녹음 단위로라도 나눠요.
		env: 녹음 환경 (예: meeting, phone).
		consent: 녹음된 사람 모두가 연구용 사용에 동의했는지.
	"""

	source: str
	speaker: str = ''
	env: str = ''
	consent: bool = False


def _cut(audio: np.ndarray, audio_id: str, labels: Labels) -> list[ClipRecord]:
	"""녹음을 말소리 클립과 말 없음 클립으로 잘라 wav 로 쓰고 기록을 만들어요.

	Args:
		audio: 16kHz 모노 음성.
		audio_id: 녹음 id.
		labels: 클립에 붙일 정보.

	Returns:
		시간 순서대로 클립 기록. 말 없음 클립은 정답이 빈 draft 라 사람이 확인만 하면 돼요.
	"""
	speech = find_clips(audio)
	spans = [(span, False) for span in speech]
	spans += [(span, True) for span in find_silences(speech, len(audio))]
	data_path('clips').mkdir(parents=True, exist_ok=True)
	records = []
	for number, ((start, end), silent) in enumerate(sorted(spans)):
		clip = f'clips/{audio_id}-{number:04d}.wav'
		sf.write(data_path(clip), audio[start:end], SAMPLE_RATE, subtype='PCM_16')
		records.append(
			ClipRecord(
				clip=clip,
				text='',
				speaker=labels.speaker or audio_id,
				env=labels.env,
				source=labels.source,
				audio=audio_id,
				start=round(start / SAMPLE_RATE, 3),
				end=round(end / SAMPLE_RATE, 3),
				status='draft' if silent else 'new',
				flags=['silence'] if silent else [],
			)
		)
	return records


def import_file(path: Path, digest: str, labels: Labels) -> int:
	"""녹음 하나를 원본 폴더로 복사하고 클립으로 잘라 기록해요.

	녹음과 클립은 한 번에 기록해서, 중간에 멈추면 다시 실행할 때 처음부터 해요.

	Args:
		path: 가져올 녹음 파일.
		digest: 파일 sha256.
		labels: 클립에 붙일 정보.

	Returns:
		만든 클립 수.
	"""
	audio_id = digest[:16]
	raw = data_path('raw') / labels.source / f'{audio_id}{path.suffix.lower()}'
	raw.parent.mkdir(parents=True, exist_ok=True)
	shutil.copyfile(path, raw)
	audio = decode(raw)
	records = _cut(audio, audio_id, labels)
	add_audio(
		AudioFile(
			id=audio_id,
			source=labels.source,
			origin=str(path),
			sha256=digest,
			seconds=len(audio) / SAMPLE_RATE,
			consent=labels.consent,
		),
		records,
	)
	return len(records)


def check_labels(labels: Labels) -> None:
	"""출처가 장부에 있는지, 직접 녹음이면 동의를 받았는지 확인해요.

	Args:
		labels: 확인할 정보.

	Raises:
		ValueError: 장부에 없는 출처이거나, 직접 녹음인데 동의 표시가 없을 때.
	"""
	sources = load_sources()
	# 라이선스를 모르는 데이터가 섞이면 나중에 공개 · 업로드 때 골라낼 수 없어서 먼저 막아요
	if labels.source not in sources:
		raise ValueError(
			f'출처 장부에 {labels.source} 가 없어요. sources.yaml 에 적고 '
			'heimdall-data load-files 로 '
			'넣거나, 스튜디오에서 출처를 더해 주세요'
		)
	# 남의 목소리는 동의 없이 모으면 안 돼서, 직접 녹음은 동의했다고 밝혀야 가져와요
	if sources[labels.source].kind == 'own' and not labels.consent:
		raise ValueError(
			'직접 녹음(own)이에요. 녹음된 사람 모두 연구용 사용에 동의했다면 '
			'--consent 를 붙여 주세요'
		)


def import_folder(folder: Path, labels: Labels) -> dict[str, int]:
	"""폴더 안(하위 폴더 포함)의 녹음을 모두 가져와요. 이미 가져온 파일은 건너뛰어요.

	Args:
		folder: 녹음 폴더.
		labels: 이 폴더 녹음에 같이 붙일 정보.

	Returns:
		가져온 녹음 수 · 건너뛴 녹음 수 · 만든 클립 수.

	Raises:
		ValueError: 장부에 없는 출처이거나, 직접 녹음인데 동의 표시가 없을 때.
		FileNotFoundError: 폴더에 음성 파일이 없을 때.
	"""
	check_labels(labels)
	files = sorted(path for path in folder.rglob('*') if path.suffix.lower() in AUDIO_SUFFIXES)
	if not files:
		raise FileNotFoundError(f'{folder} 에 음성 파일이 없어요')
	seen = {audio.sha256 for audio in load_index()}
	result = {'imported': 0, 'skipped': 0, 'clips': 0}
	for path in files:
		digest = _file_sha256(path)
		if digest in seen:
			result['skipped'] += 1
			continue
		seen.add(digest)
		result['clips'] += import_file(path, digest, labels)
		result['imported'] += 1
	return result
