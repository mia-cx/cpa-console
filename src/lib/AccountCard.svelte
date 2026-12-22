<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { AuthFileItem } from '@/types';
	import { getQuotaCacheKey as id } from '@/utils/quota/identity';
	import { quota, quotaProvider, plan, readQuota } from './quota.svelte';
	import { run } from './session.svelte';
	import QuotaCard from './QuotaCard.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import RequestStrip from './RequestStrip.svelte';
	import { Button } from './components/ui/button';
	import { Badge } from './components/ui/badge';
	import { Skeleton } from './components/ui/skeleton';
	import { RefreshCw, TriangleAlert } from '@lucide/svelte';
	/**
	 * One account: identity, health, recent requests and quota windows.
	 * Accounts passes selection and actions; Account quota passes `full` for balances and credits.
	 */
	let {
		file,
		select,
		actions,
		footer,
		full = false
	}: {
		file: AuthFileItem;
		select?: Snippet;
		actions?: Snippet;
		footer?: Snippet;
		full?: boolean;
	} = $props();
	const key = $derived(id(file));
	const report = $derived(quota.reports[key]);
	const loading = $derived(!!quota.loading[key]);
	const tier = $derived(report ? plan(report) : undefined);
	const problem = $derived(
		!!(file.unavailable || file.recovery?.requiresSignIn || file.status === 'error')
	);
</script>

<article
	class={[
		'flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10',
		file.disabled && 'opacity-70'
	]}
>
	<header class="flex items-start gap-3">
		{@render select?.()}
		<div class="grid min-w-0 flex-1 gap-1">
			<div class="flex min-w-0 items-center gap-2">
				<ProviderBadge provider={file.type || file.provider || ''} />
				<h3 class="truncate" title={file.email || file.name}>{file.email || file.name}</h3>
			</div>
			<div
				class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
			>
				{#if file.email}<span class="truncate font-mono">{file.name}</span>{/if}
				{#if tier}<Badge variant="outline" class="capitalize">{tier}</Badge>{/if}
				{#if file.disabled}<Badge variant="secondary">Disabled</Badge>{/if}
				{#if problem}<Badge variant="destructive">
						{file.recovery?.requiresSignIn ? 'Sign-in needed' : 'Unavailable'}
					</Badge>{/if}
			</div>
		</div>
		{@render actions?.()}
	</header>
	{#if file.statusMessage}
		<p class="flex gap-2 text-xs text-muted-foreground">
			<TriangleAlert class="mt-0.5 size-3.5 shrink-0 text-warning" />{file.statusMessage}
		</p>
	{/if}
	{#each file.cooldownSnapshot?.records ?? [] as r, i (i)}
		<p class="text-xs text-muted-foreground">
			Cooling down · {r.reason} · until {new Date(r.retryAt).toLocaleTimeString()}
		</p>
	{/each}
	{#if !full}
		<RequestStrip
			buckets={file.recentRequests ?? []}
			success={file.successCount ?? 0}
			failed={file.failureCount ?? 0}
		/>
	{/if}
	{#if quotaProvider(file)}
		<section class="grid gap-3" aria-label="Quota">
			{#if report}
				<QuotaCard {file} q={report} {full} refresh={() => readQuota(file)} />
			{:else if loading}
				<Skeleton class="h-6 w-full" /><Skeleton class="h-6 w-full" />
			{/if}
		</section>
	{/if}
	<footer class="mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
		{@render footer?.()}
		{#if quotaProvider(file)}
			<Button
				variant="ghost"
				size="sm"
				class="ml-auto"
				disabled={loading}
				onclick={() => run(() => readQuota(file))}
			>
				<RefreshCw class={loading ? 'animate-spin' : ''} />
				{loading ? 'Refreshing' : 'Refresh quota'}
			</Button>
		{/if}
	</footer>
</article>
