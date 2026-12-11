<p align="center">
  <img src="assets/logo.svg" alt="Naqsha logo" width="96" height="96">
</p>

<h1 align="center">Naqsha (نقشہ) — AI-Powered Home Design for Everyone</h1>

<p align="center"><strong>Describe your home. See your future.</strong><br>
<em>Apna ghar, apni soch, apna naqsha.</em></p>

> ⚠️ **AI concept only — not an architect-approved or structural design.**
> All measurements are conceptual and must be verified by a qualified architect or engineer before any construction.

---

## Hackathon

- **Event:** NETRONiX @ GIKI (we are participants; this project is not affiliated with or endorsed by GIKI)
- **Theme:** AI for the Next Billion
- **Built:** during the hackathon, as a static web app with no build step

## Problem statement

Many Pakistani families building homes on small residential plots (5 marla, 10 marla, 1 kanal) face real barriers before construction even begins:

- **Affordability barrier:** an early architectural consultation can be unaffordable, so many families start building with no visual plan at all.
- **Technical literacy barrier:** traditional 2D drawings are hard to read for non-technical people, and CAD software needs training.
- **Language barrier:** most design tools are English-only, while families naturally describe their needs in Urdu or Roman Urdu.
- **Communication barrier:** families struggle to explain what they want, which leads to repeated revisions and misunderstandings.

**Target audience:** Pakistani families planning affordable single-storey homes on small plots, and anyone who wants to *see* an idea before talking to a professional.

## Proposed solution

Naqsha lets a user describe their home in everyday **English, Urdu or Roman Urdu**, picks a typical plot size, and produces a **conceptual layout** that can be explored as:

1. a labelled **2D floor plan**,
2. an interactive **3D model**, and
3. a **first-person walkthrough**.

Naqsha does **not** replace architects, engineers or building authorities. It helps families communicate their ideas and prepare for an informed discussion with qualified professionals.

**Value proposition (estimated target, not a measured benchmark):** an initial home concept in roughly one minute under favourable API and network conditions.

## Features actually implemented

| Area | What works |
|---|---|
| Plot input | 5 marla / 10 marla / 1 kanal *example* presets, editable width & length, 10–150 ft validation, live plot area |
| Requirements | Free text in English, Urdu script, Roman Urdu or mixed; automatic text direction; 1000-char limit; 4 example chips (no API call on click) |
| AI generation | Google Gemini REST API (`generateContent`) with system instruction, JSON response schema, temperature 0.3, timeout, model fallback, error handling |
| Validation | `validateLayout()` — plot preservation, types, numeric checks, trimming, door checks, overlap detection, size advisories, front-placement check, door-access & reachability check |
| AI repair | One automatic repair request if Gemini returns overlapping rooms; original problems shown if the repair fails |
| Sample mode | Hand-made 25 × 45 ft layout, labelled **“Sample layout — not AI-generated.”**, works with no key and no Gemini call |
| 2D plan | High-DPI canvas, uniform scale, room colours, names, sizes, door swings, legend, street, gate, dimensions, overlap hatching, numbered tags for small rooms |
| 3D model | Three.js scene, coloured floors, 10 ft walls (0.75 ft thick), merged shared walls, door openings with headers, open lawn/porch, low boundary wall, front gate, street, floating labels, orbit/pan/zoom, Reset View |
| Walkthrough | PointerLockControls, WASD/arrow keys + mouse, eye height 5.5 ft, starts at the gate, basic wall collision, Esc to exit |
| VR | “VR (experimental)” button only shown when the browser reports `immersive-vr` support |
| AI editing | Chat-style edit box; sends current JSON + request; validates before replacing; one-level Undo |
| Cost | Optional rough estimate from **your own** PKR/sq ft rate (disabled when rooms overlap) |
| Export | 2D plan PNG (with Naqsha name + disclaimer) and layout JSON |
| Area schedule | Room table, plot / covered / open / unallocated area |

## Technology stack

