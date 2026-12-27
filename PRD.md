# Product Requirements Document (PRD): PolyaBoard
**Subtitle:** Socratic AI Tutor + 4-Mode Live Whiteboard for Physics & Engineering  
**Version:** 1.0  
**Architecture:** Local-First Single-Page Web App (HTML5, Tailwind CSS, Vanilla ES Modules)

---

## 1. Product Vision & Core Objectives
PolyaBoard is an interactive learning web application that pairs a **Socratic AI tutor** with a **synchronized, multi-mode engineering whiteboard**. Instead of dumping full solutions, the AI guides the learner strictly through George Pólya’s 4-stage problem-solving loop (**Understand → Plan → Execute → Verify**) while dynamically updating structured visual diagrams on the right panel.

### Core Design Principles
1. **Never Spoil the Answer:** The AI must withhold final numerical answers and full algebraic derivations until the user constructs each step.
2. **Data-Driven Visuals (No Raw AI SVG):** The AI never writes raw SVG markup or pixel coordinates. It outputs clean, typed JSON payloads that deterministic client-side renderers convert into sharp diagrams.
3. **Zero-Friction Testing:** The app must run cleanly in a local browser with a built-in **Mock/Demo Engine** (3 scripted multi-turn engineering scenarios) and seamlessly switch to the live **Gemini API** when an API key is provided.

---

## 2. UI Layout & User Experience

### 2.1 Top Navigation Bar
- **Left:** App brand (`PolyaBoard`) and active problem title.
- **Center:** **Pólya 4-Stage Progress Bar** (`1. Understand` → `2. Plan` → `3. Execute` → `4. Verify`). The active stage highlights automatically based on `current_stage` in the AI's JSON response; completed stages show a checkmark.
- **Right:**
  - **Starter Problem Selector Dropdown:** 3 built-in engineering problems to start immediately:
    1. *Mechanics:* Block on a 30° Inclined Plane with Friction (`FBD` → `KaTeX`)
    2. *Thermodynamics:* Isothermal Expansion of an Ideal Gas (`Plotly` → `KaTeX`)
    3. *Process Engineering:* Steady-State Mixing Tank Mass Balance (`Mermaid` → `KaTeX`)
  - **Mode Badge:** Indicator showing `Demo Mode` vs. `Live Gemini API`.
  - **Settings Button (Gear Icon):** Opens a modal to enter/save a Gemini API key in `localStorage`, select model (default: `gemini-2.5-flash`), or toggle Demo Mode.

### 2.2 Split-Screen Workspace (Desktop-First, Responsive)
- **Left Panel — Socratic Chat (38% width):**
  - Scrollable conversation log with distinct user and AI message bubbles.
  - Inline KaTeX support inside chat bubbles (parse `$ ... $` and `$$ ... $$`).
  - Subtle **Stage Tag** on each AI bubble (e.g., `[UNDERSTAND]`, `[PLAN]`).
  - Collapsible **"AI Reasoning" Debug Toggle** (off by default) to inspect `internal_reasoning` for prompt tuning.
  - Quick action bar above input: `"I'm stuck (Give a hint)"` button and `"Reset Session"` button.
  - Textarea input with `Enter` to send (`Shift+Enter` for newline) and loading indicator.
- **Right Panel — Live Engineering Whiteboard (62% width):**
  - Subtle engineering dot-grid canvas background.
  - **Whiteboard Toolbar:**
    - Active Mode Pill (`FBD ENGINE`, `EQUATION BOARD`, `LIVE GRAPHER`, `SYSTEM FLOW`).
    - **Snapshot History Tabs** (`Step 1`, `Step 2`, ...) so learners can click back to review earlier whiteboard states without losing the current board.
    - `Clear / Reset View` and `Export PNG/SVG` button.
  - **Main Canvas Viewport:** Dynamically mounts the active renderer (`fbd`, `katex`, `plotly`, or `mermaid`).
  - **Optional Interactive Parameter Bar:** Appears at the bottom of the whiteboard when a `plotly` or `fbd` payload includes adjustable `sliders` (e.g., incline angle $\theta$ or temperature $T$) so the learner can test "what-if" scenarios live.

---

