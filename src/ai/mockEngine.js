/**
 * Realistic, interactive 3-scenario Pólya 4-Stage Mock/Demo Engine.
 *
 * Scenarios covered (exercising all 4 whiteboard modes: fbd, katex, plotly, mermaid):
 *   1. inclined-plane — Mechanics: Block on a 30° Inclined Plane with Friction (FBD → KaTeX → Plotly)
 *   2. ideal-gas      — Thermodynamics: Isothermal Expansion of an Ideal Gas (Plotly → KaTeX → Plotly)
 *   3. mixing-tank    — Process Engineering: Steady-State Mixing Tank Mass Balance (Mermaid → KaTeX → Mermaid)
 *
 * Supports intelligent keyword/numeric evaluation, misconception feedback, and
 * full 3-tier scaffolding (L1 sub-question, L2 visual whiteboard highlight, L3 physical analogy).
 */

import { parsePolyaResponse } from '../utils/jsonParser.js';

const STUCK_REGEX = /\b(stuck|hint|help|idk|don'?t know|no idea|confused|unsure|clue|lost|explain)\b/i;

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function generateIsothermPoints(n, T, v1, v2, steps = 36) {
  const R = 0.082057; // L·atm/(mol·K)
  const x = [];
  const y = [];
  for (let i = 0; i <= steps; i++) {
    const V = v1 + ((v2 - v1) * i) / steps;
    x.push(Number(V.toFixed(3)));
    y.push(Number(((n * R * T) / V).toFixed(3)));
  }
  return { x, y };
}

function generateTanCurvePoints(maxDeg = 60, stepDeg = 2) {
  const x = [];
  const y = [];
  for (let deg = 0; deg <= maxDeg; deg += stepDeg) {
    x.push(deg);
    y.push(Number(Math.tan((deg * Math.PI) / 180).toFixed(3)));
  }
  return { x, y };
}

/**
 * Helper to highlight specific elements on a whiteboard copy for Scaffolding Level 2.
 */
function withBoardHighlight(whiteboard, selectorFn) {
  const wb = deepClone(whiteboard);
  selectorFn(wb);
  return wb;
}

// ============================================================================
// SCENARIO 1: Block on a 30° Inclined Plane with Friction (FBD → KaTeX → Plotly)
// ============================================================================
function buildInclinedPlaneScenario() {
  const tanCurve = generateTanCurvePoints(60, 2);

  const step0Board = {
    mode: 'fbd',
    title: 'Initial Setup: 5 kg Block on 30° Ramp',
    payload: {
      object: 'box',
      object_label: 'm = 5 kg',
      incline_angle: 30,
      show_axes: true,
      vectors: [
        {
          id: 'weight',
          label: 'W = mg',
          angle: 270,
          magnitude: 1.0,
          color: '#ef4444',
          highlight: false,
          dashed: false,
        },
        {
          id: 'normal',
          label: 'N',
          angle: 60,
          magnitude: 0.866,
          color: '#3b82f6',
          highlight: false,
          dashed: false,
        },
      ],
      annotations: ['Mass m = 5 kg', 'Incline theta = 30 deg', 'Goal: minimum mu_s for static equilibrium'],
      sliders: [
        { id: 'incline_angle', label: 'Incline Angle θ', min: 10, max: 55, step: 1, value: 30, unit: '°' },
      ],
    },
  };

  const step1Board = {
    mode: 'fbd',
    title: 'Complete FBD with Static Friction & Gravity Components',
    payload: {
      object: 'box',
      object_label: 'm = 5 kg',
      incline_angle: 30,
      show_axes: true,
      vectors: [
        {
          id: 'weight',
          label: 'W = mg',
          angle: 270,
          magnitude: 1.0,
          color: '#ef4444',
          highlight: false,
          dashed: false,
        },
        {
          id: 'normal',
          label: 'N',
          angle: 60,
          magnitude: 0.866,
          color: '#3b82f6',
          highlight: false,
          dashed: false,
        },
        {
          id: 'friction',
          label: 'f_s',
          angle: 150,
          magnitude: 0.5,
          color: '#10b981',
          highlight: true,
          dashed: false,
        },
        {
          id: 'weight_x',
          label: 'W_x = mg sin(theta)',
          angle: 330,
          magnitude: 0.5,
          color: '#f97316',
          highlight: false,
          dashed: true,
        },
        {
          id: 'weight_y',
          label: 'W_y = mg cos(theta)',
          angle: 240,
          magnitude: 0.866,
          color: '#f97316',
          highlight: false,
          dashed: true,
        },
      ],
      annotations: ['Static equilibrium: acceleration a = 0', 'Tilted axes align +x down-slope and +y perpendicular'],
      sliders: [
        { id: 'incline_angle', label: 'Incline Angle θ', min: 10, max: 55, step: 1, value: 30, unit: '°' },
        { id: 'mu_s', label: 'Trial Friction μₛ', min: 0.1, max: 1.2, step: 0.02, value: 0.58, unit: '' },
      ],
    },
  };

  const step2Board = {
    mode: 'katex',
    title: 'Equilibrium Equations (Symbolic Plan)',
    payload: {
      caption: 'General governing equations along tilted axes (no numerical substitution yet).',
      steps: [
        {
          latex: '\\sum F_x = m g \\sin(\\theta) - f_s = 0',
          note: 'Force balance along the inclined x-axis (impending slip)',
          highlight: true,
        },
        {
          latex: '\\sum F_y = N - m g \\cos(\\theta) = 0',
          note: 'Force balance perpendicular to the surface (y-axis)',
          highlight: false,
        },
        {
          latex: 'f_{s,\\max} = \\mu_s N',
          note: 'Coulomb static friction threshold at impending motion',
          highlight: false,
        },
      ],
      variables: [
        { symbol: 'm', meaning: 'Block mass', value: '5', unit: 'kg', status: 'known' },
        { symbol: '\\theta', meaning: 'Incline angle', value: '30^\\circ', unit: 'deg', status: 'known' },
        { symbol: 'g', meaning: 'Gravitational acceleration', value: '9.81', unit: 'm/s^2', status: 'known' },
        { symbol: '\\mu_s', meaning: 'Min. static friction coeff.', value: '?', unit: '-', status: 'unknown' },
      ],
    },
  };

  const step3Board = {
    mode: 'katex',
    title: 'Symbolic Rearrangement for μₛ',
    payload: {
      caption: 'Symbolic elimination before plugging in numbers.',
      steps: [
        {
          latex: 'f_s = m g \\sin(\\theta), \\qquad N = m g \\cos(\\theta)',
          note: 'Isolated from the x- and y-axis equilibrium balances',
          highlight: false,
        },
        {
          latex: '\\mu_s = \\frac{f_{s,\\max}}{N} = \\frac{\\cancel{m g}\\sin(\\theta)}{\\cancel{m g}\\cos(\\theta)} = \\tan(\\theta)',
          note: 'Mass m and gravity g cancel cleanly — μₛ depends only on incline angle θ!',
          highlight: true,
        },
      ],
      variables: [
        { symbol: 'm', meaning: 'Block mass', value: '5', unit: 'kg', status: 'known' },
        { symbol: '\\theta', meaning: 'Incline angle', value: '30^\\circ', unit: 'deg', status: 'known' },
        { symbol: '\\mu_s', meaning: 'Min. static friction coeff.', value: '\\tan(30^\\circ)', unit: '-', status: 'unknown' },
      ],
    },
  };

  const step4Board = {
    mode: 'plotly',
    title: 'Verification: Critical Friction μₛ(θ) = tan(θ)',
    payload: {
      x_label: 'Incline Angle θ (degrees)',
      y_label: 'Minimum Friction Coefficient μₛ',
      traces: [
        {
          name: 'μₛ,min = tan(θ)',
          x: tanCurve.x,
          y: tanCurve.y,
          type: 'scatter',
          mode: 'lines',
          color: '#4f46e5',
          fill: 'tozeroy',
        },
      ],
      highlight_points: [
        { x: 30, y: 0.577, label: 'θ = 30° → μₛ = 0.577' },
      ],
      caption: 'Explore the limiting cases: drag θ toward 0° (flat plane) or steeper angles.',
      dynamic_model: { type: 'incline_mu_curve', theta: 30 },
      sliders: [
        { id: 'theta', label: 'Explore Angle θ', min: 0, max: 60, step: 1, value: 30, unit: '°' },
      ],
    },
  };

  const step5Board = {
    mode: 'katex',
    title: 'Verified Solution — Inclined Plane Equilibrium',
    payload: {
      caption: 'Verification complete: dimensionless result, mass-independent, and valid limiting cases.',
      steps: [
        {
          latex: '\\mu_{s,\\min} = \\tan(30^\\circ) = \\frac{1}{\\sqrt{3}} \\approx 0.577',
          note: 'Dimensionless ratio of Newtons / Newtons (N/N = 1)',
          highlight: true,
        },
        {
          latex: '\\lim_{\\theta \\to 0^\\circ} \\tan(\\theta) = 0, \\qquad \\lim_{\\theta \\to 90^\\circ} \\tan(\\theta) \\to \\infty',
          note: 'Flat ground needs zero friction; a vertical wall cannot be held by friction alone.',
          highlight: false,
        },
      ],
      variables: [
        { symbol: 'N', meaning: 'Normal force', value: '42.48', unit: 'N', status: 'derived' },
        { symbol: 'f_s', meaning: 'Required static friction', value: '24.53', unit: 'N', status: 'derived' },
        { symbol: '\\mu_{s,\\min}', meaning: 'Min. static friction coeff.', value: '0.577', unit: 'dimensionless', status: 'verified' },
      ],
    },
  };

  return [
    // Step 0: UNDERSTAND — identify missing friction force & direction
    {
      stage: 'UNDERSTAND',
      response: {
        internal_reasoning:
          'Opening turn in UNDERSTAND stage. Render initial FBD with weight W and normal force N on a 30-degree incline; prompt the student to identify the missing third force and its direction.',
        current_stage: 'UNDERSTAND',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'I have sketched our $5\\text{ kg}$ block on the $30^\\circ$ incline with gravity ($W = mg$) and the normal force ($N$). Without anything else acting on it, the block would slide down the ramp. What third force keeps the block at rest, and which direction does it point?',
        whiteboard: step0Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const hasFriction = /frict|f_s|fs|grip|resist/i.test(text);
        const hasUp = /\b(up|upward|up-slope|upslope|back|150|oppos|left)\b/i.test(text);
        const saysDown = /\b(down|downward|down-slope|330|right)\b/i.test(text) && !hasUp;
        if (saysDown) {
          return {
            advance: false,
            reason: 'misconception',
            note: 'Gravity already pulls the block down the slope—static friction must oppose that impending slip.',
          };
        }
        if (hasFriction && hasUp) {
          return { advance: true };
        }
        if (hasFriction && !hasUp) {
          return {
            advance: false,
            reason: 'partial',
            note: 'Right force—static friction! Now specify which direction along the ramp it points.',
          };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: student needs a narrower question to link impending slip down-ramp to opposing static friction.',
          message:
            'Think about what happens if the ramp were frictionless ice—the block would accelerate downward along $+x$. Which contact force resists that impending slide, and does it point up or down the slope?',
          whiteboard: step0Board,
        },
        {
          reasoning: 'Level 2 scaffold: visually highlight the gravity vector W on the FBD to show the downward pull that friction must oppose.',
          message:
            'Look closely at the highlighted weight vector $W = mg$ on the whiteboard—part of it pulls down the ramp along $+x$. To balance that pull, which force acts parallel to the surface pointing UP the incline (opposite $+x$)?',
          whiteboard: withBoardHighlight(step0Board, (wb) => {
            wb.payload.vectors[0].highlight = true;
            wb.payload.vectors.push({
              id: 'weight_x',
              label: 'Slip tendency (W_x)',
              angle: 330,
              magnitude: 0.5,
              color: '#f97316',
              highlight: true,
              dashed: true,
            });
          }),
        },
        {
          reasoning: 'Level 3 scaffold: give everyday physical analogy (book on tilted desk) without jumping ahead to equations.',
          message:
            'Picture resting a textbook on a slightly tilted desk: the rough cover grips backward up the slope to stop it from sliding down. Naming that gripping force and direction—what force acts UP the ramp along the surface?',
          whiteboard: withBoardHighlight(step0Board, (wb) => {
            wb.payload.vectors.push({
              id: 'friction',
              label: '? (up-slope)',
              angle: 150,
              magnitude: 0.5,
              color: '#10b981',
              highlight: true,
              dashed: true,
            });
          }),
        },
      ],
    },

    // Step 1: UNDERSTAND -> PLAN — identify governing physical law
    {
      stage: 'PLAN',
      response: {
        internal_reasoning:
          'Student correctly identified static friction acting up the incline (150°). Update FBD with f_s and resolved components W_x, W_y, and transition to PLAN to identify Newton’s First Law / static equilibrium.',
        current_stage: 'PLAN',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Spot on—static friction $f_s$ points up the ramp to oppose impending slip! I have added $f_s$ and split gravity into $W_x = mg\\sin\\theta$ and $W_y = mg\\cos\\theta$ along our tilted axes. Since the block stays at rest, which governing physical law relates the forces along each axis?',
        whiteboard: step1Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        if (/newton|first|1st|equilib|sum.*f|net force|= ?0|zero|balanc|static|f ?= ?ma|coulomb/i.test(text)) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: ask what the block’s acceleration is when it does not move.',
          message:
            'Since the block is not sliding, what is its acceleration $\\vec{a}$ along the $x$- and $y$-axes—and what does Newton’s law tell us about the sum of forces $\\sum F$ when $a = 0$?',
          whiteboard: step1Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight both opposing x-axis vectors f_s and W_x to cue force balance.',
          message:
            'Look at the two highlighted vectors along the ramp ($W_x$ down-slope and $f_s$ up-slope). What physical principle requires opposing forces to cancel out so the net force is zero?',
          whiteboard: withBoardHighlight(step1Board, (wb) => {
            wb.payload.vectors.forEach((v) => {
              v.highlight = v.id === 'friction' || v.id === 'weight_x';
            });
          }),
        },
        {
          reasoning: 'Level 3 scaffold: tug-of-war equilibrium analogy.',
          message:
            'Think of a balanced tug-of-war where the rope does not budge: the pull to the left equals the pull to the right ($\\sum F = 0$). Which fundamental law of mechanics describes this state of zero net force?',
          whiteboard: step1Board,
        },
      ],
    },

    // Step 2: PLAN -> EXECUTE (Symbolic) — combine equations for μ_s
    {
      stage: 'PLAN',
      response: {
        internal_reasoning:
          'Student identified Newton’s First Law / static equilibrium. Switch whiteboard to KaTeX Equation Board showing general symbolic equations without numerical substitution, and prompt symbolic elimination for mu_s.',
        current_stage: 'PLAN',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Exactly—Newton’s First Law gives $\\sum F_x = 0$ and $\\sum F_y = 0$, paired with $f_{s,\\max} = \\mu_s N$ at the threshold of slipping. Before plugging in any numbers, combine these three equations symbolically: what simplified trigonometric expression do you get for $\\mu_s$?',
        whiteboard: step2Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        if (/tan|sin\s*\(?\s*(theta|θ|30)?\s*\)?\s*\/\s*cos|sin\s*over\s*cos|cancel/i.test(text)) {
          return { advance: true };
        }
        if (/0\.57|0\.58|1\/sqrt/i.test(text)) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: guide isolating f_s and N separately before dividing.',
          message:
            'Take it one substitution at a time: from Step 1 we have $f_s = mg\\sin\\theta$, and from Step 2 we have $N = mg\\cos\\theta$. If you divide $f_s$ by $N$ to get $\\mu_s = f_s / N$, what cancels out and what trig ratio remains?',
          whiteboard: step2Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight f_{s,max} = mu_s N on the KaTeX board.',
          message:
            'I highlighted the friction relation $f_{s,\\max} = \\mu_s N$ on the board. Substitute $f_s = mg\\sin\\theta$ and $N = mg\\cos\\theta$ into $\\mu_s = f_s / N$—what single trig function equals $\\sin\\theta / \\cos\\theta$?',
          whiteboard: withBoardHighlight(step2Board, (wb) => {
            wb.payload.steps.forEach((s, i) => {
              s.highlight = i === 2;
            });
          }),
        },
        {
          reasoning: 'Level 3 scaffold: algebraic cancellation parallel example.',
          message:
            'Just like $\\frac{5x}{5y}$ cancels the $5$ to leave $\\frac{x}{y}$, here $\\frac{mg\\sin\\theta}{mg\\cos\\theta}$ cancels $mg$. What standard trig function is $\\frac{\\sin\\theta}{\\cos\\theta}$?',
          whiteboard: withBoardHighlight(step2Board, (wb) => {
            wb.payload.steps.forEach((s) => {
              s.highlight = true;
            });
          }),
        },
      ],
    },

    // Step 3: EXECUTE — compute numeric value for θ = 30°
    {
      stage: 'EXECUTE',
      response: {
        internal_reasoning:
          'Student derived symbolic relation mu_s = tan(theta). Advance to EXECUTE stage, display clean cancellation on KaTeX board, and ask student to compute the numerical value for theta = 30 deg.',
        current_stage: 'EXECUTE',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Clean derivation! Notice how $m$ and $g$ cancel completely, leaving $\\mu_s = \\tan(\\theta)$. Now plug in $\\theta = 30^\\circ$—what numerical value do you get for the minimum coefficient of static friction $\\mu_s$?',
        whiteboard: step3Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const nums = text.match(/\d+(?:\.\d+)?/g);
        if (nums) {
          for (const raw of nums) {
            const val = parseFloat(raw);
            if (val >= 0.55 && val <= 0.60) return { advance: true };
          }
          // Check if they typed radians accidentally (tan(30 rad) ~ -6.4) or sin(30)=0.5
          if (nums.some((n) => Math.abs(parseFloat(n) - 0.5) < 0.02)) {
            return {
              advance: false,
              reason: 'misconception',
              note: 'Careful—$0.5$ is $\\sin(30^\\circ)$, not $\\tan(30^\\circ)$! Divide $\\sin(30^\\circ) = 0.5$ by $\\cos(30^\\circ) \\approx 0.866$.',
            };
          }
        }
        if (/1\s*\/\s*sqrt\s*\(?\s*3|sqrt\s*\(?\s*3\s*\)?\s*\/\s*3|0\.577|0\.58/i.test(text)) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: break tan(30°) into sin(30°)/cos(30°).',
          message:
            'Recall the 30-60-90 triangle values: $\\sin(30^\\circ) = 0.5$ and $\\cos(30^\\circ) = \\frac{\\sqrt{3}}{2} \\approx 0.866$. What do you get when you divide $0.5 / 0.866$?',
          whiteboard: step3Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight tan(theta) step and show exact ratio.',
          message:
            'Focus on the highlighted expression $\\mu_s = \\tan(\\theta)$ on the board, and make sure your calculator is in **degree** mode (not radians!). What is $\\tan(30^\\circ)$ rounded to 3 decimal places?',
          whiteboard: step3Board,
        },
        {
          reasoning: 'Level 3 scaffold: relate tan(30°) to 1/√3 ≈ 1/1.732.',
          message:
            'Since $\\sqrt{3} \\approx 1.732$, $\\tan(30^\\circ) = \\frac{1}{\\sqrt{3}} \\approx \\frac{1}{1.732}$. Roughly what decimal slightly larger than $0.5$ does that give?',
          whiteboard: step3Board,
        },
      ],
    },

    // Step 4: VERIFY — units & limiting case check with Plotly interactive curve
    {
      stage: 'VERIFY',
      response: {
        internal_reasoning:
          'Student computed mu_s ≈ 0.577 correctly. Advance to VERIFY stage and switch whiteboard to Plotly showing mu_s(theta) = tan(theta) with an interactive angle slider. Ask for units and limiting-case sanity check.',
        current_stage: 'VERIFY',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Great work—$\\mu_{s,\\min} = \\tan(30^\\circ) \\approx 0.577$! Before we lock this in, let’s verify our physics using the live $\\mu_s(\\theta)$ graph on the right. What are the units of $\\mu_s$, and what happens to $\\mu_{s,\\min}$ in the limiting case as the ramp flattens toward $\\theta \\to 0^\\circ$?',
        whiteboard: step4Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const hasUnits = /unitless|dimensionless|no unit|none|ratio|cancel/i.test(text);
        const hasLimit = /\b(0|zero|vanish|flat|no friction|none|decrease)\b/i.test(text);
        if (hasUnits || hasLimit) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: check units of N/N and drag the θ slider toward 0°.',
          message:
            'Look at $\\mu_s = f_s / N$: both forces are measured in Newtons ($\\text{N}/\\text{N}$), and try sliding $\\theta$ down to $0^\\circ$ on the graph. What units remain, and what value does $\\mu_{s,\\min}$ approach on flat ground?',
          whiteboard: step4Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight (0, 0) limiting point on Plotly graph.',
          message:
            'I added a highlighted point right at $\\theta = 0^\\circ$ on the Plotly curve. Does a block sitting on completely flat ground need any friction to stay put, and does $\\mu_s$ carry any physical units?',
          whiteboard: withBoardHighlight(step4Board, (wb) => {
            wb.payload.highlight_points.push({ x: 0, y: 0, label: 'Flat Limit: θ = 0° → μₛ = 0' });
          }),
        },
        {
          reasoning: 'Level 3 scaffold: analogy of a marble on a level table.',
          message:
            'Like a coin resting on a perfectly level table, there is zero sideways pull when $\\theta = 0^\\circ$, so zero friction is needed ($\\mu_s \\to 0$), and dividing force by force cancels all units. Does that match our formula $\\mu_s = \\tan\\theta$?',
          whiteboard: step4Board,
        },
      ],
    },

    // Step 5: VERIFY Complete
    {
      stage: 'VERIFY',
      response: {
        internal_reasoning:
          'Student successfully verified dimensional consistency (dimensionless) and the flat-plane limit (tan(0°) = 0). Mark stage_completed = true and display verified summary ledger.',
        current_stage: 'VERIFY',
        scaffolding_level: 0,
        stage_completed: true,
        socratic_message:
          'Verified! $\\mu_{s,\\min} = 0.577$ is dimensionless, vanishes cleanly on a flat surface ($\\theta \\to 0^\\circ$), and is completely independent of the block’s mass. You completed all 4 Pólya stages—click any Snapshot tab above to review earlier diagrams, or pick the next starter problem!',
        whiteboard: step5Board,
      },
      evaluate() {
        return { advance: false, completed: true };
      },
      scaffolds: [],
    },
  ];
}

