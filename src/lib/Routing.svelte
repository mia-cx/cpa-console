<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { ArrowUp, ArrowDown, GripVertical, ChevronRight } from '@lucide/svelte';
	import Choice from './Choice.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import { Input } from './components/ui/input';
	import { Switch } from './components/ui/switch';
	import { Checkbox } from './components/ui/checkbox';
	import { Badge } from './components/ui/badge';
	import * as Collapsible from './components/ui/collapsible';
	import { routingApi, buildRoutingBoard } from '@/services/api/routing';
	import { readNativeHarness } from '@/services/api/policies';
	import { guardConfigConnection } from '@/services/api/configValue';
	import { ROUTING_STRATEGIES, type RoutingModelCatalog, type RoutingPlan } from '@/types/routing';
	import {
		draftFromBoard,
		buildRoutingPlan,
		neededChannels,
		neededCredentialModels,
		collectModelOptions,
		resolveRoute,
		moveMember,
		stepMember,
		canStepMember
	} from '@/features/routing/logic';
	import { harnessMap, harnessRows, formats } from '@/features/routing/nativeHarness';
	import { session, run, message, notify } from './session.svelte';
	import { Button } from './components/ui/button';
	let { edit }: { edit: boolean } = $props();
	let board = $state(buildRoutingBoard({}, [])),
		draft = $state(draftFromBoard(buildRoutingBoard({}, []))),
		model = $state(''),
		drag = $state(''),
		review = $state<RoutingPlan>(),
		busy = $state(false);
	let snapshot = $state<Awaited<ReturnType<typeof readNativeHarness>>>(),
		rows = $state<ReturnType<typeof harnessRows>>([]),
		catalog = $state<RoutingModelCatalog>({ channels: {}, credentials: {} });
	const preview = $derived(resolveRoute(board, draft, catalog, model || null, Date.now()));
	const changed = $derived(
		!!snapshot &&
			JSON.stringify(rows) !== JSON.stringify(harnessRows(snapshot.value, board.members))
	);
	const members = $derived(new Map(board.members.map((m) => [m.key, m])));
	$effect(() => {
		session.dirty = changed || JSON.stringify(draft) !== JSON.stringify(draftFromBoard(board));
	});
	$effect(() => {
		if (edit && snapshot)
			void tick().then(() =>
				document.getElementById('harness')?.scrollIntoView({ block: 'center' })
			);
	});
	async function load() {
		const check = guardConfigConnection();
		const [raw, files, rules] = await Promise.all([
			routingApi.getRawConfig(),
			routingApi.listCredentials(),
			readNativeHarness()
		]);
		check();
		board = buildRoutingBoard(raw, files);
		draft = draftFromBoard(board);
		snapshot = rules;
		rows = harnessRows(rules.value, board.members);
		review = undefined;
		catalog = { channels: {}, credentials: {} };
		await Promise.all([
			routingApi.loadChannelModels(neededChannels(board), (k, v) => (catalog.channels[k] = v)),
			routingApi.loadCredentialModels(
				neededCredentialModels(board),
				(k, v) => (catalog.credentials[k] = v)
			)
		]);
	}
	onMount(() => {
		void run(load);
	});
	async function save() {
		if (!review || busy) return;
		busy = true;
		try {
			const check = guardConfigConnection();
			const result = await routingApi.applyPlan(board, review);
			check();
			// Advance the baseline for successful writes so a retry only sends pending changes.
			const applied = new Set(result.applied);
			for (const member of board.members) {
				if (!applied.has(member.key)) continue;
				member.priority = review.priorities[member.key] ?? member.priority;
				for (const slot of member.weights) slot.weight = draft.weights[member.key][slot.index];
			}
			if (applied.has('settings')) board.settings = { ...draft.settings };
			if (result.failed) {
				review = undefined;
				throw Error(
					result.applied.length +
						' changes applied. ' +
						message(result.failed.error) +
						' Retry or reload to reconcile.'
				);
			}
			if (changed && snapshot) {
				if (result.applied.length) draft = draftFromBoard(board);
				try {
					const latest = await readNativeHarness();
					check();
					if (JSON.stringify(latest.value) !== JSON.stringify(snapshot.value))
						throw Error('Native harness changed on the server. Reload before saving.');
					await latest.save(harnessMap(rows));
				} catch (e) {
					review = undefined;
					throw Error(
						(result.applied.length ? 'Routing saved. ' : '') +
							'Native harness failed. ' +
							message(e),
						{ cause: e }
					);
				}
			}
			check();
			await load();
			notify('Routing saved');
		} finally {
			busy = false;
		}
	}
