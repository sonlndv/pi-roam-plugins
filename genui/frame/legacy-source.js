import { LIMITS } from 'paseo-plugin-genui/shared/core/catalog';
import { DiagnosticList } from 'paseo-plugin-genui/shared/core/diagnostics';
import { tokenize } from 'paseo-plugin-genui/shared/core/lexer';

// Some historic cards called the Markdown reader by its format rather than
// its DSL name. Reuse Text's existing renderer and preserve the original
// source in the inspector and in the transcript. Don't touch quoted text,
// template literals' plain text, comments, or method calls.
export function legacySource(source) {
  if (!source.includes('Markdown') || source.length > LIMITS.sourceChars) return source;
  const diagnostics = new DiagnosticList();
  const tokens = tokenize(source, diagnostics);
  if (diagnostics.hasErrors) return source;
  const positions = [];
  function visit(tokens) {
    for (const [i, token] of tokens.entries()) {
      if (token.t === 'tpl') for (const part of token.parts) visit(part);
      if (token.t !== 'ident' || token.value !== 'Markdown') continue;
      const prev = tokens[i - 1];
      const next = tokens[i + 1];
      if (next?.t === 'punct' && next.value === '(' && !(prev?.t === 'punct' && ['.', '?.'].includes(prev.value)))
        positions.push(token);
    }
  }
  visit(tokens);
  if (!positions.length) return source;
  const lines = source.split('\n');
  for (const { line, column } of positions) {
    const text = lines[line - 1];
    const at = column - 1;
    lines[line - 1] = text.slice(0, at) + 'Text    ' + text.slice(at + 'Markdown'.length);
  }
  return lines.join('\n');
}