// ============================================================================
// SCENARIO 2: Ideal Gas Isothermal Expansion (Plotly → KaTeX → Plotly)
// ============================================================================
function buildIdealGasScenario() {
  const iso300 = generateIsothermPoints(2.0, 300, 5.0, 20.0);
  const iso450 = generateIsothermPoints(2.0, 450, 5.0, 20.0);

  const step0Board = {
    mode: 'plotly',
    title: 'P–V Diagram: Isothermal Expansion (T = 300 K)',
    payload: {
      x_label: 'Volume V (L)',
      y_label: 'Pressure P (atm)',
      traces: [
        {
          name: 'Isothermal (T = 300 K)',
          x: iso300.x,
          y: iso300.y,
          type: 'scatter',
          mode: 'lines',
          color: '#4f46e5',
          fill: 'tozeroy',
        },
      ],
      highlight_points: [
        { x: 5.0, y: 9.85, label: 'State 1 (5 L, 9.85 atm)' },
        { x: 20.0, y: 2.46, label: 'State 2 (20 L, 2.46 atm)' },
      ],
      caption: 'Shaded area under the P–V curve represents boundary work W.',
      dynamic_model: { type: 'isothermal_pv', n: 2.0, T: 300, v1: 5.0, v2: 20.0 },
      sliders: [
        { id: 'T', label: 'Temperature T', min: 200, max: 500, step: 10, value: 300, unit: 'K' },
      ],
    },
  };

  const step1Board = {
    mode: 'katex',
    title: 'Governing Laws: Boundary Work & Ideal Gas Law',
    payload: {
      caption: 'General equations before symbolic substitution (Plan Stage).',
      steps: [
        {
          latex: 'W = \\int_{V_1}^{V_2} P\\,dV',
          note: 'Reversible boundary work equals the area under the P–V curve',
          highlight: true,
        },
        {
          latex: 'P V = n R T',
          note: 'Ideal gas equation of state (T is constant during isothermal expansion)',
          highlight: false,
        },
      ],
      variables: [
        { symbol: 'n', meaning: 'Amount of gas', value: '2.0', unit: 'mol', status: 'known' },
        { symbol: 'T', meaning: 'Constant temperature', value: '300', unit: 'K', status: 'known' },
        { symbol: 'V_1', meaning: 'Initial volume', value: '5.0', unit: 'L', status: 'known' },
        { symbol: 'V_2', meaning: 'Final volume', value: '20.0', unit: 'L', status: 'known' },
        { symbol: 'R', meaning: 'Universal gas constant', value: '8.314', unit: 'J/(mol\\cdot K)', status: 'known' },
        { symbol: 'W', meaning: 'Boundary work done', value: '?', unit: 'kJ', status: 'unknown' },
      ],
    },
  };

  const step2Board = {
    mode: 'katex',
    title: 'Symbolic Integration of Isothermal Work',
    payload: {
      caption: 'Substituting P = nRT/V allows integrating directly with respect to V.',
      steps: [
        {
          latex: 'W = \\int_{V_1}^{V_2} \\frac{n R T}{V}\\,dV = n R T \\int_{V_1}^{V_2} \\frac{1}{V}\\,dV',
          note: 'n, R, and T are constants and pull cleanly outside the integral',
          highlight: false,
        },
        {
          latex: 'W = n R T \\ln\\!\\left(\\frac{V_2}{V_1}\\right)',
          note: 'Integrated symbolic work formula for a reversible isothermal ideal gas process',
          highlight: true,
        },
      ],
      variables: [
        { symbol: 'n R T', meaning: 'Thermal energy scale', value: '(2.0)(8.314)(300)', unit: 'J', status: 'known' },
        { symbol: 'V_2 / V_1', meaning: 'Expansion ratio', value: '20.0 / 5.0 = 4', unit: '-', status: 'derived' },
        { symbol: 'W', meaning: 'Boundary work', value: '?', unit: 'kJ', status: 'unknown' },
      ],
    },
  };

  const step3Board = {
    mode: 'plotly',
    title: 'Verification: Comparing Isotherms (300 K vs 450 K)',
    payload: {
      x_label: 'Volume V (L)',
      y_label: 'Pressure P (atm)',
      traces: [
        {
          name: 'Isothermal (T = 300 K) → W = 6.92 kJ',
          x: iso300.x,
          y: iso300.y,
          type: 'scatter',
          mode: 'lines',
          color: '#4f46e5',
          fill: 'tozeroy',
        },
        {
          name: 'Higher Temp Reference (T = 450 K) → W = 10.37 kJ',
          x: iso450.x,
          y: iso450.y,
          type: 'scatter',
          mode: 'lines',
          color: '#059669',
          dash: 'dash',
        },
      ],
      highlight_points: [
        { x: 5.0, y: 9.85, label: 'State 1 (300 K)' },
        { x: 20.0, y: 2.46, label: 'State 2 (300 K)' },
      ],
      caption: 'Notice V₂ > V₁ produces positive work W > 0, and raising T increases the area linearly.',
      dynamic_model: { type: 'isothermal_pv', n: 2.0, T: 300, v1: 5.0, v2: 20.0 },
      sliders: [
        { id: 'T', label: 'Explore Temperature T', min: 200, max: 500, step: 10, value: 300, unit: 'K' },
      ],
    },
  };

  const step4Board = {
    mode: 'katex',
    title: 'Verified Solution — Isothermal Ideal Gas Work',
    payload: {
      caption: 'Verification complete: positive expansion work confirmed and volume units cancel in V₂/V₁.',
      steps: [
        {
          latex: 'W = (2.0\\text{ mol})(8.314\\text{ J/(mol}\\cdot\\text{K)})(300\\text{ K})\\ln\\!\\left(\\frac{20.0\\text{ L}}{5.0\\text{ L}}\\right) = 6915.4\\text{ J} \\approx +6.92\\text{ kJ}',
          note: 'Units of L cancel inside the ratio V₂/V₁ = 4, and mol·K cancel cleanly to leave Joules.',
          highlight: true,
        },
        {
          latex: '\\Delta U = 0 \\implies Q = W = +6.92\\text{ kJ}',
          note: 'First Law sanity check: all heat absorbed at constant T converts into boundary work.',
          highlight: false,
        },
      ],
      variables: [
        { symbol: 'n R T', meaning: 'Isothermal prefactor', value: '4988.4', unit: 'J', status: 'derived' },
        { symbol: '\\ln(V_2/V_1)', meaning: 'Natural log of ratio', value: '1.3863', unit: '-', status: 'derived' },
        { symbol: 'W', meaning: 'Boundary work done', value: '+6.92', unit: 'kJ', status: 'verified' },
      ],
    },
  };

  return [
    // Step 0: UNDERSTAND — constant T & area = work
    {
      stage: 'UNDERSTAND',
      response: {
        internal_reasoning:
          'Start Ideal Gas scenario in UNDERSTAND stage with interactive Plotly P-V curve. Ask what stays constant in an isothermal process and what the shaded area represents.',
        current_stage: 'UNDERSTAND',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'I plotted the $P\\text{–}V$ expansion curve from $V_1 = 5.0\\text{ L}$ to $V_2 = 20.0\\text{ L}$ (feel free to drag the Temperature slider to see how the curve shifts!). In an **isothermal** process, which thermodynamic property remains constant, and what physical quantity does the shaded area under the curve represent?',
        whiteboard: step0Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const hasTemp = /temp|300|\bT\b/i.test(text);
        const hasWork = /work|energy|\bW\b|integral|p\s*dv/i.test(text);
        if (hasTemp && hasWork) return { advance: true };
        if (hasTemp || hasWork) {
          return {
            advance: false,
            reason: 'partial',
            note: hasTemp
              ? 'Correct—temperature $T$ stays constant! And what physical quantity equals the shaded area $\\int P\\,dV$ under the curve?'
              : 'Yes—the shaded area represents boundary work $W$! And which thermodynamic variable stays constant during an isothermal process?',
          };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: break down the Greek root iso-thermal and area = height × width.',
          message:
            'Look at the word *iso-thermal* ("same heat/temperature") and multiply the axis units: Pressure $\\times$ Volume has units of Force/Area $\\times$ Volume = Force $\\times$ Distance. Which property stays constant, and what quantity is Force $\\times$ Distance?',
          whiteboard: step0Board,
        },
        {
          reasoning: 'Level 2 scaffold: emphasize the shaded region and curve label on Plotly.',
          message:
            'Check the legend (`T = 300 K`) and the shaded region between the two amber state points on the $P\\text{–}V$ graph. What stays fixed along that curve, and what energy transfer does the shaded area measure?',
          whiteboard: withBoardHighlight(step0Board, (wb) => {
            wb.payload.caption = 'HINT: Look at the legend label (constant T) and recall W = ∫ P dV.';
          }),
        },
        {
          reasoning: 'Level 3 scaffold: piston pushing analogy.',
          message:
            'Imagine a warm gas inside a cylinder submerged in a $300\\text{ K}$ water bath slowly pushing a piston outward: the bath holds **temperature** fixed while the gas pushes the piston to do mechanical **work**. Ready to express that work as an integral?',
          whiteboard: step0Board,
        },
      ],
    },

    // Step 1: PLAN — eliminate P using PV = nRT
    {
      stage: 'PLAN',
      response: {
        internal_reasoning:
          'Student understood constant T and area = boundary work. Transition to PLAN with KaTeX showing W = ∫ P dV and PV = nRT without numerical substitution.',
        current_stage: 'PLAN',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Exactly right—temperature $T$ is constant and the shaded area is boundary work $W = \\int_{V_1}^{V_2} P\\,dV$. Notice $P$ drops as $V$ grows, so we cannot pull $P$ outside the integral! How can we use the Ideal Gas Law on the board to rewrite $P$ in terms of $V$ and integrate?',
        whiteboard: step1Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        if (/nrt\s*\/\s*v|n\s*\*?\s*r\s*\*?\s*t\s*\/\s*v|ln|log|1\s*\/\s*v|substitut|replace p/i.test(text)) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: ask student to solve PV = nRT for P.',
          message:
            'Start with Step 2 on the board: $PV = nRT$. If you divide both sides by $V$, what expression do you get for $P$ to substitute into $\\int P\\,dV$?',
          whiteboard: step1Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight PV = nRT step on KaTeX board.',
          message:
            'I highlighted $PV = nRT$ on the Equation Board. Solve it for $P$, plug it into $W = \\int P\\,dV$, and pull the constants $n, R, T$ out—what is the integral of $\\frac{1}{V}\\,dV$?',
          whiteboard: withBoardHighlight(step1Board, (wb) => {
            wb.payload.steps[0].highlight = false;
            wb.payload.steps[1].highlight = true;
          }),
        },
        {
          reasoning: 'Level 3 scaffold: calculus reminder that ∫ (1/x) dx = ln(x).',
          message:
            'Since $n, R,$ and $T$ stay fixed, writing $P = \\frac{nRT}{V}$ gives $W = nRT \\int_{V_1}^{V_2} \\frac{1}{V}\\,dV$. Just as $\\int \\frac{1}{x}\\,dx = \\ln(x)$, what symbolic formula do we get for $W$?',
          whiteboard: withBoardHighlight(step1Board, (wb) => {
            wb.payload.steps[0].highlight = true;
            wb.payload.steps[1].highlight = true;
          }),
        },
      ],
    },

    // Step 2: EXECUTE — compute numeric value of W in kJ (or J)
    {
      stage: 'EXECUTE',
      response: {
        internal_reasoning:
          'Student substituted P = nRT/V to get W = nRT ln(V2/V1). Advance to EXECUTE, display symbolic derivation on KaTeX, and ask for the numeric value in kJ (or J).',
        current_stage: 'EXECUTE',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Nicely done—substituting $P = \\frac{nRT}{V}$ and integrating gives $W = nRT\\ln(V_2/V_1)$! Now plug in $n = 2.0\\text{ mol}$, $R = 8.314\\text{ J/(mol}\\cdot\\text{K)}$, $T = 300\\text{ K}$, and $V_2/V_1 = 20/5 = 4$. What numerical value do you get for $W$ in kJ?',
        whiteboard: step2Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const nums = text.match(/\d+(?:\.\d+)?/g);
        if (nums) {
          for (const raw of nums) {
            const v = parseFloat(raw);
            // Accept ~6.92 kJ (6.8..7.05) OR ~6915 J (6850..7000)
            if ((v >= 6.8 && v <= 7.05) || (v >= 6850 && v <= 7000)) {
              return { advance: true };
            }
          }
          // Common mistake: base-10 log instead of natural log (4988.4 * log10(4) ≈ 3003 J = 3.00 kJ)
          if (nums.some((n) => Math.abs(parseFloat(n) - 3.0) < 0.25 || Math.abs(parseFloat(n) - 3003) < 100)) {
            return {
              advance: false,
              reason: 'misconception',
              note: 'Aha! That looks like base-10 $\\log_{10}(4) \\approx 0.602$ instead of natural log $\\ln(4) \\approx 1.386$. Recompute using $\\ln(4)$!',
            };
          }
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: split calculation into prefactor nRT and ln(4).',
          message:
            'Split the arithmetic into two clean pieces: first compute $nRT = 2.0 \\times 8.314 \\times 300 = 4988.4\\text{ J}$, then multiply by $\\ln(4) \\approx 1.3863$. What do you get in Joules and kJ?',
          whiteboard: step2Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight W = nRT ln(V2/V1) and show ratio V2/V1 = 4.',
          message:
            'Look at the highlighted formula on the Equation Board with $nRT = 4988.4\\text{ J}$ and $\\ln(4) \\approx 1.3863$. Multiply those two numbers and divide by $1000$ to express $W$ in kilojoules (kJ)!',
          whiteboard: step2Board,
        },
        {
          reasoning: 'Level 3 scaffold: rough mental estimation check.',
          message:
            'For a quick mental check: $5000\\text{ J} = 5\\text{ kJ}$, and multiplying $5\\text{ kJ}$ by about $1.39$ lands just under $7\\text{ kJ}$. What exact value to two decimal places do you get?',
          whiteboard: step2Board,
        },
      ],
    },

    // Step 3: VERIFY — sign convention & why L cancels
    {
      stage: 'VERIFY',
      response: {
        internal_reasoning:
          'Student calculated W ≈ 6.92 kJ. Advance to VERIFY stage with dual-isotherm Plotly graph and ask student to verify the positive sign and unit cancellation of Liters inside ln(V2/V1).',
        current_stage: 'VERIFY',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Spot on—$W \\approx +6.92\\text{ kJ}$! Let’s run a Pólya verification check on the live graph: why is $W$ **positive** here, and why did we NOT need to convert volumes from Liters (L) into $\\text{m}^3$ inside $\\ln(V_2/V_1)$?',
        whiteboard: step3Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const hasSign = /expan|greater|v2.*v1|done by|outward|positive|push/i.test(text);
        const hasUnits = /cancel|ratio|dimensionless|divide|same unit|l\/l/i.test(text);
        if (hasSign || hasUnits) return { advance: true };
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: check V2/V1 > 1 and L/L cancellation.',
          message:
            'Look at the fraction $\\frac{20.0\\text{ L}}{5.0\\text{ L}}$: what happens to the unit $\\text{L}$ in the numerator and denominator, and since $V_2 > V_1$, is $\\ln(V_2/V_1)$ positive or negative?',
          whiteboard: step3Board,
        },
        {
          reasoning: 'Level 2 scaffold: point to State 1 -> State 2 expansion direction on graph.',
          message:
            'Follow the two highlighted state points from left ($5\\text{ L}$) to right ($20\\text{ L}$) on the Plotly graph: the gas expands ($V_2 > V_1$, doing work on its surroundings), and $\\text{L}/\\text{L}$ cancels cleanly. Does the sign and unit check out?',
          whiteboard: step3Board,
        },
        {
          reasoning: 'Level 3 scaffold: analogy of doubling a recipe.',
          message:
            'Whether you measure a ratio in cups or milliliters, quadrupling the volume always gives the pure number $4$ ($\\text{L}$ cancels!), and an expanding gas pushes outward so $W > 0$. Ready to finalize our verified solution?',
          whiteboard: step3Board,
        },
      ],
    },

    // Step 4: VERIFY Complete
    {
      stage: 'VERIFY',
      response: {
        internal_reasoning:
          'Student confirmed positive sign for expansion and dimensionless volume ratio. Mark stage_completed = true and render final verified KaTeX ledger.',
        current_stage: 'VERIFY',
        scaffolding_level: 0,
        stage_completed: true,
        socratic_message:
          'Verified! $W = +6.92\\text{ kJ}$ is positive because the gas expands ($V_2 > V_1$), volume units cancel cleanly inside the dimensionless ratio $V_2/V_1 = 4$, and by the First Law ($\\Delta U = 0$) the gas also absorbs $Q = +6.92\\text{ kJ}$ of heat. You finished all 4 Pólya stages!',
        whiteboard: step4Board,
      },
      evaluate() {
        return { advance: false, completed: true };
      },
      scaffolds: [],
    },
  ];
}

