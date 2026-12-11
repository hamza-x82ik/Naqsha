/* =====================================================================
   Naqsha | نقشہ — AI-Powered Home Design for Everyone
   Main application logic (vanilla JavaScript ES module, no build step).

   AI concept only — not an architect-approved or structural design.

   COORDINATE CONVENTIONS (used everywhere in this file):
   - All measurements are in feet.
   - Plot origin (0,0) is the FRONT-LEFT corner of the plot.
   - x = 0 is the left boundary; x increases to the right.
   - y = 0 is the front (street-facing) boundary; y increases towards the back.
   - Door walls: N = front wall (room's min y), S = rear wall (max y),
                 W = left wall (min x), E = right wall (max x).
     These are local drawing directions, NOT real compass directions.
   - Door offset on N/S walls is measured from the wall's left end;
     on E/W walls it is measured from the wall's front end.
     The offset is where the opening STARTS (not its midpoint).
   - 2D canvas: street drawn at the bottom, so canvasY = top + (L - y) * scale.
   - Three.js: 1 world unit = 1 foot. JSON x -> world X, height -> world Y,
     JSON y -> world Z axis with a negative sign (worldZ = -y). The sign flip
     keeps the model un-mirrored: standing on the street looking at the house,
     the plot's left boundary (x = 0) appears on your left, like the 2D plan.
   ===================================================================== */


/* =====================================================================
   1. CONFIGURATION AND CONSTANTS
   ===================================================================== */

const PRIMARY_MODEL = 'gemini-flash-latest';
const FALLBACK_MODEL = 'gemini-2.5-flash';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const REQUEST_TIMEOUT_MS = 60000;
const STORAGE_KEY = 'naqsha_gemini_api_key';

const MIN_PLOT_FT = 10;
const MAX_PLOT_FT = 150;
const MAX_REQUIREMENT_CHARS = 1000;
const MAX_EDIT_CHARS = 300;
const MAX_ROOMS = 40;
const EPS = 0.01; // floating-point tolerance (feet) for overlap / touching checks

const WALL_HEIGHT = 10;
const WALL_THICKNESS = 0.75;
const DOOR_HEIGHT = 7;
const NOMINAL_DOOR_WIDTH = 3;
const BOUNDARY_WALL_HEIGHT = 3;
const BOUNDARY_WALL_THICKNESS = 0.5;
const STREET_DEPTH = 16;

const EYE_HEIGHT = 5.5;
const WALK_SPEED = 9;       // feet per second
const PLAYER_RADIUS = 0.7;  // feet, used for wall collision

const ROOM_TYPES = ['bedroom', 'bathroom', 'kitchen', 'drawing', 'lounge', 'carporch', 'lawn', 'corridor', 'store', 'other'];
const OPEN_TYPES = new Set(['lawn', 'carporch']); // open-air spaces: no full-height walls

const ROOM_COLORS = {
  bedroom: '#9fbad8',
  bathroom: '#c5b8e0',
  kitchen: '#f1d78c',
  drawing: '#f2c183',
  lounge: '#dca48e',
  carporch: '#d5d5d1',
  lawn: '#a8c899',
  corridor: '#e8dec7',
  store: '#bfa48c',
  other: '#d9d3c5'
};

const TYPE_LABELS = {
  bedroom: 'Bedroom', bathroom: 'Bathroom', kitchen: 'Kitchen', drawing: 'Drawing room',
  lounge: 'Lounge', carporch: 'Car porch', lawn: 'Lawn', corridor: 'Corridor', store: 'Store', other: 'Other'
};

const DISCLAIMER = 'AI concept only — not an architect-approved or structural design.';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';

const EXAMPLES = {
  small: 'We are a small family. I want two bedrooms, two bathrooms, a kitchen, a TV lounge, a car porch and a small lawn at the front.',
  privacy: 'Mujhe privacy chahiye: drawing room samnay ho taake mehman ghar ke andar na aayein. 3 bedrooms, 2 bathrooms, kitchen, family lounge aur car porch.',
  budget: 'Budget kam hai. Simple ghar chahiye: 2 bedrooms, 1 bathroom, chota kitchen, TV lounge aur car porch. Lawn zaroori nahi.',
  urdu: 'مجھے دو بیڈ روم، دو باتھ روم، ایک کچن، ڈرائنگ روم، ٹی وی لاؤنج اور گاڑی کے لیے پورچ چاہیے۔'
};


/* =====================================================================
   2. APPLICATION STATE
   ===================================================================== */

const state = {
  apiKey: '',            // kept in memory; optionally persisted to localStorage
  workingModel: '',      // last Gemini model that answered successfully
  layout: null,          // the single validated layout (source of truth)
  validation: null,      // result of validateLayout() for the current layout
  source: null,          // 'sample' | 'ai' | 'ai-edit'
  modelUsed: '',
  previous: null,        // one-level undo snapshot for AI edits
  busy: false,           // prevents concurrent Gemini requests
  activeTab: '2d',
  layoutVersion: 0       // increments whenever the layout changes (3D rebuild check)
};


/* =====================================================================
   3. SAMPLE LAYOUT (hand-made, NOT AI-generated)
   Typical 5-marla plot, 25 x 45 ft. Rooms tile the whole plot with no
   overlaps: front row (y 0-15) porch + lawn; middle (y 15-29) lounge,
   kitchen, bathroom; back (y 29-45) bedrooms, bathroom, store around a
   central corridor (x 10-15). Total room area = 1125 sq ft = plot area.
   ===================================================================== */

const SAMPLE_LAYOUT = {
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    { "name": "Car Porch", "type": "carporch", "x_ft": 0, "y_ft": 0, "width_ft": 12, "length_ft": 15, "door": { "wall": "N", "offset_ft": 4 } },
    { "name": "Lawn", "type": "lawn", "x_ft": 12, "y_ft": 0, "width_ft": 13, "length_ft": 15, "door": { "wall": "N", "offset_ft": 5 } },
    { "name": "TV Lounge", "type": "lounge", "x_ft": 0, "y_ft": 15, "width_ft": 15, "length_ft": 14, "door": { "wall": "N", "offset_ft": 5 } },
    { "name": "Kitchen", "type": "kitchen", "x_ft": 15, "y_ft": 15, "width_ft": 10, "length_ft": 9, "door": { "wall": "W", "offset_ft": 3 } },
    { "name": "Bathroom 2", "type": "bathroom", "x_ft": 15, "y_ft": 24, "width_ft": 10, "length_ft": 5, "door": { "wall": "W", "offset_ft": 1 } },
    { "name": "Corridor", "type": "corridor", "x_ft": 10, "y_ft": 29, "width_ft": 5, "length_ft": 16, "door": { "wall": "N", "offset_ft": 1 } },
    { "name": "Bedroom 1", "type": "bedroom", "x_ft": 0, "y_ft": 29, "width_ft": 10, "length_ft": 11, "door": { "wall": "E", "offset_ft": 3 } },
    { "name": "Bathroom 1", "type": "bathroom", "x_ft": 0, "y_ft": 40, "width_ft": 10, "length_ft": 5, "door": { "wall": "E", "offset_ft": 1 } },
    { "name": "Bedroom 2", "type": "bedroom", "x_ft": 15, "y_ft": 29, "width_ft": 10, "length_ft": 11, "door": { "wall": "W", "offset_ft": 3 } },
    { "name": "Store", "type": "store", "x_ft": 15, "y_ft": 40, "width_ft": 10, "length_ft": 5, "door": { "wall": "W", "offset_ft": 1 } }
  ],
  "notes": "Hand-made sample for a typical 25 x 45 ft (5 marla) plot: car porch and lawn at the front, lounge in the middle, two bedrooms with bathrooms at the back off a central corridor. Yeh sirf misaali naqsha hai, AI se nahi bana."
};
/* END SAMPLE_LAYOUT */


/* =====================================================================
   4. DOM REFERENCES
   ===================================================================== */

const $ = (id) => document.getElementById(id);

const dom = {
  aiStatus: $('aiStatus'),
  settingsBtn: $('settingsBtn'),
  settingsLink: $('settingsLink'),
  plotWidth: $('plotWidth'),
  plotLength: $('plotLength'),
  plotArea: $('plotArea'),
  plotError: $('plotError'),
  requirements: $('requirements'),
  charCount: $('charCount'),
  generateBtn: $('generateBtn'),
  sampleBtn: $('sampleBtn'),
  resetBtn: $('resetBtn'),
  formMessage: $('formMessage'),
  workspace: $('workspace'),
  tab2d: $('tab2d'),
  tab3d: $('tab3d'),
  view2d: $('view2d'),
  view3d: $('view3d'),
  sourceBadge: $('sourceBadge'),
  downloadPngBtn: $('downloadPngBtn'),
  downloadJsonBtn: $('downloadJsonBtn'),
  fullscreenBtn: $('fullscreenBtn'),
  toolbar3d: $('toolbar3d'),
  resetViewBtn: $('resetViewBtn'),
  walkBtn: $('walkBtn'),
  vrBtn: $('vrBtn'),
  vrNote: $('vrNote'),
  vrButtonHolder: $('vrButtonHolder'),
  planCanvas: $('planCanvas'),
  threeContainer: $('threeContainer'),
  threeMessage: $('threeMessage'),
  walkOverlay: $('walkOverlay'),
  walkStartBtn: $('walkStartBtn'),
  walkCancelBtn: $('walkCancelBtn'),
  walkHud: $('walkHud'),
  viewHint: $('viewHint'),
  statRooms: $('statRooms'),
  statPlot: $('statPlot'),
  statCovered: $('statCovered'),
  statOpen: $('statOpen'),
  statUnallocated: $('statUnallocated'),
  roomTableBody: $('roomTableBody'),
  validationSummary: $('validationSummary'),
  warningList: $('warningList'),
  notesText: $('notesText'),
  modelUsed: $('modelUsed'),
  editForm: $('editForm'),
  editInput: $('editInput'),
  editBtn: $('editBtn'),
  undoBtn: $('undoBtn'),
  editMessage: $('editMessage'),
  rateInput: $('rateInput'),
  costResult: $('costResult'),
  settingsModal: $('settingsModal'),
  closeSettingsBtn: $('closeSettingsBtn'),
  apiKeyInput: $('apiKeyInput'),
  toggleKeyBtn: $('toggleKeyBtn'),
  rememberKey: $('rememberKey'),
  saveKeyBtn: $('saveKeyBtn'),
  testKeyBtn: $('testKeyBtn'),
  removeKeyBtn: $('removeKeyBtn'),
  keyMessage: $('keyMessage')
};

// Small helpers used throughout.
const round2 = (n) => Math.round(n * 100) / 100;
const fmtFt = (n) => `${round2(n)} ft`;
const fmtArea = (n) => `${Math.round(n).toLocaleString('en-US')} sq ft`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function showMessage(el, text, kind = 'info') {
  el.textContent = text;
  el.className = `form-message msg-${kind}`;
}

function clearMessage(el) {
  el.textContent = '';
  el.className = 'form-message';
}


/* =====================================================================
   5. PLOT PRESETS AND FORM HANDLING
   ===================================================================== */

// Reads and validates the plot inputs. Never silently changes the user's values.
function readPlotInputs() {
  const rawW = dom.plotWidth.value.trim();
  const rawL = dom.plotLength.value.trim();
  if (rawW === '' || rawL === '') return { ok: false, message: 'Please enter both plot width and length in feet.' };
  const width = Number(rawW);
  const length = Number(rawL);
  if (!Number.isFinite(width) || !Number.isFinite(length)) return { ok: false, message: 'Plot dimensions must be numbers.' };
  if (width <= 0 || length <= 0) return { ok: false, message: 'Plot dimensions must be positive.' };
  if (width < MIN_PLOT_FT || width > MAX_PLOT_FT || length < MIN_PLOT_FT || length > MAX_PLOT_FT) {
    return { ok: false, message: `This prototype supports ${MIN_PLOT_FT}–${MAX_PLOT_FT} ft for each dimension.` };
  }
  return { ok: true, width, length };
}

