#!/usr/bin/env node
/**
 * Builds `public/data/dex-index.json` — a compact, static snapshot of every Digimon in the DAPI.
 *
 * Why: the list endpoint only returns id/name/image, so filtering, evolution graphs, daily games and
 * enemy generation would otherwise need ~1.5k detail requests per user. We crawl once (throttled,
 * resumable) and ship a small JSON instead. Live API is still used for long-form texts.
 *
 * Usage: npm run data:index            (resumes from scripts/.cache/dex-raw.json)
 *        npm run data:index -- --fresh (ignores the cache)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_FILE = resolve(ROOT, 'scripts/.cache/dex-raw.json');
const OUT_FILE = resolve(ROOT, 'public/data/dex-index.json');
const BASE = 'https://digi-api.com/api/v1';
const IMAGE_PREFIX = 'https://digi-api.com/images/digimon/w/';
const FIELD_IMAGE_PREFIX = 'https://digi-api.com/images/etc/fields/';
const CONCURRENCY = 3;
const DELAY_MS = 220;
const fresh = process.argv.includes('--fresh');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempt = 0) {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'digiverse-arena-indexer' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return await res.json();
  } catch (error) {
    if (attempt >= 4) throw error;
    await sleep(800 * 2 ** attempt);
    return getJson(url, attempt + 1);
  }
}

async function loadCache() {
  if (fresh) return {};
  try {
    return JSON.parse(await readFile(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  await mkdir(dirname(CACHE_FILE), { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify(cache));
}

// --- skill heuristics (mirrors src/app/game/stats/battle-stats.ts) -------------------------------
const TAGS = ['Fire', 'Water', 'Light', 'Dark', 'Machine', 'Nature', 'Physical', 'Support', 'Data', 'Electric', 'Wind', 'Ice'];
const TAG_PATTERNS = [
  ['Fire', /fire|flame|burn|heat|magma|blaze|inferno|explo/],
  ['Water', /water|aqua|bubble|marine|wave|tidal|torrent/],
  ['Ice', /ice|frost|freez|snow|blizzard|cold/],
  ['Electric', /thunder|lightning|electric|spark|volt|shock|plasma/],
  ['Wind', /wind|tornado|gale|storm|cyclone|whirl|feather/],
  ['Light', /holy|light|heaven|angel|shine|sacred|divine/],
  ['Dark', /dark|nightmare|demon|shadow|death|curse|evil|poison/],
  ['Machine', /machine|laser|missile|metal|cannon|cyber|beam|gun|blaster/],
  ['Nature', /leaf|wood|plant|earth|wild|vine|flower|petal|rock|stone/],
  ['Physical', /claw|punch|kick|slash|fang|tail|bite|tackle|horn|headbutt|blade|sword/],
  ['Support', /heal|guard|boost|shield|barrier|recover|protect/],
];
function skillCode(skill) {
  const text = `${skill.skill ?? ''} ${skill.translation ?? ''} ${skill.description ?? ''}`.toLowerCase();
  let mask = 0;
  for (const [tag, re] of TAG_PATTERNS) if (re.test(text)) mask |= 1 << TAGS.indexOf(tag);
  if (!mask) mask = 1 << TAGS.indexOf('Data');
  const kind = /ultimate|final|all at once|destroy|annihilat|omega|supreme|strongest/.test(text)
    ? 2
    : /heal|recover|protect|guard|boost|barrier|shield|sleep|bind|stun|paraly/.test(text)
      ? 1
      : 0;
  return [skill.translation || skill.skill, mask, kind];
}

function yearOf(release) {
  const m = /(19|20)\d{2}/.exec(release ?? '');
  return m ? Number(m[0]) : 0;
}

async function main() {
  console.log('Fetching list…');
  const list = await getJson(`${BASE}/digimon?pageSize=2000&page=0`);
  const ids = list.content.map((d) => d.id).sort((a, b) => a - b);
  console.log(`${ids.length} Digimon (API reports ${list.pageable.totalElements}).`);

  const cache = await loadCache();
  const missing = ids.filter((id) => !cache[id]);
  console.log(`${missing.length} details to fetch (${ids.length - missing.length} cached).`);

  let done = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < missing.length) {
      const id = missing[cursor++];
      const detail = await getJson(`${BASE}/digimon/${id}`);
      if (detail) cache[id] = detail;
      done++;
      if (done % 50 === 0) {
        console.log(`  ${done}/${missing.length}`);
        await saveCache(cache);
      }
      await sleep(DELAY_MS);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await saveCache(cache);

  // --- compact -------------------------------------------------------------------------------
  const dict = () => {
    const values = [];
    const index = new Map();
    return {
      values,
      id(value) {
        if (!index.has(value)) {
          index.set(value, values.length);
          values.push(value);
        }
        return index.get(value);
      },
    };
  };
  const levels = dict();
  const attributes = dict();
  const types = dict();
  const conditions = dict();
  conditions.id('');
  const fields = new Map();

  // Evolution webs in the DAPI are huge (Agumon has ~90 "next" links incl. card-game & warp
  // variants). Keep only sensible stage steps (+1/+2 tiers) and prefer unconditional links.
  const TIER = { 'baby i': 0, 'baby ii': 1, child: 2, adult: 3, armor: 3, perfect: 4, hybrid: 4, ultimate: 5 };
  const tierOf = (d) => TIER[(d?.levels?.[0]?.level ?? '').toLowerCase()] ?? -1;
  const condRank = (c) => (!c || /^with or without/i.test(c) ? 0 : /warp/i.test(c) ? 2 : 1);
  const pruneNext = (d) => {
    const t = tierOf(d);
    return (d.nextEvolutions ?? [])
      .filter((e) => cache[e.id] && e.id !== d.id)
      .filter((e) => {
        const nt = tierOf(cache[e.id]);
        return t < 0 || nt < 0 || (nt - t >= 1 && nt - t <= 2);
      })
      .sort((a, b) => {
        const recip = (e) => ((cache[e.id].priorEvolutions ?? []).some((p) => p.id === d.id) ? 0 : 1);
        return condRank(a.condition) - condRank(b.condition) || recip(a) - recip(b) || a.id - b.id;
      })
      .slice(0, 16);
  };
  const prunePrior = (d) => {
    const t = tierOf(d);
    return [...new Set((d.priorEvolutions ?? []).map((e) => e.id))]
      .filter((pid) => cache[pid] && pid !== d.id)
      .filter((pid) => {
        const pt = tierOf(cache[pid]);
        return t < 0 || pt < 0 || (t - pt >= 1 && t - pt <= 2);
      })
      .sort((a, b) => a - b)
      .slice(0, 12);
  };

  const entries = [];
  for (const id of ids) {
    const d = cache[id];
    if (!d) continue;
    const image = d.images?.[0]?.href ?? '';
    for (const f of d.fields ?? []) {
      if (!fields.has(f.id)) {
        fields.set(f.id, [f.id, f.field, (f.image ?? '').replace(FIELD_IMAGE_PREFIX, '')]);
      }
    }
    entries.push([
      d.id,
      d.name,
      image.startsWith(IMAGE_PREFIX) ? image.slice(IMAGE_PREFIX.length) : image,
      d.levels?.length ? levels.id(d.levels[0].level) : -1,
      d.attributes?.length ? attributes.id(d.attributes[0].attribute) : -1,
      (d.types ?? []).map((t) => types.id(t.type)),
      (d.fields ?? []).map((f) => f.id),
      yearOf(d.releaseDate),
      d.xAntibody ? 1 : 0,
      prunePrior(d),
      pruneNext(d).map((e) => [e.id, conditions.id((e.condition ?? '').trim().slice(0, 120))]),
      (d.skills ?? []).slice(0, 4).map(skillCode),
    ]);
  }

  const output = {
    version: 1,
    generatedAt: new Date().toISOString().slice(0, 10),
    imagePrefix: IMAGE_PREFIX,
    fieldImagePrefix: FIELD_IMAGE_PREFIX,
    schema: ['id', 'name', 'image', 'level', 'attribute', 'types', 'fields', 'year', 'x', 'prior', 'next', 'skills'],
    skillTags: TAGS,
    levels: levels.values,
    attributes: attributes.values,
    types: types.values,
    conditions: conditions.values,
    fields: [...fields.values()].sort((a, b) => a[0] - b[0]),
    entries,
  };
  await mkdir(dirname(OUT_FILE), { recursive: true });
  const json = JSON.stringify(output);
  await writeFile(OUT_FILE, json);
  console.log(`Wrote ${entries.length} entries → ${OUT_FILE} (${(json.length / 1024).toFixed(0)} KB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
