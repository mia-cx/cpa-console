import { CONFIG_FIELD_SEARCH_INDEX } from '@/features/config/searchIndex';
import { PLUGINS_STORE_PATH } from '@/features/plugins/pluginsView';
import { type PluginListEntry } from '@/types';
import { MANAGEMENT_API_PREFIX } from '@/utils/constants';
import { destinations } from './destinations';

type Translate = (key: string, values?: { index: number; prefix: string }) => string;

export type SearchResult = {
	label: string;
	context: string;
	aliases?: string[];
	keywords?: string[];
	hint?: string;
} & ({ path: string; menu?: never } | { menu: 'theme' | 'language'; path?: never });

// Record settings need a user-selected account, provider or key. Index labels only.
const recordFields = [
	[
		'/config?field=apiKeys',
		'keys',
		'config_management.visual.api_keys',
		'add generate edit_title name_label strength.label'
	],
	['/config?field=apiKeys', 'keys', 'key_policy', '5h daily weekly'],
	['/config?field=tlsEnable', 'connectivity', 'config_management.visual.sections.tls', 'title'],
	[
		'/config?field=rmAllowRemote',
		'connectivity',
		'config_management.visual.sections.remote',
		'title'
	],
	[
		'/config?field=discoveryEnabled',
		'connectivity',
		'config_management.visual.serverExtras',
		'discoveryTitle'
	],
	[
		'/config?field=modelCatalog',
		'advanced',
		'config_management.visual.additions.modelCatalogs',
		'title'
	],
	[
		'/config?field=oauthErrorRules',
		'advanced',
		'config_management.visual.additions',
		'oauthTitle oauthErrorRules.channel'
	],
	[
		'/config?field=oauthErrorRules',
		'advanced',
		'providersPage.errorRules',
		'status action matchType matchValue'
	],
	[
		'/config?field=codexLiveMediaRelayICEServers',
		'advanced',
		'config_management.visual.additions',
		'iceURLs iceUsername iceCredential'
	],
	[
		'/config?field=pluginStoreSources',
		'extensions',
		'config_management.visual.sections.system',
		'plugin_store_sources_label'
	],
	[
		'/config?field=pluginStoreAuth',
		'extensions',
		'config_management.visual.sections.system',
		'store_auth_match store_auth_type store_auth_apply_to store_auth_token_env store_auth_username_env store_auth_password_env store_auth_header_name store_auth_header_value_env store_auth_allow_insecure'
	],
	[
		'/config?section=payload',
		'payload',
		'config_management.visual.payload_rules',
		'models model_name provider_type params json_path param_type param_value from_protocol headers header_name header_value match notMatch exist notExist condition_path condition_value'
	],
	[
		'/config?field=payloadFilterRules',
		'payload',
		'config_management.visual.payload_rules',
		'remove_params json_path_filter'
	],
	[
		'/config?field=payloadReplaceRules',
		'payload',
		'config_management.visual.payload_replace',
		'target replacements target_positions from to target_selector target_paths from_or_pattern replacement_type literal regex pattern'
	],
	[
		'/auth-files/oauth-model-alias',
		'aliases',
		'oauth_model_alias',
		'alias_fork_label view_mode_diagram view_mode_list'
	],
	[
		'/auth-files',
		'accounts',
		'auth_files',
		'prefix_label proxy_url_label priority_label weight_label disable_cooling_label use_siwc_label websockets_label using_api_label policy_retry_label policy_aliases_label policy_alias_name policy_alias_display_name policy_alias_fork policy_alias_force_mapping policy_rules_label note_label excluded_models_label headers_label cooldown_reset_button display_options_label sort_label page_size_label'
	],
	[
		'/ai-providers',
		'providers',
		'providersPage.form',
		'name apiKey baseUrl proxyUrl prefix priority weight disabled websockets testModel modelsSection headersSection excludedSection cloakSection cloakMode cloakStrict cloakSensitiveWords apiKeyEntriesSection disableCooling modelImage thinkingConfig cloakCacheUserId fingerprintProfile headerName headerValue'
	],
	[
		'/ai-providers',
		'providers',
		'providersPage.behavior',
		'title alphaSearch codexCloaking rebuildMidSystemMessage supportPromptCacheKey'
	],
	[
		'/ai-providers',
		'providers',
		'providersPage.modelOptions',
		'displayName maxContextLength forceMapping isCompat supportConfigurationUpdate inputModalitiesText outputModalitiesText useMaxCompletionTokens thinkingMode thinkingMin thinkingMax thinkingZeroAllowed thinkingDynamicAllowed modelName modelAlias'
	],
	[
		'/ai-providers',
		'providers',
		'providersPage.nativeKey',
		'routing nativeToolSearch interactions openapi location pool reuse timeout maxIdle disableKey'
	],
	[
		'/ai-providers',
		'providers',
		'providersPage.nativeGroup',
		'defaults name headersJson excluded poolEnabled poolAuto poolTimeout poolLimit disabled'
	],
	['/ai-providers', 'providers', 'providersPage.runtimePolicy', 'title cooling retry errorsMode'],
	['/ai-providers', 'providers', 'providersPage.errorRules', 'status action matchType matchValue'],
	[
		'/ai-providers',
		'providers',
		'providersPage.providerNames',
		'gemini interactions codex meta xai claude vertex openaiCompatibility apikeyFun fennoAI qiniuCloud aiCodeMirror modelGo kimi'
	],
	[
		'/oauth',
		'oauth',
		'auth_login',
		'devin_oauth_title codex_oauth_title anthropic_oauth_title google_ultra_oauth_title antigravity_oauth_title copilot_oauth_title meta_oauth_title kimi_ai_oauth_title kimi_oauth_title xai_oauth_title oauth_callback_label login_proxy_label'
	],
	['/oauth', 'oauth', 'vertex_import', 'title location_label file_label'],
	[
		'/routing',
		'board',
		'routing',
		'strategy_label affinity_label request_retry max_retry_credentials edit_weight tier_primary tier_backup'
	],
	[
		'/logs',
		'logs',
		'logs',
		'reading_enabled auto_refresh wrap_lines hide_management_logs show_raw_logs level_filter filter_method filter_status filter_path error_logs_modal_title'
	],
	['/quota', 'quota', 'codex_quota', 'credit_overage_label reset_credits_label'],
	['/quota', 'quota', 'claude_reset', 'title'],
	['/quota', 'quota', 'quota_management', 'windows_title sort_label'],
	[
		'/system',
		'about',
		'system_info',
		'models_title models_catalog_refresh_button clear_login_title version_check_button'
	]
] as const;