function updatePlotArea() {
  const plot = readPlotInputs();
  if (plot.ok) {
    dom.plotArea.textContent = fmtArea(plot.width * plot.length);
    dom.plotError.textContent = '';
  } else {
    dom.plotArea.textContent = '—';
    dom.plotError.textContent = plot.message;
  }
  // Highlight the matching preset, if any.
  document.querySelectorAll('.preset').forEach((btn) => {
    const match = plot.ok && Number(btn.dataset.width) === plot.width && Number(btn.dataset.length) === plot.length;
    btn.classList.toggle('active', match);
  });
}

function setPlotInputs(width, length) {
  dom.plotWidth.value = width;
  dom.plotLength.value = length;
  updatePlotArea();
}

function updateCharCount() {
  dom.charCount.textContent = String(dom.requirements.value.length);
}

function resetInputs() {
  setPlotInputs(25, 45);
  dom.requirements.value = '';
  updateCharCount();
  dom.editInput.value = '';
  dom.rateInput.value = '';
  clearMessage(dom.formMessage);
  clearMessage(dom.editMessage);
  updateCost();
}


/* =====================================================================
   6. API KEY SETTINGS
   The key lives in memory (state.apiKey). Only if "Remember on this
   device" is ticked is it written to localStorage. It is sent only to
   the Gemini API in the x-goog-api-key header, never in the URL, and is
   never logged, exported or shown in messages.
   ===================================================================== */

const STATUS = {
  keyRequired: ['API key required', 'warn'],
  keyConfigured: ['API key configured', 'neutral'],
  generating: ['Generating…', 'busy'],
  generated: ['AI layout generated', 'ok'],
  sample: ['Sample mode', 'sample'],
  error: ['API error', 'error']
};

function setStatus(key) {
  const [text, cls] = STATUS[key];
  dom.aiStatus.textContent = text;
  dom.aiStatus.className = `status-pill status-${cls}`;
}

function setKeyStatus() {
  setStatus(state.apiKey ? 'keyConfigured' : 'keyRequired');
}

function loadStoredKey() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      state.apiKey = stored;
      dom.rememberKey.checked = true;
    }
  } catch (err) {
    // localStorage can be blocked (privacy mode); the app still works in memory.
  }
}

function openSettings() {
  dom.apiKeyInput.value = '';
  dom.apiKeyInput.type = 'password';
  dom.toggleKeyBtn.textContent = 'Show';
  dom.toggleKeyBtn.setAttribute('aria-pressed', 'false');
  dom.apiKeyInput.placeholder = state.apiKey ? 'A key is configured (hidden). Paste a new one to replace it.' : 'Paste your key here';
  clearMessage(dom.keyMessage);
  dom.settingsModal.hidden = false;
  dom.apiKeyInput.focus();
}

function closeSettings() {
  dom.settingsModal.hidden = true;
  dom.apiKeyInput.value = '';
  dom.settingsBtn.focus();
}

function saveKey() {
  const typed = dom.apiKeyInput.value.trim();
  const key = typed || state.apiKey;
  if (!key) {
    showMessage(dom.keyMessage, 'Please paste a Gemini API key first.', 'error');
    return;
  }
  if (key.length < 20 || /\s/.test(key)) {
    showMessage(dom.keyMessage, 'That does not look like a complete API key. Copy it again from Google AI Studio.', 'error');
    return;
  }
  state.apiKey = key;
  state.workingModel = '';
  try {
    if (dom.rememberKey.checked) localStorage.setItem(STORAGE_KEY, key);
    else localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    showMessage(dom.keyMessage, 'Key saved for this session only (browser storage is unavailable).', 'info');
    setKeyStatus();
    return;
  }
  dom.apiKeyInput.value = '';
  dom.apiKeyInput.placeholder = 'A key is configured (hidden). Paste a new one to replace it.';
  showMessage(dom.keyMessage, dom.rememberKey.checked
    ? 'Key saved on this device. It has not been tested yet — use “Test key” or generate a design.'
    : 'Key kept in memory for this tab only. It has not been tested yet.', 'ok');
  setKeyStatus();
}

function removeKey() {
  state.apiKey = '';
  state.workingModel = '';
  dom.apiKeyInput.value = '';
  dom.rememberKey.checked = false;
  try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
  dom.apiKeyInput.placeholder = 'Paste your key here';
  showMessage(dom.keyMessage, 'Key removed from memory and this device.', 'ok');
  setKeyStatus();
}

// Lightweight check: lists one model. Proves the key is accepted, nothing more.
async function testKey() {
  const typed = dom.apiKeyInput.value.trim();
  const key = typed || state.apiKey;
  if (!key) {
    showMessage(dom.keyMessage, 'Paste a key first.', 'error');
    return;
  }
  dom.testKeyBtn.disabled = true;
  showMessage(dom.keyMessage, 'Testing key with the Gemini API…', 'info');
  try {
    const res = await fetchWithTimeout(`${API_BASE}/models?pageSize=1`, { headers: { 'x-goog-api-key': key } }, 20000);
    if (res.ok) {
      showMessage(dom.keyMessage, 'Key accepted by the Gemini API (model list request succeeded). Click “Save key” if you have not yet.', 'ok');
    } else {
      const msg = await readErrorMessage(res);
      showMessage(dom.keyMessage, classifyHttpError(res.status, msg, key).message, 'error');
    }
  } catch (err) {
    showMessage(dom.keyMessage, err.message || 'Key test failed.', 'error');
  } finally {
    dom.testKeyBtn.disabled = false;
  }
}


/* =====================================================================
   7. GEMINI SYSTEM PROMPT AND JSON SCHEMA
   ===================================================================== */

const SYSTEM_PROMPT = `You are a residential concept-layout generator for affordable single-storey Pakistani homes. Convert the user's description into a simple rectangular room layout using feet. Understand English, Urdu and Roman Urdu. Return only valid JSON matching the supplied schema.

COORDINATE SYSTEM (all values in feet):
- The plot origin (0,0) is the FRONT-LEFT corner of the plot.
- x = 0 is the left plot boundary; x increases to the right, up to plot.width_ft.
- y = 0 is the FRONT, street-facing boundary; y increases towards the back, up to plot.length_ft.
- A room occupies x_ft .. x_ft + width_ft and y_ft .. y_ft + length_ft.
- Door walls: "N" = front-facing wall at the room's minimum y; "S" = rear wall at the room's maximum y; "W" = left wall at the room's minimum x; "E" = right wall at the room's maximum x. These are drawing directions, not compass directions.
- door.offset_ft on N/S walls is measured from the wall's left end; on E/W walls it is measured from the wall's front end. It is where the 3 ft door opening STARTS. offset_ft + 3 must not exceed that wall's length.

RULES:
- The plot dimensions are fixed and must exactly match the user request.
- Every room must have positive dimensions. All rooms must lie inside the plot. Room rectangles must not overlap; touching edges are allowed.
- Use practical room proportions and whole or half-foot values. Prioritize requested bedrooms, bathrooms, kitchen, lounge and circulation according to available area.
- Do not invent additional storeys. Single storey only.
- Car porches and lawns are open spaces and must be positioned at the front (y_ft = 0) where possible.
- Corridors represent circulation spaces and must have sensible widths (at least 3.5 ft). Enclosed rooms should connect through plausible door openings to circulation areas, lounges or outdoor access.
- Doors should not point directly into inaccessible or solid neighbouring walls, the plot's side or rear boundary, or empty unallocated space. A door should open onto a neighbouring corridor, lounge, open space or the street. Prefer aligned shared-wall openings.
- Allowed room types: bedroom, bathroom, kitchen, drawing, lounge, carporch, lawn, corridor, store, other.
- Do not claim compliance with any building regulations, structural requirements, ventilation rules, accessibility codes or professional architectural standards.
- If all requested rooms cannot fit reasonably, prioritize core requirements and explain the compromises in the notes. Do not force unrealistic rooms into the plot.
- Return concise notes in English and Roman Urdu (2-4 short sentences). State significant compromises or missing requirements.
- Return JSON only, without markdown fences, commentary or explanations outside the JSON.

WORKED EXAMPLE (geometry and format only, not a complete professional design). Plot 20 x 30 ft:
{"plot":{"width_ft":20,"length_ft":30},"rooms":[
{"name":"Car Porch","type":"carporch","x_ft":0,"y_ft":0,"width_ft":10,"length_ft":12,"door":{"wall":"N","offset_ft":3}},
{"name":"Lawn","type":"lawn","x_ft":10,"y_ft":0,"width_ft":10,"length_ft":12,"door":{"wall":"N","offset_ft":3}},
{"name":"Lounge","type":"lounge","x_ft":0,"y_ft":12,"width_ft":20,"length_ft":8,"door":{"wall":"N","offset_ft":4}},
{"name":"Bedroom","type":"bedroom","x_ft":0,"y_ft":20,"width_ft":12,"length_ft":10,"door":{"wall":"N","offset_ft":4}},
{"name":"Bathroom","type":"bathroom","x_ft":12,"y_ft":20,"width_ft":8,"length_ft":10,"door":{"wall":"N","offset_ft":2}}],
"notes":"Compact illustrative layout without a kitchen. Chota misaali naqsha hai; kitchen shamil nahi."}
Check: Lounge spans y 12-20, Bedroom and Bathroom start at y 20, so they touch but do not overlap; every room stays within 20 x 30.

The actual requested layout should satisfy the user's requirements as closely as possible.`;

// Gemini responseSchema (OpenAPI subset). Mirrors the shared layout format exactly.
const LAYOUT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    plot: {
      type: 'OBJECT',
      properties: { width_ft: { type: 'NUMBER' }, length_ft: { type: 'NUMBER' } },
      required: ['width_ft', 'length_ft']
    },
    rooms: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          type: { type: 'STRING', enum: ROOM_TYPES },
          x_ft: { type: 'NUMBER' },
          y_ft: { type: 'NUMBER' },
          width_ft: { type: 'NUMBER' },
          length_ft: { type: 'NUMBER' },
          door: {
            type: 'OBJECT',
            properties: {
              wall: { type: 'STRING', enum: ['N', 'S', 'E', 'W'] },
              offset_ft: { type: 'NUMBER' }
            },
            required: ['wall', 'offset_ft']
          }
        },
        required: ['name', 'type', 'x_ft', 'y_ft', 'width_ft', 'length_ft', 'door']
      }
    },
    notes: { type: 'STRING' }
  },
  required: ['plot', 'rooms', 'notes']
};

function buildGeneratePrompt(plot, requirements) {
  return `Plot (fixed — do not change): width_ft = ${plot.width}, length_ft = ${plot.length}.
The street / front is at y = 0.

User requirements (English, Urdu or Roman Urdu):
"""
${requirements}
"""

Return the complete layout JSON for this plot.`;
}

function buildEditPrompt(plot, layout, request) {
  return `Here is the CURRENT layout JSON for a fixed plot of width_ft = ${plot.width_ft}, length_ft = ${plot.length_ft}:
${JSON.stringify(layout)}

The user wants this change (English, Urdu or Roman Urdu):
"""
${request}
"""

Apply the change and return the COMPLETE updated layout JSON (all rooms, not just changed ones).
Keep the plot dimensions exactly the same. Keep unaffected rooms where they are when possible.
Re-check that no rooms overlap and every room stays inside the plot. If the change cannot fit, explain the compromise in notes.`;
}

function buildRepairPrompt(plot, layout, issues) {
  return `The following layout JSON for a fixed plot of width_ft = ${plot.width_ft}, length_ft = ${plot.length_ft} has geometry problems:
${JSON.stringify(layout)}

Problems found by the validator:
${issues.map((i) => `- ${i}`).join('\n')}

Fix these problems and return the COMPLETE corrected layout JSON. Room rectangles must not overlap (touching edges is fine) and must stay inside the plot. Keep the same rooms where possible.`;
}


