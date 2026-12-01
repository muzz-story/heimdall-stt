"""허깅페이스 데이터셋 가져오기 테스트 (내려받기는 가짜로 바꿔요)."""

import io
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import pytest
import soundfile as sf

from heimdall.core.data import SAMPLE_RATE
from heimdall.data.hub import NEED_FACTOR, RESERVE, Columns, import_hub, pick_columns, plan_hub
from heimdall.data.ingest import Labels
from heimdall.data.records import all_records, load_index

PUB = Labels('pub-set', env='read')
"""공개 데이터 출처 정보."""


def _flac(seconds: float) -> bytes:
	"""잡음으로 된 flac 음성 내용을 만들어요.

	Args:
		seconds: 길이(초).

	Returns:
		flac 파일 내용.
	"""
	buffer = io.BytesIO()
	audio = np.random.default_rng(0).normal(0, 0.1, int(seconds * SAMPLE_RATE))
	sf.write(buffer, audio.astype(np.float32), SAMPLE_RATE, format='FLAC')
	return buffer.getvalue()


def _write_shard(path: Path) -> None:
	"""발화 4개짜리 parquet 을 써요: 정상 2개, 30초 넘는 것 1개, 정답이 빈 것 1개.

	Args:
		path: 쓸 경로.
	"""
	path.parent.mkdir(parents=True, exist_ok=True)
	rows = [
		(1.0, '안녕하세요', 7),
		(2.0, ' 반갑습니다 ', 8),
		(31.0, '너무 길어요', 7),
		(1.0, '', 8),
	]
	table = pa.table(
		{
			'audio': [{'bytes': _flac(s), 'path': f'{i}.flac'} for i, (s, _, _) in enumerate(rows)],
			'text': [text for _, text, _ in rows],
			'speaker_id': [speaker for _, _, speaker in rows],
		}
	)
	pq.write_table(table, path)


@pytest.fixture
def fake_hub(monkeypatch: pytest.MonkeyPatch) -> list[str]:
	"""저장소에 parquet 하나가 있는 것처럼 바꾸고, 내려받은 파일 이름을 모아요.

	Args:
		monkeypatch: 함수를 바꿀 pytest 도구.

	Returns:
		내려받은 파일 이름 목록 (호출될 때마다 늘어나요).
	"""
	downloads: list[str] = []
	lfs = SimpleNamespace(sha256='ab' * 32)
	shard = SimpleNamespace(path='data/test-00000-of-00001.parquet', lfs=lfs, size=1000)

	def download(repo: str, filename: str, repo_type: str, local_dir: str) -> str:
		downloads.append(filename)
		_write_shard(Path(local_dir) / filename)
		return str(Path(local_dir) / filename)

	monkeypatch.setattr('heimdall.data.hub._shards', lambda repo, split: [shard])
	monkeypatch.setattr('heimdall.data.hub.hf_hub_download', download)
	# 카드에 열 목록이 없는 저장소처럼 (받은 파일로만 확인해요)
	monkeypatch.setattr('heimdall.data.hub._card_columns', lambda repo: [])
	monkeypatch.setattr('heimdall.data.hub.free_bytes', lambda: 100 * 1024**3)
	return downloads


def test_import_hub_keeps_answers_as_confirmed(data_root: Path, fake_hub: list[str]) -> None:
	"""정답째 확정으로 넣고, 30초 넘거나 정답이 빈 발화는 빼요. 다시 하면 받지도 않아요."""
	assert import_hub('kresnik/zeroth_korean', 'test', PUB) == {
		'imported': 1,
		'skipped': 0,
		'clips': 2,
		'skipped_rows': 2,
	}
	records = all_records()
	assert [(r.text, r.speaker, r.status) for r in records] == [
		('안녕하세요', 'pub-set-7', 'confirmed'),
		('반갑습니다', 'pub-set-8', 'confirmed'),
	]
	assert sf.info(data_root / records[1].clip).duration == pytest.approx(2.0)
	assert (data_root / 'raw' / 'pub-set' / f'{"ab" * 8}.parquet').exists()
	assert load_index()[0].origin == 'hf://kresnik/zeroth_korean/data/test-00000-of-00001.parquet'

	assert import_hub('kresnik/zeroth_korean', 'test', PUB)['skipped'] == 1
	assert len(fake_hub) == 1


def test_pick_columns_finds_common_names_or_uses_the_given_ones() -> None:
	"""정답 · 화자 열은 흔한 이름을 찾고, 준 이름이 있으면 그걸 써요. 화자 열은 없어도 돼요."""
	assert pick_columns('r', ['audio', 'text', 'speaker_id']) == Columns('text', 'speaker_id')
	assert pick_columns('r', ['audio', 'sentence', 'client_id']) == Columns('sentence', 'client_id')
	assert pick_columns('r', ['audio', 'transcripts']) == Columns('transcripts', None)
	assert pick_columns('r', ['audio', 'raw', 'text'], 'raw', '') == Columns('raw', None)
	for names, given, problem in [
		(['wav', 'text'], ('', ''), 'audio 열이 없어요'),
		(['audio', 'label'], ('', ''), '정답 열을 찾지 못했어요'),
		(['audio', 'text'], ('script', ''), '정답 열 script 이 없어요'),
		(['audio', 'text'], ('', 'spk'), '화자 열 spk 이 없어요'),
	]:
		with pytest.raises(ValueError, match=problem):
			pick_columns('r', names, *given)


