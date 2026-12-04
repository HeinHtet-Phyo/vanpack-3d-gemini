import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { packVan, packVanLegacy, packVanWithOrder, PACK_ORDERS, expandInstanceIds } from '../src/features/packer';
import { auditPacking, verifyVanPacking } from '../src/features/verifier';
import { inventoryArb, vanArb } from './arbitraries';

const RUNS = Number(process.env.FC_RUNS || 500);

describe('property: the packer only produces packings the verifier accepts', () => {
  it('every placement passes checks 1–5, and nothing is lost or duplicated', () => {
    fc.assert(
      fc.property(vanArb, inventoryArb, (van, inventory) => {
        const { placedItems, leftoverItems } = packVan(van, inventory);
        const proof = auditPacking(van, inventory, placedItems, leftoverItems);
        const failed = proof.checks.filter((c) => !c.passed && c.id !== 'completeness');
        expect(failed.map((c) => `${c.id}: ${c.explanation}`)).toEqual([]);

        // Conservation: every physical piece appears exactly once.
        const expected = expandInstanceIds(inventory).sort();
        const actual = [...placedItems, ...leftoverItems].map((p) => p.instanceId).sort();
        expect(actual).toEqual(expected);

        // Every leftover explains itself.
        for (const lo of leftoverItems) expect(lo.leftoverReason).toBeTruthy();
      }),
      { numRuns: RUNS }
    );
  });

  it('a van reported as a pass has 0 leftovers and all pieces placed', () => {
    fc.assert(
      fc.property(vanArb, inventoryArb, (van, inventory) => {
        const proof = verifyVanPacking(van, inventory);
        if (proof.fitsAll) {
          expect(proof.leftoverItems).toHaveLength(0);
          expect(proof.placedItems).toHaveLength(expandInstanceIds(inventory).length);
          expect(proof.checks.every((c) => c.passed)).toBe(true);
        }
      }),
      { numRuns: RUNS }
    );
  });

  it('is deterministic: the same input gives the same plan', () => {
    fc.assert(
      fc.property(vanArb, inventoryArb, (van, inventory) => {
        expect(packVan(van, inventory)).toEqual(packVan(van, inventory));
      }),
      { numRuns: 100 }
    );
  });
});

describe('property: trying several orders never makes the packer worse', () => {
  const placedVolume = (r: ReturnType<typeof packVan>) => r.placedItems.reduce((t, p) => t + p.w_cm * p.d_cm * p.h_cm, 0);

  it('packVan places at least as much volume as the legacy single-order packer', () => {
    fc.assert(
      fc.property(vanArb, inventoryArb, (van, inventory) => {
        expect(placedVolume(packVan(van, inventory))).toBeGreaterThanOrEqual(placedVolume(packVanLegacy(van, inventory)) - 1e-6);
      }),
      { numRuns: Math.min(RUNS, 300) }
    );
  });

  it('every individual order also obeys all the rules (so the chosen plan always does)', () => {
    fc.assert(
      fc.property(vanArb, inventoryArb, fc.constantFrom(...PACK_ORDERS), (van, inventory, order) => {
        const { placedItems, leftoverItems } = packVanWithOrder(van, inventory, order);
        const proof = auditPacking(van, inventory, placedItems, leftoverItems);
        expect(proof.checks.filter((c) => !c.passed && c.id !== 'completeness').map((c) => c.id)).toEqual([]);
        expect([...placedItems, ...leftoverItems].map((p) => p.instanceId).sort()).toEqual(expandInstanceIds(inventory).sort());
      }),
      { numRuns: Math.min(RUNS, 300) }
    );
  });
});
