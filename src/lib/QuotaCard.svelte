<script lang="ts">
	import type { AuthFileItem } from '@/types';
	import { Progress } from './components/ui/progress';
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
	import { type Quota, meters, plan } from './quota';
	import { run, notify } from './session.svelte';
	import { t } from './navigation';
	let { file, q, refresh }: { file: AuthFileItem; q: Quota; refresh: () => Promise<void> } =
		$props();
	let grants = $state<AnthropicResetGrantStatus>(),
		busy = $state(false),
		overage = $state<boolean>();
	const index = $derived(String(file.authIndex ?? ''));
	function action(prompt: string, task: () => Promise<void>) {
		if (!busy && confirm(prompt + ' for ' + file.name + '?'))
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

{#if q.error}<p role="alert" class="text-destructive">{q.error}</p>{/if}
{#if 'validation' in q && q.validation?.url}<a
		href={q.validation.url}
		target="_blank"
		rel="noreferrer"
	>
		Verify account
	</a>{/if}
{#if plan(q)}<strong>{plan(q)}</strong>{/if}
{#each meters(q) as w, i (i)}
	<div class="grid gap-1">
		<div class="between">
			<span>{w.label}</span><strong>{w.used === null ? '—' : w.used.toFixed(1) + '% used'}</strong>
		</div>
		<Progress
			aria-label={w.label}
			value={Math.max(0, Math.min(w.used ?? 0, 100))}
		/>{#if w.reset}<small>Resets {new Date(w.reset).toLocaleString()}</small>{/if}
	</div>
{/each}
{#if 'dollarWindows' in q}{#each q.dollarWindows ?? [] as d (d.key)}<p>
			{d.key} · ${d.remainingDollars} remaining of ${d.limitDollars}
			{d.resetsAt ?? ''}
		</p>{/each}{/if}
{#if 'extraUsage' in q && q.extraUsage}<p>
		Extra usage · {q.extraUsage.currency ?? ''}
		{(q.extraUsage.usedCredits ?? 0) / 100} / {(q.extraUsage.monthlyLimit ?? 0) / 100}
	</p>{/if}
{#if 'summary' in q}{#each q.summary as m (m.key)}<p>
			{m.label} · {m.value}
			{m.unit || m.currency || ''}
		</p>{/each}{/if}
{#if 'billing' in q && q.billing}<p>
		{q.billing.healthStatus || 'Monthly spend'} · ${(q.billing.usedCents ?? 0) / 100} / ${(q.billing
			.monthlyLimitCents ?? 0) / 100}
	</p>{/if}
{#if 'rateLimitResetCredits' in q && q.status === 'success'}
	<p>
		{q.creditsUnlimited ? 'Unlimited credits' : q.creditBalance ? q.creditBalance + ' credits' : ''}
		{q.subscriptionActiveUntil ? ' · ' + q.subscriptionActiveUntil : ''}
	</p>
	<details>
		<summary>Reset credits ({q.rateLimitResetCreditsAvailableCount ?? '—'})</summary>
		{q.rateLimitResetCreditsError ?? ''}
		{#each selectableResetCredits(q.rateLimitResetCredits ?? []) as c (c.id)}
			<button
				disabled={busy}
				onclick={() =>
					action('Spend reset credit expiring ' + c.expiresAt, async () => {
						const result = await CODEX_CONFIG.resetQuota!(file, t, c.id);
						if (result.error) throw Error(result.error);
						await refresh();
					})}
			>
				Redeem · {c.expiresAt}
			</button>
		{/each}
	</details>
	<details>
		<summary>
			Credit overage {overage === undefined ? '' : overage ? '· Allowed' : '· Blocked'}
		</summary>
		{#each [true, false] as v (v)}<button
				disabled={busy}
				onclick={() =>
					action(
						v ? 'Allow personal credit spending' : 'Block personal credit spending',
						async () => {
							overage = await sendCodexCreditOverage(buildCodexCreditOverageRequest(file, v), v);
						}
					)}
			>
				{v ? 'Allow' : 'Block'}
			</button>{/each}
	</details>
{/if}
{#if file.type === 'claude' && index}
	<button
		disabled={busy}
		onclick={() =>
			run(async () => {
				grants = await readClaudeResetGrants(index);
			})}
	>
		Check reset grants
	</button>
	{#if grants}{#each grants.grants as grant (grant.id)}
			<button
				disabled={busy || !!anthropicResetGrantBlocker(grants, grant.id)}
				onclick={() =>
					action('Redeem ' + grant.label, async () => {
						const check = guardConfigConnection();
						const result = await resetGrantOperations.run(getQuotaCacheKey(file), index, grant.id);
						check();
						notify(result.unresolved ? 'Unconfirmed' : result.code);
						grants = undefined;
						await refresh();
					})}
			>
				{grant.label} · {grant.resetsLeft} left
			</button>
		{:else}<small>No grants available</small>{/each}{/if}
{/if}
