import { createContext } from 'svelte';
import { measureCoverage } from '../algorithms/seating';
import { runSeating, type SeatingRun } from '../services/seatingRunner';
import type { SeatingPlan } from '../types/seating';
import * as m from '../paraglide/messages';
import { storage } from '#lib/services/storage.ts';

function isSeatingPlan(value: unknown): value is SeatingPlan {
	return (
		Array.isArray(value) &&
		value.every(
			(round) =>
				Array.isArray(round) &&
				round.every(
					(table) =>
						Array.isArray(table) &&
						table.every((participant) => Number.isInteger(participant) && participant > 0)
				)
		)
	);
}

/**
 * Варіанти маркування столів або гостей/місць.
 */
export type NamingMode = 'letters' | 'numbers';

/**
 * Варіанти кольорової схеми столів:
 * - 'monochrome': єдиний фірмовий акцентний колір (за замовчуванням)
 * - 'palette': різні гармонійні кольори для кожного столу
 */
export type TableColorMode = 'monochrome' | 'palette';

/**
 * Гармонійна палітра для розрізнення столів (16 кольорів).
 */
export const TABLE_PALETTE = [
	'#2563eb', // 1. Blue
	'#059669', // 2. Emerald
	'#7c3aed', // 3. Violet
	'#d97706', // 4. Amber
	'#db2777', // 5. Rose / Magenta
	'#0891b2', // 6. Cyan
	'#ea580c', // 7. Orange
	'#4f46e5', // 8. Indigo
	'#0d9488', // 9. Teal
	'#e11d48', // 10. Crimson Red
	'#65a30d', // 11. Lime
	'#9333ea', // 12. Purple
	'#0284c7', // 13. Sky Blue
	'#ca8a04', // 14. Golden Yellow
	'#c026d3', // 15. Fuchsia
	'#475569' // 16. Slate / Steel
];

/**
 * Перетворює числовий індекс (0-based) у бієктивне літерне позначення:
 * 0 -> A, 1 -> B, ..., 25 -> Z, 26 -> AA, 27 -> AB...
 */
export function indexToLetter(index: number): string {
	if (index < 0) return '';
	let result = '';
	let num = index;
	while (num >= 0) {
		result = String.fromCharCode(65 + (num % 26)) + result;
		num = Math.floor(num / 26) - 1;
	}
	return result;
}

/**
 * Інформація про розміщення учасника в окремому раунді.
 */
export interface ParticipantRoundInfo {
	roundIndex: number;
	roundNumber: number;
	tableIndex: number;
	tableLabel: string;
	tableColor: string;
	companions: number[];
}

export class SeatingController {
	totalPeople = $state(36);
	tableCount = $state(6);
	tableCapacity = $state(6);
	namesInput = $state('');
	rounds: SeatingPlan = $state([]);
	errorMessage = $state('');
	isCalculating = $state(false);
	isCopied = $state(false);
	private run: SeatingRun | null = null;

	/**
	 * Крос-раундове підсвічування та вибір учасника.
	 */
	hoveredParticipantId = $state<number | null>(null);
	selectedParticipantId = $state<number | null>(null);
	searchQuery = $state('');
	isParticipantModalOpen = $state(false);
	modalParticipantId = $state<number | null>(null);
	isParticipantCopied = $state(false);
	isParticipantCopyFailed = $state(false);

	/**
	 * Активний ID учасника (наведений або зафіксований).
	 */
	activeParticipantId = $derived(this.hoveredParticipantId ?? this.selectedParticipantId);

	/**
	 * Режими нумерації столів та учасників/місць.
	 * За замовчуванням: столи — літери (A, B, C...), гості — цифри (1, 2, 3...).
	 */
	tableNaming = $state<NamingMode>('letters');
	participantNaming = $state<NamingMode>('numbers');
	tableColorMode = $state<TableColorMode>('monochrome');

