<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
	import type { SeatingController } from '#lib/controllers/SeatingController.svelte.ts';

	/** Чесне слово про неповний план. За повного плану не показує нічого. */
	let { seating }: { seating: SeatingController } = $props();
</script>

{#if seating.rounds.length > 0 && !seating.isComplete}
	<p class="coverage-note" role="status" data-testid="coverage-note">
		{m.coverage_partial({ rounds: seating.rounds.length, percent: seating.coveragePercent })}
	</p>
{/if}

<style>
	.coverage-note {
		margin: 0 0 1rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--accent-primary);
		border-radius: 8px;
		font-weight: 600;
		line-height: 1.4;
	}
</style>
