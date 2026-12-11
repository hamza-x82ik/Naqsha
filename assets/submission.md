# Naqsha — Hackathon Submission Pack

> **AI concept only — not an architect-approved or structural design.**

---

## A. Devpost project title

**Naqsha (نقشہ) — AI-Powered Home Design for Everyone**

## B. Short tagline

**Describe your home in your own language — see it in 2D, 3D and walk inside in about a minute.**
*(Apna ghar, apni soch, apna naqsha.)*

## C. Devpost description

### Who it helps
Pakistani families planning affordable single-storey homes on small plots such as 5 marla, 10 marla or 1 kanal. Many are first-time builders, aren't technical, and are more comfortable in Urdu or Roman Urdu than in English.

### The barriers they face
- **Cost:** an early architectural consultation can be out of reach, so many families start construction with only a rough idea.
- **Technical literacy:** 2D drawings and CAD tools are hard to understand without training.
- **Language:** design software is almost always English-only.
- **Communication:** families struggle to explain what they want to a contractor or architect, which leads to revisions and misunderstandings.

### Why it matters
A house is usually a family's biggest lifetime investment. Misunderstandings before construction are expensive to fix afterwards. A clear, shared visual starting point makes the first conversation with a professional faster and better informed.

### What Naqsha does
The user picks a typical plot size (or types their own), describes the house in English, اردو or Roman Urdu — for example *“Mujhe 2 bedrooms, 2 bathrooms, aik kitchen, TV lounge aur samnay car porch chahiye”* — and clicks **Generate Design**. Naqsha shows:
1. a labelled **2D floor plan** with room sizes, doors, the street and dimensions;
2. an interactive **3D model** with walls, door openings, a boundary wall, gate and street;
3. a **first-person walkthrough** (WASD + mouse) starting at the front gate.

It also shows a room schedule, covered/open/unallocated areas, AI notes in English and Roman Urdu, validation warnings, optional AI edits (*“Car porch ko bara kar do”*) with undo, a rough cost estimate from the user's own rate, and PNG/JSON export.

### How AI is used
Gemini (through its REST API) turns free-form multilingual text into a **strict JSON layout**: plot size, rectangular rooms in feet, and one door per room. We use a detailed system instruction with explicit coordinate conventions and a worked example, plus a JSON response schema. **We never trust the output blindly:** a validation engine checks every room (inside the plot, numeric, valid type, door fits, no overlaps, door leads somewhere, reachable from the street). Overlaps trigger one automatic AI repair request. Remaining problems are shown openly and never hidden.

