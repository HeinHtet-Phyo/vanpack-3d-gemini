# Assumptions and sources

Every real-world number VanPack 3D uses, where it comes from, and how sure it is.
**Rates checked 4 Dec 2026.** All values live in [`src/config/ukRates.ts`](../src/config/ukRates.ts)
(van data in [`src/features/vans.ts`](../src/features/vans.ts)) and are editable in the app under
**Details ▾**. Prices vary by company, date and location: the app is an estimate, and the results
screen says so.

Labels used below: **official** = a government or TfL figure; **typical** = a sensible middle of
several published UK prices (not one quote); **fitted** = measured by a script in this repo;
**assumption** = a judgement call, documented so it can be challenged.

---

## 1. Rates

| Rate | Before (hackathon) | Now | Kind | Source |
|---|---|---|---|---|
| Diesel | £1.45/L | **£1.90/L** | official | [DESNZ weekly road fuel prices](https://www.gov.uk/government/statistics/weekly-road-fuel-prices): 190.02p/L UK average, week of 30 Nov 2026 (198.58p on 2 Nov; peak 200.04p on 12 Oct) |
| Congestion Charge | £15/day | **£18/day** | official | [TfL](https://tfl.gov.uk/modes/driving/congestion-charge): £18 since 2 Jan 2026. Mon–Fri 07:00–18:00; Sat, Sun and bank holidays 12:00–18:00; no charge Christmas Day to the New Year bank holiday. **A weekend move still pays** if the van is in the zone 12:00–18:00 |
| ULEZ | not mentioned | **£12.50/day note** | official | [TfL ULEZ for vans](https://tfl.gov.uk/modes/driving/ultra-low-emission-zone/vans-minibuses-and-more): vans up to 3.5 t that don't meet the standard (diesel: Euro 6) pay £12.50/day. Most hire vans comply, so it is shown as a reminder (check the reg on TfL's checker), not added to the total |
| Excess waiver | £15/day | **£18/day** | typical | Enterprise van excess reduction capped at £18/day from 1 Mar 2026 ([Enterprise](https://www.enterprisecarclub.co.uk/gb/en/blog/Damage_Waiver.html)); Arnold Clark £20/day for vans; standalone policies from ~£9/day |
| Weekend surcharge | +15% | +15% | typical | Some independents add a flat fee (e.g. Sam's Van Hire +£10/day Fri–Sun, ≈15% of a £65 van); big firms price by date instead |
| Mover (labour only) | £30/h | **£35/h per mover** | typical | London man-and-van guides: 2 people + large van £75–£120/h, Zone 1 up to £120 ([vanthatsquick](https://vanthatsquick.co.uk/blog/how-much-does-man-and-van-cost-london/), [comparethemanandvan](https://www.comparethemanandvan.co.uk/advice/how-much-does-a-man-and-van-cost)); minus the van ≈ £35 per mover |
| Parking suspension | £40 | **£90 (1 bay, 1 day)** | typical | Borough fees vary widely: Westminster £51–£55/bay first day; Kensington & Chelsea £82/bay/day; Lambeth £57.55/bay/day + £98.83 admin; Tower Hamlets £90/bay/day + £200 application; Sutton and Islington free for many domestic removals ([summary](https://www.comparethemanandvan.co.uk/advice/moving-house-in-london/london-borough-parking-suspensions)). Check your council; notice is typically 10–14 working days |
| Moving box | £2 | **£2.50** | typical | Double-wall boxes ≈ £2.60–£3.40 each in packs (B&Q, Globe Packaging, Tesco marketplace); guide range £2–£4 ([Fantastic Services](https://www.fantasticservices.com/cost-guides/removals/moving-supplies/)) |
| Blankets and straps | £10 | £10 | assumption | Hire-desk add-on; no reliable published figure |
| Road factor | ×1.3 | **×1.21** | fitted | Section 4 |
| Driving speed | 18 mph everywhere | **DfT borough speeds** | official | Section 5 |

## 2. Van fleet

The packer treats the load space as a box, so for **panel vans the width is the width between the
wheel arches**. The wider maximum width only exists above the arches; using it would let the
packer put a mattress where an arch is. This is conservative. Box bodies (Lutons, trucks) have flat
floors and use their full width. Payloads vary by engine and spec, so the values are typical for
hire-fleet versions.

| Van | Before (L×W×H cm, kg, £/day) | Now (L×W×H cm, kg, £/day) | Load-size source |
|---|---|---|---|
| Micro: Citroën Berlingo M | 150×120×110, 500, £40 | **181×123×120, 750, £50** | [Vansdirect](https://www.vansdirect.co.uk/load-sizing-guide/citroen-berlingo-dimensions/) / Parkers: load length ~1,817 mm, ~1,230 mm between arches, 1,200–1,236 mm high, payload 642–982 kg |
| Small: Ford Transit Connect L2 | 180×150×120, 700, £50 ("Transit Connect SWB") | **215×122×126, 750, £60** | [Ford feature sheet](https://www.ford.co.uk/content/dam/guxeu/uk/documents/feature-pdfs/FT-Transit_Connect.pdf) + Vansdirect: L2 2,150–2,231 mm, 1,228 mm between arches, 1,263–1,269 mm high, payload ~593–876 kg |
| Medium: Ford Transit Custom L1 H1 | 255×175×140, 1000, £65 | **260×139×126, 1000, £70** | [Parkers 2023-on](https://parkers.co.uk/vans-pickups/ford/transit-custom/2024-dimensions): floor 2,602 mm, 1,392 mm between arches (1,777 max); Vansdirect L1 H1 height 1,267 mm |
| LWB Medium: Transit Custom L2 H2 | 300×175×170, 1100, £72 | **300×139×177, 1100, £80** | [Parkers](https://parkers.co.uk/vans-pickups/ford/transit-custom/2012-dimensions): L2 2,921 mm (2012–23), ~3,002 mm (2023-on), H2 1,778 mm |
| Large: Ford Transit L3 H3 | 340×178×190, 1300, £80 ("= Sprinter LWB") | **349×139×212, 1200, £95** | [Vanreviewer](https://vanreviewer.co.uk/ford/transit/dimensions/1801/) / Ford E-Transit sheet: 3,494–3,533 mm, 1,392 mm between arches, 2,125 mm high; payload ~1,239 kg |
| XLWB: Mercedes Sprinter L4 H2 | 430×178×190, 1200, £90 | **470×135×194, 1000, £105** | [Parkers](https://www.parkers.co.uk/vans-pickups/mercedes-benz/sprinter/2018-dimensions): extra-long high roof 4,800 mm (2013–18), ~4,700 mm (2018-on), 1,940 mm high; Vanguide ~1,350 mm between arches; L4 3.5 t payload ~1,038 kg |
| Luton with tail lift | 400×200×220, 1000, £95 | **391×202×216, 1000, £110** | [Alcove Van Hire](https://alcovanhire.co.uk/luton): 3,910×2,020×2,160 mm, 1,150 kg; Enterprise up to 19 m³, 789–1,000 kg (a tail lift reduces payload) |
| Low-floor Luton (was "Luton XL") | 450×210×230, 1000, £110 | **410×202×218, 1000, £115** | [Nationwide Hire low-loader](https://nationwidehireuk.co.uk/vans-for-hire/luton-low-loader): 4.10×2.02×2.18 m, 1,000 kg. A 4.5 m "Luton XL" on a car licence doesn't exist at 3.5 t, so it was renamed |
| 7.5 t box truck | 600×240×240, 2500, £160 | **600×235×225, 2500, £150** | [Nationwide Hire](https://www.nationwidehireuk.co.uk/trucks-for-hire/7-5-tonne-box-truck-with-tail-lift): 6.0×2.35×2.25 m, ~2,900 kg; price: Bury Van Hire £125/day + VAT. Needs C1 (or a pre-1997 car licence) |
| 18 t removal lorry | 750×245×260, 8000, £280 | **731×243×243, 9000, £300** | [Nationwide Hire 18 t](https://nationwidehireuk.co.uk/trucks-for-hire/18-tonne-curtainside-truck): 7.31×2.43×2.43 m, 9,000 kg. **Price on application**, so £300 is a rough placeholder; normally booked with a crew |

**Day rates** are typical self-drive prices from several UK sources rather than one quote: small vans
£55–£75 a day on average, +~£20 in London ([Fairview Hire](https://www.fairview-hire.co.uk/how-much-does-it-cost-to-hire-a-van-for-a-day-in-the-uk/)); Sam's Van
Hire medium from £49.99, Luton from £95 ([Sam's](https://www.samsvanhire.co.uk/van-hire/luton)); Luton Rentals small £99, medium £125, Luton £199
([Luton Rentals](https://lutonrentals.co.uk/prices/)); Provan Transit £87 for 1–6 days ([Provan](https://provanhire.co.uk/hire-vans-small-medium-large-luton-automatic-manual-diesel-electric/van-hire-prices/)).
Mileage limits, young-driver fees and deposits are not modelled.

**Demo story, honestly updated.** With the real sizes, the Small Studio demo (15 pieces, 1.9 m³) no
longer needs a Medium van: the **Micro van fails** (the 190 cm mattress and 195 cm bed frame are
longer than its 181 cm floor) and the **Small van (Transit Connect L2) fits everything**: £91 total
for the default SW7 2AZ → E2 8AA move. Tests, README and the e2e flow were updated.

## 3. Congestion Charge zone

The old check treated whole postcode districts (E1, N1, NW1, SE1, W1, SW1) as inside the zone. Most
of N1, NW1 and E1 are outside, and SE1 is only partly inside.

**Now:** the app takes the postcodes.io coordinates it already fetches and tests them against the
**official zone boundary**: TfL's `CC_Boundary_20211026` shapefile from
[roads.data.tfl.gov.uk](https://roads.data.tfl.gov.uk/) (boundaries folder), converted from British
National Grid to WGS84 with a 7-parameter Helmert transform (~5 m). It was cross-checked against
TfL's 2019 `ccz.json`: vertices agree within 2 m, and 0.09% of a 90,000-point grid disagreed (all
on the boundary line). Stored in [`src/data/congestionZone.ts`](../src/data/congestionZone.ts)
(1,153 points).

- **Licence:** TfL open data, used under TfL's Transport Data Service licence (based on the Open
  Government Licence v2.0). Attribution: *Powered by TfL Open Data. Contains OS data © Crown
  copyright and database rights.* The shapefile metadata says "no conditions apply to access and use".
- **Before coordinates arrive** (or if postcodes.io is down), a fallback uses districts: EC2, EC3,
  EC4 and WC2 count as inside, since they lie entirely within the zone. EC1, WC1, W1, SW1, SE1, E1,
  N1 and NW1 return **"maybe"** until the exact point is known.
- The user can always override the tick box, and the UI says "check TfL" (boundary roads are not
  charged, and a point near the line can go either way).
- **Tests** (postcodes.io centroids): inside WC2N 5DU, EC2V 7HH, SE1 7PB, WC1H 0AJ; outside N1 9GU,
  NW1 8NH, E1 4NS, SE16 4DG, SE1 6TH, SW7 2AZ; borderline NW1 2DB (British Library, north side of
  Euston Road: outside) vs WC1H 0AJ (just south: inside).

## 4. Distance: road factor calibration

Distance is still straight-line × a road factor (no routing service in the app), but the factor is
now **measured**. [`scripts/calibrate_road_factor.ts`](../scripts/calibrate_road_factor.ts) takes 30
UK postcode pairs (24 within London, 6 longer moves to Cambridge, Bristol, Oxford, Brighton,
Manchester and Reading). It gets driving distances from the public OSRM demo server (OpenStreetMap
data, one request per second, all responses cached in `eval/road_factor/osrm_cache.json`) and fits
the factor as the median road/straight ratio. Results:
[`eval/results/road_factor.json`](../eval/results/road_factor.json).

| Factor | Median abs error | p90 abs error | London only (median / p90) | Long moves (median / p90) |
|---|---|---|---|---|
| 1.3 (old) | 9.3% | 17.4% | 9.2% / 18.0% | 11.4% / 15.5% |
| **1.21 (fitted)** | **5.3%** | **13.3%** | 5.3% / 15.3% | 4.9% / 7.5% |

Median ratios: London 1.23, long moves 1.17. OSRM gives distance without traffic; the error is in
miles, not time. Routes © OpenStreetMap contributors (ODbL).

## 5. Driving speed

The old flat **18 mph** was too fast for central London. Speeds now come from **DfT table CGN0503d**,
"Average speed on local 'A' roads by local authority" (2025, accredited official statistics, updated
30 Sep 2026; [dataset](https://www.gov.uk/government/statistical-data-sets/average-speed-and-delay-on-local-a-roads-cgn05)).
Each end of the move uses its borough (postcodes.io `admin_district`); outside London it uses the
England average, 24.0 mph. The route speed is the **harmonic mean** of the two, because half the
distance is driven at each end's speed and times add, not speeds.

Examples (mph): City of London 7.7, Westminster 8.7, Camden 7.7, Islington 8.7, Southwark 9.5,
Lambeth 9.8, Hackney 11.2, Tower Hamlets 14.6, Brent 15.0, Croydon 14.4, Havering 24.9; Inner London
11.1, Outer London 17.5, Greater London 15.1. The demo route SW7 2AZ (Westminster) → E2 8AA (Hackney)
uses 9.8 mph.

Limitation: these are flow-weighted local A-road averages. Long motorway moves are slower in the
model than in reality, and side streets near the door are slower than A roads.

## 6. Cost logic

- **Hire days come only from total hours:** one hire day per 9 working hours of the job, rounded up.
  Previously each extra trip added 0.9 of a day's hire even when everything happened on one day.
  Now two trips on the same day cost one day's hire, and the extra trip shows up as fuel, time and
  movers' cost.
- **Trips come from the packer:** load what fits, re-pack the leftovers into an empty van, and repeat
  until everything is placed. Previously trips were `max(packer, volume ÷ 65% efficiency)`, but the
  packer itself filled only ~27–44%, so the "efficiency" was invented. Volume ÷ van volume is now shown
  only as a hint (a theoretical minimum). If an item is larger than the empty van, the van is marked
  "can't carry everything" rather than given a trip count.
- **Consequence (shown honestly in the app):** with friends helping, two trips in a cheaper van can
  now cost less cash than one trip in a bigger van, but take longer. With paid movers, the extra
  hours usually make the bigger van cheaper. Both cases are tested.

## 7. Loading-time assumptions

There is no published standard for minutes per item, so these are assumptions (editable in code, shown in the app):

| Assumption | Value |
|---|---|
| Box, suitcase, small misc item | 1.5 min per piece (each way) |
| Furniture / electronics | 5 min |
| Appliance or anything ≥ 40 kg | 8 min |
| Stairs without a lift | +25% per floor |
| Each extra trip | +20 min turnaround at each end |
| Van collection and return | +10 miles |
| Hire day | 9 working hours |

**Sanity check against UK removal guides.** These are self-load totals (loading + driving +
unloading) for the 50 benchmark moves, with a lift at both ends and the default 5.8-mile route, in
the recommended van (the 7.5 t truck if no car-licence van fits):

| Move | Modelled job length (min–median–max) | Published guides |
|---|---|---|
| Studio | 3.0 – 3.3 – 4.0 h | 3–5 h for a studio or 1-bed ([Fantastic Services](https://www.fantasticservices.com/cost-guides/removals/home-removals/)) |
| 1-bed | 4.5 – 5.0 – 5.2 h | 3–5 h (Fantastic Services); 4–7 h ([Sirelo](https://sirelo.co.uk/house-removals/removal-costs-uk/)) |
| 2-bed | 5.7 – 6.6 – 7.0 h | 5–7 h (Fantastic Services); 8–12 h for a 2-bed house (Sirelo) |
| 3-bed | 8.6 – 10.6 – 11.9 h | "most of a day" / 1 day |

Studio to 2-bed land inside the published ranges. 3-bed moves come out longer than a day, because
the model doesn't speed up for a professional crew of 3–4; the app then charges two hire days.

## 8. Benchmark moves: are they realistic?

The 50 seeded benchmark moves ([`scripts/moveGenerator.ts`](../scripts/moveGenerator.ts)) were
compared with published UK removal guides. Guides quote the **van space a move needs** (items plus
packing loss) for **fully furnished homes**: Sirelo ~12 m³ for a studio or 1-bed (10–15), 20 m³ for a
2-bed (18–25), 30 m³ for a 3-bed (28–35); Fantastic Services higher. The generator produces **net item
volume**. The first version was too light for studios and 1-beds (2.1 and 4.4 m³ median), so their
recipes gained an armchair, drawers, a wardrobe and more boxes:

| Move | Net item volume (min / median / max) | At ~60% packing efficiency ≈ van space | Guide (van space) |
|---|---|---|---|
| Studio | 2.2 / 3.2 / 4.6 m³ | ~5 m³ | 10–15 m³ (studio *or* 1-bed) |
| 1-bed | 5.6 / 6.8 / 7.6 m³ | ~11 m³ | 10–15 m³ |
| 2-bed | 9.1 / 11.4 / 13.0 m³ | ~19 m³ | 18–25 m³ |
| 3-bed | 15.3 / 18.1 / 20.2 m³ | ~30 m³ | 28–35 m³ |

The 1- to 3-bed moves are in line with the guides. Studios are lighter, on purpose: they model London
renters moving out of furnished studios (bed linen, desk, boxes), not a fully furnished home.

## 9. What is not modelled

Mileage allowances and per-mile charges, deposits, young-driver surcharges, fuel-tank top-up
policies, one-way drop fees, tolls (Dartford, Blackwall/Silvertown), red-route loading rules, time
of day (rush hour), and real routing.
