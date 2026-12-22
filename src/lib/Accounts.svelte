<script lang="ts">
	import { untrack } from 'svelte';
	import { authFilesApi as api, modelsApi, type AuthFileFieldsPatch } from '@/services/api';
	import { guardConfigConnection } from '@/services/api/configValue';
	import type { AuthFileItem } from '@/types';
	import { getQuotaCacheKey as id } from '@/utils/quota/identity';
	import { isRecord } from '@/utils/helpers';
	import { session, loadFiles, download, run, canLeave } from './session.svelte';
	import { quota, readQuotas } from './quota.svelte';
	import { pageActions, ask } from './ui.svelte';
	import AccountCard from './AccountCard.svelte';
	import ProviderBadge from './ProviderBadge.svelte';
	import OAuth from './OAuth.svelte';
	import Field from './Field.svelte';
	import Editor from './Editor.svelte';
	import Choice from './Choice.svelte';
	import { credentialFields } from './schema';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Checkbox } from './components/ui/checkbox';
	import { Switch } from './components/ui/switch';
	import * as DropdownMenu from './components/ui/dropdown-menu';
	import * as Dialog from './components/ui/dialog';
	import * as ToggleGroup from './components/ui/toggle-group';
	import {
		Ellipsis,
		LogIn,
		Upload,
		LayoutGrid,
		List,
		ChevronLeft,
		ChevronRight,
		Search
	} from '@lucide/svelte';
	let query = $state(''),
		status = $state('All'),
		type = $state(''),
		sort = $state('Name'),
		view = $state(localStorage.getItem('cpa.accounts.view') || 'cards'),
		page = $state(1),
		size = $state('20'),
		selected = $state<string[]>([]),
		upload = $state<FileList>(),
		uploading = $state(false);
	let models = $state<{ file: AuthFileItem; list?: string[] }>(),
		signin = $state<{ file: AuthFileItem; siwc: boolean }>(),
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
	const per = $derived(Number(size));
	const pages = $derived(Math.max(1, Math.ceil(filtered.length / per))),
		current = $derived(Math.min(page, pages)),
		visible = $derived(filtered.slice((current - 1) * per, current * per));
	const chosen = $derived(session.files.filter((f) => selected.includes(id(f))));
	const pageState = $derived(
		visible.length && visible.every((f) => selected.includes(id(f)))
			? true
			: visible.some((f) => selected.includes(id(f)))
				? 'indeterminate'
				: false
	);
	$effect(() => {
		session.dirty = !!edit && JSON.stringify(fields) !== JSON.stringify(baseline);
	});
	$effect(() => {
		localStorage.setItem('cpa.accounts.view', view);
	});
	// Cards show quota, so read it for the accounts on screen that have none yet.
	$effect(() => {
		if (view !== 'cards') return;
		const missing = visible.filter((f) => !quota.reports[id(f)]);
		if (missing.length) untrack(() => void run(() => readQuotas(missing)));
	});
	pageActions(actions);
	const index = (f: AuthFileItem) => String(f.authIndex ?? '');
	const provider = (f: AuthFileItem) => f.type || f.provider || '';
	async function action(files: AuthFileItem[], op: string) {
		const check = guardConfigConnection();
		const names = [...new Set(files.map((f) => f.name))];
		if (
			op === 'Delete' &&
			!(await ask({
				title:
					names.length === 1 ? 'Delete ' + names[0] + '?' : 'Delete ' + names.length + ' accounts?',
				body: 'Their credential files are removed from the server.',
				action: names.length === 1 ? 'Delete account' : 'Delete ' + names.length + ' accounts'
			}))
		)
			return;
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
				if (failed.length)
					throw Error(
						failed.length === 1
							? '1 account failed to refresh its token.'
							: failed.length + ' accounts failed to refresh their tokens.'
					);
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
			throw Error('This credential file is not valid JSON.');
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
		session.dirty = false;
		await loadFiles();
	}
	function bulk(op: string) {
		const group =
			op === 'Delete all'
				? session.files
				: op === 'Delete matching'
					? filtered
					: op === 'Delete problems'
						? session.files.filter(problem)
						: chosen;
		void run(() => action(group, op.startsWith('Delete') ? 'Delete' : op));
	}
	const providers = $derived([...new Set(session.files.flatMap((f) => (f.type ? [f.type] : [])))]);
