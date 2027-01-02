import { browser } from '$app/env';
import { storage } from '#lib/services/storage.ts';

/**
 * Вибір шрифту. Типовий — системний; Zakon вмикає людина, і тоді на <html>
 * стоїть `data-font="zakon"`, який до першого кадру виставляє скрипт у `app.html`.
 */
export class FontController {
	zakon = $state(browser ? storage.get('font') === 'zakon' : false);

	choose(zakon: boolean) {
		this.zakon = zakon;
		storage.set('font', zakon ? 'zakon' : 'default');
		if (!browser) return;
		if (zakon) document.documentElement.setAttribute('data-font', 'zakon');
		else document.documentElement.removeAttribute('data-font');
	}
}

/** Назва системного шрифту пристрою: перелік у CSS бере саме його. */
export function systemFontName(): string {
	const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
	if (/Android/.test(agent)) return 'Roboto';
	if (/Mac|iPhone|iPad/.test(agent)) return 'San Francisco';
	if (/Windows/.test(agent)) return 'Segoe UI';
	return 'Sans Serif';
}
