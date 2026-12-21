<script lang="ts">
	import { pluginStoreApi as store, pluginsApi as api } from '@/services/api';
	import type { PluginListEntry, PluginStoreEntry } from '@/types';
	import {
		buildPluginConfigDraft,
		buildPluginConfigPatch,
		type PluginConfigDraft
	} from '@/features/plugins/pluginConfigDraft';
	import {
		fetchPluginReleaseVersions,
		isValidManualReleaseTag,
		supportsPluginVersionSelection
	} from '@/features/plugins/pluginReleaseVersions';
	import {
		getPluginTitle,
		resolvePluginAssetURL,
		buildRepositoryURL,
		getPluginConfirmToken,
		isOfficialPlugin
	} from '@/features/plugins/pluginResources';
	import { readStoreLayout, writeStoreLayout } from '@/features/plugins/pluginsView';
	import { t } from './navigation';
	import { session, run, notify, loadPlugins, canLeave } from './session.svelte';
	import { Button } from './components/ui/button';
	let { shop }: { shop: boolean } = $props();
	let search = $state(''),
		cards = $state(readStoreLayout() === 'cards'),
		draft = $state<PluginConfigDraft>(),
		item = $state<PluginListEntry>(),
		source = $state(''),
		data = $state<Awaited<ReturnType<typeof store.list>>>(),
		tags = $state<Record<string, string[]>>({}),
		versions = $state<Record<string, string>>({}),
		busy = $state(false);
	const matches = (...fields: string[]) =>
		fields.join(' ').toLowerCase().includes(search.toLowerCase());
	async function refresh() {
		data = await store.list();
	}
	$effect(() => {
		if (shop) void run(refresh);
	});
	$effect(() => {
		session.dirty =
			!!draft &&
			(draft.enabledTouched ||
				draft.priorityTouched ||
				Object.keys(draft.touchedFields).length > 0);
	});
	async function edit(p: PluginListEntry) {
		const config = await api.getConfig(p.id);
		draft = buildPluginConfigDraft(p, config);
		item = p;
	}
	async function save() {
		if (!draft || !item) return;
		const { patch, errors } = buildPluginConfigPatch(draft, item.configFields, (k, v) =>
			t(k, v ?? {})
		);
		if (Object.keys(errors).length) throw Error(Object.values(errors).join(' '));
		await api.patchConfig(item.id, patch);
		draft = undefined;
		item = undefined;
		await loadPlugins();
	}
	async function install(p: PluginStoreEntry) {
		const version = versions[p.storeId]?.trim();
		if (version && !isValidManualReleaseTag(version)) throw Error('Enter a valid release tag.');
		if (!isOfficialPlugin(p)) {
			const token = getPluginConfirmToken(p);
			if (prompt('Type ' + token + ' to install this third-party plugin.') !== token) return;
		} else if (!confirm('Install ' + p.name + ' ' + (version || p.version) + '?')) return;
		busy = true;
		try {
			const result = await store.install(p.id, { sourceId: p.sourceId, version });
			notify(
				result.restartRequired ? 'Installed. Restart CPA to load the plugin.' : 'Plugin installed'
			);
			await Promise.all([loadPlugins(), refresh()]);
		} finally {
			busy = false;
		}
	}
</script>

