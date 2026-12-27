/**
 * Responsive Plotly.js Live Engineering Grapher.
 * Supports multi-trace curves, shaded area-under-curve, highlighted state points,
 * interactive slider recalculations via math.js, and crisp PNG/SVG export.
 */

function hexToRgba(hex, alpha = 0.14) {
  if (!hex || typeof hex !== 'string') return `rgba(79, 70, 229, ${alpha})`;
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(79, 70, 229, ${alpha})`;
}

/**
 * Recomputes a Plotly payload dynamically when interactive parameter sliders change.
 * Uses window.math (math.js) when a `dynamic_model` formula is supplied.
 */
export function computePlotlyWithSliders(basePayload, sliderValues = {}) {
  if (!basePayload || !basePayload.dynamic_model) {
    return { payload: basePayload, readouts: [] };
  }

  const model = basePayload.dynamic_model;
  const clone = JSON.parse(JSON.stringify(basePayload));
  const readouts = [];

  if (model.type === 'isothermal_pv') {
    const n = sliderValues.n ?? model.n ?? 2.0;
    const T = sliderValues.T ?? model.T ?? 300;
    const R_atm = 0.082057; // L·atm/(mol·K)
    const R_J = 8.314;      // J/(mol·K)
    const v1 = model.v1 ?? 5.0;
    const v2 = model.v2 ?? 20.0;
    const xs = [];
    const ys = [];
    const steps = 40;
    const expr = window.math ? window.math.compile('(n * R * T) / V') : null;

    for (let i = 0; i <= steps; i++) {
      const V = v1 + ((v2 - v1) * i) / steps;
      const P = expr ? expr.evaluate({ n, R: R_atm, T, V }) : (n * R_atm * T) / V;
      xs.push(Number(V.toFixed(3)));
      ys.push(Number(P.toFixed(3)));
    }

    const p1 = (n * R_atm * T) / v1;
    const p2 = (n * R_atm * T) / v2;
    const workKJ = (n * R_J * T * Math.log(v2 / v1)) / 1000;

    if (clone.traces && clone.traces.length > 0) {
      clone.traces[0] = {
        ...clone.traces[0],
        name: `Isothermal (T = ${T} K)`,
        x: xs,
        y: ys,
      };
    }

    clone.highlight_points = [
      { x: v1, y: Number(p1.toFixed(2)), label: `State 1 (${v1} L, ${p1.toFixed(2)} atm)` },
      { x: v2, y: Number(p2.toFixed(2)), label: `State 2 (${v2} L, ${p2.toFixed(2)} atm)` },
    ];

    readouts.push(
      { label: 'P₁', value: `${p1.toFixed(2)} atm` },
      { label: 'P₂', value: `${p2.toFixed(2)} atm` },
      { label: 'Work W = nRT ln(V₂/V₁)', value: `${workKJ.toFixed(2)} kJ`, accent: true }
    );
  } else if (model.type === 'incline_mu_curve') {
    const theta = sliderValues.theta ?? model.theta ?? 30;
    const rad = (theta * Math.PI) / 180;
    const muVal = Math.tan(rad);

    clone.highlight_points = [
      { x: theta, y: Number(muVal.toFixed(3)), label: `θ = ${theta}° → μₛ = ${muVal.toFixed(3)}` },
    ];

    readouts.push(
      { label: 'Angle θ', value: `${theta}°` },
      { label: 'tan(θ)', value: muVal.toFixed(3), accent: true },
      { label: 'Limiting behavior', value: theta <= 5 ? 'Flat → μₛ ≈ 0' : (theta >= 50 ? 'Steep → high μₛ' : 'Moderate slope') }
    );
  }

  return { payload: clone, readouts };
}

function buildPlotlyConfig(payload, title) {
  const traces = (payload.traces || []).map((t, idx) => {
    const color = t.color || ['#4f46e5', '#059669', '#d97706', '#e11d48'][idx % 4];
    const trace = {
      name: t.name || `Series ${idx + 1}`,
      x: t.x,
      y: t.y,
      type: t.type || 'scatter',
      mode: t.mode || 'lines+markers',
      line: {
        color,
        width: t.width || 2.8,
        dash: t.dash || 'solid',
        shape: t.smooth ? 'spline' : 'linear',
      },
      marker: {
        color,
        size: t.mode && t.mode.includes('markers') ? 6 : 4,
        line: { color: '#ffffff', width: 1 },
      },
      hovertemplate: `<b>${t.name || 'Value'}</b><br>x: %{x:.3~g}<br>y: %{y:.3~g}<extra></extra>`,
    };

    if (t.fill) {
      trace.fill = t.fill;
      trace.fillcolor = t.fillcolor || hexToRgba(color, 0.13);
    }

    return trace;
  });

  const annotations = [];
  const highlightPoints = Array.isArray(payload.highlight_points) ? payload.highlight_points : [];

  if (highlightPoints.length > 0) {
    traces.push({
      name: 'Key States',
      x: highlightPoints.map((p) => p.x),
      y: highlightPoints.map((p) => p.y),
      type: 'scatter',
      mode: 'markers',
      marker: {
        color: '#f59e0b',
        size: 11,
        symbol: 'circle',
        line: { color: '#ffffff', width: 2.5 },
      },
      hovertemplate: '%{text}<extra></extra>',
      text: highlightPoints.map((p) => p.label || `(${p.x}, ${p.y})`),
      showlegend: false,
    });

    // Place crisp non-clipping callout annotations pointing to each highlighted state
    const allX = traces.flatMap((t) => t.x || []).filter((n) => typeof n === 'number');
    const xMin = allX.length ? Math.min(...allX) : 0;
    const xMax = allX.length ? Math.max(...allX) : 1;
    const xMid = (xMin + xMax) / 2;

    highlightPoints.forEach((pt, idx) => {
      const shiftRight = pt.x <= xMid;
      annotations.push({
        x: pt.x,
        y: pt.y,
        text: `<b>${pt.label || `Point ${idx + 1}`}</b>`,
        showarrow: true,
        arrowhead: 2,
        arrowsize: 0.9,
        arrowwidth: 1.5,
        arrowcolor: '#d97706',
        ax: shiftRight ? 42 : -42,
        ay: idx % 2 === 0 ? -36 : -44,
        bgcolor: 'rgba(255, 251, 235, 0.96)',
        bordercolor: '#f59e0b',
        borderwidth: 1.2,
        borderpad: 5,
        font: {
          family: 'JetBrains Mono, monospace',
          size: 11,
          color: '#92400e',
        },
      });
    });
  }

  const layout = {
    title: title
      ? {
          text: title,
          font: { family: 'Inter, system-ui, sans-serif', size: 15, color: '#0f172a' },
          x: 0.02,
          xanchor: 'left',
          y: 0.97,
        }
      : undefined,
    paper_bgcolor: '#ffffff',
    plot_bgcolor: '#ffffff',
    margin: { l: 64, r: 28, t: title ? 50 : 28, b: 56 },
    font: {
      family: 'Inter, system-ui, sans-serif',
      size: 12,
      color: '#334155',
    },
    xaxis: {
      title: {
        text: payload.x_label || 'x',
        font: { family: 'Inter, sans-serif', size: 12.5, color: '#334155' },
        standoff: 12,
      },
      gridcolor: '#e2e8f0',
      zerolinecolor: '#cbd5e1',
      zerolinewidth: 1.5,
      tickfont: { family: 'JetBrains Mono, monospace', size: 11, color: '#64748b' },
      ticklabelstandoff: 6,
      automargin: true,
    },
    yaxis: {
      title: {
        text: payload.y_label || 'y',
        font: { family: 'Inter, sans-serif', size: 12.5, color: '#334155' },
        standoff: 10,
      },
      gridcolor: '#e2e8f0',
      zerolinecolor: '#cbd5e1',
      zerolinewidth: 1.5,
      tickfont: { family: 'JetBrains Mono, monospace', size: 11, color: '#64748b' },
      ticklabelstandoff: 6,
      automargin: true,
      rangemode: 'tozero',
    },
    legend: {
      orientation: 'h',
      yanchor: 'bottom',
      y: 1.02,
      xanchor: 'right',
      x: 1,
      font: { size: 11, color: '#475569' },
      bgcolor: 'rgba(255,255,255,0.8)',
    },
    annotations,
    hovermode: 'closest',
    autosize: true,
  };

  const config = {
    responsive: true,
    displaylogo: false,
    modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d', 'toggleSpikelines'],
  };

  return { traces, layout, config };
}

/**
 * Renders a Plotly chart into `container`.
 *
 * @param {HTMLElement} container
 * @param {object} payload
 * @param {object} [options]
 * @returns {{ plotElement: HTMLElement, update: Function, resetZoom: Function, destroy: Function }}
 */
export function renderPlotly(container, payload, options = {}) {
  container.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'plotly-stage w-full h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-5';

  const card = document.createElement('div');
  card.className = 'w-full max-w-[840px] bg-white rounded-xl border border-slate-200/90 shadow-sm p-2 sm:p-3';

  const plotDiv = document.createElement('div');
  plotDiv.className = 'w-full h-[360px] sm:h-[410px]';
  card.appendChild(plotDiv);
  wrapper.appendChild(card);

  let captionEl = null;
  if (payload.caption) {
    captionEl = document.createElement('div');
    captionEl.className = 'w-full max-w-[840px] flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/95 border border-slate-200 text-xs text-slate-600 font-medium shadow-2xs';
    captionEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span><span></span>`;
    captionEl.lastElementChild.textContent = payload.caption;
    wrapper.appendChild(captionEl);
  }

  container.appendChild(wrapper);

  if (!window.Plotly) {
    plotDiv.innerHTML = `
      <div class="w-full h-full flex items-center justify-center text-sm text-rose-600 p-6 text-center">
        Plotly.js failed to load from CDN. Check network access and refresh the page.
      </div>
    `;
    return {
      plotElement: plotDiv,
      update() {},
      resetZoom() {},
      destroy() {
        container.innerHTML = '';
      },
    };
  }

  const initial = buildPlotlyConfig(payload, options.title);
  window.Plotly.newPlot(plotDiv, initial.traces, initial.layout, initial.config);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (plotDiv.isConnected && window.Plotly) {
        try {
          window.Plotly.Plots.resize(plotDiv);
        } catch {
          // Ignore resize race during unmount
        }
      }
    });
    resizeObserver.observe(card);
  }

  return {
    plotElement: plotDiv,
    update(nextPayload) {
      if (!window.Plotly || !plotDiv.isConnected) return;
      const next = buildPlotlyConfig(nextPayload, options.title);
      window.Plotly.react(plotDiv, next.traces, next.layout, next.config);
      if (captionEl && nextPayload.caption) {
        captionEl.lastElementChild.textContent = nextPayload.caption;
      }
    },
    resetZoom() {
      if (!window.Plotly || !plotDiv.isConnected) return;
      window.Plotly.relayout(plotDiv, {
        'xaxis.autorange': true,
        'yaxis.autorange': true,
      });
    },
    destroy() {
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      if (window.Plotly && plotDiv) {
        try {
          window.Plotly.purge(plotDiv);
        } catch {
          // Ignore cleanup errors
        }
      }
      container.innerHTML = '';
    },
  };
}