- HTML5, CSS3, vanilla JavaScript (ES modules) — no frameworks, no npm, no build step
- [Three.js](https://threejs.org/) **0.160.0** from the jsDelivr CDN via an import map (core + `OrbitControls`, `PointerLockControls`, `VRButton`)
- HTML Canvas API for the 2D plan
- Google Gemini REST API (`gemini-flash-latest`, fallback `gemini-2.5-flash`)
- Browser `localStorage` (optional API-key persistence only)
- VS Code Live Server for local hosting

## Architecture

```mermaid
flowchart LR
    U[User: plot size + requirements<br>English / Urdu / Roman Urdu] --> G[Gemini REST API<br>generateContent + JSON schema]
    G --> J[Structured layout JSON]
    J --> V[validateLayout<br>geometry checks]
    S[Built-in sample JSON] --> V
    V --> ST[(Shared layout state<br>single source of truth)]
    ST --> C[2D Canvas plan]
    ST --> T[Three.js 3D model<br>+ walkthrough + VR]
    ST --> R[Room schedule, areas,<br>warnings, cost, exports]
```

Plain-text data flow:

```
User requirements → Gemini REST API → Structured JSON → Geometry validation → Shared layout state → 2D canvas and Three.js model
```

Files:

```text
Naqsha/
├── index.html      page structure, import map, settings modal
├── style.css       design system and responsive layout
├── app.js          all logic, in 19 commented sections
├── README.md
├── .gitignore
└── assets/
    ├── logo.svg
    └── submission.md   Devpost text, demo scripts, judge Q&A, test checklist
```

## Setup (Windows + VS Code + Chrome)

1. Extract `Naqsha.zip` (or clone the repository).
2. Open the `Naqsha` folder in VS Code (**File → Open Folder…**).
3. Install the **Live Server** extension (by Ritwick Dey) if you do not have it.
4. Right-click `index.html` → **Open with Live Server**. Chrome opens at something like `http://127.0.0.1:5500/index.html`.
5. An internet connection is required for the Three.js CDN and for Gemini. Offline use is **not** supported (the 2D plan of the sample still works if only the CDN fails).

> Opening `index.html` directly as a `file://` URL is not recommended — ES modules and import maps work most reliably over `http://` (Live Server).

## Gemini API key

1. Go to <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Click **Create API key** and copy it.
3. In Naqsha, click **⚙ Settings**, paste the key, optionally tick **Remember on this device**, and click **Save key**.
4. Optionally click **Test key** (it lists one model to confirm the key is accepted).

Notes:

- The key is sent **only** to `generativelanguage.googleapis.com`, in the `x-goog-api-key` header (never in the URL).
- Without “Remember”, the key lives in memory only and disappears when the tab closes.
- With “Remember”, it is stored in this browser's `localStorage`. **This is acceptable only for a local hackathon demo — it is not production-grade secret management.** A production version would call Gemini from a secure backend.
- No API key exists anywhere in this repository. `.gitignore` does not protect secrets that are typed into tracked files — never paste a key into source code.

## Sample mode

Click **Load Sample** at any time. It loads a fixed, hand-made 25 × 45 ft layout (2 bedrooms, 2 bathrooms, kitchen, lounge, corridor, store, car porch, lawn), runs it through the **same** `validateLayout()` used for AI output, and renders it everywhere. It is always labelled **“Sample layout — not AI-generated.”** and never calls Gemini. Use it as the emergency demo path if the internet or the API fails.

## User guide

1. Choose a plot preset or type your plot width (front) and length (depth) in feet.
2. Describe the house you want, or click an example chip.
3. Click **Generate Design** (needs an API key) — or **Load Sample**.
4. Read the 2D plan: the street is at the bottom; numbers match the room schedule.
5. Switch to **3D View** to orbit (drag), pan (right-drag) and zoom (scroll / pinch).
6. Click **Walk Inside** → **Click to start** to walk through the house.
7. Check **Validation** for errors/advisories and **AI notes** for compromises.
8. Optionally ask for changes in **Edit with AI** (with Undo), enter your own rate for a rough cost, and download the PNG or JSON.

### Walkthrough controls

| Input | Action |
|---|---|
| `W` / `↑` | forward |
| `S` / `↓` | backward |
| `A` / `←` | left |
| `D` / `→` | right |
| Mouse | look around |
| `Esc` | exit to the orbit view |

Basic collision against wall bounding boxes is implemented (player radius 0.7 ft); you pass through door openings. Walk Inside is disabled on touch-only devices (no pointer lock); orbit and zoom still work there.

## Example requirements

- **English:** “I want two bedrooms, two bathrooms, a kitchen, a drawing room, a family lounge, a car porch and a small lawn.”
- **Roman Urdu:** “Mujhe 2 bedrooms, 2 bathrooms, aik kitchen, drawing room, TV lounge aur samnay car porch chahiye.”
- **Urdu:** «مجھے دو بیڈ روم، دو باتھ روم، ایک کچن، ڈرائنگ روم، ٹی وی لاؤنج اور گاڑی کے لیے پورچ چاہیے۔»

## Layout JSON structure

Gemini must return exactly this structure, and the whole app uses it as its single source of truth:

```json
{
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    {
      "name": "Bedroom 1",
      "type": "bedroom",
      "x_ft": 0,
      "y_ft": 30,
      "width_ft": 12,
      "length_ft": 15,
      "door": { "wall": "N", "offset_ft": 4 }
    }
  ],
  "notes": "Short English and Roman Urdu explanation."
}
```

- Allowed `type`: `bedroom, bathroom, kitchen, drawing, lounge, carporch, lawn, corridor, store, other`.
- **Coordinates (feet):** origin = front-left plot corner; `x` grows to the right; `y` grows away from the street (y = 0 is the front).
- **Door walls:** `N` = front wall (min y), `S` = rear wall (max y), `W` = left (min x), `E` = right (max x). These are drawing directions, not compass directions.
- **Door offset:** from the left end of N/S walls, from the front end of E/W walls; it marks where a 3 ft opening *starts* (smaller on narrow walls).
- **3D mapping:** 1 world unit = 1 ft; JSON `x` → world X, height → world Y, JSON `y` → world Z with a negative sign (`z = -y`). The sign keeps the model un-mirrored: standing on the street facing the house, the plot's left side is on your left, exactly like the 2D plan.

**Exported JSON** is `{ "layout": <the schema above>, "metadata": {...} }`. `metadata` holds the source (sample / AI), model name, export time, validation results and the disclaimer. It never contains API keys or personal data.

## Validation and warning system

`validateLayout(rawLayout, requestedPlot)` never trusts the AI:

- checks the response is an object with `plot` and a `rooms` array;
- **keeps the user's plot size** and warns if Gemini returned a different one;
- checks names, allowed types (unknown → `other`, with a warning) and numeric fields;
- **rejects** rooms with non-numeric, zero/negative or fully-outside geometry (never invents replacements);
- **trims** partially outside rooms to the plot, with a warning;
- validates door walls and clamps impossible offsets, with a warning;
- detects **overlaps** with axis-aligned rectangle intersection and a 0.01 ft tolerance (shared edges are fine);
- gives advisory warnings for small/narrow rooms and for lawns/porches not at the front;
- checks where each door leads (another room, the street, a boundary wall or unallocated space) and whether every room is **reachable from the street** through doors (simplified);
- limits rooms to 40.

When rooms overlap, they are hatched red with ⚠ markers, the layout is labelled **needs revision**, area totals are marked unreliable (unallocated area uses an exact rectangle-union calculation), and the cost estimate is disabled. Rooms are **never moved automatically** to hide errors. One automatic repair request is sent to Gemini; if it does not fix the overlaps, the original problems stay visible.

Validation covers **basic rectangular geometry only** — not structure, ventilation, building bylaws or accessibility.

## Area calculations

- Room area = width × length; plot area = plot width × plot length.
- **Covered room area** = bedrooms, bathrooms, kitchen, drawing, lounge, store, other and corridors (prototype assumption).
- **Open room area** = lawn and car porch (prototype assumption).
- **Unallocated** = plot area − covered − open (for non-overlapping layouts). It is not necessarily usable, permitted or buildable.
- Wall thickness and construction details are not included.

## Privacy and API key limitations

- No accounts, no analytics, no tracking, no ads, no backend.
- Plot size and requirement text are sent to Google Gemini **only** when you click Generate Design or send an AI edit. Do not include personal information.
- All AI and user text is shown with `textContent` (never `innerHTML`); no AI output is executed; no `eval`.
- Browser-side key storage is for local demonstration only.

## Known limitations

- Single-storey, axis-aligned rectangular rooms only; one door per room in the schema.
- Gemini can still produce awkward or overlapping layouts; validation flags but cannot guarantee good design.
- Circulation, shared-wall openings and corridors are simplified; corridors are not fully enclosed.
- No windows, stairs, furniture, plumbing, structure, setbacks or bylaw checks.
- Collision is basic (wall boxes only); VR is experimental and untested on a headset by us.
- Requires internet (CDN + Gemini). Model names and API fields may change over time.
- Not fully accessibility-audited.

## Future improvements

- Secure backend proxy for the API key, plus rate limiting.
- Multi-storey support, windows, stairs and furniture.
- City/society-specific setback and bylaw *hints* (with professional review).
- Urdu UI translation and voice input.
- Shareable links and printable reports for discussions with architects.
- Better automatic layout repair using a constraint solver.

## Testing

See [`assets/submission.md`](assets/submission.md) → **Manual testing checklist** for the full 30-step checklist and a 5-minute smoke test. Static checks done while building (syntax, element IDs, sample geometry, no keys in files) are listed there separately from tests that must be run in a real browser.

## Credits

- **Three.js** — © three.js authors, MIT License — <https://github.com/mrdoob/three.js>
- **Google Gemini API** — layout generation (subject to Google's terms)
- All application code in this repository was written for this hackathon, with AI coding assistance.

## Disclaimer

**AI concept only — not an architect-approved or structural design.** Naqsha is a conceptual planning and communication tool. Measurements are approximate and conceptual. Always consult a qualified architect, structural engineer and your local building authority before construction.
