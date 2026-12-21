import { apiClient, authFilesApi, configApi, pluginsApi } from '@/services/api';
import { probeLegacyBackend } from '@/services/api/legacyBackendProbe';
import { normalizeApiBase } from '@/utils/connection';
import { obfuscatedStorage as storage } from '@/services/storage/secureStorage';
import type { Config, AuthFileItem, PluginListEntry } from '@/types';

export const session = $state({
	base: '',
	connected: false,
	busy: false,
	version: '',
	date: '',
	supports: false,
	config: {} as Config,
	files: [] as AuthFileItem[],
	plugins: [] as PluginListEntry[],
	error: '',
	notice: '',
	dirty: false,
	editingKey: false,
	refresh: 0
});
export const stored = () => storage.getItem<{ base: string; key: string }>('cpa.login');
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
let timer: ReturnType<typeof setTimeout>;
export function notify(text: string) {
	session.notice = text;
	clearTimeout(timer);
	timer = setTimeout(() => (session.notice = ''), 3500);
}
export async function run(task: () => Promise<unknown>, success = '') {
	const rev = apiClient.getConnectionRevision();
	session.error = '';
	try {
		await task();
		if (success && rev === apiClient.getConnectionRevision()) notify(success);
	} catch (e) {
		if (rev === apiClient.getConnectionRevision()) session.error = message(e);
	}
}
export function logout() {
	storage.removeItem('cpa.login');
	apiClient.setConfig({ apiBase: '', managementKey: '' }, { newSession: true });
	Object.assign(session, {
		connected: false,
		dirty: false,
		editingKey: false,
		config: {},
		files: [],
		plugins: [],
		version: '',
		date: '',
		supports: false,
		error: '',
		notice: ''
	});
}
export async function loadFiles() {
	const rev = apiClient.getConnectionRevision();
	const result = await authFilesApi.list();
	if (rev === apiClient.getConnectionRevision()) session.files = result.files;
}
export async function loadPlugins() {
	const rev = apiClient.getConnectionRevision();
	const result = await pluginsApi.list();
	if (rev === apiClient.getConnectionRevision()) session.plugins = result.plugins;
}
export async function connect(server: string, key: string, remember: boolean) {
	const base = normalizeApiBase(server);
	session.busy = true;
	session.error = '';
	try {
		const url = URL.parse(base);
		if (
			!url ||
			!['http:', 'https:'].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		)
			throw Error('Enter a server URL.');
		apiClient.setConfig({ apiBase: base, managementKey: key }, { newSession: true });
		session.config = await configApi.getConfig();
		session.base = base;
		session.connected = true;
		storage.setItem('cpa.login', remember ? { base, key } : null);
		localStorage.setItem('cpa.server', base);
		void run(loadFiles);
		if (session.supports) void run(loadPlugins);
	} catch (e) {
		storage.removeItem('cpa.login');
		session.error =
			e instanceof Error &&
			'status' in e &&
			e.status === 404 &&
			(await probeLegacyBackend(base, key))
				? 'This server needs CPA v8 management.'
				: e instanceof Error && 'status' in e && e.status === 401
					? 'Management key rejected. Check the key and server.'
					: message(e);
	} finally {
		session.busy = false;
	}
}
export function canLeave() {
	return (!session.dirty && !session.editingKey) || confirm('Discard unsaved changes?');
}
export function refresh() {
	if (!canLeave()) return;
	session.dirty = false;
	session.refresh++;
	void run(async () => {
		const rev = apiClient.getConnectionRevision();
		const config = await configApi.getConfig();
		if (rev === apiClient.getConnectionRevision()) session.config = config;
	});
	void run(loadFiles);
	if (session.supports) void run(loadPlugins);
}
export function download(name: string, data: string | Blob) {
	const a = document.createElement('a');
	a.download = name;
	a.href = URL.createObjectURL(typeof data === 'string' ? new Blob([data]) : data);
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function copy(value: string) {
	void run(() => navigator.clipboard.writeText(value), 'Copied');
}
