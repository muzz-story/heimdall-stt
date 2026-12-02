"""7-1 클라우드 학습: 실험을 zip 하나로 묶고, 클라우드에서 받은 result.tgz 를 다시 가져와요.

패키지 안의 data/ 는 데이터 폴더와 같은 모양이라, 클라우드에서도 학습 코어 CLI 를 그대로 불러요
(`HEIMDALL_DATA_ROOT=data`). 넣는 것: 학습 코어 소스, 실험 config.yaml · env.lock, 학습 · dev
manifest, 규칙서, 잡음(켰을 때), 음성(골랐을 때), run.sh · README.md · pack.json. test split · 원본
녹음 · 출처 장부 · 키는 넣지 않아요. 출처 장부에서 외부 업로드를 막은 출처의 클립은 manifest 에서
빼요 (사람이 매번 고르지 않게).
"""

import hashlib
import json
import shutil
import tarfile
import tempfile
import uuid
import zipfile
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Final

from fastapi import APIRouter, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

import heimdall.core
from heimdall.core.config import TrainConfig, data_path, load_config
from heimdall.core.i18n import t
from heimdall.studio.db import connect
from heimdall.studio.experiments import experiment_dir
from heimdall.studio.jobs import CloudPackInput, enqueue

PACK_FILE: Final = 'pack.json'
"""패키지 정보 파일. run.sh 가 결과에 result.json 으로 같이 넣어요."""

RESULT_FILE: Final = 'result.json'
"""result.tgz 안에서 어느 패키지의 결과인지 알려주는 파일."""

PROGRESS_EVERY: Final = 500
"""음성을 묶을 때 진행률을 낼 간격(클립 수)."""

RUN_SH: Final = """#!/usr/bin/env bash
# Heimdall 클라우드 학습 · {name}: 설치 → 예상 시간 → 학습 → result.tgz
set -euo pipefail
cd "$(dirname "$0")"
export HEIMDALL_DATA_ROOT="$PWD/data"
CONFIG=data/{folder}/config.yaml
RUNS=data/{folder}/runs

if [ ! -f "data/{first_clip}" ]; then
	echo "음성이 없어요. clips/ 폴더를 data/ 아래에 올려 주세요 (README.md)" >&2
	exit 1
fi

# gpu-worker 이미지처럼 이미 설치돼 있으면 건너뛰어요
if ! command -v heimdall > /dev/null; then
	python3 -m venv .venv
	. .venv/bin/activate
	pip install -c data/{folder}/env.lock ./heimdall-core
fi

# 20스텝만 돌려 예상 시간 · VRAM 을 먼저 알려줘요
heimdall bench "$CONFIG" --seed {first_seed}

for seed in {seeds}; do
	if [ -d "$RUNS/seed-$seed/final" ]; then
		continue
	fi
	resume=()
	if compgen -G "$RUNS/seed-$seed/checkpoints/checkpoint-*" > /dev/null; then
		resume=(--resume)
	fi
	heimdall train "$CONFIG" --seed "$seed" "${{resume[@]}}"
done

cp pack.json data/{result}
tar czf result.tgz -C data --exclude=checkpoints {result} {folder}/runs
echo "끝났어요. result.tgz 를 내려받아 스튜디오 7-1 화면에 넣고, 인스턴스를 꺼 주세요"
"""
"""run.sh 틀. 중간에 끊겨도 다시 돌리면 끝난 시드는 건너뛰고, 체크포인트부터 이어가요."""

