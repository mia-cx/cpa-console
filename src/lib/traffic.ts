import { mergeTrafficSamples, type TrafficSample } from '@/features/dashboard/trafficBuckets';
import { normalizeRecentRequestUsageEntry, type ApiKeyUsageResponse } from '@/utils/recentRequests';
import type { AuthFileItem } from '@/types/authFile';
/** Combine ten-minute buckets without counting API keys reported as credentials twice. */
export function traffic(usage: ApiKeyUsageResponse, files: AuthFileItem[]) {
	const keys = new Set<string>();
	const rows = new Map<
		string,
		{ name: string; count: number; success: number; failed: number; samples: TrafficSample[] }
	>();
	function add(name: string, raw: unknown) {
		const row = rows.get(name) ?? {
			name,
			count: 0,
			success: 0,
			failed: 0,
			samples: [] as TrafficSample[]
		};
		const entry = normalizeRecentRequestUsageEntry(raw);
		row.count++;
		row.success += entry.success;
		row.failed += entry.failed;
		if (entry.recentRequests.length)
			row.samples.push({ buckets: entry.recentRequests, sampledAt: Date.now() });
		rows.set(name, row);
	}
	for (const [name, entries] of Object.entries(usage))
		for (const [key, entry] of Object.entries(entries)) {
			if (key.includes('|')) keys.add(key.slice(key.indexOf('|') + 1));
			add(name, entry);
		}
	for (const file of files)
		if (file.account_type !== 'api_key' || !keys.has(String(file.account)))
			add(file.type || file.provider || 'Unknown', file);
	const providers = [...rows.values()].sort((a, b) => b.success + b.failed - a.success - a.failed);
	const buckets = mergeTrafficSamples(providers.flatMap((p) => p.samples));
	const success = buckets.reduce((s, b) => s + b.success, 0),
		failed = buckets.reduce((s, b) => s + b.failed, 0);
	return {
		providers,
		buckets,
		success,
		failed,
		total: success + failed,
		minutes: buckets.length * 10,
		peak: Math.max(1, ...buckets.map((b) => b.success + b.failed))
	};
}
