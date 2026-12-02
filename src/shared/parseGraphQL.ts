export interface GraphQLVariableDef {
  name: string;
  type: string;
  defaultValue?: string;
}

export interface GraphQLArgument {
  name: string;
  value: string;
}

export interface GraphQLSelectionNode {
  kind: 'field' | 'inlineFragment' | 'fragmentSpread';
  name: string;
  alias?: string;
  arguments: GraphQLArgument[];
  directives: string[];
  selections: GraphQLSelectionNode[];
}

export interface GraphQLDefinitionNode {
  kind: 'operation' | 'fragment';
  operationType?: 'query' | 'mutation' | 'subscription';
  name?: string;
  typeCondition?: string;
  variables: GraphQLVariableDef[];
  directives: string[];
  selections: GraphQLSelectionNode[];
}

export interface ParsedGraphQLDocument {
  definitions: GraphQLDefinitionNode[];
}

interface LexToken {
  kind: 'name' | 'string' | 'punct';
  value: string;
}

function lexGraphQL(source: string): LexToken[] {
  const tokens: LexToken[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    // Whitespace & commas
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',') {
      i++;
      continue;
    }

    // Comments
    if (ch === '#') {
      while (i < len && source[i] !== '\n' && source[i] !== '\r') i++;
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
      tokens.push({ kind: 'string', value: source.slice(start, i) });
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
      tokens.push({ kind: 'string', value: source.slice(start, i) });
      continue;
    }

    // Spread ...
    if (ch === '.' && source.slice(i, i + 3) === '...') {
      tokens.push({ kind: 'punct', value: '...' });
      i += 3;
      continue;
    }

    // Punctuation
    if ('{}()[]:!=@$|&'.includes(ch)) {
      tokens.push({ kind: 'punct', value: ch });
      i++;
      continue;
    }

    // Name / number / identifier
    const start = i;
    while (
      i < len &&
      !' \t\n\r,{}()[]:!=@$|&"#'.includes(source[i]) &&
      !(source[i] === '.' && source.slice(i, i + 3) === '...')
    ) {
      i++;
    }
    tokens.push({ kind: 'name', value: source.slice(start, i) });
  }

  return tokens;
}

class GraphQLParser {
  private tokens: LexToken[];
  private pos = 0;

