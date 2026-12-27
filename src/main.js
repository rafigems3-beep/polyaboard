/**
 * PolyaBoard Main Application Controller.
 * Orchestrates Pólya 4-Stage progress state, Socratic chat dialogue with inline KaTeX,
 * collapsible AI reasoning debugger, Demo vs. Live Gemini switching, and WhiteboardManager.
 */

import { STARTER_PROBLEMS, getStarterProblem } from './ai/systemPrompt.js';
import { GeminiClient, fetchAvailableChatModels } from './ai/geminiClient.js';
import { MockEngine } from './ai/mockEngine.js';
import { WhiteboardManager } from './whiteboard/whiteboardManager.js';
import { VALID_STAGES } from './utils/jsonParser.js';
import {
  AVAILABLE_MODELS,
  DEFAULT_MODEL,
  normalizeModelId,
  getSettings,
  saveSettings,
  clearApiKey,
} from './utils/storage.js';

const CUSTOM_MODEL_SENTINEL = '__custom__';

const STAGE_BADGE_STYLES = {
  UNDERSTAND: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PLAN: 'bg-violet-50 text-violet-700 border-violet-200',
  EXECUTE: 'bg-sky-50 text-sky-700 border-sky-200',
  VERIFY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const SCAFFOLD_LABELS = {
  1: { text: 'Hint L1 · Sub-question', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  2: { text: 'Hint L2 · Visual Focus', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  3: { text: 'Hint L3 · Physical Analogy', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
};

const CHECK_ICON_SVG = `<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>`;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats safe inline prose (bold **text**, inline code `...`, line breaks)
 * while preserving $...$ and $$...$$ KaTeX delimiters intact.
 */
function formatSafeProseHtml(rawText) {
  const escaped = escapeHtml(rawText);
  return escaped
    .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[0.88em]">$1</code>')
    .replace(/\n/g, '<br />');
}

/**
 * Runs KaTeX auto-render over an element containing inline $...$ or display $$...$$ math.
 */
function renderInlineKatex(el) {
  if (!el || typeof window.renderMathInElement !== 'function') return;
  try {
    window.renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
        { left: '\\[', right: '\\]', display: true },
      ],
      throwOnError: false,
      strict: 'ignore',
    });
  } catch (err) {
    console.warn('KaTeX auto-render warning:', err);
  }
}

class PolyaBoardApp {
  constructor() {
    this.settings = getSettings();
    this.geminiClient = new GeminiClient();
    this.mockEngine = new MockEngine();
    this.isBusy = false;
    this.currentStage = 'UNDERSTAND';
    this.allStagesVerified = false;
    this.lastFailedAction = null;
    this.customProblemText = '';
    this.discoveredModels = [];
    this.lastRefreshedKey = '';
    this.modelRefreshAbort = null;

    this.els = this._queryElements();
    this.whiteboard = new WhiteboardManager({
      modePill: this.els.wbModePill,
      boardTitle: this.els.wbTitle,
      snapshotTabs: this.els.wbSnapshotTabs,
      historyBanner: this.els.wbHistoryBanner,
      historyBannerText: this.els.wbHistoryBannerText,
      returnLatestBtn: this.els.wbReturnLatestBtn,
      viewport: this.els.wbViewport,
      parameterBar: this.els.wbParameterBar,
      resetBtn: this.els.wbResetBtn,
      exportPngBtn: this.els.wbExportPngBtn,
      exportSvgBtn: this.els.wbExportSvgBtn,
    });

    this._populateSelectors();
    this._bindEvents();
    this._syncUiFromSettings();
    this.loadProblem(this.settings.activeProblemId);
  }

  _queryElements() {
    return {
      navProblemTitle: document.getElementById('nav-problem-title'),
      polyaProgress: document.getElementById('polya-progress'),
      problemSelect: document.getElementById('problem-select'),
      modeBadge: document.getElementById('mode-badge'),
      modeBadgeDot: document.getElementById('mode-badge-dot'),
      modeBadgeText: document.getElementById('mode-badge-text'),
      settingsBtn: document.getElementById('settings-btn'),

      reasoningToggle: document.getElementById('reasoning-toggle'),
      problemCategoryBadge: document.getElementById('problem-category-badge'),
      problemModesHint: document.getElementById('problem-modes-hint'),
      problemStatement: document.getElementById('problem-statement'),
      chatMessages: document.getElementById('chat-messages'),
      chatLoading: document.getElementById('chat-loading'),
      chatLoadingText: document.getElementById('chat-loading-text'),
      stuckBtn: document.getElementById('stuck-btn'),
      resetSessionBtn: document.getElementById('reset-session-btn'),
      chatForm: document.getElementById('chat-form'),
      chatInput: document.getElementById('chat-input'),
      sendBtn: document.getElementById('send-btn'),

      wbModePill: document.getElementById('wb-mode-pill'),
      wbTitle: document.getElementById('wb-title'),
      wbSnapshotTabs: document.getElementById('wb-snapshot-tabs'),
      wbHistoryBanner: document.getElementById('wb-history-banner'),
      wbHistoryBannerText: document.getElementById('wb-history-banner-text'),
      wbReturnLatestBtn: document.getElementById('wb-return-latest-btn'),
      wbViewport: document.getElementById('wb-viewport'),
      wbParameterBar: document.getElementById('wb-parameter-bar'),
      wbResetBtn: document.getElementById('wb-reset-btn'),
      wbExportPngBtn: document.getElementById('wb-export-png-btn'),
      wbExportSvgBtn: document.getElementById('wb-export-svg-btn'),

      settingsModal: document.getElementById('settings-modal'),
      settingsCloseBtn: document.getElementById('settings-close-btn'),
      settingsCancelBtn: document.getElementById('settings-cancel-btn'),
      settingsForm: document.getElementById('settings-form'),
      demoModeToggle: document.getElementById('demo-mode-toggle'),
      apiKeyInput: document.getElementById('api-key-input'),
      toggleKeyVisibility: document.getElementById('toggle-key-visibility'),
      modelSelect: document.getElementById('model-select'),
      customModelInput: document.getElementById('custom-model-input'),
      refreshModelsBtn: document.getElementById('refresh-models-btn'),
      modelRefreshStatus: document.getElementById('model-refresh-status'),
      clearKeyBtn: document.getElementById('clear-key-btn'),
      settingsError: document.getElementById('settings-error'),
    };
  }

  _populateSelectors() {
    this.els.problemSelect.innerHTML = '';
    for (const prob of STARTER_PROBLEMS) {
      const opt = document.createElement('option');
      opt.value = prob.id;
      opt.textContent = prob.dropdownLabel;
      this.els.problemSelect.appendChild(opt);
    }
    const customOpt = document.createElement('option');
    customOpt.value = 'custom';
    customOpt.textContent = 'Custom Problem (Type Your Own)';
    this.els.problemSelect.appendChild(customOpt);

    this._renderModelDropdown(this.settings.model);
  }

  _renderModelDropdown(selectedModelId = DEFAULT_MODEL) {
    const normalized = normalizeModelId(selectedModelId, DEFAULT_MODEL);
    const merged = [];
    const seen = new Set();

    // Always include the verified text models first in curated order
    for (const m of AVAILABLE_MODELS) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        merged.push(m);
      }
    }

    // Append any additional filtered chat/JSON models discovered via live refresh
    for (const m of this.discoveredModels) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        merged.push(m);
      }
    }

    this.els.modelSelect.innerHTML = '';
    for (const m of merged) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label;
      this.els.modelSelect.appendChild(opt);
    }

    const customOption = document.createElement('option');
    customOption.value = CUSTOM_MODEL_SENTINEL;
    customOption.textContent = 'Custom model ID…';
    this.els.modelSelect.appendChild(customOption);

    if (seen.has(normalized)) {
      this.els.modelSelect.value = normalized;
      this.els.customModelInput.value = '';
    } else {
      this.els.modelSelect.value = CUSTOM_MODEL_SENTINEL;
      this.els.customModelInput.value = normalized;
    }
  }

  _setModelRefreshStatus(text, tone = 'muted') {
    if (!this.els.modelRefreshStatus) return;
    if (!text) {
      this.els.modelRefreshStatus.classList.add('hidden');
      this.els.modelRefreshStatus.textContent = '';
      return;
    }
    const toneClass =
      tone === 'error'
        ? 'text-rose-600'
        : tone === 'success'
          ? 'text-emerald-600'
          : 'text-slate-500';
    this.els.modelRefreshStatus.className = `mt-1 text-[11px] ${toneClass}`;
    this.els.modelRefreshStatus.textContent = text;
  }

  async _refreshModels({ silent = false } = {}) {
    const apiKey = this.els.apiKeyInput.value.trim();
    if (!apiKey) {
      if (!silent) {
        this._setModelRefreshStatus('Enter an API key above to refresh models from Gemini.', 'error');
      }
      return;
    }

    if (this.modelRefreshAbort) {
      this.modelRefreshAbort.abort();
    }
    this.modelRefreshAbort = new AbortController();

    this.els.refreshModelsBtn.disabled = true;
    if (!silent) {
      this._setModelRefreshStatus('Loading chat/JSON models from Gemini API…', 'muted');
    }

    const currentTypedCustom = this.els.customModelInput.value.trim();
    const currentSelection = currentTypedCustom
      ? normalizeModelId(currentTypedCustom, DEFAULT_MODEL)
      : this.els.modelSelect.value === CUSTOM_MODEL_SENTINEL
        ? this.settings.model
        : this.els.modelSelect.value;

    const result = await fetchAvailableChatModels(apiKey, {
      signal: this.modelRefreshAbort.signal,
    });
    this.els.refreshModelsBtn.disabled = false;

    if (result.aborted) return;

    if (!result.ok) {
      if (!silent) {
        this._setModelRefreshStatus(`Refresh failed: ${result.error}`, 'error');
      }
      return;
    }

    this.discoveredModels = result.models;
    this.lastRefreshedKey = apiKey;
    this._renderModelDropdown(currentSelection);
    this._setModelRefreshStatus(
      `Synced ${result.models.length} chat/JSON models (non-chat models filtered out).`,
      'success'
    );
  }

  _bindEvents() {
    // Starter problem switcher
    this.els.problemSelect.addEventListener('change', (e) => {
      const id = e.target.value;
      saveSettings({ activeProblemId: id });
      this.settings = getSettings();
      this.loadProblem(id);
    });

    // AI Reasoning debug toggle
    this.els.reasoningToggle.addEventListener('change', (e) => {
      const show = Boolean(e.target.checked);
      this.settings = saveSettings({ showReasoning: show });
      this._applyReasoningVisibility(show);
    });

    // Chat form submission
    this.els.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this._handleUserSubmit();
    });

    // Textarea Enter to send, Shift+Enter for newline + auto-grow
    this.els.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this._handleUserSubmit();
      }
    });
    this.els.chatInput.addEventListener('input', () => {
      this._autoResizeInput();
    });

    // Quick Actions
    this.els.stuckBtn.addEventListener('click', () => {
      if (this.isBusy) return;
      this._sendTurn("I'm stuck — can you give me a hint?", { isStuck: true });
    });

    this.els.resetSessionBtn.addEventListener('click', () => {
      this.loadProblem(this.els.problemSelect.value);
    });

    // Settings modal triggers
    this.els.settingsBtn.addEventListener('click', () => this.openSettingsModal());
    this.els.modeBadge.addEventListener('click', () => this.openSettingsModal());
    this.els.settingsCloseBtn.addEventListener('click', () => this.closeSettingsModal());
    this.els.settingsCancelBtn.addEventListener('click', () => this.closeSettingsModal());
    this.els.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.els.settingsModal) this.closeSettingsModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.els.settingsModal.classList.contains('hidden')) {
        this.closeSettingsModal();
      }
    });

    // Show/hide API key
    this.els.toggleKeyVisibility.addEventListener('click', () => {
      const isPwd = this.els.apiKeyInput.type === 'password';
      this.els.apiKeyInput.type = isPwd ? 'text' : 'password';
      this.els.toggleKeyVisibility.textContent = isPwd ? 'Hide' : 'Show';
    });

    // Automatically turn off Demo Mode when user pastes an API key
    this.els.apiKeyInput.addEventListener('input', () => {
      if (this.els.apiKeyInput.value.trim().length > 12) {
        this.els.demoModeToggle.checked = false;
      }
      this.els.settingsError.classList.add('hidden');
      this._setModelRefreshStatus('');
    });

    // Sync model dropdown and custom model ID input
    this.els.modelSelect.addEventListener('change', () => {
      if (this.els.modelSelect.value === CUSTOM_MODEL_SENTINEL) {
        this.els.customModelInput.focus();
      } else {
        this.els.customModelInput.value = '';
      }
      this.els.settingsError.classList.add('hidden');
    });

    this.els.customModelInput.addEventListener('input', () => {
      const val = this.els.customModelInput.value.trim();
      if (val) {
        this.els.modelSelect.value = CUSTOM_MODEL_SENTINEL;
      } else if (this.els.modelSelect.value === CUSTOM_MODEL_SENTINEL) {
        this.els.modelSelect.value = DEFAULT_MODEL;
      }
      this.els.settingsError.classList.add('hidden');
    });

    this.els.refreshModelsBtn.addEventListener('click', () => {
      this._refreshModels({ silent: false });
    });

    this.els.demoModeToggle.addEventListener('change', () => {
      this.els.settingsError.classList.add('hidden');
    });

    this.els.clearKeyBtn.addEventListener('click', () => {
      clearApiKey();
      this.settings = getSettings();
      this.discoveredModels = [];
      this.lastRefreshedKey = '';
      this.els.apiKeyInput.value = '';
      this.els.demoModeToggle.checked = true;
      this._renderModelDropdown(this.settings.model);
      this._setModelRefreshStatus('');
      this.els.settingsError.classList.add('hidden');
      this._syncUiFromSettings();
    });

    this.els.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this._saveSettingsForm();
    });
  }

  _syncUiFromSettings() {
    const { demoMode, apiKey, model, showReasoning, activeProblemId } = this.settings;
    const isLive = !demoMode && Boolean(apiKey);

    this.els.reasoningToggle.checked = showReasoning;
    this._applyReasoningVisibility(showReasoning);

    if (this.els.problemSelect.querySelector(`option[value="${activeProblemId}"]`)) {
      this.els.problemSelect.value = activeProblemId;
    }

    if (isLive) {
      this.els.modeBadge.className =
        'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/80 transition cursor-pointer whitespace-nowrap';
      this.els.modeBadgeDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      this.els.modeBadgeText.textContent = `Live Gemini (${model.replace(/^gemini-/, '')})`;
    } else {
      this.els.modeBadge.className =
        'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/80 transition cursor-pointer whitespace-nowrap';
      this.els.modeBadgeDot.className = 'w-2 h-2 rounded-full bg-amber-500';
      this.els.modeBadgeText.textContent = 'Demo Mode';
    }
  }

  _isLiveMode() {
    return !this.settings.demoMode && Boolean(this.settings.apiKey);
  }

  openSettingsModal() {
    this.settings = getSettings();
    this.els.demoModeToggle.checked = this.settings.demoMode;
    this.els.apiKeyInput.value = this.settings.apiKey;
    this.els.apiKeyInput.type = 'password';
    this.els.toggleKeyVisibility.textContent = 'Show';
    this._renderModelDropdown(this.settings.model);
    this._setModelRefreshStatus('');
    this.els.settingsError.classList.add('hidden');
    this.els.settingsModal.classList.remove('hidden');
    this.els.apiKeyInput.focus();

    // Auto-refresh filtered chat/JSON models once per saved key
    if (this.settings.apiKey && this.settings.apiKey !== this.lastRefreshedKey) {
      this._refreshModels({ silent: true });
    }
  }

  closeSettingsModal() {
    if (this.modelRefreshAbort) {
      this.modelRefreshAbort.abort();
      this.modelRefreshAbort = null;
    }
    this.els.settingsModal.classList.add('hidden');
  }

  _saveSettingsForm() {
    const prevIsLive = this._isLiveMode();
    const prevModel = this.settings.model;
    const prevKey = this.settings.apiKey;
    const demoMode = Boolean(this.els.demoModeToggle.checked);
    const apiKey = this.els.apiKeyInput.value.trim();
    const customModelRaw = this.els.customModelInput.value.trim();
    const selectVal = this.els.modelSelect.value;

    if (!demoMode && !apiKey) {
      this.els.settingsError.textContent =
        'Enter a valid Gemini API key to enable Live Mode, or keep Demo Mode turned on.';
      this.els.settingsError.classList.remove('hidden');
      return;
    }

    if (selectVal === CUSTOM_MODEL_SENTINEL && !customModelRaw) {
      this.els.settingsError.textContent =
        'Enter a custom model ID or select one of the verified models from the dropdown.';
      this.els.settingsError.classList.remove('hidden');
      this.els.customModelInput.focus();
      return;
    }

    const rawModel = customModelRaw || selectVal || DEFAULT_MODEL;
    const model = normalizeModelId(rawModel, DEFAULT_MODEL);

    this.settings = saveSettings({ demoMode, apiKey, model });
    this._syncUiFromSettings();
    this.closeSettingsModal();

    const nowIsLive = this._isLiveMode();
    if (prevIsLive !== nowIsLive) {
      this.loadProblem(this.els.problemSelect.value);
    } else if (nowIsLive && (prevModel !== model || prevKey !== apiKey) && this.lastFailedAction) {
      // Automatically retry the blocked turn with the newly selected model or key
      this.els.chatMessages.querySelectorAll('.pb-error-banner').forEach((el) => el.remove());
      this.lastFailedAction();
    }
  }

  /**
   * Loads a starter problem or custom problem canvas and starts Turn 0.
   */
  async loadProblem(problemId) {
    this.geminiClient.reset();
    this.whiteboard.clear();
    this.els.chatMessages.innerHTML = '';
    this.lastFailedAction = null;
    this.allStagesVerified = false;
    this.customProblemText = '';
    this._updatePolyaProgress('UNDERSTAND', false);

    if (problemId === 'custom') {
      this.els.navProblemTitle.textContent = 'Custom Engineering Problem';
      this.els.problemCategoryBadge.textContent = 'Custom';
      this.els.problemModesHint.textContent = 'FBD · KaTeX · Plotly · Mermaid';
      this.els.problemStatement.textContent = this._isLiveMode()
        ? 'Type any physics, thermodynamics, mechanics, or process engineering problem below to begin a Live Gemini Pólya session.'
        : 'Custom problems require Live Gemini API Mode. Open Settings to add a Gemini API key, or choose one of the 3 built-in starter problems above.';
      this._appendSystemNote(
        this._isLiveMode()
          ? 'Live Gemini ready — enter your engineering problem below to start in Stage 1 (Understand).'
          : 'You are in Demo Mode. Switch to one of the 3 built-in engineering problems or open Settings to connect your Gemini API key for arbitrary custom problems.'
      );
      this.els.chatInput.placeholder = 'Paste your physics or engineering problem statement…';
      return;
    }

    const problem = getStarterProblem(problemId);
    this.els.navProblemTitle.textContent = problem.title;
    this.els.problemCategoryBadge.textContent = problem.category;
    this.els.problemModesHint.textContent = problem.modesSummary;
    this.els.problemStatement.innerHTML = formatSafeProseHtml(problem.statement);
    renderInlineKatex(this.els.problemStatement);
    this.els.chatInput.placeholder = 'Explain your reasoning or answer the question… (Enter to send)';

    const runInitialTurn = async () => {
      this._setBusy(true, this._isLiveMode() ? `Starting Live Gemini (${this.settings.model})…` : 'Setting up whiteboard scenario…');
      let result;
      if (this._isLiveMode()) {
        result = await this.geminiClient.startProblem(problem.statement, {
          apiKey: this.settings.apiKey,
          model: this.settings.model,
        });
      } else {
        result = await this.mockEngine.startScenario(problem.id);
      }
      this._setBusy(false);

      if (result.aborted) return;

      if (!result.ok) {
        this.lastFailedAction = runInitialTurn;
        this._appendErrorBanner(result.message, result.raw, { openSettingsHint: result.openSettingsHint });
        return;
      }

      this.lastFailedAction = null;
      await this._applyTutorResponse(result.data);
    };

    await runInitialTurn();
  }

  _handleUserSubmit() {
    if (this.isBusy) return;
    const text = this.els.chatInput.value.trim();
    if (!text) return;

    this.els.chatInput.value = '';
    this._autoResizeInput();
    this._sendTurn(text, { isStuck: false });
  }

  async _sendTurn(userText, { isStuck = false } = {}) {
    // Handle custom problem first prompt
    if (this.els.problemSelect.value === 'custom' && !this.customProblemText) {
      if (!this._isLiveMode()) {
        this._appendUserBubble(userText);
        this._appendErrorBanner(
          'Custom problems need a Gemini API key. Open Settings to switch to Live Mode, or select one of the 3 Demo problems.',
          '',
          { openSettingsHint: true }
        );
        return;
      }
      this._appendUserBubble(userText);

      const startCustom = async () => {
        this._setBusy(true, `Analyzing with ${this.settings.model} & building initial whiteboard…`);
        const result = await this.geminiClient.startProblem(userText, {
          apiKey: this.settings.apiKey,
          model: this.settings.model,
        });
        this._setBusy(false);
        if (result.aborted) return;
        if (!result.ok) {
          this.lastFailedAction = startCustom;
          this._appendErrorBanner(result.message, result.raw, { openSettingsHint: result.openSettingsHint });
          return;
        }
        // Commit custom problem banner only after initial turn succeeds
        this.customProblemText = userText;
        this.els.problemStatement.innerHTML = formatSafeProseHtml(userText);
        renderInlineKatex(this.els.problemStatement);
        this.lastFailedAction = null;
        await this._applyTutorResponse(result.data);
      };

      await startCustom();
      return;
    }

    this._appendUserBubble(userText, isStuck);

    const executeTurn = async () => {
      this._setBusy(
        true,
        this._isLiveMode()
          ? `Consulting Gemini (${this.settings.model})…`
          : 'Evaluating your reasoning & updating whiteboard…'
      );

      let result;
      if (this._isLiveMode()) {
        const promptForApi = isStuck
          ? "I'm stuck. Please give me a tiered Socratic hint without spoiling the answer."
          : userText;
        result = await this.geminiClient.sendMessage(promptForApi, {
          apiKey: this.settings.apiKey,
          model: this.settings.model,
        });
      } else {
        result = await this.mockEngine.respond(userText, { isStuck });
      }

      this._setBusy(false);
      if (result.aborted) return;

      if (!result.ok) {
        this.lastFailedAction = executeTurn;
        this._appendErrorBanner(result.message, result.raw, { openSettingsHint: result.openSettingsHint });
        return;
      }

      this.lastFailedAction = null;
      await this._applyTutorResponse(result.data);
    };

    await executeTurn();
  }

  async _applyTutorResponse(data) {
    this.currentStage = data.current_stage;
    this.allStagesVerified = Boolean(data.stage_completed && data.current_stage === 'VERIFY');

    this._updatePolyaProgress(data.current_stage, this.allStagesVerified);
    this._appendAiBubble(data);

    await this.whiteboard.pushSnapshot({
      stage: data.current_stage,
      mode: data.whiteboard.mode,
      title: data.whiteboard.title,
      payload: data.whiteboard.payload,
    });
  }

  /**
   * Updates the center Pólya 4-Stage Progress Bar.
   * Stages prior to the active stage show emerald checkmarks;
   * when `allCompleted` is true, all 4 stages show emerald checkmarks.
   */
  _updatePolyaProgress(activeStage, allCompleted = false) {
    const activeIdx = Math.max(0, VALID_STAGES.indexOf(activeStage));
    const items = this.els.polyaProgress.querySelectorAll('.polya-step');

    items.forEach((item, idx) => {
      const iconEl = item.querySelector('.step-icon');
      item.classList.remove('is-active', 'is-completed');
      item.removeAttribute('aria-current');

      if (allCompleted || idx < activeIdx) {
        item.classList.add('is-completed');
        if (iconEl) iconEl.innerHTML = CHECK_ICON_SVG;
      } else if (idx === activeIdx) {
        item.classList.add('is-active');
        item.setAttribute('aria-current', 'step');
        if (iconEl) iconEl.textContent = String(idx + 1);
      } else {
        if (iconEl) iconEl.textContent = String(idx + 1);
      }
    });
  }

  _appendUserBubble(text, isStuck = false) {
    const row = document.createElement('div');
    row.className = 'flex justify-end chat-bubble-enter';

    const bubble = document.createElement('div');
    bubble.className = isStuck
      ? 'max-w-[88%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-sm leading-relaxed bg-amber-500 text-white shadow-xs'
      : 'max-w-[88%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-sm leading-relaxed bg-indigo-600 text-white shadow-xs';

    const prose = document.createElement('div');
    prose.className = 'chat-prose break-words';
    prose.innerHTML = escapeHtml(text).replace(/\n/g, '<br />');
    renderInlineKatex(prose);

    bubble.appendChild(prose);
    row.appendChild(bubble);
    this.els.chatMessages.appendChild(row);
    this._scrollChatToBottom();
  }

  _appendAiBubble(data) {
    const row = document.createElement('div');
    row.className = 'flex justify-start chat-bubble-enter';

    const card = document.createElement('article');
    card.className =
      'w-full max-w-[94%] rounded-2xl rounded-bl-md bg-white border border-slate-200/95 shadow-2xs px-4 py-3 space-y-2';

    // Top metadata row: Stage tag + optional scaffolding badge
    const metaRow = document.createElement('div');
    metaRow.className = 'flex flex-wrap items-center gap-1.5';

    const stageCls = STAGE_BADGE_STYLES[data.current_stage] || STAGE_BADGE_STYLES.UNDERSTAND;
    const stageTag = document.createElement('span');
    stageTag.className = `inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${stageCls}`;
    stageTag.textContent = `[${data.current_stage}]`;
    metaRow.appendChild(stageTag);

    if (data.scaffolding_level > 0 && SCAFFOLD_LABELS[data.scaffolding_level]) {
      const sc = SCAFFOLD_LABELS[data.scaffolding_level];
      const scBadge = document.createElement('span');
      scBadge.className = `inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border ${sc.cls}`;
      scBadge.textContent = sc.text;
      metaRow.appendChild(scBadge);
    }

    if (data.stage_completed) {
      const doneBadge = document.createElement('span');
      doneBadge.className =
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-emerald-600 text-white';
      doneBadge.innerHTML = `${CHECK_ICON_SVG}<span>VERIFIED</span>`;
      metaRow.appendChild(doneBadge);
    }

    card.appendChild(metaRow);

    // Socratic message prose with inline KaTeX
    const body = document.createElement('div');
    body.className = 'chat-prose text-sm text-slate-800 leading-relaxed break-words';
    body.innerHTML = formatSafeProseHtml(data.socratic_message);
    renderInlineKatex(body);
    card.appendChild(body);

    // Collapsible AI Reasoning Debugger Drawer (visible only when Debug Toggle is ON)
    if (data.internal_reasoning) {
      const details = document.createElement('details');
      details.className = `ai-reasoning-block mt-2 pt-2 border-t border-slate-100 ${this.settings.showReasoning ? '' : 'hidden'}`;

      const summary = document.createElement('summary');
      summary.className =
        'text-[11px] font-mono font-semibold text-slate-500 hover:text-indigo-600 cursor-pointer select-none';
      summary.textContent = `AI Reasoning · stage=${data.current_stage} · scaffold=L${data.scaffolding_level} · mode=${data.whiteboard.mode}`;

      const pre = document.createElement('pre');
      pre.className =
        'mt-1.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-mono text-slate-600 whitespace-pre-wrap leading-relaxed';
      pre.textContent = data.internal_reasoning;

      details.append(summary, pre);
      card.appendChild(details);
    }

    row.appendChild(card);
    this.els.chatMessages.appendChild(row);
    this._scrollChatToBottom();
  }

  _appendSystemNote(text) {
    const note = document.createElement('div');
    note.className =
      'text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-center';
    note.textContent = text;
    this.els.chatMessages.appendChild(note);
  }

  /**
   * Displays a non-destructive inline error banner with a working Retry button
   * (and optional Settings shortcut) whenever JSON parsing or the Gemini request fails.
   */
  _appendErrorBanner(message, rawPayload = '', { openSettingsHint = false } = {}) {
    // Remove any stale error banner first
    this.els.chatMessages.querySelectorAll('.pb-error-banner').forEach((el) => el.remove());

    const banner = document.createElement('div');
    banner.className =
      'pb-error-banner chat-bubble-enter rounded-xl border border-rose-200 bg-rose-50/95 p-3.5 text-xs text-rose-900 space-y-2';

    const top = document.createElement('div');
    top.className = 'flex items-start justify-between gap-2.5';

    const msgWrap = document.createElement('div');
    msgWrap.className = 'space-y-1 min-w-0';
    msgWrap.innerHTML = `<div class="font-semibold text-rose-800">Tutor Response Error</div><p class="text-rose-700 leading-relaxed break-words"></p>`;
    msgWrap.querySelector('p').textContent = message;
    top.appendChild(msgWrap);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1.5 shrink-0';

    if (openSettingsHint) {
      const settingsShortcut = document.createElement('button');
      settingsShortcut.type = 'button';
      settingsShortcut.className =
        'px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 font-semibold text-xs transition cursor-pointer';
      settingsShortcut.textContent = 'Settings';
      settingsShortcut.addEventListener('click', () => this.openSettingsModal());
      actions.appendChild(settingsShortcut);
    }

    if (this.lastFailedAction) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className =
        'px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs transition cursor-pointer';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', () => {
        banner.remove();
        if (this.lastFailedAction) {
          this.lastFailedAction();
        }
      });
      actions.appendChild(retryBtn);
    }

    if (actions.childElementCount > 0) {
      top.appendChild(actions);
    }

    banner.appendChild(top);

    if (rawPayload) {
      const details = document.createElement('details');
      details.className = 'pt-1';
      details.innerHTML = `<summary class="font-mono text-[11px] text-rose-700 cursor-pointer">Inspect raw payload</summary>`;
      const pre = document.createElement('pre');
      pre.className =
        'mt-1.5 p-2 rounded bg-white/90 border border-rose-200 text-[10px] font-mono text-slate-700 overflow-x-auto max-h-32 whitespace-pre-wrap';
      pre.textContent = rawPayload.slice(0, 1200);
      details.appendChild(pre);
      banner.appendChild(details);
    }

    this.els.chatMessages.appendChild(banner);
    this._scrollChatToBottom();
  }

  _applyReasoningVisibility(show) {
    this.els.chatMessages.querySelectorAll('.ai-reasoning-block').forEach((el) => {
      el.classList.toggle('hidden', !show);
    });
  }

  _setBusy(busy, label = 'Evaluating your step…') {
    this.isBusy = busy;
    this.els.chatLoading.classList.toggle('hidden', !busy);
    this.els.chatLoadingText.textContent = label;
    this.els.sendBtn.disabled = busy;
    this.els.stuckBtn.disabled = busy;
    this.els.chatInput.disabled = busy;
    if (!busy) {
      this.els.chatInput.focus();
    }
  }

  _autoResizeInput() {
    const el = this.els.chatInput;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  _scrollChatToBottom() {
    requestAnimationFrame(() => {
      this.els.chatMessages.scrollTop = this.els.chatMessages.scrollHeight;
    });
  }
}

// Wait until deferred CDN libraries (KaTeX, Plotly, Mermaid, math.js) have finished loading
window.addEventListener('DOMContentLoaded', () => {
  window.polyaBoardApp = new PolyaBoardApp();
});
