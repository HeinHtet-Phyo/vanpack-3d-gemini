/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { InventoryItem, VanPreset, VerificationProof, PlacedItem } from '../types';
import { packVan } from './packer';
import { UK_RATES, LOADING_ASSUMPTIONS, speedForDistrict, routeSpeedMph } from '../config/ukRates';
import { CONGESTION_ZONE_RINGS } from '../data/congestionZone';

export type FloorLevel = 0 | 1 | 2 | 3; // 0 = Ground, 1 = 1st, 2 = 2nd, 3 = 3rd+
export type HelperOption = 'solo' | 'friends' | 'movers';

export interface MoveConfig {
  fromPostcode: string;
  toPostcode: string;
  distanceMiles: number;
  distanceSource: 'postcodes.io' | 'manual';
  isWeekend: boolean;
  fromFloor: FloorLevel;
  fromHasLift: boolean;
  toFloor: FloorLevel;
  toHasLift: boolean;
  helpers: HelperOption;
  inCongestionZone: boolean;
  congestionAutoSuggested: boolean;
  parkingSuspension: boolean;
  needBlanketsAndStraps: boolean;
  needBoxesCount: number;
  allowSpecialLicence: boolean;
  /** Average driving speed for this route (mph), from DfT borough speeds; editable. */
  drivingSpeedMph: number;
  /** Where drivingSpeedMph came from, shown on the receipt. */
  speedNote: string;
  // Editable rates in Details ▾
  dieselPricePerLitreGbp: number;
  weekendSurchargePct: number;
  insurancePerDayGbp: number;
  congestionChargePerDayGbp: number;
  parkingSuspensionFeeGbp: number;
  moverHourlyRateGbp: number;
  blanketsFlatFeeGbp: number;
  boxUnitPriceGbp: number;
}

export const DEFAULT_MOVE_CONFIG: MoveConfig = {
  fromPostcode: 'SW7 2AZ',
  toPostcode: 'E2 8AA',
  distanceMiles: 5.8, // SW7 2AZ → E2 8AA: 4.8 mi straight-line × 1.21
  distanceSource: 'postcodes.io',
  isWeekend: false,
  fromFloor: 1,
  fromHasLift: true,
  toFloor: 1,
  toHasLift: true,
  helpers: 'friends',
  inCongestionZone: false,
  congestionAutoSuggested: true,
  parkingSuspension: false,
  needBlanketsAndStraps: true,
  needBoxesCount: 0,
  allowSpecialLicence: false,
  // SW7 2AZ is in Westminster (8.7 mph) and E2 8AA in Hackney (11.2 mph): harmonic mean 9.8 mph.
  drivingSpeedMph: routeSpeedMph(speedForDistrict('Westminster'), speedForDistrict('Hackney')),
  speedNote: 'Westminster 8.7 mph → Hackney 11.2 mph (DfT 2025)',
  dieselPricePerLitreGbp: UK_RATES.diesel.value,
  weekendSurchargePct: UK_RATES.weekendSurchargePct.value,
  insurancePerDayGbp: UK_RATES.insurancePerDay.value,
  congestionChargePerDayGbp: UK_RATES.congestionCharge.value,
  parkingSuspensionFeeGbp: UK_RATES.parkingSuspension.value,
  moverHourlyRateGbp: UK_RATES.moverHourly.value,
  blanketsFlatFeeGbp: UK_RATES.blanketsAndStraps.value,
  boxUnitPriceGbp: UK_RATES.boxUnitPrice.value,
};

export interface CostReceiptLine {
  id: string;
  label: string;
  amountGbp: number;
  formulaText: string;
}

