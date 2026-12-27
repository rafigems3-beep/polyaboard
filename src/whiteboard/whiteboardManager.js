/**
 * Whiteboard Manager: Mode router, snapshot history tabs, interactive parameter sliders,
 * view reset, and SVG/PNG export across all 4 engines (FBD, KaTeX, Plotly, Mermaid).
 */

import { renderFbd, computeFbdWithSliders } from './fbdRenderer.js';
import { renderKatexBoard } from './katexRenderer.js';
import { renderPlotly, computePlotlyWithSliders } from './plotlyRenderer.js';
import { renderMermaid } from './mermaidRenderer.js';

export const MODE_META = {
  fbd: {
    pill: 'FBD ENGINE',
    dotClass: 'bg-indigo-500',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  katex: {
    pill: 'EQUATION BOARD',
    dotClass: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  plotly: {
    pill: 'LIVE GRAPHER',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  mermaid: {
    pill: 'SYSTEM FLOW',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
};

function triggerDownload(href, filename) {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function serializeSvgString(svgEl) {
  const clone = svgEl.cloneNode(true);
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  const vb = clone.getAttribute('viewBox');
  if (!clone.getAttribute('width') && vb) {
    const parts = vb.split(/\s+/).map(Number);
    if (parts.length === 4) {
      clone.setAttribute('width', String(parts[2]));
      clone.setAttribute('height', String(parts[3]));
    }
  }
  return new XMLSerializer().serializeToString(clone);
}

async function svgElementToPngDataUrl(svgEl, scale = 2) {
  const svgStr = serializeSvgString(svgEl);
  const rect = svgEl.getBoundingClientRect();
  const vb = (svgEl.getAttribute('viewBox') || '').split(/\s+/).map(Number);
  const baseW = (vb.length === 4 && vb[2] > 0) ? vb[2] : Math.max(rect.width, 760);
  const baseH = (vb.length === 4 && vb[3] > 0) ? vb[3] : Math.max(rect.height, 460);

  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG to PNG.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(baseW * scale);
    canvas.height = Math.round(baseH * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Generates a crisp standalone SVG snapshot of a KaTeX board payload for reliable export.
 */
function buildKatexExportSvg(snapshot) {
  const steps = Array.isArray(snapshot.payload?.steps) ? snapshot.payload.steps : [];
  const vars = Array.isArray(snapshot.payload?.variables) ? snapshot.payload.variables : [];
  const w = 860;
  const stepH = 74;
  const varH = 30;
  const h = Math.max(300, 90 + steps.length * stepH + (vars.length ? 68 + vars.length * varH : 0));

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  let y = 52;
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
    `<text x="32" y="34" font-family="Inter, sans-serif" font-size="18" font-weight="700" fill="#0f172a">${esc(snapshot.title || 'Equation Board')}</text>`,
    `<line x1="32" y1="46" x2="${w - 32}" y2="46" stroke="#e2e8f0" stroke-width="1.5"/>`,
  ];

  steps.forEach((step, idx) => {
    y += 14;
    const fill = step.highlight ? '#fffbeb' : '#f8fafc';
    const stroke = step.highlight ? '#f59e0b' : '#e2e8f0';
    lines.push(`<rect x="32" y="${y}" width="${w - 64}" height="58" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`);
    lines.push(`<text x="48" y="${y + 24}" font-family="JetBrains Mono, monospace" font-size="13" font-weight="600" fill="#0f172a">${idx + 1}. ${esc(step.latex)}</text>`);
    if (step.note) {
      lines.push(`<text x="48" y="${y + 44}" font-family="Inter, sans-serif" font-size="11.5" fill="#475569">${esc(step.note)}</text>`);
    }
    y += 62;
  });

  if (vars.length > 0) {
    y += 28;
    lines.push(`<text x="32" y="${y}" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700" fill="#475569">KNOWNS &amp; UNKNOWNS</text>`);
    y += 14;
    vars.forEach((v) => {
      lines.push(`<rect x="32" y="${y}" width="${w - 64}" height="26" rx="4" fill="#f8fafc" stroke="#e2e8f0"/>`);
      lines.push(`<text x="46" y="${y + 17}" font-family="JetBrains Mono, monospace" font-size="12" fill="#0f172a">${esc(v.symbol)} — ${esc(v.meaning)}: ${esc(v.value)} ${esc(v.unit)} [${esc(v.status)}]</text>`);
      y += varH;
    });
  }

  lines.push('</svg>');
  return lines.join('\n');
}

export class WhiteboardManager {
  constructor(elements) {
    this.els = elements;
    this.snapshots = [];
    this.activeIndex = -1;
    this.activeHandle = null;
    this.sliderValues = {};
    this.renderToken = 0;

    this._bindToolbarEvents();
  }

  _bindToolbarEvents() {
    if (this.els.resetBtn) {
      this.els.resetBtn.addEventListener('click', () => this.resetView());
    }
    if (this.els.exportPngBtn) {
      this.els.exportPngBtn.addEventListener('click', () => this.exportBoard('png'));
    }
    if (this.els.exportSvgBtn) {
      this.els.exportSvgBtn.addEventListener('click', () => this.exportBoard('svg'));
    }
    if (this.els.returnLatestBtn) {
      this.els.returnLatestBtn.addEventListener('click', () => {
        if (this.snapshots.length > 0) {
          this.selectSnapshot(this.snapshots.length - 1);
        }
      });
    }
  }

  /**
   * Pushes a new whiteboard snapshot from an AI or Mock response and activates it.
   */
  pushSnapshot({ stage, mode, title, payload }) {
    const snapshot = {
      id: `snap_${Date.now()}_${this.snapshots.length + 1}`,
      stepNumber: this.snapshots.length + 1,
      stage: stage || 'UNDERSTAND',
      mode,
      title: title || MODE_META[mode]?.pill || 'Whiteboard',
      payload: JSON.parse(JSON.stringify(payload)),
      timestamp: Date.now(),
    };

    this.snapshots.push(snapshot);
    return this.selectSnapshot(this.snapshots.length - 1);
  }

  /**
   * Switches the active viewport to a specific historical snapshot index.
   */
  async selectSnapshot(index) {
    if (index < 0 || index >= this.snapshots.length) return;
    this.activeIndex = index;
    const snap = this.snapshots[index];

    // Initialize slider defaults from snapshot payload
    this.sliderValues = {};
    if (Array.isArray(snap.payload?.sliders)) {
      for (const s of snap.payload.sliders) {
        this.sliderValues[s.id] = Number(s.value);
      }
    }

    this._renderToolbar(snap);
    await this._mountSnapshot(snap);
    this._renderParameterBar(snap);
  }

  getActiveSnapshot() {
    return this.activeIndex >= 0 ? this.snapshots[this.activeIndex] : null;
  }

  /**
   * Clears all snapshots and resets the whiteboard to its clean empty state.
   */
  clear() {
    this._destroyActiveHandle();
    this.snapshots = [];
    this.activeIndex = -1;
    this.sliderValues = {};

    if (this.els.modePill) {
      this.els.modePill.textContent = 'READY';
      this.els.modePill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border bg-slate-100 text-slate-600 border-slate-200';
    }
    if (this.els.boardTitle) {
      this.els.boardTitle.textContent = 'Live Engineering Whiteboard';
    }
    if (this.els.snapshotTabs) {
      this.els.snapshotTabs.innerHTML = '';
    }
    if (this.els.historyBanner) {
      this.els.historyBanner.classList.add('hidden');
    }
    if (this.els.parameterBar) {
      this.els.parameterBar.classList.add('hidden');
      this.els.parameterBar.innerHTML = '';
    }
    if (this.els.viewport) {
      this.els.viewport.innerHTML = `
        <div class="h-full w-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
          <div class="w-12 h-12 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center mb-3 text-indigo-500">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5"/>
            </svg>
          </div>
          <p class="text-sm font-medium text-slate-600">Select a starter problem or ask a question to begin</p>
          <p class="text-xs text-slate-400 mt-1">Diagrams, equations, graphs, and process flows appear here automatically.</p>
        </div>
      `;
    }
  }

  /**
   * Resets interactive slider adjustments & Plotly zoom back to the active snapshot defaults.
   */
  async resetView() {
    const snap = this.getActiveSnapshot();
    if (!snap) return;

    if (this.activeHandle && typeof this.activeHandle.resetZoom === 'function') {
      this.activeHandle.resetZoom();
    }

    await this.selectSnapshot(this.activeIndex);
  }

  _destroyActiveHandle() {
    if (this.activeHandle && typeof this.activeHandle.destroy === 'function') {
      this.activeHandle.destroy();
    }
    this.activeHandle = null;
  }

  _renderToolbar(snap) {
    const meta = MODE_META[snap.mode] || MODE_META.katex;

    if (this.els.modePill) {
      this.els.modePill.className = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border whitespace-nowrap ${meta.badgeClass}`;
      this.els.modePill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${meta.dotClass}"></span><span>${meta.pill}</span>`;
    }

    if (this.els.boardTitle) {
      this.els.boardTitle.textContent = snap.title;
    }

    // Snapshot History Tabs
    if (this.els.snapshotTabs) {
      this.els.snapshotTabs.innerHTML = '';
      this.snapshots.forEach((item, idx) => {
        const itemMeta = MODE_META[item.mode] || MODE_META.katex;
        const isActive = idx === this.activeIndex;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.snapshotIndex = String(idx);
        btn.title = `Step ${item.stepNumber}: ${item.title} [${item.stage}]`;
        btn.className = isActive
          ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-600 text-white shadow-2xs shrink-0 transition-colors cursor-pointer'
          : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-white text-slate-600 border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 shrink-0 transition-colors cursor-pointer';
        btn.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${isActive ? 'bg-white' : itemMeta.dotClass}"></span><span>Step ${item.stepNumber}</span>`;
        btn.addEventListener('click', () => this.selectSnapshot(idx));
        this.els.snapshotTabs.appendChild(btn);
      });

      // Scroll active tab into view gently
      const activeTab = this.els.snapshotTabs.querySelector(`[data-snapshot-index="${this.activeIndex}"]`);
      if (activeTab) {
        activeTab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }

    // Show historical notice pill if viewing an earlier snapshot
    if (this.els.historyBanner) {
      const isHistorical = this.activeIndex < this.snapshots.length - 1;
      this.els.historyBanner.classList.toggle('hidden', !isHistorical);
      if (this.els.historyBannerText && isHistorical) {
        this.els.historyBannerText.textContent = `Viewing Snapshot Step ${snap.stepNumber} of ${this.snapshots.length} (${snap.stage})`;
      }
    }
  }

  async _mountSnapshot(snap) {
    const token = ++this.renderToken;
    this._destroyActiveHandle();

    const viewport = this.els.viewport;
    if (!viewport) return;

    const opts = { title: snap.title, stage: snap.stage };

    switch (snap.mode) {
      case 'fbd': {
        const { payload } = computeFbdWithSliders(snap.payload, this.sliderValues);
        this.activeHandle = renderFbd(viewport, payload, opts);
        break;
      }
      case 'katex': {
        this.activeHandle = renderKatexBoard(viewport, snap.payload, opts);
        break;
      }
      case 'plotly': {
        const { payload } = computePlotlyWithSliders(snap.payload, this.sliderValues);
        this.activeHandle = renderPlotly(viewport, payload, opts);
        break;
      }
      case 'mermaid': {
        const handle = await renderMermaid(viewport, snap.payload, opts);
        if (token !== this.renderToken) {
          handle.destroy();
          return;
        }
        this.activeHandle = handle;
        break;
      }
      default:
        viewport.innerHTML = `<div class="p-6 text-sm text-rose-600">Unsupported whiteboard mode: ${snap.mode}</div>`;
    }
  }

  /**
   * Renders the interactive parameter slider bar at the bottom of the whiteboard
   * when an FBD or Plotly snapshot includes `sliders`.
   */
  _renderParameterBar(snap) {
    const bar = this.els.parameterBar;
    if (!bar) return;

    const sliders = (snap.mode === 'fbd' || snap.mode === 'plotly') && Array.isArray(snap.payload?.sliders)
      ? snap.payload.sliders
      : [];

    if (sliders.length === 0) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = '';

    const container = document.createElement('div');
    container.className = 'flex flex-col gap-2.5';

    const topLine = document.createElement('div');
    topLine.className = 'flex flex-wrap items-center justify-between gap-2';
    topLine.innerHTML = `
      <div class="flex items-center gap-2">
        <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">What-If Lab</span>
        <span class="text-xs text-slate-500">Drag parameters to explore physical sensitivity live</span>
      </div>
      <div id="wb-live-readouts" class="flex flex-wrap items-center gap-2"></div>
    `;
    container.appendChild(topLine);

    const sliderGrid = document.createElement('div');
    sliderGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3';

    const readoutHost = topLine.querySelector('#wb-live-readouts');

    const updateReadouts = (readouts) => {
      if (!readoutHost) return;
      readoutHost.innerHTML = '';
      for (const r of readouts || []) {
        const chip = document.createElement('span');
        let cls = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-mono border ';
        if (r.status === 'warn') {
          cls += 'bg-rose-50 text-rose-700 border-rose-200 font-semibold';
        } else if (r.status === 'ok' || r.accent) {
          cls += 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold';
        } else {
          cls += 'bg-slate-50 text-slate-700 border-slate-200';
        }
        chip.className = cls;
        chip.textContent = `${r.label}: ${r.value}`;
        readoutHost.appendChild(chip);
      }
    };

    // Initial readouts
    if (snap.mode === 'fbd') {
      updateReadouts(computeFbdWithSliders(snap.payload, this.sliderValues).readouts);
    } else if (snap.mode === 'plotly') {
      updateReadouts(computePlotlyWithSliders(snap.payload, this.sliderValues).readouts);
    }

    for (const s of sliders) {
      const cell = document.createElement('label');
      cell.className = 'flex flex-col gap-1 bg-slate-50/90 border border-slate-200/80 rounded-lg px-3 py-2';

      const header = document.createElement('div');
      header.className = 'flex items-center justify-between text-xs';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'font-medium text-slate-700';
      nameSpan.textContent = s.label;

      const valSpan = document.createElement('span');
      valSpan.className = 'font-mono font-semibold text-indigo-700';
      valSpan.textContent = `${this.sliderValues[s.id]}${s.unit ? ` ${s.unit}` : ''}`;

      header.append(nameSpan, valSpan);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(s.min);
      input.max = String(s.max);
      input.step = String(s.step ?? 1);
      input.value = String(this.sliderValues[s.id]);
      input.className = 'w-full accent-indigo-600 cursor-pointer h-1.5 bg-slate-200 rounded-lg';

      input.addEventListener('input', () => {
        const numericVal = Number(input.value);
        this.sliderValues[s.id] = numericVal;
        valSpan.textContent = `${numericVal}${s.unit ? ` ${s.unit}` : ''}`;

        if (snap.mode === 'fbd') {
          const { payload, readouts } = computeFbdWithSliders(snap.payload, this.sliderValues);
          this.activeHandle = renderFbd(this.els.viewport, payload, { title: snap.title, stage: snap.stage });
          updateReadouts(readouts);
        } else if (snap.mode === 'plotly') {
          const { payload, readouts } = computePlotlyWithSliders(snap.payload, this.sliderValues);
          if (this.activeHandle && typeof this.activeHandle.update === 'function') {
            this.activeHandle.update(payload);
          }
          updateReadouts(readouts);
        }
      });

      cell.append(header, input);
      sliderGrid.appendChild(cell);
    }

    container.appendChild(sliderGrid);
    bar.appendChild(container);
  }

  /**
   * Exports the active whiteboard state as PNG or SVG across all 4 modes.
   */
  async exportBoard(format = 'png') {
    const snap = this.getActiveSnapshot();
    if (!snap) return;

    const safeName = (snap.title || 'polyaboard')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'polyaboard';
    const filename = `${safeName}-step-${snap.stepNumber}.${format}`;

    try {
      if (snap.mode === 'plotly' && window.Plotly && this.activeHandle?.plotElement) {
        const dataUrl = await window.Plotly.toImage(this.activeHandle.plotElement, {
          format: format === 'svg' ? 'svg' : 'png',
          width: 1200,
          height: 740,
          scale: 2,
        });
        triggerDownload(dataUrl, filename);
        return;
      }

      if ((snap.mode === 'fbd' || snap.mode === 'mermaid') && this.activeHandle?.svgElement) {
        if (format === 'svg') {
          const svgStr = serializeSvgString(this.activeHandle.svgElement);
          const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          triggerDownload(url, filename);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else {
          const pngUrl = await svgElementToPngDataUrl(this.activeHandle.svgElement, 2);
          triggerDownload(pngUrl, filename);
        }
        return;
      }

      if (snap.mode === 'katex') {
        const svgStr = buildKatexExportSvg(snap);
        if (format === 'svg') {
          const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          triggerDownload(url, filename);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else {
          const parser = new DOMParser();
          const doc = parser.parseFromString(svgStr, 'image/svg+xml');
          const svgEl = doc.documentElement;
          const pngUrl = await svgElementToPngDataUrl(svgEl, 2);
          triggerDownload(pngUrl, filename);
        }
      }
    } catch (err) {
      console.error('Whiteboard export failed:', err);
    }
  }
}
