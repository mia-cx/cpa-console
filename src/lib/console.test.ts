import { it, expect } from 'vitest';
import { index, route, searchConsole, groups, t } from './navigation';
import { traffic } from './traffic';
import { quotaForKey } from '@/services/api/policies';
import { policyDraft, applyPolicy, changeClientKey } from '@/features/config/keyPolicies';
import { harnessMap, harnessRows } from '@/features/routing/nativeHarness';
import { buildConfigPatch, assertConfigListsUnchanged } from '@/services/api/configPatch';
import { findConfigFieldById } from '@/features/config/searchIndex';
import { applyNativeDisabled, isNativeKeyDisabled } from '@/services/api/nativeDisabled';
import { parseLogLine } from '@/features/logs/model/logParsing';
import { transport } from './probe';
import { apiCallApi } from '@/services/api';
import { vi } from 'vitest';
// Independent snapshot of the 111 paths in the v8 console inventory.
const inventory = [
	'oauth.providers.codex.live-media-relay.public-ip',
	'oauth.providers.codex.live-media-relay.disable-private-remote-ips',
	'upstream.codex.stream-bootstrap-buffering',
	'upstream.claude.header-defaults.arch',
	'upstream.claude.header-defaults.os',
	'upstream.claude.header-defaults.package-version',
	'upstream.claude.header-defaults.runtime-version',
	'upstream.claude.header-defaults.stabilize-device-profile',
	'upstream.claude.header-defaults.timeout',
	'upstream.claude.header-defaults.user-agent',
	'oauth.providers.codex.header-defaults.beta-features',
	'oauth.providers.codex.header-defaults.user-agent',
	'oauth.providers.devin.sensitive-words',
	'upstream.claude.disable-cloaking-model-list',
	'upstream.claude.disable-claude-cloak-mode',
	'upstream.codex.disable-codex-cloaking',
	'oauth.providers.antigravity.signature-cache-enabled',
	'plugins.enabled',
	'oauth.providers.antigravity.connection-pool.enabled',
	'oauth.providers.codex.live-media-relay.enabled',
	'upstream.claude.header-defaults.timezone',
	'oauth.providers.google-ultra.client-id',
	'oauth.providers.google-ultra.client-secret',
	'oauth.providers.google-ultra.client-version',
	'oauth.providers.codex.live-media-relay.ice-servers',
	'oauth.providers.antigravity.connection-pool.idle-conn-timeout',
	'upstream.xai.inject-x-search',
	'oauth.providers.antigravity.sensitive-words-replace',
	'oauth.providers.devin.sensitive-words-replace',
	'oauth.providers.codex.live-media-relay.udp-port-max',
	'oauth.providers.codex.live-media-relay.max-sessions',
	'oauth.providers.antigravity.connection-pool.max-idle-conns-per-host',
	'oauth.providers.codex.live-media-relay.udp-port-min',
	'models.codex-catalog',
	'models.devin-catalog',
	'models.catalog',
	'upstream.claude.model-level-cooling',
	'upstream.codex.model-level-cooling',
	'oauth.request-scoped-errors',
	'client.codex.optimize-multi-agent-v2',
	'upstream.codex.orphan-delegation-compatibility',
	'plugins.store-auth',
	'oauth.providers.antigravity.sensitive-patterns-replace',
	'oauth.providers.devin.sensitive-patterns-replace',
	'upstream.codex.response-steering',
	'oauth.providers.antigravity.sensitive-words',
	'upstream.codex.stream-bootstrap-timeout',
	'oauth.providers.antigravity.signature-bypass-strict',
	'plugins.store-sources',
	'oauth.providers.antigravity.antigravity-credits',
	'server.discovery.auth-required',
	'management.allow-remote',
	'server.tls.cert',
	'access.api-keys',
	'server.server-id',
	'management.disable-control-panel',
	'management.disable-auto-update-panel',
	'server.tls.enable',
	'server.discovery.enabled',
	'server.discovery.interfaces.exclude',
	'server.github-token',
	'server.host',
	'server.discovery.interfaces.include',
	'management.secret-key',
	'server.max-request-body-bytes',
	'oauth.auth-dir',
	'management.panel-github-repository',
	'server.port',
	'server.tls.key',
	'server.discovery.subtypes',
	'server.discovery.service-name',
	'server.discovery.service-type',
	'server.trusted-proxies',
	'server.commercial-mode',
	'observability.logs.debug',
	'observability.usage.usage-statistics-enabled',
	'observability.logs.logs-max-total-size-mb',
	'observability.logs.logging-to-file',
	'observability.usage.redis-usage-queue-retention-seconds',
	'observability.logs.error-logs-max-files',
	'oauth.auth-auto-refresh-workers',
	'routing.cooldown.disable-cooling',
	'multimedia.disable-image-generation',
	'routing.force-model-prefix',
	'multimedia.gpt-image-2-base-model',
	'routing.retry.max-retry-credentials',
	'routing.retry.max-retry-interval',
	'routing.session-affinity-rebind-on-models',
	'requests.passthrough-headers',
	'routing.cooldown.save-cooldown-status',
	'requests.proxy-url',
	'routing.retry.request-retry',
	'routing.strategy',
	'routing.session-affinity',
	'routing.session-affinity-ttl',
	'routing.session-affinity-rebind-on',
	'routing.session-affinity-subagents',
	'routing.cooldown.transient-error-cooldown-seconds',
	'requests.tls-handshake-timeout-seconds',
	'multimedia.video-result-auth-cache-ttl',
	'oauth.providers.aistudio.ws-auth',
	'requests.payload.default-raw',
	'requests.payload.default',
	'requests.payload.filter',
	'requests.payload.override-raw',
	'requests.payload.override',
	'requests.payload.replace',
	'requests.streaming.bootstrap-retries',
	'requests.streaming.keepalive-seconds',
	'requests.streaming.send-keepalive-before-ft',
	'requests.nonstream-keepalive-interval'
];
const entries = index([]);
it('finds every sidebar page by name and respects plugin support', () => {
	for (const page of groups(true).flatMap((group) => group.items)) {
		const name = t(page.labelKey);
		expect(name).not.toBe(page.labelKey);
		expect(
			searchConsole(entries, name).some((hit) => hit.path === page.path),
			name
		).toBe(true);
	}
	expect(index([], false).some((hit) => hit.path === '/plugins')).toBe(false);
});
it('finds every visual setting by its full path and links to the matching form control', () => {
	for (const path of inventory) {
		const hit = searchConsole(entries, path)[0];
		expect(hit?.path, path).toBeTruthy();
		const dest = route(hit.path!);
		expect(findConfigFieldById(dest.field)?.yamlKeys?.join('.'), path).toBe(path);
		expect(hit.label).not.toMatch(/config_management|sensitive_replacements/);
	}
});
it('finds policy, harness and log controls through synonyms and exact paths', () => {
	for (const [term, path] of Object.entries({
		daybreak: '/config?field=apiKeys',
		'access.key-policies.quota': '/config?field=apiKeys',
		'access.quota-poll-interval': '/config?section=keys&edit=poll',
		'routing.native-harness': '/routing?edit=harness',
		'observability.logs.request-log': '/config?section=logging&edit=request-log',
		'config.yaml': '/config?mode=source'
	}))
		expect(searchConsole(entries, term)[0]?.path, term).toBe(path);
});
it('retains the page and view from old links', () => {
	expect(route('#/api-keys').section).toBe('keys');
	expect(route('#/plugin-store').params.get('view')).toBe('store');
	expect(
		route('#/auth-files/oauth-model-alias?provider=codex&view=graph').params.get('provider')
	).toBe('codex');
	expect(route('#/ai-providers/codex').path).toBe('/ai-providers');
	expect(route('#/not-a-page').path).toBe('/');
});
it('counts credential traffic once when a plugin also reports a configured key', () => {
	const entry = { recent_requests: [{ success: 7, failed: 1 }] };
	const r = traffic({ codex: { 'url|example': entry } }, [
		{ ...entry, name: 'duplicate', account: 'example', account_type: 'api_key' },
		{ ...entry, name: 'oauth', type: 'codex' }
	]);
	expect([r.success, r.failed, r.minutes]).toEqual([14, 2, 10]);
});
it('retains an explicit zero cap and Daybreak denial through rotation and removes both with the key', () => {
	const draft = policyDraft([], 'old');
	expect(draft.daybreak).toBe(true);
	draft.caps.codex = { daily: '0', weekly: '' };
	draft.daybreak = false;
	const next = changeClientKey(applyPolicy(draft, []), 'old', 'new');
	expect(policyDraft(next, 'new')).toMatchObject({
		daybreak: false,
		caps: { codex: { daily: '0' } }
	});
	expect(changeClientKey(next, 'new')).toEqual([]);
});

