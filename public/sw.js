// sw.js — Eternos Leitores. Mude VERSAO a cada publicação (a mesma de EL_CONFIG.VERSAO).
const VERSAO = '1.24.1';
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

// Avisos no celular (revisão 75)
self.addEventListener('push', (e) => {
  let dados = {};
  try {
    dados = e.data ? e.data.json() : {};
  } catch (_) {
    dados = { titulo: 'Eternos Leitores', texto: e.data ? e.data.text() : '' };
  }
  const titulo = dados.titulo || 'Eternos Leitores';
  const texto = dados.texto || '';
  const url = (typeof dados.url === 'string' && dados.url.startsWith('/')) ? dados.url : '/';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: texto,
    icon: '/img/app/icone-192.png',
    badge: '/img/app/icone-192.png',
    data: { url }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const rawUrl = e.notification.data && e.notification.data.url;
  const alvo = (typeof rawUrl === 'string' && rawUrl.startsWith('/')) ? rawUrl : '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
      for (const client of lista) {
        if ('focus' in client) {
          client.navigate(alvo);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(alvo);
    })
  );
});
