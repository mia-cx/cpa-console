<script lang="ts">
	import { apiKeyUsageApi, modelsApi } from '@/services/api';
	import { session, run } from './session.svelte';
	import { traffic } from './traffic';
	import { onMount } from 'svelte';
	import { ArrowUpRight } from '@lucide/svelte';
	import * as Table from './components/ui/table';
	import ProviderBadge from './ProviderBadge.svelte';
	let usage = $state<Awaited<ReturnType<typeof apiKeyUsageApi.getUsage>>>({});
	let models = $state<number>();
	onMount(() => {
		void run(async () => {
			usage = await apiKeyUsageApi.getUsage();
		});
		void run(async () => {
			models = (await modelsApi.fetchModels(session.base, session.config.apiKeys?.[0])).length;
		});
	});
	const data = $derived(traffic(usage, session.files));
	const fmt = (n: number) => n.toLocaleString('en');
</script>

<div class="grid gap-6">
	<section class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Requests">
		{#each [['Requests', fmt(data.total)], ['Per minute', data.minutes ? (data.total / data.minutes).toFixed(1) : '—'], ['Successful', fmt(data.success)], ['Failed', fmt(data.failed)]] as metric (metric[0])}
			<div class="grid gap-1 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
				<span class="text-sm text-muted-foreground">{metric[0]}</span>
				<strong
					class={[
						'text-2xl font-semibold tracking-tight sm:text-3xl',
						metric[0] === 'Failed' && data.failed && 'text-destructive'
					]}
				>
					{metric[1]}
				</strong>
			</div>
		{/each}
	</section>
	<section class="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
		<div class="flex items-baseline justify-between gap-3">
			<h2>Traffic</h2>
			<span class="text-sm text-muted-foreground">
				{data.minutes ? 'Last ' + data.minutes + ' minutes' : 'No recent requests'}
			</span>
		</div>
		{#if data.buckets.length}
			<div class="chart">
				{#each data.buckets as b, i (i)}
					<div
						class="bar"
						title={(b.time || '') + ' · ' + b.success + ' successful, ' + b.failed + ' failed'}
					>
						<div class="bg-destructive" style:height={(b.failed / data.peak) * 100 + '%'}></div>
						<div class="bg-primary" style:height={(b.success / data.peak) * 100 + '%'}></div>
					</div>
				{/each}
			</div>
			<div class="flex justify-between text-xs text-muted-foreground">
				<span>{data.buckets[0].time?.split('-')[0]}</span>
				<span class="flex gap-3">
					<span class="flex items-center gap-1.5">
						<span class="size-2 rounded-full bg-primary"></span>Successful
					</span>
					<span class="flex items-center gap-1.5">
						<span class="size-2 rounded-full bg-destructive"></span>Failed
					</span>
				</span>
				<span>{data.buckets.at(-1)?.time?.split('-').at(-1)}</span>
			</div>
		{/if}
	</section>
	<section class="grid gap-3">
		<h2>Provider health</h2>
		<div class="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head class="pl-4">Provider</Table.Head>
						<Table.Head class="text-right">Accounts</Table.Head>
						<Table.Head class="text-right">Successful</Table.Head>
						<Table.Head class="text-right">Failed</Table.Head>
						<Table.Head class="pr-4 text-right">Success rate</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.providers as row (row.name)}
						{const rate = $derived(
							row.success + row.failed ? (100 * row.success) / (row.success + row.failed) : null
						)}
						<Table.Row>
							<Table.Cell class="pl-4"><ProviderBadge provider={row.name} /></Table.Cell>
							<Table.Cell class="text-right">{row.count}</Table.Cell>
							<Table.Cell class="text-right">{fmt(row.success)}</Table.Cell>
							<Table.Cell class={['text-right', row.failed && 'text-destructive']}>
								{fmt(row.failed)}
							</Table.Cell>
							<Table.Cell class="pr-4 text-right font-medium">
								{rate === null ? '—' : rate.toFixed(1) + '%'}
							</Table.Cell>
						</Table.Row>
					{:else}<Table.Row>
							<Table.Cell colspan={5} class="py-8 text-center">
								<a href="#/oauth">Sign in to a provider</a>
							</Table.Cell>
						</Table.Row>{/each}
				</Table.Body>
			</Table.Root>
		</div>
	</section>
	<section class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Shortcuts">
		{#each [['Client keys', session.config.apiKeys?.length ?? 0, '/api-keys'], ['Accounts', session.files.length, '/auth-files'], ['Models', models ?? '—', '/system'], ['Routing', session.config.routingStrategy || 'round-robin', '/routing']] as link (link[0])}
			<a
				data-slot="link"
				class="group grid gap-1 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:ring-primary/40"
				href={'#' + link[2]}
			>
				<span class="flex items-center justify-between text-sm text-muted-foreground">
					{link[0]}<ArrowUpRight
						class="size-4 opacity-0 transition-opacity group-hover:opacity-100"
					/>
				</span>
				<span class="truncate text-lg font-semibold">{link[1]}</span>
			</a>
		{/each}
	</section>
</div>

<style>
	.chart {
		height: 184px;
		display: flex;
		align-items: end;
		gap: clamp(2px, 0.5vw, 8px);
		background: repeating-linear-gradient(to top, var(--border) 0 1px, transparent 1px 25%);
	}
	.bar {
		flex: 1;
		height: 100%;
		display: flex;
		flex-direction: column;
		justify-content: end;
		overflow: hidden;
	}
	.bar div {
		border-radius: 3px 3px 0 0;
	}
</style>
