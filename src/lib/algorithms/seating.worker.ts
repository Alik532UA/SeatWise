import { planSeating } from './seating';
import type { SeatingConfig } from '../types/seating';

/** Розрахунок поза головним потоком: 200 людей — це понад секунду, і сторінка на цей час завмирала. */
self.onmessage = (event: MessageEvent<SeatingConfig>) => {
	self.postMessage(planSeating(event.data));
};
