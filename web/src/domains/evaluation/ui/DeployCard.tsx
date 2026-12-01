import type { ReactElement } from 'react';

import { Button, Card } from '@/shared/ui';

import { convertSource } from '../model/deploy';
import type { ModelVersion } from '../model/types';
import { DeployTable, type DeployTableProps } from './DeployTable';

interface Next
{
	label: string;
	primary: boolean;
	action: () => void;
}

interface DeployCardProps extends DeployTableProps
{
	onMerge: (model: ModelVersion) => void;
	onConvert: (model: ModelVersion) => void;
}

/** 다음에 할 일: LoRA 면 먼저 합치고, 합친(또는 전체 학습한) 모델은 CT2 int8 로 변환해요. */
function nextStep({ root, models, onMerge, onConvert }: DeployCardProps): Next | null
{
	const source = convertSource(root, models);
	if (!source)
	{
		return { label: 'LoRA 합치기', primary: false, action: () => onMerge(root) };
	}
	if (models.some((model) => model.parent === source.id && model.kind.startsWith('ct2-')))
	{
		return null;
	}
	return { label: 'CT2 int8 변환 + 채점', primary: true, action: () => onConvert(source) };
}

/** 배포 형식으로 다시 채점한 표예요. 실제로 돌릴 형식의 점수가 진짜 점수예요. */
export function DeployCard(props: DeployCardProps): ReactElement
{
	const { root, models, scores } = props;
	const next = nextStep(props);
	const aside = next && (
		<Button variant={next.primary ? 'primary' : 'secondary'} size="sm" onClick={next.action}>
			{next.label}
		</Button>
	);
	return (
		<Card title="배포 형식으로 다시 채점" aside={aside}>
			<DeployTable root={root} models={models} scores={scores} />
			<p className="muted">
				통과 기준: 학습 원본보다 0.5%p 넘게 나빠지지 않을 것. 시드 {root.seed} 모델 기준이에요.
				다른 형식은 <a href={`#/deploy/${root.id}`}>9단계 변환 · 배포</a>에서 만들어요.
			</p>
		</Card>
	);
}
