<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { modelsApi, versionApi, apiKeysApi } from '@/services/api';
	import { session, run, copy, logout } from './session.svelte';
	import { Button } from './components/ui/button';
	import { guardConfigConnection } from '@/services/api/configValue';
	let models = $state<Awaited<ReturnType<typeof modelsApi.fetchModels>>>([]),
		query = $state(''),
		latest = $state(''),
		taps = 0;
	async function read() {
		const check = guardConfigConnection();
		const keys = await apiKeysApi.list();
		check();
		models = await modelsApi.fetchModels(session.base, keys[0]);
	}
	onMount(() => {
		void run(read);
	});
</script>

<div class="stack">
	{#each [['Server', session.base], ['Deployment ID', session.config.serverId], ['CPA version', session.version], ['Build date', session.date], ['Console version', '0.0.1']] as pair (pair[0])}
		<div class="row between">
			<span>{pair[0]}</span>
			<div class="line">
				{#if pair[0] === 'CPA version'}<button
						onclick={() => {
							if (++taps === 7) {
								taps = 0;
								void goto('#/config?section=logging&edit=request-log');
							}
						}}
					>
						{pair[1] || 'Unknown'}
					</button>{:else}<code>{pair[1] || '—'}</code>{/if}<button
					disabled={!pair[1]}
					onclick={() => copy(pair[1] || '')}
				>
					Copy
				</button>
			</div>
		</div>{/each}
	<div class="line">
		<button
			onclick={() =>
				run(async () => {
					const data = await versionApi.checkLatest();
					latest = String(
						data['latest-version'] ?? data.latest_version ?? data.version ?? JSON.stringify(data)
					);
				})}
		>
			Check for updates
		</button>{latest}<a href="https://github.com/router-for-me/CLIProxyAPI">CPA ↗</a><a
			href="https://github.com/mia-cx/cpa-console"
		>
			Console ↗
		</a><a href="https://help.router-for.me/">Documentation ↗</a>
	</div>
	<div class="line">
		<h2>Models · {models.length}</h2>
		<button onclick={() => run(read)}>Refresh</button><button
			onclick={() =>
				run(async () => {
					await modelsApi.refreshCatalog();
					await read();
				}, 'Catalog synced')}
		>
			Sync catalog
		</button><a href="#/config?field=modelCatalog">Edit sources</a>
	</div>
	<input type="search" aria-label="Search models" placeholder="Search models" bind:value={query} />
	{#each models.filter((m) => [m.name, m.displayName, m.alias]
			.join(' ')
			.toLowerCase()
			.includes(query.toLowerCase())) as m (m.name)}<div class="between row">
			<code>{m.name}</code><button onclick={() => copy(m.name)}>Copy</button>
		</div>{/each}
	<Button
		class="self-start"
		variant="destructive"
		onclick={() => {
			if (confirm('Clear saved login and disconnect?')) logout();
		}}
	>
		Clear login
	</Button>
</div>
