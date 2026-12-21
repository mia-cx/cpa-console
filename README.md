# CPA Console

<a href="https://0rwx.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://0rwx.com/static/AI-W-dark.svg">
    <img alt="AI:W" src="https://0rwx.com/static/AI-W-light.svg" height="48">
  </picture>
</a>

An English management console for CLIProxyAPI v8. Run `pnpm install` and `pnpm build` with Node 24. Serve `dist/management.html` at /management.html, /app or /dashboard alongside CPA. Each mount uses hash navigation.

Open [the parity table](PARITY.md) for the routes, record editors and 111 searchable settings. The [design guide](DESIGN.md) covers layout and themes.

## Development

Use Node 24 and the pnpm version pinned in `package.json`. The app uses SvelteKit, Svelte 5, Tailwind CSS 4 and shadcn-svelte. The static adapter inlines the application and styles. The packaging script checks for external assets and copies the page into `dist`.

| Command                 | Result                                                                       |
| ----------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`              | Start Vite for development                                                   |
| `pnpm check`            | Check Svelte components and TypeScript                                       |
| `pnpm lint`             | Check formatting with Prettier and lint with ESLint                          |
| `pnpm test`             | Run Vitest                                                                   |
| `pnpm build && pnpm qa` | Package the console and check it in headless Chromium against mock responses |

Browser checks use `CHROMIUM`, `/usr/bin/chromium` or the Playwright browser installed with `pnpm exec playwright install chromium`. Screenshots go to `.qa.local/`. The mock rejects two login attempts and one routing write to exercise recovery.

## Attribution

The adapters and search vocabulary in `src/lib/cpa` derive from [CLI Proxy API Management Center](https://github.com/mia-riezebos/Cli-Proxy-API-Management-Center/tree/a67f68c3) under the [MIT license](LICENSE).
