<script lang="ts">
	import { untrack } from 'svelte';
	import { session, run } from './session.svelte';
	import { quota, quotaProvider, readQuotas } from './quota.svelte';
	import { pageActions } from './ui.svelte';
	import { getQuotaCacheKey as id } from '@/utils/quota/identity';
	import {
		buildTimelineLanes,
		projectLane,
		timelineSpan,
		timelineCells,
		type TimelineMode
	} from '@/features/quota/quotaTimelineModel';
	import AccountCard from './AccountCard.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import Choice from './Choice.svelte';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import * as ToggleGroup from './components/ui/toggle-group';
	import {
		RefreshCw,
		Search,
		ChevronLeft,
		ChevronRight,
		LayoutGrid,
		CalendarDays,
		LogIn
	} from '@lucide/svelte';
	let query = $state(''),
		sort = $state('Provider'),
		mode = $state<TimelineMode>('weekly'),
		offset = $state(0),
		view = $state('cards');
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
	const busy = $derived(files.some((f) => quota.loading[id(f)]));
	const span = $derived(timelineSpan(mode, offset, Date.now()));
	const lanes = $derived(
		files.flatMap((f) =>
			buildTimelineLanes({
				name: id(f),
				displayName: f.email || f.name,
				provider: quotaProvider(f)!.type,
				quota: quota.reports[id(f)],
				maxPeriodHours: mode === 'session' ? 5 : span.days * 24
			})
		)
	);
	$effect(() => {
		if (session.files.length) untrack(() => void run(() => readQuotas(files)));
	});
	pageActions(actions);
</script>

{#snippet actions()}
	<Button disabled={busy} onclick={() => run(() => readQuotas(files))}>
		<RefreshCw class={busy ? 'animate-spin' : ''} />Refresh all
	</Button>
{/snippet}

<div class="grid gap-4">
	<div class="toolbar">
		<div class="relative min-w-48 flex-1">
			<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
			<Input
				class="pl-8"
				type="search"
				aria-label="Search accounts"
				placeholder="Search accounts"
				bind:value={query}
			/>
		</div>
		<Choice
			label="Sort"
			bind:value={sort}
			options={[
				{ value: 'Provider', label: 'Sort by provider' },
				{ value: 'Name', label: 'Sort by name' }
			]}
		/>
		<ToggleGroup.Root
			type="single"
			variant="outline"
			aria-label="View"
			bind:value={() => view, (v) => v && (view = v)}
		>
			<ToggleGroup.Item value="cards" aria-label="Cards"><LayoutGrid /></ToggleGroup.Item>
			<ToggleGroup.Item value="calendar" aria-label="Calendar"><CalendarDays /></ToggleGroup.Item>
		</ToggleGroup.Root>
	</div>
	{#if !files.length}
		<div class="grid place-items-center gap-3 rounded-xl border border-dashed py-14">
			<p class="text-muted-foreground">No accounts report quota</p>
			<Button href="#/oauth"><LogIn />Sign in to a provider</Button>
		</div>
	{:else if view === 'calendar'}
		<div class="toolbar">
			<ToggleGroup.Root
				type="single"
				variant="outline"
				aria-label="Window"
				bind:value={
					() => mode,
					(v) => {
						if (v) {
							mode = v as TimelineMode;
							offset = 0;
						}
					}
				}
			>
				<ToggleGroup.Item value="weekly">Week</ToggleGroup.Item>
				<ToggleGroup.Item value="session">5 hours</ToggleGroup.Item>
			</ToggleGroup.Root>
			<span class="ml-auto font-medium">
				{new Date(span.startMs).toLocaleDateString()} – {new Date(
					span.endMs - 1
				).toLocaleDateString()}
			</span>
			<Button variant="outline" size="icon" aria-label="Previous" onclick={() => offset--}>
				<ChevronLeft />
			</Button>
			<Button variant="outline" onclick={() => (offset = 0)}>Today</Button>
			<Button variant="outline" size="icon" aria-label="Next" onclick={() => offset++}>
				<ChevronRight />
			</Button>
		</div>
		<div class="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
			<div class="min-w-[720px]">
				<div class="flex border-b py-2 pr-4 pl-[220px] text-xs text-muted-foreground">
					{#each timelineCells(mode, span) as cell (cell.at)}<span class="flex-1">
							{new Date(cell.at).toLocaleString(
								'en',
								mode === 'weekly' ? { weekday: 'short', day: 'numeric' } : { hour: 'numeric' }
							)}
						</span>{/each}
				</div>
				<div class="rows">
					{#each lanes as lane, i (i)}<div class="flex items-center gap-3 py-2 pr-4 pl-4">
							<div class="flex w-48 shrink-0 items-center gap-2 text-sm">
								<ProviderBadge provider={lane.provider} />
								<span class="truncate">{lane.displayName}</span>
							</div>
							<div class="relative h-6 flex-1 rounded bg-muted/50">
								{#each projectLane(lane, span.startMs, span.endMs, Date.now(), mode) as w (w.startMs)}<div
										class={[
											'absolute flex h-full items-center overflow-hidden rounded px-1.5 text-[11px] font-medium whitespace-nowrap',
											w.state === 'live'
												? 'bg-primary text-primary-foreground'
												: 'bg-muted-foreground/25'
										]}
										style:left={w.leftPercent + '%'}
										style:width={w.widthPercent + '%'}
										title={'Resets ' + new Date(w.endMs).toLocaleString()}
									>
										{w.remaining !== null && w.widthPercent > 10
											? Math.round(w.remaining) + '% left'
											: ''}
									</div>{:else}<span class="px-2 text-xs leading-6 text-muted-foreground">
										No window reported
									</span>{/each}
							</div>
						</div>{/each}
				</div>
			</div>
		</div>
	{:else}
		<div class="cards">
			{#each files as f (id(f))}<AccountCard file={f} full />{/each}
		</div>
	{/if}
</div>
