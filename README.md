# PolyaBoard

**Socratic AI Tutor + 4-Mode Live Engineering Whiteboard**

PolyaBoard pairs George Pólya’s 4-stage problem-solving loop (**Understand → Plan → Execute → Verify**) with a synchronized, deterministic multi-mode whiteboard built in zero-build Vanilla ES Modules.

## Features

- **4 Deterministic Whiteboard Renderers:**
  - **FBD Engine (`src/whiteboard/fbdRenderer.js`)** — Custom JSON-to-SVG Free-Body Diagram engine with rotated inclines, arrowheads, highlight glow, collision-avoiding vector labels, and live parameter sliders.
  - **Equation Board (`src/whiteboard/katexRenderer.js`)** — KaTeX derivation ledger and Knowns/Unknowns variable table.
  - **Live Grapher (`src/whiteboard/plotlyRenderer.js`)** — Responsive Plotly.js engineering plots with state callouts and live `math.js` sliders.
  - **System Flow (`src/whiteboard/mermaidRenderer.js`)** — Safe async Mermaid.js renderer for control volumes and process flows.
- **Snapshot History & Export:** Switch across earlier whiteboard steps (`Step 1`, `Step 2`, ...) without losing progress, and export any board as PNG or SVG.
- **Pólya 4-Stage Gatekeeping & Tiered Scaffolding:** Withholds spoilers and escalates hints across 3 tiers (sub-question, visual whiteboard highlight, and physical analogy).

## Modes

### Demo Mode (Default — No API Key Required)
Runs 100% locally in your browser using `src/ai/mockEngine.js` with 3 complete 4-stage engineering walkthroughs:
1. **Mechanics:** Block on a 30° Inclined Plane with Friction (`FBD → KaTeX → Plotly`)
2. **Thermodynamics:** Isothermal Expansion of an Ideal Gas (`Plotly → KaTeX`)
3. **Process Engineering:** Steady-State Mixing Tank Mass Balance (`Mermaid → KaTeX`)

### Live Gemini API Mode
1. Click the **Settings** gear icon (or the `Demo Mode` pill) in the top navigation bar.
2. Enter your Google Gemini API key, pick a model (default: `gemini-3.5-flash-lite`, or `gemini-helium`), and toggle **Demo Mode** off.
3. Click **Save Settings**.

Your API key is stored strictly in your browser’s `localStorage` and sent directly from your browser to Google’s Gemini REST API—no backend or committed secrets are used.

## Local Setup

No build step or package installation is required. Serve the repository root with any static HTTP server:

```bash
# Option 1: Node.js
npx serve .

# Option 2: Python 3
python3 -m http.server 8080
```

Then open the served URL in your browser. All asset paths and ES module imports use relative paths (`./...`), so the app works both at `/` locally and under a GitHub Pages project subpath (`https://<user>.github.io/<repo>/`).
