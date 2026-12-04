/**
 * Packer benchmark: 50 seeded random moves (studio → 3-bed) × 10 fleet vans.
 * Reports fit rate, volume utilisation, runtime and verifier pass rate for the VanPack packer
 * (multi-order, Dec 2026), the previous single-order VanPack packer ("legacy") and a simple
 * largest-first baseline. Run: npm run benchmark
 */
import { writeFileSync, mkdirSync } from 'fs';
import { performance } from 'perf_hooks';
import { DEFAULT_VANS } from '../src/features/vans';
import { packVan, packVanLegacy } from '../src/features/packer';
import { auditPacking } from '../src/features/verifier';
import { InventoryItem, VanPreset, PlacedItem } from '../src/types';
import { generateBenchmarkMoves } from './moveGenerator';
import { packVanBaseline } from './baselinePacker';

const SEED = 42;
const MOVES = generateBenchmarkMoves(SEED, 50);
type Packer = (van: VanPreset, items: InventoryItem[]) => { placedItems: PlacedItem[]; leftoverItems: PlacedItem[] };
const PACKERS: Record<string, Packer> = { vanpack: packVan, legacy: packVanLegacy, baseline: packVanBaseline };

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const r = (x: number, dp = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** dp) / 10 ** dp : null);
const vanVolume = (v: VanPreset) => v.length_cm * v.width_cm * v.height_cm;

type Run = { fits: boolean; checks1to5: boolean; accountingOk: boolean; utilisationPct: number; placedVolumeShare: number; ms: number };
const runs: Record<string, Record<string, Run[]>> = {};
const recommended: Record<string, (string | null)[]> = { vanpack: [], legacy: [], baseline: [] };
const recUtil: Record<string, number[]> = { vanpack: [], legacy: [], baseline: [] };

for (const [pname, pack] of Object.entries(PACKERS)) {
  runs[pname] = {};
  for (const van of DEFAULT_VANS) runs[pname][van.id] = [];
  for (const move of MOVES) {
    const totalVol = move.items.reduce((s, it) => s + it.width_cm * it.depth_cm * it.height_cm * it.quantity, 0);
    const fitting: VanPreset[] = [];
    for (const van of DEFAULT_VANS) {
      pack(van, move.items); // warm-up (JIT) so timings measure steady state
      const t0 = performance.now();
      const { placedItems, leftoverItems } = pack(van, move.items);
      const ms = performance.now() - t0;
      const proof = auditPacking(van, move.items, placedItems, leftoverItems);
      const placedVol = placedItems.reduce((s, p) => s + p.w_cm * p.d_cm * p.h_cm, 0);
      const c6 = proof.checks.find((c) => c.id === 'completeness')!;
      runs[pname][van.id].push({
        fits: proof.fitsAll,
        checks1to5: proof.checks.filter((c) => c.id !== 'completeness').every((c) => c.passed),
        accountingOk: !/accounting error/.test(c6.explanation),
        utilisationPct: (placedVol / vanVolume(van)) * 100,
        placedVolumeShare: totalVol > 0 ? placedVol / totalVol : 1,
        ms,
      });
      if (proof.fitsAll && !van.requiresSpecialLicence) fitting.push(van);
    }
    fitting.sort((a, b) => a.price_gbp - b.price_gbp);
    recommended[pname].push(fitting[0]?.id ?? null);
    if (fitting[0]) {
      const idx = MOVES.indexOf(move);
      recUtil[pname].push(runs[pname][fitting[0].id][idx].utilisationPct);
    }
  }
}

const perVan = DEFAULT_VANS.map((van) => {
  const row: Record<string, unknown> = {
    van: van.id, label: van.label,
    dims_cm: `${van.length_cm}×${van.width_cm}×${van.height_cm}`, volume_m3: r(vanVolume(van) / 1e6, 2),
  };
  for (const pname of Object.keys(PACKERS)) {
    const rs = runs[pname][van.id];
    const fitRuns = rs.filter((x) => x.fits);
    row[pname] = {
      fit_rate_pct: r((fitRuns.length / rs.length) * 100, 0),
      fits: fitRuns.length,
      utilisation_pct_when_fits: r(mean(fitRuns.map((x) => x.utilisationPct))),
      utilisation_pct_all: r(mean(rs.map((x) => x.utilisationPct))),
      share_of_move_volume_loaded_pct: r(mean(rs.map((x) => x.placedVolumeShare * 100))),
      runtime_ms_median: r(quantile(rs.map((x) => x.ms), 0.5), 2),
      runtime_ms_p95: r(quantile(rs.map((x) => x.ms), 0.95), 2),
      verifier_checks_1_to_5_pass_pct: r((rs.filter((x) => x.checks1to5).length / rs.length) * 100, 0),
      nothing_lost_or_duplicated_pct: r((rs.filter((x) => x.accountingOk).length / rs.length) * 100, 0),
    };
  }
  return row;
});

