import { describe, it, expect } from 'vitest';
import {
  calculateRoadMilesFromLatLon,
  calculateVanTotalCost,
  congestionZoneFromPostcode,
  isInCongestionZone,
  outwardCode,
  formatDurationMinutes,
  DEFAULT_MOVE_CONFIG,
  MoveConfig,
} from '../src/features/costEngine';
import { verifyVanPacking } from '../src/features/verifier';
import { packVan } from '../src/features/packer';
import { DEFAULT_VANS } from '../src/features/vans';
import { getSmallStudioDemoItems } from '../src/data/demoMove';
import { UK_RATES, routeSpeedMph, speedForDistrict, LOADING_ASSUMPTIONS } from '../src/config/ukRates';
import { InventoryItem } from '../src/types';
import { makeItem } from './helpers';

const van = (id: string) => DEFAULT_VANS.find((v) => v.id === id)!;
const studio = getSmallStudioDemoItems();
const move = (o: Partial<MoveConfig> = {}): MoveConfig => ({
  ...DEFAULT_MOVE_CONFIG,
  distanceMiles: 10,
  drivingSpeedMph: 10,
  helpers: 'friends',
  needBlanketsAndStraps: false,
  isWeekend: false,
  inCongestionZone: false,
  ...o,
});
const cost = (vanId: string, o: Partial<MoveConfig> = {}, items: InventoryItem[] = studio) =>
  calculateVanTotalCost(van(vanId), verifyVanPacking(van(vanId), items), items, move(o));

/** 28 medium boxes: the Micro van takes 24 per load (2 trips), the Small van takes 30 (1 trip). */
const manyBoxes = [makeItem({ id: 'box', name: 'Medium Removal Box', category: 'Boxes', width_cm: 45, depth_cm: 35, height_cm: 35, weight_kg: 10, quantity: 28 })];

describe('distance: straight line × fitted road factor (1.21)', () => {
  it('uses the factor fitted against OSRM routes (eval/results/road_factor.json)', () => {
    expect(UK_RATES.roadFactor.value).toBe(1.21);
  });
  it('one degree of latitude ≈ 69.1 miles straight, 83.6 road miles', () => {
    const r = calculateRoadMilesFromLatLon(51, 0, 52, 0);
    expect(r.straightLineMiles).toBe(69.1);
    expect(r.roadMiles).toBe(83.6); // round(69.09 × 1.21, 1)
  });
  it('the same point is clamped to the 0.8 mile minimum', () => {
    expect(calculateRoadMilesFromLatLon(51.5, -0.1, 51.5, -0.1).roadMiles).toBe(0.8);
  });
  it('the demo route HA9 0WS → SE1 7PB is about 9–12 road miles', () => {
    const r = calculateRoadMilesFromLatLon(51.55669, -0.27964, 51.50197, -0.119);
    expect(r.roadMiles).toBeGreaterThan(9);
    expect(r.roadMiles).toBeLessThan(12);
  });
});

