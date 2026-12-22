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
	import { Input } from './components/ui/input';
	import { Textarea } from './components/ui/textarea';
	import { Switch } from './components/ui/switch';
	import { Badge } from './components/ui/badge';
	import * as ToggleGroup from './components/ui/toggle-group';
	import { Search, List, LayoutGrid, Puzzle, Trash2 } from '@lucide/svelte';
	import Choice from './Choice.svelte';
	import Editor from './Editor.svelte';
	import { pageActions, ask } from './ui.svelte';
	let { shop }: { shop: boolean } = $props();
	pageActions(actions);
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
		} else if (
			!(await ask({
				title: 'Install ' + p.name + ' ' + (version || p.version) + '?',
				action: p.installed ? 'Reinstall' : 'Install',
				destructive: false
			}))
		)
			return;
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

{#snippet actions()}
	<nav class="inline-flex rounded-lg bg-muted p-0.5" aria-label="Plugins">
		{#each [['Installed', false], ['Store', true]] as const as [name, store] (name)}
			<a
				data-slot="tab"
				href={store ? '#/plugins?view=store' : '#/plugins'}
				aria-current={shop === store ? 'page' : undefined}
				class="rounded-md px-3 py-1 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current]:bg-background aria-[current]:text-foreground aria-[current]:shadow-sm"
			>
				{name}
			</a>
		{/each}
	</nav>
{/snippet}

{#snippet logo(src: string | undefined)}
	{#if src}<img
			width="32"
			height="32"
			class="size-8 rounded-md"
			src={resolvePluginAssetURL(src, session.base)}
			alt=""
		/>
	{:else}<span class="grid size-8 place-items-center rounded-md bg-muted text-muted-foreground">
			<Puzzle class="size-4" />
		</span>{/if}
{/snippet}

<Editor
	open={!!(item && draft)}
	title={item ? getPluginTitle(item) : ''}
	onclose={() => {
		if (canLeave()) {
			draft = undefined;
			item = undefined;
		}
	}}
	onsubmit={() => run(save, 'Plugin saved')}
>
	{#if item && draft}
		<label class="flex items-center justify-between gap-4 text-sm font-medium">
			Enabled
			<Switch
				checked={!!draft.enabled}
				onCheckedChange={(v) => {
					if (draft) {
						draft.enabled = v;
						draft.enabledTouched = true;
					}
				}}
			/>
		</label>
		<label class="field">
			<span>Priority</span>
			<Input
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
			{#if f.type === 'boolean'}<label class="flex items-start justify-between gap-4 text-sm">
					<span class="grid gap-0.5">
						<span class="font-medium">{f.name}</span>
						{#if f.description}<span class="text-xs text-muted-foreground">
								{f.description}
							</span>{/if}
					</span>
					<Switch
						checked={!!draft.values[f.name]}
						onCheckedChange={(v) => {
							if (draft) {
								draft.touchedFields[f.name] = true;
								draft.values[f.name] = v;
							}
						}}
					/>
				</label>
			{:else}<div class="field">
					<label for={'plugin-' + f.name}>{f.name}</label>
					{#if f.type === 'enum'}<Choice
							id={'plugin-' + f.name}
							class="w-full"
							value={String(draft.values[f.name] ?? '')}
							options={[{ value: '', label: 'Default' }, ...f.enumValues.map(String)]}
							onchange={(v) => {
								if (draft) {
									draft.touchedFields[f.name] = true;
									draft.values[f.name] = v;
								}
							}}
						/>
					{:else}<Textarea
							id={'plugin-' + f.name}
							rows={['array', 'object'].includes(f.type) ? 6 : 1}
							class={['array', 'object'].includes(f.type) ? 'font-mono text-xs' : ''}
							value={String(draft.values[f.name])}
							oninput={(e) => {
								if (draft) {
									draft.touchedFields[f.name] = true;
									draft.values[f.name] = e.currentTarget.value;
								}
							}}
						/>{/if}
					{#if f.description}<span class="text-xs font-normal text-muted-foreground">
							{f.description}
						</span>{/if}
				</div>{/if}
		{/each}
	{/if}
	{#snippet footer()}
		<Button type="submit">Save plugin</Button>
		<Button
			variant="outline"
			onclick={() => {
				if (canLeave()) {
					draft = undefined;
					item = undefined;
				}
			}}
		>
			Cancel
		</Button>
	{/snippet}
</Editor>

<div class="grid gap-4">
	<div class="toolbar">
		<div class="relative min-w-48 flex-1">
			<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
			<Input
				class="pl-8"
				aria-label="Search plugins"
				type="search"
				placeholder="Search plugins"
				bind:value={search}
			/>
		</div>
		{#if shop}<Choice
				label="Source"
				bind:value={source}
				options={[
					{ value: '', label: 'All sources' },
					...new Set(data?.plugins.map((p) => p.sourceId))
				]}
			/>{/if}
		<ToggleGroup.Root
			type="single"
			variant="outline"
			aria-label="Layout"
			bind:value={
				() => (cards ? 'cards' : 'list'),
				(v) => {
					if (v) {
						cards = v === 'cards';
						writeStoreLayout(cards ? 'cards' : 'list');
					}
				}
			}
		>
			<ToggleGroup.Item value="list" aria-label="List"><List /></ToggleGroup.Item>
			<ToggleGroup.Item value="cards" aria-label="Cards"><LayoutGrid /></ToggleGroup.Item>
		</ToggleGroup.Root>
	</div>
	{#if shop}{#each data?.sourceErrors ?? [] as e, i (i)}<p
				role="alert"
				class="text-sm text-destructive"
			>
				{e.message}
			</p>{/each}{/if}
	<div class={cards ? 'cards' : 'rows rounded-xl bg-card ring-1 ring-foreground/10'}>
		{#if shop}
			{#each data?.plugins.filter((p) => (!source || p.sourceId === source) && matches(p.name, p.id, p.description, p.repository)) ?? [] as p (p.storeId)}
				<article
					class={[
						'grid content-start gap-3 p-4',
						cards && 'rounded-xl bg-card ring-1 ring-foreground/10'
					]}
				>
					<div class="flex items-start gap-3">
						{@render logo(p.logo)}
						<div class="grid min-w-0 flex-1 gap-0.5">
							<h3 class="truncate">{p.name || p.id}</h3>
							<span class="text-xs text-muted-foreground">
								{p.version} · {p.sourceName || p.sourceId}{p.author
									? ' · ' + p.author
									: ''}{p.license ? ' · ' + p.license : ''}
							</span>
						</div>
						{#if p.updateAvailable}<Badge>Update</Badge>{:else if p.installed}<Badge
								variant="secondary"
							>
								Installed
							</Badge>{/if}
					</div>
					{#if p.description}<p class="text-sm text-muted-foreground">{p.description}</p>{/if}
					<div class="flex flex-wrap items-center gap-2">
						{#if supportsPluginVersionSelection(p.installType)}
							<Input
								class="w-40"
								list={'tags' + p.storeId}
								placeholder="Latest release"
								aria-label="Release tag"
								bind:value={versions[p.storeId]}
							/><datalist id={'tags' + p.storeId}>
								{#each tags[p.storeId] ?? [] as tag (tag)}<option value={tag}></option>{/each}
							</datalist>
							<Button
								variant="ghost"
								size="sm"
								onclick={() =>
									run(async () => {
										tags[p.storeId] = (await fetchPluginReleaseVersions(p.repository)).map(
											(r) => r.tagName
										);
									})}
							>
								Load versions
							</Button>
						{/if}
						<a
							class="text-sm"
							href={buildRepositoryURL(p.repository)}
							target="_blank"
							rel="noreferrer"
						>
							Repository
						</a>
						<Button class="ml-auto" size="sm" disabled={busy} onclick={() => run(() => install(p))}>
							{p.updateAvailable ? 'Update' : p.installed ? 'Reinstall' : 'Install'}
						</Button>
					</div>
				</article>
			{:else}<p class="p-4 text-muted-foreground">No matching plugins</p>{/each}
		{:else}
			{#each session.plugins.filter((p) => matches(getPluginTitle(p), p.id)) as p (p.id)}
				<article
					class={[
						'flex flex-wrap items-center gap-3 p-4',
						cards && 'rounded-xl bg-card ring-1 ring-foreground/10'
					]}
				>
					{@render logo(p.logo)}
					<div class="grid min-w-0 flex-1 gap-0.5">
						<div class="flex items-center gap-2">
							<h3 class="truncate">{getPluginTitle(p)}</h3>
							{#if !p.enabled}<Badge variant="secondary">Disabled</Badge>{/if}
						</div>
						<span class="text-xs text-muted-foreground">
							{[p.metadata?.version, p.metadata?.author].filter(Boolean).join(' · ')}
							{#if p.metadata?.githubRepository}· <a
									href={buildRepositoryURL(p.metadata.githubRepository)}
									target="_blank"
									rel="noreferrer"
								>
									Repository
								</a>{/if}
						</span>
					</div>
					<Switch
						size="sm"
						aria-label={'Enable ' + getPluginTitle(p)}
						checked={p.enabled}
						onCheckedChange={(v) =>
							run(async () => {
								await api.updateEnabled(p.id, v);
								await loadPlugins();
							})}
					/>
					<Button variant="outline" size="sm" onclick={() => run(() => edit(p))}>Edit</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						class="text-muted-foreground hover:text-destructive"
						aria-label={'Delete ' + getPluginTitle(p)}
						onclick={async () => {
							if (
								await ask({ title: 'Delete ' + getPluginTitle(p) + '?', action: 'Delete plugin' })
							)
								void run(async () => {
									await api.deletePlugin(p.id);
									await loadPlugins();
								});
						}}
					>
						<Trash2 />
					</Button>
				</article>
			{:else}<div class="grid place-items-center gap-3 p-10">
					<p class="text-muted-foreground">No plugins installed</p>
					<Button href="#/plugins?view=store">Browse the store</Button>
				</div>{/each}
		{/if}
	</div>
</div>
