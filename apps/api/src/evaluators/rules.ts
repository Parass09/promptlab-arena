import type { EvaluationContext, EvaluatorHandler, SingleEvalOutcome } from './types.js';

function toStringList(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v)).filter((s) => s.length > 0);
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function tryParseJson(raw: string): { parsed: unknown; hadFences: boolean; error?: string } {
  const trimmed = raw.trim();
  try {
    return { parsed: JSON.parse(trimmed), hadFences: false };
  } catch (err) {
    // Check if wrapped in ```json ... ```
    const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch && fenceMatch[1]) {
      try {
        return { parsed: JSON.parse(fenceMatch[1].trim()), hadFences: true };
      } catch {
        // fall through
      }
    }
    return { parsed: null, hadFences: false, error: (err as Error).message };
  }
}

export const exactMatchEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const expected =
    typeof config.expected === 'string' && config.expected.length > 0
      ? config.expected
      : ctx.expectedOutput;
  if (!expected) {
    return { score: 1, reasoning: 'No expected output defined; exact match skipped (pass).' };
  }
  const trim = config.trim !== false;
  const caseSensitive = config.caseSensitive === true;
  let a = trim ? ctx.output.trim() : ctx.output;
  let b = trim ? expected.trim() : expected;
  if (!caseSensitive) {
    a = a.toLowerCase();
    b = b.toLowerCase();
  }
  const matched = a === b;
  return {
    score: matched ? 1 : 0,
    reasoning: matched
      ? 'Output matches expected output exactly.'
      : `Mismatch: expected "${expected.slice(0, 60)}" (len ${expected.length}), got len ${ctx.output.length}.`,
  };
};

export const containsEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const needles = toStringList(config.substrings ?? config.substring ?? config.keywords);
  if (needles.length === 0) {
    return { score: 1, reasoning: 'No target substrings configured.' };
  }
  const caseSensitive = config.caseSensitive === true;
  const hay = caseSensitive ? ctx.output : ctx.output.toLowerCase();
  const matched: string[] = [];
  const missing: string[] = [];

  for (const n of needles) {
    const target = caseSensitive ? n : n.toLowerCase();
    if (hay.includes(target)) matched.push(n);
    else missing.push(n);
  }

  const score = Number((matched.length / needles.length).toFixed(3));
  return {
    score,
    reasoning:
      missing.length === 0
        ? `Contains all ${matched.length} required substring(s): ${matched.join(', ')}.`
        : `Matched ${matched.length}/${needles.length}. Missing: ${missing.join(', ')}.`,
  };
};

export const notContainsEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const forbidden = toStringList(config.substrings ?? config.substring ?? config.forbidden);
  if (forbidden.length === 0) {
    return { score: 1, reasoning: 'No forbidden substrings configured.' };
  }
  const caseSensitive = config.caseSensitive === true;
  const hay = caseSensitive ? ctx.output : ctx.output.toLowerCase();
  const found: string[] = [];

  for (const f of forbidden) {
    const target = caseSensitive ? f : f.toLowerCase();
    if (hay.includes(target)) found.push(f);
  }

  const score = Number((1 - found.length / forbidden.length).toFixed(3));
  return {
    score,
    reasoning:
      found.length === 0
        ? `Clean: none of ${forbidden.length} forbidden pattern(s) appeared.`
        : `Violation: output contained forbidden pattern(s): ${found.join(', ')}.`,
  };
};

export const regexEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const pattern = typeof config.pattern === 'string' ? config.pattern : '';
  const flags = typeof config.flags === 'string' ? config.flags : 'i';
  const invert = config.invert === true;

  if (!pattern) {
    return { score: 1, reasoning: 'No regex pattern configured.' };
  }
  try {
    const re = new RegExp(pattern, flags);
    const matched = re.test(ctx.output);
    const passed = invert ? !matched : matched;
    return {
      score: passed ? 1 : 0,
      reasoning: passed
        ? `Regex /${pattern}/${flags} ${invert ? 'correctly did not match' : 'matched output'}.`
        : `Regex /${pattern}/${flags} ${invert ? 'unexpectedly matched' : 'failed to match output'}.`,
    };
  } catch (err) {
    return {
      score: 0,
      reasoning: `Invalid regex pattern "${pattern}": ${(err as Error).message}`,
    };
  }
};