/** Build a locale-specific catalog without reading any saved keys, secrets or form values. */
export function consoleIndex(
	t: Translate,
	supportsPlugin: boolean,
	plugins: PluginListEntry[] = []
) {
	const results: SearchResult[] = [
		{
			label: t('theme.switch'),
			context: t('console.system'),
			menu: 'theme',
			aliases: ['theme', 'dark mode', 'light mode']
		},
		{
			label: t('language.switch'),
			context: t('console.system'),
			menu: 'language',
			aliases: ['language']
		}
	];
	for (const group of destinations(supportsPlugin)) {
		for (const item of group.items) {
			const aliases = [item.path];
			if ('legacy' in item && item.legacy)
				aliases.push(t('nav.' + item.legacy), t('nav_meta.' + item.legacy));
			if (item.section && item.section !== 'keys' && item.section !== 'extensions')
				aliases.push(t('config_management.visual.sections.' + item.section + '.title'));
			if (item.section === 'common')
				aliases.push(t('nav.config_management'), 'settings', '/settings');
			if (item.path === '/quick-start') aliases.push('APIKEY.FUN');
			if (item.path === '/auth-files/oauth-model-alias')
				aliases.push('oauth.model-alias', t('model_rules.kind_alias'));
			if (item.path === '/auth-files/oauth-excluded')
				aliases.push('oauth.excluded-models', t('model_rules.kind_excluded'));
			results.push({
				label: t(item.labelKey),
				context: t('console.' + group.id),
				path: item.path,
				aliases
			});
		}
	}
	for (const entry of CONFIG_FIELD_SEARCH_INDEX) {
		const { fieldId, sectionId, labelKey, qualifierKey, hintKey, yamlKeys, keywords } = entry;
		results.push({
			label: [qualifierKey && t(qualifierKey), t(labelKey)].filter(Boolean).join(' · '),
			context: t('console.' + sectionId),
			path: '/config?field=' + fieldId,
			aliases: [fieldId, yamlKeys?.join('.') ?? ''],
			keywords,
			hint: hintKey ? t(hintKey) : undefined
		});
	}
	const keys = t('console.keys');
	const policy = t('console.policy');
	const keyPath = '/config?field=apiKeys';
	results.push(
		{
			label: 'YAML',
			context: t('console.system'),
			path: '/config?mode=source',
			aliases: [t('config_management.mode.source'), 'config.yaml']
		},
		{
			label: t('console.poll'),
			context: keys,
			path: '/config?section=keys&edit=poll',
			aliases: ['access.quota-poll-interval', 'key quota polling']
		},
		{
			label: policy,
			context: keys,
			path: keyPath,
			aliases: ['access.key-policies', 'key policies']
		},
		{
			label: t('policies.harness'),
			context: t('console.board'),
			path: '/routing?edit=harness',
			aliases: ['routing.native-harness']
		},
		{
			label: t('basic_settings.request_log_title'),
			context: t('console.logging'),
			path: '/config?section=logging&edit=request-log',
			aliases: ['observability.logs.request-log', t('basic_settings.request_log_enable')]
		}
	);
	for (const [name, field] of Object.entries({
		'console.daybreak': 'daybreak',
		'console.caps': 'quota',
		'key_policy.name': 'name',
		'key_policy.providers': 'providers',
		'key_policy.models': 'models',
		'key_policy.local_name': 'browser label'
	})) {
		results.push({
			label: t(name),
			context: keys + ' › ' + policy,
			path: keyPath,
			aliases: ['access.key-policies.' + field, field === 'quota' ? t('key_policy.cap') : '']
		});
	}
	for (const [path, section, namespace, fields] of recordFields) {
		for (const field of fields.split(' ')) {
			const label = t(namespace + '.' + field, { index: 1, prefix: MANAGEMENT_API_PREFIX });
			if (!results.some((item) => item.label === label && item.path === path))
				results.push({ label, context: t('console.' + section), path, aliases: [field] });
		}
	}
	if (supportsPlugin) {
		const context = t('nav.plugins');
		results.push({
			label: t('plugin_management.view_store'),
			context,
			path: PLUGINS_STORE_PATH,
			aliases: ['plugin store', '/plugin-store']
		});
		for (const key of ['enabled', 'priority', 'edit_config', 'view_installed']) {
			results.push({ label: t('plugin_management.' + key), context, path: '/plugins' });
		}
		for (const plugin of plugins) {
			const name = plugin.metadata?.name || plugin.id;
			results.push({ label: name, context, path: '/plugins', aliases: [plugin.id] });
			for (const field of plugin.configFields) {
				results.push({ label: field.name, context: name, path: '/plugins' });
			}
		}
	}
	return results;
}

const normalize = (text: string) =>
	text
		.toLowerCase()
		.replace(/[\s._/·-]+/g, ' ')
		.trim();

/** Rank exact names and config paths ahead of keyword, context and hint matches. */
export function searchConsole(index: SearchResult[], query: string): SearchResult[] {
	const q = normalize(query);
	if (!q) return [];
	const words = q.split(' ');
	const matches = [];
	for (const result of index) {
		const label = normalize(result.label);
		const aliases = (result.aliases ?? []).map(normalize);
		const all = [label, ...aliases, ...(result.keywords ?? []), normalize(result.context)].join(
			' '
		);
		if (
			!words.every((word) => all.includes(word)) &&
			!(result.hint && normalize(result.hint).includes(q))
		)
			continue;
		const rank =
			label === q || aliases.includes(q)
				? 0
				: label.startsWith(q)
					? 1
					: label.includes(q)
						? 2
						: aliases.some((alias) => alias.includes(q))
							? 3
							: 4;
		matches.push({ rank, result });
	}
	return matches.sort((a, b) => a.rank - b.rank).map(({ result }) => result);
}
