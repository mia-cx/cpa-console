<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import * as Sidebar from './components/ui/sidebar';
	import { useSidebar } from './components/ui/sidebar/context.svelte.js';
	import {
		KeyRound,
		Users,
		LogIn,
		Gauge,
		Server,
		Zap,
		SlidersHorizontal,
		Route,
		Replace,
		Ban,
		Network,
		Radio,
		Braces,
		ChartColumn,
		ScrollText,
		FileCog,
		Settings,
		ServerCog,
		Puzzle,
		Blocks,
		Info,
		SquareTerminal
	} from '@lucide/svelte';
	import { session } from './session.svelte';
	import { t, groups } from './navigation';
	import {
		resolvePluginAssetURL,
		type PluginResourceEntry
	} from '@/features/plugins/pluginResources';
	let {
		active,
		resources,
		resource
	}: { active: string; resources: PluginResourceEntry[]; resource?: PluginResourceEntry } =
		$props();
	const icons = {
		'/config?section=keys': KeyRound,
		'/auth-files': Users,
		'/oauth': LogIn,
		'/quota': Gauge,
		'/ai-providers': Server,
		'/quick-start': Zap,
		'/config?section=advanced': SlidersHorizontal,
		'/routing': Route,
		'/auth-files/oauth-model-alias': Replace,
		'/auth-files/oauth-excluded': Ban,
		'/config?section=network': Network,
		'/config?section=streaming': Radio,
		'/config?section=payload': Braces,
		'/': ChartColumn,
		'/logs': ScrollText,
		'/config?section=logging': FileCog,
		'/config?section=common': Settings,
		'/config?section=connectivity': ServerCog,
		'/plugins': Puzzle,
		'/config?section=extensions': Blocks,
		'/system': Info
	} as Record<string, typeof Info>;
	const sidebar = useSidebar();
	afterNavigate(() => sidebar.setOpenMobile(false));
</script>

<Sidebar.Root>
	<Sidebar.Header class="h-14 justify-center border-b px-4">
		<a href="#/" data-slot="brand" class="flex items-center gap-2 font-semibold">
			<SquareTerminal class="size-5 text-primary" />CPA Console
		</a>
	</Sidebar.Header>
	<Sidebar.Content class="gap-0 py-2">
		{#each groups(session.supports) as group (group.id)}
			<Sidebar.Group class="py-1">
				<Sidebar.GroupLabel>{t('console.' + group.id)}</Sidebar.GroupLabel>
				<Sidebar.Menu>
					{#each group.items as item (item.path)}
						{const Icon = $derived(icons[item.path] ?? Info)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={!resource && active === item.path}>
								{#snippet child({ props })}
									<a
										href={'#' + item.path}
										aria-current={!resource && active === item.path ? 'page' : undefined}
										{...props}
									>
										<Icon />
										<span>{t(item.labelKey)}</span>
									</a>
								{/snippet}
							</Sidebar.MenuButton>
							{#if item.path === '/auth-files' && session.files.length}
								<Sidebar.MenuBadge>{session.files.length}</Sidebar.MenuBadge>
							{/if}
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			</Sidebar.Group>
		{/each}
		{#if resources.length}
			<Sidebar.Group class="py-1">
				<Sidebar.GroupLabel>Plugin pages</Sidebar.GroupLabel>
				<Sidebar.Menu>
					{#each resources as p (p.route)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={resource === p}>
								{#snippet child({ props })}
									<a
										href={'#' + p.route}
										aria-current={resource === p ? 'page' : undefined}
										{...props}
									>
										{#if p.pluginLogo}<img
												alt=""
												class="size-4"
												src={resolvePluginAssetURL(p.pluginLogo, session.base)}
											/>{:else}<Puzzle />{/if}
										<span>{p.label}</span>
									</a>
								{/snippet}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			</Sidebar.Group>
		{/if}
	</Sidebar.Content>
</Sidebar.Root>