README: Final = """# Heimdall 클라우드 학습 패키지 · {name}

리눅스 + NVIDIA GPU + CUDA 서버에서 그대로 돌아가요. 이 PC 에서 쓰던 학습 코어와 같은 코드예요.

```bash
unzip {name}.zip -d {name} && cd {name}
nohup bash run.sh > run.log 2>&1 &
tail -f run.log
```

- 처음 20스텝으로 예상 시간 · VRAM 을 먼저 알려줘요 (`"bench"` 줄).
- 끊기면 `bash run.sh` 를 다시 돌려요. 끝난 시드는 건너뛰고, 체크포인트부터 이어가요.
- 끝나면 `result.tgz` 를 내려받아 스튜디오 7-1 화면에 넣어요.
- 그다음 **인스턴스를 꺼요**. 켜 두면 계속 과금돼요.
- 토큰 · 키는 들어 있지 않아요. 게이트 모델을 쓸 때만 `export HF_TOKEN=...` 을 직접 입력해요.
- heimdall-gpu-worker 이미지(저장소 docker/)가 있으면 설치 없이 돌려요:
  `docker run --gpus all -v "$PWD":/work heimdall-gpu-worker`
{audio}
"""
"""README.md 틀."""

NO_AUDIO: Final = """- 음성은 들어 있지 않아요. 이 PC 데이터 폴더의 `clips/` 를 `data/clips/` 로
  올린 뒤 돌려요 (manifest 의 클립만 있으면 돼요)."""
"""목록만 묶었을 때 README 에 붙는 안내."""


@dataclass
class Plan:
	"""패키지에 넣을 것.

	Attributes:
		experiment: 실험 id.
		folder: 데이터 폴더 기준 실험 폴더 (experiments/exp-NNN).
		config: 학습 설정.
		config_sha256: config.yaml 의 sha256. 결과를 가져올 때 같은 실험인지 맞춰 봐요.
		seeds: 학습할 시드.
		manifests: manifest 경로 → 넣을 줄 (업로드를 막은 출처는 뺀 것).
		counts: split(train · dev) → 넣을 클립 수.
		dropped: 출처 → 뺀 클립 수.
	"""

	experiment: int
	folder: str
	config: TrainConfig
	config_sha256: str
	seeds: list[int]
	manifests: dict[str, list[str]] = field(default_factory=dict)
	counts: dict[str, int] = field(default_factory=dict)
	dropped: Counter[str] = field(default_factory=Counter)

	@property
	def clips(self) -> list[str]:
		"""넣을 클립 경로 (데이터 폴더 기준, 겹치지 않게 정렬)."""
		lines = [line for rows in self.manifests.values() for line in rows]
		return sorted({json.loads(line)['clip'] for line in lines})


def _safe(relative: str) -> str:
	"""데이터 폴더 기준 상대 경로인지 확인해요. zip 안 경로가 되므로 밖을 가리키지 못하게 해요.

	Args:
		relative: manifest · config 에 적힌 경로.

	Returns:
		받은 경로 그대로.

	Raises:
		ValueError: 절대 경로이거나 `..` 이 들어 있을 때.
	"""
	path = PurePosixPath(relative)
	if path.is_absolute() or '..' in path.parts:
		raise ValueError(
			t(
				f'데이터 폴더 밖 경로는 묶을 수 없어요: {relative}',
				f"Paths outside the data folder can't be packed: {relative}",
			)
		)
	return relative


def _uploadable() -> set[str]:
	"""출처 장부에서 외부 업로드를 허락한 출처예요."""
	with connect() as conn:
		return {row['id'] for row in conn.execute('SELECT id FROM source WHERE upload').fetchall()}


def _keep(path: str, allowed: set[str]) -> tuple[list[str], Counter[str]]:
	"""manifest 에서 올려도 되는 출처의 줄만 남겨요.

	Args:
		path: 데이터 폴더 기준 manifest 경로.
		allowed: 업로드를 허락한 출처.

	Returns:
		남긴 줄, 출처별 뺀 줄 수.
	"""
	kept: list[str] = []
	dropped: Counter[str] = Counter()
	for line in data_path(_safe(path)).read_text(encoding='utf-8').splitlines():
		if not line.strip():
			continue
		row = json.loads(line)
		_safe(row['clip'])
		if row.get('source', '') in allowed:
			kept.append(line)
		else:
			dropped[row.get('source') or t('(출처 없음)', '(no source)')] += 1
	return kept, dropped


