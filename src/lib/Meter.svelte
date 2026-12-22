<script lang="ts">
	import { tone, until } from './ui.svelte';
	/**
	 * One quota window: label, share used, a bar and the reset time.
	 * Accounts, Account quota and key policies all draw quota with this.
	 */
	let {
		label,
		used,
		reset,
		cap
	}: {
		label: string;
		/** Percent used, or null when the provider reports no figure. */
		used: number | null;
		reset?: number | string | null;
		/** A key's cap in percent of the pool; drawn as a tick on the bar. */
		cap?: number | null;
	} = $props();
	const fill = $derived(Math.max(0, Math.min(used ?? 0, 100)));
	const resets = $derived(until(reset));
</script>

<div class="grid gap-1.5">
	<div class="flex items-baseline justify-between gap-3 text-xs">
		<span class="truncate font-medium">{label}</span>
		<span class="shrink-0 text-muted-foreground">
			<span class="font-medium text-foreground">
				{used === null ? '—' : Math.round(used) + '%'}
			</span>
			used{resets ? ' · resets ' + resets : ''}
		</span>
	</div>
	<div
		role="meter"
		aria-label={label}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={used ?? undefined}
		data-slot="progress"
		title={reset ? 'Resets ' + new Date(reset).toLocaleString() : undefined}
		class="relative h-1.5 overflow-hidden rounded-full bg-muted"
	>
		<div class={['h-full rounded-full', tone(used)]} style:width={fill + '%'}></div>
		{#if cap !== undefined && cap !== null && cap < 100}
			<div
				class="absolute inset-y-0 w-0.5 bg-foreground/70"
				style:left={cap + '%'}
				aria-hidden="true"
			></div>
		{/if}
	</div>
</div>
