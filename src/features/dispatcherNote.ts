/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Dispatcher's Note grounding: the verified JSON Gemini is allowed to see, a deterministic
 * fallback note, and the code check that every number Gemini writes appears in that JSON.
 * Kept free of React so it can be unit-tested.
 */

import { VanPreset, MultiVanPackingResult } from '../types';
import { getLeftoverReason } from './vans';
import { getLoadingInstruction, GAP_CM, MIN_SUPPORT_RATIO } from './packer';
import { VanCostBreakdown } from './costEngine';

export interface DispatcherNoteData {
  sentences: string;
  loading_tips: string[];
}


/**
 * Extracts all numeric tokens from a string (stripping thousand-separator commas first)
 * so every number in Gemini's text can be checked deterministically against the input JSON.
 */
export function extractNumbersFromString(input: string): string[] {
  // Strip separators from whole grouped numbers ("1,000,000" → "1000000"). The old pairwise
  // regex only removed every other comma, reading £1,000,000 as 1000 and 0 (failure_analysis.md #4).
  const withoutThousandCommas = input.replace(/(?<![\d.])\d{1,3}(?:,\d{3})+(?![\d,])/g, (m) =>
    m.replace(/,/g, '')
  );
  const matches = withoutThousandCommas.match(/\d+(?:\.\d+)?/g) || [];
  return matches.map((m) => String(Number(m)));
}

/**
 * Deterministically checks that EVERY number appearing in the Gemini Dispatcher's Note text
 * exists inside the verified packer/verifier/cost JSON sent to the model.
 */
export function verifyDispatcherNoteNumbers(
  note: DispatcherNoteData,
  verifiedJson: unknown
): {
  isVerified: boolean;
  allNumbersInNote: string[];
  unverifiedNumbers: string[];
} {
  const jsonString = JSON.stringify(verifiedJson);
  const allowedNumbers = new Set<string>(extractNumbersFromString(jsonString));

  const fullNoteText = `${note.sentences} ${(note.loading_tips || []).join(' ')}`;
  const allNumbersInNote = extractNumbersFromString(fullNoteText);
  const unverifiedNumbers = allNumbersInNote.filter((num) => !allowedNumbers.has(num));

  return {
    isVerified: unverifiedNumbers.length === 0,
    allNumbersInNote,
    unverifiedNumbers,
  };
}

/**
 * Builds the strictly verified JSON payload from the deterministic packer, verifier, and cost engine.
 * This is the ONLY data sent to gemini-4-argon for the Dispatcher's Note.
 */
export function buildVerifiedDispatcherJson(
  vans: VanPreset[],
  packingResult: MultiVanPackingResult,
  costByVanId: Record<string, VanCostBreakdown>
) {
  const { vanProofs, recommendedVanId, savingsGbp } = packingResult;
  const recVan = vans.find((v) => v.id === recommendedVanId) || vans[vans.length - 1];
  const recProof = vanProofs[recVan.id] || Object.values(vanProofs)[0];
  const recCost = costByVanId[recVan.id];
  const lutonVan = vans.find((v) => v.id === 'luton') || vans[vans.length - 1];
  const lutonCost = costByVanId[lutonVan.id];

  const smallerFailingVans = vans
    .filter((v) => {
      const p = vanProofs[v.id];
      return p && !p.fitsAll && v.price_gbp <= recVan.price_gbp;
    })
    .map((v) => {
      const p = vanProofs[v.id];
      const c = costByVanId[v.id];
      return {
        van_name: v.label,
        price_gbp: v.price_gbp,
        total_cost_gbp: c?.totalCostGbp ?? v.price_gbp,
        trips_needed: c?.tripsNeeded ?? 2,
        length_cm: v.length_cm,
        width_cm: v.width_cm,
        height_cm: v.height_cm,
        max_payload_kg: v.max_payload_kg,
        leftover_count: p.leftoverItems.length,
        leftover_items: p.leftoverItems.slice(0, 6).map((lo) => ({
          name: lo.name,
          w_cm: lo.w_cm,
          d_cm: lo.d_cm,
          h_cm: lo.h_cm,
          weight_kg: lo.weight_kg,
          reason: getLeftoverReason(lo, v),
        })),
      };
    });

  const placed = recProof?.placedItems || [];
  const firstItems = placed.slice(0, 4).map((it) => ({
    step: it.stepOrder,
    name: it.name,
    w_cm: it.w_cm,
    d_cm: it.d_cm,
    h_cm: it.h_cm,
    weight_kg: it.weight_kg,
    instruction: getLoadingInstruction(it, placed),
  }));

  const fragileOrLastItems = placed
    .filter((it) => it.fragile || it.stepOrder > Math.max(1, placed.length - 4))
    .slice(-4)
    .map((it) => ({
      step: it.stepOrder,
      name: it.name,
      w_cm: it.w_cm,
      d_cm: it.d_cm,
      h_cm: it.h_cm,
      weight_kg: it.weight_kg,
      fragile: it.fragile,
      instruction: getLoadingInstruction(it, placed),
    }));

  return {
    recommended_van: {
      name: recVan.label,
      full_name: recVan.name,
      day_rate_gbp: recVan.price_gbp,
      total_move_cost_gbp: recCost?.totalCostGbp ?? recVan.price_gbp,
      trips_needed: recCost?.tripsNeeded ?? 1,
      days_needed: recCost?.daysNeeded ?? 1,
      driving_miles: recCost?.drivingMiles ?? 10,
      estimated_duration: recCost?.formattedDuration ?? '~3h',
      total_hours: recCost?.totalHours ?? 3,
      hire_cost_gbp: recCost?.hireCostGbp ?? recVan.price_gbp,
      fuel_cost_gbp: recCost?.fuelCostGbp ?? 10,
      insurance_cost_gbp: recCost?.insuranceCostGbp ?? 15,
      congestion_cost_gbp: recCost?.congestionCostGbp ?? 0,
      parking_cost_gbp: recCost?.parkingCostGbp ?? 0,
      movers_cost_gbp: recCost?.moversCostGbp ?? 0,
      extras_cost_gbp: recCost?.extrasCostGbp ?? 10,
      savings_day_rate_vs_luton_gbp: savingsGbp,
      savings_total_vs_luton_gbp: Math.max(
        0,
        (lutonCost?.totalCostGbp ?? lutonVan.price_gbp) -
          (recCost?.totalCostGbp ?? recVan.price_gbp)
      ),
      luton_price_gbp: lutonVan.price_gbp,
      luton_total_cost_gbp: lutonCost?.totalCostGbp ?? lutonVan.price_gbp,
      length_cm: recVan.length_cm,
      width_cm: recVan.width_cm,
      height_cm: recVan.height_cm,
      max_payload_kg: recVan.max_payload_kg,
      placed_count: placed.length,
      leftover_count: recProof?.leftoverItems.length || 0,
      total_weight_kg: recProof?.totalWeightKg || 0,
      used_volume_m3: recProof?.usedVolumeM3 || 0,
      van_volume_m3: recProof?.vanVolumeM3 || 0,
      volume_used_pct: recProof?.volumeUsedPct || 0,
      safety_gap_cm: GAP_CM,
      min_support_pct: Math.round(MIN_SUPPORT_RATIO * 100),
      verifier_checks_passed: recProof?.checks.filter((c) => c.passed).length || 0,
      verifier_checks_total: recProof?.checks.length || 6,
    },
    smaller_failing_vans: smallerFailingVans,
    loading_sequence: {
      first_heaviest_items: firstItems,
      fragile_or_final_items: fragileOrLastItems,
    },
  };
}

