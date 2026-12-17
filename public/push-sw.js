// 알림 받기 (서비스워커에 덧붙는 파일 · vite.config.ts 의 workbox.importScripts)
// 서버가 보낸 알림을 휴대폰 알림창에 띄우고, 누르면 앱의 해당 화면(일정·준비물 등)을 엽니다.
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch (e) {
    d = { title: 'Two Tickets', body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(d.title || 'Two Tickets', {
      body: d.body || '',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      tag: d.tag || undefined,
      renotify: Boolean(d.tag),
      data: { url: d.url || '/' },
      vibrate: [120, 60, 120],
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins) {
        if (new URL(w.url).origin !== self.location.origin) continue
        // 이미 열린 앱이 있으면 그 화면에서 바로 이동
        w.postMessage({ type: 'open', url })
        if ('focus' in w) return w.focus()
        return
      }
      return self.clients.openWindow(url)
    })(),
  )
})
