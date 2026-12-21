export function isSiwcCallbackValid(value: string, state: string): boolean {
	try {
		const raw = value.trim();
		const url = new URL(raw);
		const params = url.searchParams;
		const get = (key: string) => params.get(key)?.trim();
		return Boolean(
			state &&
			raw.split('?')[0] === 'http://127.0.0.1:1455/auth/callback' &&
			!url.hash &&
			['state', 'code', 'client_id', 'error'].every((key) => params.getAll(key).length <= 1) &&
			get('state') === state &&
			(get('error') || (get('code') && get('client_id')))
		);
	} catch {
		return false;
	}
}
