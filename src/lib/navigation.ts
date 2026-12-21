import i18next from 'i18next';
import en from '@/en.json';
import { destinations } from '@/components/layout/destinations';
import { consoleIndex, searchConsole } from '@/components/layout/consoleSearch';
import { findConfigFieldById } from '@/features/config/searchIndex';
import type { PluginListEntry } from '@/types';
import { collectPluginResourceEntries } from '@/features/plugins/pluginResources';
void i18next.init({
	resources: { en: { translation: en } },
	lng: 'en',
	initAsync: false,
	interpolation: { escapeValue: false }
});
export const t = i18next.t.bind(i18next);
export const groups = destinations;
export function index(plugins: PluginListEntry[], supported = true) {
	return [
		...consoleIndex((k, v) => t(k, v ?? {}), supported, plugins).filter(
			(item) => item.menu !== 'language'
		),
		...collectPluginResourceEntries(plugins).map((p) => ({
			label: p.label,
			path: p.route,
			context: p.pluginTitle
		}))
	];
}
export { searchConsole };
export function route(hash: string, last = 'common') {
	const [raw, query] = hash.replace(/^#/, '').split('?');
	const params = new URLSearchParams(query);
	let path = raw || '/';
	if (path === '/plugin-store') {
		path = '/plugins';
		params.set('view', 'store');
	}
	if (path === '/api-keys') {
		path = '/config';
		params.set('section', 'keys');
	}
	if (path === '/settings') path = '/config';
	for (const parent of ['/ai-providers', '/quick-start'])
		if (path.startsWith(parent + '/')) path = parent;
	const field = params.get('field');
	const section = findConfigFieldById(field)?.sectionId || params.get('section') || last;
	const pages = groups(true).flatMap((g) => g.items);
	const item =
		pages.find((i) => i.path === (path === '/config' ? '/config?section=' + section : path)) ??
		pages.find((i) => i.path === '/')!;
	return {
		path: item.path.split('?')[0],
		item,
		params,
		field,
		section,
		source: params.get('mode') === 'source',
		raw
	};
}
