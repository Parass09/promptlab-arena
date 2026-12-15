const VAR_REGEX = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_.-]*)\s*\}\}/g;

export interface InterpolationResult {
  rendered: string;
  variables: string[];
  missingVariables: string[];
}

/**
 * Extracts unique {{variable}} names from one or more prompt templates in order of appearance.
 */
export function extractVariables(...templates: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const tpl of templates) {
    if (!tpl) continue;
    let match: RegExpExecArray | null;
    VAR_REGEX.lastIndex = 0;
    while ((match = VAR_REGEX.exec(tpl)) !== null) {
      const key = match[1];
      if (key && !seen.has(key)) {
        seen.add(key);
        ordered.push(key);
      }
    }
  }
  return ordered;
}

/**
 * Interpolates {{variable}} placeholders with values from `variables`.
 * Returns missingVariables when any required placeholder is absent or empty (if strict).
 */
export function interpolateTemplate(
  template: string,
  variables: Record<string, string | number | boolean | null | undefined>,
  options: { allowEmptyString?: boolean } = {},
): InterpolationResult {
  const required = extractVariables(template);
  const missing: string[] = [];

  for (const key of required) {
    const val = variables[key];
    const isEmpty =
      val === undefined ||
      val === null ||
      (!options.allowEmptyString && typeof val === 'string' && val.trim() === '');
    if (isEmpty) {
      missing.push(key);
    }
  }

  const rendered = template.replace(VAR_REGEX, (full, key: string) => {
    const val = variables[key];
    if (val === undefined || val === null) return full;
    return String(val);
  });

  return {
    rendered,
    variables: required,
    missingVariables: missing,
  };
}
