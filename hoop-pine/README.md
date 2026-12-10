# Cones for our hoop pine

A prototype memorial for a hoop pine that was cut down: a stylised 3D tree
people spin with a finger, pop a traffic cone onto, and leave a note or a
drawing on. Front end and a mock API only.

```
npm install
npm run dev      # http://localhost:5173  (--host, so a phone on the same wifi can open it)
npm run build    # static site in dist/
```

## What's in it

- `src/tree.js` — the tree, grown procedurally from a seed: a hooped trunk,
  whorls of level branches turning up at the tips, foliage in pom-pom tufts.
  Three merged, flat-shaded meshes.
- `src/scene.js` — golden-hour sky, the grassy island, flowers, sparkles.
- `src/cones.js` — every cone is an instance of two `InstancedMesh`es (body
  and reflective stripes): 2 draw calls for any number of cones. Pop-in,
  drop-and-squash and wiggle animations; finger-sized picking in screen space
  that skips cones hidden behind the tree.
- `src/critters.js` — the locals: three magpies strutting and pecking round the
  base (tap one and it hops off), and a few empty XXXX tins in the grass (tap one and it jumps).
- `src/ibis.js` — the ibis. Jointed wings (the hand lags the arm and tucks on
  the upstroke), flap-and-glide flight with the neck out and legs trailing,
  banking into turns on a looping circuit round the tree. It lands along a
  curve from outside the crown with a flare (body up, backbeats, legs swung
  forward), folds its wings, then preens and stretches on a branch or walks
  and probes the grass. Tap it on the ground or a branch to shoo it.
- `src/api.js` — **the mock API**. `listCones()` and `addCone()` with fake
  latency, validation, and the data shape a real backend should return
  (documented at the top of the file). Stored in memory and mirrored to
  localStorage. Seeds itself with sample cones on first run.
- `src/drawpad.js` — the finger drawing pad (crayons, undo, clear). A drawing
  is saved as a 320px WebP data URL, ~10–25 KB.
- `src/main.js` — the flow: Add a cone → tap the tree → write or draw → Pop it
  on the tree. Tap any cone (or Read notes) to read it; swipe or use the
  arrows to browse.

- `src/milton.js` + `src/scene.js` — the sky is Milton's, now: the sun is
  placed where it really is over Milton at this moment (Brisbane time), so
  the tree goes through dawn, day, golden hour, dusk and a starry night. The
  live weather comes from Open-Meteo (free, no key) every 15 minutes: cloud,
  rain, fog and storms with lightning. If it can't be reached, the sky
  follows the clock alone.

## Handy URLs

- `#rain`, `#storm`, `#cloudy`, `#fog`, `#clear` and `#dawn`, `#noon`,
  `#dusk`, `#night` (or joined, like `#night-storm`) preview a look.

- `?seed=500` — start from a fresh mock database with 500 cones (any number
  up to 1000). `?seed=0` for an empty tree.
- Without `?seed`, your own cones stay across reloads (localStorage).

## The real backend

It's built: see `server/README.md`. `npm run build:live` builds the page for it;
`npm run build` (the default) builds against the mock.

## Notes from before the backend

- Store cones as rows; put drawings in object storage and return URLs rather
  than data URLs once there are hundreds.
- Moderation: notes and drawings are public, so a review queue or a report
  button before launch.
- 500 cones load as one list (~50 KB without drawings); drawings should load
  lazily when a note is opened.