export interface VanCostBreakdown {
  vanId: string;
  vanLabel: string;
  vanName: string;
  dayRateGbp: number;
  mpg: number;
  fitsSingleTrip: boolean;
  hasOversizeItemThatNeverFits: boolean;
  oversizeReasons: string[];
  tripsNeeded: number;
  daysNeeded: number;
  drivingMiles: number;
  loadingMinutes: number;
  drivingMinutes: number;
  unloadingMinutes: number;
  totalMinutes: number;
  totalHours: number;
  formattedDuration: string;
  hireCostGbp: number;
  fuelCostGbp: number;
  insuranceCostGbp: number;
  congestionCostGbp: number;
  parkingCostGbp: number;
  moversCostGbp: number;
  extrasCostGbp: number;
  totalCostGbp: number;
  receiptLines: CostReceiptLine[];
  tripFormulaExplanation: string;
}

export type ZoneAnswer = 'inside' | 'maybe' | 'outside';

/**
 * Is a point inside the central London Congestion Charge zone? Even-odd ray casting against TfL's
 * published boundary (src/data/congestionZone.ts). Points exactly on a boundary road can go
 * either way; the boundary roads themselves are not charged, so the UI always says "check TfL".
 */
export function isInCongestionZone(lat: number, lon: number): boolean {
  let inside = false;
  for (const ring of CONGESTION_ZONE_RINGS) {
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = ring[2 * i], xi = ring[2 * i + 1], yj = ring[2 * j], xj = ring[2 * j + 1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Outward code of a UK postcode ("SE1 7PB" → "SE1", "SE17 1AA" → "SE17"). */
export function outwardCode(postcode: string): string {
  const clean = postcode.trim().toUpperCase().replace(/\s+/g, '');
  // The inward code is always the last 3 characters (digit + 2 letters). Matching the outward code
  // with a regex on the space-stripped string misread "SE1 7PB" as "SE17" (failure_analysis #3).
  if (/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(clean)) return clean.slice(0, -3);
  return clean.match(/^([A-Z]{1,2}\d[A-Z\d]?)/)?.[1] ?? clean;
}

/** Districts entirely inside the zone (the City of London and Covent Garden/Strand). */
const FULLY_INSIDE_PREFIXES = ['EC2', 'EC3', 'EC4', 'WC2'];
/** Districts the zone boundary cuts through: some addresses pay, some don't. */
const PARTLY_INSIDE_PREFIXES = ['EC1', 'WC1', 'W1', 'SW1', 'SE1', 'E1', 'N1', 'NW1'];

/**
 * Fallback before postcodes.io has returned coordinates (or when it is unreachable): only
 * districts fully inside the zone count as "inside"; districts the boundary cuts through are
 * "maybe" (the user is asked to check TfL). Once coordinates arrive, isInCongestionZone decides.
 */
export function congestionZoneFromPostcode(postcode: string): ZoneAnswer {
  const out = outwardCode(postcode);
  if (!out) return 'outside';
  const district = out.match(/^[A-Z]{1,2}\d+/)?.[0] ?? out; // "W1D" → "W1", "EC2V" → "EC2"
  if (FULLY_INSIDE_PREFIXES.includes(district)) return 'inside';
  if (PARTLY_INSIDE_PREFIXES.includes(district)) return 'maybe';
  return 'outside';
}

/**
 * Computes straight-line Haversine distance in miles between two lat/lon coordinates, multiplied
 * by the road factor (1.21, fitted against OSRM driving distances: eval/results/road_factor.json).
 */
export function calculateRoadMilesFromLatLon(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): { straightLineMiles: number; roadMiles: number } {
  const R_KM = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightKm = R_KM * c;
  const straightLineMiles = straightKm * 0.621371;
  const roadMiles = Math.max(0.8, Math.round(straightLineMiles * UK_RATES.roadFactor.value * 10) / 10);
  return {
    straightLineMiles: Math.round(straightLineMiles * 10) / 10,
    roadMiles,
  };
}

/**
 * Queries the free postcodes.io API for two postcodes and returns the estimated driving distance
 * (straight-line × road factor), whether each end is inside the Congestion Charge zone, and the
 * route's average speed from each end's borough (DfT).
 */
export async function lookupPostcodeDistanceMiles(
  fromPostcode: string,
  toPostcode: string
): Promise<{
  success: boolean;
  roadMiles?: number;
  straightLineMiles?: number;
  fromCoords?: { lat: number; lon: number };
  toCoords?: { lat: number; lon: number };
  fromDistrict?: string;
  toDistrict?: string;
  fromInZone?: boolean;
  toInZone?: boolean;
  speedMph?: number;
  speedNote?: string;
  error?: string;
}> {
  const cleanFrom = encodeURIComponent(fromPostcode.trim());
  const cleanTo = encodeURIComponent(toPostcode.trim());
  if (!cleanFrom || !cleanTo) {
    return { success: false, error: 'Enter both UK postcodes.' };
  }

  try {
    const [resFrom, resTo] = await Promise.all([
      fetch(`https://api.postcodes.io/postcodes/${cleanFrom}`),
      fetch(`https://api.postcodes.io/postcodes/${cleanTo}`),
    ]);

    if (!resFrom.ok || !resTo.ok) {
      return {
        success: false,
        error: 'Postcode not found on postcodes.io — you can type the miles below.',
      };
    }

    const dataFrom = await resFrom.json();
    const dataTo = await resTo.json();

    const lat1 = dataFrom?.result?.latitude;
    const lon1 = dataFrom?.result?.longitude;
    const lat2 = dataTo?.result?.latitude;
    const lon2 = dataTo?.result?.longitude;

    if (
      typeof lat1 !== 'number' ||
      typeof lon1 !== 'number' ||
      typeof lat2 !== 'number' ||
      typeof lon2 !== 'number'
    ) {
      return {
        success: false,
        error: 'Incomplete lat/long from postcodes.io — please enter miles manually.',
      };
    }

    const { straightLineMiles, roadMiles } = calculateRoadMilesFromLatLon(lat1, lon1, lat2, lon2);
    const fromDistrict: string | undefined = dataFrom?.result?.admin_district ?? undefined;
    const toDistrict: string | undefined = dataTo?.result?.admin_district ?? undefined;
    const fromMph = speedForDistrict(fromDistrict), toMph = speedForDistrict(toDistrict);
    return {
      success: true,
      roadMiles,
      straightLineMiles,
      fromCoords: { lat: lat1, lon: lon1 },
      toCoords: { lat: lat2, lon: lon2 },
      fromDistrict,
      toDistrict,
      fromInZone: isInCongestionZone(lat1, lon1),
      toInZone: isInCongestionZone(lat2, lon2),
      speedMph: routeSpeedMph(fromMph, toMph),
      speedNote: `${fromDistrict ?? 'unknown'} ${fromMph} mph → ${toDistrict ?? 'unknown'} ${toMph} mph (DfT 2025)`,
    };
  } catch {
    return {
      success: false,
      error: 'Could not reach postcodes.io — please type your distance in miles.',
    };
  }
}

/**
 * Converts leftover PlacedItems back into InventoryItems so the packer can re-run on leftovers
 * to confirm multi-trip count.
 */
function leftoversToInventoryItems(leftovers: PlacedItem[]): InventoryItem[] {
  return leftovers.map((p, idx) => ({
    id: `leftover-repack-${idx}-${p.instanceId}`,
    name: p.name,
    category: p.category,
    quantity: 1,
    width_cm: p.original_w_cm || p.w_cm,
    depth_cm: p.original_d_cm || p.d_cm,
    height_cm: p.original_h_cm || p.h_cm,
    weight_kg: p.weight_kg,
    fragile: p.fragile,
    can_stack_on_top: p.can_stack_on_top,
    can_rotate: true,
    confidence: 1,
    reasoning_short: 'Repacking leftover item for trip calculation',
  }));
}

/**
 * Formats minutes as "~Xh Ym" (e.g. "~4h 20m").
 */
export function formatDurationMinutes(totalMinutes: number): string {
  const rounded = Math.max(15, Math.round(totalMinutes / 5) * 5);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `~${mins}m`;
  if (mins === 0) return `~${hours}h`;
  return `~${hours}h ${mins}m`;
}

/**
 * Deterministically computes the exact total move cost for a specific van.
 * Every number and formula comes strictly from TypeScript code.
 */
export function calculateVanTotalCost(
  van: VanPreset,
  proof: VerificationProof,
  inventory: InventoryItem[],
  move: MoveConfig
): VanCostBreakdown {
  // 1. Trips: proven by the packer. Load what fits, re-pack the leftovers into an empty van, and
  // repeat until everything is placed. Volume alone is only a hint (a theoretical minimum).
  const totalCargoVolumeM3 = inventory.reduce(
    (sum, it) => sum + ((it.width_cm * it.depth_cm * it.height_cm) / 1_000_000) * it.quantity,
    0
  );
  const vanVolumeM3 = Math.max(0.1, (van.length_cm * van.width_cm * van.height_cm) / 1_000_000);
  const volumeHintTrips = Math.max(1, Math.ceil(totalCargoVolumeM3 / vanVolumeM3));

  let packerTrips = 1;
  let hasOversizeItemThatNeverFits = false;
  const oversizeReasons: string[] = [];

  if (!proof.fitsAll && proof.leftoverItems.length > 0) {
    let remainingLeftovers = [...proof.leftoverItems];
    while (remainingLeftovers.length > 0 && packerTrips < 30) {
      const repackResult = packVan(van, leftoversToInventoryItems(remainingLeftovers));
      if (repackResult.placedItems.length === 0) {
        // Remaining items are larger (or heavier) than the empty van: no number of trips helps.
        hasOversizeItemThatNeverFits = true;
        for (const unplaceable of remainingLeftovers.slice(0, 2)) {
          oversizeReasons.push(
            `${unplaceable.name} (${unplaceable.original_w_cm}×${unplaceable.original_d_cm}×${unplaceable.original_h_cm}cm) exceeds ${van.label} cargo bay (${van.length_cm}×${van.width_cm}×${van.height_cm}cm)`
          );
        }
        break;
      }
      packerTrips += 1;
      remainingLeftovers = repackResult.leftoverItems;
    }
  }

  const tripsNeeded = proof.fitsAll ? 1 : packerTrips;

  const tripFormulaExplanation = proof.fitsAll
    ? `1 trip (100% of items verified to fit inside ${van.label} in 1 load)`
    : hasOversizeItemThatNeverFits
      ? `Cannot complete in any number of trips: ${oversizeReasons[0] || 'an item is larger than the empty van'}`
      : `${tripsNeeded} trips, proven by re-packing the leftovers until everything is placed (volume alone would suggest ≥ ${volumeHintTrips}: ${totalCargoVolumeM3.toFixed(1)} m³ ÷ ${vanVolumeM3.toFixed(1)} m³, a theoretical minimum)`;

  // 2. Driving miles = (trips × 2 − 1) × move distance + 10 miles to collect and return the van
  const moveDistance = Math.max(0.5, Number(move.distanceMiles) || 5);
  const drivingMiles =
    Math.round(((tripsNeeded * 2 - 1) * moveDistance + LOADING_ASSUMPTIONS.depotMiles) * 10) / 10;

  // 3. Fuel = miles ÷ mpg × 4.546 litres × diesel price (DESNZ weekly average, editable)
  const mpg = van.mpg || 30;
  const litresUsed = (drivingMiles / mpg) * 4.546;
  const fuelCostGbp = Math.round(litresUsed * move.dieselPricePerLitreGbp);

  // 4. Labour time = loading + driving + unloading
  // Loading minutes = Σ per item (box 1.5 min, furniture 5 min, heavy appliance 8 min) × stairs factor (no lift: +25% per floor)
  let baseItemMinutes = 0;
  for (const item of inventory) {
    const qty = Math.max(1, item.quantity);
    let minsPerPiece = LOADING_ASSUMPTIONS.furnitureMinutes; // default furniture / electronics
    if (item.category === 'Boxes' || item.category === 'Luggage' || item.category === 'Misc') {
      minsPerPiece = LOADING_ASSUMPTIONS.boxMinutes;
    } else if (item.category === 'Appliances' || item.weight_kg >= LOADING_ASSUMPTIONS.heavyKg) {
      minsPerPiece = LOADING_ASSUMPTIONS.heavyMinutes;
    }
    baseItemMinutes += minsPerPiece * qty;
  }

  const k = LOADING_ASSUMPTIONS.stairsFactorPerFloor;
  const fromStairsFactor = move.fromHasLift ? 1 : 1 + k * move.fromFloor;
  const toStairsFactor = move.toHasLift ? 1 : 1 + k * move.toFloor;

  // Each extra trip beyond 1 adds turnaround time (re-securing the load) at pickup and drop-off
  const extraTripTurnaroundMins = (tripsNeeded - 1) * LOADING_ASSUMPTIONS.turnaroundMinutesPerExtraTrip;
  const loadingMinutes = Math.round(baseItemMinutes * fromStairsFactor + extraTripTurnaroundMins);
  const unloadingMinutes = Math.round(baseItemMinutes * toStairsFactor + extraTripTurnaroundMins);
  // Driving time at the route's average speed (DfT borough speeds, editable)
  const speedMph = Math.max(3, Number(move.drivingSpeedMph) || 15);
  const drivingMinutes = Math.round((drivingMiles / speedMph) * 60);

  const totalMinutes = loadingMinutes + drivingMinutes + unloadingMinutes;
  const totalHours = Math.round((totalMinutes / 60) * 100) / 100;
  const formattedDuration = formatDurationMinutes(totalMinutes);

  // 5. Hire = day rate × hire days × weekend surcharge. Hire days come only from the total job
  // time (one hire day per 9 working hours): two trips on the same day cost one day's hire, and
  // the extra trip shows up as fuel, time and movers' cost instead.
  const daysNeeded = Math.max(1, Math.ceil(totalHours / LOADING_ASSUMPTIONS.hoursPerHireDay));
  const weekendMultiplier = move.isWeekend ? 1 + move.weekendSurchargePct / 100 : 1;
  const hireCostGbp = Math.round(van.price_gbp * daysNeeded * weekendMultiplier);

  // 6. Insurance / excess waiver per hire day (editable)
  const insuranceCostGbp = Math.round(move.insurancePerDayGbp * daysNeeded);

  // 7. Congestion Charge per day in the zone, if ticked (TfL daily charge, editable)
  const congestionCostGbp = move.inCongestionZone
    ? Math.round(move.congestionChargePerDayGbp * daysNeeded)
    : 0;

  // 8. Parking: £0 or one council bay suspension (toggle; fees vary by borough)
  const parkingCostGbp = move.parkingSuspension ? Math.round(move.parkingSuspensionFeeGbp) : 0;

  // 9. Hired movers: 2 × hourly rate × job hours (if 'movers' selected)
  const moversCostGbp =
    move.helpers === 'movers'
      ? Math.round(2 * move.moverHourlyRateGbp * totalHours)
      : 0;

  // 10. Optional extras: blankets/straps flat fee, boxes per box
  const blanketsCost = move.needBlanketsAndStraps ? move.blanketsFlatFeeGbp : 0;
  const boxesCost = Math.max(0, Math.round(move.needBoxesCount)) * move.boxUnitPriceGbp;
  const extrasCostGbp = Math.round(blanketsCost + boxesCost);

  const totalCostGbp =
    hireCostGbp +
    fuelCostGbp +
    insuranceCostGbp +
    congestionCostGbp +
    parkingCostGbp +
    moversCostGbp +
    extrasCostGbp;

  const receiptLines: CostReceiptLine[] = [
    {
      id: 'hire',
      label: `Van hire (${van.label}, ${daysNeeded} day${daysNeeded > 1 ? 's' : ''}${
        tripsNeeded > 1 ? `, ${tripsNeeded} trips` : ''
      }${move.isWeekend ? ` +${move.weekendSurchargePct}% wknd` : ''})`,
      amountGbp: hireCostGbp,
      formulaText: `£${van.price_gbp}/day × ${daysNeeded} day(s) (${totalHours.toFixed(1)}h job ÷ ${LOADING_ASSUMPTIONS.hoursPerHireDay}h per hire day, rounded up)${
        move.isWeekend ? ` × ${(1 + move.weekendSurchargePct / 100).toFixed(2)} weekend` : ''
      } = £${hireCostGbp}`,
    },
    {
      id: 'fuel',
      label: `Diesel fuel (${drivingMiles} mi @ ${mpg} mpg)`,
      amountGbp: fuelCostGbp,
      formulaText: `(${tripsNeeded}×2−1)×${moveDistance}mi + ${LOADING_ASSUMPTIONS.depotMiles}mi depot = ${drivingMiles}mi ÷ ${mpg}mpg × 4.546L × £${move.dieselPricePerLitreGbp.toFixed(
        2
      )}/L = £${fuelCostGbp}`,
    },
    {
      id: 'insurance',
      label: `Insurance / excess waiver (${daysNeeded} day${daysNeeded > 1 ? 's' : ''})`,
      amountGbp: insuranceCostGbp,
      formulaText: `£${move.insurancePerDayGbp}/day × ${daysNeeded} day(s) = £${insuranceCostGbp}`,
    },
    {
      id: 'congestion',
      label: `London Congestion Charge (TfL £${move.congestionChargePerDayGbp}/day; check TfL)`,
      amountGbp: congestionCostGbp,
      formulaText: move.inCongestionZone
        ? `£${move.congestionChargePerDayGbp}/day × ${daysNeeded} day(s) = £${congestionCostGbp}`
        : `Not entering Congestion Charge zone = £0`,
    },
    {
      id: 'parking',
      label: `Council parking bay suspension`,
      amountGbp: parkingCostGbp,
      formulaText: move.parkingSuspension
        ? `Council bay suspension permit = £${parkingCostGbp}`
        : `Standard kerbs / driveway parking = £0`,
    },
    {
      id: 'movers',
      label:
        move.helpers === 'movers'
          ? `Hired 2 movers (${totalHours.toFixed(1)}h labour)`
          : `Helpers (${move.helpers === 'friends' ? 'You + friends' : 'Just you'})`,
      amountGbp: moversCostGbp,
      formulaText:
        move.helpers === 'movers'
          ? `2 movers × £${move.moverHourlyRateGbp}/hr × ${totalHours.toFixed(2)}h (${loadingMinutes}m load + ${drivingMinutes}m drive at ${speedMph} mph + ${unloadingMinutes}m unload) = £${moversCostGbp}`
          : `Self-load (${loadingMinutes}m load + ${drivingMinutes}m drive at ${speedMph} mph + ${unloadingMinutes}m unload = ${formattedDuration}) = £0`,
    },
    {
      id: 'extras',
      label: `Packing extras (${move.needBlanketsAndStraps ? 'blankets/straps' : 'no straps'}${
        move.needBoxesCount > 0 ? ` + ${move.needBoxesCount} boxes` : ''
      })`,
      amountGbp: extrasCostGbp,
      formulaText: `£${blanketsCost} blankets/straps + (${move.needBoxesCount} boxes × £${move.boxUnitPriceGbp}) = £${extrasCostGbp}`,
    },
  ];

  return {
    vanId: van.id,
    vanLabel: van.label,
    vanName: van.name,
    dayRateGbp: van.price_gbp,
    mpg,
    fitsSingleTrip: proof.fitsAll,
    hasOversizeItemThatNeverFits,
    oversizeReasons,
    tripsNeeded,
    daysNeeded,
    drivingMiles,
    loadingMinutes,
    drivingMinutes,
    unloadingMinutes,
    totalMinutes,
    totalHours,
    formattedDuration,
    hireCostGbp,
    fuelCostGbp,
    insuranceCostGbp,
    congestionCostGbp,
    parkingCostGbp,
    moversCostGbp,
    extrasCostGbp,
    totalCostGbp,
    receiptLines,
    tripFormulaExplanation,
  };
}
