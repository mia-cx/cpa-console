<script lang="ts">
	import {
		apiCallApi,
		apiClient,
		configApi,
		readProviderGroups,
		mutateProviderGroups,
		type ProviderFamily
	} from '@/services/api';
	import type { SponsorProtocol } from '@/features/providers/types';
	import { guardConfigConnection } from '@/services/api/configValue';
	import { isNativeKeyDisabled, applyNativeDisabled } from '@/services/api/nativeDisabled';
	import { ROUTING_KEY_FAMILIES, ROUTING_COMPAT_FAMILY as compat } from '@/types/routing';
	import { PROVIDER_BRAND_ORDER, PROVIDER_DESCRIPTORS } from '@/features/providers/descriptors';
	import {
		getSponsorProviderDefinition,
		isMultiProtocolSponsorBrand
	} from '@/features/providers/sponsorDefinitions';
	import {
		getApiKeyFunUsageEndpoints,
		normalizeApiKeyFunUsagePayload,
		type ApiKeyFunUsageSummary
	} from '@/features/providers/sponsor';
	import { isRecord } from '@/utils/helpers';
	import { session, run, canLeave } from './session.svelte';
	import { entries, transport, type Group } from './probe';
	import { providerSchema, human } from './schema';
	import Field from './Field.svelte';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Switch } from './components/ui/switch';
	import { Checkbox } from './components/ui/checkbox';
	import { Badge } from './components/ui/badge';
	import * as DropdownMenu from './components/ui/dropdown-menu';
	import * as ToggleGroup from './components/ui/toggle-group';
	import { Plus, Zap, Search, List, LayoutGrid, Ellipsis } from '@lucide/svelte';
	import Choice from './Choice.svelte';
	import Editor from './Editor.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import { pageActions, ask } from './ui.svelte';
	let { quick }: { quick: boolean } = $props();
	const families: ProviderFamily[] = [...ROUTING_KEY_FAMILIES, compat];
	const presets = PROVIDER_BRAND_ORDER.filter(isMultiProtocolSponsorBrand).map(
		getSponsorProviderDefinition
	);
	let preset = $state(getSponsorProviderDefinition('apikeyFun')),
		url = $state('https://ai.api.tm'),
		secret = $state(''),
		protocols = $state<SponsorProtocol[]>(['codex']),
		bundle = $state<{ kind: ProviderFamily; group: Group }[]>([]),
		usage = $state<ApiKeyFunUsageSummary | null>();
	let family = $state<ProviderFamily>('codex'),
		filter = $state(''),
		query = $state(''),
		cards = $state(false),
		draft = $state<Group>(),
		original = $state<Group>(),
		test = $state(''),
		member = $state(0),
		models = $state<string[]>([]),
		busy = $state(false);
	const groups = $derived(
		families
			.flatMap((kind) =>
				readProviderGroups({ 'api-keys': session.config.providerGroups }, kind).map((group, i) => ({
					kind,
					group,
					i
				}))
			)
			.filter(
				({ kind, group }) =>
					(!filter || filter === kind) &&
					[kind, group.name, group['base-url']]
						.join(' ')
						.toLowerCase()
						.includes(query.toLowerCase())
			)
	);
	$effect(() => {
		session.dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(original);
	});
	pageActions(actions);
	function open(kind: ProviderFamily, group: Group = { keys: [{}] }, existing = false) {
		family = kind;
		original = existing ? group : undefined;
		draft = structuredClone($state.snapshot(group));
		models = [];
		test = '';
		member = 0;
	}
	function updateDraft(value: unknown) {
		if (!isRecord(value)) return;
		draft = value;
		const protocol = bundle.find((entry) => entry.kind === family);
		if (protocol) protocol.group = value;
	}
	function clean(group: Group) {
		const next = { ...group };
		delete next['auth-index'];
		delete next.auth_index;
		return next;
	}
	function persisted(group: Group) {
		if (!Array.isArray(group.keys)) throw Error('Missing provider keys.');
		return { ...clean(group), keys: group.keys.map((k) => (isRecord(k) ? clean(k) : k)) };
	}
	async function commit(kind: ProviderFamily, previous?: Group, next?: Group) {
		if (busy) return;
		const check = guardConfigConnection();
		busy = true;
		try {
			await mutateProviderGroups(kind, (list) => {
				if (!previous) {
					if (next) list.push(next);
				} else {
					const i = list.findIndex((g) => JSON.stringify(g) === JSON.stringify(previous));
					if (
						i < 0 ||
						list.filter((g) => JSON.stringify(g) === JSON.stringify(previous)).length !== 1
					)
						throw Error('Provider changed or duplicated. Reload before editing.');
					if (next) list[i] = next;
					else list.splice(i, 1);
				}
				return list.map(persisted);
			});
			draft = undefined;
			secret = '';
			bundle = [];
			const config = await configApi.getConfig();
			check();
			session.config = config;
		} finally {
			busy = false;
		}
	}
	function validate(family: ProviderFamily, draft: Group) {
		const descriptor = PROVIDER_DESCRIPTORS[family === compat ? 'openaiCompatibility' : family];
		if (
			descriptor.baseUrlRequired &&
			!draft['base-url'] &&
			!entries(draft).every((k) => k['base-url'])
		)
			throw Error('Enter a base URL.');
		if (family === compat && !draft.name) throw Error('Enter a provider name.');
		if (!Array.isArray(draft.keys)) throw Error('Add a key.');
	}
	async function save() {
		if (!draft || busy) return;
		validate(family, draft);
		if (bundle.length < 2) return commit(family, original, draft);
		const check = guardConfigConnection();
		const client = apiClient.captureConnection();
		busy = true;
		try {
			const { data, headers } = await client.getRaw('/config');
			check();
			if (!headers.etag) throw Error('Missing config ETag');
			const patch: Partial<Record<ProviderFamily, Group[]>> = {};
			for (const { kind, group } of bundle) {
				validate(kind, group);
				const existing = readProviderGroups(data, kind);
				if (existing.some((g) => g.name === group.name))
					throw Error(
						human(kind) +
							' already has a group named ' +
							group.name +
							'. Edit the existing group in Providers.'
					);
				patch[kind] = [...existing, group].map(persisted);
			}
			await client.patch(
				'/config',
				{ 'api-keys': patch },
				{ headers: { 'If-Match': headers.etag } }
			);
			check();
			bundle = [];
			draft = undefined;
			secret = '';
			const updated = await configApi.getConfig();
			check();
			session.config = updated;
		} finally {
			busy = false;
		}
	}
	function presetDraft() {
		const urls = preset.getProtocolUrls(url);
		bundle = protocols.map((kind) => ({
			kind: kind === 'openai' ? compat : kind,
			group: {
				name: preset.providerName,
				'base-url': urls[kind === 'claude' ? 'anthropic' : kind],
				keys: [{ 'api-key': secret }]
			}
		}));
		open(bundle[0].kind, bundle[0].group);
	}
	async function checkUsage() {
		for (const endpoint of getApiKeyFunUsageEndpoints(url)) {
			const r = await apiCallApi.request({
				method: 'GET',
				url: endpoint,
				header: { Authorization: 'Bearer ' + secret }
			});
			if (r.statusCode === 200) {
				usage = normalizeApiKeyFunUsagePayload(r.body);
				if (usage) return;
			}
		}
		throw Error('Could not read usage. Check your APIKey.fun key.');
	}
	function addModel(model: string) {
		if (!draft) return;
		const existing = Array.isArray(draft.models) ? draft.models : [];
		if (!existing.some((m) => m.name === model))
			updateDraft({ ...draft, models: [...existing, { name: model }] });
		test = model;
	}
	function disabled(kind: ProviderFamily, g: Group) {
		return kind === compat ? !!g.disabled : entries(g).every((k) => isNativeKeyDisabled(g, k));
	}
