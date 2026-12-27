/**
 * Custom Deterministic JSON-to-SVG Free-Body Diagram (FBD) Vector Engine.
 *
 * Angle convention: Standard polar degrees
 *   0° = right (+x), 90° = up (+y), 180° = left (-x), 270° = down (-y)
 *
 * Incline convention:
 *   Positive `incline_angle` (e.g., 30°) slopes downward to the right,
 *   placing the surface normal at (90 - incline_angle)° = 60° and
 *   down-slope tangent at (360 - incline_angle)° = 330°.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_W = 760;
const VIEW_H = 460;
const CX = 380;
const CY = 224;

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

/**
 * Formats ASCII physics tokens into crisp typographic math symbols for SVG labels.
 */
function formatPhysicsLabel(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/\bmu_s\b/g, 'μₛ')
    .replace(/\bmu_k\b/g, 'μₖ')
    .replace(/\bmu\b/g, 'μ')
    .replace(/\btheta\b/g, 'θ')
    .replace(/\balpha\b/g, 'α')
    .replace(/\bbeta\b/g, 'β')
    .replace(/\bphi\b/g, 'φ')
    .replace(/\bdeg\b/g, '°')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥');
}

function polarToUnit(angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    ux: Math.cos(rad),
    uy: -Math.sin(rad), // SVG y increases downward
  };
}

