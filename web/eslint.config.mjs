import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

/** 다른 도메인의 속(model · api · hooks · ui)을 바로 부르지 않아요. index.ts 가 밖에 여는 것만 써요. */
const DOMAIN_INSIDE = { group: ['@/domains/*/*'], message: '도메인은 @/domains/<이름> (index.ts) 으로만 불러요' };

// 규칙은 docs/code-style.md 를 따라요: 복잡도 상한 · any 금지 · ! 금지 · 탭 · 작은따옴표 · Allman
export default tseslint.config(
	{ ignores: ['dist', 'node_modules'] },
	js.configs.recommended,
	...tseslint.configs.strict,
	reactHooks.configs.flat.recommended,
	{
		files: ['**/*.{ts,tsx}'],
		plugins: { '@stylistic': stylistic, sonarjs },
		rules: {
			'complexity': ['error', 10],
			'sonarjs/cognitive-complexity': ['error', 15],
			'no-var': 'error',
			'prefer-const': 'error',
			'@typescript-eslint/explicit-module-boundary-types': 'error',
			'@typescript-eslint/naming-convention': [
				'error',
				{ selector: 'interface', format: ['PascalCase'], custom: { regex: '^I[A-Z]', match: false } },
			],
			'no-restricted-syntax': [
				'error',
				{ selector: 'ImportNamespaceSpecifier', message: 'import * as 대신 필요한 이름만 가져와요' },
			],
			'@stylistic/indent': ['error', 'tab'],
			'@stylistic/jsx-indent-props': ['error', 'tab'],
			'@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
			'@stylistic/jsx-quotes': ['error', 'prefer-double'],
			'@stylistic/semi': ['error', 'always'],
			'@stylistic/brace-style': ['error', 'allman', { allowSingleLine: true }],
			'@stylistic/comma-dangle': ['error', 'always-multiline'],
			'@stylistic/max-len': ['error', { code: 100, tabWidth: 4, ignoreUrls: true, ignoreStrings: true, ignoreTemplateLiterals: true }],
			'no-restricted-imports': ['error', { patterns: [DOMAIN_INSIDE] }],
		},
	},
	// 층 경계: shared 는 아무것도 모르고, domains 는 app 을 모르고, 도메인끼리는 index.ts 로만 만나요
	{
		files: ['src/shared/**/*.{ts,tsx}'],
		rules: {
			'no-restricted-imports': ['error', { patterns: [
				{ group: ['@/domains', '@/domains/*', '@/app', '@/app/*'], message: 'shared 는 도메인 · 앱을 불러오지 않아요' },
			] }],
		},
	},
	{
		files: ['src/domains/**/*.{ts,tsx}'],
		rules: {
			'no-restricted-imports': ['error', { patterns: [
				DOMAIN_INSIDE,
				{ group: ['@/app', '@/app/*'], message: '도메인은 앱 틀을 불러오지 않아요' },
			] }],
		},
	},
);
