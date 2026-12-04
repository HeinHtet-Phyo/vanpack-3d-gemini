import { describe, it, expect } from 'vitest';
import { checkItemDoorFit, checkAllItemsDoorFit, DEFAULT_DOORWAY } from '../src/features/doorway';
import { makeItem } from './helpers';

describe('doorway: will it get through a 76 × 198 cm UK door?', () => {
  it('a single mattress passes on its side (20 × 190 cross-section)', () => {
    const r = checkItemDoorFit(makeItem({ width_cm: 90, depth_cm: 190, height_cm: 20 }), DEFAULT_DOORWAY);
    expect(r.fits).toBe(true);
    expect(r.smallestCrossSection).toEqual({ w: 20, h: 90 });
  });
  it('an 85 cm-deep sofa fails: every cross-section is at least 85 cm wide', () => {
    const r = checkItemDoorFit(makeItem({ width_cm: 150, depth_cm: 85, height_cm: 85 }), DEFAULT_DOORWAY);
    expect(r.fits).toBe(false);
    expect(r.marginCm).toBeLessThan(0);
  });
  it('a 225 cm wardrobe still passes end-on (60 × 100 face)', () => {
    const r = checkItemDoorFit(makeItem({ width_cm: 100, depth_cm: 60, height_cm: 225 }), DEFAULT_DOORWAY);
    expect(r.fits).toBe(true);
    expect(r.marginCm).toBe(16);
  });
  it('an item exactly the door size fits with 0 cm margin', () => {
    const r = checkItemDoorFit(makeItem({ width_cm: 76, depth_cm: 198, height_cm: 300 }), DEFAULT_DOORWAY);
    expect(r.fits).toBe(true);
    expect(r.marginCm).toBe(0);
  });
  it('a 1 cm-too-wide item fails', () => {
    const r = checkItemDoorFit(makeItem({ width_cm: 77, depth_cm: 199, height_cm: 300 }), DEFAULT_DOORWAY);
    expect(r.fits).toBe(false);
  });
  it('a wider front door (80 × 203) lets through what a 76 cm door blocks', () => {
    const chair = makeItem({ width_cm: 78, depth_cm: 90, height_cm: 100 });
    expect(checkItemDoorFit(chair, DEFAULT_DOORWAY).fits).toBe(false);
    expect(checkItemDoorFit(chair, { width_cm: 80, height_cm: 203 }).fits).toBe(true);
  });
  it('checks every item', () => {
    expect(checkAllItemsDoorFit([makeItem({ id: 'a' }), makeItem({ id: 'b' })], DEFAULT_DOORWAY).map((r) => r.itemId)).toEqual(['a', 'b']);
  });
});
