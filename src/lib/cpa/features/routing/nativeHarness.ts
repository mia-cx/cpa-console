import type { NativeHarness } from '@/services/api/policies';
import type { RoutingMember } from '@/types/routing';

export const formats = ['claude', 'gemini', 'openai', 'openai-response', 'interactions'];

interface HarnessRow {
	provider: string;
	restricted: boolean;
	allowed: string[];
}

/** Resolve the provider ID used by CPA's scheduler, including compatible upstreams. */
export function routingProvider({ family, location }: RoutingMember): string {
	if (location.kind === 'compat') {
		const name = location.name.trim().toLowerCase();
		if (!name || name === 'openai-compatibility') return 'openai-compatibility';
		return name.startsWith('openai-compatible-') ? name : 'openai-compatible-' + name;
	}
	return family === 'interactions' ? 'gemini-interactions' : family.toLowerCase();
}

/** Include configured rules for offline providers and CPA's built-in native clients. */
export function harnessRows(rules: NativeHarness, members: RoutingMember[]): HarnessRow[] {
	const providers = new Set([
		'claude',
		'antigravity',
		'gemini-cli',
		'codex',
		'gemini',
		...members.map(routingProvider)
	]);
	providers.delete('unknown');
	const normalized = new Map(
		Object.entries(rules).map(([name, allowed]) => [name.trim().toLowerCase(), allowed])
	);
	return [...new Set([...providers, ...normalized.keys()])].map((provider) => ({
		provider,
		restricted: normalized.has(provider),
		allowed: normalized.has(provider)
			? (normalized.get(provider) ?? []).map((format) => format.trim().toLowerCase())
			: formats
	}));
}

/** Omitting a provider allows every format, while an explicit empty list blocks all. */
export function harnessMap(rows: HarnessRow[]): NativeHarness {
	return Object.fromEntries(
		rows.filter((row) => row.restricted).map((row) => [row.provider, row.allowed])
	);
}
