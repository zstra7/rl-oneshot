// Free moderation, in three layers, cheapest first.
//
// 1. A word filter (the obscenity package): catches swearing and slurs,
//    including the usual dodges (f*ck, sh1t, spaced-out letters). Instant,
//    runs everywhere, no allowance used.
// 2. Llama Guard on Workers AI (free daily allowance): catches what a word
//    list can't, like hateful or sexual messages written in ordinary words.
// 3. A vision model on Workers AI looks at drawings. Doodles are hard to
//    judge, so a drawing it doesn't like is held back for you to look at
//    rather than refused.
//
// If Workers AI isn't available (no binding locally, or the free allowance
// is used up for the day), layers 2 and 3 step aside and the post goes
// through: the report button and the admin page are the backstop.

import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity'

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers })

export function hasBadWords(text) {
  return !!text && matcher.hasMatch(text)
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
    return { ok: true, checked: false }
  }
}

export async function drawingVerdict(env, bytes) {
  if (!env.AI) return { ok: true, checked: false }
  try {
    const r = await withTimeout(env.AI.run('@cf/llava-hf/llava-1.5-7b-hf', {
      image: [...bytes],
      prompt: 'This is a simple finger drawing left on a public memorial page. Does it show any of these: genitals, nudity, sexual acts, a swastika or other hate symbol, or written swear words or slurs? Answer with only yes or no.',
      max_tokens: 5,
    }), 8000)
    const text = String(r?.description ?? r?.response ?? '').toLowerCase()
    return { ok: !/\byes\b/.test(text), checked: true, said: text.trim() }
  } catch (e) {
    console.log('drawing check skipped:', e.message)
    return { ok: true, checked: false }
  }
}