  constructor(tokens: LexToken[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): LexToken | undefined {
    return this.tokens[this.pos + offset];
  }

  private next(): LexToken | undefined {
    return this.tokens[this.pos++];
  }

  private isPunct(val: string, offset = 0): boolean {
    const tok = this.peek(offset);
    return tok?.kind === 'punct' && tok.value === val;
  }

  private consumePunct(val: string): boolean {
    if (this.isPunct(val)) {
      this.pos++;
      return true;
    }
    return false;
  }

  parseDocument(): ParsedGraphQLDocument {
    const definitions: GraphQLDefinitionNode[] = [];
    while (this.pos < this.tokens.length) {
      const prevPos = this.pos;
      const def = this.parseDefinition();
      if (def) {
        definitions.push(def);
      } else if (this.pos === prevPos) {
        // Guard against infinite loops on unexpected tokens
        this.pos++;
      }
    }
    return { definitions };
  }

  private parseDefinition(): GraphQLDefinitionNode | null {
    const tok = this.peek();
    if (!tok) return null;

    // Shorthand query: { ... }
    if (this.isPunct('{')) {
      return {
        kind: 'operation',
        operationType: 'query',
        variables: [],
        directives: [],
        selections: this.parseSelectionSet(),
      };
    }

    if (tok.kind === 'name' && (tok.value === 'query' || tok.value === 'mutation' || tok.value === 'subscription')) {
      const opType = tok.value;
      this.next();

      let name: string | undefined;
      if (this.peek()?.kind === 'name') {
        name = this.next()!.value;
      }

      const variables = this.isPunct('(') ? this.parseVariableDefs() : [];
      const directives = this.parseDirectives();
      const selections = this.isPunct('{') ? this.parseSelectionSet() : [];

      return {
        kind: 'operation',
        operationType: opType,
        name,
        variables,
        directives,
        selections,
      };
    }

    if (tok.kind === 'name' && tok.value === 'fragment') {
      this.next();
      const name = this.peek()?.kind === 'name' ? this.next()!.value : undefined;
      let typeCondition: string | undefined;
      if (this.peek()?.kind === 'name' && this.peek()!.value === 'on') {
        this.next();
        if (this.peek()?.kind === 'name') {
          typeCondition = this.next()!.value;
        }
      }
      const directives = this.parseDirectives();
      const selections = this.isPunct('{') ? this.parseSelectionSet() : [];

      return {
        kind: 'fragment',
        name,
        typeCondition,
        variables: [],
        directives,
        selections,
      };
    }

    return null;
  }

  private parseVariableDefs(): GraphQLVariableDef[] {
    const defs: GraphQLVariableDef[] = [];
    if (!this.consumePunct('(')) return defs;

    while (this.pos < this.tokens.length && !this.isPunct(')')) {
      const prevPos = this.pos;
      if (!this.consumePunct('$')) {
        this.pos++;
        continue;
      }
      const nameTok = this.peek();
      const name = nameTok?.kind === 'name' ? `$${this.next()!.value}` : '$';
      this.consumePunct(':');
      const type = this.parseTypeRef();
      let defaultValue: string | undefined;
      if (this.consumePunct('=')) {
        defaultValue = this.parseValueText();
      }
      // Skip any variable directives
      this.parseDirectives();

      defs.push({ name, type, defaultValue });
      if (this.pos === prevPos) this.pos++;
    }

    this.consumePunct(')');
    return defs;
  }

  private parseTypeRef(): string {
    if (this.consumePunct('[')) {
      const inner = this.parseTypeRef();
      this.consumePunct(']');
      const nonNull = this.consumePunct('!') ? '!' : '';
      return `[${inner}]${nonNull}`;
    }
    const base = this.peek()?.kind === 'name' ? this.next()!.value : '';
    const nonNull = this.consumePunct('!') ? '!' : '';
    return `${base}${nonNull}`;
  }

  private parseValueText(): string {
    const tok = this.peek();
    if (!tok) return '';

    if (this.consumePunct('$')) {
      const name = this.peek()?.kind === 'name' ? this.next()!.value : '';
      return `$${name}`;
    }

    if (this.consumePunct('[')) {
      const items: string[] = [];
      while (this.pos < this.tokens.length && !this.isPunct(']')) {
        const prevPos = this.pos;
        items.push(this.parseValueText());
        if (this.pos === prevPos) this.pos++;
      }
      this.consumePunct(']');
      return `[${items.join(', ')}]`;
    }

    if (this.consumePunct('{')) {
      const pairs: string[] = [];
      while (this.pos < this.tokens.length && !this.isPunct('}')) {
        const prevPos = this.pos;
        const key = this.peek()?.kind === 'name' ? this.next()!.value : '';
        this.consumePunct(':');
        const val = this.parseValueText();
        pairs.push(`${key}: ${val}`);
        if (this.pos === prevPos) this.pos++;
      }
      this.consumePunct('}');
      return `{ ${pairs.join(', ')} }`;
    }

    this.next();
    return tok.value;
  }

  private parseArguments(): GraphQLArgument[] {
    const args: GraphQLArgument[] = [];
    if (!this.consumePunct('(')) return args;

    while (this.pos < this.tokens.length && !this.isPunct(')')) {
      const prevPos = this.pos;
      const nameTok = this.peek();
      if (nameTok?.kind === 'name') {
        const name = this.next()!.value;
        this.consumePunct(':');
        const value = this.parseValueText();
        args.push({ name, value });
      }
      if (this.pos === prevPos) this.pos++;
    }

    this.consumePunct(')');
    return args;
  }

  private parseDirectives(): string[] {
    const directives: string[] = [];
    while (this.isPunct('@')) {
      this.next();
      const name = this.peek()?.kind === 'name' ? this.next()!.value : '';
      if (this.isPunct('(')) {
        const args = this.parseArguments();
        const argText = args.map((a) => `${a.name}: ${a.value}`).join(', ');
        directives.push(`@${name}(${argText})`);
      } else {
        directives.push(`@${name}`);
      }
    }
    return directives;
  }

  private parseSelectionSet(): GraphQLSelectionNode[] {
    const selections: GraphQLSelectionNode[] = [];
    if (!this.consumePunct('{')) return selections;

    while (this.pos < this.tokens.length && !this.isPunct('}')) {
      const prevPos = this.pos;

      if (this.consumePunct('...')) {
        // Inline fragment or fragment spread
        const nextTok = this.peek();
        if (nextTok?.kind === 'name' && nextTok.value === 'on') {
          this.next();
          const typeName = this.peek()?.kind === 'name' ? this.next()!.value : '';
          const directives = this.parseDirectives();
          const childSelections = this.isPunct('{') ? this.parseSelectionSet() : [];
          selections.push({
            kind: 'inlineFragment',
            name: typeName,
            arguments: [],
            directives,
            selections: childSelections,
          });
        } else if (this.isPunct('{') || this.isPunct('@')) {
          const directives = this.parseDirectives();
          const childSelections = this.isPunct('{') ? this.parseSelectionSet() : [];
          selections.push({
            kind: 'inlineFragment',
            name: '',
            arguments: [],
            directives,
            selections: childSelections,
          });
        } else if (nextTok?.kind === 'name') {
          const fragName = this.next()!.value;
          const directives = this.parseDirectives();
          selections.push({
            kind: 'fragmentSpread',
            name: fragName,
            arguments: [],
            directives,
            selections: [],
          });
        }
      } else if (this.peek()?.kind === 'name') {
        const first = this.next()!.value;
        let alias: string | undefined;
        let name = first;

        if (this.consumePunct(':')) {
          alias = first;
          name = this.peek()?.kind === 'name' ? this.next()!.value : first;
        }

        const args = this.isPunct('(') ? this.parseArguments() : [];
        const directives = this.parseDirectives();
        const childSelections = this.isPunct('{') ? this.parseSelectionSet() : [];

        selections.push({
          kind: 'field',
          name,
          alias,
          arguments: args,
          directives,
          selections: childSelections,
        });
      }

      if (this.pos === prevPos) this.pos++;
    }

    this.consumePunct('}');
    return selections;
  }
}

/**
 * Parses a GraphQL query/mutation/subscription document into a lightweight
 * collapsible tree structure for visual inspection.
 */
export function parseGraphQLDocument(source: string): ParsedGraphQLDocument | null {
  if (!source || !source.trim()) return null;
  const tokens = lexGraphQL(source);
  if (tokens.length === 0) return null;

  const parser = new GraphQLParser(tokens);
  const doc = parser.parseDocument();
  return doc.definitions.length > 0 ? doc : null;
}

export function getVisibleSelections(
  selections: GraphQLSelectionNode[],
  hideTypename: boolean
): GraphQLSelectionNode[] {
  if (!hideTypename) return selections;
  return selections.filter((node) => !(node.kind === 'field' && node.name === '__typename'));
}

export function selectionMatchesSearch(
  node: GraphQLSelectionNode,
  queryLower: string,
  hideTypename: boolean
): boolean {
  if (!queryLower) return true;
  if (hideTypename && node.kind === 'field' && node.name === '__typename') return false;

  if (node.name.toLowerCase().includes(queryLower)) return true;
  if (node.alias && node.alias.toLowerCase().includes(queryLower)) return true;
  if (
    node.arguments.some(
      (a) =>
        a.name.toLowerCase().includes(queryLower) || a.value.toLowerCase().includes(queryLower)
    )
  ) {
    return true;
  }
  if (node.directives.some((d) => d.toLowerCase().includes(queryLower))) return true;

  return node.selections.some((child) => selectionMatchesSearch(child, queryLower, hideTypename));
}