</script>

{#snippet actions()}
	<Button variant="outline" href="#/oauth"><LogIn />Sign in</Button>
	<Dialog.Root>
		<Dialog.Trigger>
			{#snippet child({ props })}
				<Button variant="outline" {...props}><Upload />Upload</Button>
			{/snippet}
		</Dialog.Trigger>
		<Dialog.Content>
			<Dialog.Header>
				<Dialog.Title>Upload credential files</Dialog.Title>
			</Dialog.Header>
			<Input
				aria-label="Credential files"
				type="file"
				multiple
				accept=".json"
				bind:files={upload}
			/>
			<Dialog.Footer>
				<Dialog.Close>
					{#snippet child({ props })}<Button variant="outline" {...props}>Cancel</Button>{/snippet}
				</Dialog.Close>
				<Button
					disabled={!upload?.length || uploading}
					onclick={() =>
						run(async () => {
							uploading = true;
							try {
								await action([], 'Upload');
								upload = undefined;
							} finally {
								uploading = false;
							}
						}, 'Credentials uploaded')}
				>
					Upload {upload?.length ? upload.length : ''}
					{upload?.length === 1 ? 'file' : 'files'}
				</Button>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button variant="outline" size="icon" aria-label="More account actions" {...props}>
					<Ellipsis />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-52">
			<DropdownMenu.Item onclick={() => run(() => action([], 'Refresh all'), 'Tokens refreshed')}>
				Refresh all tokens
			</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => run(() => modelsApi.refreshCatalog(), 'Catalog synced')}>
				Sync model catalogs
			</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => run(() => readQuotas(visible))}>
				Refresh quota on this page
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#snippet menu(f: AuthFileItem)}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={'Manage ' + (f.email || f.name)}
					{...props}
				>
					<Ellipsis />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-52">
			<DropdownMenu.Item disabled={!!f.runtimeOnly} onclick={() => run(() => open(f))}>
				Edit settings
			</DropdownMenu.Item>
			<DropdownMenu.Item
				onclick={() => {
					models = { file: f };
					void run(async () => {
						const list = (await api.getModelsForAuthFile(f.name)).map((m) => m.id);
						if (models?.file === f) models = { file: f, list };
					});
				}}
			>
				Models
			</DropdownMenu.Item>
			<DropdownMenu.Item
				onclick={() =>
					(location.hash =
						'/auth-files/oauth-model-alias?provider=' + encodeURIComponent(provider(f)))}
			>
				Model aliases
			</DropdownMenu.Item>
			<DropdownMenu.Item
				onclick={() =>
					(location.hash =
						'/auth-files/oauth-excluded?provider=' + encodeURIComponent(provider(f)))}
			>
				Excluded models
			</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onclick={() => run(() => action([f], 'Refresh'), 'Token refreshed')}>
				Refresh token
			</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => (signin = { file: f, siwc: false })}>
				Sign in again
			</DropdownMenu.Item>
			{#if f.siwcBindSupported}<DropdownMenu.Item
					onclick={() => (signin = { file: f, siwc: true })}
				>
					Bind SIWC
				</DropdownMenu.Item>{/if}
			<DropdownMenu.Item
				disabled={!index(f)}
				onclick={() => run(() => action([f], 'Reset cooldown'), 'Cooldown reset')}
			>
				Reset cooldown
			</DropdownMenu.Item>
			<DropdownMenu.Item
				disabled={!!f.runtimeOnly}
				onclick={() => run(() => action([f], 'Download'))}
			>
				Download
			</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item
				variant="destructive"
				disabled={!!f.runtimeOnly}
				onclick={() => run(() => action([f], 'Delete'))}
			>
				Delete
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#snippet check(f: AuthFileItem)}
	<Checkbox
		class="mt-0.5"
		aria-label={'Select ' + (f.email || f.name)}
		checked={selected.includes(id(f))}
		onCheckedChange={(v) =>
			(selected = v ? [...selected, id(f)] : selected.filter((k) => k !== id(f)))}
	/>
{/snippet}

{#snippet enabled(f: AuthFileItem)}
	<label class="flex items-center gap-2 text-sm">
		<Switch
			size="sm"
			checked={!f.disabled}
			onCheckedChange={(v) => run(() => action([f], v ? 'Enable' : 'Disable'))}
		/>Enabled
	</label>
	{#if f.priority !== undefined}<span class="text-xs text-muted-foreground">
			Priority {f.priority}
		</span>{/if}
{/snippet}

<div class="grid gap-4">
	<div class="toolbar">
		<div class="relative min-w-48 flex-1">
			<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
			<Input
				class="pl-8"
				aria-label="Search accounts"
				type="search"
				placeholder="Search accounts"
				bind:value={query}
				oninput={() => (page = 1)}
			/>
		</div>
		<Choice
			label="Provider"
			bind:value={type}
			options={[{ value: '', label: 'All providers' }, ...providers]}
		/>
		<Choice
			label="Status"
			bind:value={status}
			options={[
				{ value: 'All', label: 'Any status' },
				'Enabled',
				'Disabled',
				{ value: 'Problems', label: 'Needs attention' }
			]}
		/>
		<Choice
			label="Sort"
			bind:value={sort}
			options={[
				{ value: 'Name', label: 'Sort by name' },
				{ value: 'Priority', label: 'Sort by priority' },
				{ value: 'Modified', label: 'Recently changed' }
			]}
		/>
		<ToggleGroup.Root
			type="single"
			variant="outline"
			bind:value={() => view, (v) => v && (view = v)}
			aria-label="Layout"
		>
			<ToggleGroup.Item value="cards" aria-label="Cards"><LayoutGrid /></ToggleGroup.Item>
			<ToggleGroup.Item value="list" aria-label="List"><List /></ToggleGroup.Item>
		</ToggleGroup.Root>
	</div>
	<div class="flex min-h-9 flex-wrap items-center gap-3 text-sm">
		<label class="flex items-center gap-2">
			<Checkbox
				aria-label="Select this page"
				checked={pageState === true}
				indeterminate={pageState === 'indeterminate'}
				onCheckedChange={(v) =>
					(selected = v
						? [...new Set([...selected, ...visible.map(id)])]
						: selected.filter((k) => !visible.some((f) => id(f) === k)))}
			/>
			<span class="text-muted-foreground">
				{chosen.length ? chosen.length + ' selected' : filtered.length + ' accounts'}
			</span>
		</label>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button variant="ghost" size="sm" {...props}>Select</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content class="w-48">
				<DropdownMenu.Item onclick={() => (selected = visible.map(id))}>
					This page
				</DropdownMenu.Item>
				<DropdownMenu.Item onclick={() => (selected = filtered.map(id))}>
					All {filtered.length} matching
				</DropdownMenu.Item>
				<DropdownMenu.Item
					onclick={() => (selected = filtered.map(id).filter((k) => !selected.includes(k)))}
				>
					Invert selection
				</DropdownMenu.Item>
				<DropdownMenu.Item disabled={!selected.length} onclick={() => (selected = [])}>
					Clear selection
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button variant="ghost" size="sm" aria-label="Bulk actions" {...props}>Actions</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content class="w-56">
				{#each ['Refresh', 'Download', 'Enable', 'Disable'] as op (op)}
					<DropdownMenu.Item disabled={!chosen.length} onclick={() => bulk(op)}>
						{op === 'Refresh' ? 'Refresh tokens' : op} selected
					</DropdownMenu.Item>
				{/each}
				<DropdownMenu.Separator />
				<DropdownMenu.Item
					variant="destructive"
					disabled={!chosen.length}
					onclick={() => bulk('Delete selected')}
				>
					Delete selected
				</DropdownMenu.Item>
				<DropdownMenu.Item variant="destructive" onclick={() => bulk('Delete matching')}>
					Delete all matching
				</DropdownMenu.Item>
				<DropdownMenu.Item variant="destructive" onclick={() => bulk('Delete problems')}>
					Delete accounts that need attention
				</DropdownMenu.Item>
				<DropdownMenu.Item variant="destructive" onclick={() => bulk('Delete all')}>
					Delete every account
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
	{#if !visible.length}
		<div class="grid place-items-center gap-3 rounded-xl border border-dashed py-14 text-center">
			<p class="text-muted-foreground">
				{session.files.length ? 'No accounts match' : 'No accounts yet'}
			</p>
			<Button href="#/oauth"><LogIn />Sign in to a provider</Button>
		</div>
	{:else if view === 'cards'}
		<div class="cards">
			{#each visible as f (id(f))}
				<AccountCard file={f}>
					{#snippet select()}{@render check(f)}{/snippet}
					{#snippet actions()}{@render menu(f)}{/snippet}
					{#snippet footer()}
						{@render enabled(f)}
						{#if f.recovery?.requiresSignIn}<Button
								size="sm"
								onclick={() => (signin = { file: f, siwc: false })}
							>
								Sign in again
							</Button>{/if}
					{/snippet}
				</AccountCard>
			{/each}
		</div>
	{:else}
		<div class="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
			<div class="rows min-w-[560px]">
				{#each visible as f (id(f))}
					<div class="flex items-center gap-3 px-4 py-2.5">
						{@render check(f)}
						<ProviderBadge provider={provider(f)} />
						<div class="grid min-w-0 flex-1">
							<span class="truncate font-medium">{f.email || f.name}</span>
							{#if f.email}<span class="truncate font-mono text-xs text-muted-foreground">
									{f.name}
								</span>{/if}
						</div>
						{#if problem(f)}<span class="text-xs text-destructive">Needs attention</span>{/if}
						<span class="w-28 text-right text-xs text-muted-foreground">
							{(f.successCount ?? 0).toLocaleString('en')} ok ·
							<span class={f.failureCount ? 'text-destructive' : ''}>{f.failureCount ?? 0}</span>
							failed
						</span>
						<Switch
							size="sm"
							aria-label={'Enable ' + (f.email || f.name)}
							checked={!f.disabled}
							onCheckedChange={(v) => run(() => action([f], v ? 'Enable' : 'Disable'))}
						/>
						{@render menu(f)}
					</div>
				{/each}
			</div>
		</div>
	{/if}
	<div class="flex flex-wrap items-center justify-end gap-2 text-sm">
		<span class="mr-auto text-muted-foreground">
			{filtered.length
				? (current - 1) * per +
					1 +
					'–' +
					Math.min(current * per, filtered.length) +
					' of ' +
					filtered.length
				: ''}
		</span>
		<Choice
			class="min-w-24"
			label="Accounts per page"
			bind:value={size}
			options={['10', '20', '50', '100'].map((n) => ({ value: n, label: n + ' per page' }))}
		/>
		<Button
			variant="outline"
			size="icon"
			aria-label="Previous page"
			disabled={current === 1}
			onclick={() => (page = current - 1)}
		>
			<ChevronLeft />
		</Button>
		<span class="tabular-nums">{current} / {pages}</span>
		<Button
			variant="outline"
			size="icon"
			aria-label="Next page"
			disabled={current === pages}
			onclick={() => (page = current + 1)}
		>
			<ChevronRight />
		</Button>
	</div>
</div>

<Dialog.Root
	bind:open={
		() => !!models,
		(v) => {
			if (!v) models = undefined;
		}
	}
>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Models</Dialog.Title>
			<Dialog.Description>{models?.file.email || models?.file.name}</Dialog.Description>
		</Dialog.Header>
		{#if !models?.list}
			<p class="text-muted-foreground">Loading…</p>
		{:else if !models.list.length}
			<p class="text-muted-foreground">This account offers no models.</p>
		{:else}
			<ul class="rows max-h-80 overflow-y-auto font-mono text-xs">
				{#each models.list as m (m)}<li class="py-1.5">{m}</li>{/each}
			</ul>
		{/if}
	</Dialog.Content>
</Dialog.Root>

{#if signin}
	<OAuth file={signin.file} siwc={signin.siwc} onclose={() => (signin = undefined)} />
{/if}

<Editor
	open={!!edit}
	title={edit?.email || edit?.name || ''}
	onclose={() => {
		if (canLeave()) {
			edit = undefined;
			session.dirty = false;
		}
	}}
	onsubmit={() => run(save, 'Account saved')}
>
	{#if edit}
		<Field
			bare
			label="Account settings"
			schema={credentialFields}
			value={fields}
			change={(v) => {
				if (isRecord(v)) fields = v;
			}}
		/>
	{/if}
	{#snippet footer()}
		<Button type="submit">Save account</Button>
		<Button
			variant="outline"
			onclick={() => {
				if (canLeave()) {
					edit = undefined;
					session.dirty = false;
				}
			}}
		>
			Cancel
		</Button>
	{/snippet}
</Editor>
