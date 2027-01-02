import sveltePlugin from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import prettierConfig from 'eslint-config-prettier';
import ts from 'typescript-eslint';

const storageMessage = 'Use #lib/services/storage.ts.';
const BASE_RULES = {
	'no-restricted-imports': [
		'error',
		{
			paths: [
				{
					name: 'svelte/store',
					importNames: ['writable', 'readable', 'derived'],
					message: 'Svelte 5: $state / $derived.'
				},
				{
					name: '$app/stores',
					message: 'SvelteKit 3: $app/stores видалено, бери з $app/state.'
				},
				{
					name: 'svelte',
					importNames: ['createEventDispatcher'],
					message: 'Колбек-пропси замість подій компонента.'
				}
			]
		}
	],
	'no-restricted-syntax': [
		'error',
		{
			selector:
				'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]:matches([arguments.length=0], [arguments.0.type="Identifier"][arguments.0.name="undefined"], [arguments.0.type="UnaryExpression"][arguments.0.operator="void"], [arguments.0.type="ArrayExpression"][arguments.0.elements.length=0])',
			message: 'Локаль передається явно.'
		},
		{
			selector:
				':matches(NewExpression, CallExpression):matches([callee.object.name="Intl"], [callee.object.property.name="Intl"]):matches([arguments.length=0], [arguments.0.type="Identifier"][arguments.0.name="undefined"], [arguments.0.type="UnaryExpression"][arguments.0.operator="void"], [arguments.0.type="ArrayExpression"][arguments.0.elements.length=0])',
			message: 'Intl.* отримує локаль явно.'
		},
		{
			selector: 'VariableDeclarator[init.type="Identifier"][init.name="Intl"]',
			message: 'Intl.X(локаль) напряму: псевдонім Intl ховає виклик від перевірки локалі.'
		}
	],
	'no-eval': 'error',
	'no-implied-eval': 'error',
	'no-new-func': 'error',
	'no-script-url': 'error',
	'@typescript-eslint/no-explicit-any': 'error',
	'@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': 'allow-with-description' }],
	'@typescript-eslint/no-unused-vars': [
		'warn',
		{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
	],
	'svelte/no-at-html-tags': 'error',
	'svelte/require-each-key': 'error',
	'svelte/valid-compile': 'error',
	'svelte/prefer-svelte-reactivity': 'error',
	'svelte/no-navigation-without-resolve': 'error',
	'svelte/no-inspect': 'error'
};

export default defineConfig(
	{
		ignores: [
			'build/',
			'.svelte-kit/',
			'dist/',
			'node_modules/',
			'static/',
			'coverage/',
			'playwright-report/',
			'test-results/',
			'src/lib/paraglide/'
		]
	},
	...ts.configs.recommended,
	...sveltePlugin.configs.recommended,
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: {
			parserOptions: {
				parser: ts.parser,
				extraFileExtensions: ['.svelte']
			}
		}
	},
	{
		rules: BASE_RULES
	},
	{
		files: ['**/*.svelte'],
		rules: { 'no-undef': 'off' }
	},
	{
		files: ['src/**/*.{ts,js,svelte}'],
		ignores: ['src/**/*.{test,spec}.ts'],
		rules: {
			'no-restricted-globals': [
				'error',
				{ name: 'localStorage', message: storageMessage },
				{ name: 'sessionStorage', message: storageMessage }
			],
			'no-restricted-properties': [
				'error',
				...['window', 'globalThis', 'self'].flatMap((object) => [
					{ object, property: 'localStorage', message: storageMessage },
					{ object, property: 'sessionStorage', message: storageMessage }
				])
			]
		}
	},
	{
		files: ['src/lib/services/storage.ts'],
		rules: {
			'no-restricted-globals': 'off',
			'no-restricted-properties': 'off'
		}
	},
	prettierConfig
);