	constructor() {
		const savedColorMode = storage.get('table_color_mode') as TableColorMode | null;
		if (savedColorMode === 'monochrome' || savedColorMode === 'palette') {
			this.tableColorMode = savedColorMode;
		}

		const savedTable = storage.get('table_naming') as NamingMode | null;
		if (savedTable === 'letters' || savedTable === 'numbers') {
			this.tableNaming = savedTable;
		}

		const savedParticipant = storage.get('participant_naming') as NamingMode | null;
		if (savedParticipant === 'letters' || savedParticipant === 'numbers') {
			this.participantNaming = savedParticipant;
		}

		const savedTotal = storage.get('total_people');
		if (savedTotal && !isNaN(Number(savedTotal))) {
			const parsed = Number(savedTotal);
			if (parsed > 0) this.totalPeople = parsed;
		}

		const savedCount = storage.get('table_count');
		if (savedCount && !isNaN(Number(savedCount))) {
			const parsed = Number(savedCount);
			if (parsed > 0) this.tableCount = parsed;
		}

		const savedCapacity = storage.get('table_capacity');
		if (savedCapacity && !isNaN(Number(savedCapacity))) {
			const parsed = Number(savedCapacity);
			if (parsed > 0) this.tableCapacity = parsed;
		}

		const savedNames = storage.get('names_input');
		if (savedNames !== null) {
			this.namesInput = savedNames;
		}

		const savedRounds = storage.getJSON('rounds', isSeatingPlan);
		if (savedRounds) this.rounds = savedRounds;
	}

	/**
	 * Зберігає стан параметрів та результатів розсадки у сховище.
	 */
	saveState() {
		storage.set('total_people', String(this.totalPeople));
		storage.set('table_count', String(this.tableCount));
		storage.set('table_capacity', String(this.tableCapacity));
		storage.set('names_input', this.namesInput);
		storage.setJSON('rounds', this.rounds);
	}

	setTableNaming(mode: NamingMode) {
		this.tableNaming = mode;
		storage.set('table_naming', mode);
	}

	setParticipantNaming(mode: NamingMode) {
		this.participantNaming = mode;
		storage.set('participant_naming', mode);
	}

	setTableColorMode(mode: TableColorMode) {
		this.tableColorMode = mode;
		storage.set('table_color_mode', mode);
	}

	setHoveredParticipant(id: number | null) {
		this.hoveredParticipantId = id;
	}

	toggleSelectedParticipant(id: number) {
		if (this.selectedParticipantId === id) {
			this.selectedParticipantId = null;
		} else {
			this.selectedParticipantId = id;
		}
	}

	clearSelection() {
		this.selectedParticipantId = null;
		this.hoveredParticipantId = null;
		this.searchQuery = '';
	}

	openParticipantModal(id: number) {
		this.modalParticipantId = id;
		this.selectedParticipantId = id;
		this.isParticipantModalOpen = true;
		this.isParticipantCopied = false;
		this.isParticipantCopyFailed = false;
	}

	closeParticipantModal() {
		this.isParticipantModalOpen = false;
	}

	/**
	 * Отримує повний індивідуальний розклад учасника за всіма раундами.
	 */
	getParticipantSchedule(id: number): ParticipantRoundInfo[] {
		if (typeof id !== 'number' || isNaN(id) || this.rounds.length === 0) {
			return [];
		}

		const schedule: ParticipantRoundInfo[] = [];

		this.rounds.forEach((round, rIndex) => {
			for (let tIndex = 0; tIndex < round.length; tIndex++) {
				const table = round[tIndex];
				if (table.includes(id)) {
					schedule.push({
						roundIndex: rIndex,
						roundNumber: rIndex + 1,
						tableIndex: tIndex,
						tableLabel: this.getTableLabel(tIndex),
						tableColor: this.getTableColor(tIndex),
						companions: table.filter((personId) => personId !== id)
					});
					break;
				}
			}
		});

		return schedule;
	}

	/**
	 * Форматує персональний план гостя у зручний текст для месенджерів.
	 */
	formatParticipantScheduleText(id: number): string {
		const schedule = this.getParticipantSchedule(id);
		if (schedule.length === 0) return '';

		const name = this.getParticipantName(id);
		let text = `${m.app_title()}\n`;
		text += `${m.participant_schedule()}: ${name} (#${id})\n`;
		text += `-----------------------------------\n\n`;

		schedule.forEach((item) => {
			const companionNames = item.companions.map((cId) => this.getParticipantName(cId)).join(', ');
			text += `${m.round()} ${item.roundNumber}: ${m.table()} ${item.tableLabel}\n`;
			if (companionNames) {
				text += `  ${m.companions()}: ${companionNames}\n`;
			}
			text += `\n`;
		});

		return text.trim();
	}

