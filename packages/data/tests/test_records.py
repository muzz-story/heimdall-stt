"""DB 기록 테스트: M2 파일 기록 옮기기 · 클립 고치기."""

import json
from pathlib import Path

import yaml

from heimdall.data.records import load_clips, load_files, load_index, load_sources, update_clips


def _m2_files(root: Path) -> None:
	"""M2 모양의 파일 기록(출처 장부 · 원본 목록 · 클립 기록)을 만들어요.

	Args:
		root: 데이터 폴더.
	"""
	sources = {'old-rec': {'kind': 'own', 'license': '본인 녹음', 'upload': True}}
	(root / 'sources.yaml').write_text(yaml.safe_dump(sources), encoding='utf-8')
	audio = {'id': 'r1', 'source': 'old-rec', 'origin': 'a.wav', 'sha256': 'r1', 'seconds': 4}
	(root / 'raw').mkdir()
	(root / 'raw' / 'index.jsonl').write_text(json.dumps(audio) + '\n', encoding='utf-8')
	clips = [
		{
			'clip': f'clips/r1-{n:04d}.wav',
			'text': '',
			'source': 'old-rec',
			'audio': 'r1',
			'start': n * 2.0,
			'end': n * 2.0 + 2,
			'words': [['안녕', 0.5]],
		}
		for n in range(2)
	]
	lines = '\n'.join(json.dumps(clip, ensure_ascii=False) for clip in clips)
	(root / 'transcripts').mkdir()
	(root / 'transcripts' / 'r1.jsonl').write_text(lines + '\n', encoding='utf-8')


def test_load_files_moves_m2_records_and_keeps_edits(data_root: Path) -> None:
	"""파일 기록을 DB 로 옮겨요. 다시 해도 사람이 고친 정답은 덮지 않아요."""
	_m2_files(data_root)
	assert load_files() == {'sources': 1, 'audio': 1, 'clips': 2}
	assert load_sources()['old-rec'].upload
	assert [audio.id for audio in load_index()] == ['r1']
	first, second = load_clips('r1')
	assert first.words == [('안녕', 0.5)]
	assert second.start == 2.0

	first.text, first.status = '안녕하세요', 'confirmed'
	update_clips([first])
	load_files()
	assert [(r.text, r.status) for r in load_clips('r1')] == [
		('안녕하세요', 'confirmed'),
		('', 'new'),
	]
