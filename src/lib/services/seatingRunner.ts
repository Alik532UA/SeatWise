import { planSeating } from '../algorithms/seating';
import type { SeatingConfig, SeatingPlan } from '../types/seating';

export interface SeatingRun {
	/** `null` — розрахунок скасували, і відповіді вже ніхто не чекає. */
	plan: Promise<SeatingPlan | null>;
	cancel: () => void;
}

/**
 * Рахує у Web Worker, а де його немає або він не запустився — тут же, після паузи,
 * за яку встигає з'явитися «Розрахунок...».
 */
export function runSeating(config: SeatingConfig): SeatingRun {
	let cancel = () => {};
	const plan = new Promise<SeatingPlan | null>((resolve) => {
		let worker: Worker | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const finish = (result: SeatingPlan | null) => {
			worker?.terminate();
			worker = null;
			clearTimeout(timer);
			resolve(result);
		};
		const here = () => {
			worker?.terminate();
			worker = null;
			timer = setTimeout(() => finish(planSeating(config)), 50);
		};
		cancel = () => finish(null);

		if (typeof Worker === 'undefined') {
			here();
			return;
		}
		try {
			worker = new Worker(new URL('../algorithms/seating.worker.ts', import.meta.url), {
				type: 'module'
			});
			worker.onmessage = (event: MessageEvent<SeatingPlan>) => finish(event.data);
			worker.onerror = here;
			worker.postMessage(config);
		} catch {
			here();
		}
	});
	return { plan, cancel };
}
