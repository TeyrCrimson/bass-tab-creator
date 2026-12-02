/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
// Precache the app shell, every built chunk, the lessons and the sample bank; serve cache-first.
import { base, build, files, prerendered, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `bass-tab-creator-${version}`;
const ASSETS = [...build, ...files, ...prerendered];

sw.addEventListener('install', (e) => {
	e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => sw.skipWaiting()));
});
sw.addEventListener('activate', (e) => {
	e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => sw.clients.claim()));
});
sw.addEventListener('fetch', (e) => {
	const url = new URL(e.request.url);
	if (e.request.method !== 'GET' || url.origin !== sw.location.origin) return;
	e.respondWith((async () => {
		const cache = await caches.open(CACHE);
		const hit = await cache.match(e.request.mode === 'navigate' ? url.pathname : e.request, { ignoreSearch: true });
		if (hit) return hit;
		try {
			const res = await fetch(e.request);
			if (res.ok) cache.put(e.request, res.clone());
			return res;
		} catch (err) {
			void err;
			return (await cache.match(base || '/')) ?? (await cache.match(`${base}/`)) ?? Response.error();
		}
	})());
});
