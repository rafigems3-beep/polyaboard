/**
 * KaTeX Equation & Derivation Board Renderer.
 * Displays a vertical ledger of highlighted derivation steps alongside
 * a structured Knowns / Unknowns variable table.
 */

function renderMathSafe(latex, el, displayMode = false) {
  if (!el) return;
  const expr = String(latex ?? '').trim();
  if (!expr) {
    el.textContent = '—';
    return;
  }

  if (window.katex && typeof window.katex.render === 'function') {
    try {
      window.katex.render(expr, el, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
      return;
    } catch {
      // Fallback below
    }
  }
  el.textContent = expr;
}

function looksLikeLatex(val) {
  return typeof val === 'string' && /[\\^_{}]/.test(val);
}

function getStatusBadge(statusRaw) {
  const s = String(statusRaw || 'known').toLowerCase().trim();
  if (s === 'unknown' || s === 'target' || s === 'find') {
    return {
      label: 'Unknown',
      classes: 'bg-amber-50 text-amber-700 border-amber-200',
      dot: 'bg-amber-500',
    };
  }
  if (s === 'verified' || s === 'solved' || s === 'derived') {
    return {
      label: s === 'verified' ? 'Verified' : 'Derived',
      classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      dot: 'bg-emerald-500',
    };
  }
  return {
    label: 'Known',
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dot: 'bg-indigo-500',
  };
}

/**
 * Renders a KaTeX board payload into `container`.
 *
 * @param {HTMLElement} container
 * @param {object} payload
 * @param {object} [options]
 * @returns {{ rootElement: HTMLElement, destroy: Function }}
 */
export function renderKatexBoard(container, payload, options = {}) {
  container.innerHTML = '';

  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  const variables = Array.isArray(payload.variables) ? payload.variables : [];

  const board = document.createElement('div');
  board.className = 'katex-board w-full max-w-[860px] mx-auto p-4 sm:p-6 flex flex-col gap-5';

  // Optional caption or verified summary banner
  if (payload.caption) {
    const banner = document.createElement('div');
    const isVerified = options.stage === 'VERIFY' && /verif|check|confirm|complete/i.test(payload.caption);
    banner.className = isVerified
      ? 'flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium'
      : 'flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white/95 border border-slate-200 text-slate-600 text-xs font-medium shadow-2xs';
    banner.innerHTML = `<span class="w-2 h-2 rounded-full shrink-0 ${isVerified ? 'bg-emerald-500' : 'bg-indigo-500'}"></span><span></span>`;
    banner.lastElementChild.textContent = payload.caption;
    board.appendChild(banner);
  }

  // --- Section 1: Equation & Derivation Ledger ---
  if (steps.length > 0) {
    const ledgerSection = document.createElement('section');
    ledgerSection.className = 'flex flex-col gap-3';

    const secHeader = document.createElement('div');
    secHeader.className = 'flex items-center justify-between px-1';
    secHeader.innerHTML = `
      <h3 class="text-[11px] font-semibold uppercase tracking-wider text-slate-500 font-mono">Derivation Ledger</h3>
      <span class="text-[11px] font-mono text-slate-400">${steps.length} ${steps.length === 1 ? 'equation' : 'equations'}</span>
    `;
    ledgerSection.appendChild(secHeader);

    const list = document.createElement('div');
    list.className = 'flex flex-col gap-3';

    steps.forEach((step, idx) => {
      const isHighlight = Boolean(step.highlight);
      const card = document.createElement('div');
      card.className = isHighlight
        ? 'relative rounded-xl bg-amber-50/75 border-2 border-amber-400/90 shadow-sm px-4 py-3.5 transition-all'
        : 'relative rounded-xl bg-white/95 border border-slate-200/90 shadow-2xs px-4 py-3.5 transition-all';

      const topRow = document.createElement('div');
      topRow.className = 'flex items-center justify-between gap-2 mb-2';

      const stepBadge = document.createElement('span');
      stepBadge.className = isHighlight
        ? 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-amber-500 text-white'
        : 'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 text-slate-500';
      stepBadge.textContent = `STEP ${String(idx + 1).padStart(2, '0')}`;
      topRow.appendChild(stepBadge);

      if (isHighlight) {
        const focusPill = document.createElement('span');
        focusPill.className = 'inline-flex items-center gap-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-amber-700 bg-amber-100/90 border border-amber-300 px-2 py-0.5 rounded-full';
        focusPill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Active Focus`;
        topRow.appendChild(focusPill);
      }

      card.appendChild(topRow);

      // Equation container with safe horizontal scroll if wide
      const mathBox = document.createElement('div');
      mathBox.className = 'katex-equation-scroll overflow-x-auto py-1.5 px-1 text-slate-900';
      renderMathSafe(step.latex, mathBox, true);
      card.appendChild(mathBox);

      if (step.note) {
        const noteEl = document.createElement('p');
        noteEl.className = isHighlight
          ? 'mt-2 pt-2 border-t border-amber-200/80 text-xs text-amber-900/90 font-medium'
          : 'mt-2 pt-2 border-t border-slate-100 text-xs text-slate-500';
        noteEl.textContent = step.note;
        card.appendChild(noteEl);
      }

      list.appendChild(card);
    });

    ledgerSection.appendChild(list);
    board.appendChild(ledgerSection);
  }

  // --- Section 2: Knowns & Unknowns Variable Table ---
  if (variables.length > 0) {
    const tableSection = document.createElement('section');
    tableSection.className = 'flex flex-col gap-2.5';

    const secHeader = document.createElement('div');
    secHeader.className = 'flex items-center justify-between px-1';
    secHeader.innerHTML = `
      <h3 class="text-[11px] font-semibold uppercase tracking-wider text-slate-500 font-mono">Knowns &amp; Unknowns</h3>
      <span class="text-[11px] font-mono text-slate-400">${variables.length} variables</span>
    `;
    tableSection.appendChild(secHeader);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'rounded-xl bg-white/95 border border-slate-200/90 shadow-2xs overflow-x-auto';

    const table = document.createElement('table');
    table.className = 'w-full text-left border-collapse text-sm';

    table.innerHTML = `
      <thead>
        <tr class="border-b border-slate-200 bg-slate-50/90 text-[11px] font-mono uppercase tracking-wider text-slate-500">
          <th class="py-2.5 px-4 font-semibold">Symbol</th>
          <th class="py-2.5 px-4 font-semibold">Quantity</th>
          <th class="py-2.5 px-4 font-semibold">Value</th>
          <th class="py-2.5 px-4 font-semibold">Unit</th>
          <th class="py-2.5 px-4 font-semibold text-right">Status</th>
        </tr>
      </thead>
    `;

    const tbody = document.createElement('tbody');
    tbody.className = 'divide-y divide-slate-100';

    variables.forEach((v) => {
      const tr = document.createElement('tr');
      const isUnknown = String(v.status || '').toLowerCase() === 'unknown';
      tr.className = isUnknown ? 'bg-amber-50/40' : 'hover:bg-slate-50/60 transition-colors';

      // Symbol
      const tdSym = document.createElement('td');
      tdSym.className = 'py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap';
      const symSpan = document.createElement('span');
      renderMathSafe(v.symbol || '?', symSpan, false);
      tdSym.appendChild(symSpan);

      // Meaning
      const tdMean = document.createElement('td');
      tdMean.className = 'py-2.5 px-4 text-slate-700 text-xs sm:text-sm';
      tdMean.textContent = v.meaning || '—';

      // Value
      const tdVal = document.createElement('td');
      tdVal.className = isUnknown
        ? 'py-2.5 px-4 font-mono font-semibold text-amber-700 whitespace-nowrap'
        : 'py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap';
      if (looksLikeLatex(v.value)) {
        const valSpan = document.createElement('span');
        renderMathSafe(v.value, valSpan, false);
        tdVal.appendChild(valSpan);
      } else {
        tdVal.textContent = v.value ?? '—';
      }

      // Unit
      const tdUnit = document.createElement('td');
      tdUnit.className = 'py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap';
      if (looksLikeLatex(v.unit)) {
        const unitSpan = document.createElement('span');
        renderMathSafe(v.unit, unitSpan, false);
        tdUnit.appendChild(unitSpan);
      } else {
        tdUnit.textContent = v.unit || '-';
      }

      // Status
      const tdStatus = document.createElement('td');
      tdStatus.className = 'py-2.5 px-4 text-right whitespace-nowrap';
      const badge = getStatusBadge(v.status);
      const pill = document.createElement('span');
      pill.className = `inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.classes}`;
      pill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${badge.dot}"></span><span>${badge.label}</span>`;
      tdStatus.appendChild(pill);

      tr.append(tdSym, tdMean, tdVal, tdUnit, tdStatus);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    tableWrap.appendChild(table);
    tableSection.appendChild(tableWrap);
    board.appendChild(tableSection);
  }

  container.appendChild(board);

  return {
    rootElement: board,
    destroy() {
      container.innerHTML = '';
    },
  };
}
