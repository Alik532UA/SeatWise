// vite.config.ts — канонічний файл (CODE-QUALITY § 1.1.1)
import adapter from '@sveltejs/adapter-static';

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import { sveltekit, type Config as SvelteKitConfig } from '@sveltejs/kit/vite';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };
const basePath = (process.env.BASE_PATH ?? '/SeatWise') as '' | `/${string}`;
const fallback = process.env.VITE_ENV === 'dev' ? undefined : '404.html';

function commit() {
	if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);

	try {
		return execSync('git rev-parse --short HEAD', {
			encoding: 'utf8',
			stdio: ['pipe', 'pipe', 'ignore']
		}).trim();
	} catch {
		return 'local';
	}
}

const VERSION_NAME = `${pkg.version}+${commit()}`;
const asBrowserSees = (text: string) => text.replace(/\r\n?/g, '\n');

/**
 * Хеші інлайн-скриптів app.html — з файлу, під час збірки.
 */
const inlineScriptHashes = (): Array<`sha256-${string}`> => {
	try {
		return [
			...readFileSync(new URL('./src/app.html', import.meta.url), 'utf8').matchAll(
				/<script\b(?![^>]*\ssrc\s*=)[^>]*>([\s\S]*?)<\/script\s*>/gi
			)
		].map(
			(m) =>
				`sha256-${createHash('sha256')
					.update(asBrowserSees(m[1] ?? ''))
					.digest('base64')}` as `sha256-${string}`
		);
	} catch {
		return [];
	}
};

const csp: NonNullable<Parameters<typeof sveltekit>[0]>['csp'] = {
	mode: 'auto',
	directives: {
		'default-src': ['self'],
		'script-src': ['self', ...inlineScriptHashes()],
		'style-src': ['self', 'unsafe-inline'],
		'img-src': ['self', 'data:'],
		'connect-src': ['self'],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['self']
	}
};

export const svelteKitConfig = {
	compilerOptions: {
		runes: ({ filename }: { filename: string }) =>
			filename.split(/[/\\]/).includes('node_modules') ? undefined : true
	},
	adapter: adapter({ pages: 'build', assets: 'build', fallback }),
	paths: { base: basePath, relative: false },
	version: { name: VERSION_NAME, pollInterval: 60_000 },
	prerender: { entries: ['*'] as Array<'*' | `/${string}`> },
	csp
} satisfies SvelteKitConfig;

export default defineConfig({
	plugins: [
		sveltekit(svelteKitConfig),
		paraglideVitePlugin({ project: './project.inlang', outdir: './src/lib/paraglide' })
	],
	define: {
		__APP_VERSION__: JSON.stringify(pkg.version)
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