describe('rates are sourced and current', () => {
  it('defaults come from src/config/ukRates.ts', () => {
    expect(DEFAULT_MOVE_CONFIG.dieselPricePerLitreGbp).toBe(1.9); // DESNZ, w/c 30 Nov 2026
    expect(DEFAULT_MOVE_CONFIG.congestionChargePerDayGbp).toBe(18); // TfL since 2 Jan 2026
    expect(DEFAULT_MOVE_CONFIG.insurancePerDayGbp).toBe(UK_RATES.insurancePerDay.value);
  });
  it('every rate has a source and a checked date', () => {
    for (const r of Object.values(UK_RATES)) {
      expect(r.source.length).toBeGreaterThan(10);
      expect(r.checked).toMatch(/2026/);
    }
  });
  it('every van cites where its load size comes from', () => {
    for (const v of DEFAULT_VANS) {
      expect(v.specSource, v.id).toBeTruthy();
      expect(v.specUrl, v.id).toMatch(/^https:\/\//);
    }
  });
});

describe('fuel: miles ÷ mpg × 4.546 L × diesel price', () => {
  it('single trip: (1×2−1)×10 + 10 depot = 20 miles in the Small van', () => {
    const c = cost('small');
    expect(c.tripsNeeded).toBe(1);
    expect(c.drivingMiles).toBe(20);
    expect(c.fuelCostGbp).toBe(Math.round((20 / 45) * 4.546 * 1.9));
  });
  it('scales with the diesel price', () => {
    expect(cost('small', { dieselPricePerLitreGbp: 2.9 }).fuelCostGbp).toBe(Math.round((20 / 45) * 4.546 * 2.9));
  });
});

describe('hire: day rate × hire days, +surcharge at weekends', () => {
  it('weekday Small van = £60', () => {
    expect(cost('small').hireCostGbp).toBe(60);
  });
  it('weekend Small van = round(£60 × 1.15) = £69', () => {
    expect(cost('small', { isWeekend: true }).hireCostGbp).toBe(69);
  });
  it('hire days come only from total hours: a job over 9 hours needs 2 days', () => {
    const long = cost('small', { distanceMiles: 220, drivingSpeedMph: 24 });
    expect(long.totalHours).toBeGreaterThan(LOADING_ASSUMPTIONS.hoursPerHireDay);
    expect(long.daysNeeded).toBe(2);
    expect(long.hireCostGbp).toBe(120);
    expect(long.insuranceCostGbp).toBe(2 * UK_RATES.insurancePerDay.value);
  });
});

describe('trips are proven by the packer (not volume ÷ efficiency)', () => {
  const micro = cost('micro', {}, manyBoxes);
  it('28 boxes need exactly as many Micro van trips as re-packing the leftovers takes', () => {
    let trips = 1;
    let left = verifyVanPacking(van('micro'), manyBoxes).leftoverItems.length;
    let remaining = left;
    while (remaining > 0) {
      const again = packVan(van('micro'), [{ ...manyBoxes[0], id: 'again', quantity: remaining }]);
      remaining = again.leftoverItems.length;
      trips++;
    }
    expect(left).toBeGreaterThan(0);
    expect(micro.tripsNeeded).toBe(trips);
    expect(micro.hasOversizeItemThatNeverFits).toBe(false);
  });
  it('two trips on the same day cost ONE day of hire (regression: was +0.9 day per extra trip)', () => {
    expect(micro.tripsNeeded).toBe(2);
    expect(micro.daysNeeded).toBe(1);
    expect(micro.hireCostGbp).toBe(van('micro').price_gbp);
  });
  it('the extra trip costs driving miles and time instead: (2×2−1)×10 + 10 = 40 miles', () => {
    expect(micro.drivingMiles).toBe(40);
    const oneTrip = cost('small', {}, manyBoxes.map((b) => ({ ...b, quantity: 20 })));
    expect(micro.totalMinutes).toBeGreaterThan(oneTrip.totalMinutes);
  });
  it('total equals the sum of every receipt line', () => {
    expect(micro.receiptLines.reduce((s, l) => s + l.amountGbp, 0)).toBe(micro.totalCostGbp);
  });
  it('an item longer than the empty van is flagged: no number of trips can carry it', () => {
    const c = cost('micro'); // studio: the 190 cm mattress vs the Micro van's 181 cm floor
    expect(c.hasOversizeItemThatNeverFits).toBe(true);
    expect(c.tripFormulaExplanation).toMatch(/Cannot complete/);
  });
});

describe('cash vs time: with friends a 2nd trip can be cheaper; with paid movers it is not', () => {
  it('self-load: the cheaper van with 2 trips costs less cash than a bigger van in 1 trip', () => {
    const micro = cost('micro', {}, manyBoxes);
    const small = cost('small', {}, manyBoxes);
    expect(small.tripsNeeded).toBe(1);
    expect(micro.totalCostGbp).toBeLessThan(small.totalCostGbp);
    expect(micro.totalMinutes).toBeGreaterThan(small.totalMinutes);
  });
  it('paid movers: the extra hours outweigh the cheaper day rate', () => {
    const micro = cost('micro', { helpers: 'movers' }, manyBoxes);
    const small = cost('small', { helpers: 'movers' }, manyBoxes);
    expect(micro.totalCostGbp).toBeGreaterThan(small.totalCostGbp);
  });
});

describe('Congestion Charge: £18/day, real TfL boundary', () => {
  it('adds the daily charge only when ticked', () => {
    expect(cost('small').congestionCostGbp).toBe(0);
    expect(cost('small', { inCongestionZone: true }).congestionCostGbp).toBe(18);
  });
  // postcodes.io centroids, checked 4 Dec 2026
  it.each([
    ['WC2N 5DU (Trafalgar Square)', 51.50721, -0.12827, true],
    ['EC2V 7HH (City of London)', 51.51557, -0.09163, true],
    ['SE1 7PB (Waterloo, inside part of SE1)', 51.50197, -0.119, true],
    ['WC1H 0AJ (just south of Euston Road)', 51.52542, -0.13216, true],
    ['N1 9GU (King’s Cross, outside)', 51.53491, -0.12167, false],
    ['NW1 8NH (Camden Town, outside)', 51.5397, -0.14254, false],
    ['E1 4NS (Mile End, outside)', 51.52464, -0.04068, false],
    ['SE16 4DG (Bermondsey, outside)', 51.49397, -0.06191, false],
    ['SE1 6TH (Elephant & Castle side of SE1, outside)', 51.49285, -0.10012, false],
    ['NW1 2DB (British Library, north side of Euston Road: borderline, outside)', 51.52999, -0.12699, false],
    ['SW7 2AZ (demo origin)', 51.49933, -0.17918, false],
  ])('%s → inside=%s', (_label, lat, lon, expected) => {
    expect(isInCongestionZone(lat, lon)).toBe(expected);
  });

  it.each([
    ['EC2V 7HH', 'inside'],
    ['WC2N 5DU', 'inside'],
    ['EC4M 7AA', 'inside'],
    ['SE1 7PB', 'maybe'], // SE1 is cut by the boundary: wait for coordinates
    ['N1 9GU', 'maybe'],
    ['E1 6AN', 'maybe'],
    ['W1D 3QF', 'maybe'],
    ['HA9 0WS', 'outside'],
    ['E14 5AH', 'outside'], // Canary Wharf, not E1
    ['W10 5XL', 'outside'], // not W1
    ['SE17 1AA', 'outside'], // Walworth
    ['N19 5AA', 'outside'],
    ['', 'outside'],
  ])('postcode fallback %s → %s', (pc, expected) => {
    expect(congestionZoneFromPostcode(pc)).toBe(expected);
  });

  it('regression #3: "SE17PB" without a space is still outward code SE1', () => {
    expect(outwardCode('SE17PB')).toBe('SE1');
    expect(outwardCode('SE17 1AA')).toBe('SE17');
  });
});

describe('driving speed from DfT borough speeds', () => {
  it('uses each end’s borough and the harmonic mean for the route', () => {
    expect(speedForDistrict('Westminster')).toBe(8.7);
    expect(speedForDistrict('Hackney')).toBe(11.2);
    expect(routeSpeedMph(8.7, 11.2)).toBe(9.8);
    expect(DEFAULT_MOVE_CONFIG.drivingSpeedMph).toBe(9.8);
  });
  it('outside London uses the England average (24 mph)', () => {
    expect(speedForDistrict('Cambridge')).toBe(24);
  });
  it('driving time = miles ÷ speed', () => {
    const c = cost('small', { drivingSpeedMph: 10 });
    expect(c.drivingMinutes).toBe(Math.round((20 / 10) * 60));
  });
});

describe('movers and duration', () => {
  it('hired movers = 2 × hourly rate × job hours', () => {
    const c = cost('small', { helpers: 'movers' });
    expect(c.moversCostGbp).toBe(Math.round(2 * UK_RATES.moverHourly.value * c.totalHours));
  });
  it('stairs without a lift add 25% per floor to loading time', () => {
    const lift = cost('small', { fromFloor: 2, fromHasLift: true });
    const stairs = cost('small', { fromFloor: 2, fromHasLift: false });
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
