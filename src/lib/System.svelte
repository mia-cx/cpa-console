<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { modelsApi, versionApi, apiKeysApi } from '@/services/api';
	import { session, run, copy, logout } from './session.svelte';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Copy, RefreshCw, Search } from '@lucide/svelte';
	import { pageActions, ask } from './ui.svelte';
	import { guardConfigConnection } from '@/services/api/configValue';
	pageActions(actions);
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

{#snippet actions()}
	<Button
		variant="outline"
		onclick={() =>
			run(async () => {
				const data = await versionApi.checkLatest();
				latest = String(
					data['latest-version'] ?? data.latest_version ?? data.version ?? JSON.stringify(data)
				);
			})}
	>
		{latest ? 'Latest CPA: ' + latest : 'Check for updates'}
	</Button>
{/snippet}

<div class="grid grid-cols-1 gap-8">
	<dl class="rows rounded-xl bg-card ring-1 ring-foreground/10">
		{#each [['Server', session.base], ['Deployment ID', session.config.serverId], ['CPA version', session.version], ['Build date', session.date], ['Console version', '0.0.1']] as pair (pair[0])}
			<div class="flex items-center gap-3 px-4 py-2.5">
				<dt class="w-36 shrink-0 text-sm text-muted-foreground">{pair[0]}</dt>
				<dd class="min-w-0 flex-1 truncate font-mono text-sm">
					{#if pair[0] === 'CPA version'}<button
							class="cursor-default"
							onclick={() => {
								if (++taps === 7) {
									taps = 0;
									void goto('#/config?section=logging&edit=request-log');
								}
							}}
						>
							{pair[1] || 'Unknown'}
						</button>{:else}{pair[1] || '—'}{/if}
				</dd>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={'Copy ' + pair[0]}
					disabled={!pair[1]}
					onclick={() => copy(pair[1] || '')}
				>
					<Copy />
				</Button>
			</div>{/each}
	</dl>
	<div class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
		<a href="https://github.com/router-for-me/CLIProxyAPI" target="_blank" rel="noreferrer">
			CPA on GitHub
		</a>
		<a href="https://github.com/mia-cx/cpa-console" target="_blank" rel="noreferrer">
			Console on GitHub
		</a>
		<a href="https://help.router-for.me/" target="_blank" rel="noreferrer">Documentation</a>
	</div>
	<section class="grid grid-cols-1 gap-3">
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="mr-auto">
				Models <span class="font-normal text-muted-foreground">{models.length}</span>
			</h2>
			<Button variant="ghost" size="sm" href="#/config?field=modelCatalog">Edit sources</Button>
			<Button variant="outline" size="sm" onclick={() => run(read)}><RefreshCw />Refresh</Button>
			<Button
				variant="outline"
				size="sm"
				onclick={() =>
					run(async () => {
						await modelsApi.refreshCatalog();
						await read();
					}, 'Catalog synced')}
			>
				Sync catalog
			</Button>
		</div>
		<div class="relative">
			<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
			<Input
				class="pl-8"
				type="search"
				aria-label="Search models"
				placeholder="Search models"
				bind:value={query}
			/>
		</div>
		<div class="rows max-h-[50vh] overflow-y-auto rounded-xl bg-card ring-1 ring-foreground/10">
			{#each models.filter((m) => [m.name, m.displayName, m.alias]
					.join(' ')
					.toLowerCase()
					.includes(query.toLowerCase())) as m (m.name)}<div
					class="flex items-center gap-2 px-4 py-1.5"
				>
					<code class="min-w-0 flex-1 truncate text-sm">{m.name}</code>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={'Copy ' + m.name}
						onclick={() => copy(m.name)}
					>
						<Copy />
					</Button>
				</div>{:else}<p class="px-4 py-3 text-sm text-muted-foreground">No models</p>{/each}
		</div>
	</section>
	<Button
		class="justify-self-start"
		variant="destructive"
		onclick={async () => {
			if (
				await ask({
					title: 'Forget the saved login?',
					body: 'You are disconnected and need the management key to connect again.',
					action: 'Forget and disconnect'
				})
			)
				logout();
		}}
	>
		Forget saved login
	</Button>
</div>
