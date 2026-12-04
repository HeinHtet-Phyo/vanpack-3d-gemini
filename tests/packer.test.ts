import { describe, it, expect } from 'vitest';
import {
  packVan,
  calculateBaseSupport,
  violatesStackingRules,
  getValidOrientations,
  canLieDown,
  orderInstances,
  expandAndSortInventory,
  packVanLegacy,
} from '../src/features/packer';
import { evaluateAllVans, verifyVanPacking } from '../src/features/verifier';
import { DEFAULT_VANS } from '../src/features/vans';
import { getSmallStudioDemoItems } from '../src/data/demoMove';
import { TEST_VAN, makeItem, place } from './helpers';

const van = (id: string) => DEFAULT_VANS.find((v) => v.id === id)!;

describe('packer: the demo move (Small Studio Flat Move)', () => {
  const items = getSmallStudioDemoItems();

  it('Micro van fails because the single mattress is 9 cm longer than its floor', () => {
    const proof = verifyVanPacking(van('micro'), items);
    expect(proof.fitsAll).toBe(false);
    const mattress = proof.leftoverItems.find((l) => l.name.includes('Mattress'))!;
    expect(mattress).toBeDefined();
    expect(mattress.leftoverReason).toBe(
      "Single Mattress (UK) 190cm is longer than the Micro Van's 181cm floor"
    );
  });

  it('Small van (Transit Connect L2) passes all 6 checks', () => {
    const proof = verifyVanPacking(van('small'), items);
    expect(proof.fitsAll).toBe(true);
    expect(proof.checks.every((c) => c.passed)).toBe(true);
    expect(proof.leftoverItems).toHaveLength(0);
  });

  it('recommends the Small van', () => {
    const result = evaluateAllVans(DEFAULT_VANS, items);
    expect(result.recommendedVanId).toBe('small');
    expect(result.savingsGbp).toBe(van('luton').price_gbp - van('small').price_gbp);
  });
});

describe('packer: rotation', () => {
  const narrowVan = { ...TEST_VAN, length_cm: 100, width_cm: 180, height_cm: 100 };
  const long = makeItem({ id: 'rail', width_cm: 170, depth_cm: 60, height_cm: 40, category: 'Misc' });

  it('turns an item 90° to fit when rotation is allowed', () => {
    const { placedItems, leftoverItems } = packVan(narrowVan, [long]);
    expect(leftoverItems).toHaveLength(0);
    expect(placedItems[0].w_cm).toBe(60);
    expect(placedItems[0].d_cm).toBe(170);
  });

  it('leaves it behind when rotation is not allowed', () => {
    const { placedItems, leftoverItems } = packVan(narrowVan, [{ ...long, can_rotate: false }]);
    expect(placedItems).toHaveLength(0);
    expect(leftoverItems).toHaveLength(1);
  });

  it('stands a mattress on edge but never tips a non-rotatable item', () => {
    const mattress = makeItem({ name: 'Mattress', category: 'Furniture', width_cm: 90, depth_cm: 190, height_cm: 20 });
    expect(getValidOrientations(mattress).some((o) => o.h === 90 || o.h === 190)).toBe(true);
    expect(getValidOrientations({ ...mattress, can_rotate: false })).toHaveLength(1);
  });
});

describe('packer: edge cases', () => {
  it('handles an empty inventory', () => {
    expect(packVan(TEST_VAN, [])).toEqual({ placedItems: [], leftoverItems: [] });
    const proof = verifyVanPacking(TEST_VAN, []);
    expect(proof.fitsAll).toBe(true);
    expect(proof.usedVolumeM3).toBe(0);
  });

  it('rejects a single item bigger than every van, with a reason', () => {
    const huge = makeItem({ id: 'huge', name: 'Grand Piano Crate', width_cm: 800, depth_cm: 300, height_cm: 300, can_rotate: true });
    const result = evaluateAllVans(DEFAULT_VANS, [huge], true);
    expect(result.recommendedVanId).toBeNull();
    for (const v of DEFAULT_VANS) {
      const proof = result.vanProofs[v.id];
      expect(proof.fitsAll).toBe(false);
      expect(proof.leftoverItems[0].leftoverReason).toMatch(/longer than|taller than/);
    }
  });

  it('leaves items behind once the payload is used up', () => {
    const heavy = makeItem({ id: 'safe', quantity: 3, weight_kg: 200 });
    const { placedItems, leftoverItems } = packVan(TEST_VAN, [heavy]); // 500 kg limit
    expect(placedItems).toHaveLength(2);
    expect(leftoverItems).toHaveLength(1);
    expect(leftoverItems[0].leftoverReason).toMatch(/payload/);
  });

  it('expands quantity into separate pieces', () => {
    const { placedItems } = packVan(TEST_VAN, [makeItem({ id: 'box', quantity: 5, width_cm: 30, depth_cm: 30, height_cm: 30 })]);
    expect(placedItems.map((p) => p.instanceId).sort()).toEqual(['box-1', 'box-2', 'box-3', 'box-4', 'box-5']);
  });

  it('never stacks anything on a fragile item', () => {
    const tv = makeItem({ id: 'tv', fragile: true, can_stack_on_top: false, width_cm: 190, depth_cm: 140, height_cm: 20, can_rotate: false });
    const boxes = makeItem({ id: 'box', quantity: 4, width_cm: 40, depth_cm: 40, height_cm: 40 });
    const proof = verifyVanPacking(TEST_VAN, [tv, boxes]);
    expect(proof.checks.find((c) => c.id === 'fragile')!.passed).toBe(true);
  });
});

