<script lang="ts">
	import { page } from '$app/state';
	import { beforeNavigate, afterNavigate, goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		Search,
		PanelLeft,
		RefreshCw,
		LogOut,
		SquareTerminal,
		Eye,
		EyeOff,
		X
	} from '@lucide/svelte';
	import { session, connect, logout, stored, canLeave, refresh } from '#lib/session.svelte.js';
	import { t, index, route, groups, searchConsole } from '#lib/navigation.js';
	import {
		collectPluginResourceEntries,
		resolvePluginAssetURL
	} from '@/features/plugins/pluginResources';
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
	let base = $state(''),
		key = $state(''),
		remember = $state(false),
		reveal = $state(false),
		theme = $state('Automatic');
	let collapsed = $state(false),
		mobile = $state(false),
		drawer = $state<HTMLDialogElement>(),
		palette = $state<HTMLDialogElement>(),
		query = $state(''),
		searchInput = $state<HTMLInputElement | null>();
	let last = $state('common');
	const current = $derived(route(page.url.hash, last));
	const resources = $derived(collectPluginResourceEntries(session.plugins));
	const resource = $derived(resources.find((p) => p.route === current.raw));
	const title = $derived(resource?.label ?? (current.source ? 'YAML' : t(current.item.labelKey)));
	const catalog = $derived(index(session.plugins, session.supports));
	const results = $derived(query ? searchConsole(catalog, query) : catalog.slice(1, 22));
	let active = $state(0);
	function toggle() {
		if (mobile) drawer?.showModal();
		else {
			collapsed = !collapsed;
			localStorage.setItem('collapsed', String(collapsed));
		}
	}
	function search() {
		query = '';
		active = 0;
		palette?.showModal();
		searchInput?.focus();
	}
	function choose(i: number) {
		const result = results[i];
		if (!result) return;
		palette?.close();
		if (result.path) void goto('#' + result.path);
		else document.querySelector('select')?.focus();
	}
	function shortcut(e: KeyboardEvent) {
		if (!session.connected) return;
		if (e.metaKey || e.ctrlKey) {
			if (e.key.toLowerCase() === 'k') {
				e.preventDefault();
				search();
			} else if (e.key.toLowerCase() === 'b') {
				e.preventDefault();
				toggle();
			}
		}
		if (palette?.open) {
			if (e.key === 'Enter') {
				e.preventDefault();
				choose(active);
			}
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				active = Math.max(
					0,
					Math.min(results.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1))
				);
				document.getElementById('hit' + active)?.scrollIntoView({ block: 'nearest' });
			}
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
		collapsed = localStorage.getItem('collapsed') === 'true';
		const media = matchMedia('(max-width: 860px)');
		const resize = () => {
			mobile = media.matches;
			if (!mobile) drawer?.close();
		};
		resize();
		media.addEventListener('change', resize);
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
			media.removeEventListener('change', resize);
			window.removeEventListener('server-version-update', version);
			window.removeEventListener('server-plugin-support-update', support);
			window.removeEventListener('unauthorized', unauthorized);
		};
	});
	$effect(() => {
		document.documentElement.dataset.theme = theme;
		localStorage.setItem('cpa.theme', theme);
	});
	beforeNavigate((n) => {
		if (n.willUnload) {
			if (session.dirty || session.editingKey) n.cancel();
			return;
		}
		const destination = route(n.to?.url.hash ?? '').path;
		if (current.path.startsWith('/auth-files/') && current.path === destination) return;
		if (current.path === '/config' && destination === '/config') {
			if (session.editingKey && !confirm('Discard unstaged key changes?')) n.cancel();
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
		drawer?.close();
		palette?.close();
		session.error = '';
		if (current.path === '/config') last = current.section;
	});
</script>

<svelte:window onkeydown={shortcut} />
<svelte:head><title>{session.connected ? title : 'Connect'} · CPA Console</title></svelte:head>
{#snippet brand()}<span class="line text-base font-semibold">
		<SquareTerminal class="text-primary" size={23} />CPA Console
	</span>{/snippet}
{#snippet error()}{#if session.error}<div role="alert" class="between py-3 text-destructive">
			{session.error}<button aria-label="Dismiss error" onclick={() => (session.error = '')}>
				<X size={16} />
			</button>
		</div>{/if}{/snippet}
{#snippet nav()}
	<nav>
		<div class="between mb-4">
			{@render brand()}{#if mobile}<button aria-label="Close menu" onclick={() => drawer?.close()}>
					<X size={16} />
				</button>{/if}
		</div>
		{#each groups(session.supports) as group (group.id)}
			<h2>{t('console.' + group.id)}</h2>
			{#each group.items as item (item.path)}
				<a
					href={'#' + item.path}
					aria-current={!resource && current.item.path === item.path ? 'page' : undefined}
				>
					{t(item.labelKey)}{#if item.path === '/auth-files'}<span>
							{session.files.length}
						</span>{/if}
				</a>
			{/each}
		{/each}
		{#each resources as p (p.route)}<a
				href={'#' + p.route}
				aria-current={resource === p ? 'page' : undefined}
			>
				{#if p.pluginLogo}<img
						alt=""
						class="size-5"
						src={resolvePluginAssetURL(p.pluginLogo, session.base)}
					/>{/if}
				{p.label}
			</a>{/each}
	</nav>
{/snippet}
{#if !session.connected}
	<main class="grid min-h-dvh place-items-center p-6">
		<form
			class="stack w-full max-w-sm"
			onsubmit={(e) => {
				e.preventDefault();
				login();
			}}
		>
			{@render brand()}
			<h1 class="mt-5">Connect to CPA</h1>
			<label>Server<Input required bind:value={base} autocomplete="url" /></label>
			<label>
				Management key<span class="line flex-nowrap">
					<Input
						required
						type={reveal ? 'text' : 'password'}
						bind:value={key}
						autocomplete="current-password"
					/><Button
						variant="outline"
						aria-label={reveal ? 'Hide key' : 'Show key'}
						onclick={() => (reveal = !reveal)}
					>
						{#if reveal}<EyeOff />{:else}<Eye />{/if}
					</Button>
				</span>
			</label>
			<label class="line">
				<input type="checkbox" bind:checked={remember} />Remember key on this device
			</label>
			{@render error()}<Button type="submit" size="lg" disabled={session.busy}>
				{session.busy ? 'Connecting…' : 'Connect'}
			</Button>
		</form>
	</main>
{:else}
	<dialog bind:this={drawer} class="drawer" aria-label="Navigation">
		{#if mobile}{@render nav()}{/if}
	</dialog>
	<div class={['shell', { collapsed: collapsed || mobile }]}>
		{#if !mobile && !collapsed}<aside>{@render nav()}</aside>{/if}
		<div class="min-w-0">
			<header class="line">
				<Button variant="ghost" aria-label="Toggle navigation" onclick={toggle}>
					<PanelLeft />
				</Button>
				<button class="line search" onclick={search}>
					<Search size={16} />Search <kbd>⌘ K</kbd>
				</button>
				<a class="muted hidden truncate lg:block" href="#/system">
					{session.base.replace(/^https?:\/\//, '')} · {session.version}
				</a>
				<select aria-label="Theme" bind:value={theme}>
					{#each ['Automatic', 'White', 'Light', 'Dark'] as mode (mode)}<option>
							{mode}
						</option>{/each}
				</select>
				<Button variant="ghost" aria-label="Refresh all" onclick={refresh}><RefreshCw /></Button>
				<Button
					variant="ghost"
					aria-label="Log out"
					onclick={() => {
						if (canLeave()) logout();
					}}
				>
					<LogOut />
				</Button>
			</header>
			<main class="content">
				<h1>{title}</h1>
				{@render error()}
				{#key current.path + session.refresh}
					{#if resource}<iframe
							title={resource.label}
							src={resolvePluginAssetURL(resource.menu.path, session.base)}
							class="h-[75vh] w-full"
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
		</div>
	</div>
	<dialog bind:this={palette} aria-label="Search pages and settings">
		<div class="line mb-3">
			<Input
				ref={searchInput}
				type="search"
				aria-label="Search pages and settings"
				placeholder="Search pages and settings"
				bind:value={query}
				oninput={() => (active = 0)}
			/><Button variant="ghost" aria-label="Close search" onclick={() => palette?.close()}>
				<X />
			</Button>
		</div>
		<div class="max-h-[55vh] overflow-auto">
			{#each results as result, i (i)}<button
					id={'hit' + i}
					class={['hit between', { active: active === i }]}
					onclick={() => choose(i)}
				>
					<span>{result.label}</span><small>{result.context}</small>
				</button>{:else}<p>No matches</p>{/each}
		</div>
	</dialog>
{/if}
{#if session.notice}<div class="toast" role="status">{session.notice}</div>{/if}

<style>
	.shell {
		display: grid;
		grid-template-columns: 230px minmax(0, 1fr);
	}
	.collapsed {
		grid-template-columns: 1fr;
	}
	aside,
	.drawer {
		background: var(--secondary);
		border-right: 1px solid var(--border);
		height: 100dvh;
		overflow: auto;
		position: sticky;
		top: 0;
	}
	.drawer {
		margin: 0;
		position: fixed;
		max-height: 100dvh;
		border-radius: 0;
		padding: 0;
		width: 280px;
	}
	nav {
		padding: 18px 14px 32px;
	}
	nav h2 {
		color: var(--muted-foreground);
		font-size: 12px;
		padding: 20px 10px 5px;
	}
	nav a,
	.hit {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 10px;
		min-height: 32px;
		color: var(--foreground);
		border-radius: 7px;
		width: 100%;
		text-align: left;
	}
	nav a:hover,
	.hit:hover {
		background: var(--muted);
	}
	nav a[aria-current],
	.active {
		color: var(--primary);
		background: var(--selected);
		font-weight: 600;
	}
	header {
		height: 60px;
		border-bottom: 1px solid var(--border);
		padding: 0 24px;
		flex-wrap: nowrap !important;
		background: var(--background);
		position: sticky;
		top: 0;
		z-index: 5;
	}
	.search {
		width: min(27vw, 310px);
		margin-right: auto;
		justify-content: start;
		padding: 5px 10px;
		color: var(--muted-foreground);
	}
	kbd {
		margin-left: auto;
		font-size: 12px;
	}
	.content {
		max-width: 1120px;
		padding: 36px clamp(20px, 5vw, 76px) 90px;
		margin: auto;
	}
	.content h1 {
		margin-bottom: 28px;
	}
	@media (max-width: 650px) {
		header {
			gap: 4px;
			padding: 0 8px;
		}
		header select {
			width: 88px;
		}
		kbd {
			display: none;
		}
		.search {
			width: auto;
			border: none;
			padding: 4px;
		}
		.content {
			padding: 22px 16px 70px;
		}
		nav a {
			min-height: 40px;
		}
	}
</style>
