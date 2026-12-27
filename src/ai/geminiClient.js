/**
 * Direct REST Gemini API client for PolyaBoard.
 * Maintains multi-turn conversation history, enforces JSON structured output
 * via `generationConfig.responseMimeType = "application/json"`, and validates
 * responses through `parsePolyaResponse`.
 */

import { POLYA_SYSTEM_PROMPT } from './systemPrompt.js';
import { parsePolyaResponse } from '../utils/jsonParser.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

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
  async startProblem(problemStatement, { apiKey, model = 'gemini-2.5-flash' }) {
    this.reset();
    const seedPrompt = [
      'Start a new Socratic tutoring session for the following engineering problem.',
      'Begin in the UNDERSTAND stage with scaffolding_level 0, draw the initial problem setup on the whiteboard, and ask ONE focused opening question without giving away any solution steps.',
      '',
      `Problem: ${problemStatement}`,
    ].join('\n');

    return this.sendMessage(seedPrompt, { apiKey, model });
  }

  /**
   * Sends a user turn with full multi-turn conversation history to Gemini REST API.
   * Does not mutate committed history on failure, allowing clean retry.
   */
  async sendMessage(userText, { apiKey, model = 'gemini-2.5-flash' }) {
    const trimmedKey = (apiKey || '').trim();
    if (!trimmedKey) {
      return {
        ok: false,
        errorType: 'missing_key',
        message: 'No Gemini API key configured. Open Settings to enter an API key or switch to Demo Mode.',
      };
    }

    this.abortPending();
    this.abortController = new AbortController();

    const candidateUserTurn = {
      role: 'user',
      parts: [{ text: userText }],
    };

    const contents = [...this.history, candidateUserTurn];
    const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

    const requestBody = {
      systemInstruction: {
        parts: [{ text: POLYA_SYSTEM_PROMPT }],
      },
      contents,
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.35,
        maxOutputTokens: 2048,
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
      if (response.status === 400 && /api key/i.test(apiErrMsg)) {
        friendly = 'Invalid Gemini API key. Check your key in Settings and retry.';
      } else if (response.status === 401 || response.status === 403) {
        friendly = `Authentication rejected (${response.status}): ${apiErrMsg}`;
      } else if (response.status === 429) {
        friendly = 'Gemini API rate limit reached (429). Wait a moment and click Retry.';
      } else if (response.status === 404) {
        friendly = `Selected model "${model}" was not found. Choose another model in Settings.`;
      }
      return {
        ok: false,
        errorType: 'api',
        status: response.status,
        message: friendly,
      };
    }

    const parts = jsonEnvelope?.candidates?.[0]?.content?.parts;
    const rawText = Array.isArray(parts)
      ? parts.map((p) => p.text || '').join('\n').trim()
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