def plan_pack(experiment_id: int) -> Plan:
	"""실험에서 패키지에 넣을 것을 정해요.

	Args:
		experiment_id: 실험 id.

	Returns:
		넣을 것.

	Raises:
		LookupError: 실험이 없을 때.
		ValueError: 학습이나 dev 에 올려도 되는 클립이 하나도 없을 때.
	"""
	with connect() as conn:
		row = conn.execute(
			'SELECT seeds FROM experiment WHERE id = %s', (experiment_id,)
		).fetchone()
	if row is None:
		raise LookupError(t(f'실험 {experiment_id} 이 없어요', f'No experiment {experiment_id}'))
	folder = experiment_dir(experiment_id)
	text = (folder / 'config.yaml').read_bytes()
	plan = Plan(
		experiment=experiment_id,
		folder=folder.relative_to(data_path('')).as_posix(),
		config=load_config(folder / 'config.yaml'),
		config_sha256=hashlib.sha256(text).hexdigest(),
		seeds=row['seeds'],
	)
	allowed = _uploadable()
	for split, path in (('train', plan.config.train_manifest), ('dev', plan.config.dev_manifest)):
		kept, dropped = _keep(path, allowed)
		if not kept:
			raise ValueError(
				t(
					f'{path} 에 외부에 올려도 되는 클립이 없어요 (출처 장부의 업로드 허용)',
					f'{path} has no clips allowed outside (upload permission in the source ledger)',
				)
			)
		plan.manifests[path] = kept
		plan.counts[split] = len(kept)
		plan.dropped.update(dropped)
	return plan


def pack_info(plan: Plan, name: str, audio: bool) -> dict:
	"""pack.json 내용이에요. 결과에 그대로 돌아와서 어느 실험 · 데이터로 학습했는지 알려줘요."""
	return {
		'pack': name,
		'experiment': plan.experiment,
		'config_sha256': plan.config_sha256,
		'seeds': plan.seeds,
		'clips': plan.counts,
		'dropped': dict(plan.dropped),
		'audio': audio,
		'heimdall_core': heimdall.core.__version__,
		'made': datetime.now(UTC).isoformat(timespec='seconds'),
	}


def run_sh(plan: Plan, name: str) -> str:
	"""클라우드에서 돌릴 run.sh 예요."""
	return RUN_SH.format(
		name=name,
		folder=plan.folder,
		first_clip=plan.clips[0],
		first_seed=plan.seeds[0],
		seeds=' '.join(str(seed) for seed in plan.seeds),
		result=RESULT_FILE,
	)


def readme(name: str, audio: bool) -> str:
	"""패키지 README.md 예요."""
	return README.format(name=name, audio='' if audio else NO_AUDIO)


def core_source() -> Path:
	"""학습 코어 패키지 폴더 (pyproject.toml 이 있는 곳)예요.

	Raises:
		FileNotFoundError: 소스 폴더가 아니라 설치된 휠에서 돌 때.
	"""
	root = Path(heimdall.core.__file__).resolve().parents[3]
	if not (root / 'pyproject.toml').exists():
		raise FileNotFoundError(
			t(
				'학습 코어 소스 폴더가 없어요. 저장소에서 설치한 스튜디오로 묶어요',
				'No training core source folder. Pack from a studio installed from the repository',
			)
		)
	return root


def _write_text(pack: zipfile.ZipFile, name: str, text: str, mode: int = 0o644) -> None:
	"""글 파일 하나를 zip 에 넣어요. run.sh 는 실행 권한을 같이 남겨요."""
	info = zipfile.ZipInfo(name, date_time=datetime.now().timetuple()[:6])
	info.external_attr = mode << 16
	info.compress_type = zipfile.ZIP_DEFLATED
	pack.writestr(info, text)


