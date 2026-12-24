<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
</script>

<a class="skip-link" href="#main-content" data-testid="skip-link">{m.skip_to_content()}</a>

<style>
	.skip-link {
		position: fixed;
		top: 0.5rem;
		left: 0.5rem;
		/* Над сторінкою, але під модальними вікнами (від 1000). */
		z-index: 960;
		padding: 0.75rem 1.25rem;
		border-radius: 10px;
		background: var(--bg-card);
		color: var(--text-primary);
		border: 2px solid var(--accent-primary);
		font-weight: 700;
		text-decoration: none;
		transform: translateY(-200%);
	}

	.skip-link:focus {
		color: var(--text-primary);
		transform: none;
	}
</style>
