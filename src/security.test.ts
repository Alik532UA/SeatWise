import { describe, it, expect } from 'vitest';
import { STORAGE_PREFIX, scopedKey } from '#lib/services/storagePrefix.ts';
import { themeFirstFrame } from '#lib/controllers/ThemeController.svelte.ts';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

describe('Security & Storage Isolation (SECURITY-v10 & STORAGE-NAMESPACE-v10)', () => {
	it('storage prefix is unique and ends with an underscore', () => {
		const env = import.meta.env.VITE_ENV ?? (import.meta.env.DEV ? 'dev' : 'prod');
		expect(STORAGE_PREFIX).toBe(env === 'prod' ? 'seatwise_' : `seatwise-${env}_`);
		expect(STORAGE_PREFIX.endsWith('_')).toBe(true);
	});

	it('scopedKey properly applies prefix', () => {
		expect(scopedKey('theme')).toBe(`${STORAGE_PREFIX}theme`);
		expect(scopedKey('skin')).toBe(`${STORAGE_PREFIX}skin`);
	});

	it('first-frame theme lookup uses the metadata key and environment scheme map', () => {
		const appHtml = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
		const layout = readFileSync(new URL('./routes/+layout.svelte', import.meta.url), 'utf8');
		const firstFrame = themeFirstFrame(STORAGE_PREFIX);

		expect(firstFrame).toEqual({
			key: `${STORAGE_PREFIX}theme`,
			fontKey: `${STORAGE_PREFIX}font`,
			scheme: { light: 'only light', dark: 'dark' }
		});
		expect(appHtml).toContain('meta[name="theme-first-frame"]');
		expect(appHtml).toContain('localStorage.getItem(data.key)');
		expect(appHtml).toContain('Object.prototype.hasOwnProperty.call(data.scheme, saved)');
		expect(layout).toContain('themeFirstFrame(STORAGE_PREFIX)');
		expect(layout).toContain(
			'<meta name="theme-first-frame" content={JSON.stringify(firstFrame)} />'
		);
	});

	it('first-frame theme script applies only explicit valid choices and tolerates blocked storage', () => {
		const appHtml = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
		const script = appHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
		expect(script).toBeDefined();

		function run(metaContent: string | null, storedValue: string | null, blocked = false) {
			const attributes = new Map<string, string>();
			const colorScheme = {
				setAttribute: (_name: string, value: string) => attributes.set('color-scheme', value)
			};
			const dataMeta = metaContent === null ? null : { getAttribute: () => metaContent };
			const document = {
				querySelector: (selector: string) =>
					selector === 'meta[name="theme-first-frame"]'
						? dataMeta
						: selector === 'meta[name="color-scheme"]'
							? colorScheme
							: null,
				documentElement: {
					setAttribute: (name: string, value: string) => attributes.set(name, value)
				}
			};
			const reads: string[] = [];
			const localStorage = {
				getItem: (key: string) => {
					reads.push(key);
					if (blocked) throw new DOMException('blocked', 'SecurityError');
					return storedValue;
				}
			};

			expect(() => runInNewContext(script!, { document, localStorage })).not.toThrow();
			return { attributes, reads };
		}

		const metadata = JSON.stringify(themeFirstFrame(STORAGE_PREFIX));
		const dark = run(metadata, 'dark');
		expect(dark.reads).toEqual([`${STORAGE_PREFIX}font`, `${STORAGE_PREFIX}theme`]);
		expect(dark.attributes.get('data-theme')).toBe('dark');
		expect(dark.attributes.get('color-scheme')).toBe('dark');

		expect(dark.attributes.has('data-font')).toBe(false);
		expect(run(metadata, 'previous').attributes.get('data-font')).toBe('previous');

		const invalid = run(metadata, 'constructor');
		expect(invalid.attributes.has('data-theme')).toBe(false);

		const blocked = run(metadata, null, true);
		expect(blocked.attributes.has('data-theme')).toBe(false);

		const noMetadata = run(null, 'dark');
		expect(noMetadata.reads).toHaveLength(0);
	});

	it('no unescaped {@html} tags in svelte components except permitted icons', () => {
		function scanDir(dir: string, fileList: string[] = []): string[] {
			const files = readdirSync(dir);
			for (const file of files) {
				const fullPath = join(dir, file);
				if (statSync(fullPath).isDirectory()) {
					if (!fullPath.includes('node_modules') && !fullPath.includes('.svelte-kit')) {
						scanDir(fullPath, fileList);
					}
				} else if (file.endsWith('.svelte')) {
					fileList.push(fullPath);
				}
			}
			return fileList;
		}

		const srcDir = fileURLToPath(new URL('./', import.meta.url));
		const svelteFiles = scanDir(srcDir);
		expect(svelteFiles.length).toBeGreaterThan(0);

		for (const file of svelteFiles) {
			const content = readFileSync(file, 'utf8');
			const htmlMatches = content.match(/\{@html\s+([^}]+)\}/g) || [];
			for (const match of htmlMatches) {
				expect(match).not.toMatch(/user|input|query|url/i);
			}
		}
	});
});
