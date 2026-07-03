# pingd — terminal-native reminder daemon (PWA demo)

A tiny installable PWA built with React + Vite. Schedule a "ping" and receive a
notification after a delay — even if the app window is closed. No server, no
accounts; everything runs locally.

Design follows `DESIGN.md` (OpenCode-style: all-monospace, cream canvas, ink,
ASCII bracket markers, single dark hero TUI mockup).

## Run

```bash
npm install
npm run dev        # dev server on http://localhost:5173
```

Production build (service worker behaves most faithfully here):

```bash
npm run build
npm run preview    # serves dist/ on http://localhost:4173
```

## Try it

1. Open the app, click **Allow notifications**.
2. **Install** — use the nav button (appears when the browser fires
   `beforeinstallprompt`, e.g. Chrome/Edge) or the install icon in the address
   bar.
3. **Ping now** — immediate notification via the service worker.
4. **Closed-app test** — pick a delay (e.g. 30s), click *Schedule ping*, then
   close the tab/window before it fires. The notification still arrives: the
   timer lives in the service worker, not the page.
5. **Real push** — the worker also handles genuine `push` events. DevTools →
   Application → Service workers → Push.

## How the "push simulation" works

- The page posts `SCHEDULE_PING` to `public/sw.js`.
- The worker holds a `setTimeout` and calls `registration.showNotification`
  when it fires, plus posts `PING_FIRED` back to any open windows so the
  in-app log updates.
- Because the worker outlives the page, notifications arrive with the app
  closed. Caveat: browsers stop idle service workers after a while (~30s–5min
  depending on browser), so this simulation is reliable for short delays only.
  Real long-lived delivery requires the Web Push protocol + a push service
  (VAPID keys, subscription, application server) — the `push` event handler in
  `sw.js` is already compatible with that upgrade path.

## Structure

```
public/sw.js                 service worker: shell caching + notification logic
public/manifest.webmanifest  PWA manifest
public/icons/                generated block-pixel [+] icons
src/App.jsx                  the whole UI
src/app.css                  design tokens from DESIGN.md
```

## Notes

- Notifications require a secure context: `localhost` or HTTPS.
- iOS Safari supports web notifications only for PWAs added to the Home
  Screen (iOS 16.4+).
