/**
 * @license
 * SPDX-License-Identifier: MIT
 */

/**
 * Every real-world rate the app uses, in one place, each with a value, unit, source and the date
 * it was checked. All of them are defaults the user can edit in "Details ▾"; prices vary by
 * company, date and location. docs/assumptions.md explains how each value was chosen.
 */

export const RATES_CHECKED_DATE = '4 Dec 2026';

export interface SourcedRate {
  value: number;
  unit: string;
  label: string;
  /** "official" = a government or TfL figure; "typical" = a sensible middle of published UK ranges. */
  kind: 'official' | 'typical' | 'fitted' | 'assumption';
  source: string;
  url: string;
  checked: string;
  note?: string;
}

const C = RATES_CHECKED_DATE;

export const UK_RATES = {
  diesel: {
    value: 1.9,
    unit: '£/litre',
    label: 'Diesel (UK average pump price)',
    kind: 'official',
    source: 'DESNZ weekly road fuel prices: 190.02p/L, week of 30 Nov 2026',
    url: 'https://www.gov.uk/government/statistics/weekly-road-fuel-prices',
    checked: C,
  },
  congestionCharge: {
    value: 18,
    unit: '£/day',
    label: 'London Congestion Charge',
    kind: 'official',
    source: 'TfL: £18/day since 2 Jan 2026. Mon–Fri 07:00–18:00; Sat, Sun and bank holidays 12:00–18:00; no charge Christmas Day to New Year bank holiday',
    url: 'https://tfl.gov.uk/modes/driving/congestion-charge',
    checked: C,
    note: 'Weekend moves still pay if the van is in the zone between 12:00 and 18:00.',
  },
  ulezCharge: {
    value: 12.5,
    unit: '£/day',
    label: 'ULEZ (only for non-compliant vans up to 3.5 t)',
    kind: 'official',
    source: 'TfL ULEZ: £12.50/day for vans that do not meet the standard (diesel: Euro 6). Most hire vans are compliant; check the reg on TfL’s vehicle checker',
    url: 'https://tfl.gov.uk/modes/driving/ultra-low-emission-zone/vans-minibuses-and-more',
    checked: C,
    note: 'Not added to the total: shown as a reminder to check the hire van.',
  },
  insurancePerDay: {
    value: 18,
    unit: '£/day',
    label: 'Excess reduction / damage waiver',
    kind: 'typical',
    source: 'Enterprise van excess reduction capped at £18/day (from 1 Mar 2026); Arnold Clark £20/day for vans; standalone policies from ~£9/day',
    url: 'https://www.enterprisecarclub.co.uk/gb/en/blog/Damage_Waiver.html',
    checked: C,
  },
  weekendSurchargePct: {
    value: 15,
    unit: '%',
    label: 'Weekend hire surcharge',
    kind: 'typical',
    source: 'Some independents add a flat fee at weekends (e.g. Sam’s Van Hire +£10/day Fri–Sun, ~15% on a £65 van); many big firms charge by date instead',
    url: 'https://www.samsvanhire.co.uk/van-hire/luton',
    checked: C,
  },
  moverHourly: {
    value: 35,
    unit: '£/hour per mover',
    label: 'Hired mover (labour only)',
    kind: 'typical',
    source: 'London man-and-van guides: 2 men + large van £75–£120/hour (Zone 1 up to £120); labour-only per mover ≈ £35/hour',
    url: 'https://vanthatsquick.co.uk/blog/how-much-does-man-and-van-cost-london/',
    checked: C,
    note: 'Derived from 2-person man-and-van rates minus the van; check local quotes.',
  },
  parkingSuspension: {
    value: 90,
    unit: '£ (1 bay, 1 day)',
    label: 'Council parking bay suspension',
    kind: 'typical',
    source: 'Borough fees vary widely: Westminster £51–£55/bay first day; Kensington & Chelsea £82/bay/day; Lambeth £57.55/bay/day + £98.83 admin; Tower Hamlets £90/bay/day + £200 application; some boroughs free for domestic removals',
    url: 'https://www.comparethemanandvan.co.uk/advice/moving-house-in-london/london-borough-parking-suspensions',
    checked: C,
    note: 'Check your council: notice periods are typically 10–14 working days.',
  },
  boxUnitPrice: {
    value: 2.5,
    unit: '£/box',
    label: 'Double-wall moving box',
    kind: 'typical',
    source: 'UK retail double-wall boxes ≈ £2.60–£3.40 each in packs (B&Q, Globe Packaging, Tesco marketplace); market guide £2–£4',
    url: 'https://www.fantasticservices.com/cost-guides/removals/moving-supplies/',
    checked: C,
  },
  blanketsAndStraps: {
    value: 10,
    unit: '£ flat',
    label: 'Blankets and straps hire',
    kind: 'assumption',
    source: 'Assumption: typical hire-desk add-on; editable',
    url: '',
    checked: C,
  },
  roadFactor: {
    value: 1.21,
    unit: '× straight-line',
    label: 'Road distance factor',
    kind: 'fitted',
    source: 'Fitted on 30 UK postcode pairs against OSRM (OpenStreetMap) driving distances: median error 5.3%, p90 13.3% (was 9.3% / 17.4% with 1.3)',
    url: 'https://github.com/HeinHtet-Phyo/vanpack-3d-gemini/blob/main/eval/results/road_factor.json',
    checked: C,
  },
} satisfies Record<string, SourcedRate>;