describe('regression: failure_analysis.md #1 (support zeroed by an unrelated item)', () => {
  it('ignores a non-stackable item that is not underneath', () => {
    const base = place('base', { x: 0, y: 0, z: 0 }, { w: 50, d: 50, h: 50 });
    const far = place('sofa', { x: 120, y: 0, z: 0 }, { w: 50, d: 50, h: 50 }, { can_stack_on_top: false });
    expect(calculateBaseSupport(0, 50, 0, 50, 50, [base, far])).toBe(1);
  });
  it('still gives zero support when resting on a non-stackable item', () => {
    const sofa = place('sofa', { x: 0, y: 0, z: 0 }, { w: 50, d: 50, h: 50 }, { can_stack_on_top: false });
    expect(calculateBaseSupport(0, 50, 0, 50, 50, [sofa])).toBe(0);
  });
});

describe('regression: failure_analysis.md #2 (item slid under an overhang)', () => {
  // A shelf overhangs from x=0..50 at y=5; a small non-stackable box would fit under its edge.
  const shelf = place('shelf', { x: 0, y: 5, z: 0 }, { w: 50, d: 68, h: 5 });
  it('rejects a non-stackable item that the overhang would rest on', () => {
    expect(violatesStackingRules(0, 0, 53, 5, 5, 5, false, false, [shelf])).toBe(true);
  });
  it('rejects a fragile item with anything above it', () => {
    expect(violatesStackingRules(0, 0, 53, 5, 5, 5, true, true, [shelf])).toBe(true);
  });
  it('allows a stackable item there', () => {
    expect(violatesStackingRules(0, 0, 53, 5, 5, 5, false, true, [shelf])).toBe(false);
  });
  it('rejects placing anything above a fragile item, even from higher up', () => {
    const lamp = place('lamp', { x: 0, y: 0, z: 0 }, { w: 30, d: 30, h: 40 }, { fragile: true });
    expect(violatesStackingRules(0, 100, 0, 50, 50, 10, false, true, [lamp])).toBe(true);
  });
});

describe('packer: long items may lie down, upright-only items may not', () => {
  const lowVan = { ...TEST_VAN, length_cm: 200, width_cm: 150, height_cm: 120 };
  const lamp = makeItem({ id: 'lamp', name: 'Floor Lamp', category: 'Misc', width_cm: 30, depth_cm: 30, height_cm: 160, can_stack_on_top: false });
  const fridge = makeItem({ id: 'fridge', name: 'Fridge Freezer', category: 'Appliances', width_cm: 60, depth_cm: 65, height_cm: 160, weight_kg: 70, can_stack_on_top: false });

  it('a 160 cm floor lamp is laid down to fit a 120 cm-high van (the legacy packer could not)', () => {
    expect(canLieDown(lamp)).toBe(true);
    expect(packVan(lowVan, [lamp]).leftoverItems).toHaveLength(0);
    expect(packVanLegacy(lowVan, [lamp]).leftoverItems).toHaveLength(1);
  });
  it('a fridge freezer is never laid down, even if that would make it fit', () => {
    expect(canLieDown(fridge)).toBe(false);
    expect(getValidOrientations(fridge).every((o) => o.h === 160 || o.label.startsWith('Upright') === false)).toBe(true);
    expect(packVan(lowVan, [fridge]).leftoverItems).toHaveLength(1);
  });
  it('a TV is upright-only even though "frame" might match', () => {
    expect(canLieDown(makeItem({ name: '55" TV (in frame box)', category: 'Electronics' }))).toBe(false);
  });
});

describe('packer: floor-first order', () => {
  it('puts non-stackable and heavy items before boxes, fragile last', () => {
    const items = [
      makeItem({ id: 'box', name: 'Box', quantity: 2 }),
      makeItem({ id: 'vase', name: 'Vase', fragile: true }),
      makeItem({ id: 'sofa', name: 'Sofa', category: 'Furniture', width_cm: 180, depth_cm: 85, height_cm: 80, weight_kg: 45, can_stack_on_top: false }),
      makeItem({ id: 'washer', name: 'Washer', category: 'Appliances', width_cm: 60, depth_cm: 60, height_cm: 85, weight_kg: 70 }),
    ];
    const order = orderInstances(expandAndSortInventory(items), 'floor-first').map((i) => i.id);
    expect(order).toEqual(['sofa', 'washer', 'box', 'box', 'vase']);
  });
  it('recovers moves the legacy order fails: a sofa that boxes had carpeted the floor against', () => {
    // Found by search: the legacy order puts the 6 boxes on the floor first, leaving no 150×80 gap.
    const van = { ...TEST_VAN, length_cm: 160, width_cm: 120, height_cm: 100, max_payload_kg: 1000 };
    const items = [
      makeItem({ id: 'box', name: 'Box', width_cm: 45, depth_cm: 35, height_cm: 35, quantity: 6 }),
      makeItem({ id: 'sofa', name: 'Two-seat Sofa', category: 'Furniture', width_cm: 150, depth_cm: 80, height_cm: 75, weight_kg: 40, can_stack_on_top: false, can_rotate: false }),
    ];
    expect(packVanLegacy(van, items).leftoverItems.length).toBeGreaterThan(0);
    expect(packVan(van, items).leftoverItems).toHaveLength(0);
  });
});

