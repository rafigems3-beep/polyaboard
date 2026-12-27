/**
 * Fault-tolerant JSON extraction, minor syntax repair, and strict schema validation
 * for PolyaBoard's master AI & Mock Engine response contract.
 */

export const VALID_STAGES = ['UNDERSTAND', 'PLAN', 'EXECUTE', 'VERIFY'];
export const VALID_MODES = ['fbd', 'katex', 'plotly', 'mermaid'];

const DEFAULT_TITLES = {
  fbd: 'Free-Body Diagram',
  katex: 'Equation & Derivation Board',
  plotly: 'Engineering Graph',
  mermaid: 'System Flow Diagram',
};

/**
 * Strips leading/trailing markdown code fences such as ```json ... ```
 */
function stripMarkdownFences(text) {
  let cleaned = text.trim();
  // Strip outer fenced code block if present
  const fenceMatch = cleaned.match(/^```(?:json|javascript|js)?\s*\r?\n?([\s\S]*?)\r?\n?```\s*$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return cleaned;
}

/**
 * Extracts the first complete outermost JSON object `{ ... }` while respecting strings & escapes.
 */
function extractJsonObject(text) {
  const start = text.indexOf('{');
  if (start === -1) return text;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else {
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          return text.slice(start, i + 1);
        }
      }
    }
  }
  return text.slice(start);
}

/**
 * Repairs minor LLM JSON issues outside/inside string literals:
 * 1. Escapes raw unescaped newlines, carriage returns, and tabs inside JSON strings.
 * 2. Removes trailing commas immediately before `}` or `]` outside strings.
 */
function repairJsonString(input) {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
        out += ch;
      } else if (ch === ',') {
        // Look ahead past whitespace for a closing brace or bracket
        let j = i + 1;
        while (j < input.length && /\s/.test(input[j])) j++;
        if (input[j] === '}' || input[j] === ']') {
          // Drop trailing comma
          continue;
        }
        out += ch;
      } else {
        out += ch;
      }
    }
  }
  return out;
}

/**
 * Validates mode-specific whiteboard payloads.
 */
function validateWhiteboardPayload(mode, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return `whiteboard.payload must be a JSON object for mode "${mode}".`;
  }

  switch (mode) {
    case 'fbd': {
      if (!Array.isArray(payload.vectors)) {
        return 'FBD payload requires a "vectors" array.';
      }
      for (let i = 0; i < payload.vectors.length; i++) {
        const v = payload.vectors[i];
        if (!v || typeof v !== 'object') {
          return `FBD vector at index ${i} must be an object.`;
        }
        if (typeof v.angle !== 'number' || Number.isNaN(v.angle)) {
          return `FBD vector "${v.id || i}" requires a numeric "angle".`;
        }
        if (typeof v.magnitude !== 'number' || Number.isNaN(v.magnitude)) {
          return `FBD vector "${v.id || i}" requires a numeric "magnitude".`;
        }
      }
      return null;
    }

    case 'katex': {
      const hasSteps = Array.isArray(payload.steps);
      const hasVars = Array.isArray(payload.variables);
      if (!hasSteps && !hasVars) {
        return 'KaTeX payload requires a "steps" array or "variables" array.';
      }
      return null;
    }

    case 'plotly': {
      if (!Array.isArray(payload.traces) || payload.traces.length === 0) {
        return 'Plotly payload requires a non-empty "traces" array.';
      }
      for (let i = 0; i < payload.traces.length; i++) {
        const t = payload.traces[i];
        if (!t || !Array.isArray(t.x) || !Array.isArray(t.y)) {
          return `Plotly trace at index ${i} requires "x" and "y" arrays.`;
        }
      }
      return null;
    }

    case 'mermaid': {
      if (typeof payload.diagram !== 'string' || !payload.diagram.trim()) {
        return 'Mermaid payload requires a non-empty "diagram" string.';
      }
      return null;
    }

    default:
      return `Unsupported whiteboard mode "${mode}".`;
  }
}