def _write_core(pack: zipfile.ZipFile) -> None:
	"""학습 코어 소스(pyproject.toml + 파이썬 파일)를 heimdall-core/ 에 넣어요."""
	root = core_source()
	pack.write(root / 'pyproject.toml', 'heimdall-core/pyproject.toml')
	for path in sorted((root / 'src').rglob('*.py')):
		pack.write(path, f'heimdall-core/{path.relative_to(root).as_posix()}')


def _write_data(pack: zipfile.ZipFile, plan: Plan) -> None:
	"""실험 설정 · manifest · 규칙서 · 잡음을 data/ 에 넣어요."""
	for name in ('config.yaml', 'env.lock'):
		pack.write(data_path(plan.folder) / name, f'data/{plan.folder}/{name}')
	for path, lines in plan.manifests.items():
		_write_text(pack, f'data/{path}', '\n'.join(lines) + '\n')
	pack.write(data_path(_safe(plan.config.rulebook)), f'data/{plan.config.rulebook}')
	noise = plan.config.augment.noise
	if noise:
		# shortcut: 잡음 라이선스는 아직 출처 장부에 없어요. 잡음 출처를 정하면 장부로 거르게 바꿔요
		for wav in sorted(data_path(_safe(noise.dir)).rglob('*.wav')):
			pack.write(wav, f'data/{wav.relative_to(data_path("")).as_posix()}')


def _write_audio(pack: zipfile.ZipFile, clips: list[str]) -> None:
	"""음성을 data/ 에 그대로 넣어요. wav 는 거의 줄지 않아서 압축하지 않아요."""
	for index, clip in enumerate(clips, 1):
		pack.write(data_path(clip), f'data/{clip}', compress_type=zipfile.ZIP_STORED)
		if index % PROGRESS_EVERY == 0 or index == len(clips):
			print(json.dumps({'step': index, 'of': len(clips)}), flush=True)


def build_pack(experiment_id: int, out: Path, audio: bool) -> dict:
	"""실험을 클라우드 패키지 zip 으로 묶어요. 음성을 넣으면 클립마다 진행률 줄을 내요.

	Args:
		experiment_id: 실험 id.
		out: 만들 zip 경로. 이름(확장자 뺀 것)이 패키지 이름이에요.
		audio: 음성까지 넣을지. False 면 manifest 만 넣고 음성은 클라우드에 직접 올려요.

	Returns:
		zip 경로(done) · 크기 · pack.json 내용.
	"""
	plan = plan_pack(experiment_id)
	info = pack_info(plan, out.stem, audio)
	out.parent.mkdir(parents=True, exist_ok=True)
	part = out.with_suffix('.part')
	with zipfile.ZipFile(part, 'w', zipfile.ZIP_DEFLATED) as pack:
		_write_core(pack)
		_write_data(pack, plan)
		if audio:
			_write_audio(pack, plan.clips)
		_write_text(pack, 'run.sh', run_sh(plan, out.stem), 0o755)
		_write_text(pack, 'README.md', readme(out.stem, audio))
		_write_text(pack, PACK_FILE, json.dumps(info, ensure_ascii=False, indent=2))
	part.replace(out)
	return {'done': str(out), 'bytes': out.stat().st_size, **info}


def _result_info(tar: tarfile.TarFile) -> dict:
	"""result.tgz 의 result.json 을 읽어요.

	Raises:
		ValueError: result.json 이 없을 때 (run.sh 가 만든 결과가 아닐 때).
	"""
	try:
		member = tar.extractfile(RESULT_FILE)
	except KeyError:
		member = None
	if member is None:
		raise ValueError(
			t(
				f'{RESULT_FILE} 이 없어요. run.sh 가 만든 result.tgz 를 넣어 주세요',
				f'No {RESULT_FILE}. Use the result.tgz made by run.sh',
			)
		)
	return json.loads(member.read())


