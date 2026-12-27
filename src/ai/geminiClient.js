/**
 * Direct REST Gemini API client for PolyaBoard.
 * Maintains multi-turn conversation history, enforces JSON structured output
 * via `generationConfig.responseMimeType = "application/json"`, strips thinking
 * parts cleanly, normalizes model IDs (never doubling `models/`), and provides
 * a filtered auto-refresh model loader for chat/JSON models.
 */

import { POLYA_SYSTEM_PROMPT } from './systemPrompt.js';
import { parsePolyaResponse } from '../utils/jsonParser.js';
import {
  DEFAULT_MODEL,
  normalizeModelId,
  isAllowedChatModel,
} from '../utils/storage.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Builds the canonical Gemini REST generateContent endpoint for a model ID,
 * ensuring `models/` is never doubled.
 */
export function buildGenerateContentUrl(model, apiKey = '') {
  const modelId = normalizeModelId(model, DEFAULT_MODEL);
  const base = `${GEMINI_API_BASE}/${encodeURIComponent(modelId)}:generateContent`;
  const trimmedKey = (apiKey || '').trim();
  return trimmedKey ? `${base}?key=${encodeURIComponent(trimmedKey)}` : base;
}

/**
 * Filters a raw list of Gemini API model descriptors so only active chat/JSON
 * text models remain (excluding tts, image, nano-banana, lyria, transcribe,
 * robotics, computer-use, antigravity, deprecated 2.5/2.0 models, and non-generateContent models).
 */
export function filterDiscoveredModels(rawModels = []) {
  const seen = new Set();
  const filtered = [];

  for (const item of rawModels) {
    const rawName = typeof item === 'string' ? item : item?.name;
    const methods = typeof item === 'object' && item ? item.supportedGenerationMethods : null;
    const modelId = normalizeModelId(rawName, '');

    if (!modelId || seen.has(modelId)) continue;
    if (!isAllowedChatModel(modelId, methods)) continue;

    seen.add(modelId);
    filtered.push({
      id: modelId,
      label: modelId === DEFAULT_MODEL ? `${modelId} (Default · Fast)` : modelId,
    });
  }

  return filtered;
}

/**
 * Fetches available chat/JSON models from the Gemini API and applies strict filtering.
 */
export async function fetchAvailableChatModels(apiKey, { signal } = {}) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    return { ok: false, error: 'Enter a Gemini API key to refresh live models.' };
  }

  const collected = [];
  let pageToken = '';
  const maxPages = 3;

  try {
    for (let page = 0; page < maxPages; page++) {
      const params = new URLSearchParams({
        pageSize: '100',
        key: trimmedKey,
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await fetch(`${GEMINI_API_BASE}?${params.toString()}`, {
        method: 'GET',
        signal,
      });

      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = body?.error?.message || `HTTP ${res.status} while loading models.`;
        return { ok: false, error: msg };
      }

      if (Array.isArray(body?.models)) {
        collected.push(...body.models);
      }

      pageToken = body?.nextPageToken || '';
      if (!pageToken) break;
    }

    return {
      ok: true,
      models: filterDiscoveredModels(collected),
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: false, aborted: true, error: 'Model refresh cancelled.' };
    }
    return {
      ok: false,
      error: err?.message || 'Unable to load models from Gemini API.',
    };
  }
}

export class GeminiClient {
  constructor() {
    this.history = [];
    this.abortController = null;
  }

  reset() {
    this.abortPending();
    this.history = [];
  }

  abortPending() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  /**
   * Starts a new engineering problem in Live Gemini mode.
   */
  async startProblem(problemStatement, { apiKey, model = DEFAULT_MODEL }) {
    this.reset();
    const seedPrompt = [
      'Start a new Socratic tutoring session for the following user message or engineering problem.',
      'Begin in the UNDERSTAND stage with scaffolding_level 0, match the user language, draw an appropriate initial whiteboard setup, and ask ONE focused opening question without giving away any solution steps.',
      '',
      `User input: ${problemStatement}`,
    ].join('\n');

    return this.sendMessage(seedPrompt, { apiKey, model });
  }