/**
 * Validates and normalizes a parsed PolyaBoard response object.
 */
export function validatePolyaResponse(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { ok: false, error: 'AI response must be a JSON object.' };
  }

  const stage = typeof rawObj.current_stage === 'string'
    ? rawObj.current_stage.trim().toUpperCase()
    : '';

  if (!VALID_STAGES.includes(stage)) {
    return {
      ok: false,
      error: `Invalid or missing "current_stage": received "${rawObj.current_stage}". Expected one of ${VALID_STAGES.join(', ')}.`,
    };
  }

  const socraticMessage = typeof rawObj.socratic_message === 'string'
    ? rawObj.socratic_message.trim()
    : '';

  if (!socraticMessage) {
    return { ok: false, error: 'Missing required non-empty "socratic_message".' };
  }

  const internalReasoning = typeof rawObj.internal_reasoning === 'string'
    ? rawObj.internal_reasoning.trim()
    : '';

  let scaffoldingLevel = Number.parseInt(rawObj.scaffolding_level ?? 0, 10);
  if (Number.isNaN(scaffoldingLevel)) scaffoldingLevel = 0;
  scaffoldingLevel = Math.max(0, Math.min(3, scaffoldingLevel));

  const wb = rawObj.whiteboard;
  if (!wb || typeof wb !== 'object' || Array.isArray(wb)) {
    return { ok: false, error: 'Missing required "whiteboard" object.' };
  }

  const mode = typeof wb.mode === 'string' ? wb.mode.trim().toLowerCase() : '';
  if (!VALID_MODES.includes(mode)) {
    return {
      ok: false,
      error: `Invalid whiteboard mode "${wb.mode}". Expected one of ${VALID_MODES.join(', ')}.`,
    };
  }

  const payloadError = validateWhiteboardPayload(mode, wb.payload);
  if (payloadError) {
    return { ok: false, error: payloadError };
  }

  const title = typeof wb.title === 'string' && wb.title.trim()
    ? wb.title.trim()
    : DEFAULT_TITLES[mode];

  return {
    ok: true,
    data: {
      internal_reasoning: internalReasoning,
      current_stage: stage,
      scaffolding_level: scaffoldingLevel,
      socratic_message: socraticMessage,
      stage_completed: Boolean(rawObj.stage_completed),
      whiteboard: {
        mode,
        title,
        payload: wb.payload,
      },
    },
  };
}

/**
 * Parses a raw AI response string (or object), applies safe extraction & repair,
 * and validates against the PolyaBoard JSON schema.
 *
 * @param {string|object} rawInput
 * @returns {{ ok: true, data: object } | { ok: false, error: string, raw: string }}
 */
export function parsePolyaResponse(rawInput) {
  if (rawInput && typeof rawInput === 'object') {
    const validation = validatePolyaResponse(rawInput);
    if (validation.ok) return validation;
    return { ok: false, error: validation.error, raw: JSON.stringify(rawInput, null, 2) };
  }

  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    return { ok: false, error: 'Received an empty response from the AI engine.', raw: String(rawInput ?? '') };
  }

  const rawText = rawInput;
  const attempts = [
    () => JSON.parse(rawText),
    () => JSON.parse(stripMarkdownFences(rawText)),
    () => JSON.parse(extractJsonObject(stripMarkdownFences(rawText))),
    () => JSON.parse(repairJsonString(extractJsonObject(stripMarkdownFences(rawText)))),
  ];

  let parsed = null;
  let lastParseError = null;

  for (const attempt of attempts) {
    try {
      parsed = attempt();
      if (parsed && typeof parsed === 'object') {
        lastParseError = null;
        break;
      }
    } catch (err) {
      lastParseError = err;
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      error: `Malformed JSON from AI: ${lastParseError ? lastParseError.message : 'Unable to parse object.'}`,
      raw: rawText,
    };
  }

  const validation = validatePolyaResponse(parsed);
  if (!validation.ok) {
    return {
      ok: false,
      error: validation.error,
      raw: rawText,
    };
  }

  return validation;
}
