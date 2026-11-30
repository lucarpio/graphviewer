import { describe, expect, it } from 'vitest';
import { formatGraphQL, tokenizeGraphQL } from '../formatGraphQL';

describe('formatGraphQL & tokenizeGraphQL', () => {
  it('formats a minified GraphQL query with clean indentation', () => {
    const minified =
      'query GetProfile($id:ID!,$withPosts:Boolean=true){user(id:$id){id name email posts@include(if:$withPosts){id title}}}';
    const formatted = formatGraphQL(minified);

    expect(formatted).toContain('query GetProfile($id: ID!, $withPosts: Boolean = true) {');
    expect(formatted).toContain('  user(id: $id) {');
    expect(formatted).toContain('    id');
    expect(formatted).toContain('    name');
    expect(formatted).toContain('    posts @include(if: $withPosts) {');
  });

  it('tokenizes keywords, variables, directives, strings, and types', () => {
    const tokens = tokenizeGraphQL('query GetUser($id: ID!) { user(name: "Ada") @cache { id } }');
    expect(tokens.some((t) => t.type === 'keyword' && t.value === 'query')).toBe(true);
    expect(tokens.some((t) => t.type === 'variable' && t.value === '$id')).toBe(true);
    expect(tokens.some((t) => t.type === 'type' && t.value === 'ID')).toBe(true);
    expect(tokens.some((t) => t.type === 'string' && t.value === '"Ada"')).toBe(true);
    expect(tokens.some((t) => t.type === 'directive' && t.value === '@cache')).toBe(true);
  });
});
