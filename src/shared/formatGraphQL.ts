export type GraphQLTokenType =
  | 'keyword'
  | 'variable'
  | 'directive'
  | 'string'
  | 'number'
  | 'boolean'
  | 'comment'
  | 'punctuation'
  | 'type'
  | 'text';

export interface GraphQLToken {
  type: GraphQLTokenType;
  value: string;
}

const KEYWORDS = new Set([
  'query',
  'mutation',
  'subscription',
  'fragment',
  'on',
  'type',
  'interface',
  'union',
  'enum',
  'input',
  'scalar',
  'schema',
  'extend',
  'directive',
  'implements',
  'repeatable',
]);

const BOOLEANS_AND_NULL = new Set(['true', 'false', 'null']);

/**
 * Lightweight, dependency-free GraphQL pretty-printer.
 * Normalizes spacing and 2-space indentation around selection sets and blocks
 * while preserving strings, block strings, and comments.
 */
export function formatGraphQL(source: string): string {
  if (!source || !source.trim()) return '';

  const rawTokens: Array<{ kind: 'str' | 'comment' | 'punct' | 'word'; value: string }> = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    // Whitespace & commas (commas are insignificant in GraphQL)
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
      i++;
      continue;
    }

    // Comment
    if (ch === '#') {
      const start = i;
      while (i < len && source[i] !== '\n' && source[i] !== '\r') i++;
      rawTokens.push({ kind: 'comment', value: source.slice(start, i) });
      continue;
    }

    // Block string """..."""
    if (ch === '"' && source.slice(i, i + 3) === '"""') {
      const start = i;
      i += 3;
      while (i < len) {
        if (source[i] === '\\' && source.slice(i + 1, i + 4) === '"""') {
          i += 4;
          continue;
        }
        if (source.slice(i, i + 3) === '"""') {
          i += 3;
          break;
        }
        i++;
      }
      rawTokens.push({ kind: 'str', value: source.slice(start, i) });
      continue;
    }

    // Regular string "..."
    if (ch === '"') {
      const start = i;
      i++;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      rawTokens.push({ kind: 'str', value: source.slice(start, i) });
      continue;
    }

    // Spread operator ...
    if (ch === '.' && source.slice(i, i + 3) === '...') {
      rawTokens.push({ kind: 'punct', value: '...' });
      i += 3;
      continue;
    }

    // Single-char punctuation
    if ('{}()[]:!=@$|&'.includes(ch)) {
      rawTokens.push({ kind: 'punct', value: ch });
      i++;
      continue;
    }

    // Word / number / identifier
    const start = i;
    while (
      i < len &&
      !' \t\n\r,{}()[]:!=@$|&"#'.includes(source[i]) &&
      !(source[i] === '.' && source.slice(i, i + 3) === '...')
    ) {
      i++;
    }
    rawTokens.push({ kind: 'word', value: source.slice(start, i) });
  }

  let out = '';
  let indent = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let atLineStart = true;

  const pushIndent = () => {
    out += '  '.repeat(Math.max(0, indent));
    atLineStart = false;
  };

  const newline = () => {
    out = out.replace(/[ \t]+$/, '');
    out += '\n';
    atLineStart = true;
  };

  for (let t = 0; t < rawTokens.length; t++) {
    const tok = rawTokens[t];
    const prev = t > 0 ? rawTokens[t - 1] : null;
    const next = t + 1 < rawTokens.length ? rawTokens[t + 1] : null;

    if (tok.kind === 'comment') {
      if (!atLineStart) newline();
      pushIndent();
      out += tok.value;
      newline();
      continue;
    }

    if (tok.kind === 'punct') {
      switch (tok.value) {
        case '{': {
          if (!atLineStart && !out.endsWith(' ') && !out.endsWith('(') && !out.endsWith('[')) {
            out += ' ';
          } else if (atLineStart) {
            pushIndent();
          }
          out += '{';
          indent++;
          newline();
          break;
        }
        case '}': {
          indent = Math.max(0, indent - 1);
          if (!atLineStart) newline();
          pushIndent();
          out += '}';
          if (indent === 0 && next) {
            newline();
            newline();
          } else if (next && next.value !== ')' && next.value !== ']' && next.value !== '}') {
            newline();
          }
          break;
        }
        case '(': {
          parenDepth++;
          out += '(';
          break;
        }
        case ')': {
          parenDepth = Math.max(0, parenDepth - 1);
          out += ')';
          if (
            parenDepth === 0 &&
            next &&
            next.value !== '{' &&
            next.value !== '@' &&
            next.value !== '}' &&
            next.value !== ')'
          ) {
            newline();
          }
          break;
        }
        case '[': {
          bracketDepth++;
          out += '[';
          break;
        }
        case ']': {
          bracketDepth = Math.max(0, bracketDepth - 1);
          out += ']';
          break;
        }
        case ':': {
          out += ': ';
          break;
        }
        case '!': {
          out += '!';
          break;
        }
        case '=': {
          out += ' = ';
          break;
        }
        case '$': {
          if (atLineStart) pushIndent();
          else if (prev && prev.value !== '(' && prev.value !== '[' && prev.value !== ':' && prev.value !== '=' && !out.endsWith(' ')) {
            out += parenDepth > 0 || bracketDepth > 0 ? ', ' : ' ';
          }
          out += '$';
          break;
        }
        case '@': {
          if (atLineStart) pushIndent();
          else if (!out.endsWith(' ')) out += ' ';
          out += '@';
          break;
        }
        case '...': {
          if (!atLineStart) newline();
          pushIndent();
          out += '...';
          if (next && next.value === 'on') {
            out += ' ';
          }
          break;
        }
        default: {
          if (atLineStart) pushIndent();
          out += tok.value;
        }
      }
      continue;
    }

    // Word or string
    if (atLineStart) {
      pushIndent();
    } else if (prev) {
      const prevVal = prev.value;
      const inArgs = parenDepth > 0 || bracketDepth > 0;
      const needsNoSpace =
        prevVal === '$' ||
        prevVal === '@' ||
        prevVal === '(' ||
        prevVal === '[' ||
        prevVal === '...' ||
        out.endsWith(' ') ||
        out.endsWith(': ') ||
        out.endsWith(' = ');

      if (!needsNoSpace) {
        if (inArgs) {
          // Separate arguments / list items cleanly with comma + space
          if (next && next.value === ':' && prevVal !== '(') {
            out += ', ';
          } else if (prevVal === '!' || prevVal === ']' || prev.kind === 'str' || prev.kind === 'word') {
            out += ', ';
          } else {
            out += ' ';
          }
        } else if (
          // Top-level or selection-set keywords/names stay on same line
          prevVal === 'query' ||
          prevVal === 'mutation' ||
          prevVal === 'subscription' ||
          prevVal === 'fragment' ||
          prevVal === 'on' ||
          tok.value === 'on' ||
          next?.value === ':'
        ) {
          if (next?.value === ':' && prevVal !== 'query' && prevVal !== 'mutation' && prevVal !== 'subscription' && prevVal !== 'fragment' && prevVal !== 'on') {
            // Alias at selection-set level starts on a new line
            newline();
            pushIndent();
          } else {
            out += ' ';
          }
        } else {
          // New field inside a selection set
          newline();
          pushIndent();
        }
      }
    }

    out += tok.value;

    // If we're inside a selection set (indent > 0, not in args) and this is a bare field
    // followed by another field, the next iteration will emit a newline.
  }

  return out.trim();
}

