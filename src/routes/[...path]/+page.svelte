<script lang="ts">
	import { page } from '$app/state';
	import { beforeNavigate, afterNavigate, goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import {
		Search,
		RefreshCw,
		LogOut,
		SquareTerminal,
		Eye,
		EyeOff,
		X,
		Sun,
		Moon
	} from '@lucide/svelte';
	import { session, connect, logout, stored, canLeave, refresh } from '#lib/session.svelte.js';
	import { t, index, route, searchConsole } from '#lib/navigation.js';
	import { header, question } from '#lib/ui.svelte.js';
	import { quota } from '#lib/quota.svelte.js';
	import {
		collectPluginResourceEntries,
		resolvePluginAssetURL
	} from '@/features/plugins/pluginResources';
	import Nav from '#lib/Nav.svelte';
	import Settings from '#lib/Settings.svelte';
	import Routing from '#lib/Routing.svelte';
	import Rules from '#lib/Rules.svelte';
	import Quota from '#lib/Quota.svelte';
	import Accounts from '#lib/Accounts.svelte';
	import OAuth from '#lib/OAuth.svelte';
	import Providers from '#lib/Providers.svelte';
	import Logs from '#lib/Logs.svelte';
	import System from '#lib/System.svelte';
	import Plugins from '#lib/Plugins.svelte';
	import Usage from '#lib/Usage.svelte';
	const themes = [
		{ value: 'Automatic', label: 'Match device' },
		{ value: 'Light', label: 'Light' },
		{ value: 'White', label: 'White' },
		{ value: 'Dark', label: 'Dark' }
	];
	let base = $state(''),
		key = $state(''),
		remember = $state(false),
		reveal = $state(false),
		theme = $state('Automatic'),
		themeMenu = $state(false);
	let open = $state(true),
		palette = $state(false),
		query = $state(''),
		last = $state('common');
	const dark = new MediaQuery('prefers-color-scheme: dark');
	// Phone toasts go to the top: at the bottom they would cover the save bar.
	const phone = new MediaQuery('max-width: 640px');
	const resolved = $derived(theme === 'Automatic' ? (dark.current ? 'Dark' : 'Light') : theme);
	const current = $derived(route(page.url.hash, last));
	const resources = $derived(collectPluginResourceEntries(session.plugins));
	const resource = $derived(resources.find((p) => p.route === current.raw));
	const title = $derived(resource?.label ?? t(current.item.labelKey));
	const catalog = $derived(index(session.plugins, session.supports));
	const results = $derived(query ? searchConsole(catalog, query) : catalog.slice(1, 22));
	function choose(i: number) {
		const result = results[i];
		if (!result) return;
		palette = false;
		if (result.path) void goto('#' + result.path);
		else themeMenu = true;
	}
	function shortcut(e: KeyboardEvent) {
		if (session.connected && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			query = '';
			palette = !palette;
		}
	}
	function login() {
		void connect(base, key, remember).then(() => {
			key = '';
			reveal = false;
			if (session.connected && current.raw === '/login') void goto('#/');
		});
	}
	onMount(() => {
		const saved = stored();
		base = saved?.base || localStorage.getItem('cpa.server') || location.origin;
		theme = localStorage.getItem('cpa.theme') || 'Automatic';
		open = localStorage.getItem('collapsed') !== 'true';
		const version = (e: Event) => {
			const d = (e as CustomEvent).detail;
			session.version = d.version || session.version;
			session.date = d.buildDate || session.date;
		};
		const support = (e: Event) => (session.supports = (e as CustomEvent).detail.supportsPlugin);
		const unauthorized = () => {
			if (session.connected) {
				logout();
				session.error = 'Session expired. Connect again.';
			}
		};
		window.addEventListener('server-version-update', version);
		window.addEventListener('server-plugin-support-update', support);
		window.addEventListener('unauthorized', unauthorized);
		if (saved?.key) {
			remember = true;
			key = saved.key;
			login();
		}
		return () => {
			window.removeEventListener('server-version-update', version);
			window.removeEventListener('server-plugin-support-update', support);
			window.removeEventListener('unauthorized', unauthorized);
		};
	});
	$effect(() => {
		document.documentElement.dataset.theme = resolved;
		localStorage.setItem('cpa.theme', theme);
	});
	$effect(() => {
		if (!session.connected) quota.reports = {};
	});
	beforeNavigate((n) => {
		if (n.willUnload) {
			if (session.dirty || session.editingKey) n.cancel();
			return;
		}
		const destination = route(n.to?.url.hash ?? '').path;
		if (current.path.startsWith('/auth-files/') && current.path === destination) return;
		if (current.path === '/config' && destination === '/config') {
			if (session.editingKey && !confirm('Discard unsaved key changes?')) n.cancel();
			else session.editingKey = false;
			return;
		}
		if (!canLeave()) n.cancel();
		else {
			session.dirty = false;
			session.editingKey = false;
		}
	});
	afterNavigate(() => {
		palette = false;
		session.error = '';
		if (current.path === '/config') last = current.section;
	});
</script>

<svelte:window onkeydown={shortcut} />
<svelte:head><title>{session.connected ? title : 'Connect'} · CPA Console</title></svelte:head>
{#snippet error()}
	{#if session.error}
		<div
			role="alert"
			class="mb-6 flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
		>
			<span class="py-1">{session.error}</span>
			<Button
				variant="ghost"
				size="icon-sm"
				class="text-destructive hover:bg-destructive/10 hover:text-destructive"
				aria-label="Dismiss error"
				onclick={() => (session.error = '')}
			>
				<X />
			</Button>
		</div>
	{/if}
{/snippet}
{#if !session.connected}
	<main class="grid min-h-dvh place-items-center bg-sidebar p-4">
		<form
			class="grid w-full max-w-sm gap-5 rounded-xl bg-card p-6 shadow-sm ring-1 ring-foreground/10 sm:p-8"
			onsubmit={(e) => {
				e.preventDefault();
				login();
			}}
		>
			<div class="grid gap-3">
				<SquareTerminal class="size-7 text-primary" />
				<h1>Connect to CPA</h1>
			</div>
			<label class="field">
				<span>Server</span>
				<Input required bind:value={base} autocomplete="url" />
			</label>
			<label class="field">
				<span>Management key</span>
				<span class="flex gap-2">
					<Input
						required
						type={reveal ? 'text' : 'password'}
						bind:value={key}
						autocomplete="current-password"
					/>
					<Button
						variant="outline"
						size="icon"
						aria-label={reveal ? 'Hide key' : 'Show key'}
						onclick={() => (reveal = !reveal)}
					>
						{#if reveal}<EyeOff />{:else}<Eye />{/if}
					</Button>
				</span>
			</label>
			<label class="flex items-center gap-2 text-sm">
				<Checkbox bind:checked={remember} />Remember key on this device
			</label>
			{#if session.error}
				<p role="alert" class="text-sm text-destructive">{session.error}</p>
			{/if}
			<Button type="submit" size="lg" disabled={session.busy}>
				{session.busy ? 'Connecting…' : 'Connect'}
			</Button>
		</form>
	</main>
{:else}
	<Sidebar.Provider bind:open onOpenChange={(v) => localStorage.setItem('collapsed', String(!v))}>
		<Nav active={current.item.path} {resources} {resource} />
		<Sidebar.Inset class="min-w-0">
			<header
				class="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur sm:px-6"
			>
				<Sidebar.Trigger aria-label="Toggle navigation" />
				<Button
					variant="outline"
					class="w-9 justify-start gap-2 px-2.5 font-normal text-muted-foreground sm:w-64"
					aria-label="Search pages and settings"
					onclick={() => {
						query = '';
						palette = true;
					}}
				>
					<Search />
					<span class="hidden sm:inline">Search</span>
					<kbd
						class="ml-auto hidden rounded border bg-muted px-1.5 font-sans text-[11px] sm:inline"
					>
						Ctrl K
					</kbd>
				</Button>
				<a
					href="#/system"
					data-slot="link"
					class="ml-auto hidden truncate text-sm text-muted-foreground hover:text-foreground lg:block"
				>
					{session.base.replace(/^https?:\/\//, '')} · {session.version}
				</a>
				<div class="ml-auto flex items-center gap-1 lg:ml-2">
					<DropdownMenu.Root bind:open={themeMenu}>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button variant="ghost" size="icon" aria-label="Theme" {...props}>
									{#if resolved === 'Dark'}<Moon />{:else}<Sun />{/if}
								</Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end" class="w-40">
							<DropdownMenu.RadioGroup bind:value={theme}>
								{#each themes as option (option.value)}
									<DropdownMenu.RadioItem value={option.value}>
										{option.label}
									</DropdownMenu.RadioItem>
								{/each}
							</DropdownMenu.RadioGroup>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
					<Tooltip.Root>
						<Tooltip.Trigger onclick={refresh}>
							{#snippet child({ props })}
								<Button variant="ghost" size="icon" aria-label="Reload data" {...props}>
									<RefreshCw />
								</Button>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content>Reload data</Tooltip.Content>
					</Tooltip.Root>
					<Tooltip.Root>
						<Tooltip.Trigger
							onclick={() => {
								if (canLeave()) logout();
							}}
						>
							{#snippet child({ props })}
								<Button variant="ghost" size="icon" aria-label="Log out" {...props}>
									<LogOut />
								</Button>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content>Log out</Tooltip.Content>
					</Tooltip.Root>
				</div>
			</header>
			<main class="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8 sm:pt-8">
				<div class="mb-6 flex min-h-9 flex-wrap items-center justify-between gap-3">
					<h1>{title}</h1>
					{#if header.actions}<div class="flex flex-wrap items-center gap-2">
							{@render header.actions()}
						</div>{/if}
				</div>
				{@render error()}
				{#key current.path + session.refresh}
					{#if resource}<iframe
							title={resource.label}
							src={resolvePluginAssetURL(resource.menu.path, session.base)}
							class="h-[75vh] w-full rounded-xl border bg-card"
						></iframe>
					{:else if current.path === '/config'}<Settings
							{current}
						/>{:else if current.path === '/routing'}<Routing
							edit={current.params.get('edit') === 'harness'}
						/>{:else if current.path.startsWith('/auth-files/')}<Rules
							alias={current.path.endsWith('alias')}
							params={current.params}
						/>{:else if current.path === '/quota'}<Quota
						/>{:else if current.path === '/auth-files'}<Accounts
						/>{:else if current.path === '/oauth'}<OAuth
						/>{:else if current.path === '/ai-providers' || current.path === '/quick-start'}<Providers
							quick={current.path === '/quick-start'}
						/>{:else if current.path === '/logs'}<Logs
						/>{:else if current.path === '/system'}<System
						/>{:else if current.path === '/plugins'}<Plugins
							shop={current.params.get('view') === 'store'}
						/>{:else}<Usage />{/if}
				{/key}
			</main>
		</Sidebar.Inset>
	</Sidebar.Provider>
	<Command.Dialog
		bind:open={palette}
		shouldFilter={false}
		title="Search pages and settings"
		description="Go to a page or setting"
		class="sm:max-w-xl"
	>
		<Command.Input
			aria-label="Search pages and settings"
			placeholder="Search pages and settings"
			bind:value={query}
		/>
		<Command.List class="max-h-[min(55vh,420px)]">
			<Command.Empty>No matches</Command.Empty>
			{#each results as result, i (i)}
				<Command.Item value={String(i)} onSelect={() => choose(i)}>
					<span class="min-w-0 flex-1 truncate">{result.label}</span>
					<span class="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">
						{result.context}
					</span>
				</Command.Item>
			{/each}
		</Command.List>
	</Command.Dialog>
{/if}
<AlertDialog.Root
	open={!!question.current}
	onOpenChange={(v) => {
		if (!v) {
			question.current?.answer(false);
			question.current = undefined;
		}
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>{question.current?.title}</AlertDialog.Title>
			{#if question.current?.body}<AlertDialog.Description>
					{question.current.body}
				</AlertDialog.Description>{/if}
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action
				variant={question.current?.destructive ? 'destructive' : 'default'}
				onclick={() => {
					question.current?.answer(true);
					question.current = undefined;
				}}
			>
				{question.current?.action}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
<!-- Desktop toasts sit above the sticky save bar so they never cover its buttons. -->
<Toaster
	theme={resolved === 'Dark' ? 'dark' : 'light'}
	position={phone.current ? 'top-center' : 'bottom-right'}
	offset={{ bottom: 76, right: 24 }}
/>
