import { ERROR_RULE_ACTIONS } from '@/features/providers/errorRules';
import { DEFAULT_VISUAL_VALUES } from '@/types/visualConfig';
import { ROUTING_STRATEGIES } from '@/types/routing';
export type Schema =
	| 'text'
	| 'secret'
	| 'boolean'
	| 'number'
	| 'json'
	| { options: readonly string[] }
	| { list: Schema }
	| { map: Schema }
	| { fields: Record<string, Schema> };
export const strings: Schema = { list: 'text' };
export const headers: Schema = { map: 'text' };
export const rules: Schema = {
	list: {
		fields: {
			status: 'number',
			action: { options: ERROR_RULE_ACTIONS },
			match: strings,
			'match-regexr': strings
		}
	}
};
const patterns: Schema = { list: { fields: { pattern: 'text', replacement: 'text' } } };
const conditions: Schema = { list: { map: 'json' } };
const selectors: Schema = {
	list: {
		fields: {
			name: 'text',
			protocol: 'text',
			'from-protocol': 'text',
			headers,
			match: conditions,
			'not-match': conditions,
			exist: strings,
			'not-exist': strings
		}
	}
};
const special: Record<string, Schema> = {
	routingStrategy: { options: ROUTING_STRATEGIES },
	disableImageGeneration: { options: ['false', 'true', 'chat', 'passthrough'] },
	routingSessionAffinityRebindOn: { options: ['any', 'quota', 'never'] },
	codexLiveMediaRelayICEServers: {
		list: { fields: { urls: strings, username: 'text', credential: 'secret' } }
	},
	oauthErrorRules: { map: rules },
	pluginStoreAuth: {
		list: {
			fields: {
				match: 'text',
				type: { options: ['none', 'bearer', 'basic', 'header', 'github-token'] },
				'apply-to': strings,
				'token-env': 'text',
				'username-env': 'text',
				'password-env': 'text',
				'header-name': 'text',
				'header-value-env': 'text',
				'allow-insecure': 'boolean'
			}
		}
	},
	payloadReplaceRules: {
		list: {
			fields: {
				models: selectors,
				target: {
					fields: {
						role: { options: ['user', 'system', 'developer'] },
						all: 'boolean',
						positions: { list: 'number' },
						paths: strings
					}
				},
				replacements: { list: headers }
			}
		}
	},
	antigravitySensitivePatternsReplace: patterns,
	devinSensitivePatternsReplace: patterns,
	antigravitySensitiveWordsReplace: headers,
	devinSensitiveWordsReplace: headers
};
const numbers =
	'port maxRequestBodyBytes requestRetry maxRetryCredentials maxRetryInterval authAutoRefreshWorkers tlsHandshakeTimeoutSeconds transientErrorCooldownSeconds logsMaxTotalSizeMb errorLogsMaxFiles redisUsageQueueRetentionSeconds streamingKeepaliveSeconds streamingBootstrapRetries streamingNonstreamKeepalive antigravityConnectionPoolMaxIdleConnsPerHost codexLiveMediaRelayMaxSessions codexLiveMediaRelayUDPPortMin codexLiveMediaRelayUDPPortMax'.split(
		' '
	);
const defaults: Record<string, unknown> = DEFAULT_VISUAL_VALUES;
export function setting(id: string): Schema {
	if (special[id]) return special[id];
	if (id.startsWith('payload'))
		return {
			list: {
				fields: {
					models: selectors,
					params:
						id === 'payloadFilterRules' ? strings : { map: id.includes('Raw') ? 'text' : 'json' }
				}
			}
		};
	if (numbers.includes(id)) return 'number';
	if (/Token|Secret/.test(id)) return 'secret';
	if (Array.isArray(defaults[id])) return strings;
	return typeof defaults[id] === 'boolean' || id === 'requestLog' ? 'boolean' : 'text';
}
export function fallback(id: string) {
	return id === 'quotaPoll' ? 300 : defaults[id];
}
export const credentialFields: Schema = {
	fields: {
		prefix: 'text',
		proxy_url: 'text',
		priority: 'number',
		weight: 'number',
		disable_cooling: 'boolean',
		use_siwc: 'boolean',
		websockets: 'boolean',
		using_api: 'boolean',
		request_retry: 'number',
		model_aliases: {
			list: {
				fields: {
					name: 'text',
					alias: 'text',
					'display-name': 'text',
					fork: 'boolean',
					'force-mapping': 'boolean'
				}
			}
		},
		request_scoped_errors: rules,
		note: 'text',
		headers,
		excluded_models: strings
	}
};
export const modelFields: Schema = {
	list: {
		fields: {
			name: 'text',
			alias: 'text',
			priority: 'number',
			'display-name': 'text',
			'force-mapping': 'boolean',
			'max-context-length': 'number',
			'is-compat': 'boolean',
			'support-configuration-update': 'boolean',
			'input-modalities': strings,
			'output-modalities': strings,
			'use-max-completion-tokens': 'boolean',
			image: 'boolean',
			openapi: 'boolean',
			thinking: {
				fields: {
					min: 'number',
					max: 'number',
					'zero-allowed': 'boolean',
					'dynamic-allowed': 'boolean',
					levels: strings
				}
			}
		}
	}
};
export function providerSchema(family: string): Schema {
	const shared: Record<string, Schema> = {
		'base-url': 'text',
		prefix: 'text',
		priority: 'number',
		'disable-cooling': 'boolean',
		'request-retry': 'number',
		headers,
		models: modelFields,
		'excluded-models': strings,
		'request-scoped-errors': rules,
		'connection-pool': {
			fields: {
				enabled: 'boolean',
				'idle-conn-timeout': 'text',
				'max-idle-conns-per-host': 'number'
			}
		}
	};
	const key: Record<string, Schema> = {
		'api-key': 'secret',
		'proxy-url': 'text',
		weight: 'number'
	};
	if (family !== 'openai-compatibility') {
		shared['proxy-url'] = 'text';
		Object.assign(key, shared);
	} else shared.disabled = 'boolean';
	if (family === 'claude')
		Object.assign(key, {
			'native-tool-search': 'boolean',
			'rebuild-mid-system-message': 'boolean',
			'fingerprint-profile': 'text',
			cloak: {
				fields: {
					mode: 'text',
					'strict-mode': 'boolean',
					'cache-user-id': 'boolean',
					'sensitive-words': strings,
					'sensitive-words-replace': headers,
					'sensitive-patterns-replace': patterns
				}
			}
		});
	if (family === 'codex')
		Object.assign(key, { 'alpha-search': 'boolean', 'disable-codex-cloaking': 'boolean' });
	if (['codex', 'xai'].includes(family)) key.websockets = 'boolean';
	if (family === 'vertex')
		Object.assign(key, { 'openapi-location': 'text', openapi: 'boolean', interactions: 'boolean' });
	if (family === 'openai-compatibility') shared['support-prompt-cache-key'] = 'boolean';
	return { fields: { name: 'text', keys: { list: { fields: key } }, ...shared } };
}
export function human(s: string) {
	return s
		.replace(/[-_]/g, ' ')
		.replace(/^./, (c) => c.toUpperCase())
		.replace(/\bApi\b/g, 'API')
		.replace(/\burl\b/g, 'URL')
		.replace(/siwc/i, 'SIWC');
}