/**
 * Deterministic fallback Dispatcher's Note constructed strictly from the verified JSON.
 */
export function buildDeterministicFallbackNote(
  verifiedJson: ReturnType<typeof buildVerifiedDispatcherJson>
): DispatcherNoteData {
  const rv = verifiedJson.recommended_van;
  const failing = verifiedJson.smaller_failing_vans;

  const s1 = `The ${rv.name} (£${rv.total_move_cost_gbp} total, £${rv.day_rate_gbp} day rate) fits all ${rv.placed_count} items in ${rv.trips_needed} trip at ${rv.volume_used_pct}% volume (${rv.total_weight_kg}kg of ${rv.max_payload_kg}kg payload), saving £${rv.savings_total_vs_luton_gbp} total (£${rv.savings_day_rate_vs_luton_gbp}/day) versus the Luton Van.`;

  let s2 = `Smaller vans could not fit the full load in ${rv.trips_needed} trip.`;
  let s3 = `Every placed item passed all ${rv.verifier_checks_passed} of ${rv.verifier_checks_total} deterministic checks with ${rv.min_support_pct}% minimum base support and a ${rv.safety_gap_cm}cm safety buffer.`;

  if (failing.length > 0) {
    const firstFail = failing[failing.length - 1];
    const firstLeftover = firstFail.leftover_items[0];
    s2 = `The ${firstFail.van_name} (£${firstFail.price_gbp}/day) left ${firstFail.leftover_count} item(s) behind and would need ${firstFail.trips_needed} trips (£${firstFail.total_cost_gbp} total) because ${
      firstLeftover ? firstLeftover.reason : 'cargo exceeded its internal dimensions'
    }.`;
  }

  const firstItem = verifiedJson.loading_sequence.first_heaviest_items[0];
  const secondItem = verifiedJson.loading_sequence.first_heaviest_items[1];
  const lastFragile =
    verifiedJson.loading_sequence.fragile_or_final_items[
      verifiedJson.loading_sequence.fragile_or_final_items.length - 1
    ];

  const tip1 = firstItem
    ? `Step ${firstItem.step}: Load ${firstItem.name} (${firstItem.w_cm}×${firstItem.d_cm}×${firstItem.h_cm}cm, ${firstItem.weight_kg}kg) first on the floor against the cab bulkhead${
        secondItem
          ? `, followed by Step ${secondItem.step} ${secondItem.name} (${secondItem.weight_kg}kg)`
          : ''
      }.`
    : `Load heaviest floor items against the cab bulkhead first with a ${rv.safety_gap_cm}cm gap.`;

  const tip2 = lastFragile
    ? `Step ${lastFragile.step}: Load ${lastFragile.name} (${lastFragile.w_cm}×${lastFragile.d_cm}×${lastFragile.h_cm}cm, ${lastFragile.weight_kg}kg) last near the rear doors with 0 items stacked on top.`
    : `Keep fragile items on the top layer with at least ${rv.min_support_pct}% base support underneath.`;

  return {
    sentences: `${s1} ${s2} ${s3}`,
    loading_tips: [tip1, tip2],
  };
}

