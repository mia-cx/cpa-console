<script lang="ts">
	import { onMount } from 'svelte';
	import { logsApi as api, type ErrorLogFile } from '@/services/api';
	import { emptyLogBuffer, buildLogsQuery, applyLogPage } from '@/features/logs/model/logBuffer';
	import { parseLogLine } from '@/features/logs/model/logParsing';
	import { HTTP_METHODS, STATUS_GROUPS, resolveStatusGroup } from '@/features/logs/model/logTypes';
	import { run, download, copy } from './session.svelte';
	import { pageActions, ask } from './ui.svelte';
	import Choice from './Choice.svelte';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Switch } from './components/ui/switch';
	import * as DropdownMenu from './components/ui/dropdown-menu';
	import * as Collapsible from './components/ui/collapsible';
	import { Pause, Play, Ellipsis, Search, ChevronRight, Copy, X, Minimize2 } from '@lucide/svelte';
	let logs = $state(emptyLogBuffer()),
		live = $state(true),
		raw = $state(false),
		wrap = $state(true),
		management = $state(false),
		full = $state(false),
		reading = $state(false);
	let query = $state(''),
		method = $state(''),
		level = $state(''),
		status = $state(''),
		path = $state(''),
		request = $state(''),
		preview = $state(''),
		errors = $state<ErrorLogFile[]>([]),
		count = $state(100);
	const signal = new AbortController();
	const filtered = $derived(
		logs.buffer
			.map(parseLogLine)
			.filter(
				(l) =>
					(management || !l.raw.includes('/v8/management')) &&
					(!method || method === l.method) &&
					(!level || level === l.level) &&
					(!status ||
						status === resolveStatusGroup(l.statusCode) ||
						status === String(l.statusCode)) &&
					(!path || l.path?.includes(path)) &&
					l.raw.toLowerCase().includes(query.toLowerCase())
			)
	);
	async function read(incremental = false) {
		if (reading) return;
		reading = true;
		try {
			const cursor = incremental ? logs.cursor : undefined;
			const data = await api.fetchLogs(buildLogsQuery(cursor), { signal: signal.signal });
			logs = applyLogPage(logs, data, cursor);
		} finally {
			reading = false;
		}
	}
	pageActions(actions);
	onMount(() => {
		void run(read);
		const timer = setInterval(() => {
			if (live) void run(() => read(true));
		}, 3000);
		return () => {
			clearInterval(timer);
			signal.abort();
		};
	});
	function show(name: string, file?: ErrorLogFile) {
		void run(async () => {
			preview = await api.previewLog(file ?? { name }, file ? undefined : name, signal.signal);
		});
	}
	function save(name: string, file = false) {
		void run(async () => {
			const result = file
				? await api.downloadErrorLog(name)
				: await api.downloadRequestLogById(name);
			download(name, result.data);
		});
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') full = false;
	}}
/>

{#snippet actions()}
	<Button
		variant="outline"
		onclick={() => {
			live = !live;
			if (live) void run(() => read(true));
		}}
	>
		{#if live}<Pause />Pause{:else}<Play />Resume{/if}
	</Button>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button variant="outline" size="icon" aria-label="More log actions" {...props}>
					<Ellipsis />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-48">
			<DropdownMenu.Item onclick={() => run(read)}>Refresh</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => (full = true)}>Full screen</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => copy(filtered.map((l) => l.raw).join('\n'))}>
				Copy shown lines
			</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => download('cpa.log', logs.buffer.join('\n'))}>
				Export lines
			</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item
				variant="destructive"
				disabled={reading}
				onclick={async () => {
					if (
						await ask({
							title: 'Clear server logs?',
							body: 'Every line on the server is deleted.',
							action: 'Clear logs'
						})
					)
						void run(async () => {
							live = false;
							await api.clearLogs();
							logs = emptyLogBuffer();
						});
				}}
			>
				Clear server logs
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

<div
	class={[
		'grid gap-4',
		full && 'fixed inset-0 z-30 content-start overflow-auto bg-background p-4 sm:p-6'
	]}
