import { apiClient } from './client';
import { guardConfigConnection, isMissingConfigValue } from './configValue';

export type NativeHarness = Record<string, string[]>;
export const windows = ['5h', 'daily', 'weekly'] as const;
export type QuotaWindow = (typeof windows)[number];
type Windows<T> = Partial<Record<QuotaWindow, T>>;

export interface KeyPolicy {
	key: string;
	name?: string;
	daybreak?: boolean;
	providers?: string[];
	models?: string[];
	quota?: Record<string, Windows<number>>;
}

interface Pool {
	provider: string;
	cappable: boolean;
	accounts?: number;
	reason?: string;
	windows?: Windows<{ pool_utilization: number; resets_at?: string | null }>;
}

interface KeyQuota {
	pools: Record<string, Pool>;
	keys: {
		name: string;
		key_masked: string;
		has_policy: boolean;
		usage: Record<
			string,
			Windows<{ consumed: number; cap: number | null; resets_at?: string | null }>
		>;
	}[];
}

/** Match config.MaskKey. Never attribute a colliding mask to the wrong key. */
export function quotaForKey(report: KeyQuota, key: string) {
	const dash = key.indexOf('-');
	const prefix = dash >= 0 && dash < key.length - 4 ? key.slice(0, dash + 1) : '';
	const masked = key.length > 4 ? prefix + '…' + key.slice(-4) : '…';
	const matches = report.keys.filter((entry) => entry.key_masked === masked);
	const usage = matches.length === 1 ? matches[0].usage : undefined;
	const pools = Object.entries(report.pools).map(([id, pool]) => ({
		id,
		provider: pool.provider,
		group: id.includes('/') ? id.slice(id.indexOf('/') + 1) : '',
		cappable: pool.cappable,
		reason: pool.reason,
		windows: windows
			// Before the first pool reading, CPA still reports configured caps in key usage.
			.filter((window) => pool.windows?.[window] || usage?.[id]?.[window])
			.map((window) => {
				const current = usage?.[id]?.[window];
				return {
					window,
					consumed: current?.consumed ?? (usage ? 0 : undefined),
					cap: current?.cap,
					reset: current?.resets_at || pool.windows?.[window]?.resets_at
				};
			})
	}));
	const byProvider = new Map<string, typeof pools>();
	for (const pool of pools) {
		const group = byProvider.get(pool.provider);
		if (group) group.push(pool);
		else byProvider.set(pool.provider, [pool]);
	}
	return Array.from(byProvider, ([provider, pools]) => ({ provider, pools }));
}

/** Read current consumption independently of the policy draft. */
export async function fetchKeyQuota(key: string) {
	return quotaForKey(await apiClient.get<KeyQuota>('/key-quota'), key);
}

/** ConfigV8 returns the value directly. PUT replaces it and only acknowledges success. */
function policyField<T>(section: string, field: string, empty: T) {
	const path = '/config/' + section + '/' + field;
	return async () => {
		const assertConnection = guardConfigConnection();
		const response = await apiClient.getRaw(path).catch(async (error: unknown) => {
			if (!isMissingConfigValue(error)) throw error;
			// A missing field has no ETag. Read its parent document before creating it.
			assertConnection();
			const { data, headers } = await apiClient.getRaw('/config');
			return { data: data[section]?.[field] ?? empty, headers };
		});
		assertConnection();
		const etag = response.headers.etag;
		const value: T = response.data ?? empty;
		return {
			value,
			async save(value: T) {
				assertConnection();
				await apiClient.put(path, value, { headers: etag ? { 'If-Match': etag } : {} });
				assertConnection();
			}
		};
	};
}

export const readNativeHarness = policyField<NativeHarness>('routing', 'native-harness', {});
export const readClientKeys = policyField<string[]>('access', 'api-keys', []);
export const readKeyPolicies = policyField<KeyPolicy[]>('access', 'key-policies', []);

const DEFAULT_POLL_SECONDS = 300;
const readInterval = policyField('access', 'quota-poll-interval', DEFAULT_POLL_SECONDS);

/** CPA uses five minutes when no positive interval is configured. */
export async function readQuotaPollInterval() {
	const snapshot = await readInterval();
	return { ...snapshot, value: snapshot.value > 0 ? snapshot.value : DEFAULT_POLL_SECONDS };
}