<div class="stack">
	{#if item && draft}
		<h2>{getPluginTitle(item)}</h2>
		<label class="line">
			<input
				type="checkbox"
				bind:checked={draft.enabled}
				onchange={() => {
					if (draft) draft.enabledTouched = true;
				}}
			/>Enabled
		</label>
		<label>
			Priority<input
				value={draft.priority}
				oninput={(e) => {
					if (draft) {
						draft.priority = e.currentTarget.value;
						draft.priorityTouched = true;
					}
				}}
			/>
		</label>
		{#each item.configFields as f (f.name)}
			<label class={f.type === 'boolean' ? 'line' : ''}>
				{f.name}
				{#if f.type === 'boolean'}<input
						type="checkbox"
						checked={!!draft.values[f.name]}
						onchange={(e) => {
							if (draft) {
								draft.touchedFields[f.name] = true;
								draft.values[f.name] = e.currentTarget.checked;
							}
						}}
					/>
				{:else if f.type === 'enum'}<select
						value={String(draft.values[f.name])}
						onchange={(e) => {
							if (draft) {
								draft.touchedFields[f.name] = true;
								draft.values[f.name] = e.currentTarget.value;
							}
						}}
					>
						<option value="">Default</option>{#each f.enumValues as v (v)}<option>
								{v}
							</option>{/each}
					</select>
				{:else}<textarea
						rows={['array', 'object'].includes(f.type) ? 6 : 1}
						value={String(draft.values[f.name])}
						oninput={(e) => {
							if (draft) {
								draft.touchedFields[f.name] = true;
								draft.values[f.name] = e.currentTarget.value;
							}
						}}></textarea>{/if}
				<small>{f.description}</small>
			</label>
		{/each}
		<div class="line">
			<Button onclick={() => run(save)}>Save plugin</Button><button
				onclick={() => {
					if (canLeave()) {
						draft = undefined;
						item = undefined;
					}
				}}
			>
				Cancel
			</button>
		</div>
	{:else}
		<div class="line">
			<a href="#/plugins" aria-current={!shop ? 'page' : undefined}>Installed</a><a
				href="#/plugins?view=store"
				aria-current={shop ? 'page' : undefined}
			>
				Store
			</a>
			<input
				class="min-w-40 flex-1"
				aria-label="Search plugins"
				type="search"
				placeholder="Search plugins"
				bind:value={search}
			/><button
				onclick={() => {
					cards = !cards;
					writeStoreLayout(cards ? 'cards' : 'list');
				}}
			>
				{cards ? 'List' : 'Cards'}
			</button>
		</div>
		{#if shop}<select aria-label="Source" bind:value={source}>
				<option value="">
					All sources
				</option>{#each [...new Set(data?.plugins.map((p) => p.sourceId))] as id (id)}<option>
						{id}
					</option>{/each}
			</select>
			{#each data?.sourceErrors ?? [] as e, i (i)}<p role="alert">{e.message}</p>{/each}{/if}
		<div class={cards ? 'cards' : ''}>
			{#if shop}
				{#each data?.plugins.filter((p) => (!source || p.sourceId === source) && matches(p.name, p.id, p.description, p.repository)) ?? [] as p (p.storeId)}
					<article class="row stack">
						<div class="between">
							<h3 class="line">
								{#if p.logo}<img
										width="24"
										height="24"
										src={resolvePluginAssetURL(p.logo, session.base)}
										alt=""
									/>{/if}{p.name || p.id}
							</h3>
							{p.version} · {p.sourceName || p.sourceId}
						</div>
						<p>{p.description}</p>
						<div class="line">
							<a href={buildRepositoryURL(p.repository)}>Repository ↗</a>{p.author}
							{p.license}
						</div>
						{#if supportsPluginVersionSelection(p.installType)}<div class="line">
								<input
									class="flex-1"
									list={'tags' + p.storeId}
									placeholder="Latest release"
									aria-label="Release tag"
									bind:value={versions[p.storeId]}
								/><datalist id={'tags' + p.storeId}>
									{#each tags[p.storeId] ?? [] as tag (tag)}<option value={tag}></option>{/each}
								</datalist><button
									onclick={() =>
										run(async () => {
											tags[p.storeId] = (await fetchPluginReleaseVersions(p.repository)).map(
												(r) => r.tagName
											);
										})}
								>
									Fetch versions
								</button>
							</div>{/if}
						<Button class="self-start" disabled={busy} onclick={() => run(() => install(p))}>
							{p.updateAvailable ? 'Update' : p.installed ? 'Reinstall' : 'Install'}
						</Button>
					</article>
				{:else}<p>No matching plugins</p>{/each}
			{:else}
				{#each session.plugins.filter((p) => matches(getPluginTitle(p), p.id)) as p (p.id)}
					<article class="row between">
						<div>
							<h3 class="line">
								{#if p.logo}<img
										width="24"
										height="24"
										src={resolvePluginAssetURL(p.logo, session.base)}
										alt=""
									/>{/if}{getPluginTitle(p)}
							</h3>
							<span class="muted">{p.metadata?.version || ''} {p.metadata?.author || ''}</span>
							{#if p.metadata?.githubRepository}<a
									href={buildRepositoryURL(p.metadata.githubRepository)}
								>
									Repository ↗
								</a>{/if}
						</div>
						<div class="line">
							<button onclick={() => run(() => edit(p))}>Edit</button><button
								onclick={() =>
									run(async () => {
										await api.updateEnabled(p.id, !p.enabled);
										await loadPlugins();
									})}
							>
								{p.enabled ? 'Disable' : 'Enable'}
							</button><Button
								variant="destructive"
								onclick={() => {
									if (confirm('Delete ' + getPluginTitle(p) + '?'))
										void run(async () => {
											await api.deletePlugin(p.id);
											await loadPlugins();
										});
								}}
							>
								Delete
							</Button>
						</div>
					</article>
				{:else}<a href="#/plugins?view=store">Browse the store</a>{/each}{/if}
		</div>{/if}
</div>

<style>
	a[aria-current] {
		background: var(--selected);
		padding: 6px 12px;
		border-radius: 6px;
		font-weight: 600;
	}
</style>
