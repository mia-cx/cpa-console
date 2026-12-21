<script lang="ts">
	import { authFilesApi as api, modelsApi, type AuthFileFieldsPatch } from '@/services/api';
	import { guardConfigConnection } from '@/services/api/configValue';
	import type { AuthFileItem } from '@/types';
	import { getQuotaCacheKey as id } from '@/utils/quota/identity';
	import { isRecord } from '@/utils/helpers';
	import { session, loadFiles, download, run, canLeave } from './session.svelte';
	import { quotaProvider, type Quota } from './quota';
	import QuotaCard from './QuotaCard.svelte';
	import OAuth from './OAuth.svelte';
	import Field from './Field.svelte';
	import { credentialFields } from './schema';
	import { Button } from './components/ui/button';
	let query = $state(''),
		status = $state('All'),
		type = $state(''),
		sort = $state('Name'),
		cards = $state(false),
		page = $state(1),
		size = $state(20),
		selected = $state<string[]>([]),
		upload = $state<FileList>();
	let models = $state<Record<string, string[]>>({}),
		quota = $state<Record<string, Quota>>({}),
		edit = $state<AuthFileItem>(),
		fields = $state<Record<string, unknown>>({}),
		baseline = $state<Record<string, unknown>>({});
	const problem = (f: AuthFileItem) =>
		!!(f.unavailable || f.recovery?.requiresSignIn || f.status === 'error');
	const filtered = $derived(
		session.files
			.filter(
				(f) =>
					(!type || type === f.type) &&
					(status === 'All' ||
						(status === 'Problems' ? problem(f) : !!f.disabled === (status === 'Disabled'))) &&
					[f.name, f.email, f.type, f.note].join(' ').toLowerCase().includes(query.toLowerCase())
			)
			.sort((a, b) =>
				sort === 'Name'
					? a.name.localeCompare(b.name)
					: sort === 'Priority'
						? (b.priority ?? 0) - (a.priority ?? 0)
						: (b.modified ?? 0) - (a.modified ?? 0)
			)
	);
	const pages = $derived(Math.max(1, Math.ceil(filtered.length / size))),
		current = $derived(Math.min(page, pages)),
		visible = $derived(filtered.slice((current - 1) * size, current * size));
	const chosen = $derived(session.files.filter((f) => selected.includes(id(f))));
	$effect(() => {
		session.dirty = !!edit && JSON.stringify(fields) !== JSON.stringify(baseline);
	});
	const index = (f: AuthFileItem) => String(f.authIndex ?? '');
	async function read(f: AuthFileItem) {
		const adapter = quotaProvider(f);
		if (adapter) quota[id(f)] = await adapter.read(f);
	}
	async function action(files: AuthFileItem[], op: string) {
		const check = guardConfigConnection();
		const names = [...new Set(files.map((f) => f.name))];
		if (op === 'Delete' && !confirm('Delete ' + names.length + ' credential files?')) return;
		try {
			if (op === 'Delete' || op === 'Upload') {
				const result =
					op === 'Delete'
						? await api.deleteFiles(names)
						: await api.uploadFiles(Array.from(upload ?? []));
				if (result.failed.length)
					throw Error(result.failed.map((x) => x.name + ' · ' + x.error).join(', '));
			} else if (op === 'Refresh all') {
				const failed = (await api.requestAllManualRefresh()).filter((r) => !r.success);
				if (failed.length) throw Error(failed.length + ' credentials failed to refresh.');
			} else
				for (const f of files) {
					check();
					if (op === 'Download') download(f.name, await api.download(f.name));
					else if (op === 'Refresh') await api.requestManualRefresh(f.name, index(f));
					else if (op === 'Reset cooldown') await api.resetCooldown(index(f));
					else await api.setStatus(f.name, op === 'Disable', index(f));
				}
			selected = [];
		} finally {
			check();
			await loadFiles();
		}
	}
	async function open(f: AuthFileItem) {
		const data: unknown = JSON.parse(await api.downloadText(f.name));
		if (!isRecord(data) || typeof credentialFields !== 'object' || !('fields' in credentialFields))
			throw Error('Invalid credential file.');
		baseline = Object.fromEntries(
			Object.keys(credentialFields.fields).flatMap((k) => {
				const value = data[k] ?? data[k.replaceAll('_', '-')] ?? f[k];
				return value === undefined ? [] : [[k, value]];
			})
		);
		fields = { ...baseline };
		edit = f;
	}
	async function save() {
		if (!edit) return;
		const changes: AuthFileFieldsPatch = Object.fromEntries(
			[...new Set([...Object.keys(fields), ...Object.keys(baseline)])]
				.filter((k) => JSON.stringify(fields[k]) !== JSON.stringify(baseline[k]))
				.map((k) => [
					k,
					fields[k] ??
						(['weight', 'request_retry'].includes(k)
							? null
							: typeof baseline[k] === 'boolean'
								? false
								: Array.isArray(baseline[k])
									? []
									: isRecord(baseline[k])
										? {}
										: typeof baseline[k] === 'number'
											? 0
											: '')
				])
		);
		await api.patchFields(edit.name, changes);
		edit = undefined;
		await loadFiles();
	}
</script>