def _write_phone(path: Path) -> None:
	"""정답 열이 transcripts 이고 화자 열이 없고, 정답에 AI Hub 전사 표시가 있는 parquet 을 써요."""
	path.parent.mkdir(parents=True, exist_ok=True)
	answers = ['n/ 네 (6층)/(육 층)', '(()) 뭐라고요', 'o/']
	audio = [{'bytes': _flac(1.0)} for _ in answers]
	pq.write_table(pa.table({'audio': audio, 'transcripts': answers}), path)


def test_import_hub_reads_other_column_names_and_one_speaker_per_file(
	data_root: Path, fake_hub: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
	"""정답 열 이름이 달라도 찾아서 넣고, 화자 열이 없으면 파일을 화자 하나로 봐요.

	정답의 전사 표시는 정리하고, 들리지 않은 구간이 있으면 draft, 표시만 있으면 건너뛰어요.
	"""

	def download(repo: str, filename: str, repo_type: str, local_dir: str) -> str:
		_write_phone(Path(local_dir) / filename)
		return str(Path(local_dir) / filename)

	monkeypatch.setattr('heimdall.data.hub.hf_hub_download', download)
	result = import_hub('someone/phone', 'test', PUB)
	assert (result['clips'], result['skipped_rows']) == (2, 1)
	speaker = f'pub-set-{"ab" * 8}'
	assert [(r.text, r.speaker, r.status) for r in all_records()] == [
		('네 6층', speaker, 'confirmed'),
		('뭐라고요', speaker, 'draft'),
	]


def test_import_hub_keeps_parentheses_for_other_languages(
	data_root: Path, fake_hub: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
	"""한국어가 아니면 AI Hub 전사 표시 정리를 하지 않아요 (괄호 안 글자도 정답이에요)."""

	def download(repo: str, filename: str, repo_type: str, local_dir: str) -> str:
		_write_phone(Path(local_dir) / filename)
		return str(Path(local_dir) / filename)

	monkeypatch.setattr('heimdall.data.hub.hf_hub_download', download)
	assert import_hub('someone/phone', 'test', PUB, language='en')['clips'] == 3
	assert [(r.text, r.status) for r in all_records()] == [
		('n/ 네 (6층)/(육 층)', 'confirmed'),
		('(()) 뭐라고요', 'confirmed'),
		('o/', 'confirmed'),
	]


def test_import_hub_checks_the_card_before_downloading(
	data_root: Path, fake_hub: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
	"""카드에 정답 열이 없으면 받지 않고, 받은 파일에 준 열이 없으면 파일을 남기지 않아요."""
	monkeypatch.setattr('heimdall.data.hub._card_columns', lambda repo: ['audio', 'label'])
	with pytest.raises(ValueError, match=r'정답 열을 찾지 못했어요.*\(있는 열: audio · label\)'):
		import_hub('someone/labels', 'test', PUB)
	assert fake_hub == []

	monkeypatch.setattr('heimdall.data.hub._card_columns', lambda repo: [])
	with pytest.raises(ValueError, match='화자 열 spk 이 없어요'):
		import_hub('kresnik/zeroth_korean', 'test', PUB, speaker='spk')
	assert len(fake_hub) == 1
	assert not list((data_root / 'raw' / 'pub-set').glob('*.parquet'))
	assert load_index() == []


def _two_shards(monkeypatch: pytest.MonkeyPatch) -> None:
	"""저장소에 400 바이트 · 600 바이트 parquet 두 개가 있는 것처럼 바꿔요."""
	shards = [
		SimpleNamespace(
			path=f'data/train-0000{n}-of-00002.parquet',
			lfs=SimpleNamespace(sha256=f'{n}' * 64),
			size=size,
		)
		for n, size in [(0, 400), (1, 600)]
	]
	monkeypatch.setattr('heimdall.data.hub._shards', lambda repo, split: shards)


@pytest.mark.usefixtures('data_root', 'fake_hub')
def test_plan_and_max_files_take_only_the_first_files(monkeypatch: pytest.MonkeyPatch) -> None:
	"""계획은 split 전체와 고른 만큼의 크기를 보여주고, 가져오기도 앞에서 그만큼만 받아요."""
	_two_shards(monkeypatch)
	plan = plan_hub('someone/big', 'train', max_files=1)
	assert plan['files'] == 2 and plan['total_bytes'] == 1000
	assert plan['chosen'] == 1 and plan['download_bytes'] == 400
	assert plan['need_bytes'] == 400 * NEED_FACTOR and plan['reserve_bytes'] == RESERVE
	assert import_hub('someone/big', 'train', PUB, max_files=1)['imported'] == 1
	again = plan_hub('someone/big', 'train', max_files=2)
	assert again['already'] == 1 and again['download_bytes'] == 600


@pytest.mark.usefixtures('data_root')
def test_import_hub_stops_before_downloading_when_the_disk_is_short(
	fake_hub: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
	"""받을 양 어림 + 남겨 둘 여유가 남은 공간보다 크면 받기 전에 멈춰요."""
	monkeypatch.setattr('heimdall.data.hub.free_bytes', lambda: RESERVE + 1000)
	with pytest.raises(ValueError, match='디스크가 모자라요'):
		import_hub('kresnik/zeroth_korean', 'test', PUB)
	assert fake_hub == []


@pytest.mark.usefixtures('data_root', 'fake_hub')
def test_import_hub_refuses_unknown_source() -> None:
	"""장부에 없는 출처는 받기 전에 거절해요."""
	with pytest.raises(ValueError, match='출처 장부'):
		import_hub('kresnik/zeroth_korean', 'test', Labels('nowhere'))