// ============================================================================
// SCENARIO 3: Steady-State Mixing Tank Mass Balance (Mermaid → KaTeX → Mermaid)
// ============================================================================
function buildMixingTankScenario() {
  const step0Board = {
    mode: 'mermaid',
    title: 'Control Volume: Steady-State Mixing Tank',
    payload: {
      diagram: `flowchart LR
  In1["Stream 1: 100 kg/h\\n(10% NaCl, 90% H2O)"] --> Mixer((Mixing Tank))
  In2["Stream 2: m2 = ? kg/h\\n(50% NaCl, 50% H2O)"] --> Mixer
  Mixer --> Out["Product Stream 3: m3 = ? kg/h\\n(25% NaCl, 75% H2O)"]
  style Mixer fill:#eef2ff,stroke:#4f46e5,stroke-width:2px
  style In2 fill:#fffbeb,stroke:#f59e0b,stroke-width:2px
  style Out fill:#fffbeb,stroke:#f59e0b,stroke-width:2px`,
      caption: 'Draw system boundary around the Mixing Tank — two unknown flow rates (m2, m3).',
    },
  };

  const step1Board = {
    mode: 'katex',
    title: 'Steady-State Mass Balance Equations (Symbolic Plan)',
    payload: {
      caption: 'Steady state means Accumulation = 0, so Input = Output for total mass and each component.',
      steps: [
        {
          latex: '\\dot{m}_1 + \\dot{m}_2 = \\dot{m}_3',
          note: 'Overall (total) mass balance around the mixing tank',
          highlight: true,
        },
        {
          latex: 'w_1 \\dot{m}_1 + w_2 \\dot{m}_2 = w_3 \\dot{m}_3',
          note: 'Component mass balance for NaCl (salt)',
          highlight: false,
        },
      ],
      variables: [
        { symbol: '\\dot{m}_1', meaning: 'Stream 1 flow rate', value: '100', unit: 'kg/h', status: 'known' },
        { symbol: 'w_1', meaning: 'Stream 1 NaCl fraction', value: '0.10', unit: 'kg/kg', status: 'known' },
        { symbol: 'w_2', meaning: 'Stream 2 NaCl fraction', value: '0.50', unit: 'kg/kg', status: 'known' },
        { symbol: 'w_3', meaning: 'Outlet NaCl fraction', value: '0.25', unit: 'kg/kg', status: 'known' },
        { symbol: '\\dot{m}_2', meaning: 'Stream 2 flow rate', value: '?', unit: 'kg/h', status: 'unknown' },
        { symbol: '\\dot{m}_3', meaning: 'Outlet flow rate', value: '?', unit: 'kg/h', status: 'unknown' },
      ],
    },
  };

  const step2Board = {
    mode: 'katex',
    title: 'Substitute & Solve for Unknown Flow Rate ṁ₂',
    payload: {
      caption: 'Eliminating ṁ₃ yields a single linear equation in ṁ₂.',
      steps: [
        {
          latex: '\\dot{m}_3 = \\dot{m}_1 + \\dot{m}_2 = 100 + \\dot{m}_2',
          note: 'Express outlet flow rate in terms of Stream 2',
          highlight: false,
        },
        {
          latex: '0.10(100) + 0.50\\,\\dot{m}_2 = 0.25(100 + \\dot{m}_2)',
          note: 'NaCl component balance with a single unknown ṁ₂',
          highlight: true,
        },
      ],
      variables: [
        { symbol: 'w_1 \\dot{m}_1', meaning: 'NaCl entering in Stream 1', value: '10.0', unit: 'kg/h', status: 'derived' },
        { symbol: '\\dot{m}_2', meaning: 'Stream 2 flow rate', value: '?', unit: 'kg/h', status: 'unknown' },
        { symbol: '\\dot{m}_3', meaning: 'Outlet flow rate', value: '100 + \\dot{m}_2', unit: 'kg/h', status: 'unknown' },
      ],
    },
  };

  const step3Board = {
    mode: 'mermaid',
    title: 'Verification Flowsheet: Check Water Closure',
    payload: {
      diagram: `flowchart LR
  In1["Stream 1: 100 kg/h\\n10 kg/h NaCl | 90 kg/h H2O"] --> Mixer((Mixing Tank\\nAccumulation = 0))
  In2["Stream 2: 60 kg/h\\n30 kg/h NaCl | 30 kg/h H2O"] --> Mixer
  Mixer --> Out["Product Stream 3: 160 kg/h\\n40 kg/h NaCl | ? kg/h H2O"]
  style Mixer fill:#eef2ff,stroke:#4f46e5,stroke-width:2px
  style In2 fill:#ecfdf5,stroke:#059669,stroke-width:2px
  style Out fill:#fffbeb,stroke:#f59e0b,stroke-width:2px`,
      caption: 'Independent check: verify the unused Water (H₂O) mass balance closes cleanly.',
    },
  };

  const step4Board = {
    mode: 'katex',
    title: 'Verified Solution — Complete Mass Balance Closure',
    payload: {
      caption: 'Verification complete: Total, NaCl, and independent Water balances all close to 0.0% error.',
      steps: [
        {
          latex: '\\dot{m}_2 = 60\\text{ kg/h}, \\qquad \\dot{m}_3 = 100 + 60 = 160\\text{ kg/h}',
          note: 'Required 50% brine feed and total 25% product rate',
          highlight: true,
        },
        {
          latex: '\\text{H}_2\\text{O In} = 0.90(100) + 0.50(60) = 120\\text{ kg/h} \\;\\stackrel{\\checkmark}{=}\\; 0.75(160) = \\text{H}_2\\text{O Out}',
          note: 'Independent water balance confirms zero arithmetic error',
          highlight: false,
        },
      ],
      variables: [
        { symbol: '\\dot{m}_2', meaning: 'Stream 2 (50% NaCl)', value: '60', unit: 'kg/h', status: 'verified' },
        { symbol: '\\dot{m}_3', meaning: 'Product (25% NaCl)', value: '160', unit: 'kg/h', status: 'verified' },
        { symbol: '\\dot{m}_{\\text{NaCl}}', meaning: 'Salt In = Salt Out', value: '40 = 40', unit: 'kg/h', status: 'verified' },
        { symbol: '\\dot{m}_{\\text{H}_2\\text{O}}', meaning: 'Water In = Water Out', value: '120 = 120', unit: 'kg/h', status: 'verified' },
      ],
    },
  };

  return [
    // Step 0: UNDERSTAND — steady state => accumulation = 0 & 2 independent equations
    {
      stage: 'UNDERSTAND',
      response: {
        internal_reasoning:
          'Start Mixing Tank scenario in UNDERSTAND stage with Mermaid control-volume flowchart. Ask what steady-state implies for accumulation and how many independent balance equations exist.',
        current_stage: 'UNDERSTAND',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'I mapped out our mixing tank control volume on the whiteboard, with two unknown flow rates ($\\dot{m}_2$ and $\\dot{m}_3$). First, what does **steady state** imply about mass accumulation inside the tank, and how many independent mass balance equations can we write for a 2-component (NaCl + water) mixture?',
        whiteboard: step0Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const hasSteady = /zero|0|in\s*=\s*out|no accum|constant|equal/i.test(text);
        const hasTwo = /\b(2|two)\b/i.test(text);
        if (hasSteady && hasTwo) return { advance: true };
        if (hasSteady || hasTwo) {
          return {
            advance: false,
            reason: 'partial',
            note: hasSteady
              ? 'Correct—steady state means Accumulation $= 0$ ($\\text{In} = \\text{Out}$)! How many independent equations do we get for 2 chemical species (NaCl and water)?'
              : 'Yes—2 independent equations! And what does "steady state" tell us about mass accumulation inside the tank?',
          };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: recall Accumulation = In - Out at steady state.',
          message:
            'At steady state, the tank level and concentration never change with time, so $\\text{Accumulation} = ?$. Since there are 2 species (NaCl and water), how many independent balances can we write to match our 2 unknowns?',
          whiteboard: step0Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight Mixer node in amber with Accumulation = 0 hint.',
          message:
            'Look at the highlighted **Mixing Tank** control volume on the whiteboard: nothing builds up inside ($\\text{In} = \\text{Out}$), and we have 2 unknowns ($\\dot{m}_2, \\dot{m}_3$). How many independent equations do 2 components give us?',
          whiteboard: withBoardHighlight(step0Board, (wb) => {
            wb.payload.diagram = wb.payload.diagram.replace(
              'style Mixer fill:#eef2ff,stroke:#4f46e5,stroke-width:2px',
              'style Mixer fill:#fffbeb,stroke:#f59e0b,stroke-width:3px'
            );
            wb.payload.caption = 'HINT: Steady-state control volume → Accumulation = 0 (In = Out).';
          }),
        },
        {
          reasoning: 'Level 3 scaffold: bathtub analogy for steady state.',
          message:
            'Think of a sink where water flows in at the exact rate it drains—zero accumulation! With 2 components (salt + water), we get **2** independent equations (e.g., Total mass + NaCl). Ready to write them down?',
          whiteboard: step0Board,
        },
      ],
    },

    // Step 1: PLAN — express m3 = m1 + m2 and substitute into NaCl balance
    {
      stage: 'PLAN',
      response: {
        internal_reasoning:
          'Student confirmed steady state (Accumulation = 0) and 2 independent balances. Advance to PLAN stage, show general Total and NaCl balance equations on KaTeX board, and ask how to eliminate m3.',
        current_stage: 'PLAN',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Exactly—steady state means Accumulation $= 0$, giving us 2 independent balances (Total mass and NaCl) for our 2 unknowns. Look at Step 1 and Step 2 on the Equation Board: how can we eliminate $\\dot{m}_3$ so we are left with a single equation containing only $\\dot{m}_2$?',
        whiteboard: step1Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        if (/m1\s*\+\s*m2|100\s*\+\s*m|substitut|replace|plug|eliminat|total.*into.*nacl|in.*salt/i.test(text)) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: point to Step 1 (m3 = m1 + m2).',
          message:
            'Notice Step 1 already isolates $\\dot{m}_3 = \\dot{m}_1 + \\dot{m}_2$. Where can you substitute $(\\dot{m}_1 + \\dot{m}_2)$ so that $\\dot{m}_3$ disappears completely?',
          whiteboard: step1Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight the NaCl balance step on the KaTeX board.',
          message:
            'Look at the highlighted NaCl balance $w_1\\dot{m}_1 + w_2\\dot{m}_2 = w_3\\dot{m}_3$. If you replace $\\dot{m}_3$ on the right-hand side with $(100 + \\dot{m}_2)$, how many unknowns remain?',
          whiteboard: withBoardHighlight(step1Board, (wb) => {
            wb.payload.steps[0].highlight = false;
            wb.payload.steps[1].highlight = true;
          }),
        },
        {
          reasoning: 'Level 3 scaffold: standard 2×2 system substitution analogy.',
          message:
            'Just like solving $x + y = 10$ and $2x + 5y = 32$ by substituting $y = 10 - x$, we substitute $\\dot{m}_3 = 100 + \\dot{m}_2$ into the NaCl equation. Shall we substitute and solve for $\\dot{m}_2$?',
          whiteboard: step1Board,
        },
      ],
    },

    // Step 2: EXECUTE — solve linear equation for m2 = 60 kg/h and m3 = 160 kg/h
    {
      stage: 'EXECUTE',
      response: {
        internal_reasoning:
          'Student proposed substituting m3 = m1 + m2 into the NaCl balance. Advance to EXECUTE stage, display 0.10(100) + 0.50 m2 = 0.25(100 + m2), and ask student to solve for m2 and m3.',
        current_stage: 'EXECUTE',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Great strategy! Substituting $\\dot{m}_3 = 100 + \\dot{m}_2$ into the NaCl balance gives $0.10(100) + 0.50\\,\\dot{m}_2 = 0.25(100 + \\dot{m}_2)$. Expand and collect the $\\dot{m}_2$ terms—what values do you get for $\\dot{m}_2$ and $\\dot{m}_3$ (in kg/h)?',
        whiteboard: step2Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        const nums = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
        const has60 = nums.some((n) => Math.abs(n - 60) < 0.5);
        const has160 = nums.some((n) => Math.abs(n - 160) < 0.5);
        if (has60) return { advance: true };
        if (has160 && !has60) {
          return {
            advance: false,
            reason: 'partial',
            note: 'You got $\\dot{m}_3 = 160\\text{ kg/h}$ right! And since $\\dot{m}_3 = 100 + \\dot{m}_2$, what is $\\dot{m}_2$?',
          };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: expand both sides cleanly (10 + 0.50 m2 = 25 + 0.25 m2).',
          message:
            'Expand both sides step-by-step: $10 + 0.50\\,\\dot{m}_2 = 25 + 0.25\\,\\dot{m}_2$. Subtract $0.25\\,\\dot{m}_2$ and $10$ from both sides—what is $0.25\\,\\dot{m}_2$ equal to?',
          whiteboard: step2Board,
        },
        {
          reasoning: 'Level 2 scaffold: show intermediate linear equation highlighted on KaTeX board.',
          message:
            'I added the simplified equation $0.25\\,\\dot{m}_2 = 15$ to the board. Divide $15$ by $0.25$ to find $\\dot{m}_2$, then add $100$ to get $\\dot{m}_3$!',
          whiteboard: withBoardHighlight(step2Board, (wb) => {
            wb.payload.steps.forEach((s) => { s.highlight = false; });
            wb.payload.steps.push({
              latex: '0.25\\,\\dot{m}_2 = 15 \\implies \\dot{m}_2 = \\frac{15}{0.25}',
              note: 'Collected ṁ₂ terms on the left and constants on the right',
              highlight: true,
            });
          }),
        },
        {
          reasoning: 'Level 3 scaffold: dividing by 0.25 is multiplying by 4.',
          message:
            'Remember dividing by $0.25$ (one quarter) is the same as multiplying by $4$! What is $15 \\times 4$ for $\\dot{m}_2$, and what does that make $\\dot{m}_3 = 100 + \\dot{m}_2$?',
          whiteboard: step2Board,
        },
      ],
    },

    // Step 3: VERIFY — independent Water (H2O) mass balance check
    {
      stage: 'VERIFY',
      response: {
        internal_reasoning:
          'Student solved m2 = 60 kg/h (and m3 = 160 kg/h). Advance to VERIFY stage with updated Mermaid flowsheet and ask for an independent Water (H2O) component closure check.',
        current_stage: 'VERIFY',
        scaffolding_level: 0,
        stage_completed: false,
        socratic_message:
          'Spot on—$\\dot{m}_2 = 60\\text{ kg/h}$ and $\\dot{m}_3 = 160\\text{ kg/h}$! In process engineering, we always verify using the **unused** component balance (Water, $\\text{H}_2\\text{O}$). Looking at the updated flowsheet, does total Water In ($90 + 30\\text{ kg/h}$) match Water Out ($75\\%$ of $160\\text{ kg/h}$)?',
        whiteboard: step3Board,
      },
      evaluate(text, isStuck) {
        if (isStuck) return { advance: false, reason: 'stuck' };
        if (/120|yes|match|equal|close|check|correct|yep|true|0\.75/i.test(text)) {
          return { advance: true };
        }
        return { advance: false, reason: 'unclear' };
      },
      scaffolds: [
        {
          reasoning: 'Level 1 scaffold: compare 90 + 30 vs 0.75 × 160.',
          message:
            'Compute both sides: Water In $= 90 + 30 = ?\\text{ kg/h}$, and Water Out $= 0.75 \\times 160 = ?\\text{ kg/h}$. Do both equal the same number?',
          whiteboard: step3Board,
        },
        {
          reasoning: 'Level 2 scaffold: highlight Product Stream 3 on Mermaid flowsheet.',
          message:
            'Check the highlighted Product Stream node on the right: $75\\%$ (three-quarters) of $160\\text{ kg/h}$ is $120\\text{ kg/h}$ of water. Does that match the $90 + 30\\text{ kg/h}$ entering the tank?',
          whiteboard: step3Board,
        },
        {
          reasoning: 'Level 3 scaffold: simple quarter-of-160 mental check.',
          message:
            'One quarter of $160$ is $40\\text{ kg/h}$ (salt), leaving three quarters $= 120\\text{ kg/h}$ (water)—matching $90 + 30 = 120\\text{ kg/h}$ entering! Ready to seal the verified mass balance?',
          whiteboard: step3Board,
        },
      ],
    },

    // Step 4: VERIFY Complete
    {
      stage: 'VERIFY',
      response: {
        internal_reasoning:
          'Student verified independent water balance closure (120 = 120 kg/h). Mark stage_completed = true and render final verified closure ledger.',
        current_stage: 'VERIFY',
        scaffolding_level: 0,
        stage_completed: true,
        socratic_message:
          'Verified! Water In ($120\\text{ kg/h}$) equals Water Out ($120\\text{ kg/h}$) with zero discrepancy, confirming $\\dot{m}_2 = 60\\text{ kg/h}$ and $\\dot{m}_3 = 160\\text{ kg/h}$. You completed all 4 Pólya stages—review any step via the Snapshot tabs or switch to another problem!',
        whiteboard: step4Board,
      },
      evaluate() {
        return { advance: false, completed: true };
      },
      scaffolds: [],
    },
  ];
}

