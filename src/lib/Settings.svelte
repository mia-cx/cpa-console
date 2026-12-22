<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { diffLines } from 'diff';
	import { configApi, configFileApi, apiClient } from '@/services/api';
	import {
		readClientKeys,
		readKeyPolicies,
		readQuotaPollInterval,
		type KeyPolicy
	} from '@/services/api/policies';
	import { guardConfigConnection } from '@/services/api/configValue';
	import {
		applyConfigPatch,
		buildConfigPatch,
		rebaseConfigDraft,
		assertConfigListsUnchanged
	} from '@/services/api/configPatch';
	import {
		parseConfigDocument,
		splitConfigStream,
		serializeConfigHead,
		validateConfigStream
	} from '@/services/api/configYaml';
	import { CONFIG_FIELD_SEARCH_INDEX } from '@/features/config/searchIndex';
	import { t, type route } from './navigation';
	import { setting, fallback } from './schema';
	import Field from './Field.svelte';
	import Keys from './Keys.svelte';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Skeleton } from './components/ui/skeleton';
	import { RotateCcw, Search, ChevronUp, ChevronDown } from '@lucide/svelte';
	import { pageActions } from './ui.svelte';
	import { session, run, canLeave, notify, message } from './session.svelte';
	let { current }: { current: ReturnType<typeof route> } = $props();
	let snapshot = $state<Awaited<ReturnType<typeof configFileApi.fetchConfigYamlSnapshot>>>(),
		yaml = $state(''),
		review = $state(false),
		busy = $state(false),
		find = $state(''),
		editor = $state<HTMLTextAreaElement>(),
		sourceChanged = $state(false),
		recover = $state(false);
	const common = ['host', 'port', 'apiKeys', 'proxyUrl', 'debug', 'loggingToFile'];
	const fields = $derived(
		CONFIG_FIELD_SEARCH_INDEX.filter((f) =>
			current.section === 'common' ? common.includes(f.fieldId) : f.sectionId === current.section
		)
	);
	const parsed = $derived.by(() => {
		try {
			validateConfigStream(yaml);
			const { first, tail } = splitConfigStream(yaml);
			const doc = parseConfigDocument(first);
			return { first, tail, doc, data: doc.toJS(), error: '' };
		} catch (e) {
			return { error: message(e) };
		}
	});
	const dirty = $derived(!!snapshot && snapshot.yaml !== yaml);
	$effect(() => {
		session.dirty = dirty;
	});
	$effect(() => {
		const target = current.field || current.params.get('edit');
		if (snapshot && target)
			void tick().then(() => {
				const row = document.getElementById(target);
				row?.scrollIntoView({ block: 'center' });
				row?.focus({ preventScroll: true });
			});
	});
	async function load() {
		const check = guardConfigConnection();
		const next = await configFileApi.fetchConfigYamlSnapshot();
		check();
		snapshot = next;
		recover = false;
		session.editingKey = false;
		yaml = next.yaml;
		sourceChanged = false;
		review = false;
	}
	pageActions(actions);
	onMount(() => {
		void run(load);
	});
	function update(entries: [string[], unknown][]) {
		const { doc, first, tail } = parsed;
		if (!doc || first === undefined) return;
		for (const [path, value] of entries) {
			if (value === undefined) doc.deleteIn(path);
			else doc.setIn(path, doc.createNode(value));
		}
		yaml = serializeConfigHead(doc, first) + tail;
	}
	function change(path: string[], v: unknown) {
		update([[path, v]]);
	}
	function writeKeys(keys: string[], policies: KeyPolicy[]) {
		const fields: [string[], unknown][] = [[['access', 'api-keys'], keys]];
		if (policies.length || parsed.data?.access?.['key-policies'])
			fields.push([['access', 'key-policies'], policies]);
		update(fields);
	}
	async function reconcile() {
		if (!snapshot || sourceChanged) return;
		const check = guardConfigConnection();
		const latest = await configFileApi.fetchConfigYamlSnapshot();
		check();
		yaml = rebaseConfigDraft(snapshot.yaml, yaml, latest.yaml);
		snapshot = latest;
		recover = false;
		review = true;
	}
	function discard() {
		if (snapshot && canLeave()) {
			yaml = snapshot.yaml;
			recover = false;
			session.editingKey = false;
			sourceChanged = false;
			review = false;
			session.error = '';
		}
	}
	async function save() {
		if (!snapshot || busy) return;
		const check = guardConfigConnection();
		const rev = apiClient.getConnectionRevision();
		busy = true;
		try {
			validateConfigStream(yaml);
			if (sourceChanged) await configFileApi.saveConfigYaml(yaml, snapshot.etag, snapshot.encoding);
			else {
				const plan = buildConfigPatch(snapshot.yaml, yaml);
				const { headers } = await apiClient.getRaw('/config');
				check();
				const latest = await configFileApi.fetchConfigYamlSnapshot();
				check();
				assertConfigListsUnchanged(snapshot.yaml, yaml, latest.yaml);
				if (snapshot.etag && snapshot.etag !== latest.etag)
					throw Error(
						'Configuration changed on the server. Review your draft and reload before saving.'
					);
				const paths = Object.keys(plan.patch);
				const single = paths.length === 1 && !plan.deletions.length && !plan.emptyMaps?.length;
				const access = parsed.data?.access;
				if (
					single &&
					paths[0] === 'access' &&
					Object.keys(plan.patch.access as object).length === 1 &&
					access
				) {
					const field = Object.keys(plan.patch.access as object)[0];
					if (field === 'quota-poll-interval')
						await (await readQuotaPollInterval()).save(access[field]);
					else if (field === 'key-policies') await (await readKeyPolicies()).save(access[field]);
					else if (field === 'api-keys') await (await readClientKeys()).save(access[field]);
					else await applyConfigPatch(plan, rev, headers.etag);
				} else if (
					single &&
					JSON.stringify(plan.patch) ===
						JSON.stringify({
							observability: {
								logs: { 'request-log': parsed.data?.observability?.logs?.['request-log'] }
							}
						})
				)
					await configApi.updateRequestLog(parsed.data.observability.logs['request-log']);
				else await applyConfigPatch(plan, rev, headers.etag);
			}
			check();
			await load();
			check();
			const cfg = await configApi.getConfig();
			check();
			session.config = cfg;
			notify('Configuration saved');
		} catch (e) {
			recover = !sourceChanged && dirty;
			throw e;
		} finally {
			busy = false;
		}
	}
	function jump(back: boolean) {
		if (!editor || !find) return;
		const at = back
			? yaml.lastIndexOf(find, editor.selectionStart - 1)
			: yaml.indexOf(find, editor.selectionEnd);
		const pos = at >= 0 ? at : back ? yaml.lastIndexOf(find) : yaml.indexOf(find);
		if (pos < 0) {
			notify('No matches');
			return;
		}
		editor.focus();
		editor.setSelectionRange(pos, pos + find.length);
		editor.scrollTop = Math.max(0, (yaml.slice(0, pos).split('\n').length - 4) * 21);
	}
