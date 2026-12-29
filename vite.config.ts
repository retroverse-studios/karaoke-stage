import { createHash } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { defineConfig, configDefaults } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // 'unsafe-inline' is required for React inline style props
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
].join('; ');

// Build-only: the dev server needs inline scripts for HMR, which this CSP forbids.
// The desktop app has a CSP of its own, in src-tauri/tauri.conf.json
function injectCsp(): Plugin {
  return {
    name: 'inject-csp',
    apply: (_, { command }) => command === 'build' && !process.env.TAURI_ENV_PLATFORM,
    transformIndexHtml: () => [{
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
      injectTo: 'head-prepend',
    }],
  };
}

// Writes sw.js, listing every file of the build so the app opens offline
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const publicDir = path.resolve(__dirname, 'public');
      // Song packs are large, and once added their songs live in IndexedDB
      const publicFiles = readdirSync(publicDir)
        .filter(f => !f.startsWith('.') && f !== 'song-packs').sort();
      const built = Object.keys(bundle).sort();
      const hash = createHash('sha256');
      for (const f of publicFiles) hash.update(f).update(readFileSync(path.join(publicDir, f)));
      for (const f of built) {
        const item = bundle[f];
        hash.update(f).update(item.type === 'chunk' ? item.code : item.source);
      }
      // './' is index.html under the address people open
      const files = ['./', ...built.filter(f => f !== 'index.html'), ...publicFiles];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: readFileSync(path.resolve(__dirname, 'sw.template.js'), 'utf8')
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__FILES__', JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  // Relative asset paths so the same build works at site root (Docker/nginx)
  // and under a subpath (GitHub Pages /karaoke-stage/app/)
  base: './',
  server: {
    port: 3000,
  },
  plugins: [react(), tailwindcss(), injectCsp(), offline()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    }
  },
  test: {
    // exFAT/AppleDouble junk files (._foo.test.ts) match the default glob
    exclude: [...configDefaults.exclude, '**/._*'],
  },
});
