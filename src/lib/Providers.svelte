<script lang="ts">
	import {
		apiCallApi,
		configApi,
		readProviderGroups,
		mutateProviderGroups,
		type ProviderFamily
	} from '@/services/api';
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
	let { quick }: { quick: boolean } = $props();
	const families: ProviderFamily[] = [...ROUTING_KEY_FAMILIES, compat];
	const presets = PROVIDER_BRAND_ORDER.filter(isMultiProtocolSponsorBrand).map(
		getSponsorProviderDefinition
	);
	let preset = $state(getSponsorProviderDefinition('apikeyFun')),
		url = $state('https://ai.api.tm'),
		secret = $state(''),
		protocol = $state('codex'),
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
	function open(kind: ProviderFamily, group: Group = { keys: [{}] }, existing = false) {
		family = kind;
		original = existing ? group : undefined;
		draft = structuredClone($state.snapshot(group));
		models = [];
		test = '';
		member = 0;
	}
	async function commit(kind: ProviderFamily, previous?: Group, next?: Group) {
		if (busy) return;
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
				return list.map((g) => {
					const clean: Group = {
						...g,
						keys: (g.keys as unknown[]).map((k) => {
							if (!isRecord(k)) return k;
							const obj = { ...k };
							delete obj['auth-index'];
							return obj;
						})
					};
					delete clean['auth-index'];
					return clean;
				});
			});
			draft = undefined;
			secret = '';
			session.config = await configApi.getConfig();
		} finally {
			busy = false;
		}
	}
	async function save() {
		if (!draft) return;
		const descriptor = PROVIDER_DESCRIPTORS[family === compat ? 'openaiCompatibility' : family];
		if (
			descriptor.baseUrlRequired &&
			!draft['base-url'] &&
			!entries(draft).every((k) => k['base-url'])
		)
			throw Error('Enter a base URL.');
		if (family === compat && !draft.name) throw Error('Enter a provider name.');
		if (!Array.isArray(draft.keys)) throw Error('Add a key.');
		return commit(family, original, draft);
	}
	function presetDraft() {
		const urls = preset.getProtocolUrls(url);
		const kind = preset.protocols.find((p) => p === protocol) ?? preset.defaultProtocol;
		open(kind === 'openai' ? compat : kind, {
			name: preset.providerName,
			'base-url': urls[kind === 'claude' ? 'anthropic' : kind],
			keys: [{ 'api-key': secret }]
		});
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
		if (!existing.some((m) => m.name === model)) draft.models = [...existing, { name: model }];
		test = model;
	}
	function disabled(kind: ProviderFamily, g: Group) {
		return kind === compat ? !!g.disabled : entries(g).every((k) => isNativeKeyDisabled(g, k));
	}
</script>

