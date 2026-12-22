<script lang="ts">
	import type { AuthFileItem } from '@/types';
	import { CODEX_CONFIG } from '@/features/quota/providers/codex/data';
	import {
		buildCodexCreditOverageRequest,
		sendCodexCreditOverage
	} from '@/features/quota/providers/codex/creditOverage';
	import { selectableResetCredits } from '@/utils/quota/resetCredits';
	import {
		readClaudeResetGrants,
		anthropicResetGrantBlocker,
		type AnthropicResetGrantStatus
	} from '@/services/api/claudeResetGrants';
	import { resetGrantOperations } from '@/features/quota/providers/claude/resetGrantOperations';
	import { getQuotaCacheKey } from '@/utils/quota/identity';
	import { guardConfigConnection } from '@/services/api/configValue';
	import { type Quota, meters } from './quota.svelte';
	import { run, notify } from './session.svelte';
	import { ask } from './ui.svelte';
	import { t } from './navigation';
	import Meter from './Meter.svelte';
	import { Button } from './components/ui/button';
	import * as Collapsible from './components/ui/collapsible';
	import { ChevronRight, ExternalLink } from '@lucide/svelte';
	/** An account's quota windows; `full` adds balances, credits, overage and reset grants. */
	let {
		file,
		q,
		refresh,
		full = false
	}: { file: AuthFileItem; q: Quota; refresh: () => Promise<void>; full?: boolean } = $props();
	let grants = $state<AnthropicResetGrantStatus>(),
		busy = $state(false),
		overage = $state<boolean>();
	const index = $derived(String(file.authIndex ?? ''));
	const money = (n: number, currency = 'USD') =>
		n.toLocaleString('en', { style: 'currency', currency });
	async function action(title: string, label: string, task: () => Promise<void>) {
		if (
			busy ||
			!(await ask({ title, body: file.email || file.name, action: label, destructive: false }))
		)
			return;
		void run(async () => {
			busy = true;
			try {
				await task();
			} finally {
				busy = false;
			}
		});
	}
</script>

{#snippet line(label: string, value: string)}
	<div class="flex justify-between gap-3 text-xs">
		<span class="text-muted-foreground">{label}</span><span class="font-medium">{value}</span>
	</div>
{/snippet}

<div class="grid gap-3">
	{#if q.error}<p class="text-xs text-destructive">{q.error}</p>{/if}
	{#if 'validation' in q && q.validation?.url}<a
			class="inline-flex items-center gap-1 text-xs"
			href={q.validation.url}
			target="_blank"
			rel="noreferrer"
		>
			Verify account<ExternalLink class="size-3" />
		</a>{/if}
	{#each meters(q) as w, i (i)}
		<Meter label={w.label} used={w.used} reset={w.reset} />
	{/each}
	{#if full}
		{#if 'dollarWindows' in q}{#each q.dollarWindows ?? [] as d (d.key)}
				{@render line(
					d.key,
					money(d.remainingDollars ?? 0) + ' left of ' + money(d.limitDollars ?? 0)
				)}
			{/each}{/if}
		{#if 'extraUsage' in q && q.extraUsage}
			{@render line(
				'Extra usage',
				money((q.extraUsage.usedCredits ?? 0) / 100, q.extraUsage.currency || 'USD') +
					' of ' +
					money((q.extraUsage.monthlyLimit ?? 0) / 100, q.extraUsage.currency || 'USD')
			)}
		{/if}
		{#if 'summary' in q}{#each q.summary as m (m.key)}
				{@render line(m.label, m.value + ' ' + (m.unit || m.currency || ''))}
			{/each}{/if}
		{#if 'billing' in q && q.billing}
			{@render line(
				q.billing.healthStatus || 'Monthly spend',
				money((q.billing.usedCents ?? 0) / 100) +
					' of ' +
					money((q.billing.monthlyLimitCents ?? 0) / 100)
			)}
		{/if}
		{#if 'rateLimitResetCredits' in q && q.status === 'success'}
			{#if q.creditsUnlimited || q.creditBalance}
				{@render line('Credits', q.creditsUnlimited ? 'Unlimited' : String(q.creditBalance))}
			{/if}
			{#if q.subscriptionActiveUntil}{@render line(
					'Subscription until',
					new Date(q.subscriptionActiveUntil).toLocaleDateString()
				)}{/if}
			<Collapsible.Root class="border-t pt-2">
				<Collapsible.Trigger
					class="group flex w-full items-center gap-1 text-xs font-medium hover:text-primary"
				>
					<ChevronRight class="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
					Reset credits · {q.rateLimitResetCreditsAvailableCount ?? '—'} available
				</Collapsible.Trigger>
				<Collapsible.Content class="grid gap-2 pt-2">
					{#if q.rateLimitResetCreditsError}<p class="text-xs text-destructive">
							{q.rateLimitResetCreditsError}
						</p>{/if}
					{#each selectableResetCredits(q.rateLimitResetCredits ?? []) as c (c.id)}
						<Button
							size="sm"
							variant="outline"
							disabled={busy}
							onclick={() =>
								action('Spend a reset credit?', 'Spend credit', async () => {
									const result = await CODEX_CONFIG.resetQuota!(file, t, c.id);
									if (result.error) throw Error(result.error);
									await refresh();
								})}
						>
							Spend credit expiring {new Date(c.expiresAt).toLocaleDateString()}
						</Button>
					{:else}<p class="text-xs text-muted-foreground">No credits to spend</p>{/each}
				</Collapsible.Content>
			</Collapsible.Root>
			<div class="flex items-center justify-between gap-2 text-xs">
				<span class="font-medium">
					Personal credit spending{overage === undefined
						? ''
						: overage
							? ' · Allowed'
							: ' · Blocked'}
				</span>
				<span class="flex gap-1">
					{#each [true, false] as v (v)}<Button
							size="xs"
							variant="outline"
							disabled={busy}
							onclick={() =>
								action(
									v ? 'Allow personal credit spending?' : 'Block personal credit spending?',
									v ? 'Allow spending' : 'Block spending',
									async () => {
										overage = await sendCodexCreditOverage(
											buildCodexCreditOverageRequest(file, v),
											v
										);
									}
								)}
						>
							{v ? 'Allow' : 'Block'}
						</Button>{/each}
				</span>
			</div>
		{/if}
		{#if file.type === 'claude' && index}
			<div class="grid gap-2 border-t pt-2">
				<Button
					size="sm"
					variant="outline"
					class="justify-self-start"
					disabled={busy}
					onclick={() =>
						run(async () => {
							grants = await readClaudeResetGrants(index);
						})}
				>
					Check reset grants
				</Button>
				{#if grants}{#each grants.grants as grant (grant.id)}
						<Button
							size="sm"
							variant="outline"
							class="justify-self-start"
							disabled={busy || !!anthropicResetGrantBlocker(grants, grant.id)}
							onclick={() =>
								action('Redeem ' + grant.label + '?', 'Redeem grant', async () => {
									const check = guardConfigConnection();
									const result = await resetGrantOperations.run(
										getQuotaCacheKey(file),
										index,
										grant.id
									);
									check();
									notify(result.unresolved ? 'Redemption not confirmed yet' : result.code);
									grants = undefined;
									await refresh();
								})}
						>
							Redeem {grant.label} · {grant.resetsLeft} left
						</Button>
					{:else}<p class="text-xs text-muted-foreground">No grants available</p>{/each}{/if}
			</div>
		{/if}
	{/if}
</div>