def _check_experiment(info: dict) -> Path:
	"""결과가 이 스튜디오의 그 실험(같은 config.yaml)에서 나왔는지 확인해요.

	Returns:
		실험 폴더.

	Raises:
		LookupError: 실험이 없을 때.
		ValueError: config.yaml 이 다를 때.
	"""
	folder = experiment_dir(int(info['experiment']))
	config = folder / 'config.yaml'
	if not config.exists():
		raise LookupError(
			t(
				f'실험 {info["experiment"]} 이 이 스튜디오에 없어요',
				f'Experiment {info["experiment"]} is not in this studio',
			)
		)
	if hashlib.sha256(config.read_bytes()).hexdigest() != info.get('config_sha256'):
		raise ValueError(
			t(
				f'{info.get("pack")} 은 지금 실험 {info["experiment"]} 과 설정이 달라요',
				f'{info.get("pack")} differs from the current settings of experiment '
				f'{info["experiment"]}',
			)
		)
	return folder


def _run_seeds(members: list[tarfile.TarInfo], runs: str) -> set[int]:
	"""결과 파일이 모두 runs/seed-N/ 아래에 있는지 보고, 들어 있는 시드를 돌려줘요.

	Raises:
		ValueError: 다른 곳을 가리키는 파일이 있을 때.
	"""
	base = PurePosixPath(runs).parts
	seeds: set[int] = set()
	for member in members:
		parts = PurePosixPath(member.name).parts
		if parts == base:
			continue
		inside = parts[: len(base)] == base and len(parts) > len(base)
		seed = parts[len(base)] if inside else ''
		if not (seed.startswith('seed-') and seed[5:].isdigit()):
			raise ValueError(
				t(
					f'결과에 실험 시드 폴더가 아닌 파일이 있어요: {member.name}',
					f'The result has a file outside the seed folders: {member.name}',
				)
			)
		seeds.add(int(seed[5:]))
	return seeds


def unpack_result(tgz: Path) -> dict:
	"""result.tgz 를 실험 폴더 runs/ 로 풀어요. 이미 있는 시드 폴더는 덮지 않아요.

	Args:
		tgz: 클라우드에서 받은 result.tgz.

	Returns:
		실험 id · 패키지 이름 · 시드별 final 경로 · 패키지에서 뺀 클립.

	Raises:
		FileExistsError: 같은 시드 폴더가 이미 있을 때.
		ValueError: 결과 모양이 다르거나 final 이 없을 때.
	"""
	with tarfile.open(tgz, 'r:gz') as tar:
		info = _result_info(tar)
		folder = _check_experiment(info)
		runs = f'{folder.relative_to(data_path("")).as_posix()}/runs'
		members = [member for member in tar.getmembers() if member.name != RESULT_FILE]
		seeds = sorted(_run_seeds(members, runs))
		if not seeds:
			raise ValueError(t('결과에 학습한 시드가 없어요', 'The result has no trained seeds'))
		for seed in seeds:
			if (folder / 'runs' / f'seed-{seed}').exists():
				raise FileExistsError(
					t(
						f'seed-{seed} 폴더가 이미 있어요. 이 PC 에서 돌린 결과인지 확인해요',
						f'The seed-{seed} folder already exists. Check whether it was trained '
						'on this PC',
					)
				)
		staging = Path(tempfile.mkdtemp(prefix='cloud-', dir=folder))
		try:
			# data 필터가 링크 · 절대 경로 · 권한 비트를 막아요
			tar.extractall(staging, members=members, filter='data')
			return {**_move_runs(staging / runs, folder / 'runs', seeds), **_summary(info)}
		finally:
			shutil.rmtree(staging, ignore_errors=True)