  /**
   * Sends a user turn with full multi-turn conversation history to Gemini REST API.
   * Does not mutate committed history on failure, allowing clean retry.
   */
  async sendMessage(userText, { apiKey, model = DEFAULT_MODEL }) {
    const trimmedKey = (apiKey || '').trim();
    if (!trimmedKey) {
      return {
        ok: false,
        errorType: 'missing_key',
        openSettingsHint: true,
        message: 'No Gemini API key configured. Open Settings to enter an API key or switch to Demo Mode.',
      };
    }

    this.abortPending();
    this.abortController = new AbortController();

    const modelId = normalizeModelId(model, DEFAULT_MODEL);
    const candidateUserTurn = {
      role: 'user',
      parts: [{ text: userText }],
    };

    const contents = [...this.history, candidateUserTurn];
    const endpoint = buildGenerateContentUrl(modelId, trimmedKey);

    const requestBody = {
      systemInstruction: {
        parts: [{ text: POLYA_SYSTEM_PROMPT }],
      },
      contents,
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.35,
        maxOutputTokens: 8192,
      },
    };

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: this.abortController.signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { ok: false, aborted: true, errorType: 'aborted', message: 'Request cancelled.' };
      }
      return {
        ok: false,
        errorType: 'network',
        message: `Network error connecting to Gemini API: ${err?.message || 'Unable to reach endpoint.'}`,
      };
    } finally {
      this.abortController = null;
    }

    let jsonEnvelope = null;
    try {
      jsonEnvelope = await response.json();
    } catch {
      return {
        ok: false,
        errorType: 'http',
        message: `Gemini API returned HTTP ${response.status} with an unreadable response body.`,
      };
    }

    if (!response.ok) {
      const apiErrMsg = jsonEnvelope?.error?.message || `HTTP ${response.status} error`;
      let friendly = apiErrMsg;
      let openSettingsHint = false;

      if (response.status === 400 && /api key/i.test(apiErrMsg)) {
        friendly = 'Invalid Gemini API key. Check your key in Settings and retry.';
        openSettingsHint = true;
      } else if (response.status === 401 || response.status === 403) {
        friendly = `Authentication rejected (${response.status}): ${apiErrMsg}`;
        openSettingsHint = true;
      } else if (response.status === 429) {
        friendly = `Quota limit reached for "${modelId}" (HTTP 429). Try switching to "gemini-3.5-flash-lite" or "gemini-helium" in Settings, or wait a moment and Retry.`;
        openSettingsHint = true;
      } else if (response.status === 503) {
        friendly = `Model "${modelId}" is temporarily experiencing high demand (HTTP 503). Click Retry or switch to "gemini-3.5-flash-lite" / "gemini-3.1-flash-lite" in Settings.`;
        openSettingsHint = true;
      } else if (response.status === 404) {
        const retiredHint = /no longer available to new users/i.test(apiErrMsg)
          ? `Model "${modelId}" is no longer available to new API keys. Switch to "gemini-3.5-flash-lite" or "gemini-helium" in Settings.`
          : `Model "${modelId}" was not found (404): ${apiErrMsg}`;
        friendly = retiredHint;
        openSettingsHint = true;
      }

      return {
        ok: false,
        errorType: 'api',
        status: response.status,
        openSettingsHint,
        message: friendly,
      };
    }

    const parts = jsonEnvelope?.candidates?.[0]?.content?.parts;
    // Exclude model thinking parts (`part.thought === true`) so JSON parsing stays clean
    const rawText = Array.isArray(parts)
      ? parts
          .filter((p) => !p?.thought && typeof p?.text === 'string')
          .map((p) => p.text)
          .join('\n')
          .trim()
      : '';

    if (!rawText) {
      const finishReason = jsonEnvelope?.candidates?.[0]?.finishReason || 'EMPTY';
      return {
        ok: false,
        errorType: 'empty',
        message: `Gemini returned no text content (finishReason: ${finishReason}). Click Retry to try again.`,
      };
    }

    const parsed = parsePolyaResponse(rawText);
    if (!parsed.ok) {
      return {
        ok: false,
        errorType: 'parse',
        message: parsed.error,
        raw: parsed.raw,
      };
    }

    // Commit both turns to multi-turn history only after successful parse & validation
    this.history.push(candidateUserTurn, {
      role: 'model',
      parts: [{ text: JSON.stringify(parsed.data) }],
    });

    return {
      ok: true,
      data: parsed.data,
    };
  }
}
