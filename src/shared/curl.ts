import type { GraphQLOperationEntry } from './types';

function escapeSingleQuotes(str: string): string {
  return str.replace(/'/g, `'\\''`);
}

/**
 * Generates a copy-pasteable cURL command for a captured GraphQL operation.
 */
export function buildCurlCommand(entry: GraphQLOperationEntry): string {
  const parts: string[] = [`curl '${escapeSingleQuotes(entry.url)}'`];

  if (entry.method && entry.method !== 'GET') {
    parts.push(`-X ${entry.method}`);
  }

  const headers = { ...entry.requestHeaders };
  const hasContentType = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');
  if (!hasContentType && entry.method !== 'GET') {
    headers['content-type'] = 'application/json';
  }

  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === 'content-length' || lower === 'host') continue;
    parts.push(`-H '${escapeSingleQuotes(`${key}: ${value}`)}'`);
  }

  if (entry.method !== 'GET') {
    const payload: Record<string, unknown> = {};
    if (entry.operationName && entry.operationName !== 'Anonymous' && entry.operationName !== 'PersistedQuery') {
      payload.operationName = entry.operationName;
    }
    if (entry.query) {
      payload.query = entry.query;
    }
    if (entry.variables !== null && entry.variables !== undefined) {
      payload.variables = entry.variables;
    }
    if (entry.extensions !== undefined) {
      payload.extensions = entry.extensions;
    }
    parts.push(`--data-raw '${escapeSingleQuotes(JSON.stringify(payload))}'`);
  }

  return parts.join(' \\\n  ');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}