	/**
	 * Копіює персональний маршрут учасника в буфер обміну.
	 */
	async copyParticipantSchedule(id: number) {
		const text = this.formatParticipantScheduleText(id);
		if (!text) return;

		this.isParticipantCopied = false;
		this.isParticipantCopyFailed = false;
		try {
			await navigator.clipboard.writeText(text);
			this.isParticipantCopied = true;
			setTimeout(() => {
				this.isParticipantCopied = false;
			}, 2000);
		} catch (e) {
			console.error('Failed to copy participant schedule:', e);
			this.isParticipantCopyFailed = true;
		}
	}

	/**
	 * Отримує колір для столу за його індексом.
	 * Якщо режим 'palette' - повертає унікальний колір з гармонійної палітри,
	 * якщо 'monochrome' - повертає стандартний CSS accent.
	 */
	getTableColor(index: number): string {
		if (this.tableColorMode === 'palette') {
			return TABLE_PALETTE[index % TABLE_PALETTE.length];
		}
		return 'var(--accent-primary)';
	}

	/**
	 * Отримує мітку/назву столу за його індексом (0-based).
	 */
	getTableLabel(index: number): string {
		if (this.tableNaming === 'letters') {
			return indexToLetter(index);
		}
		return (index + 1).toString();
	}

	/**
	 * Отримує мітку гостя за замовчуванням (коли ім'я не задано).
	 */
	getParticipantDefaultName(id: number): string {
		if (typeof id !== 'number' || isNaN(id)) return '';
		if (this.participantNaming === 'letters') {
			return indexToLetter(id - 1);
		}
		return String(id);
	}

	/** Введені імена за номером гостя. Порожній рядок лишає місце без імені, а не зсуває наступних. */
	private customNames = $derived(this.namesInput.split('\n').map((n) => n.trim()));

	/** Чи має гість ім'я, відмінне від позначення за замовчуванням. */
	hasCustomName(id: number): boolean {
		const name = this.customNames[id - 1];
		return !!name && name !== this.getParticipantDefaultName(id);
	}

	/**
	 * Список імен учасників, отриманий з поля вводу або згенерований за замовчуванням.
	 */
	participantNames = $derived.by(() => {
		const list: string[] = [];
		for (let i = 1; i <= this.totalPeople; i++) {
			list.push(this.getParticipantName(i));
		}
		return list;
	});

	/**
	 * Швидкий пошук учасників за запитом (номер або ім'я).
	 */
	filteredParticipants = $derived.by(() => {
		const query = this.searchQuery.trim().toLowerCase();
		if (!query) return [];

		const matches: Array<{ id: number; name: string }> = [];
		// Шукаємо серед гостей готового плану, навіть якщо кількість людей уже змінили.
		const people = this.coverage.people || this.totalPeople;
		for (let i = 1; i <= people; i++) {
			const name = this.getParticipantName(i);
			const label = String(i);
			if (
				name.toLowerCase().includes(query) ||
				label === query ||
				this.getParticipantDefaultName(i).toLowerCase() === query
			) {
				matches.push({ id: i, name });
				if (matches.length >= 8) break;
			}
		}
		return matches;
	});

	/**
	 * Отримує ім'я або позначення учасника за його ID (1-N).
	 */
	getParticipantName(id: number): string {
		return this.customNames[id - 1] || this.getParticipantDefaultName(id);
	}

	/**
	 * Отримує ініціали або коротке позначення учасника за його ID.
	 */
	getInitials(id: number): string {
		const name = this.getParticipantName(id);
		// Якщо це число або коротка літера (A, B, AA тощо)
		if (!isNaN(Number(name)) || /^[A-Z]{1,3}$/.test(name)) return name;

		const parts = name.split(' ').filter((p) => p.length > 0);
		if (parts.length >= 2) {
			return (parts[0][0] + parts[1][0]).toUpperCase();
		}
		return name.substring(0, 2).toUpperCase();
	}

