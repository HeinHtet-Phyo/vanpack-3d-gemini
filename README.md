<div align="center">

# 🚚 VanPack 3D

### 🏆 Top 5 of 40 teams, built solo
**Halloween at Imperial: Gemini Edition · Google DeepMind × Imperial College London · 31 October 2026**

[![CI](https://github.com/HeinHtet-Phyo/vanpack-3d-gemini/actions/workflows/ci.yml/badge.svg)](https://github.com/HeinHtet-Phyo/vanpack-3d-gemini/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-green)](LICENSE)
![Top 5 of 40](https://img.shields.io/badge/🏆_Top_5-of_40_teams-gold)
![Solo build](https://img.shields.io/badge/Team-Solo-blue)

### Which van do you need, and what will it really cost?

**Snap your stuff → Gemini measures it → code proves it fits → see it loaded in 3D.**

[🎬 Demo video (hackathon)](https://youtu.be/1lzJhFKEswg)

</div>

> 🏆 **Finished in the Top 5 out of 40 teams** at the Google DeepMind × Imperial College London Halloween hackathon (Track 2: Multimodal & Human-Centric AI), as a **solo builder** competing against teams of up to 4.

**At a glance:** 138 unit and property tests + a Playwright demo-flow check in CI · 5 real bugs found and fixed by those tests ([failure analysis](docs/failure_analysis.md)) · a packer benchmark against a baseline · a synthetic measurement-accuracy harness for Gemini · rate limits and a daily spend cap on the public Gemini proxy.

---

## 😩 The problem

Every year, millions of people in the UK move home, and in London people move flats more often than almost anywhere. They all face the same question:

> **"Which van do I need?"**

Most people guess by eye.
- **Too small** → a second trip: more time, more fuel, sometimes another hire day.
- **Too big** → paying for empty space.
- **Hidden costs** (fuel, insurance, congestion charge, helpers) are rarely added up until moving day.

No simple tool looks at *your* belongings and tells you, **with proof**, what fits and what it will cost.

## 💡 The solution

| Step | What happens | Who does it |
|---|---|---|
| **1. Your stuff** | Photograph your belongings, or load a demo move | You |
| **2. Measure** | Gemini identifies each item and estimates size, weight, fragility and confidence | 🤖 **Gemini proposes** |
| **3. Review** | Editable inventory. Low-confidence sizes are flagged, impossible sizes are blocked | 🧑 **You confirm** |
| **4. Pack & verify** | A 3D bin-packing engine tests every van size, then 6 independent checks verify each result | 🧮 **Code proves** |
| **5. Your move** | From/to postcodes, floors, helpers → a full, itemised cost | 🧮 Code |
| **6. Your answer** | "Book the Medium van": a 3D loading plan, a receipt and a checked summary | ✅ Decision |

### Core principle: **Gemini proposes · You confirm · Code proves**

Gemini does what it's best at: **seeing and explaining**. Every size the user confirms, and every fit, overlap, weight, distance and price, is **calculated and verified by deterministic code**, never guessed by the model.

---

## ✅ The six verifier checks

The verifier (`auditPacking` in `src/features/verifier.ts`) is a pure function: it checks any proposed packing, never re-packs, and is tested independently of the packer.

| # | Check | How it is tested |
|---|---|---|
| 01 | **Inside the van** | Every item's position + rotated size ≤ the van's internal dimensions |
| 02 | **No overlaps** | Pairwise axis-aligned bounding-box test with a 2 cm safety gap |
| 03 | **Stable support** | Every elevated item has ≥ 70% of its base resting on stackable, non-fragile items |
| 04 | **Legal payload** | Total weight ≤ the van's maximum payload |
| 05 | **Fragile items safe** | Nothing is placed anywhere above a fragile item |
| 06 | **Complete** | Every physical item is accounted for exactly once (nothing lost or duplicated), and every leftover has a plain-English reason. Any leftover means the van fails |

A van is only recommended when **all six checks pass**. Failing vans explain why, e.g. *"Single Mattress (UK) 190cm is longer than the Small Van's 180cm floor."*

---

## 🧪 Tests and verification

```bash
npm test           # 138 unit + property tests (Vitest), ~1 s
npm run test:e2e   # Playwright demo flow, desktop + iPhone 13
```

| Suite | Tests | What it covers |
|---|---|---|
| `verifier.test.ts` | 22 | Each of the 6 checks passing and failing on hand-made placements (outside the van, 1 cm gap, 60% vs 70% support, overweight, cargo above a fragile item, leftover without a reason, lost or duplicated items) |
| `packer.test.ts` | 17 | The demo move (Small fails: mattress 10 cm too long; Medium passes), rotation, empty input, an item bigger than every van, payload, regressions |
| `packer.property.test.ts` | 3 × 500 random moves | **Every placement the packer makes passes verifier checks 1–5, every piece appears exactly once, every leftover has a reason, and packing is deterministic** |
| `costEngine.test.ts` | 34 | 1.3 road factor, fuel formula, weekend +15%, congestion zone postcodes, two-trip totals, "the cheaper van costs more with two trips" |
| `detection.test.ts` | 27 | 5–300 cm / ≤ 200 kg sanity limits; malformed Gemini JSON is rejected without crashing |
| `doorway.test.ts` | 7 | Door cross-sections, exact-fit and 1 cm-too-wide edge cases |
| `dispatcherNote.test.ts` | 9 | Every number in Gemini's note must exist in the verified JSON; a wrong number is caught; the code-written fallback note always passes (property test) |
| `server.test.ts` | 19 | Rate limit (11th call → 429), daily cap (503), 413 body limit, image checks, timeouts, no leaked error text, demo mode |
| `e2e/demo.spec.ts` | 2 flows × 2 viewports | Studio demo → Medium van → £93 receipt → 3D load animation 0 → 15/15; postcodes → Congestion Charge |

**Bugs the tests found** (details, inputs and fixes in [docs/failure_analysis.md](docs/failure_analysis.md)):
1. Base support was zeroed by *any* non-stackable item at the same height anywhere in the van, so the verifier could reject a van that really fits *(property test)*.
2. The packer could slide a later item under an earlier item's overhang, putting cargo on a fragile or non-stackable item *(property test)*.
3. `SE1 7PB`, the README's own demo destination, was read as outward code `SE17`, so the Congestion Charge wasn't suggested *(unit test)*.
4. The Dispatcher's Note check read `£1,000,000` as `1000` and `0`, both present in the JSON, so a wildly wrong figure passed *(unit test)*.
5. On phones, the 3D loading animation scrolled the whole page by 238 px *(Playwright)*.

---

## 📦 Packer benchmark

`npm run benchmark` packs **50 seeded random UK moves** (studio to 3-bed, 13–87 pieces, median 33) into all 10 fleet vans and compares the packer with a **baseline**: largest-volume-first, no rotation, first valid position, with the *same* gap, support, fragile and payload rules. Results: [`eval/results/benchmark.json`](eval/results/benchmark.json).

| Van | Size (cm) | Fit rate: VanPack | Fit rate: baseline | Runtime median / p95 |
|---|---|---|---|---|
| Medium Van | 255×175×140 | 8% (4/50) | 6% (3/50) | 0.5 / 1.6 ms |
| LWB Medium | 300×175×170 | 18% (9/50) | 6% (3/50) | 1.2 / 3.4 ms |
| Large Van | 340×178×190 | 34% (17/50) | 6% (3/50) | 2.6 / 7.4 ms |
| Luton Van | 400×200×220 | 50% (25/50) | 14% (7/50) | 2.7 / 9.6 ms |
| Luton XL | 450×210×230 | 56% (28/50) | 22% (11/50) | 2.9 / 9.9 ms |
| 18t Lorry | 750×245×260 | 86% (43/50) | 56% (28/50) | 3.2 / 45.3 ms |

*Micro and Small vans fit none of the 50 moves with either packer. Full 10-van table in [`eval/results/benchmark.md`](eval/results/benchmark.md).*

- **Fit rate across all 500 move × van pairs:** VanPack 36.8%, baseline 17.2%. **Verifier checks 1–5 pass on 100% of both packers' plans.**
- **Recommendation:** VanPack finds a car-licence van that fits on 17 moves where the baseline finds none, and a cheaper one on 8 more. They tie on 3, and on 22 (mostly 2- and 3-bed moves) neither finds a car-licence van that fits everything. The baseline never picks a cheaper van.
- **Where the baseline is better:** speed. It is ~25× faster (median 0.04 ms vs 1.06 ms per van). Both are far below what a user would notice.
- **Honest weaknesses this exposed:**
  - **Low utilisation.** In the recommended van, the median volume used is **27%** (range 17–47%). Gaps, the 70% support rule and "nothing on fragile items" waste space, but so does the heuristic: the packer loads every stackable item first and always prefers the floor, so late non-stackable items (sofas, bikes) can find no floor space. On 7 three-bed moves even the 47.8 m³ lorry fails while less than half full (the moves are 17.6–20.8 m³).
  - **Orientation rules are name/category based.** Only furniture and boxes may be tipped on edge, so a 160 cm floor lamp can never lie down in a 140 cm-high van.

---

## 📏 Gemini measurement accuracy (synthetic benchmark)

> ⚠️ **Synthetic benchmark on rendered CC0 3D models with exact sizes, not real-world photos. Real-photo accuracy may be lower.**

How do you measure Gemini's size estimates without hundreds of tape-measured photos? Use 3D models whose true size is known exactly:

1. **29 CC0 furniture and household models from [Poly Haven](https://polyhaven.com/models)** (sofa, armchairs, chairs, tables, desks, shelves, cabinets, a bed frame, a TV, a stove, boxes, a mirror). Each model's bounding box matches Poly Haven's published real-world size to within 0.05%; a posed desk lamp that didn't match (50% off) was dropped. Sources and licences: [`eval/synthetic/sources.csv`](eval/synthetic/sources.csv).
2. **73 rendered "photos"** (`scripts/render_scenes.ts`, Three.js in headless Chromium): each item in a simple room next to a standard UK door (76 × 198 cm) as the scale reference, 2–3 views per item with different camera angles, lighting and rotation. True sizes in [`eval/synthetic/items.csv`](eval/synthetic/items.csv). AI-generated images were deliberately *not* used: an image generator doesn't respect sizes, so there would be no ground truth.
3. **The app's real detection request** (`scripts/measure_eval.ts`: same prompt, schema and model as `server.ts`, parsed by the app's `normalizeGeminiItems`). Responses are cached, so reruns are free.

**Status:** the harness is built and tested end to end; the Gemini run itself is next. No accuracy figures are claimed until it has run. Results will go to `eval/results/measure.json`: mean absolute error and % error per dimension, error by item type and camera angle, whether Gemini's confidence tracks its error, and how often a size error would change the van recommendation, all with bootstrap 95% CIs over items.

---

## 💷 The cost engine (all deterministic)

| Line | Formula |
|---|---|
| Distance | postcodes.io lat/long → straight-line miles × 1.3 road factor |
| Trips | 1 if everything fits; otherwise re-pack the leftovers |
| Fuel | miles ÷ mpg × 4.546 L × diesel price |
| Hire | day rate × days (+15% at weekends) |
| Insurance | per-day excess waiver |
| Congestion Charge | suggested if either postcode is in the central London zone |
| Labour | loading + driving + unloading time × helper rate |

Every rate is editable and labelled as an example. The key insight it surfaces: **a cheaper van can cost more in total if it needs two trips** (Small Studio demo: Small van £50/day but £125 in total over 2 trips, vs Medium £65/day and £93 in 1 trip).

## 🚪 Doorway check

`src/features/doorway.ts` checks whether each item can pass through a door: it tests the item's three faces (W×D, W×H, D×H) against the door's width and height (default 76 × 198 cm, editable in the UK Doorway Gauge) and reports the clearance margin. It treats items as rigid boxes carried straight through: it does not model tilting, diagonal fits or turning corners.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    A[📸 Photos] --> B[Server proxy<br/>key server-side · rate limit · daily cap]
    B --> C[Gemini<br/>vision → strict JSON]
    C --> D[Sanity checks in code<br/>5–300 cm · ≤ 200 kg]
    D --> E[🧑 Editable inventory]
    E --> F[3D bin-packing engine<br/>every van size]
    F --> G[Verifier<br/>6 checks]
    G --> H[Cost engine<br/>distance · fuel · hire · time]
    G --> I[🚚 Three.js 3D van<br/>step-by-step loading]
    H --> J[🧾 Your answer + receipt]
    J --> K[Gemini<br/>Dispatcher's Note]
    K --> L[Number check in code<br/>every figure must exist in the verified JSON]
    I --> M[🔊 Moving-day voice mode]
```

### Gemini models

| Model | Job | Why |
|---|---|---|
| `gemini-4-argon` | Detects items in photos and estimates real-world sizes using reference objects (doors ≈ 200 cm, UK mattress sizes, standard boxes) | Strong visual reasoning; returns structured JSON with confidence and reasoning |
| `gemini-4-argon` | Writes the Dispatcher's Note | Clear explanation, built only from verified numbers, then checked by code. If Gemini is unavailable, a code template is used and labelled "written by code" |
| Gemini text-to-speech | Moving-day voice mode, multiple languages | Hands-free guidance while loading; browser speech as a fallback |

### Tech stack
React · TypeScript · Vite · Three.js · Express (server-side Gemini proxy) · `@google/genai` · postcodes.io · Vitest + fast-check · Playwright · Docker · GitHub Actions. The original hackathon build was made with **Google AI Studio Build**.

---

## 🔒 Safety (public deploy)

- **API key stays server-side.** The browser only talks to `/api/gemini/*` on the same server.
- **Per-IP rate limit:** 10 Gemini requests per minute (`RATE_LIMIT_PER_MIN`), using `X-Forwarded-For` behind Render's proxy; the 11th gets `429` with `Retry-After`.
- **Daily spend cap:** `DAILY_GEMINI_CALLS` (100 on the live demo) across all users, reset at UTC midnight; then a friendly `503` while demo moves, packing, 3D and costs keep working.
- **Input limits:** 8 MB request body (`413` with a clear message), at most 6 photos, JPEG/PNG/WebP only, ≤ 5 MB each; voice languages whitelisted.
- **Timeouts:** every Gemini call is capped at 45 s (`GEMINI_TIMEOUT_MS`) → `504`.
- **No leaked internals:** clients get a short message and a reference id, never raw error text; prompts and model output are not returned or logged to the browser console in production.
- `/health` endpoint; Docker image runs as a non-root user.

Limits are kept in memory, which suits the single free Render instance; several instances would need a shared store (e.g. Redis).

## ⚠️ Limitations

- **Distance is an estimate:** straight-line distance × 1.3, not a routed driving distance.
- **Prices are examples:** van rates, diesel, insurance and the Congestion Charge are editable defaults, not live quotes.
- **Bin-packing is heuristic, not optimal:** a valid plan is *verified*, but a van marked "doesn't fit" might fit with a better arrangement (see the benchmark weaknesses above).
- **Gemini's sizes need confirming:** the review step exists because estimates can be wrong; the synthetic benchmark above measures how wrong on clean renders, and real photos are likely harder.
- **The note check proves numbers exist, not that they are used correctly:** "the van costs £140" passes if 140 appears anywhere in the verified data (e.g. a height). Documented as a test.
- **Doorway check** ignores tilting and turning corners; there are no stairwell or lift checks yet.

---

## 🎨 Design

Styled as a **removal company's paperwork**: warm paper, kraft-cardboard panels, stencil headings, hi-vis yellow actions and rubber-stamp verification. The 3D view shows a real panel van in cutaway with open rear doors and plywood-lined walls, loaded with recognisable items (taped boxes, a mattress, a sofa, a fridge-freezer, a blanket-wrapped TV). Items that don't fit are left on the pavement, marked **LEFT BEHIND** 👻.

| Desktop | iPhone 13 |
|---|---|
| ![Answer and 3D van on desktop](docs/screenshots/desktop-4-3d-van.png) | ![Answer on iPhone 13](docs/screenshots/iphone-13-2-answer.png) |

---

## 🧪 Try it

1. Click **Try a demo move → Studio Move**.
2. The **Small van ❌** (the mattress is 10 cm too long), the **Medium van ✅** (all 6 checks pass).
3. In the 3D view, press **Reset to pavement**, then **▶ Play loading**.
4. Go to **2 Your move**, enter **HA9 0WS → SE1 7PB** and see the Congestion Charge suggested and the full itemised cost.
5. Result: **book the Medium van**, cheaper overall than two trips in a Small van.

Or just press **▶ Judge tour (60s)**.

---

## 🚀 Run locally

**Requirements:** Node.js 22+. A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) is optional.

```bash
git clone https://github.com/HeinHtet-Phyo/vanpack-3d-gemini.git
cd vanpack-3d-gemini
npm install
cp .env.example .env      # add GEMINI_API_KEY to enable photo measuring
npm run dev               # http://localhost:3000
```

> 🔒 `.env` is in `.gitignore`. Never commit API keys.
> No key? Demo moves, packing, verification, the cost engine and 3D all work without Gemini.

Other commands: `npm test` · `npm run test:e2e` · `npm run lint` (typecheck) · `npm run benchmark` · `npm run build && npm start` (production).

### Deploy

`Dockerfile` (multi-stage, `node:22-slim`, non-root) and `render.yaml` (Render free plan). Under `docker run --memory=512m` the server is healthy in 0.8 s and uses 86 MiB idle, 99 MiB after a request burst ([`eval/results/memory.json`](eval/results/memory.json)).

---

## 🔭 What's next

- Better packing: score positions by stack height rather than always filling the floor first, and try several orderings
- Stairwell, lift and corridor-turn checks: "will it even get out of the flat?"
- Real-photo accuracy test set with tape-measured ground truth
- Live van-hire prices and booking, always with user confirmation
- Real-time camera scanning and Gemini Live voice guidance on moving day
- House-share mode: shared vans, multi-trip plans and split costs

---

## 👤 Author and my part

**Hein Htet Phyo**, BSc Data Science & AI (First Class Honours), UWE Bristol · GitHub: [@HeinHtet-Phyo](https://github.com/HeinHtet-Phyo)

- **Hackathon (31 Oct 2026, solo):** the whole product in one day: Gemini detection, the packer and verifier, the cost engine, the 3D scene, voice mode and the design. Top 5 of 40 teams.
- **After the hackathon (Dec 2026):** the test suite and property tests (and the 5 bug fixes they led to), the packer benchmark, the synthetic accuracy harness, the server's safety limits, Docker/CI and deployment.

## 🙏 Credits

- 3D models for the accuracy benchmark: **[Poly Haven](https://polyhaven.com)** (CC0); per-model authors in [`eval/synthetic/sources.csv`](eval/synthetic/sources.csv).
- Postcode coordinates: [postcodes.io](https://postcodes.io).

## 📄 Licence

[MIT](LICENSE) © 2026 Hein Htet Phyo

*Built with Gemini and Google AI Studio at Halloween at Imperial: Gemini Edition.* 🎃
