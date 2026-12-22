<script lang="ts">
	import * as Select from './components/ui/select';
	import { cn } from './utils';

	type Option = string | { value: string; label: string; disabled?: boolean };
	/** A single-choice select. Options are plain strings or value/label pairs; '' is a valid value. */
	let {
		value = $bindable(''),
		options,
		label,
		placeholder = 'Choose',
		disabled = false,
		id,
		class: className,
		onchange
	}: {
		value?: string;
		options: Option[];
		/** Accessible name when no visible label points at `id`. */
		label?: string;
		placeholder?: string;
		disabled?: boolean;
		id?: string;
		class?: string;
		onchange?: (value: string) => void;
	} = $props();
	// bits-ui treats an empty value as "nothing selected", so '' travels under a stand-in.
	const EMPTY = '\u2400';
	const wrap = (v: string) => (v === '' ? EMPTY : v);
	const items = $derived(
		options.map((o) =>
			typeof o === 'string'
				? { value: wrap(o), label: o, disabled: false }
				: { ...o, value: wrap(o.value) }
		)
	);
	const selected = $derived(items.find((o) => o.value === wrap(value)));
</script>

<Select.Root
	type="single"
	bind:value={
		() => wrap(value),
		(v) => {
			value = v === EMPTY ? '' : v;
			onchange?.(value);
		}
	}
	{disabled}
	{items}
>
	<Select.Trigger {id} aria-label={label} class={cn('min-w-32', className)}>
		<span data-slot="select-value" class={selected ? '' : 'text-muted-foreground'}>
			{selected?.label ?? placeholder}
		</span>
	</Select.Trigger>
	<Select.Content class="max-h-80">
		{#each items as item (item.value)}
			<Select.Item value={item.value} label={item.label} disabled={item.disabled} />
		{/each}
	</Select.Content>
</Select.Root>
