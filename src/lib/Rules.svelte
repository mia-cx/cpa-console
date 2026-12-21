<script lang="ts">
	import { authFilesApi as api } from '@/services/api';
	import { SvelteSet } from 'svelte/reactivity';
	import { onMount } from 'svelte';
	import type { OAuthModelAliasEntry } from '@/types';
	import { session, run, canLeave } from './session.svelte';
	import { Button } from './components/ui/button';
	let { alias, params }: { alias: boolean; params: URLSearchParams } = $props();
	let provider = $state(''),
		query = $state(''),
		graph = $state(false),
		custom = $state('');
	let aliases = $state<Record<string, OAuthModelAliasEntry[]>>({}),
		excluded = $state<Record<string, string[]>>({}),
		rows = $state<OAuthModelAliasEntry[]>([]),
		base = $state('[]');
	const options = $derived(
		[
			...new Set([
				...Object.keys(alias ? aliases : excluded),
				...session.files.map((f) => f.type || f.provider || ''),
				'codex',
				'claude',
				'antigravity',
				'gemini-cli',
				'copilot',
				provider
			])
		].filter(Boolean)
	);
	$effect(() => {
		session.dirty = JSON.stringify(rows) !== base;
	});
	function pick(p: string) {
		provider = p;
		query = '';
		rows = structuredClone(
			$state.snapshot(
				alias ? (aliases[p] ?? []) : (excluded[p] ?? []).map((name) => ({ name, alias: '' }))
			)
		);
		base = JSON.stringify(rows);
	}
	async function load() {
		if (alias) aliases = await api.getOauthModelAlias();
		else excluded = await api.getOauthExcludedModels();
		pick(provider || params.get('provider') || params.get('channel') || options[0]);
	}
	onMount(() => {
		graph = ['diagram', 'graph'].includes(params.get('view') ?? '');
		void run(load);
	});
	async function save() {
		const seen = new SvelteSet<string>();
		for (const row of rows) {
			const key = row.name.trim() + '|' + row.alias.trim();
			if (!row.name.trim() || (alias && !row.alias.trim()) || seen.has(key))
				throw Error('Enter unique model rules.');
			seen.add(key);
		}
		if (!rows.length && !confirm('Remove all rules for ' + provider + '?')) return;
		if (alias) {
			if (rows.length) await api.saveOauthModelAlias(provider, rows);
			else await api.deleteOauthModelAlias(provider);
		} else if (rows.length)
			await api.saveOauthExcludedModels(
				provider,
				rows.map((r) => r.name.trim())
			);
		else await api.deleteOauthExcludedEntry(provider);
		await load();
	}
</script>

<div class="stack">
	<div class="line">
		<select
			aria-label="Provider"
			value={provider}
			onchange={(e) => {
				if (canLeave()) pick(e.currentTarget.value);
				else e.currentTarget.value = provider;
			}}
		>
			{#each options as p (p)}<option>{p}</option>{/each}
		</select>
		<input
			class="min-w-36 flex-1"
			aria-label="Custom provider"
			placeholder="Custom provider"
			bind:value={custom}
		/><button
			disabled={!custom.trim()}
			onclick={() => {
				if (canLeave()) {
					pick(custom.trim().toLowerCase());
					custom = '';
				}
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
		/><button onclick={() => (graph = !graph)}>{graph ? 'Ledger' : 'Graph'}</button>
		<Button
			onclick={() => {
				query = '';
				graph = false;
				rows.push({ name: '', alias: '' });
			}}
		>
			Add rule
		</Button>
	</div>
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
						<label class="min-w-36 flex-1">Model<input bind:value={row.name} /></label>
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
	{:else}<p>No rules for {provider}.</p>{/each}
	<div class="line actions">
		<Button disabled={!session.dirty} onclick={() => run(save)}>Save rules</Button><button
			disabled={!session.dirty}
			onclick={() => pick(provider)}
		>
			Discard
		</button><button disabled={!rows.length} onclick={() => (rows = [])}>Clear</button><a
			href="#/auth-files"
		>
			Accounts
		</a>
	</div>
</div>
