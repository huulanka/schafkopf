/**
 * Why an answer could not be used. `truncated`: the model hit the token limit (usually while reasoning) before it
 * answered – a budget problem, not a format error. `illegal` is kept for actions the table refuses despite the list.
 */
export type AnswerError = 'truncated' | 'empty' | 'unparsable' | 'unknown_action' | 'illegal';

export type ParsedAnswer =
  { ok: true; id: string; reason: string; comment: string } | { ok: false; error: AnswerError; detail: string };

const MAX_COMMENT = 80;

/**
 * Read a model's answer: one JSON object with `action`, optional `reason` and `comment`. Tolerates code fences and
 * text around the object, nothing more: a bare action id without JSON counts as unparsable, so the error rate
 * measures whether a model follows the answer format.
 */
export function parseAnswer(text: string, ids: readonly string[]): ParsedAnswer {
  if (!text.trim()) return { ok: false, error: 'empty', detail: 'empty answer' };
  const obj = firstJsonObject(text);
  if (!obj) return { ok: false, error: 'unparsable', detail: 'no JSON object found' };
  const action = typeof obj.action === 'string' ? obj.action.trim() : null;
  if (!action) return { ok: false, error: 'unparsable', detail: 'no "action" string' };
  if (!ids.includes(action))
    return { ok: false, error: 'unknown_action', detail: `"${action}" is not one of ${ids.join(', ')}` };
  const reason = typeof obj.reason === 'string' ? obj.reason.trim() : '';
  const comment = typeof obj.comment === 'string' ? obj.comment.trim().slice(0, MAX_COMMENT) : '';
  return { ok: true, id: action, reason, comment };
}

/** The first balanced `{…}` in the text that parses as a JSON object. */
export function firstJsonObject(text: string): Record<string, unknown> | null {
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try {
          const v: unknown = JSON.parse(text.slice(start, i + 1));
          if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
        } catch {
          // try the next opening brace
        }
        break;
      }
    }
  }
  return null;
}
