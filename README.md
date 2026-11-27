# DigiVerse Arena

Mobile-first **Digimon tamer game & DigiDex** built with **Angular 22**, powered by the
[DAPI](https://digi-api.com/). Installable as a PWA.

## The game

- **Hatch** a Fresh Digimon from a Digi-Egg and raise it on your **Digivice** (train, feed, play).
- **Collect** data fragments in battles, the arcade and daily wild signals — 10 fragments digitize a Digimon.
- **Digivolve** along the real DAPI evolution lines (level, bond and items like X-Program, Digimental, DNA Charge).
- **Battle** interactively: pick moves, exploit the Vaccine › Virus › Data triangle and elements, inflict
  status effects, guard, swap, and fill the DigiSoul gauge to **Warp-Digivolve** mid-battle.
- **Gate Runs** (roguelite): 3 acts through real Digimon fields with branching paths, events, shops, chips,
  wild eggs, elites, bosses and mid-run digivolution. Plus a **Daily Gate** and a **Weekly Boss**.
- **Arcade**: Digidle (daily), Who's That Digimon?, Pixel Reveal, Evolution Line-Up, Attribute Rush,
  Year Clash, Memory Digivolve and Evo Detective.
- **DigiDex** of all 1,488 Digimon with spoiler-safe discovery, holo cards, stat radar and evolution web.

## Tech

- Angular 22 · standalone components · Signals · zoneless · strict TypeScript · SCSS tokens
- Static dex index (`public/data/dex-index.json`) built by `npm run data:index` — instant, offline data
- Client-side sprite pipeline: removes the white background of DAPI artwork via canvas flood-fill
- Pure, seeded game logic (`src/app/game/**`): battle engine, run engine, minigames, digivolution rules
- Dexie (IndexedDB) save + caches · Zod at the API boundary · hand-written service worker (`public/sw.js`)
- Vitest unit tests · Playwright smoke test · ESLint + Prettier

## Getting started

```bash
npm install
npm start               # dev server at http://localhost:4200
npm run test:ci         # unit tests
npm run test:e2e        # Playwright smoke (run `npx playwright install chromium` once)
npm run data:index      # re-crawl the DAPI and rebuild the dex index (throttled, resumable)
```

## Deployment

Pushing to `develop` builds and deploys to GitHub Pages (see `.github/workflows/deploy-pages.yml`).

## Legal

Fan-made, non-commercial project using public DAPI data. Digimon and related media are trademarks of
**Bandai**. This project is not affiliated with or endorsed by Bandai.
