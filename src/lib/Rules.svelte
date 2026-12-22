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
	import { Input } from './components/ui/input';
	import { Switch } from './components/ui/switch';
	import { Badge } from './components/ui/badge';
	import * as ToggleGroup from './components/ui/toggle-group';
	import { Plus, Search, X } from '@lucide/svelte';
	import Choice from './Choice.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import { pageActions, ask } from './ui.svelte';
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
	pageActions(actions);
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
		if (
			removed.length &&
			!(await ask({
				title: 'Remove all rules for ' + removed.join(', ') + '?',
				action: 'Remove rules'
			}))
		)
			return;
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

{#snippet actions()}
	<Button variant="outline" href="#/auth-files">Accounts</Button>
	{#if provider}<Button onclick={() => add(provider)}><Plus />Add rule</Button>{/if}
{/snippet}

<fieldset class="grid gap-4" disabled={busy}>
	<div class="toolbar">
		<Choice
			label="Provider"
			value={provider}
			options={[{ value: '', label: 'All providers' }, ...options]}
			onchange={(v) => select(v)}
		/>
		<div class="flex gap-2">
			<Input
				class="w-40"
				aria-label="Other provider"
				placeholder="Other provider"
				bind:value={custom}
				onkeydown={(e) => {
					if (e.key === 'Enter' && custom.trim()) {
						select(custom.trim());
						custom = '';
					}
				}}
			/>
			<Button
				variant="outline"
				disabled={!custom.trim()}
				onclick={() => {
					select(custom.trim());
					custom = '';
				}}
			>
				Open
			</Button>
		</div>
		<div class="relative min-w-40 flex-1">
			<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
			<Input
				class="pl-8"
				type="search"
				aria-label="Search rules"
				placeholder="Search models"
				bind:value={query}
			/>
		</div>
		<ToggleGroup.Root
			type="single"
			variant="outline"
			aria-label="View"
			value={graph ? 'graph' : 'list'}
			onValueChange={(v) => v && (v === 'graph') !== graph && select(provider, v === 'graph')}
		>
			<ToggleGroup.Item value="list">List</ToggleGroup.Item>
			<ToggleGroup.Item value="graph">Graph</ToggleGroup.Item>
		</ToggleGroup.Root>
	</div>
	{#each scope as p (p)}
		{const rows = $derived(draft[p] ?? [])}
		<section class="rounded-xl bg-card ring-1 ring-foreground/10">
			<header class="flex items-center gap-2 border-b px-4 py-2.5">
				<ProviderBadge provider={p} />
				<span class="text-sm text-muted-foreground">
					{rows.length === 1 ? '1 rule' : rows.length + ' rules'}
				</span>
				<span class="ml-auto flex gap-1">
					{#if !provider}<Button variant="ghost" size="sm" onclick={() => add(p)}>
							<Plus />Add rule
						</Button>{/if}
					<Button variant="ghost" size="sm" disabled={!rows.length} onclick={() => (draft[p] = [])}>
						Clear
					</Button>
				</span>
			</header>
			<datalist id={'models-' + p}>
				{#each catalog[p] ?? [] as name (name)}<option value={name}></option>{/each}
			</datalist>
			<div class="rows">
				{#each rows as row, i (i)}
					{#if (row.name + ' ' + row.alias).toLowerCase().includes(query.toLowerCase())}
						{#if graph}<div class="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
								<code class="font-medium">{row.name}</code>
								<span class="text-muted-foreground">→</span>
								{#if alias}<code>{row.alias}</code>{:else}<Badge variant="destructive">
										Excluded
									</Badge>{/if}
								{#if row.fork}<Badge variant="outline">Keeps original</Badge>{/if}
								{#if row.forceMapping}<Badge variant="outline">Forced</Badge>{/if}
							</div>
						{:else}
							<div class="grid gap-3 px-4 py-3">
								<div class="flex flex-wrap items-end gap-2">
									<label class="field min-w-40 flex-1">
										<span>{alias ? 'Model' : 'Model pattern'}</span>
										<Input class="font-mono" list={'models-' + p} bind:value={row.name} />
									</label>
									{#if alias}<label class="field min-w-40 flex-1">
											<span>Alias</span><Input class="font-mono" bind:value={row.alias} />
										</label>{/if}
									<Button
										variant="ghost"
										size="icon"
										aria-label={'Remove ' + (row.name || 'rule')}
										onclick={() => rows.splice(i, 1)}
									>
										<X />
									</Button>
								</div>
								{#if alias}<div class="flex flex-wrap items-center gap-x-5 gap-y-2">
										<label class="field min-w-40 flex-1">
											<span>Display name</span><Input
												bind:value={row.displayName}
												placeholder="Optional"
											/>
										</label>
										<label class="flex items-center gap-2 text-sm">
											<Switch
												size="sm"
												bind:checked={() => !!row.fork, (v) => (row.fork = v)}
											/>Keep the original model
										</label>
										<label class="flex items-center gap-2 text-sm">
											<Switch
												size="sm"
												bind:checked={() => !!row.forceMapping, (v) => (row.forceMapping = v)}
											/>Force mapping
										</label>
										<label class="flex items-center gap-2 text-sm">
											<Switch
												size="sm"
												bind:checked={() => !!row.openapi, (v) => (row.openapi = v)}
											/>OpenAPI
										</label>
									</div>{/if}
							</div>
						{/if}{/if}
				{:else}<p class="px-4 py-3 text-sm text-muted-foreground">No rules</p>{/each}
				{#if graph}
					{#each (catalog[p] ?? []).filter((m) => !rows.some((r) => r.name === m) && m
								.toLowerCase()
								.includes(query.toLowerCase())) as name (name)}
						<div class="flex items-center justify-between gap-2 px-4 py-2 text-sm">
							<code class="text-muted-foreground">{name}</code>
							<Button variant="ghost" size="sm" onclick={() => add(p, name)}>
								{alias ? 'Add alias' : 'Exclude'}
							</Button>
						</div>
					{/each}
				{/if}
			</div>
		</section>
	{:else}<div
			class="grid place-items-center rounded-xl border border-dashed py-12 text-muted-foreground"
		>
			Choose a provider to add a rule
		</div>{/each}
	{#if session.dirty}<div class="savebar">
			<Button onclick={() => run(save)}>Save rules</Button>
			<Button variant="ghost" class="ml-auto" onclick={() => (draft = $state.snapshot(base))}>
				Discard changes
			</Button>
		</div>{/if}
</fieldset>