### How the 2D and 3D views work
Both views are drawn from the **same validated JSON**. The 2D plan uses the HTML Canvas API with a uniform scale. The 3D model uses Three.js: room floors, 10 ft walls built by a shared-wall algorithm (edges on the same line are merged so neighbouring rooms don't get duplicate walls), door openings cut through those merged walls, and headers above doors. The walkthrough uses PointerLockControls with basic box collision, so you can only pass through doorways.

### Why it is relevant to the Next Billion
It works in the languages people actually use, needs only a browser, includes Pakistani plot presets, and turns a vague idea into something a whole family can look at together. It brings early design visualisation to people who would normally never get it.

### What we built during the hackathon
The complete static web app (HTML/CSS/vanilla JS, no build step): UI, Gemini integration with model fallback and error handling, validation engine, labelled sample mode, 2D renderer, 3D renderer with shared walls and doors, walkthrough with collision, experimental WebXR button, AI editing with undo, cost estimate, exports, README and this pack. We used AI coding assistance and reviewed the code so we can explain it.

### Current limitations
Single storey, rectangular rooms, one door per room, simplified circulation. The AI can still produce awkward layouts. It's a concept tool, **not** a structural or bylaw-compliant design. It needs internet, and the browser-stored API key is for demo use only.

### Future potential
A secure backend, Urdu UI and voice input, multi-storey plans, windows and stairs, society-specific setback hints, and shareable reports for architects. Naqsha can become the "first conversation" tool between families and professionals.

## D. Station card

**Problem:** Families building homes on small Pakistani plots can't easily visualise or communicate a house design without expensive consultations, technical drawings or English-only software.

**How to use:** Pick a plot size, describe your home in English, Urdu or Roman Urdu, click Generate Design (or Load Sample), then explore the 2D plan, 3D model and walkthrough.

**Known weakness:** It only produces single-storey rectangular layouts, the AI can make geometry mistakes (which we flag but can't always fix), and it is not a structural design tool.

## E. 60-second live demonstration script

| Time | Say | Do |
|---|---|---|
| 0:00–0:08 | “Families building homes on small plots in Pakistan often can't afford an early architect visit, and drawings and software are hard to use — and in English.” | Show the Naqsha home screen. |
| 0:08–0:15 | “Naqsha is for them. Pick a plot — say 5 marla — or type your own size.” | Click **5 marla**. |
| 0:15–0:23 | “Describe the home the way you'd say it — here in Roman Urdu.” | Click **Privacy-focused** (or type Roman Urdu). |
| 0:23–0:33 | “Gemini turns that into a structured layout, and our validator checks every room.” | Click **Generate Design**. *(If the internet or API fails: click **Load Sample** and say “this is our clearly labelled built-in sample, not AI-generated”.)* |
| 0:33–0:40 | “Here's the 2D plan: sizes, doors, the street at the front, and warnings if anything is wrong.” | Point at the plan and the Validation card. |
| 0:40–0:48 | “The same data builds a real 3D model with merged shared walls and door openings.” | Switch to **3D View**, orbit once. |
| 0:48–0:55 | “And you can walk inside, starting at the gate.” | **Walk Inside → Click to start**, walk through the door, press **Esc**. |
| 0:55–1:00 | “It's a concept tool, not a structural design — but it helps families walk into an architect's office knowing what they want.” | Point at the disclaimer bar. |

## F. Two-minute submission video script

No special equipment is needed: a screen recorder (Windows **Win + Alt + R** with Xbox Game Bar, or OBS) and a headset mic.

| Time | Narration | Screen recording | Transition |
|---|---|---|---|
| 0:00–0:12 | “Building a home is a family's biggest investment. But on small plots in Pakistan, many families start without a plan they can actually understand.” | Naqsha header + logo, slow scroll of the page. | Fade in from black. |
| 0:12–0:25 | “Architect consultations cost money, drawings are technical, and the software is in English. Naqsha removes those barriers.” | Hover the disclaimer, plot presets and language examples. | Cut. |
| 0:25–0:40 | “Pick a typical plot — these are example sizes, because a marla varies by society — or enter your own dimensions.” | Click **10 marla**, then edit width to 34. | Cut. |
| 0:40–0:55 | “Describe your home in English, Urdu or Roman Urdu. Your text goes to Google Gemini, which returns a strict JSON layout.” | Click the **Urdu example**, then **Generate Design**; show the “Generating…” status. | Cut on completion. |
| 0:55–1:10 | “We never trust the AI blindly. Every room is checked: inside the plot, no overlaps, doors that lead somewhere, reachable from the street. Problems are shown, not hidden.” | Show the plan, room schedule, Validation and AI notes. | Cut. |
| 1:10–1:30 | “The same validated data builds a 3D model — shared walls are merged, and door openings are cut through them — and you can walk inside.” | 3D View → orbit → **Walk Inside** → walk from the gate into the lounge → **Esc**. | Cut. |
| 1:30–1:45 | “Want changes? Just ask: ‘Kitchen ko bara kar do’. The new layout is validated before it replaces the old one, with undo.” | Type the edit, send, show result, click **Undo**. | Cut. |
| 1:45–1:55 | “Download the plan or JSON, and get a rough cost from your own rate.” | Click PNG download, enter a rate. | Cut. |
| 1:55–2:00 | “Naqsha is an AI concept, not a structural design — but it helps families walk into an architect's office knowing what they want. Apna ghar, apni soch, apna naqsha.” | Logo + disclaimer + GitHub link on screen. | Fade out. |

**Call to action:** “Try it from our GitHub repository — it runs with Live Server, and the sample works without an API key.”

## G. Judge questions and answers

1. **Why use AI for this problem?**
   Families describe homes in vague, multilingual everyday language. A language model can turn that into structured geometry, which rule-based forms can't do flexibly.

2. **Why not use traditional CAD software?**
   CAD needs training, is usually in English and starts from a blank canvas. Naqsha starts from a sentence and is meant for a first conversation, not final drawings.

3. **How does Gemini generate the floor plan?**
   We send a system instruction (rules, coordinate system, worked example), the fixed plot size and the user's text to `generateContent` with `responseMimeType: application/json` and a response schema. It returns rooms as rectangles in feet.

4. **How do you prevent hallucinations?**
   We can't prevent them entirely. We constrain the output with a schema, then validate everything: numbers, types, bounds, overlaps, doors and reachability. Invalid rooms are rejected or flagged, never silently "fixed".

5. **Does your validation guarantee architectural correctness?**
   No. It checks basic rectangle geometry only — not structure, ventilation, bylaws or accessibility. The app says so everywhere.

6. **How does the 3D model correspond to the 2D drawing?**
   Both are drawn from the same validated JSON object. x maps to world X, and y maps to world −Z so the model isn't mirrored. 1 unit = 1 foot.

7. **How are room overlaps detected?**
   For each pair of rooms we compute the intersection width and height. If both are larger than 0.01 ft, they overlap. Touching edges give zero, so they are allowed.

8. **How do you handle shared walls?**
   Each enclosed room's edges become intervals on horizontal or vertical lines. Intervals on the same line are merged, so a shared wall is built once. Then every door opening is subtracted from the merged wall, with a header above it.

9. **How is Roman Urdu processed?**
   Gemini understands English, Urdu script and Roman Urdu directly. We tell it so in the system prompt. We do no translation ourselves.

10. **What if the API fails?**
    We handle timeouts, invalid keys, permission errors, rate limits, blocked/empty/truncated/invalid responses and unavailable models (with fallback). The previous layout is kept, and the user is offered the labelled sample.

11. **What if there is no internet?**
    AI generation and the Three.js CDN need internet. If only the CDN fails, the 2D plan and sample still work. We don't claim offline support.

12. **Why did you choose Three.js?**
    It's a mature, MIT-licensed WebGL library with ready-made orbit, pointer-lock and WebXR helpers, and it loads from a CDN with no build step.

13. **How is the API key protected?**
    It's never in the code or repository, it's sent only to Google in a header, and it's kept in memory unless the user chooses "Remember". Browser storage is only acceptable for a demo; production would use a backend proxy.

14. **Does the project collect personal information?**
    No accounts, analytics or tracking. Requirement text goes to Gemini only when the user generates, and the UI warns users not to enter personal details.

15. **Can the generated plan be used for construction?**
    No. It's an AI concept for communication only. A qualified architect and engineer must design and approve anything that gets built.

16. **How would you deploy this commercially?**
    Static frontend plus a small backend that holds the key, enforces rate limits and logs nothing personal. It could partner with architects who refine concepts into real designs.

17. **What are the biggest limitations?**
    Single storey, rectangles, one door per room, simplified circulation, AI geometry mistakes, and no structural or bylaw checks.

18. **How does the project address the Next Billion?**
    It works in local languages, needs only a browser, uses familiar plot sizes, and makes design visualisation accessible to people who normally never get it.

19. **What did you personally implement and understand?**
    *(Answer honestly.)* We used AI coding assistance to build quickly. We can explain every section: prompt and schema, the fetch call, validation and overlap maths, the canvas coordinate transform, shared-wall merging, and the walkthrough. See the guide below.

20. **What future improvements are required?**
    Backend key handling, Urdu UI and voice input, multi-storey plans, windows and stairs, constraint-based auto-repair, bylaw hints and testing with real families.

21. **Why is the sample important?**
    Hackathon Wi-Fi and API quotas are unreliable. The sample is a guaranteed, honestly labelled demo path that uses the same validation and rendering pipeline.

22. **How do you stop the AI from injecting code?**
    AI output is only read as numbers and display text, shown with `textContent`, and never executed. There's no `eval` and no `innerHTML` for user or AI text.

## H. Developer understanding guide

- **HTML (`index.html`)** — Defines the page skeleton: header, controls, the canvas, the 3D container, info cards and the settings dialog. The import map tells the browser where to download Three.js.
- **CSS (`style.css`)** — Colours, spacing and layout. CSS Grid places the three panels side by side on desktop and stacks them on mobile.
- **JavaScript (`app.js`)** — All the behaviour, split into 19 commented sections. It reads inputs, calls Gemini, validates, draws, and handles clicks and keys.
- **REST APIs** — A web service you talk to over HTTP. We POST JSON to Gemini's `generateContent` URL and get JSON back.
- **fetch** — The browser function that sends HTTP requests. We wrap it with an `AbortController` so a request is cancelled after 60 seconds.
- **JSON** — A text format for structured data (objects, arrays, numbers, strings). Our layout is JSON, and `JSON.parse` turns text into a JavaScript object.
- **async/await** — Lets us write "wait for the network" code top to bottom. `await callGemini(...)` pauses that function without freezing the page.
- **Validation** — `validateLayout()` checks each field and room before anything is drawn. Bad rooms are skipped or trimmed with a warning, and overlaps are reported.
- **Rectangle overlap detection** — Two rectangles overlap if they overlap on both the x-axis and the y-axis. Overlap on x = `min(right edges) − max(left edges)`; same for y; both must be > 0.01.
- **Canvas rendering** — The `<canvas>` is a pixel drawing surface. We use `fillRect`, `strokeRect`, lines and text, scaled by `devicePixelRatio` so it's sharp on high-DPI screens.
- **Coordinate transformation** — Plot feet become canvas pixels with `x → ox + x·scale` and `y → oy + (L − y)·scale`. The flip puts the street (y = 0) at the bottom. In 3D, `z = −y`.
- **Three.js scenes** — A `Scene` is the container for everything in 3D: lights, ground, floors, walls and labels.
- **Cameras** — A `PerspectiveCamera` sees the scene like an eye. Its position and target decide the view, and its aspect ratio is updated on resize.
- **Meshes** — A mesh = geometry (shape, e.g. `BoxGeometry`) + material (colour/lighting). Walls and floors are box meshes. Old meshes are disposed when a new layout loads.
- **OrbitControls** — Lets the mouse or touch rotate, pan and zoom the camera around a target point — the normal 3D view.
- **PointerLockControls** — Hides the cursor and turns mouse movement into looking around, like a game. WASD moves the camera, and wall boxes stop you walking through walls.
- **localStorage** — A small key-value store in the browser. We only use it to remember the API key if the user ticks "Remember on this device".
- **WebXR** — The browser API for VR headsets. The "VR (experimental)" button only appears when the browser reports VR support.

---

## Manual testing checklist

### Verified while building (static checks, no browser)
These were checked with Node.js scripts and code reading, **not** in a browser:
- `app.js` passes a JavaScript syntax check (`node --check`).
- Every `document.getElementById` ID used in `app.js` exists in `index.html`.
- The import map uses a single Three.js version (0.160.0) for `three` and `three/addons/`.
- The sample JSON parses, all 10 rooms are inside the 25 × 45 plot, there are no overlaps, and room areas add up to exactly 1125 sq ft (750 covered + 375 open + 0 unallocated).
- No API key strings exist in any project file.

### Must be tested locally in Chrome (not yet performed)
1. Application loads through Live Server.
2. No blocking errors in the browser console (F12 → Console).
3. All three preset buttons fill width/length and highlight.
4. Custom dimensions update the plot area.
5. Invalid dimensions (empty, 5, 200, −3, text) show a clear message.
6. Example chips fill the textarea and do **not** call the API.
7. Settings opens, closes (✕, Esc, backdrop click).
8. API key can be saved (with/without Remember) and removed; status pill updates.
9. Load Sample works with no API key and shows "Sample layout — not AI-generated."
10. Sample shows no overlap warnings.
11. 2D labels and dimensions are correct (25 ft width, 45 ft length).
12. Orientation is consistent: porch/lawn at the street in both 2D (bottom) and 3D (front), and the porch on the left in both.
13. 3D tab loads.
14. Orbit, zoom and pan work; Reset View works.
15. Shared walls are not visibly doubled (no flickering walls between rooms).
16. Door gaps appear in 2D and 3D.
17. Walk Inside → Click to start: WASD + mouse move you; walls block you; doors let you through.
18. Esc returns to the orbit view.
19. A valid Gemini key generates a new layout; the badge shows the model used.
20. An invalid key shows an understandable error, and the previous layout is kept.
21. Roman Urdu input works.
22. Urdu script input works (text is right-to-left in the box).
23. Overlap warnings appear when appropriate (e.g. edit the exported JSON mentally, or ask the AI for too many rooms on a small plot).
24. New generations replace old geometry (no leftover walls).
25. PNG export works and includes the disclaimer.
26. JSON export works and contains no key.
27. Mobile layout (Chrome DevTools device mode) stacks the panels without horizontal scrolling.
28. AI edits work, and Undo restores the previous layout.
29. Cost estimate works, rejects negative values, and is disabled when rooms overlap.
30. Unsupported VR shows a note and doesn't break anything.

### Prioritised five-minute smoke test
1. **(1 min)** Live Server → page loads → console has no red errors → click **Load Sample** → badge says "Sample layout — not AI-generated."
2. **(1 min)** 2D plan: 10 numbered rooms, porch + lawn at the bottom by the street, door arcs visible, stats show 1,125 / 750 / 375 / 0 sq ft.
3. **(1 min)** **3D View**: model appears, orbit/zoom, walls have door gaps, **Reset View**.
4. **(1 min)** **Walk Inside → Click to start**: walk from the gate through the porch into the lounge, then the corridor and a bedroom; press **Esc**.
5. **(1 min)** Settings → paste key → Save → pick the **Small family** example → **Generate Design** → confirm the "AI layout generated" status and model name, then check Validation.