it('drops Daybreak when an unrestricted key is limited to providers without Codex', () => {
	const draft = policyDraft([], 'key');
	draft.providers = ['claude'];
	expect(applyPolicy(draft, [])).toEqual([{ key: 'key', providers: ['claude'] }]);
});
it('never attributes a masked collision to either key', () => {
	const key = {
		name: 'A',
		key_masked: 'sk-…abcd',
		has_policy: true,
		usage: { codex: { daily: { consumed: 20, cap: 25 } } }
	};
	const pools = {
		codex: { provider: 'codex', cappable: true, windows: { daily: { pool_utilization: 45 } } }
	};
	expect(quotaForKey({ pools, keys: [key] }, 'sk-123abcd')[0].pools[0].windows[0].consumed).toBe(
		20
	);
	expect(
		quotaForKey({ pools, keys: [key, key] }, 'sk-123abcd')[0].pools[0].windows[0].consumed
	).toBeUndefined();
});
it('distinguishes blocked from unrestricted and preserves offline providers', () => {
	expect(harnessMap(harnessRows({ codex: [], offline: ['claude'] }, []))).toEqual({
		codex: [],
		offline: ['claude']
	});
});
it('preserves individual model exclusions when a native group is disabled and enabled', () => {
	const group = { keys: [{ 'excluded-models': ['private'] }] };
	const off = applyNativeDisabled(group, { all: true });
	expect(isNativeKeyDisabled(off, group.keys[0])).toBe(false);
	expect(applyNativeDisabled(off, { all: false })).toEqual(group);
});
it('sends only changed fields and rejects a conflicting list edit', () => {
	const before = 'access: {api-keys: [old]}\nserver: {port: 8317}';
	const draft = before.replace('old', 'new');
	expect(buildConfigPatch(before, draft).patch).toEqual({ access: { 'api-keys': ['new'] } });
	expect(() => assertConfigListsUnchanged(before, draft, before.replace('old', 'other'))).toThrow();
});
it('extracts request identifiers, methods and response codes from a log record', () => {
	expect(
		parseLogLine('[2026-01-14 08:40:00] [abcd1234] [info] 200 | 4ms | GET "/v1/models"')
	).toMatchObject({ requestId: 'abcd1234', method: 'GET', statusCode: 200 });
});
it('uses the selected Claude member and its proxy when testing a model', async () => {
	const request = vi
		.spyOn(apiCallApi, 'request')
		.mockResolvedValue({ statusCode: 200, body: {}, header: {}, bodyText: '' });
	try {
		await transport(
			'claude',
			{ keys: [{}, { 'api-key': 'fixture', 'proxy-url': 'direct' }] },
			1
		).test('sonnet');
		expect(request.mock.calls[0][0]).toMatchObject({
			url: 'https://api.anthropic.com/v1/messages',
			proxy_url: 'direct',
			header: { 'x-api-key': 'fixture' }
		});
	} finally {
		request.mockRestore();
	}
});

it('clears removed credential fields instead of overwriting them', async () => {
	const { credentialPatch } = await import('./credentialPatch');
	const baseline = { disable_cooling: true, headers: { 'X-Tenant': 'old', 'X-Mode': 'test' } };

	// Resetting the cooling override clears it (both spellings) so provider settings apply again.
	expect(
		credentialPatch(baseline, { headers: baseline.headers }, new Set(['disable_cooling']))
	).toEqual({
		disable_cooling: null,
		'disable-cooling': null
	});
	// An explicit false stays false.
	expect(credentialPatch(baseline, { ...baseline, disable_cooling: false })).toEqual({
		disable_cooling: false
	});
	// Removed headers are sent empty, which is how CPA deletes them.
	expect(credentialPatch(baseline, { ...baseline, headers: { 'X-Mode': 'test' } })).toEqual({
		headers: { 'X-Mode': 'test', 'X-Tenant': '' }
	});
	expect(credentialPatch(baseline, { disable_cooling: true })).toEqual({
		headers: { 'X-Tenant': '', 'X-Mode': '' }
	});
});
