import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Plugin } from 'vite';

// Only immutable build assets and the public shell are precached. Authenticated
// API responses, PDFs, cookies/tokens and AI data are never written by the worker.
export function galileoPwaBuild(): Plugin {
  return {
    name: 'galileo-offline-shell',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(import.meta.dirname, '../dist');
      type Entry = { isEntry?: boolean; file: string; css?: string[]; imports?: string[]; assets?: string[] };
      const manifest = JSON.parse(fs.readFileSync(path.join(dist, '.vite/manifest.json'), 'utf8')) as Record<string, Entry>;
      const assets = new Set<string>();
      const visited = new Set<string>();
      function visit(key: string) {
        if (visited.has(key)) return;
        visited.add(key);
        const entry = manifest[key];
        if (!entry) throw new Error('Missing Vite manifest entry: ' + key);
        for (const file of [entry.file, ...(entry.css || []), ...(entry.assets || [])]) assets.add('/' + file);
        for (const imported of entry.imports || []) visit(imported);
      }
      const entries = Object.keys(manifest).filter(key => manifest[key].isEntry);
      if (!entries.length) throw new Error('No Vite app-shell entry');
      entries.forEach(visit);
      // The offline screen is a static import; optional features remain lazy.
      const urls = ['/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', ...assets].sort();
      const hash = crypto.createHash('sha256');
      for (const url of urls) hash.update(fs.readFileSync(path.join(dist, url.slice(1))));
      const version = hash.digest('hex').slice(0, 16);
      const code = `const CACHE = 'galileo-public-shell-${version}';
const SHELL = ${JSON.stringify(urls)};
const ASSETS = new Set(SHELL);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('galileo-public-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname === '/api' || url.pathname.startsWith('/api/') || request.headers.has('authorization')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.open(CACHE).then(cache => cache.match('/index.html'))));
  } else if (!url.search && ASSETS.has(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(hit => hit || fetch(request)));
  }
});`;
      fs.writeFileSync(path.join(dist, 'sw.js'), code);
    },
  };
}
