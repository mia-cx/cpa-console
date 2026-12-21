import type { VisualSectionId } from '@/features/config/searchIndex';
type ConfigTabId = 'common' | VisualSectionId;

const settings = (id: ConfigTabId) => ({
	labelKey: 'console.' + id,
	path: '/config?section=' + id,
	section: id
});
const page = (id: string, path: string, legacy?: string) => ({
	labelKey: 'console.' + id,
	path,
	legacy,
	section: undefined
});

/** Shared order, names and locations for the sidebar and global search. */
export function destinations(supportsPlugin: boolean) {
	return [
		{ id: 'access', items: [settings('keys')] },
		{
			id: 'upstream',
			items: [
				page('accounts', '/auth-files', 'auth_files'),
				page('oauth', '/oauth', 'oauth'),
				page('quota', '/quota', 'quota_management'),
				page('providers', '/ai-providers', 'ai_providers'),
				page('quick', '/quick-start', 'quick_start'),
				settings('advanced')
			]
		},
		{
			id: 'routing',
			items: [
				page('board', '/routing', 'routing'),
				page('aliases', '/auth-files/oauth-model-alias'),
				page('excluded', '/auth-files/oauth-excluded'),
				settings('network'),
				settings('streaming'),
				settings('payload')
			]
		},
		{
			id: 'activity',
			items: [page('usage', '/', 'dashboard'), page('logs', '/logs', 'logs'), settings('logging')]
		},
		{
			id: 'system',
			items: [
				settings('common'),
				settings('connectivity'),
				...(supportsPlugin
					? [{ ...page('plugins', '/plugins', 'plugins'), labelKey: 'nav.plugins' }]
					: []),
				settings('extensions'),
				page('about', '/system', 'system_info')
			]
		}
	];
}
