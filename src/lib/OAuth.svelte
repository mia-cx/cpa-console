<script lang="ts">
	import { oauthApi, vertexApi, apiClient, type OAuthStartResponse } from '@/services/api';
	import { captureCredentialRecovery } from '@/services/api/credentialRecovery';
	import { isSiwcCallbackValid } from '@/features/oauth/siwcBinding';
	import { validateDevinCallback } from '@/features/oauth/devinOAuth';
	import { resolveCallbackUrl } from '@/features/oauth/callbackUrl';
	import { onDestroy, onMount } from 'svelte';
	import { session, run, copy, notify, loadFiles, message } from './session.svelte';
	import type { AuthFileItem } from '@/types';
	import { Button } from './components/ui/button';
	import { Input } from './components/ui/input';
	import * as Dialog from './components/ui/dialog';
	import ProviderBadge from './ProviderBadge.svelte';
	import { Copy, ExternalLink, LoaderCircle } from '@lucide/svelte';
	/**
	 * Without `file`: the sign-in page. With `file`: signs that account in again (or binds SIWC)
	 * as soon as it mounts, and calls `onclose` when the dialog closes.
	 */
	let {
		file,
		siwc = false,
		onclose
	}: { file?: AuthFileItem; siwc?: boolean; onclose?: () => void } = $props();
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
		failure = $state(''),
		open = $state(false);
	let timer: ReturnType<typeof setTimeout>,
		controller = new AbortController(),
		cancelSession: () => Promise<unknown> = async () => {},
		recovery: ReturnType<typeof captureCredentialRecovery> | undefined;
	function stop() {
		controller.abort();
		clearTimeout(timer);
		auth = undefined;
		pending = false;
		const close = cancelSession;
		cancelSession = async () => {};
		void run(close);
	}
	function cancel() {
		stop();
		failure = '';
		open = false;
		onclose?.();
	}
	onDestroy(stop);
	onMount(() => {
		if (file) void start(file.type || '');
	});
	async function start(id: string) {
		stop();
		controller = new AbortController();
		const { signal } = controller;
		provider = id;
		pending = true;
		open = true;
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
			if (!/^https?:\/\//i.test(result.url)) throw Error('The server sent no sign-in link.');
			auth = result;
			pending = false;
			if (!state) return;
			const expires = Date.now() + (result.expires_in || 600) * 1000;
			async function poll() {
				if (signal.aborted || !state) return;
				try {
					if (Date.now() >= expires) throw Error('Sign-in expired. Start again.');
					const res = recovery
						? await recovery.status(state, signal)
						: await oauthApi.getAuthStatus(state, signal);
					if (signal.aborted) return;
					if (res.error || res.status === 'error') throw Error(res.error || 'Sign-in failed.');
					if (res.status === 'ok') {
						auth = undefined;
						cancelSession = async () => {};
						open = false;
						notify('Account connected');
						onclose?.();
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
			throw Error('Paste the SIWC callback URL from this sign-in.');
		if (!url || (provider === 'devin' && validateDevinCallback(url, auth?.state)))
			throw Error('Paste the callback URL from the browser address bar.');
		if (recovery) await recovery.callback(url, controller.signal);
		else await oauthApi.submitCallback(siwc ? 'codex' : provider, url, controller.signal);
		callback = '';
	}
</script>

<Dialog.Root
	bind:open={
		() => open,
		(v) => {
			if (!v) cancel();
		}
	}
>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>
				{siwc ? 'Bind SIWC' : file ? 'Sign in again' : 'Sign in to ' + providers[provider]}
			</Dialog.Title>
			{#if file}<Dialog.Description>{file.email || file.name}</Dialog.Description>{/if}
		</Dialog.Header>
		{#if failure}
			<p role="alert" class="text-destructive">{failure}</p>
		{:else if pending}
			<p class="flex items-center gap-2 text-muted-foreground">
				<LoaderCircle class="size-4 animate-spin" />Preparing sign-in…
			</p>
		{:else if auth}
			<div class="grid gap-4">
				<div class="flex gap-2">
					<Button href={auth.url} target="_blank" rel="noreferrer" class="flex-1">
						Open sign-in page<ExternalLink />
					</Button>
					<Button variant="outline" onclick={() => auth && copy(auth.url)}>
						<Copy />Copy link
					</Button>
				</div>
				{#if auth.user_code}
					<div class="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2">
						<code class="text-base font-semibold tracking-widest">{auth.user_code}</code>
						<Button variant="ghost" size="sm" onclick={() => copy(auth?.user_code ?? '')}>
							<Copy />Copy code
						</Button>
					</div>
				{:else}
					<form
						class="grid gap-2"
						onsubmit={(e) => {
							e.preventDefault();
							void run(submit);
						}}
					>
						<label class="field">
							<span>Callback URL</span>
							<Input bind:value={callback} placeholder="http://localhost/…" />
						</label>
						<Button type="submit" variant="secondary" disabled={!callback.trim()}>
							Submit callback
						</Button>
					</form>
				{/if}
				<p role="status" class="flex items-center gap-2 text-muted-foreground">
					<LoaderCircle class="size-4 animate-spin" />Waiting for sign-in…
				</p>
			</div>
		{/if}
		<Dialog.Footer>
			<Button variant="outline" onclick={cancel}>Cancel</Button>
			{#if failure}<Button onclick={() => start(provider)}>Try again</Button>{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

{#if !file}
	<div class="grid gap-8">
		<section class="grid gap-3">
			<div class="cards">
				{#each Object.entries(providers) as [id, name] (id)}
					<div
						class="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10"
					>
						<span class="flex min-w-0 items-center gap-2">
							<ProviderBadge provider={id} />
							<span class="truncate font-medium">{name}</span>
						</span>
						<Button variant="outline" size="sm" onclick={() => start(id)}>Sign in</Button>
					</div>
				{/each}
			</div>
			<label class="field max-w-md">
				<span>Sign-in proxy</span>
				<Input placeholder="Server default" bind:value={proxy} />
			</label>
		</section>
		<section class="grid max-w-md gap-3">
			<h2>Import Vertex credentials</h2>
			<label class="field">
				<span>Service account JSON</span>
				<Input type="file" accept=".json" bind:files={upload} />
			</label>
			<label class="field">
				<span>Location</span>
				<Input bind:value={location} placeholder="us-central1" />
			</label>
			<Button
				class="justify-self-start"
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
		</section>
	</div>
{/if}