/* =====================================================================
   8. GEMINI REST API FUNCTIONS
   Direct browser fetch to the official Gemini REST endpoint.
   ===================================================================== */

function apiError(kind, message, extra = {}) {
  const err = new Error(message);
  err.kind = kind;
  Object.assign(err, extra);
  return err;
}

// Removes the API key from any text before it can be displayed.
function sanitize(text, key = state.apiKey) {
  let out = String(text || '');
  if (key) out = out.split(key).join('[hidden]');
  return out;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw apiError('timeout', `The request to Gemini timed out after ${Math.round(timeoutMs / 1000)} seconds. Check your connection and try again.`);
    }
    throw apiError('network', 'Could not reach the Gemini API. Check your internet connection (or a firewall / ad-blocker) and try again.');
  } finally {
    clearTimeout(timer);
  }
}

async function readErrorMessage(res) {
  try {
    const data = await res.json();
    return (data && data.error && data.error.message) || res.statusText || '';
  } catch (err) {
    return res.statusText || '';
  }
}

// Maps an HTTP error to a user-friendly error with retry / fallback hints.
function classifyHttpError(status, message, key = state.apiKey) {
  const m = String(message || '').toLowerCase();
  if (status === 400 && (m.includes('api key not valid') || m.includes('api_key_invalid') || m.includes('api key expired') || m.includes('api key not found'))) {
    return apiError('auth', 'Gemini rejected the API key (invalid or expired). Open Settings and check or replace the key.');
  }
  if (status === 401 || status === 403) {
    return apiError('permission', `Gemini refused the request (HTTP ${status}). The key may be restricted, disabled or expired, or the Generative Language API is not enabled for it.`);
  }
  if (status === 404) {
    return apiError('model', 'The requested Gemini model is not available for this key.', { modelUnavailable: true });
  }
  if (status === 400 && m.includes('model') && (m.includes('not found') || m.includes('not supported') || m.includes('unsupported') || m.includes('not available'))) {
    return apiError('model', 'The requested Gemini model is not supported for this request.', { modelUnavailable: true });
  }
  if (status === 400 && (m.includes('schema') || m.includes('unknown name') || m.includes('invalid json payload'))) {
    return apiError('schema', 'Gemini did not accept the structured-output schema.', { schemaUnsupported: true });
  }
  if (status === 429) {
    return apiError('rate', 'Gemini rate limit or quota reached (HTTP 429). Wait a minute and try again, or use Load Sample.', { retryable: true });
  }
  if (status >= 500) {
    return apiError('server', `Gemini service error (HTTP ${status}). Please try again shortly.`, { retryable: true });
  }
  return apiError('api', `Gemini returned an error (HTTP ${status}): ${sanitize(message, key).slice(0, 200)}`);
}

function buildRequestBody(userText, useSchema) {
  const generationConfig = {
    temperature: 0.3,
    maxOutputTokens: 8192,
    responseMimeType: 'application/json'
  };
  if (useSchema) generationConfig.responseSchema = LAYOUT_SCHEMA;
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    generationConfig
  };
}

// Pulls the JSON layout out of a generateContent response, handling all failure shapes.
function extractLayoutJson(data) {
  if (!data || typeof data !== 'object') throw apiError('format', 'Gemini returned an unexpected response format.');
  if (data.promptFeedback && data.promptFeedback.blockReason) {
    throw apiError('blocked', `Gemini blocked this request (${data.promptFeedback.blockReason}). Try rephrasing your requirements.`);
  }
  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!candidate) throw apiError('empty', 'Gemini returned an empty response. Please try again.');
  if (['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'RECITATION'].includes(candidate.finishReason)) {
    throw apiError('blocked', `Gemini stopped the response (${candidate.finishReason}). Try rephrasing your requirements.`);
  }
  const parts = (candidate.content && Array.isArray(candidate.content.parts)) ? candidate.content.parts : [];
  let text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  if (candidate.finishReason === 'MAX_TOKENS') {
    throw apiError('truncated', 'Gemini’s answer was cut off (too long). Try fewer rooms or simpler requirements.');
  }
  if (!text) throw apiError('empty', 'Gemini returned no layout text. Please try again.');
  // Defensive: strip markdown fences and anything outside the outer braces.
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last <= first) throw apiError('json', 'Gemini’s answer was not valid JSON. Please try again.');
  try {
    return JSON.parse(text.slice(first, last + 1));
  } catch (err) {
    throw apiError('json', 'Gemini’s answer was not valid JSON (it may be truncated). Please try again.');
  }
}

// One model, with limited retries for temporary errors only.
async function requestModel(model, userText) {
  const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
  let useSchema = true;
  let retried = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': state.apiKey },
      body: JSON.stringify(buildRequestBody(userText, useSchema))
    });
    if (res.ok) {
      let data;
      try { data = await res.json(); } catch (err) { throw apiError('format', 'Gemini returned an unreadable response.'); }
      return extractLayoutJson(data);
    }
    const message = await readErrorMessage(res);
    const err = classifyHttpError(res.status, message);
    if (err.schemaUnsupported && useSchema) { useSchema = false; continue; } // retry without schema
    if (err.retryable && !retried) { retried = true; await sleep(2500); continue; } // one retry
    throw err; // auth / permission / model errors are never retried here
  }
  throw apiError('api', 'Gemini request failed after retries.');
}