{#if draft}
	<form
		class="stack"
		onsubmit={(e) => {
			e.preventDefault();
			void run(save, 'Provider saved');
		}}
	>
		<h2>{human(family)}</h2>
		<Field
			label="Provider group"
			schema={providerSchema(family)}
			value={draft}
			change={(v) => {
				if (isRecord(v)) draft = v;
			}}
		/>
		<h2>Connection</h2>
		<select aria-label="Test key" bind:value={member}>
			{#each entries(draft).keys() as i (i)}<option value={i}>Key {i + 1}</option>{/each}
		</select>
		{#if family !== compat}{#each entries(draft) as k, i (i)}<label class="line">
					<input
						type="checkbox"
						checked={!isNativeKeyDisabled(draft, k)}
						onchange={(e) => {
							if (draft)
								draft = applyNativeDisabled(draft, {
									keys: entries(draft).map((_, j) =>
										i === j ? !e.currentTarget.checked : undefined
									)
								});
						}}
					/>Enable key {i + 1}
				</label>{/each}{/if}
		<div class="line">
			<button
				type="button"
				onclick={() =>
					run(async () => {
						if (draft)
							models = (await transport(family, draft, member).models()).map((m) => m.name);
					})}
			>
				Fetch models
			</button><input
				class="flex-1"
				aria-label="Test model"
				placeholder="Test model"
				bind:value={test}
			/><button
				type="button"
				onclick={() =>
					run(async () => {
						if (draft) await transport(family, draft, member).test(test);
					}, 'Connection successful')}
			>
				Test
			</button>
		</div>
		<div class="line">
			{#each models as m (m)}<button type="button" onclick={() => addModel(m)}>+ {m}</button>{/each}
		</div>
		<div class="line actions">
			<Button type="submit" disabled={busy}>Save provider</Button><button
				type="button"
				onclick={() => {
					if (canLeave()) draft = undefined;
				}}
			>
				Cancel
			</button>
		</div>
	</form>
{:else if quick}
	<div class="stack max-w-xl">
		<label>
			Provider<select
				value={preset.brand}
				onchange={(e) => {
					preset = presets[e.currentTarget.selectedIndex];
					url = preset.baseUrlOptions[0].baseUrl;
					secret = '';
					usage = null;
					protocol = preset.defaultProtocol;
				}}
			>
				{#each presets as p (p.brand)}<option value={p.brand}>{p.displayName}</option>{/each}
			</select>
		</label>
		<label>
			Endpoint<select bind:value={url}>
				{#each preset.baseUrlOptions as option (option.id)}<option value={option.baseUrl}>
						{option.baseUrl}
					</option>{/each}
			</select>
		</label>
		<label>
			Protocol<select bind:value={protocol}>
				{#each preset.protocols as p (p)}<option>{p}</option>{/each}
			</select>
		</label>
		<label>API key<input type="password" bind:value={secret} /></label>
		<div class="line">
			<Button disabled={!secret} onclick={presetDraft}>
				Set up {preset.displayName}
			</Button>{#if preset.supportsUsageCheck}<button
					disabled={!secret}
					onclick={() => run(checkUsage)}
				>
					Check usage
				</button>{/if}
			{#if preset.dashboardUrl}<a href={preset.dashboardUrl}>
					Dashboard ↗
				</a>{/if}{#if preset.affiliateUrl}<a href={preset.affiliateUrl}>Get a key ↗</a>{/if}
		</div>
		{#if usage}<p>{usage.used} used · {usage.remaining} {usage.unit} remaining</p>{/if}
		<a href="#/ai-providers">Manage providers</a>
	</div>
{:else}
	<div class="stack">
		<div class="line">
			<input
				class="min-w-36 flex-1"
				type="search"
				aria-label="Search providers"
				placeholder="Search providers"
				bind:value={query}
			/><select aria-label="Family" bind:value={filter}>
				<option value="">All families</option>{#each families as kind (kind)}<option value={kind}>
						{human(kind)}
					</option>{/each}
			</select><button onclick={() => (cards = !cards)}>{cards ? 'List' : 'Cards'}</button>
		</div>
		<div class="line">
			<select aria-label="New provider family" bind:value={family}>
				{#each families as kind (kind)}<option value={kind}>{human(kind)}</option>{/each}
			</select><Button onclick={() => open(family)}>Add provider</Button><a href="#/quick-start">
				Quick start
			</a>
		</div>
		<div class={cards ? 'cards' : ''}>
			{#each groups as { group, kind, i } (kind + i)}
				<div class="row between">
					<div>
						<h3>{String(group.name || human(kind))}</h3>
						<span class="muted">
							{kind} · {entries(group).length}
							{entries(group).length === 1 ? 'key' : 'keys'} · {String(
								group['base-url'] || 'Default endpoint'
							)}
						</span>
					</div>
					<div class="line">
						<button onclick={() => open(kind, group, true)}>Edit</button><button
							onclick={() => open(kind, group)}
						>
							Duplicate
						</button>
						<button
							disabled={busy}
							onclick={() =>
								run(() =>
									commit(
										kind,
										group,
										kind === compat
											? { ...group, disabled: !group.disabled }
											: applyNativeDisabled(group, { all: !disabled(kind, group) })
									)
								)}
						>
							{disabled(kind, group) ? 'Enable' : 'Disable'}
						</button>
						<Button
							variant="destructive"
							disabled={busy}
							onclick={() => {
								if (confirm('Delete this provider group and its keys?'))
									void run(() => commit(kind, group));
							}}
						>
							Delete
						</Button>
					</div>
				</div>
			{:else}<p>No matching providers</p>{/each}
		</div>
	</div>{/if}
