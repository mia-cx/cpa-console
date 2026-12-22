import type { Snippet } from 'svelte';

/** Actions the current page shows beside its title. Pages register them with `pageActions`. */
export const header = $state<{ actions?: Snippet }>({});

/** Show `actions` in the page header while the calling component is mounted. */
export function pageActions(actions: Snippet) {
	$effect(() => {
		header.actions = actions;
		return () => {
			if (header.actions === actions) header.actions = undefined;
		};
	});
}

type Question = { title: string; body?: string; action: string; destructive?: boolean };

/** The open confirmation, rendered once by the shell. */
export const question = $state<{ current?: Question & { answer: (yes: boolean) => void } }>({});

/** Ask for confirmation in a dialog. The action label names the consequence, such as "Delete key". */
export function ask(q: Question) {
	return new Promise<boolean>((answer) => {
		question.current?.answer(false);
		question.current = { destructive: true, ...q, answer };
	});
}

const hues: Record<string, number> = {
	codex: 165,
	openai: 165,
	claude: 45,
	anthropic: 45,
	gemini: 255,
	'gemini-cli': 255,
	vertex: 230,
	aistudio: 230,
	antigravity: 290,
	'google-ultra': 220,
	copilot: 300,
	github: 300,
	xai: 0,
	grok: 0,
	kimi: 200,
	devin: 140,
	meta: 250,
	qwen: 275,
	iflow: 190
};

/** A stable hue for a provider, so its badge keeps one color everywhere. */
export function hue(provider = '') {
	const key = provider.toLowerCase();
	if (key in hues) return hues[key];
	let h = 0;
	for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 360;
	return h;
}

/** Fill color for a share of quota used: calm, near the limit, or exhausted. */
export function tone(used: number | null) {
	if (used === null) return 'bg-muted-foreground/40';
	if (used >= 100) return 'bg-destructive';
	if (used >= 80) return 'bg-warning';
	return 'bg-primary';
}

/** "in 3 h", "in 2 d" or "in 12 min" until a reset time. */
export function until(at: number | string | null | undefined) {
	if (!at) return '';
	const ms = (typeof at === 'number' ? at : Date.parse(at)) - Date.now();
	if (!Number.isFinite(ms)) return '';
	if (ms <= 0) return 'now';
	const minutes = Math.round(ms / 60_000);
	if (minutes < 60) return 'in ' + minutes + ' min';
	const hours = Math.round(minutes / 60);
	if (hours < 48) return 'in ' + hours + ' h';
	return 'in ' + Math.round(hours / 24) + ' d';
}