	/**
	 * Форматує план розсадки у текстовий вигляд.
	 */
	formatAsText(): string {
		if (this.rounds.length === 0) return '';

		let text = `${m.app_title()}\n`;
		// Числа беруться з плану: поля вводу могли змінити вже після розрахунку.
		const tables = Math.max(
			...this.rounds.map((round) => round.filter((t) => t.length > 0).length)
		);
		const seats = Math.max(...this.rounds.flat().map((table) => table.length));
		text += `${m.total_people()}: ${this.coverage.people}, ${m.table_count()}: ${tables}, ${m.table_capacity()}: ${seats}\n`;
		if (!this.isComplete) {
			text += `${m.coverage_partial({ rounds: this.rounds.length, percent: this.coveragePercent })}\n`;
		}
		text += `-----------------------------------\n\n`;

		this.rounds.forEach((round, roundIdx) => {
			text += `${m.round().toUpperCase()} ${roundIdx + 1}\n`;
			const activeTables = round.filter((t) => t.length > 0);
			activeTables.forEach((table, tableIdx) => {
				const names = table.map((id) => this.getParticipantName(id)).join(', ');
				text += `${m.table()} ${this.getTableLabel(tableIdx)}: ${names}\n`;
			});
			text += `\n`;
		});

		return text.trim();
	}

	/**
	 * Копіює результати в буфер обміну.
	 */
	async copyToClipboard() {
		const text = this.formatAsText();
		if (!text) return;

		this.isCopied = false;
		try {
			await navigator.clipboard.writeText(text);
			this.isCopied = true;
			if (this.errorMessage === m.error_copy_failed()) this.errorMessage = '';
			setTimeout(() => {
				this.isCopied = false;
			}, 2000);
		} catch (err) {
			console.error('Failed to copy: ', err);
			this.errorMessage = m.error_copy_failed();
		}
	}

	/**
	 * Чи справді зустрінуться всі: пошук зупиняється на межі раундів, і план буває неповним.
	 */
	coverage = $derived(measureCoverage(this.rounds));
	isComplete = $derived(this.coverage.coveredPairs >= this.coverage.totalPairs);
	/** Униз, а не до найближчого: 99,6 % — це ще не «всі». */
	coveragePercent = $derived(
		this.isComplete
			? 100
			: Math.floor((100 * this.coverage.coveredPairs) / this.coverage.totalPairs)
	);

	/**
	 * Динамічно розраховує максимальну кількість унікальних зустрічей серед усіх учасників.
	 */
	maxPeopleMet = $derived.by(() => {
		if (this.rounds.length === 0) return 0;

		let maxMeetings = 0;
		for (let p = 1; p <= this.totalPeople; p++) {
			const met = new Set<number>();
			for (const round of this.rounds) {
				for (const table of round) {
					if (table.includes(p)) {
						for (const member of table) {
							if (member !== p) met.add(member);
						}
						break;
					}
				}
			}
			if (met.size > maxMeetings) maxMeetings = met.size;
		}
		return maxMeetings;
	});

	/**
	 * Виконує розрахунок розсадки.
	 */
	async calculate() {
		this.run?.cancel();
		this.isCalculating = false;
		this.errorMessage = '';

		// Відмова не чіпає попередній план: очищення одразу стерло б його і зі сховища.
		if (this.totalPeople > this.tableCount * this.tableCapacity) {
			this.errorMessage = m.error_max_capacity({ max: this.tableCount * this.tableCapacity });
			return;
		}

		this.rounds = [];
		this.isCalculating = true;
		const run = runSeating({
			totalPeople: this.totalPeople,
			tableCount: this.tableCount,
			tableCapacity: this.tableCapacity
		});
		this.run = run;

		const plan = await run.plan;
		if (plan === null) return;
		this.rounds = plan;
		this.isCalculating = false;
		this.saveState();
	}

	/**
	 * Скидає стан до початкових значень.
	 */
	reset() {
		this.run?.cancel();
		this.totalPeople = 36;
		this.tableCount = 6;
		this.tableCapacity = 6;
		this.namesInput = '';
		this.rounds = [];
		this.errorMessage = '';
		this.isCalculating = false;

		storage.remove('total_people');
		storage.remove('table_count');
		storage.remove('table_capacity');
		storage.remove('names_input');
		storage.remove('rounds');
	}
}

/** get кидає missing_context, якщо провайдер не поставив контекст вище за деревом (SVELTE-CORE § 3.3). */
export const [getSeatingController, setSeatingController] = createContext<SeatingController>();
