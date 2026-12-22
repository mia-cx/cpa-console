import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { stringify } from 'yaml';
import fs from 'node:fs';
const html = fs.readFileSync('dist/management.html', 'utf8');
fs.mkdirSync('.qa.local', { recursive: true });
const failures = [],
	writes = [];
const browser = await chromium.launch({
	executablePath:
		process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
	args: ['--disable-dev-shm-usage']
});
try {
	const p = await browser.newPage({ viewport: { width: 1366, height: 960 } });
	p.setDefaultTimeout(3000);
	const cd = await p.context().newCDPSession(p);
	await cd.send('Emulation.setFocusEmulationEnabled', { enabled: true });
	p.on('pageerror', (e) => failures.push(e.message));
	p.on('console', (m) => {
		if (m.type() === 'error') console.log(m.text());
	});
	const config = {
		server: { host: '127.0.0.1', port: 8317, 'server-id': 'eu-west' },
		access: {
			'api-keys': ['sk-example-1234'],
			'quota-poll-interval': 300,
			'key-policies': [
				{
					key: 'sk-example-1234',
					name: 'Development',
					models: ['gpt-*'],
					providers: ['codex'],
					quota: { codex: { '5h': 50 } }
				}
			]
		},
		routing: { strategy: 'round-robin', 'native-harness': { codex: ['openai'] } },
		'api-keys': { claude: [{ name: 'Research', keys: [{ 'api-key': 'test-secret' }] }] }
	};
	const recent_requests = Array.from({ length: 20 }, (_, i) => ({
		time: String(10 + Math.floor(i / 6)) + ':' + (i % 6) + '0',
		success: Math.round(25 + 17 * Math.sin(i) + i * 2),
		failed: i % 5
	}));
	const files = ['codex', 'claude', 'gemini', 'copilot'].map((type, i) => ({
		type,
		provider: type,
		name: type + '-work.json',
		email: 'team' + i + '@example.com',
		auth_index: 'acct' + i,
		success: 1240 - i * 235,
		failed: 12 - i,
		status: 'active',
		recent_requests,
		priority: 10 - i,
		siwc_bind_supported: true
	}));
	const mocks = {
		config: config,
		'config.yaml': stringify(config),
		credentials: { files },
		models: { data: [{ id: 'gpt-5.4' }, { id: 'claude-sonnet' }] },
		'observability/usage/api-keys': {
			claude: { 'a|test-secret': { success: 368, failed: 2, recent_requests } }
		}
	};
	const origin = 'http://localhost:8317';
	const reset = new Date(Date.now() + 3600_000).toISOString();
	const week = new Date(Date.now() + 172800_000).toISOString();
	const menu = { path: '/example', menu: 'Request inspector' };
	const plugin = {
		id: 'inspector',
		metadata: {
			name: 'Inspector',
			version: '1.2',
			author: 'Example',
			github_repository: 'example/inspector'
		},
		enabled: true,
		effective_enabled: true,
		config_fields: [{ name: 'Format', type: 'enum', enum_values: ['brief', 'full'] }],
		menus: [menu]
	};
	Object.assign(mocks, {
		'config/oauth/model-alias': { codex: [{ name: 'gpt-5.4', alias: 'reasoning', fork: true }] },
		'config/oauth/excluded-models': { codex: ['gpt-legacy-*'] },
		'credentials/models': { models: [{ id: 'gpt-5.4' }] },
		'routing/model-definitions/claude': { models: [{ id: 'claude-sonnet' }] },
		'key-quota': {
			pools: {
				codex: {
					provider: 'codex',
					cappable: true,
					windows: {
						'5h': { pool_utilization: 23, resets_at: reset },
						weekly: { pool_utilization: 32, resets_at: week }
					}
				}
			},
			keys: [
				{
					name: 'Development',
					key_masked: 'sk-…1234',
					usage: { codex: { '5h': { consumed: 23, cap: 50 }, weekly: { consumed: 32, cap: null } } }
				}
			]
		},
		plugins: { plugins_enabled: true, plugins: [plugin] },
		'plugins/store': {
			plugins: [
				{
					id: 'inspector',
					name: 'Inspector',
					description: 'Browse recent requests by model.',
					source_id: 'example',
					source_name: 'Example',
					repository: 'example/inspector',
					install_type: 'github-release',
					version: '1.4',
					installed: true,
					update_available: true
				}
			]
		},
		'observability/logs': {
			lines: files.map(
				(f, i) => '[2026-12-22 07:10:0' + i + '] [abcd1234] [info] 200 | 4ms | GET "/v1/models"'
			)
		},
		'oauth/auth-url': { url: 'https://example.com/login', state: 'test-state' },
		'oauth/status': { status: 'wait' }
	});
	let etag = '"fixture"';
	let rejectHarness = true;
	await p.route('**/*', (r) => {
		const url = new URL(r.request().url());
		if (url.origin !== origin) {
			failures.push('External URL ' + url.origin);
			return r.abort();
		}
		const path = url.pathname.replace(/^\/(v8\/management\/|v1\/)?/, '');
		if (['management.html', 'app', 'dashboard'].includes(path))
			return r.fulfill({ contentType: 'text/html', body: html });
		if (path === 'example')
			return r.fulfill({
				contentType: 'text/html',
				body: '<body style="font:16px system-ui;color-scheme:light dark"><h2>Request inspector</h2>GET /v1/models · 200</body>'
			});
		if (!url.pathname.startsWith('/v')) failures.push('Unexpected asset ' + path);
		if (url.pathname.startsWith('/v8/') && r.request().headers().authorization !== 'Bearer example')
			return r.fulfill({ status: 401, json: { error: 'Bad key' } });
		if (r.request().method() !== 'GET')
			writes.push({
				path,
				body: r.request().postData(),
				method: r.request().method(),
				tag: r.request().headers()['if-match']
			});
		if (path === 'config' && r.request().method() === 'PATCH') etag = '"updated"';
		if (
			path === 'config/routing/native-harness' &&
			r.request().method() === 'PUT' &&
			rejectHarness
		) {
			rejectHarness = false;
			return r.fulfill({ status: 412, json: { error: 'Concurrent edit' } });
		}
		let body =
			mocks[path] ??
			(path.startsWith('config/') ? path.split('/').reduce((a, k) => a?.[k], mocks) : undefined) ??
			{};
		if (path === 'credentials/download')
			body = {
				type: url.searchParams.get('name').split('-')[0],
				refresh_token: 'mock',
				note: 'Work'
			};
		if (path === 'requests/api-call') {
			const target = r.request().postDataJSON().url;
			const q = target.includes('reset-credits')
				? { credits: [], available_count: 0 }
				: target.includes('wham')
					? {
							plan_type: 'pro',
							rate_limit: {
								primary_window: {
									used_percent: 44,
									reset_at: Date.parse(reset) / 1000,
									limit_window_seconds: 18000
								},
								secondary_window: {
									used_percent: 22,
									reset_at: Date.parse(week) / 1000,
									limit_window_seconds: 604800
								}
							}
						}
					: target.includes('anthropic')
						? {
								five_hour: { utilization: 28, resets_at: reset },
								seven_day: { utilization: 67, resets_at: week }
							}
						: target.includes('copilot')
							? { quota_snapshots: { premium_interactions: { percent_remaining: 34 } } }
							: { data: [{ id: 'test-model' }] };
			body = { status_code: 200, body: q };
		}
		return r.fulfill({
			headers: { 'X-CPA-Version': 'v8.0.77', 'X-CPA-Support-Plugin': 'true', etag },
			...(typeof body === 'string' ? { contentType: 'text/plain', body } : { json: body })
		});
	});
	const routes = {
		usage: '/',
		keys: '/config?section=keys',
		accounts: '/auth-files',
		oauth: '/oauth',
		quota: '/quota',
		providers: '/ai-providers',
		quick: '/quick-start',
		advanced: '/config?section=advanced',
		routing: '/routing',
		aliases: '/auth-files/oauth-model-alias',
		excluded: '/auth-files/oauth-excluded',
		network: '/config?section=network',
		streaming: '/config?section=streaming',
		payload: '/config?section=payload',
		logs: '/logs',
		logging: '/config?section=logging',
		common: '/config?section=common',
		connectivity: '/config?section=connectivity',
		extensions: '/config?section=extensions',
		plugins: '/plugins',
		store: '/plugins?view=store',
		resource: '/plugin-pages/inspector/0',
		system: '/system',
		source: '/config?mode=source'
	};
	const go = async (path) => {
		await p.goto(origin + '/app#' + path);
		await p.waitForTimeout(100);
	};
	const click = async (text) => p.getByRole('button', { name: text, exact: true }).first().click();
	/** Pick an option from a shadcn select by its accessible name. */
	const pick = async (label, option) => {
		await p.getByRole('combobox', { name: label, exact: true }).click();
		await p.getByRole('option', { name: option, exact: true }).click();
	};
	const theme = async (name) => {
		await click('Theme');
		await p.getByRole('menuitemradio', { name, exact: true }).click();
		await p.keyboard.press('Escape');
	};
	// Every page in both themes at both widths; the routes after these passes exercise the writes.
	for (const [size, width, height, mode] of [
		['desktop', 1366, 960, 'Light'],
		['desktop', 1366, 960, 'Dark'],
		['phone', 390, 844, 'Dark'],
		['phone', 390, 844, 'Light']
	]) {
		await p.setViewportSize({ width, height });
		await p.emulateMedia({ colorScheme: mode.toLowerCase(), reducedMotion: 'reduce' });
		await p.goto(origin + '/management.html');
		// After the first pass the remembered key signs in again; sign out to shoot the login.
		if (size !== 'desktop' || mode !== 'Light') {
			await p.locator('header').waitFor();
			await theme('Match device');
			await click('Log out');
		}
		const shot = async (name) => {
			await p.waitForTimeout(60);
			await p.evaluate(() => window.scrollTo(0, 0));
			const info = await p.evaluate(() => ({
				w: document.documentElement.scrollWidth,
				// The innermost elements past the right edge, to name the cause of horizontal scroll.
				wide: [...document.querySelectorAll('main *')]
					.filter(
						(e) =>
							e.getBoundingClientRect().right > innerWidth + 1 &&
							![...e.children].some((c) => c.getBoundingClientRect().right > innerWidth + 1)
					)
					.slice(0, 3)
					.map(
						(e) =>
							e.tagName +
							' "' +
							(e.textContent ?? '').trim().slice(0, 60) +
							'" ends at ' +
							Math.round(e.getBoundingClientRect().right)
					),
				title: document.querySelector('h1')?.innerText,
				alerts: [...document.querySelectorAll('[role=alert]')].map((e) => e.innerText),
				unlabelled: [...document.querySelectorAll('input,textarea,select')]
					.filter((e) => e.getClientRects().length && !e.labels?.length && !e.ariaLabel)
					.map((e) => e.outerHTML.slice(0, 90))
			}));
			if (info.w > width || !info.title || info.alerts.length || info.unlabelled.length)
				failures.push({ size, mode, name, ...info });
			await p.screenshot({
				path: '.qa.local/' + size + '-' + mode.toLowerCase() + '-' + name + '.png',
				fullPage: true
			});
		};
		await p.locator('input[type=password]').waitFor();
		await shot('login');
		await p.locator('input[type=password]').fill('invalid');
		await click('Connect');
		await p.locator('[role=alert]').waitFor();
		await p.locator('input[type=password]').fill('example');
		await p.getByRole('checkbox').check();
		await click('Connect');
		await p.locator('header').waitFor();
		await theme(mode);
		for (const mount of ['management.html', 'dashboard', 'app']) {
			await p.goto(origin + '/' + mount + '#/config?section=keys');
			await p.getByText('Edit policy', { exact: true }).waitFor();
			await p.keyboard.press('Control+k');
			const search = p.getByRole('combobox', { name: 'Search pages and settings', exact: true });
			if (mount === 'app') {
				await search.fill('quota');
				await shot('search');
			}
			await search.fill('routing.native-harness');
			await p.keyboard.press('Enter');
			await p.locator('#harness[data-state=open]').waitFor();
			if (new URL(p.url()).pathname !== '/' + mount) throw Error('Mount changed');
		}
		for (const [name, path] of Object.entries(routes)) {
			await go(path);
			if (name === 'quota' || name === 'accounts')
				await p.locator('[data-slot=progress]').first().waitFor();
			await shot(name);
			if (name === 'aliases') {
				await pick('Provider', 'codex');
				await p.getByRole('radio', { name: 'Graph' }).click();
				await p.waitForURL(/provider=codex&view=graph/);
				await shot('graph');
				await p.getByRole('radio', { name: 'List' }).click();
				await p.getByLabel('Alias', { exact: true }).fill('edited');
				await pick('Provider', 'claude');
				await pick('Provider', 'codex');
				assert.equal(await p.getByLabel('Alias', { exact: true }).inputValue(), 'edited');
				await click('Discard changes');
			}
			if (name === 'keys') {
				await click('Edit policy');
				await p.getByRole('dialog').locator('[data-slot=progress]').first().waitFor();
				await shot('policy');
				await click('Cancel');
			}
			if (name === 'accounts') {
				await p
					.getByRole('button', { name: /^Manage / })
					.first()
					.click();
				await p.getByRole('menuitem', { name: 'Edit settings' }).click();
				await p.getByText('Save account').waitFor();
				await shot('credential');
				await click('Cancel');
				await p.getByLabel('List', { exact: true }).click();
				await shot('accounts-list');
				await p.getByLabel('Cards', { exact: true }).click();
			}
			if (name === 'quota') {
				await p.getByLabel('Calendar', { exact: true }).click();
				await shot('calendar');
			}
			if (name === 'oauth') {
				await click('Sign in');
				await p.getByText('Waiting for sign-in').waitFor();
				await shot('sign-in');
				await click('Cancel');
			}
			if (name === 'providers') {
				await click('Edit');
				await shot('provider');
				await click('Cancel');
			}
			if (name === 'network') {
				// A viewport shot at the bottom of a long page shows the sidebar spanning the screen.
				await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
				await p.screenshot({
					path: '.qa.local/' + size + '-' + mode.toLowerCase() + '-scrolled.png'
				});
			}
			if (name === 'routing') {
				await click('Native harness');
				await shot('harness');
			}
			if (name === 'plugins') {
				await click('Edit');
				await shot('plugin');
				await click('Cancel');
			}
		}
		console.log(size, mode, 'complete');
	}
	const save = async (label = 'Save changes') => {
		await click('Review changes');
		await click(label);
		await p.getByRole('button', { name: label, exact: true }).waitFor({ state: 'detached' });
		// The write flows run at phone width, where the confirmation toast covers the page header.
		await p.locator('[data-sonner-toast]').last().waitFor({ state: 'detached', timeout: 10_000 });
	};
	await go(routes.quick);
	await pick('Provider', 'FennoAI');
	assert.doesNotMatch(await p.getByLabel('Endpoint').innerText(), /api\.tm/);
	await p.getByLabel('API key', { exact: true }).fill('mock');
	await p.getByLabel('Claude', { exact: true }).check();
	await p.getByLabel('Codex', { exact: true }).check();
	await p.getByRole('button', { name: /Set up/ }).click();
	await click('Save 2 protocols');
	await p.getByRole('dialog').waitFor({ state: 'detached' });
	// Background quota reads from earlier pages can land after the save.
	const bundle = writes.findLast((w) => w.path === 'config');
	assert.equal(bundle.method, 'PATCH');
	assert.equal(bundle.tag, '"fixture"');
	const groups = JSON.parse(bundle.body)['api-keys'];
	assert.equal(groups.claude.length, 2);
	assert.equal(groups.codex.length, 1);
	assert.equal(groups.claude[1].keys[0]['api-key'], 'mock');
	etag = '"fixture"';
	await go(routes.keys);
	await click('Edit policy');
	await p.getByLabel('Allow Daybreak').check();
	// Going back while the key sheet is open asks first; dismissing keeps the draft.
	const prompt = p.waitForEvent('dialog').then((d) => d.dismiss());
	await Promise.all([p.evaluate(() => history.back()), prompt]);
	await p.waitForTimeout(200);
	assert.ok(await p.getByLabel('Allow Daybreak').isChecked());
	await p.getByLabel('5-hour cap').fill('40');
	await click('Update key');
	await save();
	const policy = writes.at(-1);
	assert.equal(policy.path, 'config/access/key-policies');
	assert.equal(policy.method, 'PUT');
	assert.equal(policy.tag, etag);
	assert.deepEqual(JSON.parse(policy.body), [
		{ ...config.access['key-policies'][0], daybreak: true, quota: { codex: { '5h': 40 } } }
	]);
	await click('Edit policy');
	await click('Rotate');
	const rotated = await p.getByLabel('Client key', { exact: true }).inputValue();
	await click('Update key');
	await save();
	const patch = writes.at(-1);
	assert.equal(patch.path, 'config');
	assert.equal(patch.method, 'PATCH');
	assert.equal(patch.tag, '"fixture"');
	assert.deepEqual(JSON.parse(patch.body), {
		access: {
			'api-keys': [rotated],
			'key-policies': [{ ...config.access['key-policies'][0], key: rotated }]
		}
	});
	const interval = p.getByLabel('Check key quota every');
	await interval.fill('120');
	await interval.blur();
	await save();
	assert.equal(writes.at(-1).path, 'config/access/quota-poll-interval');
	assert.equal(writes.at(-1).body, '120');
	await interval.fill('240');
	await interval.blur();
	await p.getByRole('link', { name: 'YAML', exact: true }).click();
	const source = p.getByLabel('Configuration YAML');
	assert.match(await source.inputValue(), /quota-poll-interval: 240/);
	await source.fill((await source.inputValue()) + '# keep this comment\\n');
	await save();
	assert.equal(writes.at(-1).path, 'config.yaml');
	assert.equal(writes.at(-1).tag, etag);
	assert.match(writes.at(-1).body, /keep this comment/);
	etag = '"initial"';
	await go('/routing?edit=harness');
	// The board loads asynchronously; edit only once its accounts are on screen.
	await p.getByRole('group', { name: 'team0@example.com' }).waitFor();
	await p.getByLabel('Request retries').fill('5');
	await pick('codex', 'Blocked');
	writes.length = 0;
	await save('Apply changes');
	await p.getByRole('alert').filter({ hasText: 'Native harness failed' }).waitFor();
	await save('Apply changes');
	assert.deepEqual(
		writes.map((r) => [r.path, r.tag]),
		[
			['config', '"initial"'],
			['config/routing/native-harness', '"updated"'],
			['config/routing/native-harness', '"updated"']
		]
	);
	assert.deepEqual(JSON.parse(writes.at(-1).body), { codex: [] });
	console.log('Conditional policy, key rotation, interval, YAML and routing retry passed');
	console.log('QA issues', JSON.stringify(failures));
	if (failures.length) process.exitCode = 1;
} finally {
	await browser.close();
}
