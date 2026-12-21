<script lang="ts">
	import { apiKeyUsageApi, modelsApi } from '@/services/api';
	import { session, run } from './session.svelte';
	import { traffic } from './traffic';
	import { onMount } from 'svelte';
	import { ArrowUpRight } from '@lucide/svelte';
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

<div class="between">
	<h2>Requests</h2>
	<span class="muted">
		{data.minutes ? 'Last ' + data.minutes + ' minutes' : 'No recent requests'}
	</span>
</div>
<div class="metrics">
	{#each [['Total', fmt(data.total)], ['Per minute', data.minutes ? (data.total / data.minutes).toFixed(1) : '—'], ['Successful', fmt(data.success)], ['Failed', fmt(data.failed)]] as metric (metric[0])}
		<div><span class="muted">{metric[0]}</span><strong>{metric[1]}</strong></div>
	{/each}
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
	<div class="between muted text-xs">
		<span>{data.buckets[0].time?.split('-')[0]}</span><span>10 min per bar</span><span>
			{data.buckets.at(-1)?.time?.split('-').at(-1)}
		</span>
	</div>
{/if}
<h2 class="mt-9">Provider health</h2>
<div class="scroll">
	<table>
		<thead>
			<tr>
				<th>Provider</th><th>Credentials</th><th>Successful</th><th>Failed</th><th>Success rate</th>
			</tr>
		</thead><tbody>
			{#each data.providers as row (row.name)}<tr>
					<td class="capitalize">{row.name}</td><td>{row.count}</td><td>{fmt(row.success)}</td><td>
						{fmt(row.failed)}
					</td><td>
						{row.success + row.failed
							? ((100 * row.success) / (row.success + row.failed)).toFixed(1) + '%'
							: '—'}
					</td>
				</tr>{:else}<tr><td colspan="5"><a href="#/oauth">Connect an account</a></td></tr>{/each}
		</tbody>
	</table>
</div>
<div class="mt-7 grid gap-x-8 sm:grid-cols-2">
	{#each [['Client keys', session.config.apiKeys?.length ?? 0, '/api-keys'], ['Accounts', session.files.length, '/auth-files'], ['Models', models ?? '—', '/system'], ['Routing', session.config.routingStrategy || 'round-robin', '/routing']] as link (link[0])}
		<a class="row between" href={'#' + link[2]}>
			<span>{link[0]}</span><span class="line">{link[1]} <ArrowUpRight size={15} /></span>
		</a>
	{/each}
</div>

<style>
	.metrics {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		margin: 1.25rem 0;
		gap: 1rem;
	}
	strong {
		font-size: clamp(22px, 3vw, 34px);
		display: block;
		letter-spacing: -0.04em;
		font-weight: 550;
	}
	.chart {
		height: 184px;
		display: flex;
		align-items: end;
		gap: clamp(3px, 0.6vw, 12px);
		background: repeating-linear-gradient(to top, var(--border) 0 1px, transparent 1px 25%);
		margin-bottom: 8px;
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
	@media (max-width: 550px) {
		.metrics {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