</script>

{#snippet actions()}
	<nav class="inline-flex rounded-lg bg-muted p-0.5" aria-label="Editor">
		{#each [['Form', false], ['YAML', true]] as const as [name, source] (name)}
			<a
				data-slot="tab"
				href={'#/config?section=' + current.section + (source ? '&mode=source' : '')}
				aria-current={current.source === source ? 'page' : undefined}
				class="rounded-md px-3 py-1 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current]:bg-background aria-[current]:text-foreground aria-[current]:shadow-sm"
			>
				{name}
			</a>
		{/each}
	</nav>
	<Button
		variant="outline"
		onclick={() => {
			if (canLeave()) void run(load);
		}}
	>
		<RotateCcw />Reload
	</Button>
{/snippet}

{#if snapshot}
	<form
		onsubmit={(e) => {
			e.preventDefault();
			if (session.editingKey) return;
			if (!review) review = true;
			else void run(save);
		}}
	>
		<fieldset disabled={busy} class="grid grid-cols-1 gap-6">
			{#if review}
				<section class="grid gap-3">
					<h2>Review changes</h2>
					<pre
						class="max-h-[60vh] overflow-auto rounded-xl bg-card p-4 text-xs leading-relaxed ring-1 ring-foreground/10">{#each diffLines(snapshot.yaml, yaml) as part, i (i)}<span
								class={part.added
									? 'block bg-primary/10 text-primary'
									: part.removed
										? 'block bg-destructive/10 text-destructive line-through'
										: 'text-muted-foreground'}>{part.value}</span
							>{/each}</pre>
				</section>
			{:else if current.source}
				<div class="grid gap-3">
					<div class="flex gap-2">
						<div class="relative flex-1">
							<Search class="absolute top-2 left-2.5 size-4 text-muted-foreground" />
							<Input
								type="search"
								class="pl-8"
								aria-label="Find in YAML"
								placeholder="Find in YAML"
								bind:value={find}
								onkeydown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										jump(e.shiftKey);
									}
								}}
							/>
						</div>
						<Button
							variant="outline"
							size="icon"
							aria-label="Previous match"
							onclick={() => jump(true)}
						>
							<ChevronUp />
						</Button>
						<Button
							variant="outline"
							size="icon"
							aria-label="Next match"
							onclick={() => jump(false)}
						>
							<ChevronDown />
						</Button>
					</div>
					<textarea
						aria-label="Configuration YAML"
						class="h-[65vh] w-full resize-y rounded-xl border bg-card p-4 font-mono text-[13px] leading-[21px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
						spellcheck="false"
						wrap="off"
						bind:this={editor}
						bind:value={yaml}
						oninput={() => (sourceChanged = true)}></textarea>
				</div>
			{:else if parsed.doc}
				{#if current.section === 'keys'}
					{#key current}{#key snapshot}<Keys
								keys={parsed.data?.access?.['api-keys'] ?? []}
								policies={parsed.data?.access?.['key-policies'] ?? []}
								write={writeKeys}
							/>{/key}{/key}
					<section
						id="poll"
						tabindex="-1"
						class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10"
					>
						<label for="poll-interval" class="font-medium">Check key quota every</label>
						<span class="flex items-center gap-2 text-sm text-muted-foreground">
							<Input
								id="poll-interval"
								class="w-24 text-right"
								type="number"
								min="1"
								required
								value={parsed.data?.access?.['quota-poll-interval'] || 300}
								onchange={(e) =>
									change(['access', 'quota-poll-interval'], Number(e.currentTarget.value))}
							/>seconds
						</span>
					</section>
				{:else}
					<div class="rows rounded-xl bg-card ring-1 ring-foreground/10">
						{#each fields as f (f.fieldId)}
							{const path = $derived(f.yamlKeys ?? [])}
							{const value = $derived(parsed.doc.getIn(path, true))}
							{const label = $derived(
								[f.qualifierKey && t(f.qualifierKey), t(f.labelKey)].filter(Boolean).join(' · ')
							)}
							<section class="setting" id={f.fieldId} tabindex="-1">
								<div class="min-w-0 flex-1">
									{#if f.fieldId === 'apiKeys'}
										{#key snapshot}<Keys
												keys={parsed.data?.access?.['api-keys'] ?? []}
												policies={parsed.data?.access?.['key-policies'] ?? []}
												write={writeKeys}
											/>{/key}
									{:else}<Field
											{label}
											schema={setting(f.fieldId)}
											value={path.reduce((obj, k) => obj?.[k], parsed.data) ?? fallback(f.fieldId)}
											change={(v) => change(path, v)}
										/>{/if}
								</div>
								<!-- The slot stays reserved so controls don't shift when a value becomes resettable. -->
								{#if f.fieldId !== 'apiKeys'}<span class="w-12 shrink-0 text-right">
										{#if value !== undefined}<Button
												variant="ghost"
												size="xs"
												class="text-muted-foreground"
												aria-label={'Reset ' + label}
												onclick={() => change(path, undefined)}
											>
												Reset
											</Button>{/if}
									</span>{/if}
							</section>
						{/each}
						{#if current.section === 'logging'}<section
								class="setting"
								id="request-log"
								tabindex="-1"
							>
								<div class="flex-1">
									<Field
										label="Log every request"
										schema="boolean"
										value={parsed.data?.observability?.logs?.['request-log']}
										change={(v) => change(['observability', 'logs', 'request-log'], v)}
									/>
								</div>
								<span class="w-12 shrink-0"></span>
							</section>{/if}
					</div>
				{/if}
			{/if}
			{#if parsed.error}<pre role="alert" class="text-destructive">{parsed.error}</pre>{/if}
			{#if dirty && !session.editingKey}<div class="savebar">
					<Button type="submit" disabled={!!parsed.error}>
						{review ? 'Save changes' : 'Review changes'}
					</Button>
					{#if review}<Button variant="outline" onclick={() => (review = false)}>
							Back to editing
						</Button>{/if}
					{#if recover}<Button variant="outline" onclick={() => run(reconcile)}>
							Review against latest
						</Button>{/if}
					<Button variant="ghost" class="ml-auto" onclick={discard}>Discard changes</Button>
				</div>{/if}
		</fieldset>
	</form>
{:else}
	<div class="grid gap-3">
		<Skeleton class="h-14 w-full rounded-xl" /><Skeleton class="h-14 w-full rounded-xl" />
	</div>
{/if}

<style>
	section {
		scroll-margin-top: 90px;
	}
	section:focus-visible,
	section:focus {
		outline: 2px solid var(--ring);
		outline-offset: -2px;
		border-radius: var(--radius);
	}
	.setting {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		padding: 14px 16px;
	}
	/* Scalar settings sit label left, control right where there is room. */
	@media (min-width: 720px) {
		.setting :global(> div > .field) {
			grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
			align-items: center;
		}
	}
</style>
