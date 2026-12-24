import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import SkipLink from '#lib/components/ui/SkipLink.svelte';
import * as m from '#lib/paraglide/messages.js';

describe('Посилання «Перейти до вмісту»', () => {
	it('веде до вмісту й має текст обома мовами', () => {
		const { body } = render(SkipLink);
		expect(body).toContain('href="#main-content"');
		expect(m.skip_to_content({}, { locale: 'uk' })).toBe('Перейти до вмісту');
		expect(m.skip_to_content({}, { locale: 'en' })).toBe('Skip to content');
	});

	it('стоїть у макеті першим, а його ціль приймає фокус', () => {
		const layout = readFileSync(new URL('./routes/+layout.svelte', import.meta.url), 'utf8');
		const markup = layout.slice(layout.indexOf('<div class="app-layout"'));
		expect(markup).toMatch(/^<div class="app-layout"[^\n]*>\s*<SkipLink \/>/);
		expect(markup).toContain('<main id="main-content" tabindex="-1">');
	});
});
