<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Sheet from './components/ui/sheet';
	/**
	 * A side sheet holding one record's form. The footer holds the submit button;
	 * closing asks the parent through `onclose`, which decides whether to discard.
	 */
	let {
		open,
		title,
		onclose,
		onsubmit,
		children,
		footer
	}: {
		open: boolean;
		title: string;
		onclose: () => void;
		onsubmit: () => void;
		children: Snippet;
		footer: Snippet;
	} = $props();
</script>

<Sheet.Root
	bind:open={
		() => open,
		(v) => {
			if (!v) onclose();
		}
	}
>
	<Sheet.Content side="right" class="w-full gap-0 p-0 data-[side=right]:sm:max-w-xl">
		<Sheet.Header class="border-b px-6 py-4">
			<Sheet.Title class="truncate pr-8 text-lg">{title}</Sheet.Title>
		</Sheet.Header>
		<form
			class="flex min-h-0 flex-1 flex-col"
			onsubmit={(e) => {
				e.preventDefault();
				onsubmit();
			}}
		>
			<div class="grid flex-1 content-start gap-5 overflow-y-auto px-6 py-5">
				{@render children()}
			</div>
			<div class="flex flex-wrap items-center gap-2 border-t px-6 py-4">
				{@render footer()}
			</div>
		</form>
	</Sheet.Content>
</Sheet.Root>
