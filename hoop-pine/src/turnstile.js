// Cloudflare Turnstile: the free, mostly invisible "are you a person?" check.
// It only runs against the live server; the mock skips it. The widget stays
// out of sight unless Cloudflare wants the person to tick a box, in which
// case it appears just above the button.

import { API_BASE } from './api.js'

let siteKey, ready, widget, pending = null

function load() {
  if (ready) return ready
  ready = (async () => {
    const cfg = await fetch(API_BASE + '/api/config').then(r => r.json()).catch(() => ({}))
    siteKey = cfg.turnstileSiteKey
    if (!siteKey) return null
    await new Promise((res, rej) => {
      const s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true; s.onload = res; s.onerror = () => rej(new Error('turnstile'))
      document.head.appendChild(s)
    })
    widget = window.turnstile.render('#turnstile', {
      sitekey: siteKey,
      appearance: 'interaction-only',
      execution: 'execute',
      size: 'flexible',
      callback: t => { pending?.res(t); pending = null },
      'error-callback': () => { pending?.rej(new Error("We couldn't check you're a person. Please try again.")); pending = null },
    })
    return widget
  })()
  return ready
}

export function warmTurnstile() { load().catch(() => {}) }

export async function turnstileToken() {
  const w = await load().catch(() => null)
  if (w == null) return null // no key configured: the server decides
  return new Promise((res, rej) => {
    pending = { res, rej }
    window.turnstile.reset(w)
    window.turnstile.execute(w)
    setTimeout(() => { if (pending) { pending.rej(new Error("We couldn't check you're a person. Please try again.")); pending = null } }, 60000)
  })
}