// If both requested models are unavailable, look for another Flash model on this key.
async function discoverFlashModel(alreadyTried) {
  try {
    const res = await fetchWithTimeout(`${API_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': state.apiKey } }, 20000);
    if (!res.ok) return null;
    const data = await res.json();
    const names = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => n.includes('flash') && !/(image|tts|audio|live|embedding|vision|thinking)/.test(n) && !alreadyTried.includes(n));
    const score = (n) => (/(preview|exp)/.test(n) ? 2 : 0) + (n.includes('lite') ? 1 : 0);
    names.sort((a, b) => score(a) - score(b));
    return names[0] || null;
  } catch (err) {
    return null;
  }
}

// Calls Gemini with model fallback. Returns { layout, model }.
async function callGemini(userText) {
  const candidates = [...new Set([state.workingModel, PRIMARY_MODEL, FALLBACK_MODEL].filter(Boolean))];
  let lastError = null;
  for (const model of candidates) {
    try {
      const layout = await requestModel(model, userText);
      state.workingModel = model;
      return { layout, model };
    } catch (err) {
      lastError = err;
      if (!err.modelUnavailable) throw err;
    }
  }
  const discovered = await discoverFlashModel(candidates);
  if (discovered) {
    const layout = await requestModel(discovered, userText);
    state.workingModel = discovered;
    return { layout, model: discovered };
  }
  throw lastError || apiError('model', 'No compatible Gemini Flash model is available for this key.');
}

function setBusy(busy, label = 'Generating…') {
  state.busy = busy;
  dom.generateBtn.disabled = busy;
  dom.sampleBtn.disabled = busy;
  dom.editBtn.disabled = busy;
  dom.undoBtn.disabled = busy || !state.previous;
  if (busy) {
    dom.generateBtn.textContent = '';
    const spin = document.createElement('span');
    spin.className = 'spinner';
    dom.generateBtn.append(spin, document.createTextNode(` ${label}`));
  } else {
    dom.generateBtn.textContent = '✦ Generate Design';
  }
}

// Main "Generate Design" flow.
async function generateLayout() {
  if (state.busy) return;
  clearMessage(dom.formMessage);
  const plot = readPlotInputs();
  if (!plot.ok) {
    showMessage(dom.formMessage, plot.message, 'error');
    dom.plotWidth.focus();
    return;
  }
  const requirements = dom.requirements.value.trim();
  if (!requirements) {
    showMessage(dom.formMessage, 'Please describe the home you want (or click an example).', 'error');
    dom.requirements.focus();
    return;
  }
  if (requirements.length > MAX_REQUIREMENT_CHARS) {
    showMessage(dom.formMessage, `Please keep requirements under ${MAX_REQUIREMENT_CHARS} characters.`, 'error');
    return;
  }
  if (!state.apiKey) {
    setStatus('keyRequired');
    showMessage(dom.formMessage, 'A Gemini API key is needed for AI generation. Add one in Settings, or click Load Sample to see a built-in example.', 'error');
    return;
  }

  setBusy(true);
  setStatus('generating');
  showMessage(dom.formMessage, 'Sending your plot size and requirements to Google Gemini…', 'info');
  try {
    const plotObj = { width_ft: plot.width, length_ft: plot.length };
    const { layout: raw, model } = await callGemini(buildGeneratePrompt(plot, requirements));
    let result = validateLayout(raw, plot);
    if (!result.renderable) throw apiError('invalid', `Gemini’s layout could not be used: ${result.errors.join(' ')}`);

    let usedModel = model;
    let repairNote = '';
    if (result.overlaps.length) {
      // One automatic repair attempt, sending the detected issues back to Gemini.
      showMessage(dom.formMessage, 'Overlapping rooms detected — asking Gemini once to repair the layout…', 'info');
      try {
        const repaired = await callGemini(buildRepairPrompt(plotObj, result.layout, result.errors));
        const repairedResult = validateLayout(repaired.layout, plot);
        if (repairedResult.renderable && repairedResult.overlaps.length < result.overlaps.length) {
          result = repairedResult;
          usedModel = repaired.model;
          repairNote = repairedResult.overlaps.length ? ' A repair request reduced, but did not remove, the overlaps.' : ' Overlaps were fixed by one AI repair request.';
        } else {
          repairNote = ' One AI repair attempt did not fix the overlaps, so the original problems are shown.';
        }
      } catch (err) {
        repairNote = ` The repair request failed (${err.message}), so the original problems are shown.`;
      }
    }

    state.previous = null;
    applyLayout(result, 'ai', usedModel);
    setStatus('generated');
    const needsRevision = result.errors.length > 0;
    showMessage(dom.formMessage, needsRevision
      ? `AI layout generated with ${result.errors.length} issue(s) — see Validation.${repairNote}`
      : `AI layout generated by ${usedModel}.${repairNote}`, needsRevision ? 'error' : 'ok');
  } catch (err) {
    setStatus('error');
    const kept = state.layout ? ' Your previous layout has been kept.' : '';
    showMessage(dom.formMessage, `${sanitize(err.message)}${kept} You can click Load Sample for a demo layout.`, 'error');
  } finally {
    setBusy(false);
  }
}


/* =====================================================================
   9. LAYOUT VALIDATION
   Never trust the AI. Everything rendered must pass through here.
   ===================================================================== */

function wallLength(room, wall) {
  return (wall === 'N' || wall === 'S') ? room.width_ft : room.length_ft;
}

// Nominal 3 ft door; smaller opening on narrow walls.
function doorWidthFor(wallLen) {
  return Math.min(NOMINAL_DOOR_WIDTH, Math.max(wallLen - 1, wallLen * 0.6));
}

// Returns the door opening geometry in plot coordinates, or null.
function doorSegment(room) {
  if (!room.door) return null;
  const { wall, offset_ft: off } = room.door;
  const width = doorWidthFor(wallLength(room, wall));
  const x0 = room.x_ft, y0 = room.y_ft, x1 = room.x_ft + room.width_ft, y1 = room.y_ft + room.length_ft;
  if (wall === 'N') return { wall, orientation: 'h', line: y0, start: x0 + off, end: x0 + off + width, width, hinge: { x: x0 + off, y: y0 }, along: { x: 1, y: 0 }, inward: { x: 0, y: 1 } };
  if (wall === 'S') return { wall, orientation: 'h', line: y1, start: x0 + off, end: x0 + off + width, width, hinge: { x: x0 + off, y: y1 }, along: { x: 1, y: 0 }, inward: { x: 0, y: -1 } };
  if (wall === 'W') return { wall, orientation: 'v', line: x0, start: y0 + off, end: y0 + off + width, width, hinge: { x: x0, y: y0 + off }, along: { x: 0, y: 1 }, inward: { x: 1, y: 0 } };
  return { wall, orientation: 'v', line: x1, start: y0 + off, end: y0 + off + width, width, hinge: { x: x1, y: y0 + off }, along: { x: 0, y: 1 }, inward: { x: -1, y: 0 } };
}

function validateDoor(door, room, warnings) {
  const isOpen = OPEN_TYPES.has(room.type);
  if (!door || typeof door !== 'object') {
    if (!isOpen) warnings.push(`"${room.name}" has no door information, so no opening is drawn.`);
    return null;
  }
  const wall = typeof door.wall === 'string' ? door.wall.trim().toUpperCase() : '';
  if (!['N', 'S', 'E', 'W'].includes(wall)) {
    warnings.push(`"${room.name}" has an invalid door wall ("${String(door.wall).slice(0, 10)}"), so no opening is drawn.`);
    return null;
  }
  const len = wallLength(room, wall);
  const width = doorWidthFor(len);
  const maxOffset = Math.max(0, len - width);
  let offset = Number(door.offset_ft);
  if (!Number.isFinite(offset)) {
    offset = maxOffset / 2;
    warnings.push(`"${room.name}" door offset was not a number; the door was centred on its ${wall} wall.`);
  } else if (offset < 0 || offset > maxOffset + EPS) {
    const clamped = clamp(offset, 0, maxOffset);
    if (!isOpen) warnings.push(`"${room.name}" door offset ${round2(offset)} ft did not fit its ${wall} wall and was moved to ${round2(clamped)} ft.`);
    offset = clamped;
  }
  return { wall, offset_ft: round2(offset) };
}

// Axis-aligned rectangle intersection. Touching edges (zero-width intersection) is allowed.
function findRoomOverlaps(rooms) {
  const overlaps = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i], b = rooms[j];
      const ix = Math.min(a.x_ft + a.width_ft, b.x_ft + b.width_ft) - Math.max(a.x_ft, b.x_ft);
      const iy = Math.min(a.y_ft + a.length_ft, b.y_ft + b.length_ft) - Math.max(a.y_ft, b.y_ft);
      if (ix > EPS && iy > EPS) overlaps.push({ a: i, b: j, area: round2(ix * iy) });
    }
  }
  return overlaps;
}

const SIZE_RULES = {
  bedroom: { minArea: 70, minSide: 7 },
  bathroom: { minArea: 20, minSide: 4 },
  kitchen: { minArea: 40, minSide: 5 },
  drawing: { minArea: 80, minSide: 8 },
  lounge: { minArea: 80, minSide: 8 },
  carporch: { minArea: 120, minSide: 8.5 },
  corridor: { minSide: 3.5 },
  store: { minSide: 3 },
  other: { minSide: 3 },
  lawn: { minSide: 3 }
};

function checkRoomSizes(rooms, warnings) {
  rooms.forEach((r) => {
    const rule = SIZE_RULES[r.type];
    if (!rule) return;
    const area = r.width_ft * r.length_ft;
    const minSide = Math.min(r.width_ft, r.length_ft);
    if (rule.minArea && area < rule.minArea) {
      warnings.push(`"${r.name}" looks small for a ${TYPE_LABELS[r.type].toLowerCase()} (${Math.round(area)} sq ft). Advisory only.`);
    } else if (minSide < rule.minSide) {
      warnings.push(`"${r.name}" looks narrow (${round2(minSide)} ft). Advisory only.`);
    }
  });
}

function checkOpenSpacesAtFront(rooms, warnings) {
  rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type) && r.y_ft > EPS) {
      warnings.push(`"${r.name}" (${TYPE_LABELS[r.type].toLowerCase()}) is not at the front of the plot (starts at y = ${round2(r.y_ft)} ft).`);
    }
  });
}

function pointInRoom(px, py, r) {
  return px > r.x_ft + EPS && px < r.x_ft + r.width_ft - EPS && py > r.y_ft + EPS && py < r.y_ft + r.length_ft - EPS;
}

function sharesEdge(a, b) {
  const yOverlap = Math.min(a.y_ft + a.length_ft, b.y_ft + b.length_ft) - Math.max(a.y_ft, b.y_ft);
  const xOverlap = Math.min(a.x_ft + a.width_ft, b.x_ft + b.width_ft) - Math.max(a.x_ft, b.x_ft);
  const touchX = Math.abs(a.x_ft + a.width_ft - b.x_ft) < EPS || Math.abs(b.x_ft + b.width_ft - a.x_ft) < EPS;
  const touchY = Math.abs(a.y_ft + a.length_ft - b.y_ft) < EPS || Math.abs(b.y_ft + b.length_ft - a.y_ft) < EPS;
  return (touchX && yOverlap > 1) || (touchY && xOverlap > 1);
}

// Basic door-access check: where does each door lead, and can every room be reached from the street?
function checkDoorAccess(rooms, plot, warnings) {
  const W = plot.width_ft, L = plot.length_ft;
  const adjacency = rooms.map(() => new Set());
  const streetLinked = new Set();

  rooms.forEach((room, i) => {
    const isOpen = OPEN_TYPES.has(room.type);
    if (isOpen && room.y_ft <= EPS) streetLinked.add(i); // open front spaces touch the street
    const seg = doorSegment(room);
    if (!seg) return;
    const midX = seg.hinge.x + seg.along.x * seg.width / 2;
    const midY = seg.hinge.y + seg.along.y * seg.width / 2;
    const px = midX - seg.inward.x * 0.5; // step 0.5 ft outside the room
    const py = midY - seg.inward.y * 0.5;
    if (px < 0 || px > W || py < 0 || py > L) {
      if (py < 0) streetLinked.add(i);
      else if (!isOpen) warnings.push(`"${room.name}" door opens onto the plot's ${px < 0 ? 'left' : px > W ? 'right' : 'rear'} boundary wall.`);
      return;
    }
    const target = rooms.findIndex((other, j) => j !== i && pointInRoom(px, py, other));
    if (target === -1) {
      if (!isOpen) warnings.push(`"${room.name}" door opens into unallocated space, not into another room.`);
      return;
    }
    adjacency[i].add(target);
    adjacency[target].add(i);
  });

  // Open spaces have no walls, so adjacent open spaces connect directly.
  rooms.forEach((a, i) => {
    rooms.forEach((b, j) => {
      if (j > i && OPEN_TYPES.has(a.type) && OPEN_TYPES.has(b.type) && sharesEdge(a, b)) {
        adjacency[i].add(j);
        adjacency[j].add(i);
      }
    });
  });

  // Breadth-first search from the street.
  const reached = new Set(streetLinked);
  const queue = [...streetLinked];
  while (queue.length) {
    const cur = queue.shift();
    adjacency[cur].forEach((n) => { if (!reached.has(n)) { reached.add(n); queue.push(n); } });
  }
  rooms.forEach((room, i) => {
    if (!reached.has(i)) warnings.push(`"${room.name}" may not be reachable from the street through the drawn doors (simplified check).`);
  });
}

/**
 * validateLayout(rawLayout, requestedPlot)
 * Returns { layout, warnings, errors, renderable, overlaps, flagged, needsRevision }.
 * - Keeps the user's requested plot size.
 * - Trims partially outside rooms (with a warning); rejects invalid rooms (never invents replacements).
 * - Detects overlaps but does NOT move rooms to hide them.
 */
function validateLayout(raw, requestedPlot) {
  const warnings = [];
  const errors = [];
  const fail = (msg) => ({ layout: null, warnings, errors: [...errors, msg], renderable: false, overlaps: [], flagged: new Set(), needsRevision: true });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('The response is not a JSON object.');
  if (!raw.plot || typeof raw.plot !== 'object') return fail('The response has no "plot" object.');
  if (!Array.isArray(raw.rooms)) return fail('The response has no "rooms" list.');

  const W = Number(requestedPlot.width);
  const L = Number(requestedPlot.length);
  if (!Number.isFinite(W) || !Number.isFinite(L) || W <= 0 || L <= 0) return fail('The requested plot size is invalid.');

  const rw = Number(raw.plot.width_ft);
  const rl = Number(raw.plot.length_ft);
  if (!Number.isFinite(rw) || !Number.isFinite(rl)) {
    warnings.push(`The returned plot size was not numeric; your requested ${W} × ${L} ft plot was used.`);
  } else if (Math.abs(rw - W) > EPS || Math.abs(rl - L) > EPS) {
    warnings.push(`The AI returned a ${rw} × ${rl} ft plot; your requested ${W} × ${L} ft plot was kept.`);
  }

  let list = raw.rooms;
  if (list.length > MAX_ROOMS) {
    warnings.push(`Only the first ${MAX_ROOMS} of ${list.length} rooms were used (performance limit).`);
    list = list.slice(0, MAX_ROOMS);
  }

  const rooms = [];
  list.forEach((r, i) => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      errors.push(`Room ${i + 1} is not a valid object and was skipped.`);
      return;
    }
    let name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (!name) {
      name = `Room ${i + 1}`;
      warnings.push(`Room ${i + 1} had no name; it is shown as "${name}".`);
    }
    let type = typeof r.type === 'string' ? r.type.trim().toLowerCase() : '';
    if (!ROOM_TYPES.includes(type)) {
      warnings.push(`"${name}" had an unknown type ("${String(r.type).slice(0, 20)}"); it is shown as "other".`);
      type = 'other';
    }
    const x = Number(r.x_ft), y = Number(r.y_ft), w = Number(r.width_ft), l = Number(r.length_ft);
    if (![x, y, w, l].every(Number.isFinite)) {
      errors.push(`"${name}" has missing or non-numeric coordinates and was skipped.`);
      return;
    }
    if (w <= 0 || l <= 0) {
      errors.push(`"${name}" has zero or negative size and was skipped.`);
      return;
    }
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(W, x + w), y1 = Math.min(L, y + l);
    if (x1 - x0 < 1 || y1 - y0 < 1) {
      errors.push(`"${name}" lies outside the plot (or is too thin once trimmed) and was skipped.`);
      return;
    }
    const room = { name, type, x_ft: round2(x0), y_ft: round2(y0), width_ft: round2(x1 - x0), length_ft: round2(y1 - y0), door: null };
    if (Math.abs(x0 - x) > EPS || Math.abs(y0 - y) > EPS || Math.abs(x1 - (x + w)) > EPS || Math.abs(y1 - (y + l)) > EPS) {
      warnings.push(`"${name}" extended outside the plot and was trimmed to ${room.width_ft} × ${room.length_ft} ft.`);
    }
    room.door = validateDoor(r.door, room, warnings);
    rooms.push(room);
  });

  if (!rooms.length) return fail('No usable rooms were found.');

  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 1500) : '';
  const layout = { plot: { width_ft: W, length_ft: L }, rooms, notes };

  const overlaps = findRoomOverlaps(rooms);
  const flagged = new Set();
  overlaps.forEach(({ a, b, area }) => {
    flagged.add(a);
    flagged.add(b);
    errors.push(`Overlap: "${rooms[a].name}" and "${rooms[b].name}" overlap by ${area} sq ft.`);
  });

  checkRoomSizes(rooms, warnings);
  checkOpenSpacesAtFront(rooms, warnings);
  checkDoorAccess(rooms, layout.plot, warnings);

  return { layout, warnings, errors, renderable: true, overlaps, flagged, needsRevision: errors.length > 0 };
}


/* =====================================================================
   10. AREA CALCULATIONS
   ===================================================================== */

