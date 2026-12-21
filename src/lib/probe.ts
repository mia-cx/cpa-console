import { apiCallApi, getApiCallErrorMessage, modelsApi, type ProviderFamily } from '@/services/api';
import * as urls from '@/components/providers/utils';
import { isRecord } from '@/utils/helpers';
export type Group = Record<string, unknown>;
export function entries(group: Group) {
	return Array.isArray(group.keys) ? group.keys.filter(isRecord) : [];
}
/** Resolve the selected member's transport before discovery or a test request. */
export function transport(family: ProviderFamily, group: Group, i: number) {
	const member = entries(group)[i];
	if (!member) throw Error('Choose a key.');
	const source = { ...group, ...member };
	const base = String(source['base-url'] ?? '');
	const key = String(source['api-key'] ?? ''),
		authIndex = String(source['auth-index'] ?? '') || undefined;
	const proxy = String(source['proxy-url'] ?? '') || undefined;
	const headers: Record<string, string> = Object.fromEntries(
		Object.entries(isRecord(source.headers) ? source.headers : {}).map(([k, v]) => [
			k.toLowerCase(),
			String(v)
		])
	);
	const google = family === 'gemini' || family === 'interactions';
	const discover =
		family === 'claude'
			? modelsApi.fetchClaudeModelsViaApiCall
			: google
				? modelsApi.fetchGeminiModelsViaApiCall
				: family === 'openai-compatibility'
					? modelsApi.fetchModelsViaApiCall
					: modelsApi.fetchV1ModelsViaApiCall;
	return {
		models: () => discover(base, key, headers, authIndex, proxy),
		async test(model: string) {
			if (!model) throw Error('Choose a test model.');
			const token = key || (authIndex ? '$TOKEN$' : '');
			const header: Record<string, string> = { 'content-type': 'application/json', ...headers };
			let url = urls.buildOpenAIChatCompletionsEndpoint(base);
			let data: Group = {
				model,
				messages: [{ role: 'user', content: 'Hi' }],
				max_tokens: 5,
				stream: false
			};
			if (google) {
				header['x-goog-api-key'] ??= token;
				if (family === 'interactions') {
					url = urls.buildInteractionsEndpoint(base);
					header['api-revision'] ??= urls.INTERACTIONS_API_REVISION;
					data = urls.buildInteractionsProbePayload(model);
				} else {
					url = urls.buildGeminiGenerateContentEndpoint(base, model);
					data = { contents: [{ parts: [{ text: 'Hi' }] }] };
				}
			} else if (family === 'claude') {
				url = urls.buildClaudeMessagesEndpoint(base);
				header['anthropic-version'] ??= '2023-06-01';
				header['x-api-key'] ??= token || header.authorization?.replace(/^Bearer\s+/i, '');
				data.max_tokens = 8;
			} else {
				if (token) header.authorization ??= 'Bearer ' + token;
				if (family === 'codex') {
					url = urls.buildCodexResponsesEndpoint(base);
					data = { model, input: 'Hi', stream: false };
				} else if (
					Array.isArray(source.models) &&
					source.models.some((m) => m.name === model && m['use-max-completion-tokens'])
				) {
					delete data.max_tokens;
					data.max_completion_tokens = 5;
				}
			}
			if (!url) throw Error('Enter a provider URL.');
			const result = await apiCallApi.request(
				{ method: 'POST', url, authIndex, proxy_url: proxy, header, data: JSON.stringify(data) },
				{ timeout: 30000 }
			);
			if (result.statusCode < 200 || result.statusCode >= 300)
				throw Error(getApiCallErrorMessage(result));
		}
	};
}
