"""전사 표시 정리 테스트 (AI Hub 전사 규칙 · 실제 전화 상담 데이터에서 본 모양)."""

import json

import pytest

from heimdall.data.cli import main
from heimdall.data.db import connect
from heimdall.data.records import AudioFile, ClipRecord, add_audio, all_records
from heimdall.data.transcript import Cleaned, clean_source, clean_transcript


@pytest.mark.parametrize(
	('raw', 'text'),
	[
		('n/ 네 맞습니다.', '네 맞습니다.'),
		('네, 네, 그렇습니다.n/', '네, 네, 그렇습니다.'),
		('가능한 l/ 거죠? b/', '가능한 거죠?'),
		('o/ 현대 해상 빌딩 (6층)/(육 층)', '현대 해상 빌딩 6층'),
		('연락 (1번)(한 번) 주시면', '연락 1번 주시면'),
		('(10시 17분)/(열 시 십칠 분)이요?', '10시 17분이요?'),
		('물리학 (one)/(원) 하고 (AI)/(에이 아이)가', '물리학 one 하고 AI가'),
		('선생님 (떠 떠) 떴는데', '선생님 떴는데'),
		('아 차를 ((주는)) 사람', '아 차를 주는 사람'),
		('그+ 그러니까 어/ *음', '그 그러니까 어 음'),
		('1/2 이랑 km/h 는 그대로', '1/2 이랑 km/h 는 그대로'),
	],
)
def test_clean_transcript_drops_marks_and_keeps_the_spelling(raw: str, text: str) -> None:
	"""표시는 지우고, 두 번 적기는 철자(숫자 · 영문) 쪽만 남겨요. 표시가 아닌 / 는 그대로예요."""
	assert clean_transcript(raw) == Cleaned(text, complete=True)


@pytest.mark.parametrize('raw', ['(()) 뭐라고요', '아 ((xx)) 네', '((x)) 오리지널', 'u/ 네'])
def test_unheard_parts_make_the_answer_incomplete(raw: str) -> None:
	"""들리지 않은 구간이 있으면 정답이 모자라다고 알려요 (확정에서 빼요)."""
	assert not clean_transcript(raw).complete


def _clip(number: int, text: str) -> ClipRecord:
	"""pub-set 의 확정 클립 하나예요."""
	return ClipRecord(
		clip=f'clips/a-{number}.wav',
		text=text,
		speaker='pub-set-a',
		source='pub-set',
		audio='a',
		start=0.0,
		end=1.0,
		status='confirmed',
	)


@pytest.mark.usefixtures('data_root')
def test_clean_source_rewrites_answers_and_keeps_the_history() -> None:
	"""확정 정답을 정리하고 고친 이력을 남겨요. 못 들은 구간은 draft 로, 다시 하면 그대로예요."""
	clips = [_clip(1, 'n/ 네 (6층)/(육 층)'), _clip(2, '(()) 뭐라고요'), _clip(3, '안녕하세요')]
	add_audio(AudioFile(id='a', source='pub-set', origin='hf://x', sha256='a', seconds=3.0), clips)

	assert clean_source('pub-set') == {'clips': 3, 'changed': 2, 'unheard': 1}
	assert [(r.text, r.status) for r in all_records()] == [
		('네 6층', 'confirmed'),
		('뭐라고요', 'draft'),
		('안녕하세요', 'confirmed'),
	]
	with connect() as conn:
		query = 'SELECT clip, before, after, editor FROM clip_edit ORDER BY id'
		edits = conn.execute(query).fetchall()
	assert [(e['clip'], e['before'], e['after']) for e in edits] == [
		('clips/a-1.wav', 'n/ 네 (6층)/(육 층)', '네 6층'),
		('clips/a-2.wav', '(()) 뭐라고요', '뭐라고요'),
	]
	assert {e['editor'] for e in edits} == {'heimdall-data clean-text'}
	assert clean_source('pub-set') == {'clips': 2, 'changed': 0, 'unheard': 0}


@pytest.mark.usefixtures('data_root')
def test_cli_cleans_each_source(
	monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
	"""heimdall-data clean-text 는 출처마다 결과를 JSON 한 줄로 알려줘요."""
	add_audio(
		AudioFile(id='a', source='pub-set', origin='hf://x', sha256='a', seconds=1.0),
		[_clip(1, 'o/ 네')],
	)
	monkeypatch.setattr('sys.argv', ['heimdall-data', 'clean-text', 'pub-set'])
	main()
	result = json.loads(capsys.readouterr().out.splitlines()[-1])
	assert result == {'pub-set': {'clips': 1, 'changed': 1, 'unheard': 0}}
