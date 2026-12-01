import { describe, expect, it } from 'vitest';
import { buildCapturedEntries, detectGraphQLRequest, extractOperationMeta } from '../graphql';
import { buildCurlCommand } from '../curl';

describe('GraphQL detection & parsing', () => {
  it('detects standard POST GraphQL query', () => {
    const entries = buildCapturedEntries(
      {
        url: 'https://api.example.com/graphql',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        bodyText: JSON.stringify({
          operationName: 'GetUser',
          query: 'query GetUser($id: ID!) { user(id: $id) { id name } }',
          variables: { id: '42' },
        }),
      },
      {
        status: 200,
        statusText: 'OK',
        bodyText: JSON.stringify({ data: { user: { id: '42', name: 'Ada' } } }),
        durationMs: 85.4,
      },
      1700000000000
    );

    expect(entries).toHaveLength(1);
    expect(entries![0].operationName).toBe('GetUser');
    expect(entries![0].operationType).toBe('query');
    expect(entries![0].variables).toEqual({ id: '42' });
    expect(entries![0].requestPayload).toEqual({
      operationName: 'GetUser',
      query: 'query GetUser($id: ID!) { user(id: $id) { id name } }',
      variables: { id: '42' },
    });
    expect(entries![0].hasGraphQLErrors).toBe(false);
    expect(entries![0].durationMs).toBe(85);
  });

  it('ignores non-GraphQL REST JSON payloads with a plain query string', () => {
    const detected = detectGraphQLRequest({
      url: 'https://api.example.com/search',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      bodyText: JSON.stringify({ query: 'running shoes' }),
    });
    expect(detected).toBeNull();
  });

  it('splits batched GraphQL arrays and aligns responses', () => {
    const entries = buildCapturedEntries(
      {
        url: 'https://api.example.com/gql',
        method: 'POST',
        headers: {},
        bodyText: JSON.stringify([
          { query: 'query Me { me { id } }' },
          { query: 'mutation UpdateName { updateName(name: "Bob") { ok } }' },
        ]),
      },
      {
        status: 200,
        statusText: 'OK',
        bodyText: JSON.stringify([
          { data: { me: { id: '1' } } },
          { data: null, errors: [{ message: 'Unauthorized' }] },
        ]),
        durationMs: 120,
      }
    );

    expect(entries).toHaveLength(2);
    expect(entries![0].isBatched).toBe(true);
    expect(entries![0].batchIndex).toBe(0);
    expect(entries![0].batchSize).toBe(2);
    expect(entries![0].operationName).toBe('Me');
    expect(entries![0].requestPayload).toEqual({ query: 'query Me { me { id } }' });
    expect(entries![0].hasGraphQLErrors).toBe(false);

    expect(entries![1].operationType).toBe('mutation');
    expect(entries![1].operationName).toBe('UpdateName');
    expect(entries![1].requestPayload).toEqual({
      query: 'mutation UpdateName { updateName(name: "Bob") { ok } }',
    });
    expect(entries![1].hasGraphQLErrors).toBe(true);
    expect(entries![1].graphQLErrors?.[0].message).toBe('Unauthorized');
  });

  it('detects GraphQL over GET including persisted queries (APQ)', () => {
    const url =
      'https://api.example.com/graphql?operationName=FeedQuery&variables=%7B%22limit%22%3A10%7D&extensions=%7B%22persistedQuery%22%3A%7B%22version%22%3A1%2C%22sha256Hash%22%3A%22abc123%22%7D%7D';
    const entries = buildCapturedEntries(
      {
        url,
        method: 'GET',
        headers: {},
        bodyText: null,
      },
      {
        status: 200,
        statusText: 'OK',
        bodyText: JSON.stringify({ data: { feed: [] } }),
        durationMs: 42,
      }
    );

    expect(entries).toHaveLength(1);
    expect(entries![0].isPersistedQuery).toBe(true);
    expect(entries![0].operationName).toBe('FeedQuery');
    expect(entries![0].variables).toEqual({ limit: 10 });
    expect(entries![0].requestPayload).toEqual({
      operationName: 'FeedQuery',
      variables: { limit: 10 },
      extensions: { persistedQuery: { version: 1, sha256Hash: 'abc123' } },
    });
  });

  it('extracts root field name for shorthand anonymous queries', () => {
    expect(extractOperationMeta('{ viewer { id email } }')).toEqual({
      operationType: 'query',
      operationName: 'viewer',
    });
  });

  it('builds a valid cURL command', () => {
    const entries = buildCapturedEntries(
      {
        url: 'https://api.example.com/graphql',
        method: 'POST',
        headers: { authorization: 'Bearer tok123' },
        bodyText: JSON.stringify({
          operationName: 'Ping',
          query: 'query Ping { ping }',
          variables: { x: 1 },
        }),
      },
      {
        status: 200,
        statusText: 'OK',
        bodyText: '{"data":{"ping":"pong"}}',
        durationMs: 12,
      }
    );

    const curl = buildCurlCommand({ ...entries![0], tabId: 1 });
    expect(curl).toContain("curl 'https://api.example.com/graphql'");
    expect(curl).toContain('-X POST');
    expect(curl).toContain("-H 'authorization: Bearer tok123'");
    expect(curl).toContain('--data-raw');
  });
});
