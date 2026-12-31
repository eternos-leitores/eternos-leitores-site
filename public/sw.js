// sw.js — Eternos Leitores. Mude VERSAO a cada publicação (a mesma de EL_CONFIG.VERSAO).
const VERSAO = '1.11.0';
const CACHE = 'el-offline-' + VERSAO;
const OFFLINE = '/offline.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: 'reload' }))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((nomes) =>
    Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n)))));
  self.clients.claim();
});

// Só navegações (abrir uma página). Vai sempre à rede; só se a rede falhar, mostra a página sem conexão.
// Nada de Supabase, Funções, imagens ou APIs passa por aqui: o navegador trata direto.
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
