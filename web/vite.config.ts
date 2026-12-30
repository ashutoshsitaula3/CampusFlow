/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full, root) : [relative(root, full)];
  });
}

/**
 * Writes dist/sw.js from sw/sw.template.js with the exact list of files this build produced, so the
 * service worker precaches what exists instead of guessing. Include bundled datasets on the very first offline visit.
 */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'campusflow-service-worker',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir; },
    generateBundle(_options, bundle) {
      // index.html is emitted by Vite's own plugin and may not be in the bundle yet, so it is added explicitly.
      const files = new Set([...Object.keys(bundle), 'index.html']);
      if (publicDir && existsSync(publicDir)) {
        for (const f of listFiles(publicDir)) files.add(f.split('\\').join('/'));
      }
      // Every browser that can run a service worker supports woff2, so the woff fallbacks are not worth caching.
      const list = [...files].filter((f) => !f.endsWith('.woff')).sort();
      const html = bundle['index.html'];
      const hash = createHash('sha256');
      for (const file of list) {
        if (existsSync(join(publicDir, file))) hash.update(readFileSync(join(publicDir, file)));
      }
      const version = hash.update(JSON.stringify(list)).update(html && 'source' in html ? String(html.source) : '').digest('hex').slice(0, 10);
      const template = readFileSync(new URL('./sw/sw.template.js', import.meta.url), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('__VERSION__', version).replace('/*PRECACHE*/[]', JSON.stringify(list)) });
    },
  };
}

// base './' lets the built site run from any path (GitHub Pages project sites, previews, containers).
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  server: { fs: { allow: ['..'] } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
