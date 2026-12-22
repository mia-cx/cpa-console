<script lang="ts">
	import { hue } from './ui.svelte';
	/** The provider's name on its own stable tint. */
	let { provider }: { provider: string } = $props();
</script>

<span
	class="provider inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium capitalize"
	style:--hue={hue(provider)}
>
	{provider || 'Unknown'}
</span>
