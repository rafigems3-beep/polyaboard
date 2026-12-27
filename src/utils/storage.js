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

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export const AVAILABLE_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Default · Fast)' },
  { id: 'gemini-helium', label: 'gemini-helium (Smart General)' },
  { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite (Ultra-Fast)' },
  { id: 'gemini-flash-latest', label: 'gemini-flash-latest' },
  { id: 'gemini-flash-lite-latest', label: 'gemini-flash-lite-latest' },
  { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash' },
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen' },
  { id: 'gemini-3.1-pro-preview', label: 'gemini-3.1-pro-preview (Paid Quota)' },
  { id: 'gemini-4-neon', label: 'gemini-4-neon (Paid Quota)' },
  { id: 'gemini-4-carbon', label: 'gemini-4-carbon (Paid Quota)' },
];

/**
 * Substrings excluded from auto-refreshed model dropdowns so only chat/JSON text models appear.
 */
export const EXCLUDED_MODEL_SUBSTRINGS = [
  'tts',
  'image',
  'nano-banana',
  'lyria',
  'transcribe',
  'robotics',
  'computer-use',
  'antigravity',
];

const NON_CHAT_MODEL_SUBSTRINGS = [
  'embedding',
  'aqa',
  'imagen',
  'veo',
  'bison',
  'gecko',
  'omni',
  'deep-research',
  'customtools',
  '-live',
  'genie',
];

/**
 * Deprecated Gemini model prefixes that return HTTP 404 for new API keys.
 */
const DEPRECATED_MODEL_PREFIXES = [
  'gemini-1.5-',
  'gemini-2.0-',
  'gemini-2.5-',
  'gemini-4-argon',
];

export const DEFAULT_SETTINGS = {
  apiKey: '',
  model: DEFAULT_MODEL,
  demoMode: true,
  showReasoning: false,
  activeProblemId: 'inclined-plane',
};

/**
 * Normalizes a model identifier by trimming whitespace and stripping any leading
 * `models/` prefix(es) so API URLs never double `models/`.
 */
export function normalizeModelId(model, fallback = DEFAULT_MODEL) {
  const raw = typeof model === 'string' ? model.trim() : '';
  if (!raw) return fallback;
  const cleaned = raw.replace(/^\/+/, '').replace(/^(?:models\/)+/i, '').trim();
  return cleaned || fallback;
}

export function isDeprecatedModelId(rawModelId) {
  const lower = normalizeModelId(rawModelId, '').toLowerCase();
  if (!lower) return false;
  return DEPRECATED_MODEL_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Returns true if a model ID (and optional supportedGenerationMethods list)
 * should appear in the PolyaBoard chat/JSON model dropdown.
 */
export function isAllowedChatModel(rawModelId, supportedGenerationMethods = null) {
  const id = normalizeModelId(rawModelId, '');
  if (!id) return false;

  const lower = id.toLowerCase();
  if (isDeprecatedModelId(lower)) {
    return false;
  }

  for (const blocked of EXCLUDED_MODEL_SUBSTRINGS) {
    if (lower.includes(blocked)) return false;
  }

  for (const nonChat of NON_CHAT_MODEL_SUBSTRINGS) {
    if (lower.includes(nonChat)) return false;
  }

  if (Array.isArray(supportedGenerationMethods) && !supportedGenerationMethods.includes('generateContent')) {
    return false;
  }

  return true;
}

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
  const normalized = normalizeModelId(saved, DEFAULT_MODEL);
  // Auto-migrate away from retired/deprecated gemini-2.5-* and gemini-2.0-* models
  if (isDeprecatedModelId(normalized)) {
    safeSetItem(STORAGE_KEYS.MODEL, DEFAULT_MODEL);
    return DEFAULT_MODEL;
  }
  return normalized;
}

export function setModel(model) {
  const normalized = normalizeModelId(model, DEFAULT_MODEL);
  const finalModel = isDeprecatedModelId(normalized) ? DEFAULT_MODEL : normalized;
  safeSetItem(STORAGE_KEYS.MODEL, finalModel);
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