// Exact area of the union of rectangles (coordinate compression). Used when rooms overlap.
function rectUnionArea(rooms) {
  const xs = [...new Set(rooms.flatMap((r) => [r.x_ft, r.x_ft + r.width_ft]))].sort((a, b) => a - b);
  const ys = [...new Set(rooms.flatMap((r) => [r.y_ft, r.y_ft + r.length_ft]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (rooms.some((r) => cx > r.x_ft && cx < r.x_ft + r.width_ft && cy > r.y_ft && cy < r.y_ft + r.length_ft)) {
        area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
      }
    }
  }
  return area;
}

function calculateAreas(layout, overlaps) {
  const plot = layout.plot.width_ft * layout.plot.length_ft;
  let covered = 0, open = 0;
  layout.rooms.forEach((r) => {
    const a = r.width_ft * r.length_ft;
    if (OPEN_TYPES.has(r.type)) open += a; else covered += a;
  });
  const reliable = overlaps.length === 0;
  const allocated = reliable ? covered + open : rectUnionArea(layout.rooms);
  return { plot, covered, open, unallocated: Math.max(0, plot - allocated), reliable };
}

function renderStats() {
  const { layout, validation } = state;
  const a = calculateAreas(layout, validation.overlaps);
  dom.statRooms.textContent = String(layout.rooms.length);
  dom.statPlot.textContent = fmtArea(a.plot);
  dom.statCovered.textContent = a.reliable ? fmtArea(a.covered) : `${fmtArea(a.covered)} ⚠ unreliable (overlaps)`;
  dom.statOpen.textContent = a.reliable ? fmtArea(a.open) : `${fmtArea(a.open)} ⚠ unreliable`;
  dom.statUnallocated.textContent = fmtArea(a.unallocated);
  dom.statCovered.classList.toggle('unreliable', !a.reliable);
  dom.statOpen.classList.toggle('unreliable', !a.reliable);
}

function renderRoomSchedule() {
  const { layout, validation } = state;
  dom.roomTableBody.textContent = '';
  layout.rooms.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (validation.flagged.has(i)) tr.className = 'row-flagged';
    const cells = [
      String(i + 1),
      null, // name cell built below (swatch + text)
      TYPE_LABELS[r.type] + (OPEN_TYPES.has(r.type) ? ' (open)' : ''),
      fmtFt(r.width_ft),
      fmtFt(r.length_ft),
      fmtArea(r.width_ft * r.length_ft)
    ];
    cells.forEach((text, c) => {
      const td = document.createElement('td');
      if (c === 1) {
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = ROOM_COLORS[r.type];
        td.append(sw, document.createTextNode(r.name + (validation.flagged.has(i) ? ' ⚠ overlap' : '')));
        td.dir = 'auto';
      } else {
        td.textContent = text;
      }
      tr.appendChild(td);
    });
    dom.roomTableBody.appendChild(tr);
  });
}

function renderValidation() {
  const v = state.validation;
  dom.warningList.textContent = '';
  if (v.errors.length) {
    dom.validationSummary.textContent = `⚠ Needs revision — ${v.errors.length} issue(s). Not a validated plan.`;
    dom.validationSummary.className = 'validation-summary bad';
  } else if (v.warnings.length) {
    dom.validationSummary.textContent = `✓ No overlaps; all rooms inside the plot. ${v.warnings.length} advisory warning(s).`;
    dom.validationSummary.className = 'validation-summary warn';
  } else {
    dom.validationSummary.textContent = '✓ Basic geometry checks passed (no overlaps, all rooms inside the plot, doors lead somewhere).';
    dom.validationSummary.className = 'validation-summary ok';
  }
  v.errors.forEach((t) => addListItem(dom.warningList, `Error: ${t}`, 'issue-error'));
  v.warnings.forEach((t) => addListItem(dom.warningList, `Advisory: ${t}`, 'issue-warn'));
}

function addListItem(list, text, cls) {
  const li = document.createElement('li');
  li.textContent = text;
  if (cls) li.className = cls;
  li.dir = 'auto';
  list.appendChild(li);
}

function renderSourceInfo() {
  const { source, modelUsed, validation, layout } = state;
  let text, cls;
  if (source === 'sample') { text = 'Sample layout — not AI-generated.'; cls = 'badge-sample'; }
  else if (source === 'ai-edit') { text = `AI-edited layout · ${modelUsed}`; cls = 'badge-ai'; }
  else { text = `AI-generated layout · ${modelUsed}`; cls = 'badge-ai'; }
  if (validation.needsRevision) { text += ' · ⚠ needs revision'; cls = 'badge-revision'; }
  dom.sourceBadge.textContent = text;
  dom.sourceBadge.className = `source-badge ${cls}`;
  dom.notesText.textContent = layout.notes || '—';
  dom.modelUsed.textContent = source === 'sample'
    ? 'These notes belong to the built-in sample. No AI was used.'
    : `Generated by Google Gemini (${modelUsed}). AI output may contain mistakes.`;
}

// Applies a validated layout to the whole app: one source of truth for every view.
function applyLayout(validation, source, model = '') {
  state.layout = validation.layout;
  state.validation = validation;
  state.source = source;
  state.modelUsed = model;
  state.layoutVersion += 1;
  drawPlan();
  renderStats();
  renderRoomSchedule();
  renderValidation();
  renderSourceInfo();
  updateCost();
  dom.undoBtn.disabled = state.busy || !state.previous;
  if (three.ready && state.activeTab === '3d') buildHouseModel();
}

function loadSample(fromButton = true) {
  if (state.busy) return;
  const sample = JSON.parse(JSON.stringify(SAMPLE_LAYOUT));
  const result = validateLayout(sample, { width: sample.plot.width_ft, length: sample.plot.length_ft });
  setPlotInputs(sample.plot.width_ft, sample.plot.length_ft);
  state.previous = null;
  applyLayout(result, 'sample');
  if (fromButton) {
    setStatus('sample');
    showMessage(dom.formMessage, 'Sample layout loaded — not AI-generated. No request was sent to Gemini.', 'info');
  }
}


/* =====================================================================
   11. 2D CANVAS RENDERER
   ===================================================================== */

let planCtx = null;

function drawPlan() {
  const canvas = dom.planCanvas;
  const rect = canvas.parentElement.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return; // tab hidden
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  if (!planCtx) planCtx = canvas.getContext('2d');
  planCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawFloorPlan(planCtx, rect.width, rect.height, {});
}

