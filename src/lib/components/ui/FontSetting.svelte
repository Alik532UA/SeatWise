<script lang="ts">
	import { FontController, systemFontName } from '#lib/controllers/FontController.svelte.ts';
	import * as m from '#lib/paraglide/messages.js';

	const font = new FontController();
	const baseName = systemFontName();
</script>

<div class="font-row">
	<span class="font-label">{m.font()}:</span>
	<div class="font-control" role="radiogroup" aria-label={m.font()}>
		<button
			type="button"
			class="font-btn"
			class:active={!font.zakon}
			onclick={() => font.choose(false)}
			aria-checked={!font.zakon}
			role="radio"
			data-testid="font-default"
		>
			{baseName}
		</button>
		<button
			type="button"
			class="font-btn"
			class:active={font.zakon}
			onclick={() => font.choose(true)}
			aria-checked={font.zakon}
			role="radio"
			data-testid="font-zakon"
		>
			Zakon
		</button>
	</div>
</div>

<style>
	.font-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.font-label {
		font-size: 0.9rem;
		color: var(--text-secondary);
	}

	.font-control {
		display: flex;
		gap: 0.25rem;
		padding: 0.25rem;
		border: 1px solid var(--border-color);
		border-radius: 10px;
		background: var(--bg-secondary);
	}

	.font-btn {
		min-height: 44px;
		padding: 0 1rem;
		border: none;
		border-radius: 8px;
		background: transparent;
		color: var(--text-primary);
		font: inherit;
		font-size: 0.9rem;
		font-weight: 600;
		cursor: pointer;
	}

	.font-btn.active {
		background: var(--accent-primary);
		color: #ffffff;
	}
</style>
