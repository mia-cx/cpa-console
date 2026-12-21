<script lang="ts">
	import { oauthApi, vertexApi, apiClient, type OAuthStartResponse } from '@/services/api';
	import { captureCredentialRecovery } from '@/services/api/credentialRecovery';
	import { isSiwcCallbackValid } from '@/features/oauth/siwcBinding';
	import { validateDevinCallback } from '@/features/oauth/devinOAuth';
	import { resolveCallbackUrl } from '@/features/oauth/callbackUrl';
	import { onDestroy } from 'svelte';
	import { session, run, copy, notify, loadFiles, message } from './session.svelte';
	import type { AuthFileItem } from '@/types';
	import { Button } from './components/ui/button';
	let { file, siwc = false }: { file?: AuthFileItem; siwc?: boolean } = $props();
	const builtins: Record<string, string> = {
		codex: 'Codex',
		anthropic: 'Claude',
		antigravity: 'Antigravity',
		'google-ultra': 'Google (SIWG)',
		kimi: 'Kimi',
		'kimi-ai': 'Kimi AI',
		xai: 'xAI',
		devin: 'Devin',
		meta: 'Muse (Meta)',
		copilot: 'GitHub Copilot'
	};
	const providers = $derived({
		...builtins,
		...Object.fromEntries(
			session.plugins
				.filter((p) => p.supportsOAuth && p.effectiveEnabled)
				.flatMap((p) =>
					(p.oauthProviders?.length ? p.oauthProviders : [p.oauthProvider])
						.filter(Boolean)
						.map((id) => [id, p.oauthProviderEntries?.find((e) => e.identifier === id)?.name || id])
				)
		)
	});
	let proxy = $state(''),
		provider = $state(''),
		callback = $state(''),
		location = $state(''),
		upload = $state<FileList>(),
		auth = $state<OAuthStartResponse>(),
		pending = $state(false),
		failure = $state('');
	let timer: ReturnType<typeof setTimeout>,
		controller = new AbortController(),
		cancelSession: () => Promise<unknown> = async () => {},
		recovery: ReturnType<typeof captureCredentialRecovery> | undefined;
	function cancel() {
		controller.abort();
		clearTimeout(timer);
		auth = undefined;
		pending = false;
		const close = cancelSession;
		cancelSession = async () => {};
		void run(close);
	}
	onDestroy(cancel);
	async function start(id: string) {
		cancel();
		controller = new AbortController();
		const { signal } = controller;
		provider = id;
		pending = true;
		failure = '';
		callback = '';
		const client = apiClient.captureConnection();
		recovery = file && !siwc ? captureCredentialRecovery(file, () => !signal.aborted) : undefined;
		try {
			const result: OAuthStartResponse =
				siwc && file
					? await oauthApi.startSiwcBind(file.name)
					: recovery
						? await recovery.start()
						: await oauthApi.startAuth(id, signal, { proxyUrl: proxy });
			const state = result.state;
			const cleanup = () =>
				state ? client.delete('/oauth/session', { params: { state } }) : Promise.resolve();
			if (signal.aborted) {
				await cleanup();
				return;
			}
			cancelSession = cleanup;
			if (!/^https?:\/\//i.test(result.url)) throw Error('Missing sign-in URL.');
			auth = result;
			pending = false;
			if (!state) return;
			const expires = Date.now() + (result.expires_in || 600) * 1000;
			async function poll() {
				if (signal.aborted || !state) return;
				try {
					if (Date.now() >= expires) throw Error('Sign-in expired.');
					const res = recovery
						? await recovery.status(state, signal)
						: await oauthApi.getAuthStatus(state, signal);
					if (signal.aborted) return;
					if (res.error || res.status === 'error') throw Error(res.error || 'Sign-in failed.');
					if (res.status === 'ok') {
						auth = undefined;
						cancelSession = async () => {};
						notify('Account connected');
						void run(loadFiles);
						return;
					}
					timer = setTimeout(poll, 2000);
				} catch (e) {
					if (!signal.aborted) failure = message(e);
				}
			}
			timer = setTimeout(poll, 2000);
		} catch (e) {
			if (!signal.aborted) {
				failure = message(e);
				pending = false;
			}
		}
	}
	async function submit() {
		const url = resolveCallbackUrl(provider, callback, auth?.state);
		if (siwc && (!url || !isSiwcCallbackValid(url, auth?.state ?? '')))
			throw Error('Use the SIWC callback URL for this session.');
		if (!url || (provider === 'devin' && validateDevinCallback(url, auth?.state)))
			throw Error('Enter the callback URL.');
		if (recovery) await recovery.callback(url, controller.signal);
		else await oauthApi.submitCallback(siwc ? 'codex' : provider, url, controller.signal);
		callback = '';
	}
</script>

<div class="stack">
	{#if failure}<p role="alert" class="text-destructive">{failure}</p>
		<button onclick={() => start(provider)}>Retry</button>{/if}
	{#if auth || pending}
		<h2>{file?.name || providers[provider]}</h2>
		{#if auth}<div class="line">
				<a href={auth.url} target="_blank" rel="noreferrer">Open sign-in page ↗</a><button
					onclick={() => auth && copy(auth.url)}
				>
					Copy URL
				</button>
			</div>
			{#if auth.user_code}<div class="line">
					<code>{auth.user_code}</code><button onclick={() => copy(auth?.user_code ?? '')}>
						Copy code
					</button>
				</div>{/if}
			{#if !auth.user_code}<label>Callback URL<input bind:value={callback} /></label><Button
					disabled={!callback.trim()}
					onclick={() => run(submit)}
				>
					Submit callback
				</Button>{/if}
			<p role="status">Waiting for sign-in…</p>{/if}<button onclick={cancel}>Cancel</button>
	{:else if file}<button onclick={() => start(file.type || '')}>
			{siwc ? 'Bind SIWC' : 'Sign in again'}
		</button>
	{:else}
		<label>Login proxy<input placeholder="Use server default" bind:value={proxy} /></label>
		<div class="grid gap-x-8 sm:grid-cols-2">
			{#each Object.entries(providers) as [id, name] (id)}<div class="between row">
					<h3>{name}</h3>
					<button onclick={() => start(id)}>Sign in</button>
				</div>{/each}
		</div>
		<details>
			<summary>Import Vertex credentials</summary>
			<div class="stack">
				<label>Location<input bind:value={location} /></label><label>
					Service account JSON<input type="file" accept=".json" bind:files={upload} />
				</label>
				<Button
					disabled={!upload?.length}
					onclick={() =>
						run(async () => {
							if (upload) {
								await vertexApi.importCredential(upload[0], location);
								await loadFiles();
							}
						}, 'Credential imported')}
				>
					Import
				</Button>
			</div>
		</details>
	{/if}
</div>