const priceOf = (id: string | null) => (id ? DEFAULT_VANS.find((v) => v.id === id)!.price_gbp : Infinity);
/** How VanPack's recommended car-licence van compares with another packer's, move by move. */
const compareWith = (other: string) => {
  let vanpackOnly = 0, cheaper = 0, sameVan = 0, neither = 0, otherCheaper = 0, otherOnly = 0;
  MOVES.forEach((_, i) => {
    const a = recommended.vanpack[i], b = recommended[other][i];
    if (!a && !b) neither++;
    else if (a && !b) vanpackOnly++;
    else if (!a && b) otherOnly++;
    else if (priceOf(a) < priceOf(b)) cheaper++;
    else if (priceOf(a) === priceOf(b)) sameVan++;
    else otherCheaper++;
  });
  return { vanpack_finds_a_van_other_does_not: vanpackOnly, both_find_vanpack_cheaper: cheaper, same_van: sameVan, neither_finds_a_van: neither, other_cheaper: otherCheaper, other_finds_a_van_vanpack_does_not: otherOnly };
};
const allRuns = (p: string) => Object.values(runs[p]).flat();
const sizes = ['studio', '1-bed', '2-bed', '3-bed'] as const;

const result = {
  generated_by: 'scripts/benchmark.ts',
  seed: SEED,
  moves: MOVES.length,
  moves_by_size: Object.fromEntries(sizes.map((s) => [s, MOVES.filter((m) => m.size === s).length])),
  pieces_per_move: {
    min: Math.min(...MOVES.map((m) => m.items.reduce((s, it) => s + it.quantity, 0))),
    median: quantile(MOVES.map((m) => m.items.reduce((s, it) => s + it.quantity, 0)), 0.5),
    max: Math.max(...MOVES.map((m) => m.items.reduce((s, it) => s + it.quantity, 0))),
  },
  vans: DEFAULT_VANS.length,
  packers: {
    vanpack: 'multi-order extreme-point packer (floor-first, legacy, volume, footprint orders; keeps the plan with the most volume placed; long items may lie down)',
    legacy: 'the previous VanPack packer: one fixed order (stackable first), no lying down of long items',
    baseline: 'largest-volume-first, no rotation, first valid extreme point; same gap/support/fragile/payload rules',
  },
  move_volume_m3_net: Object.fromEntries(sizes.map((s) => {
    const v = MOVES.filter((m) => m.size === s).map((m) => m.items.reduce((t, it) => t + it.width_cm * it.depth_cm * it.height_cm * it.quantity, 0) / 1e6);
    return [s, { min: r(Math.min(...v)), median: r(quantile(v, 0.5)), max: r(Math.max(...v)) }];
  })),
  node: process.version,
  summary: Object.fromEntries(
    Object.keys(PACKERS).map((p) => [p, {
      fit_rate_pct_all_vans: r((allRuns(p).filter((x) => x.fits).length / allRuns(p).length) * 100),
      runtime_ms_median: r(quantile(allRuns(p).map((x) => x.ms), 0.5), 2),
      runtime_ms_p95: r(quantile(allRuns(p).map((x) => x.ms), 0.95), 2),
      verifier_checks_1_to_5_pass_pct: r((allRuns(p).filter((x) => x.checks1to5).length / allRuns(p).length) * 100),
      utilisation_pct_in_recommended_van: { median: r(quantile(recUtil[p], 0.5)), min: r(Math.min(...recUtil[p])), max: r(Math.max(...recUtil[p])), n: recUtil[p].length },
      moves_with_no_fitting_car_licence_van: recommended[p].filter((x) => x === null).length,
      recommended_by_size: Object.fromEntries(sizes.map((s) => [s, Object.entries(
        recommended[p].filter((_, i) => MOVES[i].size === s).reduce<Record<string, number>>((acc, id) => {
          const k = id ?? 'none'; acc[k] = (acc[k] || 0) + 1; return acc;
        }, {}))])),
    }])
  ),
  recommendation_vs_legacy: compareWith('legacy'),
  recommendation_vs_baseline: compareWith('baseline'),
  per_van: perVan,
};

mkdirSync('eval/results', { recursive: true });
writeFileSync('eval/results/benchmark.json', JSON.stringify(result, null, 2) + '\n');

const lines = [
  `| Van | Size (cm) | Fit rate: VanPack (new) | VanPack (old) | Baseline | Utilisation when it fits (new) | Runtime median / p95 (new) | Checks 1–5 pass (all) |`,
  `|---|---|---|---|---|---|---|---|`,
  ...perVan.map((row: any) => {
    const v = row.vanpack, l = row.legacy, b = row.baseline;
    const allPass = [v, l, b].every((x: any) => x.verifier_checks_1_to_5_pass_pct === 100) ? '100%' : 'NO';
    return `| ${row.label} | ${row.dims_cm} | ${v.fit_rate_pct}% (${v.fits}/50) | ${l.fit_rate_pct}% (${l.fits}/50) | ${b.fit_rate_pct}% (${b.fits}/50) | ${v.utilisation_pct_when_fits ?? '–'}% | ${v.runtime_ms_median} / ${v.runtime_ms_p95} ms | ${allPass} |`;
  }),
];
writeFileSync('eval/results/benchmark.md', lines.join('\n') + '\n');
console.log(lines.join('\n'));
console.log('\nSummary:', JSON.stringify(result.summary, null, 1));
console.log('Recommendation vs legacy:', result.recommendation_vs_legacy);
console.log('Recommendation vs baseline:', result.recommendation_vs_baseline);
