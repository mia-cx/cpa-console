<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { ArrowUp, ArrowDown, GripVertical } from '@lucide/svelte';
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
	class="stack"
	onsubmit={(e) => {
		e.preventDefault();
		void run(async () => {
			if (review) await save();
			else review = buildRoutingPlan(board, draft);
		});
	}}
>
	{#if review}
		<h2>Review changes</h2>
		{#each review.changes as c, i (i)}<div class="row">
				{c.kind === 'setting' ? c.field : members.get(c.memberKey)?.name + ' · ' + c.kind} · {String(
					c.from ?? 'Default'
				)} → {String(c.to ?? 'Default')}
			</div>{/each}
		{#if changed}<h3>Native harness</h3>
			<pre>{JSON.stringify(harnessMap(rows), null, 2)}</pre>{/if}
	{:else}
		<div class="grid gap-4 sm:grid-cols-2">
			<label>
				Model<select bind:value={model}>
					<option value="">
						All models
					</option>{#each collectModelOptions(board, catalog) as option (option)}<option>
							{option}
						</option>{/each}
				</select>
			</label>
			<label>
				Strategy<select bind:value={draft.settings.strategy}>
					{#each ROUTING_STRATEGIES as strategy (strategy)}<option>{strategy}</option>{/each}
				</select>
			</label>
			<label>
				Request retries<input
					type="number"
					min="0"
					required
					bind:value={draft.settings.requestRetry}
				/>
			</label>
			<label>
				Max retry credentials<input
					type="number"
					min="0"
					required
					bind:value={draft.settings.maxRetryCredentials}
				/>
			</label>
		</div>
		<label class="line">
			<input type="checkbox" bind:checked={draft.settings.sessionAffinity} />Session affinity
		</label>
		{#snippet gap(index: number)}
			{#if drag}
				<section
					aria-label="New tier"
					class="rounded-md border border-dashed py-2 text-center"
					ondragover={(e) => e.preventDefault()}
					ondrop={(e) => {
						e.preventDefault();
						draft.tiers = moveMember(draft.tiers, drag, { kind: 'gap', index });
						drag = '';
					}}
				>
					New tier
				</section>
			{/if}
		{/snippet}
		{@render gap(0)}
		{#each preview.tiers as tier, i (tier.tierId)}
			<section
				ondragover={(e) => e.preventDefault()}
				ondrop={(e) => {
					e.preventDefault();
					draft.tiers = moveMember(draft.tiers, drag, { kind: 'tier', tierId: tier.tierId });
				}}
				aria-label={'Tier ' + (i + 1)}
			>
				<h2>{i === 0 ? 'Primary' : 'Backup ' + i} · {tier.state}</h2>
				{#each tier.members as row (row.key)}
					{const member = $derived(members.get(row.key)!)}
					<div
						class="row between"
						draggable={!member.locked}
						ondragstart={() => (drag = row.key)}
						ondragend={() => (drag = '')}
						role="group"
						aria-label={member.name}
					>
						<div>
							<h3 class="line"><GripVertical size={16} />{member.name}</h3>
							<small>
								{member.family} · {row.state}
								{row.share !== null ? ' · ' + row.share.toFixed(1) + '%' : ''}
							</small>
						</div>
						{#if !member.locked}<div class="line">
								{#each member.weights as slot (slot.index)}
									<label class="w-24">
										Weight {member.weights.length > 1 ? slot.label : ''}<input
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
								<button
									type="button"
									aria-label={'Move ' + member.name + ' up'}
									disabled={!canStepMember(draft.tiers, row.key, 'up')}
									onclick={() => (draft.tiers = stepMember(draft.tiers, row.key, 'up'))}
								>
									<ArrowUp size={16} />
								</button>
								<button
									type="button"
									aria-label={'Move ' + member.name + ' down'}
									disabled={!canStepMember(draft.tiers, row.key, 'down')}
									onclick={() => (draft.tiers = stepMember(draft.tiers, row.key, 'down'))}
								>
									<ArrowDown size={16} />
								</button>
							</div>{/if}
					</div>
				{/each}
			</section>
			{@render gap(i + 1)}{:else}<a href="#/auth-files">Add an account</a>{/each}
		<details id="harness" open={edit}>
			<summary>Native harness</summary>
			{#each rows as row (row.provider)}
				<div class="row stack">
					<label>
						{row.provider}<select
							value={!row.restricted ? 'all' : row.allowed.length ? 'some' : 'none'}
							onchange={(e) => {
								const v = e.currentTarget.value;
								row.restricted = v !== 'all';
								row.allowed = v === 'none' ? [] : [...formats];
							}}
						>
							<option value="all">Unrestricted</option><option value="some">
								Selected formats
							</option><option value="none">Blocked</option>
						</select>
					</label>
					{#if row.restricted}<div class="line">
							{#each formats as format (format)}<label class="line">
									<input type="checkbox" bind:group={row.allowed} value={format} />{format}
								</label>{/each}
						</div>{/if}
				</div>
			{/each}
		</details>
	{/if}
	{#if session.dirty}<div class="actions line">
			<Button type="submit" disabled={busy}>
				{review ? 'Apply changes' : 'Review changes'}
			</Button>{#if review}<button type="button" onclick={() => (review = undefined)}>
					Edit
				</button>{/if}<button type="button" onclick={() => run(load)}>Discard and reload</button>
		</div>{/if}
</form>