const SCENARIO_BUILDERS = {
  'inclined-plane': buildInclinedPlaneScenario,
  'ideal-gas': buildIdealGasScenario,
  'mixing-tank': buildMixingTankScenario,
};

export class MockEngine {
  constructor() {
    this.problemId = 'inclined-plane';
    this.steps = buildInclinedPlaneScenario();
    this.stepIndex = 0;
    this.scaffoldLevel = 0;
  }

  /**
   * Initializes a scripted walkthrough and returns the Turn 0 validated JSON response.
   */
  async startScenario(problemId) {
    this.problemId = SCENARIO_BUILDERS[problemId] ? problemId : 'inclined-plane';
    this.steps = SCENARIO_BUILDERS[this.problemId]();
    this.stepIndex = 0;
    this.scaffoldLevel = 0;

    // Brief realistic thinking delay (keeps UI responsive & crisp)
    await new Promise((r) => setTimeout(r, 240));
    const parsed = parsePolyaResponse(deepClone(this.steps[0].response));
    return parsed;
  }

  /**
   * Evaluates student input (or "I'm stuck" trigger) and returns the next validated JSON payload.
   */
  async respond(userText, { isStuck = false } = {}) {
    await new Promise((r) => setTimeout(r, 380));

    const currentStep = this.steps[this.stepIndex];
    const hasNextStep = this.stepIndex < this.steps.length - 1;

    if (!hasNextStep) {
      const doneResp = deepClone(currentStep.response);
      doneResp.internal_reasoning = 'Scenario already verified and completed. Offer review or new problem.';
      doneResp.socratic_message =
        'This problem is already verified! You can inspect earlier whiteboard snapshots using the tabs on the right, experiment with interactive sliders, or pick a different starter problem from the top menu.';
      return parsePolyaResponse(doneResp);
    }

    const stuckTriggered = isStuck || STUCK_REGEX.test(userText || '');
    const verdict = currentStep.evaluate(String(userText || ''), stuckTriggered);

    // Advance if answer matched, OR if the student already exhausted Level 3 scaffolding and submitted a genuine attempt
    const shouldAdvance =
      verdict.advance ||
      (!stuckTriggered && this.scaffoldLevel >= 3 && String(userText || '').trim().length >= 2);

    if (shouldAdvance) {
      this.stepIndex += 1;
      this.scaffoldLevel = 0;
      const nextPayload = deepClone(this.steps[this.stepIndex].response);
      return parsePolyaResponse(nextPayload);
    }

    // Stay on current step and escalate tiered scaffolding (1 -> 2 -> 3)
    this.scaffoldLevel = Math.min(3, this.scaffoldLevel + 1);
    const scaffolds = currentStep.scaffolds || [];
    const chosen = scaffolds[Math.min(this.scaffoldLevel - 1, scaffolds.length - 1)];

    const scaffoldResponse = {
      internal_reasoning: `${chosen?.reasoning || 'Provide tiered Socratic hint.'} (Escalated to scaffolding_level = ${this.scaffoldLevel}; student input: "${String(userText).slice(0, 80)}")`,
      current_stage: currentStep.stage,
      scaffolding_level: this.scaffoldLevel,
      stage_completed: false,
      socratic_message: verdict.note
        ? `${verdict.note} ${chosen?.message || ''}`.trim()
        : (chosen?.message || currentStep.response.socratic_message),
      whiteboard: deepClone(chosen?.whiteboard || currentStep.response.whiteboard),
    };

    return parsePolyaResponse(scaffoldResponse);
  }
}
