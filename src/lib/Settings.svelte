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

<div class="between mb-5">
	<div class="line">
		<a
			href={'#/config?section=' + current.section}
			aria-current={!current.source ? 'page' : undefined}
		>
			Form
		</a><a
			href={'#/config?section=' + current.section + '&mode=source'}
			aria-current={current.source ? 'page' : undefined}
		>
			YAML
		</a>
	</div>
	<button
		onclick={() => {
			if (canLeave()) void run(load);
		}}
	>
		Reload
	</button>
</div>
{#if snapshot}
	<form
		onsubmit={(e) => {
			e.preventDefault();
			if (session.editingKey) return;
			if (!review) review = true;
			else void run(save);
		}}
	>
		<fieldset disabled={busy}>
			{#if review}
				<h2>Review changes</h2>
				<pre class="my-4">{#each diffLines(snapshot.yaml, yaml) as part, i (i)}<span
							class={part.added
								? 'font-bold text-primary'
								: part.removed
									? 'text-destructive line-through'
									: 'muted'}>{part.value}</span
						>{/each}</pre>
			{:else if current.source}
				<div class="line mb-3">
					<input
						type="search"
						class="flex-1"
						aria-label="Find in YAML"
						placeholder="Find in YAML"
						bind:value={find}
						onkeydown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								jump(e.shiftKey);
							}
						}}
					/><button type="button" onclick={() => jump(true)}>Previous</button><button
						type="button"
						onclick={() => jump(false)}
					>
						Next
					</button>
				</div>
				<textarea
					aria-label="Configuration YAML"
					class="h-[60vh] font-mono text-sm"
					spellcheck="false"
					wrap="off"
					bind:this={editor}
					bind:value={yaml}
					oninput={() => (sourceChanged = true)}></textarea>
			{:else if parsed.doc}
				{#each fields as f (f.fieldId)}
					{const path = $derived(f.yamlKeys ?? [])}
					{const value = $derived(parsed.doc.getIn(path, true))}
					{const label = $derived(
						[f.qualifierKey && t(f.qualifierKey), t(f.labelKey)].filter(Boolean).join(' · ')
					)}
					<section
						class={['row', { resettable: value !== undefined && f.fieldId !== 'apiKeys' }]}
						id={f.fieldId}
						tabindex="-1"
					>
						{#if f.fieldId === 'apiKeys'}{#key current}{#key snapshot}<Keys
										keys={parsed.data?.access?.['api-keys'] ?? []}
										policies={parsed.data?.access?.['key-policies'] ?? []}
										write={writeKeys}
									/>{/key}{/key}
						{:else}<Field
								{label}
								schema={setting(f.fieldId)}
								value={path.reduce((obj, k) => obj?.[k], parsed.data) ?? fallback(f.fieldId)}
								change={(v) => change(path, v)}
							/>
							{#if value !== undefined}<button
									type="button"
									class="clear"
									onclick={() => change(path, undefined)}
								>
									Reset
								</button>{/if}
						{/if}
					</section>
				{/each}
				{#if current.section === 'keys'}<section id="poll" class="row" tabindex="-1">
						<label>
							Quota poll interval (seconds)<input
								type="number"
								min="1"
								required
								value={parsed.data?.access?.['quota-poll-interval'] || 300}
								onchange={(e) =>
									change(['access', 'quota-poll-interval'], Number(e.currentTarget.value))}
							/>
						</label>
					</section>{/if}
				{#if current.section === 'logging'}<section class="row" id="request-log" tabindex="-1">
						<Field
							label="Request logging"
							schema="boolean"
							value={parsed.data?.observability?.logs?.['request-log']}
							change={(v) => change(['observability', 'logs', 'request-log'], v)}
						/>
					</section>{/if}
			{/if}
			{#if parsed.error}<pre role="alert" class="text-destructive">{parsed.error}</pre>{/if}
			{#if dirty && !session.editingKey}<div class="line actions">
					{#if recover}<button type="button" onclick={() => run(reconcile)}>
							Review against latest
						</button>{/if}
					<Button type="submit" disabled={!!parsed.error}>
						{review ? 'Save changes' : 'Review changes'}
					</Button>{#if review}<button type="button" onclick={() => (review = false)}>
							Edit
						</button>{/if}<button type="button" onclick={discard}>Discard</button>
				</div>{/if}
		</fieldset>
	</form>
{/if}

<style>
	section {
		position: relative;
		scroll-margin-top: 85px;
	}
	section:focus {
		outline: 2px solid var(--primary);
		outline-offset: 6px;
	}
	.resettable {
		padding-right: 52px;
	}
	.clear {
		padding: 0 6px;
		min-height: 22px;
		font-size: 12px;
		color: var(--muted-foreground);
		border: 0;
		position: absolute;
		top: 11px;
		right: 0;
	}
	a {
		padding: 6px 12px;
		border-radius: 6px;
	}
	a[aria-current] {
		background: var(--selected);
		font-weight: 600;
	}
</style>
