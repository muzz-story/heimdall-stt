import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchModels, fetchReleaseJobs, fetchReleasePreview, makeRelease } from '../api/publishApi';
import { type ModelVersion, publishable, type ReleaseJob, type ReleasePreview } from '../model/publish';

/** 묶는 중에는 자주, 그 밖에는 가끔 작업을 다시 읽어요. */
const POLL_MS = { busy: 2000, idle: 10000 };

export interface Publish
{
	models: ModelVersion[];
	/** 고른 모델 버전 id. 묶을 모델이 없으면 null. */
	model: number | null;
	pick: (model: number) => void;
	preview: ReleasePreview | null;
	jobs: ReleaseJob[];
	error: string;
	make: () => void;
}

function useReleaseJobs(onError: (text: string) => void): [ReleaseJob[], () => Promise<void>]
{
	const [jobs, setJobs] = useState<ReleaseJob[]>([]);
	const busy = jobs.some((job) => job.status === 'queued' || job.status === 'running');
	const reload = useCallback((): Promise<void> => fetchReleaseJobs().then(setJobs), []);
	useEffect(() =>
	{
		const refresh = (): void =>
		{
			reload().catch((reason: unknown) => onError(errorText(reason)));
		};
		refresh();
		const timer = window.setInterval(refresh, busy ? POLL_MS.busy : POLL_MS.idle);
		return () => window.clearInterval(timer);
	}, [busy, reload, onError]);
	return [jobs, reload];
}

type OnError = (text: string) => void;

function useReleasePreview(model: number | null, onError: OnError): ReleasePreview | null
{
	const [preview, setPreview] = useState<ReleasePreview | null>(null);
	useEffect(() =>
	{
		let alive = true;
		if (model !== null)
		{
			fetchReleasePreview(model)
				.then((next) => alive && setPreview(next))
				.catch((reason: unknown) => alive && onError(errorText(reason)));
		}
		return () =>
		{
			alive = false;
		};
	}, [model, onError]);
	// 다른 모델을 고르면 새 미리보기가 올 때까지 앞 모델 것을 보여주지 않아요
	return preview?.model === model ? preview : null;
}

/** 공개 패키지: 묶을 모델을 고르고, 미리보고, 만들고, 만든 패키지를 따라가요. */
export function usePublish(): Publish
{
	const [models, setModels] = useState<ModelVersion[]>([]);
	const [picked, setPicked] = useState<number | null>(null);
	const [error, setError] = useState('');
	useEffect(() =>
	{
		fetchModels()
			.then((all) => setModels(publishable(all)))
			.catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	const model = picked ?? models[0]?.id ?? null;
	const preview = useReleasePreview(model, setError);
	const [jobs, reload] = useReleaseJobs(setError);
	const pick = useCallback((next: number): void =>
	{
		setError('');
		setPicked(next);
	}, []);
	const make = useCallback((): void =>
	{
		if (model === null)
		{
			return;
		}
		setError('');
		makeRelease(model)
			.then(reload)
			.catch((reason: unknown) => setError(errorText(reason)));
	}, [model, reload]);
	return { models, model, pick, preview, jobs, error, make };
}
