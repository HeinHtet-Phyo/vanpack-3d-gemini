import { describe, it, expect } from 'vitest';
import { auditPacking, verifySingleItem } from '../src/features/verifier';
import { TEST_VAN, place, inventoryFor } from './helpers';

const BOX = { w: 50, d: 50, h: 50 };

function audit(placed: ReturnType<typeof place>[], leftovers: ReturnType<typeof place>[] = []) {
  const proof = auditPacking(TEST_VAN, inventoryFor([...placed, ...leftovers]), placed, leftovers);
  const byId = Object.fromEntries(proof.checks.map((c) => [c.id, c]));
  return { proof, byId };
}

describe('verifier: a valid hand-made packing', () => {
  it('passes all 6 checks', () => {
    const { proof } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX),
      place('b', { x: 52, y: 0, z: 0 }, BOX), // exactly the 2 cm gap
      place('c', { x: 0, y: 50, z: 0 }, BOX), // stacked, 100% support
    ]);
    expect(proof.checks).toHaveLength(6);
    expect(proof.checks.every((c) => c.passed)).toBe(true);
    expect(proof.fitsAll).toBe(true);
  });
});

describe('check 01: inside the van', () => {
  it('fails when an item pokes out of the back of the van', () => {
    const { byId, proof } = audit([place('a', { x: 160, y: 0, z: 0 }, BOX)]); // 160 + 50 > 200
    expect(byId.boundaries.passed).toBe(false);
    expect(proof.fitsAll).toBe(false);
  });
  it('fails when an item is taller than the ceiling', () => {
    const { byId } = audit([place('a', { x: 0, y: 0, z: 0 }, { w: 50, d: 50, h: 151 })]);
    expect(byId.boundaries.passed).toBe(false);
  });
  it('fails on a negative coordinate', () => {
    const { byId } = audit([place('a', { x: 0, y: 0, z: -1 }, BOX)]);
    expect(byId.boundaries.passed).toBe(false);
  });
  it('passes an item exactly flush with the walls', () => {
    const { byId } = audit([place('a', { x: 150, y: 0, z: 100 }, BOX)]);
    expect(byId.boundaries.passed).toBe(true);
  });
});

describe('check 02: no overlaps (2 cm gap)', () => {
  it('fails when two items are only 1 cm apart', () => {
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX),
      place('b', { x: 51, y: 0, z: 0 }, BOX),
    ]);
    expect(byId.overlaps.passed).toBe(false);
  });
  it('fails when two items interpenetrate', () => {
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX),
      place('b', { x: 25, y: 0, z: 25 }, BOX),
    ]);
    expect(byId.overlaps.passed).toBe(false);
  });
  it('allows vertical contact (stacking needs no gap)', () => {
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX),
      place('b', { x: 0, y: 50, z: 0 }, BOX),
    ]);
    expect(byId.overlaps.passed).toBe(true);
  });
});

describe('check 03: stable support (>= 70%)', () => {
  it('fails an item with 60% of its base supported', () => {
    // b overhangs a by 20 cm along x: supported 30/50 = 60%
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX),
      place('b', { x: 20, y: 50, z: 0 }, BOX),
    ]);
    expect(byId.support.passed).toBe(false);
  });
  it('passes an item with exactly 70% supported', () => {
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX),
      place('b', { x: 15, y: 50, z: 0 }, BOX), // 35/50 = 70%
    ]);
    expect(byId.support.passed).toBe(true);
  });
  it('fails an item floating in mid-air', () => {
    const { byId } = audit([place('a', { x: 0, y: 30, z: 0 }, BOX)]);
    expect(byId.support.passed).toBe(false);
  });
  it('treats a non-stackable item below as zero support', () => {
    const { byId } = audit([
      place('sofa', { x: 0, y: 0, z: 0 }, BOX, { can_stack_on_top: false }),
      place('box', { x: 0, y: 50, z: 0 }, BOX),
    ]);
    expect(byId.support.passed).toBe(false);
  });
});

