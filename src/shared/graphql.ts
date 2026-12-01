import type { CapturedOperationPayload, GraphQLOperationType } from './types';

export interface RawRequestDescriptor {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyText: string | null;
}

export interface RawResponseDescriptor {
  status: number;
  statusText: string;
  bodyText: string;
  durationMs: number;
  networkError?: string;
}

interface ParsedGqlOperationItem {
  query: string;
  operationName?: string;
  variables?: unknown;
  extensions?: unknown;
  rawPayload: Record<string, unknown>;
  isPersistedQuery: boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tryParseJson(text: string | null | undefined): unknown {
  if (!text || typeof text !== 'string') return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

/**
 * Checks whether a JSON object looks like a GraphQL request payload.
 */
function parseGraphQLPayloadObject(obj: unknown): ParsedGqlOperationItem | null {
  if (!isPlainObject(obj)) return null;

  const hasQueryString = typeof obj.query === 'string' && obj.query.trim().length > 0;
  const extensions = isPlainObject(obj.extensions) ? obj.extensions : undefined;
  const hasPersistedQuery = Boolean(extensions && isPlainObject(extensions.persistedQuery));
  const hasOperationName = typeof obj.operationName === 'string' && obj.operationName.trim().length > 0;

  // Must have a GraphQL query string or a persistedQuery extension.
  // Also accept if operationName + variables exist alongside an empty/missing query (rare APQ).
  if (!hasQueryString && !hasPersistedQuery) {
    return null;
  }

  // Guard against false positives: if there is a `query` field, make sure it looks like GraphQL
  // (or has persistedQuery / operationName / variables alongside it).
  if (hasQueryString && !hasPersistedQuery && !hasOperationName && obj.variables === undefined) {
    const q = (obj.query as string).trim();
    if (!looksLikeGraphQLDocument(q)) {
      return null;
    }
  }

  let variables: unknown = obj.variables;
  if (typeof variables === 'string') {
    const parsedVars = tryParseJson(variables);
    if (parsedVars !== undefined) {
      variables = parsedVars;
    }
  }

  return {
    query: hasQueryString ? (obj.query as string) : '',
    operationName: hasOperationName ? (obj.operationName as string).trim() : undefined,
    variables: variables ?? null,
    extensions,
    rawPayload: obj,
    isPersistedQuery: hasPersistedQuery,
  };
}

/**
 * Heuristic to check if a raw string looks like a GraphQL document
 * (avoids false positives on REST search endpoints like `{ "query": "shoes" }`).
 */
export function looksLikeGraphQLDocument(text: string): boolean {
  const cleaned = stripGraphQLComments(text).trim();
  if (!cleaned) return false;
  if (/^(query|mutation|subscription|fragment)\b/.test(cleaned) && cleaned.includes('{')) {
    return true;
  }
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
    // Shorthand query `{ viewer { id } }` (not JSON object with `"key":`)
    if (!/^\{\s*"[^"]+"\s*:/.test(cleaned)) {
      return true;
    }
  }
  return false;
}

export function stripGraphQLComments(query: string): string {
  return query.replace(/#[^\n\r]*/g, '');
}

/**
 * Extracts operationType and fallback operationName from a GraphQL query string.
 */
export function extractOperationMeta(
  query: string,
  explicitOperationName?: string,
  isPersistedQuery = false
): { operationType: GraphQLOperationType; operationName: string } {
  const cleaned = stripGraphQLComments(query).trim();
  let operationType: GraphQLOperationType = 'unknown';
  let extractedName: string | undefined;

  if (cleaned) {
    const headerMatch = cleaned.match(/^(query|mutation|subscription)\b(?:\s+([_A-Za-z][_0-9A-Za-z]*))?/);
    if (headerMatch) {
      operationType = headerMatch[1] as GraphQLOperationType;
      extractedName = headerMatch[2];
    } else if (cleaned.startsWith('{')) {
      operationType = 'query';
    }

    // If still unnamed, try to extract the first root selection field name
    if (!extractedName && !explicitOperationName) {
      const braceIdx = cleaned.indexOf('{');
      if (braceIdx !== -1) {
        const afterBrace = cleaned.slice(braceIdx + 1).trim();
        // Match optional alias `alias: fieldName` or direct `fieldName`
        const fieldMatch = afterBrace.match(/^(?:[_A-Za-z][_0-9A-Za-z]*\s*:\s*)?([_A-Za-z][_0-9A-Za-z]*)/);
        if (fieldMatch && fieldMatch[1] !== '...') {
          extractedName = fieldMatch[1];
        }
      }
    }
  } else if (isPersistedQuery) {
    operationType = 'query';
  }

  const operationName = explicitOperationName?.trim() || extractedName || (isPersistedQuery ? 'PersistedQuery' : 'Anonymous');
  return { operationType, operationName };
}

/**
 * Parses GraphQL operations from either a GET URL's query params or a POST/PUT JSON body
 * (including batched arrays).
 */
export function detectGraphQLRequest(req: RawRequestDescriptor): {
  items: ParsedGqlOperationItem[];
  isBatched: boolean;
} | null {
  const method = (req.method || 'GET').toUpperCase();

  // 1. Check JSON body for POST/PUT/PATCH
  if (req.bodyText && method !== 'GET' && method !== 'HEAD') {
    const parsedBody = tryParseJson(req.bodyText);

    if (Array.isArray(parsedBody) && parsedBody.length > 0) {
      const items = parsedBody.map(parseGraphQLPayloadObject).filter((x): x is ParsedGqlOperationItem => x !== null);
      if (items.length > 0 && items.length === parsedBody.length) {
        return { items, isBatched: true };
      }
    }

    const single = parseGraphQLPayloadObject(parsedBody);
    if (single) {
      return { items: [single], isBatched: false };
    }
  }

  // 2. Check GET query string parameters (GraphQL over GET / Apollo APQ)
  if (method === 'GET') {
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      const queryParam = parsedUrl.searchParams.get('query');
      const opNameParam = parsedUrl.searchParams.get('operationName');
      const varsParam = parsedUrl.searchParams.get('variables');
      const extParam = parsedUrl.searchParams.get('extensions');

      if (queryParam || extParam) {
        const payloadObj: Record<string, unknown> = {};
        if (queryParam) payloadObj.query = queryParam;
        if (opNameParam) payloadObj.operationName = opNameParam;
        if (varsParam) payloadObj.variables = tryParseJson(varsParam) ?? varsParam;
        if (extParam) payloadObj.extensions = tryParseJson(extParam) ?? extParam;

        const single = parseGraphQLPayloadObject(payloadObj);
        if (single) {
          return { items: [single], isBatched: false };
        }
      }
    } catch {
      // Invalid URL, ignore
    }
  }

  return null;
}

function extractGraphQLErrors(body: unknown): Array<{ message?: string; [key: string]: unknown }> | undefined {
  if (!isPlainObject(body)) return undefined;
  if (Array.isArray(body.errors) && body.errors.length > 0) {
    return body.errors as Array<{ message?: string; [key: string]: unknown }>;
  }
  return undefined;
}

function utf8ByteLength(str: string): number {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length;
  }
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Combines a detected GraphQL request with its HTTP response into one or more
 * normalized CapturedOperationPayload entries.
 */
export function buildCapturedEntries(
  req: RawRequestDescriptor,
  res: RawResponseDescriptor,
  timestamp = Date.now()
): CapturedOperationPayload[] | null {
  const detected = detectGraphQLRequest(req);
  if (!detected) return null;

  const parsedResponse = tryParseJson(res.bodyText);
  const totalBytes = utf8ByteLength(res.bodyText || '');

  return detected.items.map((item, idx) => {
    const { operationType, operationName } = extractOperationMeta(
      item.query,
      item.operationName,
      item.isPersistedQuery
    );

    let entryResponse: unknown = parsedResponse !== undefined ? parsedResponse : res.bodyText;
    let entryBytes = totalBytes;

    if (detected.isBatched && Array.isArray(parsedResponse) && idx < parsedResponse.length) {
      entryResponse = parsedResponse[idx];
      try {
        entryBytes = utf8ByteLength(JSON.stringify(entryResponse));
      } catch {
        entryBytes = totalBytes;
      }
    }

    const graphQLErrors = extractGraphQLErrors(entryResponse);
    const hasGraphQLErrors = Boolean(graphQLErrors && graphQLErrors.length > 0);

    return {
      id: generateId(),
      timestamp,
      url: req.url,
      method: (req.method || 'POST').toUpperCase(),
      requestHeaders: req.headers,
      operationName,
      operationType,
      query: item.query,
      variables: item.variables ?? null,
      extensions: item.extensions,
      requestPayload: item.rawPayload,
      isPersistedQuery: item.isPersistedQuery,
      isBatched: detected.isBatched,
      batchIndex: detected.isBatched ? idx : undefined,
      batchSize: detected.isBatched ? detected.items.length : undefined,
      status: res.status,
      statusText: res.statusText,
      durationMs: Math.max(0, Math.round(res.durationMs)),
      responseSizeBytes: entryBytes,
      responseBody: entryResponse,
      responseRawText: parsedResponse === undefined ? res.bodyText : undefined,
      hasGraphQLErrors,
      graphQLErrors,
      networkError: res.networkError,
    };
  });
}
