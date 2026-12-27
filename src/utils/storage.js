/**
 * localStorage helpers for PolyaBoard API key, model selection, and UI preferences.
 * Gracefully degrades to an in-memory fallback if storage is unavailable.
 */

const STORAGE_KEYS = {
  API_KEY: 'polyaboard_gemini_api_key',
  MODEL: 'polyaboard_gemini_model',
  DEMO_MODE: 'polyaboard_demo_mode',
  SHOW_REASONING: 'polyaboard_show_reasoning',
  ACTIVE_PROBLEM: 'polyaboard_active_problem',
};

export const AVAILABLE_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommended)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Deep Reasoning)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
];

export const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'gemini-2.5-flash',
  demoMode: true,
  showReasoning: false,
  activeProblemId: 'inclined-plane',
};

const memoryFallback = new Map();

function safeGetItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryFallback.has(key) ? memoryFallback.get(key) : null;
  }
}

function safeSetItem(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

function safeRemoveItem(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    memoryFallback.delete(key);
  }
}

export function getApiKey() {
  return (safeGetItem(STORAGE_KEYS.API_KEY) || '').trim();
}

export function setApiKey(apiKey) {
  const cleaned = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (cleaned) {
    safeSetItem(STORAGE_KEYS.API_KEY, cleaned);
  } else {
    safeRemoveItem(STORAGE_KEYS.API_KEY);
  }
}

export function getModel() {
  const saved = safeGetItem(STORAGE_KEYS.MODEL);
  return saved && saved.trim() ? saved.trim() : DEFAULT_SETTINGS.model;
}

export function setModel(model) {
  const cleaned = typeof model === 'string' && model.trim() ? model.trim() : DEFAULT_SETTINGS.model;
  safeSetItem(STORAGE_KEYS.MODEL, cleaned);
}

export function isDemoMode() {
  const saved = safeGetItem(STORAGE_KEYS.DEMO_MODE);
  if (saved === null) {
    return !getApiKey();
  }
  return saved === 'true';
}

export function setDemoMode(enabled) {
  safeSetItem(STORAGE_KEYS.DEMO_MODE, String(Boolean(enabled)));
}

export function getShowReasoning() {
  return safeGetItem(STORAGE_KEYS.SHOW_REASONING) === 'true';
}

export function setShowReasoning(enabled) {
  safeSetItem(STORAGE_KEYS.SHOW_REASONING, String(Boolean(enabled)));
}

export function getActiveProblemId() {
  return safeGetItem(STORAGE_KEYS.ACTIVE_PROBLEM) || DEFAULT_SETTINGS.activeProblemId;
}

export function setActiveProblemId(problemId) {
  if (problemId) {
    safeSetItem(STORAGE_KEYS.ACTIVE_PROBLEM, problemId);
  }
}

export function getSettings() {
  return {
    apiKey: getApiKey(),
    model: getModel(),
    demoMode: isDemoMode(),
    showReasoning: getShowReasoning(),
    activeProblemId: getActiveProblemId(),
  };
}

export function saveSettings(partial) {
  if ('apiKey' in partial) setApiKey(partial.apiKey);
  if ('model' in partial) setModel(partial.model);
  if ('demoMode' in partial) setDemoMode(partial.demoMode);
  if ('showReasoning' in partial) setShowReasoning(partial.showReasoning);
  if ('activeProblemId' in partial) setActiveProblemId(partial.activeProblemId);
  return getSettings();
}

export function clearApiKey() {
  safeRemoveItem(STORAGE_KEYS.API_KEY);
  setDemoMode(true);
}
