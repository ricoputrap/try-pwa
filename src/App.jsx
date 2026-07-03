import { useEffect, useRef, useState } from 'react'

const WORDMARK = `█████  ███  █   █  █████  ████▄
█   █   █   ██  █  █      █   █
█████   █   █ █ █  █  ██  █   █
█       █   █  ██  █   █  █   █
█      ███  █   █  █████  ████▀`

const DELAYS = [5, 15, 30, 60]
const STORE_KEY = 'pingd-log'

function loadLog() {
  try {
    const log = JSON.parse(localStorage.getItem(STORE_KEY)) || []
    // timers don't survive a page reload while the app was closed mid-schedule;
    // anything still "scheduled" but past due is marked expired
    return log.map((p) =>
      p.status === 'scheduled' && p.due < Date.now() ? { ...p, status: 'expired' } : p
    )
  } catch {
    return []
  }
}

function postToSW(msg) {
  navigator.serviceWorker.ready.then((reg) => reg.active && reg.active.postMessage(msg))
}

export default function App() {
  const [permission, setPermission] = useState(
    'Notification' in window ? Notification.permission : 'unsupported'
  )
  const [installEvt, setInstallEvt] = useState(null)
  const [installed, setInstalled] = useState(
    window.matchMedia('(display-mode: standalone)').matches
  )
  const [message, setMessage] = useState('take the kettle off')
  const [delay, setDelay] = useState(15)
  const [log, setLog] = useState(loadLog)
  const [, forceTick] = useState(0)
  const tickRef = useRef(null)

  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify(log.slice(0, 50)))
  }, [log])

  // countdown re-render while anything is scheduled
  useEffect(() => {
    const anyScheduled = log.some((p) => p.status === 'scheduled')
    if (anyScheduled && !tickRef.current) {
      tickRef.current = setInterval(() => forceTick((n) => n + 1), 1000)
    }
    if (!anyScheduled && tickRef.current) {
      clearInterval(tickRef.current)
      tickRef.current = null
    }
    return () => {
      if (tickRef.current) {
        clearInterval(tickRef.current)
        tickRef.current = null
      }
    }
  }, [log])

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault()
      setInstallEvt(e)
    }
    const onInstalled = () => {
      setInstalled(true)
      setInstallEvt(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMsg = (e) => {
      if (e.data && e.data.type === 'PING_FIRED') {
        setLog((cur) =>
          cur.map((p) => (p.id === e.data.id ? { ...p, status: 'fired' } : p))
        )
      }
    }
    navigator.serviceWorker.addEventListener('message', onMsg)
    return () => navigator.serviceWorker.removeEventListener('message', onMsg)
  }, [])

  async function askPermission() {
    const res = await Notification.requestPermission()
    setPermission(res)
    return res
  }

  async function ensurePermission() {
    if (permission === 'granted') return true
    return (await askPermission()) === 'granted'
  }

  async function schedule() {
    if (!(await ensurePermission())) return
    const id = crypto.randomUUID()
    const delayMs = delay * 1000
    postToSW({ type: 'SCHEDULE_PING', id, title: 'pingd', body: message, delayMs })
    setLog((cur) => [
      { id, body: message, status: 'scheduled', due: Date.now() + delayMs },
      ...cur,
    ])
  }

  async function pingNow() {
    if (!(await ensurePermission())) return
    const id = crypto.randomUUID()
    postToSW({ type: 'PING_NOW', id, title: 'pingd', body: message })
    setLog((cur) => [{ id, body: message, status: 'scheduled', due: Date.now() }, ...cur])
  }

  function cancel(id) {
    postToSW({ type: 'CANCEL_PING', id })
    setLog((cur) => cur.map((p) => (p.id === id ? { ...p, status: 'cancelled' } : p)))
  }

  async function install() {
    if (!installEvt) return
    installEvt.prompt()
    const { outcome } = await installEvt.userChoice
    if (outcome === 'accepted') setInstallEvt(null)
  }

  const marker = { scheduled: '[+]', fired: '[x]', cancelled: '[-]', expired: '[-]' }

  return (
    <>
      <nav className="nav">
        <div className="container">
          <pre className="nav-wordmark" aria-label="pingd">{WORDMARK}</pre>
          {installed ? (
            <span className="nav-status">[installed]</span>
          ) : installEvt ? (
            <button className="btn btn-primary" onClick={install}>
              Install ↓
            </button>
          ) : (
            <span className="nav-status">open in browser</span>
          )}
        </div>
      </nav>

      <main className="container">
        <h1 className="headline">The terminal-native reminder daemon.</h1>
        <p className="prose">
          Schedule a ping. Close the app. Get notified anyway. <strong>pingd</strong> is a
          tiny installable PWA that simulates push notifications through its service
          worker — no server, no accounts, no noise.
        </p>

        <div className="hero section">
          <div className="hero-tui">
            <pre className="hero-wordmark" aria-hidden="true">{WORDMARK}</pre>
            <div className="tui-prompt-row">
              <span className="pipe">│ </span>
              <span className="cmd">ping</span> --in {delay}s --msg &quot;{message}&quot;{' '}
              <span className="ok">✓ queued</span>
            </div>
            <div className="tui-hints">
              <kbd>enter</kbd> schedule ping&nbsp;&nbsp;&nbsp;<kbd>ctrl-c</kbd> cancel
            </div>
          </div>
        </div>

        <section className="section">
          <div className="section-label">[+] Schedule a ping</div>
          <p className="prose">
            Pick a delay, write a message, hit schedule. To test the closed-app case:
            schedule a ping, then close this tab (or the installed window) before it
            fires — the notification is delivered by the service worker, not the page.
          </p>

          <div className="field-row">
            <input
              className="text-input"
              value={message}
              maxLength={80}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && message.trim() && schedule()}
              placeholder="message to future you"
            />
          </div>

          <div className="tab-strip">
            {DELAYS.map((d) => (
              <button
                key={d}
                className={`btn-tab${d === delay ? ' active' : ''}`}
                onClick={() => setDelay(d)}
              >
                {d}s
              </button>
            ))}
          </div>

          <div className="actions">
            <button className="btn btn-primary" onClick={schedule} disabled={!message.trim()}>
              Schedule ping
            </button>
            <button className="btn btn-secondary" onClick={pingNow} disabled={!message.trim()}>
              Ping now
            </button>
            {permission !== 'granted' && permission !== 'unsupported' && (
              <button className="btn btn-secondary" onClick={askPermission}>
                Allow notifications
              </button>
            )}
          </div>

          <div className="perm-row">
            notifications:{' '}
            {permission === 'granted' ? (
              <span className="ok">granted ✓</span>
            ) : permission === 'denied' ? (
              <span className="bad">denied — enable in browser site settings</span>
            ) : (
              <span>{permission}</span>
            )}
          </div>
        </section>

        <section className="section">
          <div className="section-label">[x] Ping log</div>
          {log.length === 0 && <div className="empty-row">— no pings yet —</div>}
          {log.map((p) => {
            const remaining = Math.max(0, Math.ceil((p.due - Date.now()) / 1000))
            return (
              <div className="list-row" key={p.id}>
                <span className={`marker ${p.status}`}>{marker[p.status]}</span>
                <span className="label">{p.body}</span>
                <span className="meta">
                  {p.status === 'scheduled'
                    ? `T-${remaining}s`
                    : p.status === 'expired'
                      ? 'missed (page reloaded)'
                      : p.status}
                </span>
                {p.status === 'scheduled' && remaining > 0 && (
                  <button className="cancel" onClick={() => cancel(p.id)}>
                    cancel
                  </button>
                )}
              </div>
            )
          })}
        </section>

        <section className="section">
          <div className="section-label">[?] How it works</div>
          <div className="list-row">
            <span className="marker">[+]</span>
            <span>
              <span className="label">Installable&nbsp;&nbsp;</span>
              Web manifest + service worker. Use the Install button in the nav, or your
              browser&apos;s install icon in the address bar.
            </span>
          </div>
          <div className="list-row">
            <span className="marker">[+]</span>
            <span>
              <span className="label">Simulated push&nbsp;&nbsp;</span>
              The page hands the ping to the service worker, which fires{' '}
              showNotification after the delay — so it arrives even with every window
              closed (short delays; browsers eventually put idle workers to sleep).
            </span>
          </div>
          <div className="list-row">
            <span className="marker">[+]</span>
            <span>
              <span className="label">Real push ready&nbsp;&nbsp;</span>
              The worker also handles genuine push events — try DevTools → Application →
              Service workers → Push.
            </span>
          </div>
          <div className="install-snippet">
            $ npm run dev&nbsp;&nbsp;# then open http://localhost:5173
          </div>
        </section>
      </main>

      <footer className="footer container">
        <span>©2026 pingd — a PWA demo</span>
        <span>no server · no tracking · all local</span>
      </footer>
    </>
  )
}
