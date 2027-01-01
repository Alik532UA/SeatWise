import { browser } from '$app/env';
import { STORAGE_PREFIX } from './storagePrefix';

export type StorageKey =
	| 'theme'
	| 'font'
	| 'skin'
	| 'onboarding_completed'
	| 'table_color_mode'
	| 'table_naming'
	| 'participant_naming'
	| 'total_people'
	| 'table_count'
	| 'table_capacity'
	| 'names_input'
	| 'rounds'
	| 'debug_mode'
	| 'logs_history';

type StorageArea = 'localStorage' | 'sessionStorage';

function report(area: StorageArea, operation: string, key: string, error: unknown): void {
	console.warn(`[storage] ${area} ${operation} failed for "${key}"`, error);
}

/**
 * Ізольований фасад доступу до Web Storage (STORAGE-NAMESPACE-v10 § 1).
 * Усі ключі автоматично отримують префікс проєкту для поточного середовища.
 */
function createStore(area: StorageArea) {
	let available = true;

	function open(): Storage | null {
		if (!browser || !available) return null;
		try {
			return window[area];
		} catch (error) {
			available = false;
			report(area, 'access', '*', error);
			return null;
		}
	}

	const store = {
		get(key: StorageKey): string | null {
			const storage = open();
			if (!storage) return null;
			try {
				return storage.getItem(STORAGE_PREFIX + key);
			} catch (error) {
				report(area, 'read', key, error);
				return null;
			}
		},

		set(key: StorageKey, value: string): boolean {
			const storage = open();
			if (!storage) return false;
			try {
				storage.setItem(STORAGE_PREFIX + key, value);
				return true;
			} catch (error) {
				report(area, 'write', key, error);
				return false;
			}
		},

		remove(key: StorageKey): boolean {
			const storage = open();
			if (!storage) return false;
			try {
				storage.removeItem(STORAGE_PREFIX + key);
				return true;
			} catch (error) {
				report(area, 'remove', key, error);
				return false;
			}
		},

		clear(): number {
			const storage = open();
			if (!storage) return 0;
			try {
				const ownedKeys: string[] = [];
				for (let index = 0; index < storage.length; index++) {
					const key = storage.key(index);
					if (key?.startsWith(STORAGE_PREFIX)) ownedKeys.push(key);
				}
				for (const key of ownedKeys) storage.removeItem(key);
				return ownedKeys.length;
			} catch (error) {
				report(area, 'clear', STORAGE_PREFIX, error);
				return 0;
			}
		},

		getJSON<T>(key: StorageKey, isValid: (value: unknown) => value is T): T | null {
			const raw = store.get(key);
			if (raw === null) return null;
			try {
				const value: unknown = JSON.parse(raw);
				return isValid(value) ? value : null;
			} catch (error) {
				report(area, 'JSON read', key, error);
				return null;
			}
		},

		setJSON(key: StorageKey, value: unknown): boolean {
			try {
				const raw = JSON.stringify(value);
				if (typeof raw !== 'string') {
					report(area, 'JSON write', key, new TypeError('Value is not JSON-serializable'));
					return false;
				}
				return store.set(key, raw);
			} catch (error) {
				report(area, 'JSON write', key, error);
				return false;
			}
		}
	};

	return store;
}

export const storage = createStore('localStorage');
export const sessionStore = createStore('sessionStorage');
