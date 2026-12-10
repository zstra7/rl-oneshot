// Free moderation, in three layers, cheapest first.
//
// 1. A word filter (the obscenity package): catches swearing and slurs,
//    including the usual dodges (f*ck, sh1t, spaced-out letters). Instant,
//    runs everywhere, no allowance used.
// 2. Llama Guard on Workers AI (free daily allowance): catches what a word
//    list can't, like hateful or sexual messages written in ordinary words.
// 3. A vision model on Workers AI (Mistral Small 3.1) looks at drawings. Doodles are hard to
//    judge, so a drawing it doesn't like is held back for you to look at
//    rather than refused.
//
// If Workers AI isn't available (no binding locally, or the free allowance
// is used up for the day), layers 2 and 3 step aside and the post goes
// through: the report button and the admin page are the backstop.

import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity'

// The stock English list, less 'dick' (a name: Uncle Dick), and with a few
// ordinary words it would otherwise refuse.
const built = englishDataset.removePhrasesIf(p => p.metadata.originalWord === 'dick').build()
const matcher = new RegExpMatcher({
  ...built,
  whitelistedTerms: [...built.whitelistedTerms, 'assess', 'assessed', 'assessment', 'assessor', 'bypass', 'passage'],
  ...englishRecommendedTransformers,
})

// A few things the word list doesn't cover that don't belong on a memorial.
const EXTRA = /\b(dick\s*heads?|nudes?|porn\w*|n[a@]zis?|sieg\s*heil|kys|kill\s*yo?ur\s*self)\b/i

// "f u c k", "f.u.c.k", "f-u-c-k": letters spaced out to slip past a filter.
const joinSpaced = t => t.replace(/(?:\b\w[\s.\-_*+]+){2,}\w\b/g, m => m.replace(/[\s.\-_*+]+/g, ''))

export function hasBadWords(text) {
  if (!text) return false
  const joined = joinSpaced(text)
  return matcher.hasMatch(text) || matcher.hasMatch(joined) || EXTRA.test(text) || EXTRA.test(joined)
}

// Llama Guard 3 categories we refuse. Left out on purpose: self-harm (a grief
// note can sound like it), violence (people joke about the council and the
// chainsaw), and the rest, which don't fit a short note on a tree.
const BLOCK = new Set(['S1', 'S3', 'S4', 'S10', 'S12'])

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

export async function textVerdict(env, text) {
  if (!env.AI || !text) return { ok: true, checked: false }
  try {
    const r = await withTimeout(env.AI.run('@cf/meta/llama-guard-3-8b', {
      messages: [{ role: 'user', content: `A note left on a public memorial for a tree: "${text}"` }],
    }), 5000)
    let safe = true, cats = []
    const res = r?.response ?? r
    if (typeof res === 'string') {
      safe = !/^\s*unsafe/i.test(res)
      cats = (res.match(/S\d+/g) || [])
    } else if (res && typeof res === 'object') {
      safe = res.safe !== false
      cats = res.categories || []
    }
    const blocked = !safe && (cats.length === 0 || cats.some(c => BLOCK.has(String(c).toUpperCase())))
    return { ok: !blocked, checked: true, cats }
  } catch (e) {
    console.log('text check skipped:', e.message)
    return { ok: true, checked: false, error: String(e.message).slice(0, 200) }
  }
}

const DRAWING_PROMPT = 'This is a simple finger drawing left on a public memorial page for a tree. Does it show any of these: genitals, nudity, sexual acts, a swastika or other hate symbol, or written swear words or slurs? Answer with only yes or no.'
// Chosen by testing: it passed hearts, trees, flowers, a smiley, scribbles and
// hand-lettered 'RIP PINE', and caught a swastika and a drawn swear word.
// (Llama 4 Scout missed the swastika; LLaVA was retired in November 2026.)
export const VISION_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct'

function b64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function drawingVerdict(env, bytes, model = VISION_MODEL) {
  if (!env.AI) return { ok: true, checked: false }
  try {
    const url = 'data:image/png;base64,' + b64(bytes)
    const r = await withTimeout(env.AI.run(model, {
      messages: [{ role: 'user', content: [{ type: 'text', text: DRAWING_PROMPT }, { type: 'image_url', image_url: { url } }] }],
      max_tokens: 5,
    }), 12000)
    const text = String(r?.response ?? r?.description ?? r?.choices?.[0]?.message?.content ?? '').toLowerCase()
    return { ok: !/\byes\b/.test(text), checked: true, said: text.trim() }
  } catch (e) {
    console.log('drawing check skipped:', e.message)
    return { ok: true, checked: false, error: String(e.message).slice(0, 200) }
  }
}
