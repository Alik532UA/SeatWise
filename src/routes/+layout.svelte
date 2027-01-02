<script lang="ts">
	import { onMount } from 'svelte';
	import {
		ThemeController,
		setThemeController,
		themeFirstFrame
	} from '#lib/controllers/ThemeController.svelte.ts';
	import { UIController, setUIController } from '#lib/controllers/UIController.svelte.ts';
	import {
		SeatingController,
		setSeatingController
	} from '#lib/controllers/SeatingController.svelte.ts';
	import { errorLogger } from '#lib/services/errorLogger.ts';
	import SkipLink from '#lib/components/ui/SkipLink.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import SettingsModal from '#lib/components/ui/SettingsModal.svelte';
	import ParticipantScheduleModal from '#lib/components/ui/ParticipantScheduleModal.svelte';
	import ServiceLayer from '#lib/components/ui/ServiceLayer.svelte';
	import { STORAGE_PREFIX } from '#lib/services/storagePrefix.ts';
	import '../app.css';

	let { children } = $props();

	const theme = new ThemeController();
	const firstFrame = themeFirstFrame(STORAGE_PREFIX);
	const ui = new UIController();
	const seating = new SeatingController();

	setThemeController(theme);
	setUIController(ui);
	setSeatingController(seating);

	onMount(() => {
		const onRejection = (e: PromiseRejectionEvent) => {
			errorLogger.logError(e.reason instanceof Error ? e.reason : new Error(String(e.reason)), {
				component: 'unhandledRejection'
			});
		};
		const onWindowError = (e: ErrorEvent) => {
			if (e.message && e.message.includes('ResizeObserver loop')) return;
			errorLogger.logError(e.error || e.message, { component: 'windowError' });
		};
		window.addEventListener('unhandledrejection', onRejection);
		window.addEventListener('error', onWindowError);

		return () => {
			window.removeEventListener('unhandledrejection', onRejection);
			window.removeEventListener('error', onWindowError);
		};
	});

	$effect(() => {
		theme.sync();
	});

	$effect(() => {
		seating.saveState();
	});
</script>

<svelte:head>
	<meta name="theme-first-frame" content={JSON.stringify(firstFrame)} />
</svelte:head>

<div class="app-layout" data-theme={theme.theme}>
	<SkipLink />
	<Header />
	<main id="main-content" tabindex="-1">
		{@render children()}
	</main>
	<SettingsModal />
	<ParticipantScheduleModal />
	<ServiceLayer />
</div>

<style>
	.app-layout {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		background-color: var(--bg-primary);
		color: var(--text-primary);
		transition:
			background-color 0.2s,
			color 0.2s;
	}

	main {
		flex: 1;
		padding: 1rem clamp(0.75rem, 2vw, 2.5rem);
		width: 100%;
		max-width: 100%;
		box-sizing: border-box;
	}

	/* Фокус сюди ставить лише посилання «Перейти до вмісту»: рамка довкола всієї сторінки зайва. */
	main:focus {
		outline: none;
	}
</style>
