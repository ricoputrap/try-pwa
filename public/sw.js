/* pingd service worker
 * - offline app shell caching (makes the app installable + usable offline)
 * - simulated push: page posts SCHEDULE_PING, SW fires showNotification after
 *   the delay. The timer lives in the SW, so the notification arrives even if
 *   every window/tab of the app is closed (as long as the browser keeps the
 *   SW alive — fine for short delays, which is all this demo schedules).
 * - real `push` event handler included, so DevTools "Push" also works.
 */

const CACHE = 'pingd-v1'
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.location.origin)) return

  if (request.mode === 'navigate') {
    // network-first for the page itself, cached shell when offline
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put('/', copy))
          return res
        })
        .catch(() => caches.match('/'))
    )
    return
  }

  // cache-first for assets
  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
          return res
        })
    )
  )
})

// ---- simulated push -------------------------------------------------------

const timers = new Map()

function firePing({ id, title, body }) {
  timers.delete(id)
  const shown = self.registration.showNotification(title || 'pingd', {
    body: body || 'ping!',
    tag: `pingd-${id}`,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { id },
  })
  // tell any open windows so the in-app log updates live
  const notify = self.clients
    .matchAll({ type: 'window' })
    .then((clients) => clients.forEach((c) => c.postMessage({ type: 'PING_FIRED', id })))
  return Promise.all([shown, notify])
}

self.addEventListener('message', (event) => {
  const msg = event.data
  if (!msg) return

  if (msg.type === 'SCHEDULE_PING') {
    const { id, title, body, delayMs } = msg
    if (timers.has(id)) clearTimeout(timers.get(id))
    timers.set(
      id,
      setTimeout(() => firePing({ id, title, body }), delayMs)
    )
  }

  if (msg.type === 'CANCEL_PING') {
    if (timers.has(msg.id)) {
      clearTimeout(timers.get(msg.id))
      timers.delete(msg.id)
    }
  }

  if (msg.type === 'PING_NOW') {
    firePing({ id: msg.id, title: msg.title, body: msg.body })
  }
})

// real Web Push (e.g. DevTools > Application > Service workers > Push)
self.addEventListener('push', (event) => {
  let payload = { title: 'pingd', body: event.data ? event.data.text() : 'push received' }
  try {
    if (event.data) payload = { ...payload, ...event.data.json() }
  } catch {
    /* plain-text push, keep defaults */
  }
  event.waitUntil(firePing({ id: `push-${payload.title}`, ...payload }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => c.url.startsWith(self.location.origin))
      return open ? open.focus() : self.clients.openWindow('/')
    })
  )
})