{#if edit}<form
		class="stack"
		onsubmit={(e) => {
			e.preventDefault();
			void run(save);
		}}
	>
		<Field
			label={edit.name}
			schema={credentialFields}
			value={fields}
			change={(v) => {
				if (isRecord(v)) fields = v;
			}}
		/>
		<div class="line actions">
			<Button type="submit">Save account</Button><button
				type="button"
				onclick={() => {
					if (canLeave()) edit = undefined;
				}}
			>
				Cancel
			</button>
		</div>
	</form>
{:else}
	<div class="stack">
		<div class="line">
			<input
				class="min-w-40 flex-1"
				aria-label="Search accounts"
				type="search"
				placeholder="Search accounts"
				bind:value={query}
				oninput={() => (page = 1)}
			/>
			<select aria-label="Provider" bind:value={type}>
				<option value="">All providers</option>{#each [...new Set(session.files
							.map((f) => f.type)
							.filter(Boolean))] as p (p)}<option>{p}</option>{/each}
			</select>
			<select aria-label="Status" bind:value={status}>
				<option>All</option><option>Enabled</option><option>Disabled</option><option>
					Problems
				</option>
			</select>
			<select aria-label="Sort" bind:value={sort}>
				<option>Name</option><option>Priority</option><option>Modified</option>
			</select><button onclick={() => (cards = !cards)}>{cards ? 'List' : 'Cards'}</button>
		</div>
		<div class="line">
			<a href="#/oauth">OAuth login</a><button onclick={() => run(() => action([], 'Refresh all'))}>
				Refresh all
			</button><button onclick={() => run(() => modelsApi.refreshCatalog(), 'Catalog synced')}>
				Sync catalogs
			</button><a href="#/quota">Account quota</a>
		</div>
		<details>
			<summary>Upload credentials</summary>
			<div class="line">
				<input
					class="flex-1"
					aria-label="Credential files"
					type="file"
					multiple
					accept=".json"
					bind:files={upload}
				/><Button disabled={!upload?.length} onclick={() => run(() => action([], 'Upload'))}>
					Upload
				</Button>
			</div>
		</details>
		<div class="line">
			<strong>{chosen.length} selected</strong><button onclick={() => (selected = visible.map(id))}>
				Select page
			</button><button onclick={() => (selected = filtered.map(id))}>Select filtered</button><button
				onclick={() => (selected = filtered.map(id).filter((k) => !selected.includes(k)))}
			>
				Invert
			</button>
			<select
				aria-label="Bulk actions"
				value=""
				onchange={(e) => {
					const v = e.currentTarget.value;
					e.currentTarget.value = '';
					const group =
						v === 'Delete all'
							? session.files
							: v === 'Delete filtered'
								? filtered
								: v === 'Delete problems'
									? session.files.filter(problem)
									: chosen;
					void run(() => action(group, v.startsWith('Delete') ? 'Delete' : v));
				}}
			>
				<option value="" disabled>
					Actions
				</option>{#each ['Refresh', 'Download', 'Enable', 'Disable', 'Delete selected', 'Delete filtered', 'Delete problems', 'Delete all'] as op, i (op)}<option
						disabled={i < 5 && !chosen.length}
					>
						{op}
					</option>{/each}
			</select>
		</div>
		<div class={cards ? 'cards' : ''}>
			{#each visible as f (id(f))}
				<article class="row">
					<div class="between">
						<label class="line">
							<input type="checkbox" value={id(f)} bind:group={selected} />{f.email || f.name}
						</label><span class={problem(f) ? 'text-destructive' : 'muted'}>
							{f.type} · {f.disabled ? 'Disabled' : f.status || 'Enabled'}
						</span>
					</div>
					{#if f.email}<small>{f.name}</small>{/if}
					{#if f.statusMessage}<p>{f.statusMessage}</p>{/if}
					{#if f.recovery?.requiresSignIn}<OAuth file={f} />{/if}
					<details>
						<summary>Manage account</summary>
						<div class="stack">
							<div class="line">
								{#each [f.disabled ? 'Enable' : 'Disable', 'Refresh', 'Download', 'Reset cooldown', 'Delete'] as op (op)}
									<button
										disabled={(op === 'Reset cooldown' && !index(f)) ||
											(!!f.runtimeOnly && ['Download', 'Delete'].includes(op))}
										onclick={() => run(() => action([f], op))}
									>
										{op}
									</button>{/each}
								<button disabled={!!f.runtimeOnly} onclick={() => run(() => open(f))}>
									Edit
								</button><button
									onclick={() =>
										run(async () => {
											models[id(f)] = (await api.getModelsForAuthFile(f.name)).map((m) => m.id);
										})}
								>
									Models
								</button>
								<a
									href={'#/auth-files/oauth-model-alias?provider=' +
										encodeURIComponent(f.type || f.provider || '')}
								>
									Model aliases
								</a>
								<a
									href={'#/auth-files/oauth-excluded?provider=' +
										encodeURIComponent(f.type || f.provider || '')}
								>
									Excluded models
								</a>
								{#if quotaProvider(f)}<button onclick={() => run(() => read(f))}>Quota</button>{/if}
							</div>
							{#if f.siwcBindSupported}<OAuth file={f} siwc />{/if}
							{#if models[id(f)]}<p>{models[id(f)].join(', ') || 'No models'}</p>{/if}
							{#if quota[id(f)]}<QuotaCard file={f} q={quota[id(f)]} refresh={() => read(f)} />{/if}
							{#each f.cooldownSnapshot?.records ?? [] as r, i (i)}<p>
									{r.reason} · {r.retryAt}
								</p>{/each}
						</div>
					</details>
				</article>{:else}<p>No matching accounts</p>{/each}
		</div>
		<div class="line">
			<button disabled={current === 1} onclick={() => (page = current - 1)}>
				Previous
			</button>{current} / {pages}<button
				disabled={current === pages}
				onclick={() => (page = current + 1)}
			>
				Next
			</button><select aria-label="Accounts per page" bind:value={size}>
				{#each [10, 20, 50, 100] as n (n)}<option value={n}>{n}</option>{/each}
			</select>
		</div>
	</div>{/if}