function sanitizeId(str) {
  return String(str || 'c').replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Computes dynamically adjusted FBD payload & live readouts when interactive sliders change.
 */
export function computeFbdWithSliders(basePayload, sliderValues = {}) {
  if (!basePayload || !Array.isArray(basePayload.sliders) || basePayload.sliders.length === 0) {
    return { payload: basePayload, readouts: [] };
  }

  const clone = JSON.parse(JSON.stringify(basePayload));
  const theta = typeof sliderValues.incline_angle === 'number'
    ? sliderValues.incline_angle
    : (typeof clone.incline_angle === 'number' ? clone.incline_angle : 30);

  const mass = typeof sliderValues.mass === 'number'
    ? sliderValues.mass
    : (typeof clone.mass === 'number' ? clone.mass : 5);

  const mu = typeof sliderValues.mu_s === 'number'
    ? sliderValues.mu_s
    : (typeof clone.mu_s === 'number' ? clone.mu_s : 0.58);

  const g = 9.81;
  const rad = (theta * Math.PI) / 180;
  const sinT = Math.sin(rad);
  const cosT = Math.cos(rad);
  const weightN = mass * g;
  const wxN = weightN * sinT;
  const wyN = weightN * cosT;
  const normalN = wyN;
  const muMin = cosT > 1e-4 ? sinT / cosT : Infinity;

  clone.incline_angle = theta;
  if (typeof sliderValues.mass === 'number') {
    clone.object_label = `m = ${mass.toFixed(1).replace(/\.0$/, '')} kg`;
  }

  // Recompute vectors tagged with kinematic roles or matching standard IDs
  clone.vectors = (clone.vectors || []).map((vec) => {
    const id = (vec.id || '').toLowerCase();
    const updated = { ...vec };
    if (id === 'normal' || id === 'n') {
      updated.angle = 90 - theta;
      updated.magnitude = Math.max(0.32, Number(cosT.toFixed(3)));
    } else if (id === 'friction' || id === 'fs' || id === 'f_s') {
      updated.angle = 180 - theta;
      updated.magnitude = Math.max(0.28, Number(Math.min(1.15, sinT).toFixed(3)));
    } else if (id === 'weight_x' || id === 'wx' || id === 'w_x') {
      updated.angle = (360 - theta) % 360;
      updated.magnitude = Math.max(0.28, Number(sinT.toFixed(3)));
    } else if (id === 'weight_y' || id === 'wy' || id === 'w_y') {
      updated.angle = 270 - theta;
      updated.magnitude = Math.max(0.32, Number(cosT.toFixed(3)));
    } else if (id === 'weight' || id === 'w') {
      updated.angle = 270;
      updated.magnitude = 1.0;
    }
    return updated;
  });

  const readouts = [
    { label: 'W = mg', value: `${weightN.toFixed(1)} N` },
    { label: 'N = mg cos θ', value: `${normalN.toFixed(1)} N` },
    { label: 'Wₓ = mg sin θ', value: `${wxN.toFixed(1)} N` },
    { label: 'Min μₛ = tan θ', value: Number.isFinite(muMin) ? muMin.toFixed(3) : '∞', accent: true },
  ];

  if (typeof sliderValues.mu_s === 'number') {
    const fsMax = mu * normalN;
    const holds = fsMax + 1e-6 >= wxN;
    readouts.push({
      label: holds ? 'Status' : 'Status',
      value: holds ? `Static (fₛ,max = ${fsMax.toFixed(1)} N)` : `Slips! (fₛ,max = ${fsMax.toFixed(1)} N)`,
      status: holds ? 'ok' : 'warn',
    });
  }

  return { payload: clone, readouts };
}

/**
 * Iterative pairwise bounding-box collision solver for vector labels.
 * Keeps labels inside the SVG viewport and clear of both the body and each other.
 */
function resolveLabelCollisions(labelItems, bodyRect) {
  const PAD = 8;
  const MARGIN_X = 14;
  const MARGIN_Y = 16;

  // Initialize boxes at a radial offset beyond each arrow tip
  const boxes = labelItems.map((item) => {
    const estW = Math.max(46, Math.min(196, item.displayLabel.length * 7.6 + 22));
    const estH = 26;
    const radialOffset = 22 + (Math.abs(item.ux) * (estW * 0.5) + Math.abs(item.uy) * (estH * 0.5)) * 0.72;
    return {
      ...item,
      w: estW,
      h: estH,
      x: item.tipX + item.ux * radialOffset,
      y: item.tipY + item.uy * radialOffset,
    };
  });

  for (let iter = 0; iter < 32; iter++) {
    // 1. Pairwise label-to-label separation
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = (a.w + b.w) / 2 + PAD - Math.abs(a.x - b.x);
        const overlapY = (a.h + b.h) / 2 + PAD - Math.abs(a.y - b.y);

        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY) {
            const dir = a.x <= b.x ? -1 : 1;
            const shift = overlapX * 0.55;
            a.x += dir * shift;
            b.x -= dir * shift;
          } else {
            const dir = a.y <= b.y ? -1 : 1;
            const shift = overlapY * 0.55;
            a.y += dir * shift;
            b.y -= dir * shift;
          }
        }
      }
    }

    // 2. Push labels away from the central object body
    for (const box of boxes) {
      const overlapX = (box.w + bodyRect.w) / 2 + 10 - Math.abs(box.x - bodyRect.cx);
      const overlapY = (box.h + bodyRect.h) / 2 + 10 - Math.abs(box.y - bodyRect.cy);
      if (overlapX > 0 && overlapY > 0) {
        const dx = box.x - bodyRect.cx || box.ux || 1;
        const dy = box.y - bodyRect.cy || box.uy || -1;
        const dist = Math.hypot(dx, dy) || 1;
        box.x += (dx / dist) * 6;
        box.y += (dy / dist) * 6;
      }

      // 3. Clamp inside viewport safe area
      box.x = Math.max(MARGIN_X + box.w / 2, Math.min(VIEW_W - MARGIN_X - box.w / 2, box.x));
      box.y = Math.max(MARGIN_Y + box.h / 2, Math.min(VIEW_H - MARGIN_Y - box.h / 2, box.y));
    }
  }

  return boxes;
}

/**
 * Renders an FBD payload into `container`.
 *
 * @param {HTMLElement} container
 * @param {object} payload
 * @param {object} [options]
 * @returns {{ svgElement: SVGSVGElement, destroy: Function }}
 */
