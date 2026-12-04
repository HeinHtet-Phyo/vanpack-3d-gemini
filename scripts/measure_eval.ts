/**
 * Gemini measurement accuracy on the synthetic benchmark (rendered CC0 Poly Haven models with
 * exact sizes; NOT real photos). Sends each image through VanPack's real detection request
 * (same prompt, schema and model as server.ts), parses it with the app's normalizeGeminiItems,
 * and scores the estimate against the model's true bounding box.
 *
 *   npx tsx scripts/measure_eval.ts --estimate   # count uncached images, estimate tokens, no API calls
 *   npx tsx scripts/measure_eval.ts --run        # call Gemini for uncached images (needs GEMINI_API_KEY)
 *   npx tsx scripts/measure_eval.ts              # score from cache only
 *
 * Responses are cached in eval/synthetic/cache/ so reruns cost nothing.
 */
import 'dotenv/config';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { buildDetectionPrompt, DETECTION_CONFIG } from '../src/config/detectionPrompt';
import { GEMINI_CONFIG } from '../src/config/gemini';
import { normalizeGeminiItems, validateItemSanity } from '../src/features/detection';
import { evaluateAllVans } from '../src/features/verifier';
import { DEFAULT_VANS } from '../src/features/vans';
import { getSmallStudioDemoItems } from '../src/data/demoMove';
import { InventoryItem } from '../src/types';
import { mulberry32 } from './moveGenerator';

const MODE = process.argv.includes('--run') ? 'run' : process.argv.includes('--estimate') ? 'estimate' : 'score';
const MODEL = process.env.GEMINI_MODEL || GEMINI_CONFIG.MODEL_NAME;
const PROMPT = buildDetectionPrompt(1);
const CACHE_DIR = 'eval/synthetic/cache';
const BOOT = 2000;

type Row = {
  image: string; model_id: string; item_type: string; true_w: number; true_d: number; true_h: number;
  camera: string; lighting: string; yaw: number; box: number[]; doorBox: number[];
};

function readItems(): Row[] {
  const [, ...lines] = readFileSync('eval/synthetic/items.csv', 'utf8').trim().split('\n');
  return lines.map((l) => {
    const c = l.match(/("[^"]*"|[^,]+)/g)!.map((x) => x.replace(/"/g, ''));
    return {
      image: c[0], model_id: c[1], item_type: c[2], true_w: +c[3], true_d: +c[4], true_h: +c[5],
      camera: c[6], lighting: c[7], yaw: +c[8], box: c[9].split(' ').map(Number), doorBox: c[10].split(' ').map(Number),
    };
  });
}

const cacheKey = (img: Buffer) => createHash('sha256').update(img).update(MODEL).update(PROMPT).update(JSON.stringify(DETECTION_CONFIG)).digest('hex').slice(0, 16);
const cachePath = (r: Row, img: Buffer) => `${CACHE_DIR}/${r.image.replace('.jpg', '')}.${cacheKey(img)}.json`;

async function callGemini(ai: GoogleGenAI, img: Buffer) {
  const t0 = Date.now();
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: img.toString('base64') } }, { text: PROMPT }] },
    config: DETECTION_CONFIG,
  });
  return { text: response.text ?? '', usage: response.usageMetadata ?? null, latency_ms: Date.now() - t0, model: MODEL, cached_at: new Date().toISOString() };
}

function iou(a: number[], b: number[]) {
  const [ay0, ax0, ay1, ax1] = a, [by0, bx0, by1, bx1] = b;
  const ih = Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0)), iw = Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0));
  const inter = ih * iw, uni = (ay1 - ay0) * (ax1 - ax0) + (by1 - by0) * (bx1 - bx0) - inter;
  return uni > 0 ? inter / uni : 0;
}

/** The detection that is our item: best 2D-box overlap with the true render box, ignoring the door. */
function matchTarget(items: InventoryItem[], r: Row) {
  const candidates = items.filter((it) => !/\b(door|frame|architrave|skirting|wall|floor)\b/i.test(it.name));
  let best: InventoryItem | null = null, bestIou = 0;
  for (const it of candidates) {
    const v = it.box_2d ? iou(it.box_2d, r.box) : 0;
    if (v > bestIou) { bestIou = v; best = it; }
  }
  return bestIou >= 0.1 ? { item: best!, iou: bestIou } : null;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length / 2; return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2; };
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

