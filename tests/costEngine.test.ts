import { describe, it, expect } from 'vitest';
import {
  calculateRoadMilesFromLatLon,
  calculateVanTotalCost,
  isCentralLondonCongestionPostcode,
  formatDurationMinutes,
  DEFAULT_MOVE_CONFIG,
  MoveConfig,
} from '../src/features/costEngine';
import { verifyVanPacking } from '../src/features/verifier';
import { DEFAULT_VANS } from '../src/features/vans';
import { getSmallStudioDemoItems } from '../src/data/demoMove';

const van = (id: string) => DEFAULT_VANS.find((v) => v.id === id)!;
const items = getSmallStudioDemoItems();
const move = (o: Partial<MoveConfig> = {}): MoveConfig => ({
  ...DEFAULT_MOVE_CONFIG,
  distanceMiles: 10,
  helpers: 'friends',
  needBlanketsAndStraps: false,
  isWeekend: false,
  inCongestionZone: false,
  ...o,
});
const cost = (vanId: string, o: Partial<MoveConfig> = {}) =>
  calculateVanTotalCost(van(vanId), verifyVanPacking(van(vanId), items), items, move(o));

describe('distance: straight line × 1.3 road factor', () => {
  it('one degree of latitude ≈ 69.1 miles straight, 89.8 road miles', () => {
    const r = calculateRoadMilesFromLatLon(51, 0, 52, 0);
    expect(r.straightLineMiles).toBe(69.1);
    expect(r.roadMiles).toBe(89.8); // round(69.09 × 1.3, 1)
  });
  it('the same point is clamped to the 0.8 mile minimum', () => {
    expect(calculateRoadMilesFromLatLon(51.5, -0.1, 51.5, -0.1).roadMiles).toBe(0.8);
  });
  it('the demo route HA9 0WS → SE1 7PB is about 10 road miles', () => {
    // postcodes.io centroids for HA9 0WS (Wembley) and SE1 7PB (Waterloo)
    const r = calculateRoadMilesFromLatLon(51.5560, -0.2795, 51.5033, -0.1145);
    expect(r.roadMiles).toBeGreaterThan(9);
    expect(r.roadMiles).toBeLessThan(15);
  });
});

describe('fuel: miles ÷ mpg × 4.546 L × diesel price', () => {
  it('single trip: (1×2−1)×10 + 10 depot = 20 miles in the Medium van', () => {
    const c = cost('medium');
    expect(c.tripsNeeded).toBe(1);
    expect(c.drivingMiles).toBe(20);
    expect(c.fuelCostGbp).toBe(Math.round((20 / 35) * 4.546 * 1.45)); // £4
  });
  it('scales with the diesel price', () => {
    expect(cost('medium', { dieselPricePerLitreGbp: 2.9 }).fuelCostGbp).toBe(Math.round((20 / 35) * 4.546 * 2.9));
  });
});

describe('hire: day rate × units, +15% at weekends', () => {
  it('weekday Medium van = £65', () => {
    expect(cost('medium').hireCostGbp).toBe(65);
  });
  it('weekend Medium van = round(£65 × 1.15) = £75', () => {
    expect(cost('medium', { isWeekend: true }).hireCostGbp).toBe(75);
  });
});

describe('congestion charge', () => {
  it('adds £15/day only when the route enters the zone', () => {
    expect(cost('medium').congestionCostGbp).toBe(0);
    expect(cost('medium', { inCongestionZone: true }).congestionCostGbp).toBe(15);
  });
  it.each([
    ['SE1 7PB', true],
    ['EC1A 1BB', true],
    ['WC2N 5DU', true],
    ['W1D 3QF', true],
    ['HA9 0WS', false],
    ['E14 5AB', false], // Canary Wharf, not E1
    ['W10 5XL', false], // not W1
    ['SW19 5AE', false],
    ['', false],
    // regression: failure_analysis.md #3 (space-stripped parsing read SE1 7PB as SE17)
    ['SE17PB', true],
    ['E1 6AN', true],
    ['N1 9GU', true],
    ['NW1 6XE', true],
    ['SE17 1AA', false], // Walworth really is SE17, outside the zone
    ['N19 5AA', false],
    ['SE1', true], // outward code only
  ])('%s → %s', (pc, expected) => {
    expect(isCentralLondonCongestionPostcode(pc)).toBe(expected);
  });
});

describe('two trips', () => {
  const small = cost('small');
  it('the Small van needs 2 trips for the studio move', () => {
    expect(small.fitsSingleTrip).toBe(false);
    expect(small.tripsNeeded).toBe(2);
  });
  it('drives (2×2−1)×10 + 10 = 40 miles', () => {
    expect(small.drivingMiles).toBe(40);
  });
  it('hire = £50 × 1.9 units = £95', () => {
    expect(small.hireCostGbp).toBe(95);
  });
  it('total equals the sum of every receipt line', () => {
    expect(small.receiptLines.reduce((s, l) => s + l.amountGbp, 0)).toBe(small.totalCostGbp);
  });
});

describe('the key insight: a cheaper van can cost more in total', () => {
  it('Small (£50/day, 2 trips) costs more than Medium (£65/day, 1 trip)', () => {
    expect(van('small').price_gbp).toBeLessThan(van('medium').price_gbp);
    expect(cost('small').totalCostGbp).toBeGreaterThan(cost('medium').totalCostGbp);
  });
});

describe('movers and duration', () => {
  it('hired movers = 2 × £30/h × labour hours', () => {
    const c = cost('medium', { helpers: 'movers' });
    expect(c.moversCostGbp).toBe(Math.round(2 * 30 * c.totalHours));
  });
  it('stairs without a lift add 25% per floor to loading time', () => {
    const lift = cost('medium', { fromFloor: 2, fromHasLift: true });
    const stairs = cost('medium', { fromFloor: 2, fromHasLift: false });
    expect(stairs.loadingMinutes).toBeCloseTo(lift.loadingMinutes * 1.5, -1);
  });
  it.each([
    [0, '~15m'],
    [62, '~1h'],
    [263, '~4h 25m'],
  ])('formats %i minutes as %s', (m, s) => {
    expect(formatDurationMinutes(m)).toBe(s);
  });
});
