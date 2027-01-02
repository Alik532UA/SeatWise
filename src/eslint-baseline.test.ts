import { ESLint } from 'eslint';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';
import { beforeAll, describe, expect, it } from 'vitest';

const BASELINE = [
	'no-restricted-imports',
	'no-restricted-syntax',
	'no-eval',
	'no-implied-eval',
	'no-new-func',
	'no-script-url',
	'@typescript-eslint/no-explicit-any',
	'@typescript-eslint/ban-ts-comment',
	'svelte/no-at-html-tags',
	'svelte/require-each-key',
	'svelte/valid-compile',
	'svelte/prefer-svelte-reactivity',
	'svelte/no-navigation-without-resolve',
	'svelte/no-inspect'
] as const;

const IMPORT_PATHS = ['svelte/store', '$app/stores', 'svelte'];
const SYNTAX_SELECTORS = [/toLocale/, /Intl/];
const FILE_EXCEPTIONS: Readonly<Record<string, string>> = {};
const DEBT: Readonly<Record<string, number>> = {};

const walk = (dir: string, out: string[] = []): string[] => {
	if (!existsSync(dir)) return out;
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, out);
		else out.push(p.split('\\').join('/'));
	}
	return out;
};

const candidates = [
	...walk('src'),
	...walk('scripts'),
	...walk('tests'),
	...readdirSync('.').filter((f) => statSync(f).isFile())
].filter((f) => /\.(?:svelte|[cm]?[jt]s)$/.test(f));

const gitIgnored = new Set(
	(
		spawnSync('git', ['check-ignore', '--stdin'], {
			input: candidates.join('\n'),
			encoding: 'utf8'
		}).stdout ?? ''
	).split(/\r?\n/)
);
const files = candidates.filter((f) => !gitIgnored.has(f) && !f.startsWith('src/lib/paraglide/'));

type Rules = Record<string, unknown>;
const levelOf = (entry: unknown) => (Array.isArray(entry) ? entry[0] : entry);
const isOff = (entry: unknown) => {
	const level = levelOf(entry);
	return level === undefined || level === 0 || level === 'off';
};
const optionsOf = (entry: unknown): unknown[] => (Array.isArray(entry) ? entry.slice(1) : []);

const hasHtmlTag = (node: unknown): boolean =>
	Array.isArray(node)
		? node.some(hasHtmlTag)
		: !!node &&
			typeof node === 'object' &&
			((node as { type?: unknown }).type === 'HtmlTag' ||
				Object.entries(node).some(([key, value]) => key !== 'parent' && hasHtmlTag(value)));

const excepted = (rule: string, file: string) =>
	rule === 'svelte/no-at-html-tags'
		? file.endsWith('.svelte') &&
			hasHtmlTag(parse(readFileSync(file, 'utf8'), { modern: true }).fragment)
		: !!FILE_EXCEPTIONS[`${rule}: ${file}`]?.trim();

describe('базовий набір ESLint (§ 6.4.2)', () => {
	const eslint = new ESLint();
	const configs = new Map<string, Rules | null>();

	beforeAll(async () => {
		for (const file of files) {
			const config = (await eslint.isPathIgnored(file))
				? undefined
				: ((await eslint.calculateConfigForFile(file)) as { rules?: Rules } | undefined);
			configs.set(file, config ? (config.rules ?? {}) : null);
		}
	}, 120_000);

	it('перевірка жива: конфіг зібрано для файлів src/', () => {
		expect(files.filter((f) => f.startsWith('src/')).length).toBeGreaterThan(0);
		expect(configs.size).toBe(files.length);
	});

	it('жоден файл коду не виключено з lint', () => {
		expect([...configs].filter(([, rules]) => rules === null).map(([file]) => file)).toEqual([]);
	});

	it.each(BASELINE)('%s увімкнене в кожному файлі коду', (rule) => {
		const off = [...configs]
			.filter(([file, rules]) => rules !== null && isOff(rules[rule]) && !excepted(rule, file))
			.map(([file]) => file);
		expect(off).toEqual([]);
	});

	it('опції називають заборонене й не вимикають правило зсередини (§ 6.4.1)', () => {
		const bad: string[] = [];
		for (const [file, rules] of configs) {
			if (rules === null) continue;
			const paths = optionsOf(rules['no-restricted-imports']).flatMap((o) =>
				((o as { paths?: Array<string | { name: string }> }).paths ?? []).map((p) =>
					typeof p === 'string' ? p : p.name
				)
			);
			const lostPaths = IMPORT_PATHS.filter((name) => !paths.includes(name));
			if (!isOff(rules['no-restricted-imports']) && lostPaths.length) {
				bad.push(`${file}: no-restricted-imports не називає ${lostPaths.join(', ')}`);
			}
			const selectors = JSON.stringify(optionsOf(rules['no-restricted-syntax']));
			const lostSelectors = SYNTAX_SELECTORS.filter((re) => !re.test(selectors)).map(String);
			if (!isOff(rules['no-restricted-syntax']) && lostSelectors.length) {
				bad.push(`${file}: no-restricted-syntax без ${lostSelectors.join(', ')}`);
			}
			for (const rule of BASELINE) {
				for (const option of optionsOf(rules[rule])) {
					for (const [key, value] of Object.entries(
						option && typeof option === 'object' ? option : {}
					)) {
						if (
							(/^(?:ignore|allow)/.test(key) && value === true) ||
							(rule === '@typescript-eslint/ban-ts-comment' &&
								(key === 'ts-ignore' || key === 'ts-nocheck'
									? value !== true
									: key === 'ts-expect-error' && value === false))
						) {
							bad.push(`${file}: ${rule} з ${key}: ${String(value)}`);
						}
					}
				}
			}
		}
		expect(bad, bad.join('\n')).toEqual([]);
	});
});

describe('борг ESLint — рівно записане число (§ 6.4.3)', () => {
	const counts: Record<string, number> = {};
	let errors = 0;
	let linted = 0;

	beforeAll(async () => {
		const results = await new ESLint().lintFiles(['.']);
		linted = results.length;
		for (const result of results) {
			for (const message of result.messages) {
				if (message.severity === 2) errors++;
				else {
					const id = message.ruleId ?? '(без правила)';
					counts[id] = (counts[id] ?? 0) + 1;
				}
			}
		}
	}, 120_000);

	it('перевірка жива: lint пройшов по файлах', () => {
		expect(linted).toBeGreaterThan(0);
	});

	it('помилок немає', () => {
		expect(errors).toBe(0);
	});

	it('кожне правило має рівно записане число попереджень', () => {
		const drift: string[] = [];
		for (const rule of new Set([...Object.keys(DEBT), ...Object.keys(counts)])) {
			const actual = counts[rule] ?? 0;
			const declared = DEBT[rule] ?? 0;
			if (actual > declared) drift.push(`${rule}: борг ВИРІС — ${actual} проти ${declared}`);
			else if (actual < declared) {
				drift.push(
					`${rule}: ${actual} проти записаних ${declared} — опустити число тим самим комітом`
				);
			}
		}
		expect(drift, drift.join('\n')).toEqual([]);
	});
});
