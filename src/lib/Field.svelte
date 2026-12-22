<script lang="ts">
	import Field from './Field.svelte';
	import Choice from './Choice.svelte';
	import { human, type Schema } from './schema';
	import { isRecord } from '@/utils/helpers';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import { Textarea } from './components/ui/textarea';
	import { Switch } from './components/ui/switch';
	import * as Collapsible from './components/ui/collapsible';
	import { X, Plus, Eye, EyeOff, ChevronRight } from '@lucide/svelte';
	/** Renders one value from a schema: a control for scalars, a group for objects, lists and maps. */
	let {
		label,
		schema,
		value,
		change,
		level = 0,
		bare = false
	}: {
		/** Show a group's fields without its collapsible heading, as in an editor sheet. */
		bare?: boolean;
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
	const uid = $props.id();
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
	{#if schema === 'boolean'}<label
			class="flex items-center justify-between gap-4 text-sm font-medium"
		>
			{label}
			<Switch checked={value === true} onCheckedChange={(v) => change(v)} />
		</label>
	{:else if schema === 'json'}<label class="field">
			<span>{label} <span class="font-normal text-muted-foreground">JSON</span></span>
			<Textarea
				rows={2}
				class="font-mono text-xs"
				value={JSON.stringify(value)}
				oninput={(e) => {
					const el = e.currentTarget;
					try {
						change(JSON.parse(el.value));
						el.setCustomValidity('');
					} catch {
						el.setCustomValidity('Enter a JSON value, including quotes around strings.');
					}
				}}
			/>
		</label>
	{:else}<label class="field">
			<span>{label}</span>
			<span class="flex gap-2">
				<Input
					type={schema === 'number' ? 'number' : schema === 'secret' && !show ? 'password' : 'text'}
					autocomplete="off"
					value={String(value ?? '')}
					oninput={(e) => {
						const v = e.currentTarget.value;
						change(schema === 'number' ? (v === '' ? undefined : Number(v)) : v);
					}}
				/>
				{#if schema === 'secret'}<Button
						variant="outline"
						size="icon"
						aria-label={show ? 'Hide ' + label : 'Show ' + label}
						onclick={() => (show = !show)}
					>
						{#if show}<EyeOff />{:else}<Eye />{/if}
					</Button>{/if}
			</span>
		</label>{/if}
{:else if 'options' in schema}<div class="field">
		<label for={uid}>{label}</label>
		<Choice
			id={uid}
			class="w-full"
			value={String(value ?? '')}
			options={schema.options.map(String)}
			onchange={(v) => change(v === 'true' || v === 'false' ? v === 'true' : v)}
		/>
	</div>
{:else}
	{#snippet body()}
		{#if 'fields' in schema}
			{#each Object.entries(schema.fields) as [k, s] (k)}
				<div class="grid gap-1">
					<Field
						level={level + 1}
						label={human(k)}
						schema={s}
						value={object[k]}
						change={(v) => patch(k, v)}
					/>
					{#if Object.hasOwn(object, k)}<button
							type="button"
							class="justify-self-start text-xs text-muted-foreground hover:text-foreground"
							onclick={() => patch(k, undefined)}
						>
							Reset {human(k)}
						</button>{/if}
				</div>
			{/each}
		{:else if 'list' in schema}
			{const list = $derived(schema.list)}
			{#each items as item, i (i)}<div
					class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2"
				>
					<div class="min-w-0">
						<Field
							level={level + 1}
							label={label + ' ' + (i + 1)}
							schema={list}
							value={item}
							change={(v) => change(items.with(i, v))}
						/>
					</div>
					<Button
						variant="ghost"
						size="icon"
						class={typeof list === 'string' ? 'mt-6' : 'mt-1'}
						aria-label={'Remove ' + label + ' ' + (i + 1)}
						onclick={() => change(items.toSpliced(i, 1))}
					>
						<X />
					</Button>
				</div>{/each}
			<div class="flex flex-wrap gap-2">
				<Button
					variant="outline"
					size="sm"
					class="h-auto min-h-7 max-w-full py-1 text-left whitespace-normal"
					onclick={() => change([...items, blank(list)])}
				>
					<Plus />Add {label.toLowerCase()}
				</Button>
				{#if label === 'Replacements'}<Button
						variant="outline"
						size="sm"
						onclick={() => change([...items, { pattern: '', replacement: '' }])}
					>
						<Plus />Add regex
					</Button>{/if}
			</div>
		{:else}
			{#each Object.entries(object) as [k, v] (k)}<div
					class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2"
				>
					<Field
						level={level + 1}
						label={k}
						schema={schema.map}
						value={v}
						change={(v) => patch(k, v)}
					/><Button
						variant="ghost"
						size="icon"
						class={typeof schema.map === 'string' ? 'mt-6' : 'mt-1'}
						aria-label={'Remove ' + k}
						onclick={() => patch(k, undefined)}
					>
						<X />
					</Button>
				</div>{/each}
			<div class="flex gap-2">
				<Input
					aria-label={label + ' key'}
					placeholder={label === 'Params' ? 'JSON path' : 'Name'}
					bind:value={name}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							add();
						}
					}}
				/><Button
					variant="outline"
					disabled={!name.trim() || Object.hasOwn(object, name.trim())}
					onclick={add}
				>
					<Plus />Add
				</Button>
			</div>
		{/if}
	{/snippet}
	{#if bare}<div class="grid gap-4">{@render body()}</div>
	{:else}
		<Collapsible.Root
			open={level === 0 || (Array.isArray(value) && value.length > 0)}
			class={level ? 'rounded-lg border px-3' : ''}
		>
			<Collapsible.Trigger
				class={[
					'group flex w-full items-center gap-1.5 text-left font-medium hover:text-primary',
					level ? 'py-2.5 text-sm' : 'pb-3 text-base'
				]}
			>
				<ChevronRight class="size-4 transition-transform group-data-[state=open]:rotate-90" />
				{label}{#if 'list' in schema}<span class="font-normal text-muted-foreground">
						· {items.length}
					</span>{/if}
			</Collapsible.Trigger>
			<Collapsible.Content class={['grid gap-4', level ? 'pb-3' : '']}>
				{@render body()}
			</Collapsible.Content>
		</Collapsible.Root>
	{/if}
{/if}
