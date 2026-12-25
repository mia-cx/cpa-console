<script lang="ts">
	import {
		policyDraft,
		applyPolicy,
		changeClientKey,
		loadPolicyModels,
		permits,
		type PolicyDraft
	} from '@/features/config/keyPolicies';
	import { fetchKeyQuota, windows, type KeyPolicy } from '@/services/api/policies';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Switch } from './components/ui/switch';
	import { Badge } from './components/ui/badge';
	import { Toggle } from './components/ui/toggle';
	import Choice from './Choice.svelte';
	import Editor from './Editor.svelte';
	import Meter from './Meter.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import { copy, message, session } from './session.svelte';
	import { ask } from './ui.svelte';
	import { sha256 } from '@noble/hashes/sha2.js';
	import { bytesToHex } from '@noble/hashes/utils.js';
	import { Copy, Eye, EyeOff, Plus, RefreshCw, Trash2, KeyRound } from '@lucide/svelte';
	/** Client keys with their policies. Edits stage into the page's configuration draft. */
	let {
		keys,
		policies,
		write
	}: {
		keys: string[];
		policies: KeyPolicy[];
		write: (keys: string[], policies: KeyPolicy[]) => void;
	} = $props();
	let draft = $state<PolicyDraft>(),
		original = $state(''),
		label = $state(''),
		error = $state(''),
		show = $state(false),
		models = $state(''),
		custom = $state('');
	let usage = $state<Awaited<ReturnType<typeof fetchKeyQuota>>>([]),
		catalog = $state<Awaited<ReturnType<typeof loadPolicyModels>>>();
	const names: Record<string, string> = { '5h': '5-hour', daily: 'Daily', weekly: 'Weekly' };
	$effect(() => {
		session.editingKey = !!draft;
		return () => {
			session.editingKey = false;
		};
	});
	const id = (k: string) =>
		'label:' + bytesToHex(sha256(new TextEncoder().encode(session.base + '|' + k)));
	const local = (k: string) => localStorage.getItem(id(k)) || '';
	const generate = () => 'sk-' + bytesToHex(crypto.getRandomValues(new Uint8Array(24)));
	const strength = $derived(
		!draft
			? 0
			: draft.key.length >= 32 && new Set(draft.key).size >= 12
				? 3
				: draft.key.length >= 20
					? 2
					: 1
	);
	async function edit(k = '') {
		original = k;
		label = local(k);
		draft = policyDraft(policies, k || generate());
		show = !k;
		models = draft.models.join(', ');
		error = '';
		usage = [];
		custom = '';
		const owner = draft;
		catalog = undefined;
		const [report, choices] = await Promise.allSettled([fetchKeyQuota(k), loadPolicyModels()]);
		if (owner !== draft) return;
		if (report.status === 'fulfilled') usage = report.value;
		if (choices.status === 'fulfilled') catalog = choices.value;
		error = [report, choices]
			.flatMap((result) => (result.status === 'rejected' ? [message(result.reason)] : []))
			.join(' ');
	}
	function stage() {
		if (!draft) return;
		const k = draft.key.trim();
		if (!k || keys.some((item) => item !== original && item === k)) {
			error = 'Another key already uses this value. Generate a new one.';
			return;
		}
		const next = original ? changeClientKey(policies, original, k) : policies;
		write(
			original ? keys.map((a) => (a === original ? k : a)) : [...keys, k],
			applyPolicy({ ...draft, key: k, models: models.split(',') }, next)
		);
		localStorage.setItem(id(k), label.trim());
		draft = undefined;
	}
	const providers = $derived([
		...new Set([
			...(catalog?.providers ?? []),
			...usage.map((g) => g.provider),
			...(draft?.providers ?? [])
		])
	]);
	const pools = $derived([
		...new Set([
			...usage.flatMap((g) => g.pools.map((p) => p.id)),
			...Object.keys(draft?.caps ?? {})
		])
	]);
	function toggle(p: string) {
		if (draft)
			draft.providers = draft.providers.includes(p)
				? draft.providers.filter((s) => s !== p)
				: [...draft.providers, p];
	}
	function addCustom() {
		const p = custom.trim().toLowerCase();
		if (p && draft && !draft.providers.includes(p)) toggle(p);
		custom = '';
	}