## 3. Technical Stack & Libraries (CDN or Lightweight Vite)
- **Core:** HTML5, Vanilla JavaScript (ES6 Modules)
- **Styling:** Tailwind CSS (light academic/engineering palette: slate-50 background, crisp white panels, indigo-600 primary accent, emerald-600 verified accent, amber-500 highlight accent; fonts: `Inter` + `JetBrains Mono`)
- **Whiteboard Renderers:**
  1. **KaTeX** (`katex` + `auto-render`) — Equations & step-by-step derivations
  2. **Plotly.js** (`plotly-basic.min.js`) — Interactive engineering graphs & P-V/motion curves
  3. **Mermaid.js** (`mermaid.min.js`) — Mass/energy balances, control volumes, and process flows
  4. **Custom JSON-to-FBD SVG Engine** (`src/whiteboard/fbdRenderer.js`) — Deterministic vector & free-body diagram renderer
- **Optional Math Helper:** `math.js` (for live slider recalculations in `plotly` and `fbd` modes)
- **AI Integration:** Direct REST `fetch()` to Google Gemini API (`generateContent`) using `generationConfig.responseMimeType = "application/json"`.

---

## 4. Strict AI Output Contract & Whiteboard Payload Schemas

Every response from the AI (and Mock Engine) MUST conform to this master JSON object:

```json
{
  "internal_reasoning": "Evaluate the student's answer, check for misconceptions, and decide whether to stay in the current stage or advance.",
  "current_stage": "UNDERSTAND | PLAN | EXECUTE | VERIFY",
  "scaffolding_level": 0,
  "socratic_message": "Max 3 concise sentences. Acknowledge the user's input and end with ONE focused guiding question.",
  "whiteboard": {
    "mode": "fbd | katex | plotly | mermaid",
    "title": "Short title for the current board state",
    "payload": {}
  }
}
```

### 4.1 Mode 1: `fbd` (Custom JSON-to-FBD Vector Engine)
The custom SVG renderer must automatically calculate arrow tip geometry, draw the reference surface/incline, place arrowheads cleanly, and apply simple collision avoidance so vector labels never overlap.

```json
{
  "object": "box | circle | point_mass",
  "object_label": "m = 5 kg",
  "incline_angle": 30,
  "show_axes": true,
  "vectors": [
    {
      "id": "weight",
      "label": "W = mg",
      "angle": 270,
      "magnitude": 1.0,
      "color": "#ef4444",
      "highlight": false,
      "dashed": false
    },
    {
      "id": "normal",
      "label": "N",
      "angle": 60,
      "magnitude": 0.85,
      "color": "#3b82f6",
      "highlight": true,
      "dashed": false
    }
  ],
  "annotations": ["Assume frictionless? No, mu_s = 0.2"]
}
```
*Angle convention:* Standard polar degrees (0° = right, 90° = up, 180° = left, 270° = down).

### 4.2 Mode 2: `katex` (Equation & Derivation Board)
Displays a clean vertical ledger of equations, highlighting the active step or target variable, alongside a compact knowns/unknowns variable table.

```json
{
  "steps": [
    {
      "latex": "\\sum F_x = m g \\sin(\\theta) - f_s = 0",
      "note": "Equilibrium along the inclined axis",
      "highlight": true
    },
    {
      "latex": "f_s = \\mu_s N",
      "note": "Maximum static friction relation",
      "highlight": false
    }
  ],
  "variables": [
    { "symbol": "m", "meaning": "Mass", "value": "5", "unit": "kg", "status": "known" },
    { "symbol": "\\theta", "meaning": "Incline angle", "value": "30^\\circ", "unit": "deg", "status": "known" },
    { "symbol": "\\mu_s", "meaning": "Static friction coeff.", "value": "?", "unit": "-", "status": "unknown" }
  ]
}
```

### 4.3 Mode 3: `plotly` (Live Engineering Grapher)
Renders interactive curves with hover readouts and optional highlighted state points.

```json
{
  "x_label": "Volume V (L)",
  "y_label": "Pressure P (atm)",
  "traces": [
    {
      "name": "Isothermal (T = 300 K)",
      "x": [1, 2, 3, 4, 5],
      "y": [10, 5, 3.33, 2.5, 2],
      "type": "scatter",
      "mode": "lines+markers",
      "color": "#4f46e5"
    }
  ],
  "highlight_points": [
    { "x": 1, "y": 10, "label": "State 1 (Initial)" },
    { "x": 5, "y": 2, "label": "State 2 (Final)" }
  ],
  "caption": "Area under the P-V curve represents boundary work W."
}
```