/**
 * Tokenizes a GraphQL string into typed spans for syntax highlighting.
 */
export function tokenizeGraphQL(source: string): GraphQLToken[] {
  const tokens: GraphQLToken[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (/\s/.test(ch)) {
      const start = i;
      while (i < len && /\s/.test(source[i])) i++;
      tokens.push({ type: 'text', value: source.slice(start, i) });
      continue;
    }

    // Comment
    if (ch === '#') {
      const start = i;
      while (i < len && source[i] !== '\n') i++;
      tokens.push({ type: 'comment', value: source.slice(start, i) });
      continue;
    }

    // Block string or regular string
    if (ch === '"') {
      const start = i;
      if (source.slice(i, i + 3) === '"""') {
        i += 3;
        while (i < len) {
          if (source[i] === '\\' && source.slice(i + 1, i + 4) === '"""') {
            i += 4;
            continue;
          }
          if (source.slice(i, i + 3) === '"""') {
            i += 3;
            break;
          }
          i++;
        }
      } else {
        i++;
        while (i < len) {
          if (source[i] === '\\') {
            i += 2;
            continue;
          }
          if (source[i] === '"') {
            i++;
            break;
          }
          i++;
        }
      }
      tokens.push({ type: 'string', value: source.slice(start, i) });
      continue;
    }

    // Variable $foo
    if (ch === '$') {
      const start = i;
      i++;
      while (i < len && /[_0-9A-Za-z]/.test(source[i])) i++;
      tokens.push({ type: 'variable', value: source.slice(start, i) });
      continue;
    }

    // Directive @foo
    if (ch === '@') {
      const start = i;
      i++;
      while (i < len && /[_0-9A-Za-z]/.test(source[i])) i++;
      tokens.push({ type: 'directive', value: source.slice(start, i) });
      continue;
    }

    // Number
    if (ch === '-' || /[0-9]/.test(ch)) {
      const numMatch = source.slice(i).match(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/);
      if (numMatch) {
        tokens.push({ type: 'number', value: numMatch[0] });
        i += numMatch[0].length;
        continue;
      }
    }

    // Spread ...
    if (ch === '.' && source.slice(i, i + 3) === '...') {
      tokens.push({ type: 'punctuation', value: '...' });
      i += 3;
      continue;
    }

    // Punctuation
    if ('{}()[]:!=,|&'.includes(ch)) {
      tokens.push({ type: 'punctuation', value: ch });
      i++;
      continue;
    }

    // Identifier / Keyword / Type
    if (/[_A-Za-z]/.test(ch)) {
      const start = i;
      while (i < len && /[_0-9A-Za-z]/.test(source[i])) i++;
      const word = source.slice(start, i);
      if (KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (BOOLEANS_AND_NULL.has(word)) {
        tokens.push({ type: 'boolean', value: word });
      } else if (/^[A-Z]/.test(word)) {
        tokens.push({ type: 'type', value: word });
      } else {
        tokens.push({ type: 'text', value: word });
      }
      continue;
    }

    // Fallback single char
    tokens.push({ type: 'text', value: ch });
    i++;
  }

  return tokens;
}