>
	{#if full}<div class="flex items-center justify-between">
			<h2>Logs</h2>
			<Button variant="outline" onclick={() => (full = false)}>
				<Minimize2 />Exit full screen
			</Button>
		</div>{/if}
	<div class="toolbar">
		<div class="relative min-w-48 flex-1">
			<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
			<Input
				class="pl-8"
				type="search"
				placeholder="Search logs"
				aria-label="Search logs"
				bind:value={query}
			/>
		</div>
		<Choice
			label="Level"
			bind:value={level}
			options={[
				{ value: '', label: 'All levels' },
				...['trace', 'debug', 'info', 'warn', 'error', 'fatal']
			]}
		/>
		<Choice
			label="Method"
			bind:value={method}
			options={[{ value: '', label: 'All methods' }, ...HTTP_METHODS]}
		/>
		<Input
			class="w-24"
			aria-label="Status"
			placeholder="Status"
			list="statuses"
			bind:value={status}
		/>
		<datalist id="statuses">
			{#each STATUS_GROUPS as s (s)}<option value={s}></option>{/each}
		</datalist>
		<Input class="w-36" aria-label="Path" placeholder="Path" bind:value={path} />
	</div>
	<div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
		<label class="flex items-center gap-2">
			<Switch size="sm" bind:checked={management} />Management calls
		</label>
		<label class="flex items-center gap-2"><Switch size="sm" bind:checked={raw} />Raw lines</label>
		<label class="flex items-center gap-2">
			<Switch size="sm" bind:checked={wrap} />Wrap lines
		</label>
		<span class="ml-auto text-muted-foreground">
			{filtered.length === 1 ? '1 line' : filtered.length.toLocaleString('en') + ' lines'}
		</span>
	</div>
	<Collapsible.Root class="rounded-xl bg-card ring-1 ring-foreground/10">
		<Collapsible.Trigger
			class="group flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium hover:text-primary"
		>
			<ChevronRight class="size-4 transition-transform group-data-[state=open]:rotate-90" />
			Request and error logs
		</Collapsible.Trigger>
		<Collapsible.Content class="grid gap-3 border-t px-4 py-3">
			<div class="flex flex-wrap gap-2">
				<Input
					class="min-w-48 flex-1 font-mono"
					aria-label="Request ID"
					placeholder="Request ID"
					bind:value={request}
				/>
				<Button variant="outline" disabled={!request} onclick={() => show(request)}>Preview</Button>
				<Button variant="outline" disabled={!request} onclick={() => save(request)}>
					Download
				</Button>
				<Button
					variant="outline"
					onclick={() =>
						run(async () => {
							errors = (await api.fetchErrorLogs()).files;
						})}
				>
					Show error logs
				</Button>
			</div>
			{#if errors.length}<div class="rows">
					{#each errors as file (file.name)}<div class="flex items-center gap-2 py-1.5 text-sm">
							<code class="mr-auto truncate">{file.name}</code>
							<Button variant="ghost" size="sm" onclick={() => show(file.name, file)}>
								Preview
							</Button>
							<Button variant="ghost" size="sm" onclick={() => save(file.name, true)}>
								Download
							</Button>
						</div>{/each}
				</div>{/if}
		</Collapsible.Content>
	</Collapsible.Root>
	{#if preview}<div class="grid gap-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
			<div class="flex justify-end gap-1">
				<Button variant="ghost" size="sm" onclick={() => copy(preview)}><Copy />Copy</Button>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Close preview"
					onclick={() => (preview = '')}
				>
					<X />
				</Button>
			</div>
			<pre class="max-h-80 overflow-auto text-xs">{preview}</pre>
		</div>{/if}
	<div class="overflow-x-auto rounded-xl bg-card font-mono text-xs ring-1 ring-foreground/10">
		<div class="rows">
			{#each filtered.slice(-count).reverse() as l, i (i)}<div
					class={[
						'flex gap-3 px-4 py-1.5',
						!wrap && 'whitespace-nowrap',
						l.level === 'error' && 'bg-destructive/5 text-destructive'
					]}
				>
					{#if raw}{l.raw}{:else}<span class="shrink-0 text-muted-foreground">{l.timestamp}</span>
						<span
							class={[
								'w-10 shrink-0 uppercase',
								l.level === 'warn'
									? 'text-warning'
									: l.level === 'error'
										? ''
										: 'text-muted-foreground'
							]}
						>
							{l.level}
						</span>
						<span class="min-w-0 flex-1">
							{#if l.statusCode}<span
									class={l.statusCode >= 500
										? 'text-destructive'
										: l.statusCode >= 400
											? 'text-warning'
											: 'text-primary'}
								>
									{l.statusCode}
								</span>{/if}
							{l.method ?? ''}
							{l.path ?? ''}
							<span class="text-muted-foreground">{l.message}</span>
						</span>
						{#if l.requestId}<button
								class="shrink-0 text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
								aria-label={'Preview request ' + l.requestId}
								onclick={() => {
									request = l.requestId ?? '';
									show(request);
								}}
							>
								{l.requestId}
							</button>{/if}{/if}
				</div>{:else}<p class="px-4 py-6 font-sans text-sm text-muted-foreground">
					No matching lines
				</p>{/each}
		</div>
	</div>
	{#if filtered.length > count}<Button
			variant="outline"
			class="justify-self-center"
			onclick={() => (count += 100)}
		>
			Show earlier lines
		</Button>{/if}
</div>
