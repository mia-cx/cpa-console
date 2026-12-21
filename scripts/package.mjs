import { mkdir, readFile, copyFile } from 'node:fs/promises';
const html = await readFile('build/index.html', 'utf8');
if (/<(?:script[^>]+src=|link[^>]+href=["'](?!data:))/.test(html))
	throw new Error('Expected inline assets');
await mkdir('dist', { recursive: true });
await copyFile('build/index.html', 'dist/management.html');
