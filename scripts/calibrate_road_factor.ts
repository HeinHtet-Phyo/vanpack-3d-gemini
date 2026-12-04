/**
 * Calibrates the straight-line → road distance factor used by the cost engine.
 *
 * 30 UK postcode pairs (24 within London, 6 longer moves) → coordinates from postcodes.io →
 * driving distance from the public OSRM demo server (router.project-osrm.org, OpenStreetMap data).
 * Light use only: one request per second, every response cached in eval/road_factor/osrm_cache.json,
 * so reruns make no network calls. OSRM's demo server usage policy: no heavy use, max 1 req/s.
 *
 * Fits the factor as the median road/straight ratio, reports median / p90 error for the
 * old factor (1.3) and the fitted one, and writes eval/results/road_factor.json.
 * Run: npx tsx scripts/calibrate_road_factor.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

export const PAIRS: [string, string, string][] = [
  // [from, to, kind]: London moves of the kind the app is built for
  ['SW7 2AZ', 'E2 8AA', 'london'],
  ['HA9 0WS', 'SE1 7PB', 'london'],
  ['N1 9GU', 'SW11 1AA', 'london'],
  ['E14 5AH', 'W12 7GF', 'london'],
  ['NW1 8NH', 'SE15 5BA', 'london'],
  ['SW2 1RW', 'N16 0BH', 'london'],
  ['E17 4QS', 'SW19 5AE', 'london'],
  ['W2 1HB', 'E1 6AN', 'london'],
  ['SE10 9NF', 'NW3 1TN', 'london'],
  ['CR0 1NX', 'N22 7AY', 'london'],
  ['TW9 1EH', 'E15 1DA', 'london'],
  ['NW10 4UR', 'SE6 4RU', 'london'],
  ['SW6 1HS', 'N4 2DE', 'london'],
  ['E8 3RL', 'SW9 8BQ', 'london'],
  ['W5 5DB', 'WC1H 0AJ', 'london'],
  ['SE1 9SG', 'NW6 7RT', 'london'],
  ['N19 5DB', 'SW17 0QT', 'london'],
  ['E3 4AE', 'W6 9JT', 'london'],
  ['SW1V 3EN', 'E9 7HU', 'london'],
  ['BR1 1HN', 'N7 6PA', 'london'],
  ['HA1 2TS', 'SW4 7AA', 'london'],
  ['IG1 1LA', 'SE16 4DG', 'london'],
  ['EN1 3EA', 'SW12 9AA', 'london'],
  ['UB8 1JX', 'E1 4NS', 'london'],
  // Longer moves
  ['SW7 2AZ', 'CB2 1TN', 'long'],
  ['E2 8AA', 'BS1 4DJ', 'long'],
  ['N1 9GU', 'OX1 2JD', 'long'],
  ['SE1 7PB', 'BN1 1AE', 'long'],
  ['W12 7GF', 'M1 1AD', 'long'],
  ['NW1 8NH', 'RG1 1JX', 'long'],
];

const CACHE_DIR = 'eval/road_factor';
const CACHE = `${CACHE_DIR}/osrm_cache.json`;
const KM_PER_MILE = 1.609344;

function haversineMiles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return (2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))) / KM_PER_MILE;
}
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length / 2; return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2; };
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const r2 = (x: number) => Math.round(x * 100) / 100;

async function main() {
  mkdirSync(CACHE_DIR, { recursive: true });
  const cache: Record<string, any> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const ua = { 'User-Agent': 'vanpack-3d-road-factor-calibration (one-off, cached)' };

  const all = [...new Set(PAIRS.flatMap(([a, b]) => [a, b]))];
  const missingPc = all.filter((p) => !cache[`pc:${p}`]);
  if (missingPc.length) {
    const res = await fetch('https://api.postcodes.io/postcodes', { method: 'POST', headers: { 'Content-Type': 'application/json', ...ua }, body: JSON.stringify({ postcodes: missingPc }) });
    const data = await res.json();
    for (const r of data.result) if (r.result) cache[`pc:${r.query}`] = { lat: r.result.latitude, lon: r.result.longitude };
    writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  }

  const rows: { from: string; to: string; kind: string; straight_mi: number; road_mi: number; ratio: number }[] = [];
  for (const [from, to, kind] of PAIRS) {
    const a = cache[`pc:${from}`], b = cache[`pc:${to}`];
    if (!a || !b) { console.log('postcode not found, skipping', from, to); continue; }
    const key = `osrm:${from}|${to}`;
    if (!cache[key]) {
      const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
      const res = await fetch(url, { headers: ua });
      const data = await res.json();
      if (data.code !== 'Ok') { console.log('OSRM error', from, to, data.code); continue; }
      cache[key] = { distance_m: data.routes[0].distance, duration_s: data.routes[0].duration };
      writeFileSync(CACHE, JSON.stringify(cache, null, 1));
      await new Promise((r) => setTimeout(r, 1100)); // ≤ 1 request per second
    }
    const straight = haversineMiles(a, b);
    const road = cache[key].distance_m / 1000 / KM_PER_MILE;
    rows.push({ from, to, kind, straight_mi: r2(straight), road_mi: r2(road), ratio: r2(road / straight) });
  }

  const errs = (f: number, subset = rows) => subset.map((r) => (Math.abs(f * r.straight_mi - r.road_mi) / r.road_mi) * 100);
  // The fitted factor is the median road/straight ratio over all pairs: robust to the odd river
  // detour, and it makes over- and under-estimates equally likely.
  const best = r2(median(rows.map((r) => r.ratio)));
  const summary = (f: number) => ({
    factor: f,
    all: { median_abs_pct_error: r2(median(errs(f))), p90_abs_pct_error: r2(pct(errs(f), 0.9)) },
    london: { median_abs_pct_error: r2(median(errs(f, rows.filter((r) => r.kind === 'london')))), p90_abs_pct_error: r2(pct(errs(f, rows.filter((r) => r.kind === 'london')), 0.9)) },
    long: { median_abs_pct_error: r2(median(errs(f, rows.filter((r) => r.kind === 'long')))), p90_abs_pct_error: r2(pct(errs(f, rows.filter((r) => r.kind === 'long')), 0.9)) },
  });
  const out = {
    generated_by: 'scripts/calibrate_road_factor.ts',
    method: 'Straight-line (haversine) distance between postcodes.io centroids vs OSRM demo-server driving distance (OpenStreetMap). Fitted factor = median road/straight ratio over all pairs.',
    data_credits: 'Routes © OpenStreetMap contributors (ODbL) via the OSRM demo server; postcode coordinates from postcodes.io (Contains OS data © Crown copyright and database right; Royal Mail data).',
    pairs: rows.length,
    median_ratio: { all: r2(median(rows.map((r) => r.ratio))), london: r2(median(rows.filter((r) => r.kind === 'london').map((r) => r.ratio))), long: r2(median(rows.filter((r) => r.kind === 'long').map((r) => r.ratio))) },
    old_factor: summary(1.3),
    fitted_factor: summary(best),
    rows,
  };
  mkdirSync('eval/results', { recursive: true });
  writeFileSync('eval/results/road_factor.json', JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({ pairs: out.pairs, median_ratio: out.median_ratio, old: out.old_factor, fitted: out.fitted_factor }, null, 2));
}

if (process.argv[1]?.endsWith('calibrate_road_factor.ts')) main().catch((e) => { console.error(e); process.exit(1); });