</script>

<form
	class="grid gap-6"
	onsubmit={(e) => {
		e.preventDefault();
		void run(async () => {
			if (review) await save();
			else review = buildRoutingPlan(board, draft);
		});
	}}
>
	{#if review}
		<section class="grid gap-3">
			<h2>Review changes</h2>
			<div class="rows rounded-xl bg-card text-sm ring-1 ring-foreground/10">
				{#each review.changes as c, i (i)}<div class="flex flex-wrap gap-x-3 px-4 py-2.5">
						<span class="font-medium">
							{c.kind === 'setting' ? c.field : members.get(c.memberKey)?.name + ' · ' + c.kind}
						</span>
						<span class="text-muted-foreground">
							{String(c.from ?? 'Default')} →
							<span class="text-foreground">{String(c.to ?? 'Default')}</span>
						</span>
					</div>{/each}
			</div>
			{#if changed}<h3>Native harness</h3>
				<pre class="rounded-xl bg-card p-4 text-xs ring-1 ring-foreground/10">{JSON.stringify(
						harnessMap(rows),
						null,
						2
					)}</pre>{/if}
		</section>
	{:else}
		<section
			class="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:grid-cols-2 lg:grid-cols-4"
		>
			<div class="field">
				<label for="routing-model">Preview model</label>
				<Choice
					id="routing-model"
					class="w-full"
					bind:value={model}
					options={[{ value: '', label: 'All models' }, ...collectModelOptions(board, catalog)]}
				/>
			</div>
			<div class="field">
				<label for="routing-strategy">Strategy</label>
				<Choice
					id="routing-strategy"
					class="w-full"
					bind:value={draft.settings.strategy}
					options={[...ROUTING_STRATEGIES]}
				/>
			</div>
			<label class="field">
				<span>Request retries</span>
				<Input type="number" min="0" required bind:value={draft.settings.requestRetry} />
			</label>
			<label class="field">
				<span>Max retry accounts</span>
				<Input type="number" min="0" required bind:value={draft.settings.maxRetryCredentials} />
			</label>
			<label class="flex items-center gap-3 text-sm font-medium sm:col-span-2 lg:col-span-4">
				<Switch
					bind:checked={
						() => !!draft.settings.sessionAffinity, (v) => (draft.settings.sessionAffinity = v)
					}
				/>Keep a session on the same account
			</label>
		</section>
		{#snippet gap(index: number)}
			{#if drag}
				<section
					aria-label="New tier"
					class="rounded-xl border-2 border-dashed border-primary/40 py-3 text-center text-sm text-muted-foreground"
					ondragover={(e) => e.preventDefault()}
					ondrop={(e) => {
						e.preventDefault();
						draft.tiers = moveMember(draft.tiers, drag, { kind: 'gap', index });
						drag = '';
					}}
				>
					Drop here for a new tier
				</section>
			{/if}
		{/snippet}
		<div class="grid gap-3">
			{@render gap(0)}
			{#each preview.tiers as tier, i (tier.tierId)}
				<section
					class="rounded-xl bg-card ring-1 ring-foreground/10"
					ondragover={(e) => e.preventDefault()}
					ondrop={(e) => {
						e.preventDefault();
						draft.tiers = moveMember(draft.tiers, drag, { kind: 'tier', tierId: tier.tierId });
					}}
					aria-label={'Tier ' + (i + 1)}
				>
					<header class="flex items-center gap-2 border-b px-4 py-2.5">
						<h2 class="text-sm">{i === 0 ? 'Primary' : 'Backup ' + i}</h2>
						{#if tier.state !== 'active'}<Badge variant="secondary" class="capitalize">
								{tier.state}
							</Badge>{/if}
					</header>
					<div class="rows">
						{#each tier.members as row (row.key)}
							{const member = $derived(members.get(row.key)!)}
							<div
								class="flex flex-wrap items-center gap-3 px-4 py-2.5"
								draggable={!member.locked}
								ondragstart={() => (drag = row.key)}
								ondragend={() => (drag = '')}
								role="group"
								aria-label={member.name}
							>
								<GripVertical
									class={[
										'size-4 text-muted-foreground',
										member.locked ? 'invisible' : 'cursor-grab'
									]}
								/>
								<ProviderBadge provider={member.family} />
								<div class="grid min-w-0 flex-1">
									<span class="truncate font-medium">{member.name}</span>
									<span class="text-xs text-muted-foreground">
										<span class={row.state === 'serving' ? 'text-primary' : 'capitalize'}>
											{row.state}
										</span>{row.share !== null ? ' · ' + row.share.toFixed(1) + '% of traffic' : ''}
									</span>
								</div>
								{#if !member.locked}<div class="flex items-center gap-1">
										{#each member.weights as slot (slot.index)}
											<label class="flex items-center gap-2 text-xs text-muted-foreground">
												Weight{member.weights.length > 1 ? ' ' + slot.label : ''}
												<Input
													class="w-20"
													type="number"
													min="1"
													max="1000000"
													placeholder="1"
													value={draft.weights[row.key]?.[slot.index] ?? ''}
													oninput={(e) =>
														(draft.weights[row.key][slot.index] = e.currentTarget.value
															? Number(e.currentTarget.value)
															: null)}
												/>
											</label>
										{/each}
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={'Move ' + member.name + ' up'}
											disabled={!canStepMember(draft.tiers, row.key, 'up')}
											onclick={() => (draft.tiers = stepMember(draft.tiers, row.key, 'up'))}
										>
											<ArrowUp />
										</Button>
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={'Move ' + member.name + ' down'}
											disabled={!canStepMember(draft.tiers, row.key, 'down')}
											onclick={() => (draft.tiers = stepMember(draft.tiers, row.key, 'down'))}
										>
											<ArrowDown />
										</Button>
									</div>{/if}
							</div>
						{/each}
					</div>
				</section>
				{@render gap(i + 1)}{:else}
				<div class="grid place-items-center gap-3 rounded-xl border border-dashed py-12">
					<p class="text-muted-foreground">No accounts to route</p>
					<Button href="#/oauth">Sign in to a provider</Button>
				</div>{/each}
		</div>
		<Collapsible.Root id="harness" open={edit} class="rounded-xl bg-card ring-1 ring-foreground/10">
			<Collapsible.Trigger
				class="group flex w-full items-center gap-2 px-4 py-3 text-left font-semibold hover:text-primary"
			>
				<ChevronRight class="size-4 transition-transform group-data-[state=open]:rotate-90" />
				Native harness
			</Collapsible.Trigger>
			<Collapsible.Content class="rows border-t">
				{#each rows as row (row.provider)}
					<div class="grid gap-2 px-4 py-3">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<label for={'harness-' + row.provider} class="font-medium capitalize">
								{row.provider}
							</label>
							<Choice
								id={'harness-' + row.provider}
								class="w-48"
								value={!row.restricted ? 'all' : row.allowed.length ? 'some' : 'none'}
								options={[
									{ value: 'all', label: 'Unrestricted' },
									{ value: 'some', label: 'Selected formats' },
									{ value: 'none', label: 'Blocked' }
								]}
								onchange={(v) => {
									row.restricted = v !== 'all';
									row.allowed = v === 'none' ? [] : [...formats];
								}}
							/>
						</div>
						{#if row.restricted && row.allowed.length}<div class="flex flex-wrap gap-4">
								{#each formats as format (format)}<label class="flex items-center gap-2 text-sm">
										<Checkbox
											checked={row.allowed.includes(format)}
											onCheckedChange={(v) =>
												(row.allowed = v
													? [...row.allowed, format]
													: row.allowed.filter((f) => f !== format))}
										/>{format}
									</label>{/each}
							</div>{/if}
					</div>
				{/each}
			</Collapsible.Content>
		</Collapsible.Root>
	{/if}
	{#if session.dirty}<div class="savebar">
			<Button type="submit" disabled={busy}>
				{review ? 'Apply changes' : 'Review changes'}
			</Button>{#if review}<Button variant="outline" onclick={() => (review = undefined)}>
					Back to editing
				</Button>{/if}<Button variant="ghost" class="ml-auto" onclick={() => run(load)}>
				Discard changes
			</Button>
		</div>{/if}
</form>