/**
 * Average speed on local 'A' roads, 2025, by London borough (mph).
 * Source: DfT table CGN0503d "Average speed on local 'A' roads by local authority in England"
 * (accredited official statistics, updated 30 Sep 2026). Flow-weighted, all day.
 */
export const BOROUGH_SPEED_MPH: Record<string, number> = {
  Camden: 7.7,
  'City of London': 7.7,
  Hackney: 11.2,
  'Hammersmith and Fulham': 11.5,
  Haringey: 10.5,
  Islington: 8.7,
  'Kensington and Chelsea': 10.3,
  Lambeth: 9.8,
  Lewisham: 10.8,
  Newham: 18,
  Southwark: 9.5,
  'Tower Hamlets': 14.6,
  Wandsworth: 11.2,
  Westminster: 8.7,
  'Barking and Dagenham': 19.8,
  Barnet: 17.4,
  Bexley: 22.8,
  Brent: 15,
  Bromley: 18.2,
  Croydon: 14.4,
  Ealing: 16.3,
  Enfield: 16.2,
  Greenwich: 18.2,
  Harrow: 15.3,
  Havering: 24.9,
  Hillingdon: 23,
  Hounslow: 15.3,
  'Kingston upon Thames': 21.5,
  Merton: 13.4,
  Redbridge: 21.3,
  'Richmond upon Thames': 13.8,
  Sutton: 15.1,
  'Waltham Forest': 20,
};

export const SPEED_SOURCE = {
  label: "DfT CGN0503d: average speed on local 'A' roads by local authority, 2025",
  url: 'https://www.gov.uk/government/statistical-data-sets/average-speed-and-delay-on-local-a-roads-cgn05',
  checked: C,
  greaterLondonMph: 15.1,
  englandMph: 24.0,
};

/** Speed for one end of the move: its borough's figure, England's average outside London. */
export function speedForDistrict(adminDistrict: string | null | undefined): number {
  if (!adminDistrict) return SPEED_SOURCE.greaterLondonMph;
  return BOROUGH_SPEED_MPH[adminDistrict] ?? SPEED_SOURCE.englandMph;
}

/**
 * Average speed for the whole drive, assuming half the distance is driven at each end's speed:
 * the harmonic mean (time adds up, speeds don't).
 */
export function routeSpeedMph(fromMph: number, toMph: number): number {
  return Math.round((2 / (1 / fromMph + 1 / toMph)) * 10) / 10;
}

/**
 * Loading-time assumptions (minutes per piece, one trip, no stairs). Not published as a standard:
 * chosen so totals land inside typical UK removal job lengths (studio/1-bed 3–5 h, 2-bed 5–7 h,
 * 3-bed most of a day: Fantastic Services; Sirelo). See docs/assumptions.md for the check.
 */
export const LOADING_ASSUMPTIONS = {
  boxMinutes: 1.5,
  furnitureMinutes: 5,
  heavyMinutes: 8,
  heavyKg: 40,
  stairsFactorPerFloor: 0.25,
  turnaroundMinutesPerExtraTrip: 20,
  depotMiles: 10,
  hoursPerHireDay: 9,
};