def _move_runs(source: Path, target: Path, seeds: list[int]) -> dict:
	"""풀어 둔 시드 폴더를 실험 runs/ 로 옮겨요.

	Raises:
		ValueError: 시드 폴더에 final 이 없을 때 (학습이 끝나지 않은 결과).
	"""
	for seed in seeds:
		if not (source / f'seed-{seed}' / 'final').is_dir():
			raise ValueError(
				t(
					f'seed-{seed} 에 final 이 없어요. 학습이 끝난 결과인지 확인해요',
					f'seed-{seed} has no final. Check that training finished',
				)
			)
	target.mkdir(exist_ok=True)
	for seed in seeds:
		(source / f'seed-{seed}').rename(target / f'seed-{seed}')
	finals = {seed: target / f'seed-{seed}' / 'final' for seed in seeds}
	return {'runs': [{'seed': seed, 'final': str(path)} for seed, path in finals.items()]}


def _summary(info: dict) -> dict:
	"""가져온 결과에 남길 패키지 정보예요."""
	return {key: info.get(key) for key in ('experiment', 'pack', 'clips', 'dropped')}


router = APIRouter(prefix='/api')
"""클라우드 패키지 · 결과 가져오기 엔드포인트 묶음."""


class PackRequest(BaseModel):
	"""패키지 만들기 옵션."""

	audio: bool = True


@router.get('/experiments/{experiment_id}/cloud-pack')
def preview_pack(experiment_id: int) -> dict:
	"""묶기 전에 들어갈 클립 수 · 뺄 출처 · 음성 크기와 run.sh · config.yaml 미리보기를 줘요."""
	plan = plan_pack(experiment_id)
	name = f'cloud-exp-{experiment_id:03d}'
	return {
		'experiment': experiment_id,
		'seeds': plan.seeds,
		'clips': plan.counts,
		'dropped': dict(plan.dropped),
		'audio_bytes': sum(data_path(clip).stat().st_size for clip in plan.clips),
		'run_sh': run_sh(plan, name),
		'config': (data_path(plan.folder) / 'config.yaml').read_text(encoding='utf-8'),
		'readme': readme(name, audio=True),
	}


@router.post('/experiments/{experiment_id}/cloud-pack')
def add_pack(experiment_id: int, body: PackRequest) -> dict:
	"""패키지 만들기 작업을 줄 세워요."""
	plan_pack(experiment_id)  # 묶을 수 없는 실험은 줄 세우기 전에 알려줘요
	with connect() as conn:
		job = CloudPackInput(experiment=experiment_id, audio=body.audio)
		return {'job': enqueue(conn, 'cloud_pack', job)}


def export_file(job_id: int, kind: str) -> FileResponse:
	"""끝난 묶기 작업이 exports/ 에 만든 zip 을 내려줘요.

	Args:
		job_id: 작업 id.
		kind: 작업 종류 (cloud_pack · publish_pack).

	Raises:
		LookupError: 끝난 그 종류 작업이 아니거나 파일이 없을 때.
	"""
	with connect() as conn:
		row = conn.execute(
			"SELECT result FROM job WHERE id = %s AND kind = %s AND status = 'done'",
			(job_id, kind),
		).fetchone()
	path = Path(row['result']['done']).resolve() if row else None
	inside = path is not None and path.is_relative_to(data_path('exports').resolve())
	if path is None or not inside or not path.is_file():
		raise LookupError(t(f'작업 {job_id} 의 패키지가 없어요', f'Job {job_id} has no package'))
	return FileResponse(path, filename=path.name, media_type='application/zip')


@router.get('/cloud-packs/{job_id}')
def download_pack(job_id: int) -> FileResponse:
	"""만든 클라우드 패키지 zip 을 내려받아요."""
	return export_file(job_id, 'cloud_pack')


@router.post('/cloud-results')
def add_result(file: UploadFile) -> dict:
	"""result.tgz 를 받아 uploads/ 에 두고, 가져오기 작업을 줄 세워요."""
	folder = data_path('uploads') / uuid.uuid4().hex
	folder.mkdir(parents=True)
	path = folder / 'result.tgz'
	with path.open('wb') as out:
		shutil.copyfileobj(file.file, out)
	with connect() as conn:
		return {'job': enqueue(conn, 'cloud_result', {'file': str(path)})}
