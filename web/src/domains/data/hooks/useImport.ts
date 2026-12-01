import { fetchSources } from '../api/importApi';
import { type SourceRow, sourceRows } from '../model/sources';
import { type Step, useStep } from './useStep';

export type Imports = Step<SourceRow[]>;

const KINDS = ['import', 'import_hf'] as const;

function loadSources(): Promise<SourceRow[]>
{
	return fetchSources().then(sourceRows);
}

/** 출처 장부와 가져오기 작업을 따라가요. 가져오기가 끝나면 장부의 양도 바뀌어요. */
export function useImport(): Imports
{
	return useStep(loadSources, KINDS);
}
