import {
	collectModelOptions,
	neededChannels,
	neededCredentialModels
} from '@/features/routing/logic';
import { routingProvider } from '@/features/routing/nativeHarness';
import { guardConfigConnection } from '@/services/api/configValue';
import { buildRoutingBoard, routingApi } from '@/services/api/routing';
import { windows, type KeyPolicy, type QuotaWindow } from '@/services/api/policies';
import type { RoutingModelCatalog } from '@/types/routing';

export interface PolicyDraft {
	key: string;
	name: string;
	daybreak: boolean;
	providers: string[];
	models: string[];
	caps: Record<string, Partial<Record<QuotaWindow, string>>>;
}

/** Keep zero distinct from a blank (uncapped) field while typing. */
export function policyDraft(policies: KeyPolicy[], key: string): PolicyDraft {
	const policy = policies.find((item) => item.key === key);
	const caps = Object.fromEntries(
		Object.entries(policy?.quota ?? {}).map(([pool, limits]) => [
			pool,
			Object.fromEntries(windows.map((window) => [window, String(limits?.[window] ?? '')]))
		])
	);
	return {
		key,
		// Keys without a policy are unrestricted. An existing policy defaults to standard access.
		daybreak: policy ? policy.daybreak === true : true,
		name: policy?.name ?? '',
		providers: (policy?.providers ?? []).map((provider) => provider.trim().toLowerCase()),
		models: policy?.models ?? [],
		caps
	};
}

/** Replace just this key, retaining dormant caps when a provider is temporarily excluded. */
export function applyPolicy(draft: PolicyDraft, policies: KeyPolicy[]): KeyPolicy[] {
	const { key, providers } = draft;
	const name = draft.name.trim();
	const models = [...new Set(draft.models.map((model) => model.trim()).filter(Boolean))];
	const quota: KeyPolicy['quota'] = {};
	for (const [pool, caps] of Object.entries(draft.caps)) {
		const limits = Object.entries(caps).filter(([, value]) => value !== '');
		if (!limits.length) continue;
		quota[pool] = Object.fromEntries(limits.map(([window, value]) => [window, Number(value)]));
	}
	const next: KeyPolicy = { key };
	if (name) next.name = name;
	if (providers.length) next.providers = providers;
	if (models.length) next.models = models;
	if (Object.keys(quota).length) next.quota = quota;
	const unrestricted = !name && !next.providers && !next.models && !next.quota;
	// The proxy rejects Daybreak on a key that cannot reach Codex.
	const daybreak = draft.daybreak && permits(providers, 'codex');
	if (unrestricted && daybreak) {
		return policies.filter((item) => item.key !== key);
	}
	const previous = policies.find((item) => item.key === key);
	if (daybreak || previous?.daybreak !== undefined || unrestricted) {
		next.daybreak = daybreak;
	}
	if (!previous) return [...policies, next];
	return policies.map((item) => (item.key === key ? next : item));
}

/** Rotate or delete the matching policy in the same visual config patch as its key. */
export function changeClientKey(policies: KeyPolicy[], oldKey: string, newKey?: string) {
	return newKey
		? policies.map((item) => (item.key === oldKey ? { ...item, key: newKey } : item))
		: policies.filter((item) => item.key !== oldKey);
}

/** The routing catalog knows which accounts serve each alias, even for restricted keys. */
export async function loadPolicyModels() {
	const assertCurrent = guardConfigConnection();
	const [config, files] = await Promise.all([
		routingApi.getRawConfig(),
		routingApi.listCredentials()
	]);
	assertCurrent();
	const board = buildRoutingBoard(config, files);
	const catalog: RoutingModelCatalog = { channels: {}, credentials: {} };
	await Promise.all([
		routingApi.loadChannelModels(neededChannels(board), (id, models) => {
			catalog.channels[id] = models;
		}),
		routingApi.loadCredentialModels(neededCredentialModels(board), (id, models) => {
			catalog.credentials[id] = models;
		})
	]);
	assertCurrent();
	return {
		providers: [...new Set(board.members.map(routingProvider))].filter((id) => id !== 'unknown'),
		options: (allowed: string[]) =>
			collectModelOptions(
				{
					...board,
					members: board.members.filter((member) => permits(allowed, routingProvider(member)))
				},
				catalog
			)
	};
}

/** An empty allowlist permits all providers. */
export function permits(allowed: string[], provider: string) {
	return !allowed.length || allowed.includes(provider);
}
