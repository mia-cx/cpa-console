<script lang="ts">
	import {
		policyDraft,
		applyPolicy,
		changeClientKey,
		loadPolicyModels,
		type PolicyDraft
	} from '@/features/config/keyPolicies';
	import { fetchKeyQuota, windows, type KeyPolicy } from '@/services/api/policies';
	import { Button } from './components/ui/button';
	import { Progress } from './components/ui/progress';
	import { copy, message, session } from './session.svelte';
	import { sha256 } from '@noble/hashes/sha2.js';
	import { bytesToHex } from '@noble/hashes/utils.js';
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
			error = 'Enter a unique client key.';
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
</script>

{#if draft}
	<div class="stack">
		<div class="between">
			<h2>{original ? 'Edit key' : 'Add key'}</h2>
			<button type="button" onclick={() => (draft = undefined)}>Cancel</button>
		</div>
		<div class="line">
			<label class="min-w-44 flex-1">
				Client key<input required type={show ? 'text' : 'password'} bind:value={draft.key} />
			</label>
			<button type="button" class="self-end" onclick={() => (show = !show)}>
				{show ? 'Hide' : 'Show'}
			</button>
			<button
				type="button"
				class="self-end"
				onclick={() => {
					if (draft) {
						draft.key = generate();
						show = true;
					}
				}}
			>
				{original ? 'Rotate' : 'Generate'}
			</button>
			<button type="button" class="self-end" onclick={() => draft && copy(draft.key)}>Copy</button>
		</div>
		<small>
			Strength · {draft.key.length >= 32 && new Set(draft.key).size >= 12
				? 'Strong'
				: draft.key.length >= 20
					? 'Moderate'
					: 'Weak'}
		</small>
		<div class="grid gap-3 sm:grid-cols-2">
			<label>Policy name<input bind:value={draft.name} /></label><label>
				Browser label<input bind:value={label} />
			</label>
		</div>
		<label class="line">
			<input type="checkbox" bind:checked={draft.daybreak} />Allow Daybreak
		</label>
		<h3>Allowed providers</h3>
		<div class="line">
			<button
				type="button"
				aria-pressed={!draft.providers.length}
				onclick={() => {
					if (draft) draft.providers = [];
				}}
			>
				All
			</button>
			{#each providers as p (p)}<label class="line">
					<input
						type="checkbox"
						checked={draft.providers.includes(p)}
						onchange={() => toggle(p)}
					/>{p}
				</label>{/each}
		</div>
		<div class="line">
			<input
				class="flex-1"
				aria-label="Custom provider"
				placeholder="Provider ID"
				bind:value={custom}
			/><button
				type="button"
				disabled={!custom.trim()}
				onclick={() => {
					toggle(custom.trim().toLowerCase());
					custom = '';
				}}
			>
				Toggle provider
			</button>
		</div>
		<label>Model patterns<input placeholder="All models" bind:value={models} /></label>
		{#if catalog}<select
				aria-label="Add model"
				onchange={(e) => {
					models = [models, e.currentTarget.value].filter(Boolean).join(', ');
					e.currentTarget.value = '';
				}}
			>
				<option value="">
					Add model
				</option>{#each catalog.options(draft.providers) as model (model)}<option>
						{model}
					</option>{/each}
			</select>{/if}
		<h3>Quota caps</h3>
		{#each pools as id (id)}
			{const pool = $derived(usage.flatMap((g) => g.pools).find((p) => p.id === id))}
			<strong>{id}</strong>
			{#if pool && !pool.cappable}<p>{pool.reason || 'No quota data'}</p>{:else}
				<div class="grid gap-4 sm:grid-cols-3">
					{#each windows as w (w)}
						{const reading = $derived(pool?.windows.find((row) => row.window === w))}
						{const limit = $derived(draft.caps[id]?.[w] || '100')}
						<div class="stack">
							<label>
								{w} cap (%)<input
									type="number"
									min="0"
									max="100"
									step="any"
									placeholder="Uncapped"
									value={draft.caps[id]?.[w] ?? ''}
									oninput={(e) => {
										if (draft) draft.caps[id] = { ...draft.caps[id], [w]: e.currentTarget.value };
									}}
								/>
							</label>
							{#if reading?.consumed !== undefined}<Progress
									aria-label={w + ' consumption'}
									value={Math.min(
										100,
										Number(limit) ? (100 * reading.consumed) / Number(limit) : 100
									)}
								/><small>
									{reading.consumed}% used{reading.reset
										? ' · Resets ' + new Date(reading.reset).toLocaleString()
										: ''}
								</small>{/if}
						</div>
					{/each}
				</div>{/if}
		{:else}<p class="muted">No quota pools reported.</p>{/each}
		{#if error}<p role="alert">{error}</p>{/if}
		<Button
			class="self-start"
			onclick={(e) => {
				if (e.currentTarget.closest('form')?.reportValidity()) stage();
			}}
		>
			Stage key
		</Button>
	</div>
{:else}
	<div class="between">
		<h2>{keys.length} client {keys.length === 1 ? 'key' : 'keys'}</h2>
		<Button onclick={() => edit()}>Add key</Button>
	</div>
	{#each keys as key, i (key)}
		{const policy = $derived(policies.find((p) => p.key === key))}
		<div class="row between">
			<div>
				<h3>{local(key) || policy?.name || 'Key ' + (i + 1)}</h3>
				<code>••••{key.length > 4 ? key.slice(-4) : ''}</code> · {policy?.providers?.join(', ') ||
					'All providers'}
			</div>
			<div class="line">
				<button type="button" onclick={() => copy(key)}>Copy</button><button
					type="button"
					onclick={() => edit(key)}
				>
					Edit policy
				</button>
				<Button
					variant="destructive"
					onclick={() => {
						if (confirm('Delete this key and its policy?'))
							write(
								keys.filter((k) => k !== key),
								changeClientKey(policies, key)
							);
					}}
				>
					Delete
				</Button>
			</div>
		</div>
	{/each}{/if}