### 4.4 Mode 4: `mermaid` (System Flow & Control Volumes)
Renders flowcharts, thermodynamic cycles, or mass/energy balance block diagrams using Mermaid syntax.

```json
{
  "diagram": "flowchart LR\n  In1[\"Stream 1: 100 kg/h\\n(10% NaCl)\"] --> Mixer((Mixing Tank))\n  In2[\"Stream 2: ? kg/h\\n(50% NaCl)\"] --> Mixer\n  Mixer --> Out[\"Product: 200 kg/h\\n(25% NaCl)\"]\n  style Mixer fill:#eef2ff,stroke:#4f46e5,stroke-width:2px",
  "caption": "Steady-state control volume: Accumulation = 0"
}
```

---

## 5. Socratic System Prompt & Scaffolding Logic
Store the master prompt in `src/ai/systemPrompt.js`. Enforce these rules:
1. **Stage Gatekeeping:**
   - `UNDERSTAND`: Extract knowns, unknowns, system boundaries, and assumptions. Draw initial setup (`fbd` or `mermaid`).
   - `PLAN`: Ask user to identify the governing physical law. Show general formula (`katex`) without numerical substitution.
   - `EXECUTE`: Guide symbolic rearrangement first, then numerical substitution one step at a time (`katex` or `plotly`).
   - `VERIFY`: Ask user to verify dimensional units, sign conventions, or extreme limiting cases (`plotly` or `katex`).
2. **Tiered Scaffolding (When User Is Stuck or Wrong):**
   - `scaffolding_level = 1`: Ask a narrower foundational sub-question.
   - `scaffolding_level = 2`: Highlight a specific vector, variable, or curve on the whiteboard (`highlight: true`) to direct visual attention.
   - `scaffolding_level = 3`: Give a brief physical analogy or simpler parallel example, then re-ask the core question.
3. **JSON Error Resilience:** Implement `src/utils/jsonParser.js` to strip accidental markdown fences, repair minor trailing commas if needed, validate required keys, and fall back to a graceful UI retry banner without crashing the whiteboard.

---

## 6. Recommended Folder Structure

```text
polyaboard/
├── PRD.md
├── index.html
├── styles/
│   └── main.css
└── src/
    ├── main.js                   # App state, event listeners, chat loop
    ├── ai/
    │   ├── systemPrompt.js       # Pólya Socratic system prompt + JSON schema rules
    │   ├── geminiClient.js       # Gemini REST API fetch wrapper + conversation history
    │   └── mockEngine.js         # 3 scripted multi-turn demo scenarios (no API key needed)
    ├── whiteboard/
    │   ├── whiteboardManager.js  # Mode router, snapshot history, export SVG/PNG
    │   ├── fbdRenderer.js        # Custom JSON-to-SVG Free-Body Diagram engine
    │   ├── katexRenderer.js      # Equation ledger + known/unknown variable table
    │   ├── plotlyRenderer.js     # Responsive Plotly.js wrapper
    │   └── mermaidRenderer.js    # Safe async Mermaid.js renderer with error guard
    └── utils/
        ├── jsonParser.js         # Safe JSON extraction & schema validation
        └── storage.js            # localStorage helpers for API key & preferences
```

---

## 7. Acceptance Criteria (Definition of Done)
- [ ] App opens cleanly with zero console errors on a local dev server (`npx vite` or `npx serve`).
- [ ] All 3 starter problems run end-to-end in **Demo Mode**, visibly updating the Pólya progress bar and switching across all 4 whiteboard modes (`fbd`, `katex`, `plotly`, `mermaid`).
- [ ] Clicking any **Snapshot History Tab** accurately restores that turn's whiteboard state.
- [ ] The custom `fbdRenderer.js` cleanly draws an inclined plane, rotated box, coordinate axes, highlighted arrows, and non-overlapping vector labels.
- [ ] Entering a valid Gemini API key in Settings switches to **Live Mode**, sends full conversation history + Pólya system prompt, parses the JSON response, and updates both chat and whiteboard seamlessly.
- [ ] Malformed JSON or network errors display a clear, recoverable inline error message with a Retry button.