</script>

<div class="grid gap-3">
	<div class="flex items-center justify-between gap-3">
		<span class="text-sm text-muted-foreground">
			{keys.length === 1 ? '1 key' : keys.length + ' keys'}
		</span>
		<Button onclick={() => edit()}><Plus />Add key</Button>
	</div>
	{#if keys.length}
		<div class="rows rounded-xl bg-card ring-1 ring-foreground/10">
			{#each keys as key, i (key)}
				{const policy = $derived(policies.find((p) => p.key === key))}
				<div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
					<div class="grid min-w-0 flex-1 gap-1">
						<div class="flex min-w-0 items-center gap-2">
							<h3 class="truncate">{local(key) || policy?.name || 'Key ' + (i + 1)}</h3>
							<code class="text-xs text-muted-foreground">
								••••{key.length > 4 ? key.slice(-4) : ''}
							</code>
						</div>
						<div class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
							{#each policy?.providers ?? [] as p (p)}<ProviderBadge provider={p} />{:else}
								<span>Any provider</span>{/each}
							{#if policy?.models?.length}<span class="truncate">
									· {policy.models.join(', ')}
								</span>{/if}
							{#if policy?.daybreak}<Badge variant="outline">Daybreak</Badge>{/if}
							{#if policy?.quota && Object.keys(policy.quota).length}<Badge variant="outline">
									Capped
								</Badge>{/if}
						</div>
					</div>
					<div class="flex items-center gap-1">
						<Button variant="ghost" size="icon-sm" aria-label="Copy key" onclick={() => copy(key)}>
							<Copy />
						</Button>
						<Button variant="outline" size="sm" onclick={() => edit(key)}>Edit policy</Button>
						<Button
							variant="ghost"
							size="icon-sm"
							class="text-muted-foreground hover:text-destructive"
							aria-label="Delete key"
							onclick={async () => {
								if (
									await ask({
										title: 'Delete this key?',
										body: 'Clients using it lose access once you save.',
										action: 'Delete key'
									})
								)
									write(
										keys.filter((k) => k !== key),
										changeClientKey(policies, key)
									);
							}}
						>
							<Trash2 />
						</Button>
					</div>
				</div>
			{/each}
		</div>
	{:else}
		<div
			class="grid place-items-center gap-2 rounded-xl border border-dashed py-10 text-muted-foreground"
		>
			<KeyRound class="size-5" />No client keys yet
		</div>
	{/if}
</div>

<Editor
	open={!!draft}
	title={original ? 'Edit key' : 'New key'}
	onclose={() => (draft = undefined)}
	onsubmit={stage}
>
	{#if draft}
		<div class="field">
			<label for="client-key">Client key</label>
			<div class="flex gap-2">
				<Input
					id="client-key"
					required
					type={show ? 'text' : 'password'}
					bind:value={draft.key}
					class="font-mono"
				/>
				<Button
					variant="outline"
					size="icon"
					aria-label={show ? 'Hide key' : 'Show key'}
					onclick={() => (show = !show)}
				>
					{#if show}<EyeOff />{:else}<Eye />{/if}
				</Button>
				<Button
					variant="outline"
					size="icon"
					aria-label="Copy key"
					onclick={() => draft && copy(draft.key)}
				>
					<Copy />
				</Button>
				<Button
					variant="outline"
					onclick={() => {
						if (draft) {
							draft.key = generate();
							show = true;
						}
					}}
				>
					<RefreshCw />{original ? 'Rotate' : 'Generate'}
				</Button>
			</div>
			<div class="flex items-center gap-2 text-xs font-normal text-muted-foreground">
				<span class="flex gap-0.5" aria-hidden="true">
					{#each [1, 2, 3] as n (n)}<span
							class={[
								'h-1 w-6 rounded-full',
								n > strength
									? 'bg-muted'
									: strength === 1
										? 'bg-destructive'
										: strength === 2
											? 'bg-warning'
											: 'bg-primary'
							]}
						></span>{/each}
				</span>
				{['', 'Weak key', 'Fair key', 'Strong key'][strength]}
			</div>
		</div>
		<div class="grid gap-4 sm:grid-cols-2">
			<label class="field"><span>Policy name</span><Input bind:value={draft.name} /></label>
			<label class="field">
				<span>Nickname on this device</span><Input bind:value={label} placeholder="Optional" />
			</label>
		</div>
		<label class="flex items-center justify-between gap-4 text-sm font-medium">
			Allow Daybreak
			<Switch
				disabled={!permits(draft.providers, 'codex')}
				bind:checked={
					() => !!draft?.daybreak && permits(draft.providers, 'codex'),
					(on) => {
						if (draft) draft.daybreak = on;
					}
				}
			/>
		</label>
		<fieldset class="grid gap-2">
			<legend class="mb-2 text-sm font-medium">Providers</legend>
			<div class="flex flex-wrap gap-1.5">
				<Toggle
					variant="outline"
					size="sm"
					pressed={!draft.providers.length}
					onPressedChange={() => {
						if (draft) draft.providers = [];
					}}
				>
					Any provider
				</Toggle>
				{#each providers as p (p)}<Toggle
						variant="outline"
						size="sm"
						class="capitalize"
						pressed={draft.providers.includes(p)}
						onPressedChange={() => toggle(p)}
					>
						{p}
					</Toggle>{/each}
			</div>
			<div class="flex gap-2">
				<Input
					aria-label="Other provider"
					placeholder="Other provider"
					bind:value={custom}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							addCustom();
						}
					}}
				/>
				<Button variant="outline" disabled={!custom.trim()} onclick={addCustom}>Add</Button>
			</div>
		</fieldset>
		<div class="field">
			<label for="key-models">Models</label>
			<div class="flex flex-wrap gap-2">
				<Input
					id="key-models"
					class="min-w-48 flex-1 font-mono"
					placeholder="Any model, or patterns like gpt-*"
					bind:value={models}
				/>
				{#if catalog}<Choice
						label="Add model"
						placeholder="Add model"
						value=""
						options={catalog.options(draft.providers)}
						onchange={(v) => (models = [models, v].filter(Boolean).join(', '))}
					/>{/if}
			</div>
		</div>
		<section class="grid gap-3">
			<h3>Quota caps</h3>
			{#each pools as pid (pid)}
				{const pool = $derived(usage.flatMap((g) => g.pools).find((p) => p.id === pid))}
				<div class="grid gap-3 rounded-lg border p-3">
					<div class="flex items-center gap-2 text-sm font-medium">
						<ProviderBadge provider={pool?.provider || pid.split('/')[0]} />
						{#if pid.includes('/')}<span>{pid.slice(pid.indexOf('/') + 1)}</span>{/if}
					</div>
					{#if pool && !pool.cappable}<p class="text-sm text-muted-foreground">
							{pool.reason || 'This pool reports no quota.'}
						</p>{:else}
						{#each windows as w (w)}
							{const reading = $derived(pool?.windows.find((row) => row.window === w))}
							{const cap = $derived(draft.caps[pid]?.[w] ?? '')}
							<div class="grid grid-cols-[minmax(0,1fr)_7rem] items-end gap-3">
								{#if reading?.consumed !== undefined}<Meter
										label={names[w]}
										used={reading.consumed}
										reset={reading.reset}
										cap={cap === '' ? null : Number(cap)}
									/>{:else}<span class="self-center text-xs font-medium">{names[w]}</span>{/if}
								<label class="relative">
									<span class="sr-only">{names[w]} cap</span>
									<Input
										type="number"
										min="0"
										max="100"
										step="any"
										class="pr-7 text-right"
										placeholder="No cap"
										value={cap}
										oninput={(e) => {
											if (draft)
												draft.caps[pid] = { ...draft.caps[pid], [w]: e.currentTarget.value };
										}}
									/>
									<span class="absolute top-1.5 right-2.5 text-sm text-muted-foreground">%</span>
								</label>
							</div>
						{/each}
					{/if}
				</div>
			{:else}<p class="text-sm text-muted-foreground">No quota pools reported</p>{/each}
		</section>
		{#if error}<p role="alert" class="text-sm text-destructive">{error}</p>{/if}
	{/if}
	{#snippet footer()}
		<Button type="submit">{original ? 'Update key' : 'Add key'}</Button>
		<Button variant="outline" onclick={() => (draft = undefined)}>Cancel</Button>
	{/snippet}
</Editor>
