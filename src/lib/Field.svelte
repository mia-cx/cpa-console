<script lang="ts">
	import Field from './Field.svelte';
	import { human, type Schema } from './schema';
	import { isRecord } from '@/utils/helpers';
	import { X, Plus } from '@lucide/svelte';
	let {
		label,
		schema,
		value,
		change,
		level = 0
	}: {
		label: string;
		schema: Schema;
		value: unknown;
		change: (v: unknown) => void;
		level?: number;
	} = $props();
	const items = $derived(Array.isArray(value) ? value : []);
	const object = $derived(isRecord(value) ? value : {});
	let name = $state(''),
		show = $state(false);
	function patch(k: string, v: unknown) {
		const next = { ...object, [k]: v };
		if (v === undefined) delete next[k];
		change(next);
	}
	function blank(s: Schema) {
		if (typeof s === 'object') return 'list' in s ? [] : {};
		return s === 'number' ? 0 : '';
	}
	function add() {
		if (
			name.trim() &&
			!Object.hasOwn(object, name.trim()) &&
			typeof schema === 'object' &&
			'map' in schema
		) {
			patch(name.trim(), blank(schema.map));
			name = '';
		}
	}
</script>

{#if typeof schema === 'string'}
	{#if schema === 'boolean'}<label class="line">
			<input
				type="checkbox"
				checked={value === true}
				onchange={(e) => change(e.currentTarget.checked)}
			/>{label}
		</label>
	{:else if schema === 'json'}<label>
			{label} (JSON)<textarea
				rows="2"
				value={JSON.stringify(value)}
				oninput={(e) => {
					const el = e.currentTarget;
					try {
						change(JSON.parse(el.value));
						el.setCustomValidity('');
					} catch {
						el.setCustomValidity('Enter a JSON value, including quotes around strings.');
					}
				}}></textarea>
		</label>
	{:else}<div class="line">
			<label class="flex-1">
				{label}<input
					type={schema === 'number' ? 'number' : schema === 'secret' && !show ? 'password' : 'text'}
					autocomplete="off"
					value={String(value ?? '')}
					oninput={(e) => {
						const v = e.currentTarget.value;
						change(schema === 'number' ? (v === '' ? undefined : Number(v)) : v);
					}}
				/>
			</label>
			{#if schema === 'secret'}<button
					type="button"
					class="self-end"
					onclick={() => (show = !show)}
				>
					{show ? 'Hide' : 'Show'}
				</button>{/if}
		</div>{/if}
{:else if 'options' in schema}<label>
		{label}<select
			value={String(value ?? '')}
			onchange={(e) => {
				const v = e.currentTarget.value;
				change(v === 'true' || v === 'false' ? v === 'true' : v);
			}}
		>
			<option value="" disabled>Choose</option>{#each schema.options as option (option)}<option
					value={option}
				>
					{option}
				</option>{/each}
		</select>
	</label>
{:else}
	<details open={level === 0 || (Array.isArray(value) && value.length > 0)}>
		<summary>
			{label}{#if 'list' in schema}
				({items.length}){/if}
		</summary>
		<div class="stack pl-3">
			{#if 'fields' in schema}
				{#each Object.entries(schema.fields) as [k, s] (k)}
					<div>
						<Field
							level={level + 1}
							label={human(k)}
							schema={s}
							value={object[k]}
							change={(v) => patch(k, v)}
						/>
						{#if Object.hasOwn(object, k)}<button
								type="button"
								class="reset"
								onclick={() => patch(k, undefined)}
							>
								Reset {human(k)}
							</button>{/if}
					</div>
				{/each}
			{:else if 'list' in schema}
				{const list = $derived(schema.list)}
				{#each items as item, i (i)}<div class="entry">
						<div class="min-w-0">
							<Field
								level={level + 1}
								label={label + ' ' + (i + 1)}
								schema={list}
								value={item}
								change={(v) => change(items.with(i, v))}
							/>
						</div>
						<button
							type="button"
							aria-label={'Remove ' + label + ' ' + (i + 1)}
							onclick={() => change(items.toSpliced(i, 1))}
						>
							<X size={15} />
						</button>
					</div>{/each}
				<div class="line">
					<button class="line" type="button" onclick={() => change([...items, blank(list)])}>
						<Plus size={15} />Add {label.toLowerCase()}
					</button>
					{#if label === 'Replacements'}<button
							type="button"
							onclick={() => change([...items, { pattern: '', replacement: '' }])}
						>
							Add regex
						</button>{/if}
				</div>
			{:else}
				{#each Object.entries(object) as [k, v] (k)}<div class="entry">
						<Field
							level={level + 1}
							label={k}
							schema={schema.map}
							value={v}
							change={(v) => patch(k, v)}
						/><button type="button" aria-label={'Remove ' + k} onclick={() => patch(k, undefined)}>
							<X size={15} />
						</button>
					</div>{/each}
				<div class="line">
					<input
						class="flex-1"
						aria-label={label + ' key'}
						placeholder={label === 'Params' ? 'JSON path' : 'Name'}
						bind:value={name}
					/><button
						type="button"
						disabled={!name.trim() || Object.hasOwn(object, name.trim())}
						onclick={add}
					>
						Add entry
					</button>
				</div>
			{/if}
		</div>
	</details>
{/if}

<style>
	.entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 8px;
		align-items: start;
	}
	.reset {
		font-size: 12px;
		padding: 2px 0;
		min-height: 28px;
		color: var(--muted-foreground);
		border: 0;
	}
</style>