</script>

{#snippet actions()}
	{#if !quick}
		<Button variant="outline" href="#/quick-start"><Zap />Quick start</Button>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props}><Plus />Add provider</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-56">
				{#each families as kind (kind)}<DropdownMenu.Item onclick={() => open(kind)}>
						{human(kind)}
					</DropdownMenu.Item>{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}<Button variant="outline" href="#/ai-providers">All providers</Button>{/if}
{/snippet}

<Editor
	open={!!draft}
	title={bundle.length > 1 ? preset.displayName : human(family)}
	onclose={() => {
		if (canLeave()) {
			draft = undefined;
			bundle = [];
		}
	}}
	onsubmit={() => run(save, 'Provider saved')}
>
	{#if draft}
		{#if bundle.length > 1}
			<ToggleGroup.Root
				type="single"
				variant="outline"
				aria-label="Protocol"
				value={family}
				onValueChange={(v) => {
					const entry = bundle.find((b) => b.kind === v);
					if (entry) open(entry.kind, entry.group);
				}}
			>
				{#each bundle as entry (entry.kind)}<ToggleGroup.Item value={entry.kind}>
						{human(entry.kind)}
					</ToggleGroup.Item>{/each}
			</ToggleGroup.Root>
		{/if}
		<Field
			bare
			label="Provider group"
			schema={providerSchema(family)}
			value={draft}
			change={updateDraft}
		/>
		<section class="grid gap-3 rounded-lg border p-3">
			<h3>Test connection</h3>
			{#if family !== compat}<div class="flex flex-wrap gap-x-5 gap-y-2">
					{#each entries(draft) as k, i (i)}<label class="flex items-center gap-2 text-sm">
							<Switch
								size="sm"
								checked={!isNativeKeyDisabled(draft, k)}
								onCheckedChange={(v) => {
									if (draft)
										updateDraft(
											applyNativeDisabled(draft, {
												keys: entries(draft).map((_, j) => (i === j ? !v : undefined))
											})
										);
								}}
							/>Key {i + 1} enabled
						</label>{/each}
				</div>{/if}
			<div class="flex flex-wrap gap-2">
				<Choice
					label="Key to test"
					value={String(member)}
					options={[...entries(draft).keys()].map((i) => ({
						value: String(i),
						label: 'Key ' + (i + 1)
					}))}
					onchange={(v) => (member = Number(v))}
				/>
				<Input
					class="min-w-40 flex-1 font-mono"
					aria-label="Test model"
					placeholder="Model to test"
					bind:value={test}
				/>
				<Button
					variant="outline"
					disabled={!test.trim()}
					onclick={() =>
						run(async () => {
							if (draft) await transport(family, draft, member).test(test);
						}, 'Connection works')}
				>
					Test
				</Button>
				<Button
					variant="outline"
					onclick={() =>
						run(async () => {
							if (draft)
								models = (await transport(family, draft, member).models()).map((m) => m.name);
						})}
				>
					Fetch models
				</Button>
			</div>
			{#if models.length}<div class="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
					{#each models as m (m)}<Button
							variant="secondary"
							size="xs"
							class="font-mono"
							onclick={() => addModel(m)}
						>
							<Plus />{m}
						</Button>{/each}
				</div>{/if}
		</section>
	{/if}
	{#snippet footer()}
		<Button type="submit" disabled={busy}>
			{bundle.length > 1 ? 'Save ' + bundle.length + ' protocols' : 'Save provider'}
		</Button>
		<Button
			variant="outline"
			onclick={() => {
				if (canLeave()) {
					draft = undefined;
					bundle = [];
				}
			}}
		>
			Cancel
		</Button>
	{/snippet}
</Editor>

{#if quick}
	<div class="grid max-w-xl gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
		<div class="field">
			<label for="preset">Provider</label>
			<Choice
				id="preset"
				class="w-full"
				value={preset.brand}
				options={presets.map((p) => ({ value: p.brand, label: p.displayName }))}
				onchange={(v) => {
					preset = presets.find((p) => p.brand === v) ?? preset;
					url = preset.baseUrlOptions[0].baseUrl;
					secret = '';
					usage = null;
					protocols = [preset.defaultProtocol];
				}}
			/>
		</div>
		<div class="field">
			<label for="endpoint">Endpoint</label>
			<Choice
				id="endpoint"
				class="w-full"
				bind:value={url}
				options={preset.baseUrlOptions.map((o) => o.baseUrl)}
			/>
		</div>
		<fieldset class="grid gap-2">
			<legend class="mb-2 text-sm font-medium">Protocols</legend>
			<div class="flex flex-wrap gap-x-5 gap-y-2">
				{#each preset.protocols as p (p)}<label class="flex items-center gap-2 text-sm">
						<Checkbox
							checked={protocols.includes(p)}
							onCheckedChange={(v) =>
								(protocols = v ? [...protocols, p] : protocols.filter((x) => x !== p))}
						/>{human(p)}
					</label>{/each}
			</div>
		</fieldset>
		<label class="field">
			<span>API key</span><Input type="password" bind:value={secret} autocomplete="off" />
		</label>
		{#if usage}<p class="text-sm">
				<span class="font-medium">{usage.used}</span> used ·
				<span class="font-medium">{usage.remaining} {usage.unit}</span> left
			</p>{/if}
		<div class="flex flex-wrap items-center gap-2">
			<Button disabled={!secret.trim() || !protocols.length} onclick={presetDraft}>
				Set up {preset.displayName}
			</Button>
			{#if preset.supportsUsageCheck}<Button
					variant="outline"
					disabled={!secret}
					onclick={() => run(checkUsage)}
				>
					Check balance
				</Button>{/if}
			<span class="ml-auto flex gap-3 text-sm">
				{#if preset.dashboardUrl}<a href={preset.dashboardUrl} target="_blank" rel="noreferrer">
						Dashboard
					</a>{/if}
				{#if preset.affiliateUrl}<a href={preset.affiliateUrl} target="_blank" rel="noreferrer">
						Get a key
					</a>{/if}
			</span>
		</div>
	</div>
{:else}
	<div class="grid gap-4">
		<div class="toolbar">
			<div class="relative min-w-48 flex-1">
				<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
				<Input
					class="pl-8"
					type="search"
					aria-label="Search providers"
					placeholder="Search providers"
					bind:value={query}
				/>
			</div>
			<Choice
				label="Family"
				bind:value={filter}
				options={[
					{ value: '', label: 'All families' },
					...families.map((kind) => ({ value: kind, label: human(kind) }))
				]}
			/>
			<ToggleGroup.Root
				type="single"
				variant="outline"
				aria-label="Layout"
				bind:value={() => (cards ? 'cards' : 'list'), (v) => v && (cards = v === 'cards')}
			>
				<ToggleGroup.Item value="list" aria-label="List"><List /></ToggleGroup.Item>
				<ToggleGroup.Item value="cards" aria-label="Cards"><LayoutGrid /></ToggleGroup.Item>
			</ToggleGroup.Root>
		</div>
		{#snippet item(kind: ProviderFamily, group: Group)}
			{const off = $derived(disabled(kind, group))}
			<div class={['flex items-center gap-3', cards ? 'flex-wrap' : '']}>
				<div class="grid min-w-0 flex-1 gap-1">
					<div class="flex min-w-0 items-center gap-2">
						<ProviderBadge provider={kind === compat ? 'openai' : kind} />
						<h3 class="truncate">{String(group.name || human(kind))}</h3>
						{#if off}<Badge variant="secondary">Disabled</Badge>{/if}
					</div>
					<span class="truncate text-xs text-muted-foreground">
						{entries(group).length === 1 ? '1 key' : entries(group).length + ' keys'} · {String(
							group['base-url'] || 'Default endpoint'
						)}
					</span>
				</div>
				<Switch
					size="sm"
					aria-label={'Enable ' + String(group.name || human(kind))}
					checked={!off}
					disabled={busy}
					onCheckedChange={() =>
						run(() =>
							commit(
								kind,
								group,
								kind === compat
									? { ...group, disabled: !group.disabled }
									: applyNativeDisabled(group, { all: !off })
							)
						)}
				/>
				<Button variant="outline" size="sm" onclick={() => open(kind, group, true)}>Edit</Button>
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button variant="ghost" size="icon-sm" aria-label="More provider actions" {...props}>
								<Ellipsis />
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end">
						<DropdownMenu.Item onclick={() => open(kind, group)}>Duplicate</DropdownMenu.Item>
						<DropdownMenu.Item
							variant="destructive"
							disabled={busy}
							onclick={async () => {
								if (
									await ask({
										title: 'Delete ' + String(group.name || human(kind)) + '?',
										body: 'The group and its keys are removed from the configuration.',
										action: 'Delete provider'
									})
								)
									void run(() => commit(kind, group));
							}}
						>
							Delete
						</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</div>
		{/snippet}
		{#if !groups.length}
			<div class="grid place-items-center gap-3 rounded-xl border border-dashed py-12">
				<p class="text-muted-foreground">
					{query || filter ? 'No providers match' : 'No providers yet'}
				</p>
				<Button href="#/quick-start"><Zap />Quick start</Button>
			</div>
		{:else if cards}
			<div class="cards">
				{#each groups as { group, kind, i } (kind + i)}<div
						class="rounded-xl bg-card p-4 ring-1 ring-foreground/10"
					>
						{@render item(kind, group)}
					</div>{/each}
			</div>
		{:else}
			<div class="rows rounded-xl bg-card ring-1 ring-foreground/10">
				{#each groups as { group, kind, i } (kind + i)}<div class="px-4 py-3">
						{@render item(kind, group)}
					</div>{/each}
			</div>
		{/if}
	</div>
{/if}