function spearman(x: number[], y: number[]) {
  const rank = (v: number[]) => { const idx = v.map((val, i) => [val, i]).sort((a, b) => a[0] - b[0]); const rk = new Array(v.length); let i = 0;
    while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) rk[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; } return rk; };
  const rx = rank(x), ry = rank(y), mx = mean(rx), my = mean(ry);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) { num += (rx[i] - mx) * (ry[i] - my); dx += (rx[i] - mx) ** 2; dy += (ry[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : NaN;
}

/** Cluster bootstrap over items (photos of the same item are not independent). */
function bootCI<T>(records: T[], clusterOf: (t: T) => string, stat: (s: T[]) => number) {
  const clusters = new Map<string, T[]>();
  for (const rec of records) { const k = clusterOf(rec); clusters.set(k, [...(clusters.get(k) || []), rec]); }
  const keys = [...clusters.keys()], rand = mulberry32(123), vals: number[] = [];
  for (let b = 0; b < BOOT; b++) {
    const sample: T[] = [];
    for (let i = 0; i < keys.length; i++) sample.push(...clusters.get(keys[Math.floor(rand() * keys.length)])!);
    const v = stat(sample); if (Number.isFinite(v)) vals.push(v);
  }
  vals.sort((a, b) => a - b);
  return { estimate: stat(records), ci95: [vals[Math.floor(0.025 * vals.length)], vals[Math.floor(0.975 * vals.length)]] };
}

async function main() {
  const rows = readItems();
  mkdirSync(CACHE_DIR, { recursive: true });
  const uncached = rows.filter((r) => !existsSync(cachePath(r, readFileSync(`eval/synthetic/images/${r.image}`))));

  if (MODE === 'estimate') {
    // ~258 tokens per image tile (1280×960 → ~4 tiles) + ~700 prompt tokens in; output + medium thinking ~1.5–3k.
    const inTok = uncached.length * (4 * 258 + 700), outLo = uncached.length * 1500, outHi = uncached.length * 3000;
    console.log(JSON.stringify({ model: MODEL, images_total: rows.length, uncached: uncached.length, est_input_tokens: inTok, est_output_tokens_range: [outLo, outHi] }, null, 2));
    return;
  }
  if (MODE === 'run' && uncached.length) {
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    for (const [i, r] of uncached.entries()) {
      const img = readFileSync(`eval/synthetic/images/${r.image}`);
      // Free-tier friendly: pace calls, back off on 503 (overloaded) and per-minute 429s, and stop
      // cleanly on the daily quota. Every response is cached, so a rerun resumes where it stopped.
      let quotaExhausted = false;
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await Promise.race([
            callGemini(ai, img),
            new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { status: 504 })), 120_000)),
          ]);
          writeFileSync(cachePath(r, img), JSON.stringify(res, null, 2));
          console.log(`[${i + 1}/${uncached.length}] ${r.image} ${res.latency_ms}ms`);
          break;
        } catch (e: any) {
          const msg = String(e?.message ?? '');
          if (e?.status === 429 && /PerDay|per day|daily/i.test(msg)) { quotaExhausted = true; break; }
          if (attempt >= 8) { console.error('failed', r.image, e?.status ?? msg.slice(0, 80)); break; }
          const wait = Math.min(60_000, 5000 * 2 ** (attempt - 1));
          console.log(`  retry ${attempt} for ${r.image} after ${e?.status ?? 'error'} (waiting ${wait / 1000}s)`);
          await new Promise((res) => setTimeout(res, wait));
        }
      }
      if (quotaExhausted) { console.log(`Daily quota reached after ${i} new responses; rerun later to resume (cached).`); break; }
      await new Promise((res) => setTimeout(res, Number(process.env.EVAL_PACE_MS ?? 6000)));
    }
  }

  // ---- Score ----
  type Rec = Row & { found: boolean; est?: InventoryItem; iou?: number; err?: Record<string, { abs: number; pct: number }>; conf?: number; sane?: boolean; vanTrue?: string | null; vanEst?: string | null };
  const recs: Rec[] = [];
  let usageIn = 0, usageOut = 0, parseFailures = 0;
  const base = getSmallStudioDemoItems();
  const recommend = (extra: InventoryItem) => evaluateAllVans(DEFAULT_VANS, [...base, extra]).recommendedVanId;
  const trueVanCache = new Map<string, string | null>();

  for (const r of rows) {
    const img = readFileSync(`eval/synthetic/images/${r.image}`);
    const p = cachePath(r, img);
    if (!existsSync(p)) continue;
    const cached = JSON.parse(readFileSync(p, 'utf8'));
    usageIn += cached.usage?.promptTokenCount ?? 0;
    usageOut += (cached.usage?.candidatesTokenCount ?? 0) + (cached.usage?.thoughtsTokenCount ?? 0);
    let raw: unknown[] = [];
    try { raw = JSON.parse(cached.text || '{}').items ?? []; } catch { parseFailures++; }
    const items = normalizeGeminiItems(Array.isArray(raw) ? raw : [], { id: 'eval', thumbnailUrl: '' });
    const m = matchTarget(items, r);
    if (!m) { recs.push({ ...r, found: false }); continue; }
    const e = m.item;
    const tLong = Math.max(r.true_w, r.true_d), tShort = Math.min(r.true_w, r.true_d);
    const eLong = Math.max(e.width_cm, e.depth_cm), eShort = Math.min(e.width_cm, e.depth_cm);
    const dim = (est: number, tru: number) => ({ abs: Math.abs(est - tru), pct: (Math.abs(est - tru) / tru) * 100, signedPct: ((est - tru) / tru) * 100 });
    const err = { length: dim(eLong, tLong), depth: dim(eShort, tShort), height: dim(e.height_cm, r.true_h) };

    const asItem = (w: number, d: number, h: number): InventoryItem => ({ ...e, id: 'eval-target', quantity: 1, width_cm: w, depth_cm: d, height_cm: h });
    if (!trueVanCache.has(r.model_id)) trueVanCache.set(r.model_id, recommend(asItem(r.true_w, r.true_d, r.true_h)));
    // Map the estimate onto the same axes as the truth (long side to the true long side).
    const estW = r.true_w >= r.true_d ? eLong : eShort, estD = r.true_w >= r.true_d ? eShort : eLong;
    recs.push({ ...r, found: true, est: e, iou: m.iou, err, conf: e.confidence, sane: validateItemSanity(e).isValid, vanTrue: trueVanCache.get(r.model_id)!, vanEst: recommend(asItem(estW, estD, e.height_cm)) });
  }

  const found = recs.filter((x) => x.found);
  if (!found.length) { console.log(`No cached responses yet (${rows.length} images, ${uncached.length} uncached). Run with --estimate, then --run.`); return; }
  const dims = ['length', 'depth', 'height'] as const;
  const meanAbs = (s: Rec[], d: typeof dims[number]) => mean(s.map((x) => x.err![d].abs));
  const meanPct = (s: Rec[], d: typeof dims[number]) => mean(s.map((x) => x.err![d].pct));
  const overallPct = (s: Rec[]) => mean(s.map((x) => mean(dims.map((d) => x.err![d].pct))));
  const byGroup = (key: (x: Rec) => string) => {
    const g: Record<string, Rec[]> = {};
    for (const x of found) (g[key(x)] ||= []).push(x);
    return Object.fromEntries(Object.entries(g).map(([k, s]) => [k, { n: s.length, mean_abs_pct_error: r1(overallPct(s)), ...Object.fromEntries(dims.map((d) => [`${d}_mae_cm`, r1(meanAbs(s, d))])) }]));
  };
  const priceOf = (id: string | null) => (id ? DEFAULT_VANS.find((v) => v.id === id)!.price_gbp : Infinity);
  const changed = found.filter((x) => x.vanEst !== x.vanTrue);
  const confErr = found.map((x) => mean(dims.map((d) => x.err![d].pct)));
  const confs = found.map((x) => x.conf!);

  const result = {
    label: 'SYNTHETIC benchmark: rendered CC0 Poly Haven 3D models with exact sizes, not real-world photos. Real-photo accuracy may be lower.',
    generated_by: 'scripts/measure_eval.ts', model: MODEL, prompt_sha256: createHash('sha256').update(PROMPT).digest('hex').slice(0, 16),
    images: rows.length, items: new Set(rows.map((r) => r.model_id)).size, scored_images: recs.length,
    detection: { target_found: found.length, target_missed: recs.length - found.length, json_parse_failures: parseFailures, median_box_iou: r3(median(found.map((x) => x.iou!))) },
    note_on_axes: 'Horizontal sizes are compared as longest side ("length") and shortest side ("depth"), because width vs depth depends on the viewing angle.',
    per_dimension: Object.fromEntries(dims.map((d) => [d, {
      mae_cm: bootCI(found, (x) => x.model_id, (s) => meanAbs(s, d)),
      mean_abs_pct_error: bootCI(found, (x) => x.model_id, (s) => meanPct(s, d)),
      median_signed_pct_error: r1(median(found.map((x) => (x.err![d] as any).signedPct))),
    }])),
    overall_mean_abs_pct_error: bootCI(found, (x) => x.model_id, overallPct),
    within_10pct_all_three_dims_pct: r1((found.filter((x) => dims.every((d) => x.err![d].pct <= 10)).length / found.length) * 100),
    by_item_type: byGroup((x) => x.item_type),
    by_camera: byGroup((x) => x.camera),
    by_lighting: byGroup((x) => x.lighting),
    confidence_vs_error: {
      spearman_rho: bootCI(found.map((x, i) => ({ x, i })), (o) => o.x.model_id, (s) => spearman(s.map((o) => confs[o.i]), s.map((o) => confErr[o.i]))),
      interpretation: 'Negative rho means higher confidence goes with lower error (confidence is informative).',
      high_conf_ge_0_8: { n: found.filter((x) => x.conf! >= 0.8).length, mean_abs_pct_error: r1(mean(found.filter((x) => x.conf! >= 0.8).map((x) => overallPct([x])))) },
      low_conf_lt_0_8: { n: found.filter((x) => x.conf! < 0.8).length, mean_abs_pct_error: r1(mean(found.filter((x) => x.conf! < 0.8).map((x) => overallPct([x])) || [NaN])) },
    },
    sanity_check_flagged_pct: r1((found.filter((x) => !x.sane).length / found.length) * 100),
    van_recommendation_change: {
      method: 'Add the item to the Small Studio demo move with its TRUE size and with Gemini\'s ESTIMATED size; compare the recommended van.',
      changed: changed.length, of: found.length, pct: bootCI(found, (x) => x.model_id, (s) => (s.filter((x) => x.vanEst !== x.vanTrue).length / s.length) * 100),
      bigger_van: changed.filter((x) => priceOf(x.vanEst!) > priceOf(x.vanTrue!)).length,
      smaller_van: changed.filter((x) => priceOf(x.vanEst!) < priceOf(x.vanTrue!)).length,
    },
    tokens: { input: usageIn, output_incl_thinking: usageOut },
    per_image: recs.map((x) => ({ image: x.image, model_id: x.model_id, found: x.found, est: x.est ? [x.est.width_cm, x.est.depth_cm, x.est.height_cm] : null, truth: [x.true_w, x.true_d, x.true_h], conf: x.conf ?? null, van_true: x.vanTrue ?? null, van_est: x.vanEst ?? null })),
  };
  // Round bootstrap outputs
  const tidy = (o: any): any => (o && typeof o === 'object' ? (Array.isArray(o) ? o.map(tidy) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, tidy(v)]))) : typeof o === 'number' ? Math.round(o * 1000) / 1000 : o);
  mkdirSync('eval/results', { recursive: true });
  writeFileSync('eval/results/measure.json', JSON.stringify(tidy(result), null, 2) + '\n');
  console.log(JSON.stringify(tidy({ ...result, per_image: undefined }), null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