export function renderFbd(container, payload, options = {}) {
  container.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'fbd-stage w-full h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-5';

  const svgWrap = document.createElement('div');
  svgWrap.className = 'w-full max-w-[780px] bg-white/95 rounded-xl border border-slate-200/90 shadow-sm overflow-hidden';

  const svg = createSvgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    class: 'w-full h-auto block select-none',
    role: 'img',
    'aria-label': options.title || 'Free-Body Diagram',
  });

  // --- DEFS: Arrowhead markers, glow filter, drop shadows ---
  const defs = createSvgEl('defs');

  // Soft highlight glow filter for `highlight: true` vectors
  // Use userSpaceOnUse so strictly vertical/horizontal zero-width lines are never clipped
  const glowFilter = createSvgEl('filter', {
    id: 'fbd-highlight-glow',
    filterUnits: 'userSpaceOnUse',
    x: '0',
    y: '0',
    width: String(VIEW_W),
    height: String(VIEW_H),
  });
  glowFilter.appendChild(createSvgEl('feGaussianBlur', { stdDeviation: '4.2', result: 'blur' }));
  const feMerge = createSvgEl('feMerge');
  feMerge.appendChild(createSvgEl('feMergeNode', { in: 'blur' }));
  feMerge.appendChild(createSvgEl('feMergeNode', { in: 'SourceGraphic' }));
  glowFilter.appendChild(feMerge);
  defs.appendChild(glowFilter);

  // Subtle shadow for the body & label pills
  const dropShadow = createSvgEl('filter', {
    id: 'fbd-soft-shadow',
    x: '-15%',
    y: '-15%',
    width: '130%',
    height: '140%',
  });
  dropShadow.appendChild(createSvgEl('feDropShadow', {
    dx: '0',
    dy: '2',
    stdDeviation: '2.5',
    'flood-color': '#0f172a',
    'flood-opacity': '0.09',
  }));
  defs.appendChild(dropShadow);

  // Coordinate axis arrowhead marker
  const axisMarker = createSvgEl('marker', {
    id: 'fbd-axis-arrow',
    viewBox: '0 0 10 10',
    refX: '8.5',
    refY: '5',
    markerWidth: '7',
    markerHeight: '7',
    orient: 'auto',
    markerUnits: 'userSpaceOnUse',
  });
  axisMarker.appendChild(createSvgEl('path', {
    d: 'M 1 1.8 L 8.8 5 L 1 8.2 L 2.8 5 Z',
    fill: '#94a3b8',
  }));
  defs.appendChild(axisMarker);

  // Dynamic vector markers per unique color
  const vectors = Array.isArray(payload.vectors) ? payload.vectors : [];
  const markerMap = new Map();
  const registerColorMarker = (color) => {
    const key = color || '#4f46e5';
    if (markerMap.has(key)) return markerMap.get(key);
    const id = `fbd-arrow-${sanitizeId(key)}-${markerMap.size}`;
    const marker = createSvgEl('marker', {
      id,
      viewBox: '0 0 14 14',
      refX: '11.5',
      refY: '7',
      markerWidth: '12',
      markerHeight: '12',
      orient: 'auto',
      markerUnits: 'userSpaceOnUse',
    });
    marker.appendChild(createSvgEl('path', {
      d: 'M 1.2 2 L 12.2 7 L 1.2 12 L 3.8 7 Z',
      fill: key,
    }));
    defs.appendChild(marker);
    markerMap.set(key, id);
    return id;
  };

  for (const v of vectors) {
    registerColorMarker(v.color || '#4f46e5');
  }

  svg.appendChild(defs);

  // Clean subtle canvas backing inside SVG (useful for exports too)
  svg.appendChild(createSvgEl('rect', {
    x: 0,
    y: 0,
    width: VIEW_W,
    height: VIEW_H,
    fill: '#ffffff',
  }));

  // Subtle corner dot pattern inside SVG
  const dotPattern = createSvgEl('pattern', {
    id: 'fbd-svg-dots',
    width: 24,
    height: 24,
    patternUnits: 'userSpaceOnUse',
  });
  dotPattern.appendChild(createSvgEl('circle', { cx: 12, cy: 12, r: 0.9, fill: '#e2e8f0' }));
  defs.appendChild(dotPattern);
  svg.appendChild(createSvgEl('rect', {
    x: 0,
    y: 0,
    width: VIEW_W,
    height: VIEW_H,
    fill: 'url(#fbd-svg-dots)',
  }));

  const objectType = (payload.object || 'box').toLowerCase();
  const inclineAngle = typeof payload.incline_angle === 'number' && !Number.isNaN(payload.incline_angle)
    ? payload.incline_angle
    : null;
  const hasSurface = inclineAngle !== null;
  const rotDeg = hasSurface ? inclineAngle : 0;

  const boxW = 98;
  const boxH = 64;
  const circleR = 36;
  const supportOffset = objectType === 'circle' ? circleR : (objectType === 'point_mass' ? 14 : boxH / 2);

  // --- LAYER 1: Rotated Incline Surface & Angle Arc ---
  if (hasSurface) {
    const surfaceLayer = createSvgEl('g', { class: 'fbd-surface' });
    const rotGroup = createSvgEl('g', {
      transform: `rotate(${rotDeg}, ${CX}, ${CY})`,
    });

    const surfaceY = CY + supportOffset;
    const halfSpan = 215;

    // Subtle shaded wedge below ramp line
    rotGroup.appendChild(createSvgEl('rect', {
      x: CX - halfSpan,
      y: surfaceY,
      width: halfSpan * 2,
      height: 12,
      fill: '#f1f5f9',
      opacity: '0.85',
    }));

    // Hatching marks along underside of surface
    for (let hx = CX - halfSpan + 8; hx <= CX + halfSpan - 6; hx += 16) {
      rotGroup.appendChild(createSvgEl('line', {
        x1: hx,
        y1: surfaceY,
        x2: hx - 8,
        y2: surfaceY + 11,
        stroke: '#94a3b8',
        'stroke-width': '1.2',
        'stroke-linecap': 'round',
      }));
    }

    // Crisp solid surface plane line
    rotGroup.appendChild(createSvgEl('line', {
      x1: CX - halfSpan,
      y1: surfaceY,
      x2: CX + halfSpan,
      y2: surfaceY,
      stroke: '#334155',
      'stroke-width': '2.8',
      'stroke-linecap': 'round',
    }));

    surfaceLayer.appendChild(rotGroup);

    // Draw horizontal ground reference and θ angle arc when tilted
    if (Math.abs(rotDeg) > 0.5) {
      const rad = (rotDeg * Math.PI) / 180;
      const localEndX = rotDeg > 0 ? 185 : -185;
      const localEndY = supportOffset;
      const vx = CX + localEndX * Math.cos(rad) - localEndY * Math.sin(rad);
      const vy = CY + localEndX * Math.sin(rad) + localEndY * Math.cos(rad);
      const horizDir = rotDeg > 0 ? -1 : 1;
      const refLen = 155;

      // Dashed horizontal ground reference line
      surfaceLayer.appendChild(createSvgEl('line', {
        x1: vx,
        y1: vy,
        x2: vx + horizDir * refLen,
        y2: vy,
        stroke: '#64748b',
        'stroke-width': '1.5',
        'stroke-dasharray': '5 4',
      }));

      // Angle arc between horizontal line and inclined surface
      const arcR = 54;
      const sx = vx + horizDir * arcR;
      const sy = vy;
      const absRad = Math.abs(rad);
      const ex = vx + horizDir * arcR * Math.cos(absRad);
      const ey = vy - arcR * Math.sin(absRad);
      const sweepFlag = rotDeg > 0 ? 1 : 0;

      surfaceLayer.appendChild(createSvgEl('path', {
        d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${arcR} ${arcR} 0 0 ${sweepFlag} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
        fill: 'none',
        stroke: '#4f46e5',
        'stroke-width': '1.8',
      }));

      // Angle text readout
      const labelR = 78;
      const midRad = absRad / 2;
      const tx = vx + horizDir * labelR * Math.cos(midRad);
      const ty = vy - labelR * Math.sin(midRad) + 4;

      const angleText = createSvgEl('text', {
        x: tx.toFixed(1),
        y: ty.toFixed(1),
        'text-anchor': 'middle',
        fill: '#4338ca',
        'font-family': "'JetBrains Mono', monospace",
        'font-size': '12.5',
        'font-weight': '600',
      });
      angleText.textContent = `θ = ${Math.abs(rotDeg).toFixed(1).replace(/\.0$/, '')}°`;
      surfaceLayer.appendChild(angleText);
    }

    svg.appendChild(surfaceLayer);
  }

  // --- LAYER 2: Dashed Coordinate Axes (`show_axes: true`) ---
  if (payload.show_axes !== false) {
    const axesGroup = createSvgEl('g', { class: 'fbd-axes' });
    const xAxisPolar = hasSurface ? (360 - rotDeg) % 360 : 0;
    const yAxisPolar = hasSurface ? (90 - rotDeg + 360) % 360 : 90;

    const drawAxis = (polarDeg, posLen, negLen, labelText) => {
      const { ux, uy } = polarToUnit(polarDeg);
      const x1 = CX - ux * negLen;
      const y1 = CY - uy * negLen;
      const x2 = CX + ux * posLen;
      const y2 = CY + uy * posLen;

      axesGroup.appendChild(createSvgEl('line', {
        x1: x1.toFixed(1),
        y1: y1.toFixed(1),
        x2: x2.toFixed(1),
        y2: y2.toFixed(1),
        stroke: '#94a3b8',
        'stroke-width': '1.35',
        'stroke-dasharray': '5 4',
        'marker-end': 'url(#fbd-axis-arrow)',
      }));

      // Offset axis label slightly past tip and slightly off-axis
      const lx = Math.max(20, Math.min(VIEW_W - 20, x2 + ux * 16 - uy * 8));
      const ly = Math.max(18, Math.min(VIEW_H - 16, y2 + uy * 16 + ux * 8 + 4));
      const txt = createSvgEl('text', {
        x: lx.toFixed(1),
        y: ly.toFixed(1),
        'text-anchor': 'middle',
        fill: '#64748b',
        'font-family': "'JetBrains Mono', monospace",
        'font-size': '12',
        'font-style': 'italic',
        'font-weight': '600',
      });
      txt.textContent = labelText;
      axesGroup.appendChild(txt);
    };

    drawAxis(xAxisPolar, 196, 115, '+x');
    drawAxis(yAxisPolar, 178, 98, '+y');
    svg.appendChild(axesGroup);
  }

  // --- LAYER 3: Object Body (box | circle | point_mass) ---
  const bodyGroup = createSvgEl('g', {
    class: 'fbd-body',
    filter: 'url(#fbd-soft-shadow)',
  });

  if (objectType === 'circle') {
    bodyGroup.appendChild(createSvgEl('circle', {
      cx: CX,
      cy: CY,
      r: circleR,
      fill: '#f8fafc',
      stroke: '#1e293b',
      'stroke-width': '2.3',
    }));
  } else if (objectType === 'point_mass') {
    bodyGroup.appendChild(createSvgEl('circle', {
      cx: CX,
      cy: CY,
      r: 12,
      fill: '#eef2ff',
      stroke: '#312e81',
      'stroke-width': '2.4',
    }));
  } else {
    // Default: crisp rounded engineering block rotated to sit flush on incline
    const boxTransform = hasSurface ? `rotate(${rotDeg}, ${CX}, ${CY})` : undefined;
    const rect = createSvgEl('rect', {
      x: CX - boxW / 2,
      y: CY - boxH / 2,
      width: boxW,
      height: boxH,
      rx: 7,
      fill: '#f8fafc',
      stroke: '#1e293b',
      'stroke-width': '2.3',
      transform: boxTransform,
    });
    bodyGroup.appendChild(rect);
  }

  if (payload.object_label) {
    // Position label cleanly clear of the center-of-mass origin dot at (CX, CY)
    const labelY = objectType === 'point_mass' ? CY - 22 : CY - 15;
    const bodyLabel = createSvgEl('text', {
      x: CX,
      y: labelY,
      'text-anchor': 'middle',
      fill: '#0f172a',
      'font-family': "'Inter', sans-serif",
      'font-size': '12.5',
      'font-weight': '600',
      transform: objectType === 'box' && hasSurface && Math.abs(rotDeg) <= 40
        ? `rotate(${rotDeg}, ${CX}, ${CY})`
        : undefined,
    });
    bodyLabel.textContent = formatPhysicsLabel(payload.object_label);
    bodyGroup.appendChild(bodyLabel);
  }

  svg.appendChild(bodyGroup);

  // --- LAYER 4: Force Vectors ---
  const maxMag = vectors.reduce((m, v) => Math.max(m, Math.abs(Number(v.magnitude) || 0)), 1);
  const scaleFactor = maxMag > 1.25 ? 1.25 / maxMag : 1.0;
  const BASE_LEN = 134;

  const vectorLayer = createSvgEl('g', { class: 'fbd-vectors' });
  const labelCandidates = [];

  for (const vec of vectors) {
    const color = vec.color || '#4f46e5';
    const markerId = registerColorMarker(color);
    const { ux, uy } = polarToUnit(vec.angle);
    const rawLen = Math.abs(Number(vec.magnitude) || 0.7) * scaleFactor * BASE_LEN;
    const pxLen = Math.max(54, Math.min(168, rawLen));

    const startX = CX;
    const startY = CY;
    const tipX = CX + ux * pxLen;
    const tipY = CY + uy * pxLen;
    // Shorten line stroke end slightly so marker tip meets (tipX, tipY) crisply
    const lineEndX = CX + ux * Math.max(12, pxLen - 4);
    const lineEndY = CY + uy * Math.max(12, pxLen - 4);

    const g = createSvgEl('g', {
      class: vec.highlight ? 'fbd-vector fbd-vector-highlighted' : 'fbd-vector',
      'data-vector-id': vec.id || '',
    });

    // Glow halo underneath highlighted vectors
    if (vec.highlight) {
      g.appendChild(createSvgEl('line', {
        x1: startX.toFixed(1),
        y1: startY.toFixed(1),
        x2: tipX.toFixed(1),
        y2: tipY.toFixed(1),
        stroke: '#f59e0b',
        'stroke-opacity': '0.32',
        'stroke-width': '11',
        'stroke-linecap': 'round',
        filter: 'url(#fbd-highlight-glow)',
      }));

      g.appendChild(createSvgEl('circle', {
        cx: tipX.toFixed(1),
        cy: tipY.toFixed(1),
        r: '8',
        fill: 'none',
        stroke: '#f59e0b',
        'stroke-width': '2',
        'stroke-opacity': '0.75',
        class: 'fbd-pulse-ring',
      }));
    }

    // Main vector shaft with marker arrowhead
    g.appendChild(createSvgEl('line', {
      x1: startX.toFixed(1),
      y1: startY.toFixed(1),
      x2: lineEndX.toFixed(1),
      y2: lineEndY.toFixed(1),
      stroke: color,
      'stroke-width': vec.highlight ? '3.5' : (vec.dashed ? '2.2' : '2.7'),
      'stroke-linecap': 'round',
      'stroke-dasharray': vec.dashed ? '7 5' : undefined,
      'marker-end': `url(#${markerId})`,
      filter: vec.highlight ? 'url(#fbd-highlight-glow)' : undefined,
    }));

    vectorLayer.appendChild(g);

    if (vec.label) {
      labelCandidates.push({
        vector: vec,
        displayLabel: formatPhysicsLabel(vec.label),
        color,
        highlight: Boolean(vec.highlight),
        dashed: Boolean(vec.dashed),
        tipX,
        tipY,
        ux,
        uy,
      });
    }
  }

  // Center-of-mass dot rendered cleanly above vector tails
  vectorLayer.appendChild(createSvgEl('circle', {
    cx: CX,
    cy: CY,
    r: '4.5',
    fill: '#0f172a',
    stroke: '#ffffff',
    'stroke-width': '1.8',
  }));

  svg.appendChild(vectorLayer);

  // --- LAYER 5: Non-Overlapping Vector Labels ---
  const bodyRect = {
    cx: CX,
    cy: CY,
    w: objectType === 'box' ? boxW + 12 : (objectType === 'circle' ? circleR * 2 + 10 : 30),
    h: objectType === 'box' ? boxH + 12 : (objectType === 'circle' ? circleR * 2 + 10 : 30),
  };

  const placedLabels = resolveLabelCollisions(labelCandidates, bodyRect);
  const labelLayer = createSvgEl('g', { class: 'fbd-labels' });

  for (const item of placedLabels) {
    // Draw a subtle dotted leader line if collision resolution pushed the label away from tip
    const distToTip = Math.hypot(item.x - item.tipX, item.y - item.tipY);
    if (distToTip > 42) {
      labelLayer.appendChild(createSvgEl('line', {
        x1: item.tipX.toFixed(1),
        y1: item.tipY.toFixed(1),
        x2: item.x.toFixed(1),
        y2: item.y.toFixed(1),
        stroke: item.color,
        'stroke-opacity': '0.45',
        'stroke-width': '1.2',
        'stroke-dasharray': '3 3',
      }));
    }

    const pillGroup = createSvgEl('g', {
      filter: 'url(#fbd-soft-shadow)',
    });

    pillGroup.appendChild(createSvgEl('rect', {
      x: (item.x - item.w / 2).toFixed(1),
      y: (item.y - item.h / 2).toFixed(1),
      width: item.w.toFixed(1),
      height: item.h.toFixed(1),
      rx: '6',
      fill: item.highlight ? '#fffbeb' : '#ffffff',
      'fill-opacity': '0.96',
      stroke: item.highlight ? '#f59e0b' : item.color,
      'stroke-width': item.highlight ? '2' : '1.4',
      'stroke-dasharray': item.dashed && !item.highlight ? '4 2' : undefined,
    }));

    const textEl = createSvgEl('text', {
      x: item.x.toFixed(1),
      y: (item.y + 4.5).toFixed(1),
      'text-anchor': 'middle',
      fill: item.highlight ? '#92400e' : '#0f172a',
      'font-family': "'JetBrains Mono', monospace",
      'font-size': '12.5',
      'font-weight': '600',
    });
    textEl.textContent = item.displayLabel;
    pillGroup.appendChild(textEl);

    labelLayer.appendChild(pillGroup);
  }

  svg.appendChild(labelLayer);

  // Crisp engineering reference scale bar in top-right corner of SVG (true 0.5× vector length)
  const halfUnitPx = Math.round(BASE_LEN * scaleFactor * 0.5);
  const legendW = halfUnitPx + 62;
  const legend = createSvgEl('g', { transform: `translate(${VIEW_W - legendW - 16}, 16)` });
  legend.appendChild(createSvgEl('rect', {
    x: 0,
    y: 0,
    width: legendW,
    height: 30,
    rx: 6,
    fill: '#f8fafc',
    stroke: '#e2e8f0',
    'stroke-width': '1',
  }));
  // Miniature scale bar with end ticks
  legend.appendChild(createSvgEl('line', {
    x1: 12,
    y1: 20,
    x2: 12 + halfUnitPx,
    y2: 20,
    stroke: '#4f46e5',
    'stroke-width': '2',
    'stroke-linecap': 'round',
  }));
  legend.appendChild(createSvgEl('line', { x1: 12, y1: 16, x2: 12, y2: 24, stroke: '#4f46e5', 'stroke-width': '1.6' }));
  legend.appendChild(createSvgEl('line', { x1: 12 + halfUnitPx, y1: 16, x2: 12 + halfUnitPx, y2: 24, stroke: '#4f46e5', 'stroke-width': '1.6' }));
  const scaleCaption = createSvgEl('text', {
    x: 12,
    y: 11,
    fill: '#94a3b8',
    'font-family': "'JetBrains Mono', monospace",
    'font-size': '8.5',
    'font-weight': '600',
  });
  scaleCaption.textContent = 'SCALE';
  legend.appendChild(scaleCaption);

  const legendTxt = createSvgEl('text', {
    x: 12 + halfUnitPx + 8,
    y: 23,
    fill: '#475569',
    'font-family': "'JetBrains Mono', monospace",
    'font-size': '10.5',
    'font-weight': '600',
  });
  legendTxt.textContent = '0.5× F';
  legend.appendChild(legendTxt);
  svg.appendChild(legend);

  svgWrap.appendChild(svg);
  wrapper.appendChild(svgWrap);

  // --- Annotations Strip ---
  const annotations = Array.isArray(payload.annotations) ? payload.annotations.filter(Boolean) : [];
  if (annotations.length > 0) {
    const annBar = document.createElement('div');
    annBar.className = 'w-full max-w-[780px] flex flex-wrap items-center justify-center gap-2';
    for (const note of annotations) {
      const chip = document.createElement('span');
      chip.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-white/95 text-slate-700 border border-slate-200 shadow-2xs';
      chip.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span><span></span>`;
      chip.lastElementChild.textContent = formatPhysicsLabel(note);
      annBar.appendChild(chip);
    }
    wrapper.appendChild(annBar);
  }

  container.appendChild(wrapper);

  return {
    svgElement: svg,
    destroy() {
      container.innerHTML = '';
    },
  };
}
