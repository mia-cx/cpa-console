<script lang="ts">
	import { onMount } from 'svelte';
	import { logsApi as api, type ErrorLogFile } from '@/services/api';
	import { emptyLogBuffer, buildLogsQuery, applyLogPage } from '@/features/logs/model/logBuffer';
	import { parseLogLine } from '@/features/logs/model/logParsing';
	import { HTTP_METHODS, STATUS_GROUPS, resolveStatusGroup } from '@/features/logs/model/logTypes';
	import { run, download, copy } from './session.svelte';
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
<div class={['stack', { full }]}>
	<div class="line">
		<button
			onclick={() => {
				live = !live;
				if (live) void run(() => read(true));
			}}
		>
			{live ? 'Pause' : 'Resume'}
		</button><button onclick={() => run(read)}>Refresh</button><button
			onclick={() => (full = !full)}
		>
			{full ? 'Exit fullscreen' : 'Fullscreen'}
		</button>
		<button onclick={() => download('cpa.log', logs.buffer.join('\n'))}>Export buffer</button>
		<button
			disabled={reading}
			onclick={() => {
				if (confirm('Clear server logs?'))
					void run(async () => {
						live = false;
						await api.clearLogs();
						logs = emptyLogBuffer();
					});
			}}
		>
			Clear
		</button>
	</div>
	<div class="line">
		<input
			class="min-w-36 flex-1"
			type="search"
			placeholder="Search logs"
			aria-label="Search logs"
			bind:value={query}
		/>
		<select aria-label="Level" bind:value={level}>
			<option value="">
				All levels
			</option>{#each ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as l (l)}<option>
					{l}
				</option>{/each}
		</select>
		<select aria-label="Method" bind:value={method}>
			<option value="">All methods</option>{#each HTTP_METHODS as m (m)}<option>{m}</option>{/each}
		</select>
		<input
			class="w-24"
			aria-label="Status"
			placeholder="Status"
			list="statuses"
			bind:value={status}
		/><datalist id="statuses">
			{#each STATUS_GROUPS as s (s)}<option value={s}></option>{/each}
		</datalist><input class="w-36" aria-label="Path" placeholder="Path" bind:value={path} />
	</div>
	<div class="line">
		<label class="line"><input type="checkbox" bind:checked={management} />Management</label><label
			class="line"
		>
			<input type="checkbox" bind:checked={raw} />Raw lines
		</label><label class="line"><input type="checkbox" bind:checked={wrap} />Wrap lines</label>
	</div>
	<details>
		<summary>Requests and error logs</summary>
		<div class="line">
			<input
				class="flex-1"
				aria-label="Request ID"
				placeholder="Request ID"
				bind:value={request}
			/><button disabled={!request} onclick={() => show(request)}>Preview</button><button
				disabled={!request}
				onclick={() => save(request)}
			>
				Download
			</button><button
				onclick={() =>
					run(async () => {
						errors = (await api.fetchErrorLogs()).files;
					})}
			>
				List errors
			</button>
		</div>
		{#each errors as file (file.name)}<div class="row line">
				{file.name}<button onclick={() => show(file.name, file)}>Preview</button><button
					onclick={() => save(file.name, true)}
				>
					Download
				</button>
			</div>{/each}
	</details>
	{#if preview}<div class="line">
			<button onclick={() => copy(preview)}>Copy preview</button><button
				onclick={() => (preview = '')}
			>
				Close
			</button>
		</div>
		<pre class="scroll max-h-80">{preview}</pre>{/if}
	<div class="between">
		<span>{filtered.length} lines</span>{#if filtered.length > count}<button
				onclick={() => (count += 100)}
			>
				Show older
			</button>{/if}<button onclick={() => copy(filtered.map((l) => l.raw).join('\n'))}>
			Copy filtered
		</button>
	</div>
	<div class="scroll font-mono text-xs">
		{#each filtered.slice(-count).reverse() as l, i (i)}<div
				class={['log', !wrap && 'whitespace-nowrap', l.level === 'error' && 'text-destructive']}
			>
				{#if raw}{l.raw}{:else}<span class="muted">{l.timestamp} {l.level}</span>
					{l.method ?? ''}
					{l.statusCode ?? ''}
					{l.path ?? ''}
					{l.message}
					{#if l.requestId}<button
							onclick={() => {
								request = l.requestId ?? '';
								show(request);
							}}
						>
							{l.requestId}
						</button>{/if}{/if}
			</div>{:else}<p>No matching lines</p>{/each}
	</div>
</div>

<style>
	.full {
		position: fixed;
		inset: 0;
		z-index: 8;
		padding: 18px;
		background: var(--background);
		overflow: auto;
	}
	.log {
		padding: 9px 0;
		border-bottom: 1px solid var(--border);
	}
</style>
