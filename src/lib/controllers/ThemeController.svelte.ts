import { createContext } from 'svelte';
import { browser } from '$app/env';
import { storage } from '#lib/services/storage.ts';

export type Theme = 'light' | 'dark';

export const COLOR_SCHEME: Readonly<Record<Theme, 'only light' | 'dark'>> = {
	light: 'only light',
	dark: 'dark'
};

export function themeFirstFrame(storagePrefix: string) {
	return { key: `${storagePrefix}theme`, fontKey: `${storagePrefix}font`, scheme: COLOR_SCHEME };
}

/**
 * Керує колірною темою додатку (light/dark).
 * Дотримується архітектурних стандартів UI-UX-v10 та STORAGE-NAMESPACE-v10.
 */
export class ThemeController {
	theme = $state<Theme>('light');

	constructor() {
		if (browser) {
			const saved = storage.get('theme');
			const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
			this.theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
		}
	}

	toggle() {
		this.theme = this.theme === 'dark' ? 'light' : 'dark';
		// Запис у сховище — у мутаторі, а не в ефекті (SVELTE-CORE § 1.9).
		if (browser) storage.set('theme', this.theme);
	}

	/**
	 * Синхронізує поточну тему з DOM (без перезапису системного вибору у сховищі).
	 * Має викликатися всередині $effect у компоненті.
	 */
	sync() {
		if (!browser) return;

		document.documentElement.setAttribute('data-theme', this.theme);

		const meta = document.querySelector('meta[name="color-scheme"]');
		if (meta) {
			meta.setAttribute('content', COLOR_SCHEME[this.theme]);
		}
	}
}

/** get кидає missing_context, якщо провайдер не поставив контекст вище за деревом (SVELTE-CORE § 3.3). */
export const [getThemeController, setThemeController] = createContext<ThemeController>();