export const validJsonEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const allowFences = config.allowMarkdownFences === true;
  const res = tryParseJson(ctx.output);
  if (res.parsed !== null && !res.hadFences) {
    return { score: 1, reasoning: 'Valid raw JSON parsed cleanly.' };
  }
  if (res.parsed !== null && res.hadFences) {
    return {
      score: allowFences ? 1 : 0.25,
      reasoning: allowFences
        ? 'Valid JSON parsed inside markdown fence.'
        : 'Output wrapped JSON in markdown code fences (breaks raw JSON parsers).',
    };
  }
  return {
    score: 0,
    reasoning: `Invalid JSON: ${res.error ?? 'failed to parse'}.`,
  };
};

export const jsonSchemaEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const res = tryParseJson(ctx.output);
  if (res.parsed === null || typeof res.parsed !== 'object' || Array.isArray(res.parsed)) {
    return {
      score: 0,
      reasoning: `Output is not a valid JSON object (${res.error ?? 'wrong root type'}).`,
    };
  }

  const obj = res.parsed as Record<string, unknown>;
  const required = toStringList(config.required);
  const properties =
    config.properties && typeof config.properties === 'object'
      ? (config.properties as Record<string, { type?: string; enum?: unknown[] }>)
      : {};

  const checks: Array<{ ok: boolean; msg: string }> = [];

  if (res.hadFences) {
    checks.push({ ok: false, msg: 'JSON wrapped in markdown fences' });
  }

  for (const key of required) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      checks.push({ ok: true, msg: `has "${key}"` });
    } else {
      checks.push({ ok: false, msg: `missing required key "${key}"` });
    }
  }

  for (const [key, spec] of Object.entries(properties)) {
    if (obj[key] === undefined) continue;
    const val = obj[key];
    if (spec.type) {
      const actualType = Array.isArray(val) ? 'array' : typeof val;
      const ok = actualType === spec.type;
      checks.push({
        ok,
        msg: ok ? `"${key}" is ${spec.type}` : `"${key}" expected ${spec.type}, got ${actualType}`,
      });
    }
    if (Array.isArray(spec.enum) && spec.enum.length > 0) {
      const ok = spec.enum.includes(val);
      checks.push({
        ok,
        msg: ok
          ? `"${key}" in allowed enum`
          : `"${key}"="${String(val)}" not in [${spec.enum.join(', ')}]`,
      });
    }
  }

  if (checks.length === 0) {
    return { score: 1, reasoning: 'Valid JSON object (no schema constraints specified).' };
  }

  const passedCount = checks.filter((c) => c.ok).length;
  const failures = checks.filter((c) => !c.ok).map((c) => c.msg);
  const score = Number((passedCount / checks.length).toFixed(3));

  return {
    score,
    reasoning:
      failures.length === 0
        ? `Passed all ${checks.length} JSON schema checks.`
        : `Passed ${passedCount}/${checks.length} schema checks. Issues: ${failures.join('; ')}.`,
  };
};

export const maxLengthEvaluator: EvaluatorHandler = (ctx, config): SingleEvalOutcome => {
  const maxChars = Number(config.maxChars ?? config.maxLength ?? 600);
  if (!Number.isFinite(maxChars) || maxChars <= 0) {
    return { score: 1, reasoning: 'Invalid maxChars config; skipped.' };
  }
  const len = ctx.output.length;
  if (len <= maxChars) {
    return { score: 1, reasoning: `Length ${len} chars is within <= ${maxChars} limit.` };
  }
  const excess = len - maxChars;
  const score = Number(Math.max(0, 1 - excess / maxChars).toFixed(3));
  return {
    score,
    reasoning: `Exceeded max length: ${len} chars > ${maxChars} limit (+${excess} chars).`,
  };
};
