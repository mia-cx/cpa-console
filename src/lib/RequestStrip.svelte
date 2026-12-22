<script lang="ts">
	import {
		statusBarDataFromRecentRequests,
		type RecentRequestBucket
	} from '@/utils/recentRequests';
	/** Recent requests, one block per ten minutes, colored by that block's success rate. */
	let {
		buckets,
		success,
		failed
	}: { buckets: RecentRequestBucket[]; success: number; failed: number } = $props();
	const HEALTHY = 0.9,
		DEGRADED = 0.5;
	const data = $derived(statusBarDataFromRecentRequests(buckets));
	const color = (rate: number) =>
		rate < 0
			? 'bg-muted'
			: rate >= HEALTHY
				? 'bg-primary'
				: rate >= DEGRADED
					? 'bg-warning'
					: 'bg-destructive';
	const time = (ms: number) =>
		new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
</script>

<div class="grid gap-1.5">
	<div class="flex justify-between text-xs">
		<span class="font-medium">Requests</span>
		<span class="text-muted-foreground">
			<span class="font-medium text-foreground">{success.toLocaleString('en')}</span> ok ·
			<span class={failed ? 'font-medium text-destructive' : ''}>
				{failed.toLocaleString('en')}
			</span>
			failed
		</span>
	</div>
	<div class="flex h-4 gap-px" aria-hidden="true">
		{#each data.blockDetails as d, i (i)}
			<div
				class={['flex-1 rounded-[2px]', color(d.rate)]}
				title={time(d.startTime) + ' · ' + d.success + ' ok, ' + d.failure + ' failed'}
			></div>
		{/each}
	</div>
</div>
