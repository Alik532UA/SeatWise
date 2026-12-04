import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore, storage } from './storage';
import { STORAGE_PREFIX } from './storagePrefix';

const { runtime } = vi.hoisted(() => ({ runtime: { browser: false } }));

vi.mock('$app/env', () => ({
	get browser() {
		return runtime.browser;
	}
}));

class MemoryStorage implements Storage {
	private values = new Map<string, string>();

	get length(): number {
		return this.values.size;
	}

	clear(): void {
		this.values.clear();
	}

	getItem(key: string): string | null {
		return this.values.get(key) ?? null;
	}

	key(index: number): string | null {
		return [...this.values.keys()][index] ?? null;
	}

	removeItem(key: string): void {
		this.values.delete(key);
	}

	setItem(key: string, value: string): void {
		this.values.set(key, value);
	}
}

describe('SeatWise Storage Facade (STORAGE-NAMESPACE-v10)', () => {
	let local: MemoryStorage;
	let session: MemoryStorage;

	beforeEach(() => {
		runtime.browser = true;
		local = new MemoryStorage();
		session = new MemoryStorage();
		vi.stubGlobal('window', { localStorage: local, sessionStorage: session });
	});

	afterEach(() => {
		runtime.browser = false;
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('uses an isolated prefix for the active environment', () => {
		const env = import.meta.env.VITE_ENV ?? (import.meta.env.DEV ? 'dev' : 'prod');
		expect(STORAGE_PREFIX).toBe(env === 'prod' ? 'seatwise_' : `seatwise-${env}_`);
		expect(STORAGE_PREFIX.endsWith('_')).toBe(true);
	});

	it('does not access storage during SSR', () => {
		runtime.browser = false;
		expect(storage.get('theme')).toBeNull();
		expect(storage.set('theme', 'dark')).toBe(false);
		expect(storage.remove('theme')).toBe(false);
		expect(storage.clear()).toBe(0);
	});

	it('prefixes local and session storage keys and returns write status', () => {
		expect(storage.set('theme', 'dark')).toBe(true);
		expect(sessionStore.set('logs_history', '[]')).toBe(true);
		expect(local.getItem(`${STORAGE_PREFIX}theme`)).toBe('dark');
		expect(session.getItem(`${STORAGE_PREFIX}logs_history`)).toBe('[]');
	});

	it('validates JSON and safely rejects malformed or wrong-shaped values', () => {
		const isSeatingPlan = (value: unknown): value is number[][][] =>
			Array.isArray(value) &&
			value.every(
				(round) =>
					Array.isArray(round) &&
					round.every(
						(table) =>
							Array.isArray(table) && table.every((participant) => Number.isInteger(participant))
					)
			);

		expect(
			storage.setJSON('rounds', [
				[
					[1, 2],
					[3, 4]
				]
			])
		).toBe(true);
		expect(storage.getJSON('rounds', isSeatingPlan)).toEqual([
			[
				[1, 2],
				[3, 4]
			]
		]);
		local.setItem(`${STORAGE_PREFIX}rounds`, '{"unexpected":true}');
		expect(storage.getJSON('rounds', isSeatingPlan)).toBeNull();
		local.setItem(`${STORAGE_PREFIX}rounds`, '{');
		expect(storage.getJSON('rounds', isSeatingPlan)).toBeNull();
	});

	it('clears only keys belonging to this environment prefix', () => {
		local.setItem(`${STORAGE_PREFIX}theme`, 'dark');
		local.setItem(`${STORAGE_PREFIX}rounds`, '[]');
		local.setItem('neighbor_theme', 'light');

		expect(storage.clear()).toBe(2);
		expect(local.getItem(`${STORAGE_PREFIX}theme`)).toBeNull();
		expect(local.getItem('neighbor_theme')).toBe('light');
	});

	it('returns false when a storage write exceeds the available quota', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		local.setItem = () => {
			throw new DOMException('quota exceeded', 'QuotaExceededError');
		};

		expect(storage.set('theme', 'dark')).toBe(false);
	});

	it('does not throw when browser storage access is blocked or serialization fails', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.stubGlobal('window', {
			get localStorage() {
				throw new DOMException('blocked', 'SecurityError');
			},
			sessionStorage: session
		});

		expect(storage.set('theme', 'dark')).toBe(false);
		expect(storage.get('theme')).toBeNull();
		expect(storage.clear()).toBe(0);
		expect(storage.setJSON('rounds', BigInt(1))).toBe(false);
	});
});