describe('check 04: legal payload', () => {
  it('fails when total weight exceeds the payload', () => {
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX, { weight_kg: 300 }),
      place('b', { x: 60, y: 0, z: 0 }, BOX, { weight_kg: 201 }),
    ]);
    expect(byId.payload.passed).toBe(false);
  });
  it('passes at exactly the payload limit', () => {
    const { byId } = audit([
      place('a', { x: 0, y: 0, z: 0 }, BOX, { weight_kg: 300 }),
      place('b', { x: 60, y: 0, z: 0 }, BOX, { weight_kg: 200 }),
    ]);
    expect(byId.payload.passed).toBe(true);
  });
});

describe('check 05: fragile items safe', () => {
  it('fails when an item sits on top of a fragile item', () => {
    const { byId } = audit([
      place('tv', { x: 0, y: 0, z: 0 }, BOX, { fragile: true }),
      place('box', { x: 0, y: 50, z: 0 }, BOX),
    ]);
    expect(byId.fragile.passed).toBe(false);
  });
  it('fails when an item overhangs a fragile item from higher up', () => {
    const { byId } = audit([
      place('tall', { x: 0, y: 0, z: 0 }, { w: 50, d: 50, h: 100 }),
      place('lamp', { x: 52, y: 0, z: 0 }, { w: 30, d: 50, h: 40 }, { fragile: true }),
      place('shelf', { x: 0, y: 100, z: 0 }, { w: 70, d: 50, h: 10 }), // 71% supported, hangs over the lamp
    ]);
    expect(byId.fragile.passed).toBe(false);
  });
  it('passes a fragile item with clear space above it', () => {
    const { byId } = audit([place('tv', { x: 0, y: 0, z: 0 }, BOX, { fragile: true })]);
    expect(byId.fragile.passed).toBe(true);
  });
});

describe('check 06: complete', () => {
  it('fails when a leftover has no reason', () => {
    const a = place('a', { x: 0, y: 0, z: 0 }, BOX);
    const lo = place('big', { x: 0, y: 0, z: 0 }, BOX, { isLeftover: true });
    const { byId } = audit([a], [lo]);
    expect(byId.completeness.passed).toBe(false);
    expect(byId.completeness.explanation).toMatch(/no plain-English reason/);
  });
  it('still fails the van when every leftover has a reason (it needs a second trip)', () => {
    const a = place('a', { x: 0, y: 0, z: 0 }, BOX);
    const lo = place('big', { x: 0, y: 0, z: 0 }, BOX, { isLeftover: true, leftoverReason: 'too long' });
    const { byId, proof } = audit([a], [lo]);
    expect(byId.completeness.passed).toBe(false);
    expect(byId.completeness.explanation).toMatch(/could not fit/);
    expect(proof.fitsAll).toBe(false);
  });
  it('fails when an inventory item is missing from the result', () => {
    const a = place('a', { x: 0, y: 0, z: 0 }, BOX);
    const inv = inventoryFor([a, place('lost', { x: 0, y: 0, z: 0 }, BOX)]);
    const proof = auditPacking(TEST_VAN, inv, [a], []);
    const c6 = proof.checks.find((c) => c.id === 'completeness')!;
    expect(c6.passed).toBe(false);
    expect(c6.explanation).toMatch(/1 missing/);
  });
  it('fails when the same item is placed twice', () => {
    const a = place('a', { x: 0, y: 0, z: 0 }, BOX);
    const a2 = { ...place('a', { x: 60, y: 0, z: 0 }, BOX) };
    const proof = auditPacking(TEST_VAN, inventoryFor([a]), [a, a2], []);
    expect(proof.checks.find((c) => c.id === 'completeness')!.explanation).toMatch(/1 duplicated/);
  });
});

describe('verifySingleItem (3D proof overlay)', () => {
  it('flags the overlapping item and passes a clean one', () => {
    const a = place('a', { x: 0, y: 0, z: 0 }, BOX);
    const b = place('b', { x: 10, y: 0, z: 0 }, BOX);
    const c = place('c', { x: 120, y: 0, z: 0 }, BOX);
    expect(verifySingleItem(b, TEST_VAN, [a, b, c]).noOverlap).toBe(false);
    expect(verifySingleItem(c, TEST_VAN, [a, b, c]).passed).toBe(true);
  });
});
