import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import uk from '../messages/uk.json';
import en from '../messages/en.json';

const root = new URL('./lib/components/', import.meta.url);
/** Діагностика для розробника, схована за режимом налагодження. */
const DIAGNOSTICS = ['ServiceBadge.svelte', 'ErrorLogModal.svelte'];

const components = ['skins/', 'ui/'].flatMap((dir) =>
	readdirSync(new URL(dir, root))
		.filter((name) => name.endsWith('.svelte') && !DIAGNOSTICS.includes(name))
		.map((name) => dir + name)
);

describe('Тексти сайту (I18N)', () => {
	it('кожен текст є обома мовами', () => {
		expect(Object.keys(en).sort()).toEqual(Object.keys(uk).sort());
	});

	it.each(components)('%s не має вписаної української в розмітці', (file) => {
		const markup = readFileSync(new URL(file, root), 'utf8').replace(
			/<script[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>|<!--[\s\S]*?-->/g,
			''
		);
		expect(markup.match(/[А-Яа-яІіЇїЄєҐґ][^<>"]*/g) ?? []).toEqual([]);
	});
});
