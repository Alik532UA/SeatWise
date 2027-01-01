import { browser } from '$app/env';
import { storage } from '#lib/services/storage.ts';

/**
 * Вибір шрифту. Типовий — Zakon: він стоїть у CSS без жодного атрибута, а
 * відмова — `data-font="previous"` на <html>, яку до першого кадру виставляє
 * скрипт у `app.html`.
 */
export class FontController {
	zakon = $state(browser ? storage.get('font') !== 'previous' : true);

	choose(zakon: boolean) {
		this.zakon = zakon;
		storage.set('font', zakon ? 'zakon' : 'previous');
		if (!browser) return;
		if (zakon) document.documentElement.removeAttribute('data-font');
		else document.documentElement.setAttribute('data-font', 'previous');
	}
}
