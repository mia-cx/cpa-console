<script lang="ts">
	import { authFilesApi as api } from '@/services/api';
	import { guardConfigConnection } from '@/services/api/configValue';
	import { normalizeOAuthProviderKey as normalize } from '@/utils/providerKeys';
	import { goto } from '$app/navigation';
	import { SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';
	import { onMount } from 'svelte';
	import type { OAuthModelAliasEntry } from '@/types';
	import { session, run, notify } from './session.svelte';
	import { Button } from './components/ui/button';
	let { alias, params }: { alias: boolean; params: URLSearchParams } = $props();
	type Rules = Record<string, OAuthModelAliasEntry[]>;
	let query = $state(''),
		custom = $state(''),
		busy = $state(false);
	let draft = $state<Rules>({}),
		base = $state<Rules>({}),
		catalog = $state<Record<string, string[]>>({});
	const provider = $derived(normalize(params.get('provider') || params.get('channel') || ''));
	const graph = $derived(['graph', 'diagram'].includes(params.get('view') ?? ''));
	const options = $derived(
		[
			...new Set([
				...Object.keys(draft),
				...session.files.map((f) => normalize(f.type || f.provider || '')),
				'codex',
				'claude',
				'antigravity',
				'gemini-cli',
				'copilot',
				provider
			])
		].filter(Boolean)
	);
	const scope = $derived(
		provider ? [provider] : options.filter((p) => draft[p]?.length || (graph && catalog[p]?.length))
	);
	const pending = $derived(
		Object.keys(draft).filter((p) => JSON.stringify(draft[p]) !== JSON.stringify(base[p] ?? []))
	);
	$effect(() => {
		session.dirty = pending.length > 0;
	});
	async function load() {
		const rules = alias
			? await api.getOauthModelAlias()
			: Object.fromEntries(
					Object.entries(await api.getOauthExcludedModels()).map(([p, models]) => [
						p,
						models.map((name) => ({ name, alias: '' }))
					])
				);
		base = rules;
		draft = structuredClone(rules);
	}
	onMount(() => {
		void run(load);
	});
	$effect(() => {
		const targets = graph ? options : [provider];
		for (const p of targets) {
			if (!p || Object.hasOwn(catalog, p)) continue;
			catalog[p] = [];
			void api
				.getModelDefinitions(p)
				.then((models) => {
					catalog[p] = [...new Set(models.map((m) => m.id))];
				})
				.catch(() => {
					// Custom providers may have no built-in definitions. The ledger still accepts model IDs.
					catalog[p] = [];
				});
		}
	});
	function select(p: string, diagram = false) {
		const next = new SvelteURLSearchParams();
		if (p) next.set('provider', normalize(p));
		if (diagram) next.set('view', 'graph');
		query = '';
		void goto(
			'#/auth-files/' +
				(alias ? 'oauth-model-alias' : 'oauth-excluded') +
				(next.size ? '?' + next : ''),
			{ replaceState: true }
		);
	}
	function add(p: string, name = '') {
		select(p);
		draft[p] = [...(draft[p] ?? []), { name, alias: '' }];
	}
	async function save() {
		const check = guardConfigConnection();
		for (const p of pending) {
			const names = draft[p].map((row) => (alias ? row.alias : row.name).trim().toLowerCase());
			if (
				draft[p].some((row) => !row.name.trim()) ||
				names.includes('') ||
				new SvelteSet(names).size !== names.length
			)
				throw Error(
					'Enter a model and a unique ' +
						(alias ? 'alias' : 'pattern') +
						' for each ' +
						p +
						' rule.'
				);
		}
		const removed = pending.filter((p) => !draft[p].length);
		if (removed.length && !confirm('Remove all rules for ' + removed.join(', ') + '?')) return;
		busy = true;
		try {
			for (const p of pending) {
				check();
				const rows = draft[p];
				if (alias) {
					if (rows.length) await api.saveOauthModelAlias(p, rows);
					else await api.deleteOauthModelAlias(p);
				} else if (rows.length)
					await api.saveOauthExcludedModels(
						p,
						rows.map((r) => r.name.trim())
					);
				else await api.deleteOauthExcludedEntry(p);
				base[p] = $state.snapshot(rows);
			}
			notify('Rules saved');
		} finally {
			busy = false;
		}
	}
</script>

<fieldset class="stack" disabled={busy}>
	<div class="line">
		<select aria-label="Provider" value={provider} onchange={(e) => select(e.currentTarget.value)}>
			<option value="">All providers</option>
			{#each options as p (p)}<option>{p}</option>{/each}
		</select>
		<input
			class="min-w-36 flex-1"
			aria-label="Custom provider"
			placeholder="Custom provider"
			bind:value={custom}
		/>
		<button
			disabled={!custom.trim()}
			onclick={() => {
				select(custom.trim());
				custom = '';
			}}
		>
			Choose
		</button>
	</div>
	<div class="line">
		<input
			class="min-w-36 flex-1"
			type="search"
			aria-label="Search rules"
			placeholder="Search models"
			bind:value={query}
		/>
		<button onclick={() => select(provider, !graph)}>{graph ? 'Ledger' : 'Graph'}</button>
		{#if provider}<Button onclick={() => add(provider)}>Add rule</Button>{/if}
	</div>
	{#each scope as p (p)}
		{const rows = $derived(draft[p] ?? [])}
		<section>
			<div class="between">
				<h2>{p}</h2>
				{#if !provider}<button onclick={() => add(p)}>Add rule</button>{/if}
				<button disabled={!rows.length} onclick={() => (draft[p] = [])}>Clear</button>
			</div>
			<datalist id={'models-' + p}>
				{#each catalog[p] ?? [] as name (name)}<option value={name}></option>{/each}
			</datalist>
			{#each rows as row, i (i)}
				{#if (row.name + ' ' + row.alias).toLowerCase().includes(query.toLowerCase())}
					{#if graph}<div class="row line">
							<strong>{row.name}</strong>
							{row.fork ? '↗' : '→'}
							{alias ? row.alias : 'Excluded'}
							{row.forceMapping ? '(forced)' : ''}
						</div>
					{:else}
						<div class="row stack">
							<div class="line">
								<label class="min-w-36 flex-1">
									Model<input list={'models-' + p} bind:value={row.name} />
								</label>
								{#if alias}<label class="min-w-36 flex-1">
										Alias<input bind:value={row.alias} />
									</label>{/if}
								<button class="self-end" onclick={() => rows.splice(i, 1)}>Remove</button>
							</div>
							{#if alias}<div class="line">
									<label class="min-w-36 flex-1">
										Display name<input bind:value={row.displayName} />
									</label><label class="line">
										<input type="checkbox" bind:checked={row.fork} />Fork
									</label><label class="line">
										<input type="checkbox" bind:checked={row.forceMapping} />Force mapping
									</label><label class="line">
										<input type="checkbox" bind:checked={row.openapi} />OpenAPI
									</label>
								</div>{/if}
						</div>
					{/if}{/if}
			{:else}<p>No rules for {p}.</p>{/each}
			{#if graph}
				{#each (catalog[p] ?? []).filter((m) => !rows.some((r) => r.name === m) && m
							.toLowerCase()
							.includes(query.toLowerCase())) as name (name)}
					<div class="row between">
						{name}<button onclick={() => add(p, name)}>{alias ? 'Add alias' : 'Exclude'}</button>
					</div>
				{/each}
			{/if}
		</section>
	{:else}<p>Choose a provider to add a rule.</p>{/each}
	<div class="line actions">
		<Button disabled={!session.dirty} onclick={() => run(save)}>Save rules</Button>
		<button disabled={!session.dirty} onclick={() => (draft = $state.snapshot(base))}>
			Discard
		</button>
		<a href="#/auth-files">Accounts</a>
	</div>
</fieldset>
