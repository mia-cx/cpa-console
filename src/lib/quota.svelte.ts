import type { QuotaProviderData } from '@/features/quota/providers/types';
import type { AuthFileItem } from '@/types';
import { t } from './navigation';
import { message } from './session.svelte';
import { getStatusFromError } from '@/utils/quota';
import { guardConfigConnection } from '@/services/api/configValue';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import { CODEX_CONFIG as codex } from '@/features/quota/providers/codex/data';
import { CLAUDE_CONFIG as claude } from '@/features/quota/providers/claude/data';
import { ANTIGRAVITY_CONFIG as antigravity } from '@/features/quota/providers/antigravity/data';
import { DEVIN_CONFIG as devin } from '@/features/quota/providers/devin/data';
import { GOOGLE_ULTRA_CONFIG as googleUltra } from '@/features/quota/providers/googleUltra/data';
import { META_CONFIG as meta } from '@/features/quota/providers/meta/data';
import { KIMI_CONFIG as kimi } from '@/features/quota/providers/kimi/data';
import { XAI_CONFIG as xai } from '@/features/quota/providers/xai/data';
import { COPILOT_CONFIG as copilot } from '@/features/quota/providers/copilot/data';
import { PLUGIN_CONFIG as plugin } from '@/features/quota/providers/plugin/data';
function adapter<S, D>(provider: QuotaProviderData<S, D>) {
	return {
		type: provider.type,
		accepts: provider.filterFn,
		async read(file: AuthFileItem) {
			const check = guardConfigConnection();
			try {
				const data = await provider.fetchQuota(file, t);
				check();
				return provider.buildSuccessState(
					provider.enrichQuota ? await provider.enrichQuota(file, data, t) : data
				);
			} catch (e) {
				return provider.buildErrorState(message(e), getStatusFromError(e), e);
			}
		}
	};
}
const adapters = [
	adapter(codex),
	adapter(claude),
	adapter(antigravity),
	adapter(devin),
	adapter(googleUltra),
	adapter(meta),
	adapter(kimi),
	adapter(xai),
	adapter(copilot),
	adapter(plugin)
];
export function quotaProvider(file: AuthFileItem) {
	return adapters.find((a) => a.accepts(file));
}
export type Quota =
	import('@/types').PluginQuotaState | Awaited<ReturnType<(typeof adapters)[number]['read']>>;
export function meters(q: Quota) {
	const result: { label: string; used: number | null; reset?: number | null }[] = [];
	function add(label: string, used: number | null, reset?: number | null) {
		result.push({ label, used, reset });
	}
	if ('windows' in q)
		for (const w of q.windows)
			add(
				w.label || w.id,
				'usedPercent' in w
					? w.usedPercent
					: w.remainingPercent === null
						? null
						: 100 - w.remainingPercent,
				w.resetAtMs
			);
	if ('groups' in q)
		for (const group of q.groups)
			for (const w of group.buckets)
				add(group.label + ' · ' + t(w.label), 100 * (1 - w.remainingFraction), w.resetAtMs);
	if ('rows' in q)
		for (const w of q.rows)
			add(
				w.label ?? (w.labelKey ? t(w.labelKey, w.labelParams ?? {}) : w.id),
				w.limit ? (100 * w.used) / w.limit : null,
				w.resetAtMs
			);
	if ('data' in q && q.data) {
		if ('percentRemaining' in q.data) add('Premium requests', 100 - q.data.percentRemaining);
		else
			for (const w of q.data.windows) add(w.id, w.usedPercent, w.resetAt ? w.resetAt * 1000 : null);
	}
	if ('billing' in q && q.billing)
		add(
			'Billing',
			q.billing.usagePercent,
			q.billing.periodEnd ? Date.parse(q.billing.periodEnd) : null
		);
	return result;
}
export function plan(q: Quota) {
	if ('planType' in q) return q.planType;
	if ('planName' in q) return q.planName;
	if ('subscription' in q) return q.subscription?.plan || q.subscription?.tierName;
	if ('plan' in q) return q.plan;
	if ('data' in q && q.data && 'planName' in q.data) return q.data.planName;
}

/** Quota reports shared by Accounts and Account quota, keyed by account. */
export const quota = $state<{ reports: Record<string, Quota>; loading: Record<string, boolean> }>({
	reports: {},
	loading: {}
});

/** Read one account's quota unless a read is already in flight. */
export async function readQuota(file: AuthFileItem) {
	const adapter = quotaProvider(file);
	const key = getQuotaCacheKey(file);
	if (!adapter || quota.loading[key]) return;
	quota.loading[key] = true;
	try {
		quota.reports[key] = await adapter.read(file);
	} finally {
		quota.loading[key] = false;
	}
}

/** Read quota for many accounts, four at a time, stopping if the connection changes. */
export async function readQuotas(files: AuthFileItem[]) {
	const check = guardConfigConnection(),
		list = files.filter((f) => quotaProvider(f));
	while (list.length) {
		check();
		await Promise.all(list.splice(0, 4).map(readQuota));
	}
}
