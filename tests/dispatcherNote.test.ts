import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  extractNumbersFromString,
  verifyDispatcherNoteNumbers,
  buildVerifiedDispatcherJson,
  buildDeterministicFallbackNote,
} from '../src/features/dispatcherNote';
import { evaluateAllVans } from '../src/features/verifier';
import { calculateVanTotalCost, DEFAULT_MOVE_CONFIG, VanCostBreakdown } from '../src/features/costEngine';
import { DEFAULT_VANS } from '../src/features/vans';
import { getSmallStudioDemoItems } from '../src/data/demoMove';
import { InventoryItem } from '../src/types';
import { inventoryArb } from './arbitraries';

function verifiedJsonFor(items: InventoryItem[]) {
  const result = evaluateAllVans(DEFAULT_VANS, items);
  const costs: Record<string, VanCostBreakdown> = {};
  for (const v of DEFAULT_VANS) costs[v.id] = calculateVanTotalCost(v, result.vanProofs[v.id], items, DEFAULT_MOVE_CONFIG);
  return buildVerifiedDispatcherJson(DEFAULT_VANS, result, costs);
}

describe('extractNumbersFromString', () => {
  it('normalises money, decimals and leading zeros', () => {
    expect(extractNumbersFromString('£1,250 and 2.50 and 07 and 4.546L')).toEqual(['1250', '2.5', '7', '4.546']);
  });
  it('reads multi-group thousands as one number (regression: failure_analysis.md #4)', () => {
    expect(extractNumbersFromString('a £1,000,000 van')).toEqual(['1000000']);
  });
  it('does not merge a list like "1,2" or "3, 500"', () => {
    expect(extractNumbersFromString('steps 1,2 and 3, 500')).toEqual(['1', '2', '3', '500']);
  });
});

describe('verifyDispatcherNoteNumbers', () => {
  const json = verifiedJsonFor(getSmallStudioDemoItems());
  const rv = json.recommended_van;

  it('passes a note whose numbers all come from the verified JSON', () => {
    const note = {
      sentences: `Book the ${rv.name} at £${rv.day_rate_gbp}/day; it uses ${rv.volume_used_pct}% of the space.`,
      loading_tips: [`Load ${rv.placed_count} items with a ${rv.safety_gap_cm}cm gap.`],
    };
    const r = verifyDispatcherNoteNumbers(note, json);
    expect(r.isVerified).toBe(true);
    expect(r.unverifiedNumbers).toEqual([]);
  });

  it('catches a wrong number', () => {
    const wrong = 987654;
    expect(JSON.stringify(json)).not.toContain(String(wrong));
    const note = { sentences: `Book the ${rv.name} for £${wrong}.`, loading_tips: [] };
    const r = verifyDispatcherNoteNumbers(note, json);
    expect(r.isVerified).toBe(false);
    expect(r.unverifiedNumbers).toEqual([String(wrong)]);
  });

  it('catches a number hidden in a loading tip', () => {
    const note = { sentences: 'Book it.', loading_tips: ['Fine.', 'Stack 987654 boxes.'] };
    expect(verifyDispatcherNoteNumbers(note, json).isVerified).toBe(false);
  });

  it('rejects "£60,000,000" even though 60 and 0 both appear in the JSON (regression #4)', () => {
    // The old parser split "£1,000,000" into 1000, 0, 0: each existed in the JSON, so it passed.
    const str = JSON.stringify(json);
    const rate = rv.day_rate_gbp;
    expect(str).toMatch(new RegExp(`:${rate}[,}]`));
    expect(str).toMatch(/:0[,}]/);
    const note = { sentences: `Book the ${rv.name} for £${rate},000,000.`, loading_tips: [] };
    expect(verifyDispatcherNoteNumbers(note, json).isVerified).toBe(false);
  });

  it('known limitation: a real number used in the wrong place still passes', () => {
    // The check proves every figure EXISTS in the verified data, not that it is used correctly.
    const note = { sentences: `The van costs £${rv.height_cm}.`, loading_tips: [] };
    expect(verifyDispatcherNoteNumbers(note, json).isVerified).toBe(true);
  });
});

describe('property: the code-written fallback note always passes the number check', () => {
  it('holds for random moves', () => {
    fc.assert(
      fc.property(inventoryArb.filter((inv) => inv.length > 0), (items) => {
        const json = verifiedJsonFor(items);
        const note = buildDeterministicFallbackNote(json);
        const r = verifyDispatcherNoteNumbers(note, json);
        expect(r.unverifiedNumbers).toEqual([]);
      }),
      { numRuns: Number(process.env.FC_RUNS_NOTE || 150) }
    );
  });
});
