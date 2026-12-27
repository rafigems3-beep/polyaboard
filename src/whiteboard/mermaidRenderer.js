/**
 * Safe Async Mermaid.js Renderer for Control Volumes, Mass/Energy Balances,
 * and Process Flow Diagrams.
 */

let mermaidInitialized = false;
let renderCounter = 0;

function ensureMermaidInit() {
  if (mermaidInitialized || !window.mermaid) return;
  window.mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    securityLevel: 'loose',
    fontFamily: "'Inter', system-ui, sans-serif",
    flowchart: {
      htmlLabels: true,
      curve: 'basis',
      padding: 16,
      nodeSpacing: 46,
      rankSpacing: 56,
    },
    themeVariables: {
      primaryColor: '#eef2ff',
      primaryTextColor: '#0f172a',
      primaryBorderColor: '#4f46e5',
      lineColor: '#475569',
      secondaryColor: '#f8fafc',
      tertiaryColor: '#fffbeb',
      edgeLabelBackground: '#ffffff',
      fontSize: '14px',
    },
  });
  mermaidInitialized = true;
}

/**
 * Cleans common LLM escaping quirks in Mermaid diagrams and converts
 * inline `\n` breaks inside node labels into `<br/>` for Mermaid v11 htmlLabels.
 */
function sanitizeMermaidSyntax(raw) {
  let text = String(raw ?? '').trim();
  const fence = text.match(/^```(?:mermaid)?\s*\r?\n?([\s\S]*?)\r?\n?```\s*$/i);
  if (fence) {
    text = fence[1].trim();
  }
  // If the entire diagram arrived as a single line with escaped \n, split structural lines first
  if (!text.includes('\n') && text.includes('\\n')) {
    text = text.replace(/\\n/g, '\n');
  }
  // Convert literal `\n` inside quoted or parenthesized node labels into `<br/>`
  text = text.replace(/"([^"]*)"/g, (_, inner) => `"${inner.replace(/\\n|\n/g, '<br/>')}"`);
  text = text.replace(/\(\(([^)]*)\)\)/g, (_, inner) => `((${inner.replace(/\\n/g, '<br/>')}))`);
  return text;
}

/**
 * Renders a Mermaid diagram payload asynchronously into `container`.
 *
 * @param {HTMLElement} container
 * @param {object} payload
 * @param {object} [options]
 * @returns {Promise<{ svgElement: SVGSVGElement | null, destroy: Function }>}
 */
export async function renderMermaid(container, payload, options = {}) {
  container.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'mermaid-stage w-full h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-5';

  const card = document.createElement('div');
  card.className = 'w-full max-w-[840px] min-h-[280px] bg-white/95 rounded-xl border border-slate-200/90 shadow-sm p-5 sm:p-7 flex items-center justify-center overflow-x-auto';

  const diagramText = sanitizeMermaidSyntax(payload.diagram);
  let svgElement = null;

  if (!window.mermaid) {
    card.innerHTML = `
      <div class="text-sm text-rose-600 text-center">
        Mermaid.js failed to load from CDN. Check network access and refresh.
      </div>
    `;
  } else {
    ensureMermaidInit();
    const renderId = `polyaboard_mmd_${++renderCounter}`;

    try {
      const result = await window.mermaid.render(renderId, diagramText);
      card.innerHTML = result.svg;
      svgElement = card.querySelector('svg');
      if (svgElement) {
        svgElement.style.maxWidth = '100%';
        svgElement.style.height = 'auto';
        svgElement.style.display = 'block';
        svgElement.setAttribute('role', 'img');
        svgElement.setAttribute('aria-label', options.title || 'System Flow Diagram');
        if (typeof result.bindFunctions === 'function') {
          result.bindFunctions(card);
        }
      }
    } catch (err) {
      // Remove any orphaned Mermaid error SVG inserted on document.body
      const orphan = document.getElementById(`d${renderId}`) || document.getElementById(renderId);
      if (orphan && orphan.parentNode === document.body) {
        orphan.remove();
      }

      card.innerHTML = `
        <div class="w-full max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-4 text-left">
          <div class="flex items-center gap-2 text-amber-800 font-semibold text-xs uppercase tracking-wider mb-1.5 font-mono">
            <span>Diagram Render Guard</span>
          </div>
          <p class="text-xs text-amber-900 mb-2">
            Could not render the Mermaid diagram syntax (${err?.message || 'syntax error'}). Raw definition shown below:
          </p>
          <pre class="text-[11px] font-mono bg-white/90 border border-amber-200/80 rounded p-2.5 text-slate-700 overflow-x-auto whitespace-pre-wrap"></pre>
        </div>
      `;
      card.querySelector('pre').textContent = diagramText;
    }
  }

  wrapper.appendChild(card);

  if (payload.caption) {
    const captionEl = document.createElement('div');
    captionEl.className = 'w-full max-w-[840px] flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/95 border border-slate-200 text-xs text-slate-600 font-medium shadow-2xs';
    captionEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"></span><span></span>`;
    captionEl.lastElementChild.textContent = payload.caption;
    wrapper.appendChild(captionEl);
  }

  container.appendChild(wrapper);

  return {
    svgElement,
    destroy() {
      container.innerHTML = '';
    },
  };
}