function drawLegend(ctx, layout, flagged, x, y, maxWidth) {
  const types = ROOM_TYPES.filter((t) => layout.rooms.some((r) => r.type === t));
  const items = types.map((t) => ({ label: TYPE_LABELS[t], color: ROOM_COLORS[t] }));
  if (flagged.size) items.push({ label: 'Overlap (needs revision)', color: '#e5484d' });
  ctx.font = `12px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let cx = x, cy = y + 8;
  items.forEach((item) => {
    const w = 18 + ctx.measureText(item.label).width + 14;
    if (cx + w > x + maxWidth && cx > x) { cx = x; cy += 20; }
    ctx.fillStyle = item.color;
    ctx.fillRect(cx, cy - 6, 12, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 0.5, cy - 5.5, 11, 11);
    ctx.fillStyle = '#333';
    ctx.fillText(item.label, cx + 17, cy);
    cx += w;
  });
  return cy + 10;
}

// Splits text into at most `maxLines` lines that fit `maxWidth`. Returns null if impossible.
function wrapText(ctx, text, maxWidth, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) current = test;
    else {
      if (!current) return null; // single word too long
      lines.push(current);
      current = word;
      if (ctx.measureText(current).width > maxWidth) return null;
    }
  }
  if (current) lines.push(current);
  return lines.length <= maxLines ? lines : null;
}

// Front gate position (shared by 2D and 3D so they always agree).
function gateRange(layout) {
  const W = layout.plot.width_ft;
  const porch = layout.rooms.find((r) => r.type === 'carporch' && r.y_ft <= EPS && r.width_ft >= 6);
  let start, end;
  if (porch) { start = porch.x_ft + 1; end = porch.x_ft + porch.width_ft - 1; }
  else { start = W / 2 - 2; end = W / 2 + 2; }
  return { start: clamp(start, 0.5, W - 1.5), end: clamp(end, 1.5, W - 0.5) };
}

/**
 * drawFloorPlan(ctx, width, height, opts)
 * Draws the current layout to any 2D context (screen canvas or export canvas).
 * Uniform scale keeps proportions; the street is drawn at the bottom.
 */
function drawFloorPlan(ctx, cw, ch, opts) {
  const layout = state.layout;
  ctx.save();
  ctx.fillStyle = '#fbfaf5';
  ctx.fillRect(0, 0, cw, ch);

  if (!layout) {
    ctx.fillStyle = '#6b6b6b';
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('No layout yet — load the sample or generate a design.', cw / 2, ch / 2);
    ctx.restore();
    return;
  }

  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const flagged = state.validation ? state.validation.flagged : new Set();
  let top = 12;

  if (opts.forExport) {
    ctx.fillStyle = '#1c3a2a';
    ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Naqsha | نقشہ — Concept floor plan', 20, 38);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = '#5d5d5a';
    const src = state.source === 'sample' ? 'Sample layout — not AI-generated' : `AI-generated (${state.modelUsed})`;
    ctx.fillText(`${src} · Plot ${W} × ${L} ft · ${state.validation.needsRevision ? 'NEEDS REVISION (see warnings)' : 'basic geometry checks passed'}`, 20, 62);
    top = 78;
  }

  top = drawLegend(ctx, layout, flagged, 16, top, cw - 32) + 6;

  const leftReserve = 56, rightReserve = 24, topDim = 28;
  const bottomReserve = opts.forExport ? 100 : 54;
  const availW = cw - leftReserve - rightReserve;
  const availH = ch - top - topDim - bottomReserve;
  const s = Math.max(0.5, Math.min(availW / W, availH / L));
  const pw = W * s, ph = L * s;
  const ox = leftReserve + (availW - pw) / 2;
  const oy = top + topDim;
  const P = (x, y) => [ox + x * s, oy + (L - y) * s]; // plot coords -> canvas

  // Plot ground with a light 5 ft grid.
  ctx.fillStyle = '#f1eee2';
  ctx.fillRect(ox, oy, pw, ph);
  ctx.strokeStyle = 'rgba(28,58,42,0.07)';
  ctx.lineWidth = 1;
  for (let gx = 5; gx < W; gx += 5) { const [x] = P(gx, 0); ctx.beginPath(); ctx.moveTo(x, oy); ctx.lineTo(x, oy + ph); ctx.stroke(); }
  for (let gy = 5; gy < L; gy += 5) { const [, y] = P(0, gy); ctx.beginPath(); ctx.moveTo(ox, y); ctx.lineTo(ox + pw, y); ctx.stroke(); }

  // Room fills.
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    const w = r.width_ft * s, h = r.length_ft * s;
    ctx.fillStyle = ROOM_COLORS[r.type];
    ctx.globalAlpha = flagged.size ? 0.85 : 1;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    if (flagged.has(i)) {
      // Red diagonal hatch on overlapping rooms (not colour alone: also ⚠ in labels/schedule).
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.strokeStyle = 'rgba(229,72,77,0.45)';
      ctx.lineWidth = 2;
      for (let d = -h; d < w; d += 10) { ctx.beginPath(); ctx.moveTo(x + d, y + h); ctx.lineTo(x + d + h, y); ctx.stroke(); }
      ctx.restore();
    }
  });

  // Room outlines (open spaces dashed).
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.setLineDash(OPEN_TYPES.has(r.type) ? [6, 4] : []);
    ctx.strokeStyle = flagged.has(i) ? '#c62828' : '#2b2b2b';
    ctx.lineWidth = flagged.has(i) ? 3 : 2;
    ctx.strokeRect(x, y, r.width_ft * s, r.length_ft * s);
  });
  ctx.setLineDash([]);

  // Doors: erase the wall at the opening and draw a door swing.
  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const seg = doorSegment(r);
    if (!seg) return;
    const a = P(seg.hinge.x, seg.hinge.y);
    const b = P(seg.hinge.x + seg.along.x * seg.width, seg.hinge.y + seg.along.y * seg.width);
    ctx.strokeStyle = '#fbfaf5';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    // Swing arc (quarter circle into the room) and door leaf.
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const t = (k / 12) * Math.PI / 2;
      const px = seg.hinge.x + (seg.along.x * Math.cos(t) + seg.inward.x * Math.sin(t)) * seg.width;
      const py = seg.hinge.y + (seg.along.y * Math.cos(t) + seg.inward.y * Math.sin(t)) * seg.width;
      const [cx, cy] = P(px, py);
      if (k === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    const leaf = P(seg.hinge.x + seg.inward.x * seg.width, seg.hinge.y + seg.inward.y * seg.width);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(leaf[0], leaf[1]); ctx.stroke();
  });

  // Plot boundary with front gate gap.
  const gate = gateRange(layout);
  ctx.strokeStyle = '#1c3a2a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  const [gx0, gy0] = P(gate.start, 0);
  const [gx1] = P(gate.end, 0);
  ctx.moveTo(gx0, gy0);
  ctx.lineTo(ox, oy + ph); ctx.lineTo(ox, oy); ctx.lineTo(ox + pw, oy); ctx.lineTo(ox + pw, oy + ph); ctx.lineTo(gx1, gy0);
  ctx.stroke();

  // Room labels: name + size, or a numbered tag if the room is too small.
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    const w = r.width_ft * s, h = r.length_ft * s;
    const cx = x + w / 2, cy = y + h / 2;
    const prefix = flagged.has(i) ? '⚠ ' : '';
    const dims = `${round2(r.width_ft)}×${round2(r.length_ft)} ft`;
    const base = clamp(s * 0.9, 10, 15);
    let drawn = false;
    for (const fs of [base, base - 2, 9]) {
      ctx.font = `600 ${fs}px ${FONT}`;
      const lines = wrapText(ctx, `${prefix}${i + 1}. ${r.name}`, w - 6, 2);
      if (!lines) continue;
      const lineH = fs * 1.2;
      const smallFs = Math.max(8.5, fs - 2);
      const total = lines.length * lineH + smallFs * 1.25;
      ctx.font = `${smallFs}px ${FONT}`;
      if (total > h - 4 || ctx.measureText(dims).width > w - 6) continue;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = flagged.has(i) ? '#8f1d1d' : '#1f1f1f';
      ctx.font = `600 ${fs}px ${FONT}`;
      let ly = cy - total / 2 + lineH / 2;
      lines.forEach((line) => { ctx.fillText(line, cx, ly); ly += lineH; });
      ctx.font = `${smallFs}px ${FONT}`;
      ctx.fillStyle = '#444';
      ctx.fillText(dims, cx, ly - lineH / 2 + smallFs * 0.75);
      drawn = true;
      break;
    }
    if (!drawn) {
      // Numbered tag linked to the room schedule.
      const radius = clamp(Math.min(w, h) / 2 - 1, 6, 10);
      ctx.fillStyle = flagged.has(i) ? '#c62828' : '#1c3a2a';
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${radius > 8 ? 11 : 9}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cx, cy + 0.5);
    }
  });

  // Dimension annotations: width on top, length on the left.
  ctx.strokeStyle = '#555';
  ctx.fillStyle = '#333';
  ctx.lineWidth = 1;
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const dimY = oy - 14;
  ctx.beginPath(); ctx.moveTo(ox, dimY); ctx.lineTo(ox + pw, dimY);
  ctx.moveTo(ox, dimY - 5); ctx.lineTo(ox, dimY + 5); ctx.moveTo(ox + pw, dimY - 5); ctx.lineTo(ox + pw, dimY + 5); ctx.stroke();
  const wLabel = `${W} ft (width)`;
  const wlw = ctx.measureText(wLabel).width + 10;
  ctx.fillStyle = '#fbfaf5'; ctx.fillRect(ox + pw / 2 - wlw / 2, dimY - 8, wlw, 16);
  ctx.fillStyle = '#333'; ctx.fillText(wLabel, ox + pw / 2, dimY);

  const dimX = ox - 18;
  ctx.beginPath(); ctx.moveTo(dimX, oy); ctx.lineTo(dimX, oy + ph);
  ctx.moveTo(dimX - 5, oy); ctx.lineTo(dimX + 5, oy); ctx.moveTo(dimX - 5, oy + ph); ctx.lineTo(dimX + 5, oy + ph); ctx.stroke();
  ctx.save();
  ctx.translate(dimX, oy + ph / 2);
  ctx.rotate(-Math.PI / 2);
  const lLabel = `${L} ft (length)`;
  const llw = ctx.measureText(lLabel).width + 10;
  ctx.fillStyle = '#fbfaf5'; ctx.fillRect(-llw / 2, -8, llw, 16);
  ctx.fillStyle = '#333'; ctx.fillText(lLabel, 0, 0);
  ctx.restore();

  // Street at the front (bottom).
  const streetY = oy + ph + 8;
  ctx.fillStyle = '#6b6f72';
  ctx.fillRect(ox - 10, streetY, pw + 20, 24);
  ctx.strokeStyle = '#f4f1e6';
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ox - 6, streetY + 12); ctx.lineTo(ox + pw + 6, streetY + 12); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  const streetLabel = 'STREET — FRONT (y = 0)';
  const slw = ctx.measureText(streetLabel).width + 12;
  ctx.fillStyle = '#6b6f72'; ctx.fillRect(ox + pw / 2 - slw / 2, streetY + 4, slw, 16);
  ctx.fillStyle = '#fff'; ctx.fillText(streetLabel, ox + pw / 2, streetY + 12);
  ctx.fillStyle = '#1c3a2a';
  ctx.font = `600 10px ${FONT}`;
  ctx.fillText('Gate', (gx0 + gx1) / 2, oy + ph - 7);

  // Disclaimer on export.
  if (opts.forExport) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9a4a07';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText(DISCLAIMER, 20, ch - 46);
    ctx.fillStyle = '#5d5d5a';
    ctx.font = `13px ${FONT}`;
    ctx.fillText('Measurements are conceptual (no wall thickness) and require professional verification before construction. Generated with Naqsha.', 20, ch - 24);
  }
  ctx.restore();
}


/* =====================================================================
   12. THREE.JS INITIALIZATION
   Three.js is loaded with dynamic import() so that a CDN failure only
   disables the 3D tab; the 2D plan keeps working.
   ===================================================================== */

let THREE = null;
let OrbitControlsClass = null;
let PointerLockControlsClass = null;
let VRButtonModule = null;

const three = {
  ready: false,
  failed: false,
  loading: null,
  renderer: null,
  scene: null,
  camera: null,
  orbit: null,
  pointer: null,
  sun: null,
  houseGroup: null,
  clock: null,
  colliders: [],
  builtVersion: -1,
  walkMode: false,
  keys: { forward: false, back: false, left: false, right: false },
  walkStart: null
};

const pointerLockSupported = 'exitPointerLock' in document && !window.matchMedia('(pointer: coarse)').matches;

async function initialize3D() {
  if (three.ready) return true;
  if (three.failed) return false;
  if (three.loading) return three.loading;
  three.loading = (async () => {
    try {
      THREE = await import('three');
      ({ OrbitControls: OrbitControlsClass } = await import('three/addons/controls/OrbitControls.js'));
      ({ PointerLockControls: PointerLockControlsClass } = await import('three/addons/controls/PointerLockControls.js'));
      try { VRButtonModule = await import('three/addons/webxr/VRButton.js'); } catch (err) { VRButtonModule = null; }
      setupScene();
      three.ready = true;
      return true;
    } catch (err) {
      three.failed = true;
      dom.threeMessage.textContent = 'The 3D viewer could not be loaded (Three.js CDN unreachable or WebGL unavailable). The 2D plan, room schedule and exports still work. Check your internet connection and reload to try again.';
      dom.threeMessage.hidden = false;
      dom.walkBtn.disabled = true;
      dom.resetViewBtn.disabled = true;
      return false;
    }
  })();
  return three.loading;
}

function setupScene() {
  const container = dom.threeContainer;
  const width = container.clientWidth || 800;
  const height = container.clientHeight || 500;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e6ede6');

  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1500);

  scene.add(new THREE.HemisphereLight('#ffffff', '#b7c4a8', 0.9));
  const sun = new THREE.DirectionalLight('#fff6e8', 1.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  scene.add(sun.target);

  // Large static ground around the plot.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: '#cbd6c0', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const orbit = new OrbitControlsClass(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.maxPolarAngle = Math.PI / 2 - 0.04; // stay above the ground

  const pointer = new PointerLockControlsClass(camera, renderer.domElement);
  pointer.addEventListener('lock', onPointerLock);
  pointer.addEventListener('unlock', exitWalkMode);

  const houseGroup = new THREE.Group();
  scene.add(houseGroup);

  Object.assign(three, { renderer, scene, camera, orbit, pointer, sun, houseGroup, clock: new THREE.Clock() });

  new ResizeObserver(resize3D).observe(container);
  renderer.setAnimationLoop(animate); // ONE loop for the whole app lifetime (also drives WebXR)
  setupVR();
}

function resize3D() {
  if (!three.renderer) return;
  const w = dom.threeContainer.clientWidth;
  const h = dom.threeContainer.clientHeight;
  if (w < 10 || h < 10) return;
  three.renderer.setSize(w, h);
  three.camera.aspect = w / h;
  three.camera.updateProjectionMatrix();
}

function animate() {
  const dt = Math.min(three.clock.getDelta(), 0.1);
  const presenting = three.renderer.xr.isPresenting;
  if (!presenting && state.activeTab !== '3d') return; // skip work while the 3D tab is hidden
  if (three.walkMode) updateWalk(dt);
  else if (!presenting) three.orbit.update();
  three.renderer.render(three.scene, three.camera);
}


/* =====================================================================
   13. 3D GEOMETRY AND WALL CONSTRUCTION
   ===================================================================== */

const worldZ = (y) => -y; // JSON y (towards back) -> world -Z (see header comment)

function disposeHouse() {
  three.houseGroup.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    }
  });
  three.houseGroup.clear();
  three.colliders = [];
}

function mergeIntervals(intervals) {
  const sorted = intervals.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  sorted.forEach(([a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  });
  return out;
}

function subtractInterval(pieces, cutStart, cutEnd) {
  const out = [];
  pieces.forEach(([a, b]) => {
    if (cutEnd <= a + EPS || cutStart >= b - EPS) { out.push([a, b]); return; }
    if (cutStart > a + EPS) out.push([a, cutStart]);
    if (cutEnd < b - EPS) out.push([cutEnd, b]);
  });
  return out;
}

/**
 * buildWallSegments(layout)
 * Shared-wall builder. Every enclosed room contributes its four edges as
 * intervals on horizontal (constant y) or vertical (constant x) lines.
 * Intervals on the same line are MERGED, so a wall shared by two rooms is
 * built once (no duplicate coplanar geometry, partial overlaps handled).
 * Door openings of ALL rooms are then cut out of the merged walls, so a
 * door opens through the shared wall for both neighbours.
 * Open spaces (lawn, car porch) get no walls. Corridors only get walls
 * where they touch the plot boundary (their other sides come from rooms).
 * Returns { solids, headers } in plot coordinates.
 */
function buildWallSegments(layout) {
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const lines = { h: new Map(), v: new Map() };
  const keyOf = (n) => (Math.round(n * 100) / 100).toFixed(2);
  const add = (o, line, a, b) => {
    const k = keyOf(line);
    if (!lines[o].has(k)) lines[o].set(k, { line: Number(k), intervals: [] });
    lines[o].get(k).intervals.push([a, b]);
  };
  const onBoundary = (o, line) => (o === 'h' ? (line <= EPS || line >= L - EPS) : (line <= EPS || line >= W - EPS));

  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const x0 = r.x_ft, y0 = r.y_ft, x1 = r.x_ft + r.width_ft, y1 = r.y_ft + r.length_ft;
    const edges = [['h', y0, x0, x1], ['h', y1, x0, x1], ['v', x0, y0, y1], ['v', x1, y0, y1]];
    edges.forEach(([o, line, a, b]) => {
      if (r.type === 'corridor' && !onBoundary(o, line)) return;
      add(o, line, a, b);
    });
  });

  // Group door openings by line, merging overlapping openings.
  const openingsByLine = { h: new Map(), v: new Map() };
  layout.rooms.forEach((r) => {
    const seg = doorSegment(r);
    if (!seg) return;
    const k = keyOf(seg.line);
    if (!openingsByLine[seg.orientation].has(k)) openingsByLine[seg.orientation].set(k, []);
    openingsByLine[seg.orientation].get(k).push([seg.start, seg.end]);
  });

  const solids = [], headers = [];
  ['h', 'v'].forEach((o) => {
    lines[o].forEach(({ line, intervals }, k) => {
      const openings = mergeIntervals(openingsByLine[o].get(k) || []);
      mergeIntervals(intervals).forEach(([a, b]) => {
        let pieces = [[a, b]];
        openings.forEach(([s, e]) => {
          pieces = subtractInterval(pieces, s, e);
          const hs = Math.max(a, s), he = Math.min(b, e);
          if (he - hs > 0.1) headers.push({ orientation: o, line, start: hs, end: he });
        });
        pieces.forEach(([s, e]) => {
          if (e - s > 0.05) {
            solids.push({ orientation: o, line, start: s, end: e, capStart: Math.abs(s - a) < EPS, capEnd: Math.abs(e - b) < EPS });
          }
        });
      });
    });
  });
  return { solids, headers };
}

// Creates a wall box between y-levels bottom..top. Horizontal walls are extended
// by half the thickness at true wall ends so corners close neatly (not at door edges).
function addWallBox(seg, bottom, top, thickness, material, collide) {
  let start = seg.start, end = seg.end;
  if (seg.orientation === 'h') {
    if (seg.capStart) start -= thickness / 2;
    if (seg.capEnd) end += thickness / 2;
  }
  const len = end - start;
  const height = top - bottom;
  const mid = (start + end) / 2;
  const geom = seg.orientation === 'h'
    ? new THREE.BoxGeometry(len, height, thickness)
    : new THREE.BoxGeometry(thickness, height, len);
  const mesh = new THREE.Mesh(geom, material);
  if (seg.orientation === 'h') mesh.position.set(mid, bottom + height / 2, worldZ(seg.line));
  else mesh.position.set(seg.line, bottom + height / 2, worldZ(mid));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  three.houseGroup.add(mesh);
  if (collide) {
    // 2D collision box in the world XZ plane.
    if (seg.orientation === 'h') {
      three.colliders.push({ minX: start, maxX: end, minZ: worldZ(seg.line) - thickness / 2, maxZ: worldZ(seg.line) + thickness / 2 });
    } else {
      three.colliders.push({ minX: seg.line - thickness / 2, maxX: seg.line + thickness / 2, minZ: worldZ(end), maxZ: worldZ(start) });
    }
  }
}

function makeLabelSprite(text, warn) {
  const fontPx = 40, pad = 18;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  g.font = `600 ${fontPx}px ${FONT}`;
  const tw = Math.ceil(g.measureText(text).width);
  canvas.width = Math.min(1024, tw + pad * 2);
  canvas.height = fontPx + pad * 1.5;
  g.font = `600 ${fontPx}px ${FONT}`;
  // Rounded label background.
  const r = 16, w = canvas.width, h = canvas.height;
  g.fillStyle = warn ? 'rgba(198,40,40,0.92)' : 'rgba(255,253,247,0.92)';
  g.beginPath();
  g.moveTo(r, 0); g.lineTo(w - r, 0); g.quadraticCurveTo(w, 0, w, r); g.lineTo(w, h - r); g.quadraticCurveTo(w, h, w - r, h);
  g.lineTo(r, h); g.quadraticCurveTo(0, h, 0, h - r); g.lineTo(0, r); g.quadraticCurveTo(0, 0, r, 0);
  g.fill();
  g.fillStyle = warn ? '#ffffff' : '#1c3a2a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  const worldH = 1.5;
  sprite.scale.set(worldH * (w / h), worldH, 1);
  return sprite;
}

/**
 * buildHouseModel()
 * Rebuilds the 3D model from the SAME validated layout used by the 2D plan.
 */
function buildHouseModel() {
  if (!three.ready || !state.layout) return;
  if (three.walkMode) three.pointer.unlock();
  disposeHouse();
  const layout = state.layout;
  const flagged = state.validation.flagged;
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const group = three.houseGroup;

  const wallMat = new THREE.MeshStandardMaterial({ color: '#f6f1e6', roughness: 0.85 });
  const boundaryMat = new THREE.MeshStandardMaterial({ color: '#b9ab92', roughness: 0.9 });
  const floorMats = {};
  const floorMat = (type, warn) => {
    const key = warn ? `${type}-warn` : type;
    if (!floorMats[key]) {
      floorMats[key] = new THREE.MeshStandardMaterial({ color: warn ? '#e8a1a1' : ROOM_COLORS[type], roughness: 0.9 });
    }
    return floorMats[key];
  };

  // Plot ground.
  const plotGround = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ color: '#ebe5d2', roughness: 1 }));
  plotGround.rotation.x = -Math.PI / 2;
  plotGround.position.set(W / 2, 0.01, worldZ(L / 2));
  plotGround.receiveShadow = true;
  group.add(plotGround);

  // Room floors (thin boxes, coloured like the 2D plan).
  layout.rooms.forEach((r, i) => {
    const t = OPEN_TYPES.has(r.type) ? 0.06 : 0.1;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(r.width_ft - 0.04, t, r.length_ft - 0.04), floorMat(r.type, flagged.has(i)));
    floor.position.set(r.x_ft + r.width_ft / 2, t / 2, worldZ(r.y_ft + r.length_ft / 2));
    floor.receiveShadow = true;
    group.add(floor);

    const label = makeLabelSprite(`${flagged.has(i) ? '⚠ ' : ''}${r.name}`, flagged.has(i));
    label.position.set(r.x_ft + r.width_ft / 2, OPEN_TYPES.has(r.type) ? 4 : WALL_HEIGHT + 1.6, worldZ(r.y_ft + r.length_ft / 2));
    group.add(label);
  });

  // Walls (shared-wall merged) with door openings and headers above doors.
  const { solids, headers } = buildWallSegments(layout);
  solids.forEach((seg) => addWallBox(seg, 0, WALL_HEIGHT, WALL_THICKNESS, wallMat, true));
  headers.forEach((seg) => addWallBox({ ...seg, capStart: false, capEnd: false }, DOOR_HEIGHT, WALL_HEIGHT, WALL_THICKNESS, wallMat, false));

  // Low boundary wall with a front gate opening.
  const gate = gateRange(layout);
  const boundary = [
    { orientation: 'h', line: 0, start: 0, end: gate.start, capStart: true, capEnd: false },
    { orientation: 'h', line: 0, start: gate.end, end: W, capStart: false, capEnd: true },
    { orientation: 'h', line: L, start: 0, end: W, capStart: true, capEnd: true },
    { orientation: 'v', line: 0, start: 0, end: L },
    { orientation: 'v', line: W, start: 0, end: L }
  ];
  boundary.forEach((seg) => { if (seg.end - seg.start > 0.05) addWallBox(seg, 0, BOUNDARY_WALL_HEIGHT, BOUNDARY_WALL_THICKNESS, boundaryMat, true); });

  // Gate pillars.
  const pillarMat = new THREE.MeshStandardMaterial({ color: '#8a7a60', roughness: 0.8 });
  [gate.start, gate.end].forEach((gx) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.2, 0.9), pillarMat);
    pillar.position.set(gx, 2.1, 0);
    pillar.castShadow = true;
    group.add(pillar);
  });

  // Street outside the front boundary (world z > 0).
  const streetW = W + 40;
  const street = new THREE.Mesh(new THREE.PlaneGeometry(streetW, STREET_DEPTH - 2), new THREE.MeshStandardMaterial({ color: '#6b6f72', roughness: 1 }));
  street.rotation.x = -Math.PI / 2;
  street.position.set(W / 2, 0.02, 2 + (STREET_DEPTH - 2) / 2);
  street.receiveShadow = true;
  group.add(street);
  const dashMat = new THREE.MeshBasicMaterial({ color: '#f4f1e6' });
  for (let dx = -18; dx < W + 18; dx += 6) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.35), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(dx + 1.5, 0.03, 2 + (STREET_DEPTH - 2) / 2);
    group.add(dash);
  }
  const streetLabel = makeLabelSprite('Street (front)', false);
  streetLabel.position.set(W / 2, 3, STREET_DEPTH - 2);
  group.add(streetLabel);

  // Fit the sun's shadow camera to the plot.
  const span = Math.max(W, L);
  three.sun.position.set(W / 2 - span * 0.6, span * 1.2, worldZ(L / 2) + span * 0.8);
  three.sun.target.position.set(W / 2, 0, worldZ(L / 2));
  const sc = three.sun.shadow.camera;
  sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = span * 4;
  sc.updateProjectionMatrix();

  const gateMid = (gate.start + gate.end) / 2;
  three.walkStart = { x: gateMid, z: 5 };
  three.builtVersion = state.layoutVersion;
  resetCameraView();
}


/* =====================================================================
   14. ORBIT AND CAMERA CONTROLS
   ===================================================================== */

function resetCameraView() {
  if (!three.ready || !state.layout) return;
  const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
  const span = Math.max(W, L);
  three.camera.position.set(W + span * 0.35, span * 0.95, span * 0.6); // front-right, elevated
  three.orbit.target.set(W / 2, 0, worldZ(L / 2));
  three.orbit.minDistance = 5;
  three.orbit.maxDistance = span * 4;
  three.orbit.update();
}

async function showTab(tab) {
  state.activeTab = tab;
  const is3d = tab === '3d';
  dom.tab2d.classList.toggle('active', !is3d);
  dom.tab3d.classList.toggle('active', is3d);
  dom.tab2d.setAttribute('aria-selected', String(!is3d));
  dom.tab3d.setAttribute('aria-selected', String(is3d));
  dom.view2d.hidden = is3d;
  dom.view3d.hidden = !is3d;
  dom.toolbar3d.hidden = !is3d;
  dom.viewHint.textContent = is3d
    ? 'Drag to orbit · right-drag / two fingers to pan · scroll / pinch to zoom. Roofless “dollhouse” view. Street is at the front.'
    : 'Street (front) is at the bottom of the plan. Room numbers match the room schedule.';
  if (!is3d) { drawPlan(); return; }
  const ok = await initialize3D();
  if (!ok || state.activeTab !== '3d') return;
  resize3D();
  if (three.builtVersion !== state.layoutVersion) buildHouseModel();
}


/* =====================================================================
   15. FIRST-PERSON WALKTHROUGH (PointerLockControls + basic collision)
   ===================================================================== */

function requestWalkMode() {
  if (!three.ready || !state.layout) return;
  if (!pointerLockSupported) {
    dom.viewHint.textContent = 'Walk Inside needs a mouse and pointer-lock support (desktop Chrome). On touch devices, use orbit and zoom instead.';
    return;
  }
  dom.walkOverlay.hidden = false;
  dom.walkStartBtn.focus();
}

function placeWalkCamera() {
  const L = state.layout.plot.length_ft;
  const start = three.walkStart || { x: state.layout.plot.width_ft / 2, z: 5 };
  three.camera.position.set(start.x, EYE_HEIGHT, start.z);
  three.camera.lookAt(start.x, EYE_HEIGHT, worldZ(L / 2)); // face the house
}

function enterWalkMode() {
  three.orbit.enabled = false;
  placeWalkCamera();
  three.pointer.lock(); // must follow a user click (browser rule)
}

function onPointerLock() {
  three.walkMode = true;
  dom.walkOverlay.hidden = true;
  dom.walkHud.hidden = false;
}

function clearKeys() {
  three.keys.forward = three.keys.back = three.keys.left = three.keys.right = false;
}

function exitWalkMode() {
  three.walkMode = false;
  clearKeys();
  dom.walkHud.hidden = true;
  dom.walkOverlay.hidden = true;
  if (!three.ready) return;
  three.orbit.enabled = true;
  resetCameraView();
}

function collides(x, z) {
  const r = PLAYER_RADIUS;
  return three.colliders.some((c) => x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
}

function updateWalk(dt) {
  const k = three.keys;
  const f = (k.forward ? 1 : 0) - (k.back ? 1 : 0);
  const s = (k.right ? 1 : 0) - (k.left ? 1 : 0);
  if (!f && !s) return;
  const pos = three.camera.position;
  const oldX = pos.x, oldZ = pos.z;
  const dist = WALK_SPEED * dt;
  const norm = Math.hypot(f, s);
  three.pointer.moveForward((f / norm) * dist);
  three.pointer.moveRight((s / norm) * dist);
  const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
  const nx = clamp(pos.x, -10, W + 10);
  const nz = clamp(pos.z, worldZ(L) - 6, STREET_DEPTH);
  pos.set(oldX, EYE_HEIGHT, oldZ);
  if (collides(oldX, oldZ)) { pos.x = nx; pos.z = nz; return; } // stuck inside a wall: let the player out
  // Test each axis separately so the player slides along walls.
  if (!collides(nx, oldZ)) pos.x = nx;
  if (!collides(pos.x, nz)) pos.z = nz;
}

const KEY_MAP = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };

function isTypingTarget(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

function onKey(event, down) {
  if (!three.walkMode || isTypingTarget(event.target)) return;
  const action = KEY_MAP[event.code];
  if (!action) return;
  three.keys[action] = down;
  event.preventDefault();
}


/* =====================================================================
   16. OPTIONAL VR (experimental, WebXR via Three.js VRButton)
   ===================================================================== */

function setupVR() {
  if (!VRButtonModule || !navigator.xr) {
    dom.vrNote.textContent = 'VR (experimental): not supported in this browser/device.';
    return;
  }
  navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
    if (!supported) {
      dom.vrNote.textContent = 'VR (experimental) needs a WebXR headset and browser (HTTPS or localhost).';
      return;
    }
    three.renderer.xr.enabled = true;
    // The real VRButton is kept in a hidden holder; our labelled button forwards the click.
    const vrButton = VRButtonModule.VRButton.createButton(three.renderer);
    dom.vrButtonHolder.appendChild(vrButton);
    dom.vrBtn.hidden = false;
    dom.vrBtn.addEventListener('click', () => vrButton.click());
    dom.vrNote.textContent = '';
  }).catch(() => {
    dom.vrNote.textContent = 'VR (experimental): support check failed.';
  });
}


/* =====================================================================
   17. OPTIONAL AI EDITING AND COST ESTIMATION
   ===================================================================== */

async function editLayout(event) {
  event.preventDefault();
  if (state.busy) return;
  clearMessage(dom.editMessage);
  const request = dom.editInput.value.trim();
  if (!state.layout) { showMessage(dom.editMessage, 'Load the sample or generate a layout first.', 'error'); return; }
  if (!request) { showMessage(dom.editMessage, 'Type the change you want, e.g. “Make the kitchen bigger”.', 'error'); return; }
  if (request.length > MAX_EDIT_CHARS) { showMessage(dom.editMessage, `Please keep edits under ${MAX_EDIT_CHARS} characters.`, 'error'); return; }
  if (!state.apiKey) {
    setStatus('keyRequired');
    showMessage(dom.editMessage, 'AI editing needs a Gemini API key. Add one in Settings.', 'error');
    return;
  }

  const snapshot = { validation: state.validation, source: state.source, model: state.modelUsed };
  const plot = state.layout.plot; // the original fixed plot
  setBusy(true, 'Editing…');
  setStatus('generating');
  showMessage(dom.editMessage, 'Sending the current layout and your change to Google Gemini…', 'info');
  try {
    const { layout: raw, model } = await callGemini(buildEditPrompt(plot, state.layout, request));
    const result = validateLayout(raw, { width: plot.width_ft, length: plot.length_ft });
    if (!result.renderable) throw apiError('invalid', `The edited layout could not be used: ${result.errors.join(' ')}`);
    state.previous = snapshot;
    applyLayout(result, 'ai-edit', model);
    setStatus('generated');
    dom.editInput.value = '';
    showMessage(dom.editMessage, result.errors.length
      ? `Edit applied, but the new layout has ${result.errors.length} issue(s) — see Validation. You can Undo.`
      : 'Edit applied and validated. You can Undo if you prefer the previous layout.', result.errors.length ? 'error' : 'ok');
  } catch (err) {
    setStatus('error');
    showMessage(dom.editMessage, `${sanitize(err.message)} The previous layout has been kept.`, 'error');
  } finally {
    setBusy(false);
  }
}

function undoEdit() {
  if (!state.previous || state.busy) return;
  const prev = state.previous;
  state.previous = null;
  applyLayout(prev.validation, prev.source, prev.model);
  setPlotInputs(prev.validation.layout.plot.width_ft, prev.validation.layout.plot.length_ft);
  showMessage(dom.editMessage, 'Previous layout restored.', 'info');
}

function updateCost() {
  const raw = dom.rateInput.value.trim();
  dom.costResult.className = 'cost-result';
  if (!state.layout) { dom.costResult.textContent = 'Load or generate a layout first.'; return; }
  if (raw === '') { dom.costResult.textContent = 'Enter your own rate to see a rough estimate.'; return; }
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate < 0) {
    dom.costResult.textContent = 'Please enter a valid, non-negative rate.';
    dom.costResult.className = 'cost-result msg-error';
    return;
  }
  if (state.validation.overlaps.length) {
    dom.costResult.textContent = 'Estimate disabled: the layout has overlapping rooms, so its area is unreliable.';
    dom.costResult.className = 'cost-result msg-error';
    return;
  }
  const { covered } = calculateAreas(state.layout, state.validation.overlaps);
  const cost = covered * rate;
  const formatted = new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', maximumFractionDigits: 0 }).format(cost);
  dom.costResult.textContent = `≈ ${formatted} (${fmtArea(covered)} covered × PKR ${rate.toLocaleString('en-US')}/sq ft)`;
}


/* =====================================================================
   18. EXPORT FUNCTIONALITY
   ===================================================================== */

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPlan() {
  if (!state.layout) { showMessage(dom.formMessage, 'Nothing to download yet.', 'error'); return; }
  const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
  const width = 1400;
  const planW = width - 80;
  const height = Math.round(clamp(78 + 60 + 28 + planW * (L / W) + 100, 700, 2600));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawFloorPlan(canvas.getContext('2d'), width, height, { forExport: true });
  canvas.toBlob((blob) => {
    if (blob) triggerDownload(blob, 'naqsha-concept-plan.png');
  }, 'image/png');
}

// Exports { layout, metadata }. "layout" is exactly the shared schema; no keys or personal data.
function downloadLayoutJson() {
  if (!state.layout) { showMessage(dom.formMessage, 'Nothing to download yet.', 'error'); return; }
  const data = {
    layout: state.layout,
    metadata: {
      app: 'Naqsha',
      source: state.source === 'sample' ? 'sample (not AI-generated)' : state.source === 'ai-edit' ? 'AI-edited (Google Gemini)' : 'AI-generated (Google Gemini)',
      model: state.source === 'sample' ? null : state.modelUsed,
      exported_at: new Date().toISOString(),
      needs_revision: state.validation.needsRevision,
      validation_errors: state.validation.errors,
      validation_warnings: state.validation.warnings,
      units: 'feet; origin = front-left plot corner; y increases away from the street',
      disclaimer: `${DISCLAIMER} Measurements are conceptual and require professional verification.`
    }
  };
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'naqsha-layout.json');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (dom.workspace.requestFullscreen) dom.workspace.requestFullscreen().catch(() => {});
}


/* =====================================================================
   19. EVENT LISTENERS AND INITIALIZATION
   ===================================================================== */

function bindEvents() {
  // Plot inputs and presets.
  document.querySelectorAll('.preset').forEach((btn) => {
    btn.addEventListener('click', () => setPlotInputs(Number(btn.dataset.width), Number(btn.dataset.length)));
  });
  dom.plotWidth.addEventListener('input', updatePlotArea);
  dom.plotLength.addEventListener('input', updatePlotArea);

  // Requirements and examples (examples never call the API).
  dom.requirements.addEventListener('input', updateCharCount);
  document.querySelectorAll('.example').forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.requirements.value = EXAMPLES[btn.dataset.example] || '';
      updateCharCount();
      dom.requirements.focus();
    });
  });

  dom.generateBtn.addEventListener('click', generateLayout);
  dom.sampleBtn.addEventListener('click', () => loadSample(true));
  dom.resetBtn.addEventListener('click', resetInputs);

  // Settings.
  dom.settingsBtn.addEventListener('click', openSettings);
  dom.settingsLink.addEventListener('click', openSettings);
  dom.closeSettingsBtn.addEventListener('click', closeSettings);
  dom.settingsModal.addEventListener('click', (e) => { if (e.target === dom.settingsModal) closeSettings(); });
  dom.saveKeyBtn.addEventListener('click', saveKey);
  dom.removeKeyBtn.addEventListener('click', removeKey);
  dom.testKeyBtn.addEventListener('click', testKey);
  dom.toggleKeyBtn.addEventListener('click', () => {
    const show = dom.apiKeyInput.type === 'password';
    dom.apiKeyInput.type = show ? 'text' : 'password';
    dom.toggleKeyBtn.textContent = show ? 'Hide' : 'Show';
    dom.toggleKeyBtn.setAttribute('aria-pressed', String(show));
  });
  dom.apiKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveKey(); });

  // Tabs and toolbar.
  dom.tab2d.addEventListener('click', () => showTab('2d'));
  dom.tab3d.addEventListener('click', () => showTab('3d'));
  dom.downloadPngBtn.addEventListener('click', downloadPlan);
  dom.downloadJsonBtn.addEventListener('click', downloadLayoutJson);
  dom.fullscreenBtn.addEventListener('click', toggleFullscreen);
  dom.resetViewBtn.addEventListener('click', resetCameraView);
  dom.walkBtn.addEventListener('click', requestWalkMode);
  dom.walkStartBtn.addEventListener('click', enterWalkMode);
  dom.walkCancelBtn.addEventListener('click', () => { dom.walkOverlay.hidden = true; });

  // Walkthrough keyboard handling.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.settingsModal.hidden) closeSettings();
    onKey(e, true);
  });
  document.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', clearKeys);
  document.addEventListener('pointerlockerror', () => {
    exitWalkMode();
    dom.viewHint.textContent = 'The browser refused pointer lock. Click “Walk Inside” and then “Click to start” again.';
  });

  // AI editing, undo and cost.
  dom.editForm.addEventListener('submit', editLayout);
  dom.undoBtn.addEventListener('click', undoEdit);
  document.querySelectorAll('.edit-example').forEach((btn) => {
    btn.addEventListener('click', () => { dom.editInput.value = btn.textContent; dom.editInput.focus(); });
  });
  dom.rateInput.addEventListener('input', updateCost);

  // Redraw the 2D plan whenever its container changes size (window resize, fullscreen, tab shown).
  new ResizeObserver(() => { if (state.activeTab === '2d') drawPlan(); }).observe(dom.view2d);
  window.addEventListener('resize', () => { if (state.activeTab === '2d') drawPlan(); });
}

function init() {
  loadStoredKey();
  bindEvents();
  updatePlotArea();
  updateCharCount();
  if (!pointerLockSupported) {
    dom.walkBtn.disabled = true;
    dom.walkBtn.title = 'Walk Inside needs a mouse and pointer lock (desktop browser).';
  }
  loadSample(false); // clearly labelled sample preview so the screen is never empty
  setKeyStatus();
  // Warm up Three.js in the background; the 2D plan never depends on it.
  setTimeout(() => { initialize3D(); }, 800);
}

init();
