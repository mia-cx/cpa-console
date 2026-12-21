<script lang="ts">
	import { untrack } from 'svelte';
	import { session, run } from './session.svelte';
	import { quotaProvider, type Quota } from './quota';
	import { getQuotaCacheKey as id } from '@/utils/quota/identity';
	import {
		buildTimelineLanes,
		projectLane,
		timelineSpan,
		timelineCells,
		type TimelineMode
	} from '@/features/quota/quotaTimelineModel';
	import type { AuthFileItem } from '@/types';
	import QuotaCard from './QuotaCard.svelte';
	import { Button } from './components/ui/button';
	import { guardConfigConnection } from '@/services/api/configValue';
	let reports = $state<Record<string, Quota>>({}),
		loading = $state<Record<string, boolean>>({}),
		query = $state(''),
		sort = $state('Provider'),
		mode = $state<TimelineMode>('weekly'),
		offset = $state(0),
		calendar = $state(false);
	const files = $derived(
		session.files
			.filter(
				(f) =>
					quotaProvider(f) &&
					[f.name, f.email, f.type].join(' ').toLowerCase().includes(query.toLowerCase())
			)
			.sort((a, b) =>
				sort === 'Name'
					? a.name.localeCompare(b.name)
					: String(a.type).localeCompare(String(b.type))
			)
	);
	const span = $derived(timelineSpan(mode, offset, Date.now()));
	const lanes = $derived(
		files.flatMap((f) =>
			buildTimelineLanes({
				name: id(f),
				displayName: f.email || f.name,
				provider: quotaProvider(f)!.type,
				quota: reports[id(f)],
				maxPeriodHours: mode === 'session' ? 5 : span.days * 24
			})
		)
	);
	async function read(f: AuthFileItem) {
		const key = id(f);
		if (loading[key]) return;
		loading[key] = true;
		try {
			reports[key] = await quotaProvider(f)!.read(f);
		} finally {
			loading[key] = false;
		}
	}
	async function all() {
		const check = guardConfigConnection(),
			list = files.slice();
		while (list.length) {
			check();
			await Promise.all(list.splice(0, 4).map(read));
		}
	}
	$effect(() => {
		if (session.files.length)
			untrack(() => {
				void run(all);
			});
	});
</script>

<div class="stack">
	<div class="line">
		<input
			class="min-w-44 flex-1"
			type="search"
			aria-label="Search accounts"
			placeholder="Search accounts"
			bind:value={query}
		/><select aria-label="Sort" bind:value={sort}>
			<option>Provider</option><option>Name</option>
		</select><button onclick={() => (calendar = !calendar)}>
			{calendar ? 'Quota cards' : 'Calendar'}
		</button><Button onclick={() => run(all)}>Refresh all</Button>
	</div>
	{#if calendar}
		<div class="line">
			<select aria-label="Window" bind:value={mode} onchange={() => (offset = 0)}>
				<option value="weekly">Weekly</option><option value="session">Session</option>
			</select><button onclick={() => offset--}>Previous</button><button
				onclick={() => (offset = 0)}
			>
				Today
			</button><button onclick={() => offset++}>Next</button>
		</div>
		<h2>
			{new Date(span.startMs).toLocaleDateString()} – {new Date(
				span.endMs - 1
			).toLocaleDateString()}
		</h2>
		<div class="scroll">
			<div class="min-w-[670px]">
				<div class="flex">
					{#each timelineCells(mode, span) as cell (cell.at)}<small class="flex-1">
							{new Date(cell.at).toLocaleString(
								'en',
								mode === 'weekly' ? { weekday: 'short', day: 'numeric' } : { hour: 'numeric' }
							)}
						</small>{/each}
				</div>
				{#each lanes as lane, i (i)}<div class="row">
						{lane.displayName} · {lane.provider}
						<div class="relative h-6">
							{#each projectLane(lane, span.startMs, span.endMs, Date.now(), mode) as w (w.startMs)}<div
									class={[
										'absolute h-full rounded border border-background',
										w.state === 'live' ? 'bg-primary text-primary-foreground' : 'bg-muted'
									]}
									style:left={w.leftPercent + '%'}
									style:width={w.widthPercent + '%'}
									title={new Date(w.endMs).toLocaleString()}
								>
									{w.remaining !== null && w.widthPercent > 10
										? Math.round(w.remaining) + '% left'
										: ''}
								</div>{:else}<small>No window reported</small>{/each}
						</div>
					</div>{/each}
			</div>
		</div>
	{:else}
		<div class="cards">
			{#each files as f (id(f))}<article class="row stack">
					<div class="between">
						<h2 class="capitalize">{f.type}</h2>
						<button disabled={loading[id(f)]} onclick={() => run(() => read(f))}>
							{loading[id(f)] ? 'Refreshing…' : 'Refresh'}
						</button>
					</div>
					<span>{f.email || f.name}</span>
					{#if reports[id(f)]}<QuotaCard file={f} q={reports[id(f)]} refresh={() => read(f)} />{/if}
				</article>{:else}<a href="#/oauth">Connect an account</a>{/each}
		</div>
	{/if}
</div>
