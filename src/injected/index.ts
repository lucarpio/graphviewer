import { buildCapturedEntries, detectGraphQLRequest } from '../shared/graphql';
import { WINDOW_MESSAGE_SOURCE, type WindowCapturedMessage } from '../shared/types';

declare global {
  interface Window {
    __GRAPHVIEWER_INJECTED__?: boolean;
  }
}

(function initGraphViewerInterceptor() {
  if (typeof window === 'undefined' || window.__GRAPHVIEWER_INJECTED__) {
    return;
  }
  window.__GRAPHVIEWER_INJECTED__ = true;

  function resolveUrl(input: string | URL): string {
    try {
      return new URL(String(input), window.location.href).href;
    } catch {
      return String(input);
    }
  }

  function normalizeHeaders(headersInit?: HeadersInit): Record<string, string> {
    const result: Record<string, string> = {};
    if (!headersInit) return result;
    try {
      if (headersInit instanceof Headers) {
        headersInit.forEach((value, key) => {
          result[key] = value;
        });
      } else if (Array.isArray(headersInit)) {
        for (const [key, value] of headersInit) {
          result[key] = value;
        }
      } else {
        for (const [key, value] of Object.entries(headersInit)) {
          if (value !== undefined) result[key] = String(value);
        }
      }
    } catch {
      // Ignore malformed headers
    }
    return result;
  }

  function extractSyncBodyText(body: unknown): string | null {
    if (body === null || body === undefined) return null;
    if (typeof body === 'string') return body;
    if (body instanceof URLSearchParams) return body.toString();
    return null;
  }

  function emitEntries(entries: ReturnType<typeof buildCapturedEntries>) {
    if (!entries || entries.length === 0) return;
    const message: WindowCapturedMessage = {
      source: WINDOW_MESSAGE_SOURCE,
      type: 'GQL_CAPTURED',
      entries,
    };
    try {
      window.postMessage(message, '*');
    } catch {
      // Ignore postMessage failures on detached frames
    }
  }

  // --- 1. Intercept window.fetch ---
  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = async function patchedFetch(
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> {
      const startTime = performance.now();
      const timestamp = Date.now();

      let url = '';
      let method = 'GET';
      let headers: Record<string, string> = {};
      let bodyText: string | null = null;

      try {
        if (input instanceof Request) {
          url = resolveUrl(input.url);
          method = (init?.method || input.method || 'GET').toUpperCase();
          headers = {
            ...normalizeHeaders(input.headers),
            ...normalizeHeaders(init?.headers),
          };
          if (init?.body !== undefined) {
            bodyText = extractSyncBodyText(init.body);
          } else if (method !== 'GET' && method !== 'HEAD') {
            try {
              bodyText = await input.clone().text();
            } catch {
              bodyText = null;
            }
          }
        } else {
          url = resolveUrl(input);
          method = (init?.method || 'GET').toUpperCase();
          headers = normalizeHeaders(init?.headers);
          bodyText = extractSyncBodyText(init?.body);
        }
      } catch {
        return originalFetch.apply(this, [input, init]);
      }

      const rawReq = { url, method, headers, bodyText };
      const isGql = detectGraphQLRequest(rawReq) !== null;

      if (!isGql) {
        return originalFetch.apply(this, [input, init]);
      }

      try {
        const response = await originalFetch.apply(this, [input, init]);
        const durationMs = performance.now() - startTime;

        // Clone and read response body asynchronously without blocking caller
        const cloned = response.clone();
        cloned
          .text()
          .then((resText) => {
            const entries = buildCapturedEntries(
              rawReq,
              {
                status: response.status,
                statusText: response.statusText,
                bodyText: resText,
                durationMs,
              },
              timestamp
            );
            emitEntries(entries);
          })
          .catch(() => {
            const entries = buildCapturedEntries(
              rawReq,
              {
                status: response.status,
                statusText: response.statusText,
                bodyText: '',
                durationMs,
              },
              timestamp
            );
            emitEntries(entries);
          });

        return response;
      } catch (err) {
        const durationMs = performance.now() - startTime;
        const entries = buildCapturedEntries(
          rawReq,
          {
            status: 0,
            statusText: 'Network Error',
            bodyText: '',
            durationMs,
            networkError: err instanceof Error ? err.message : String(err),
          },
          timestamp
        );
        emitEntries(entries);
        throw err;
      }
    };
  }

  // --- 2. Intercept XMLHttpRequest ---
  interface TrackedXHR extends XMLHttpRequest {
    __gv_method?: string;
    __gv_url?: string;
    __gv_headers?: Record<string, string>;
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function patchedOpen(
    this: TrackedXHR,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ) {
    this.__gv_method = (method || 'GET').toUpperCase();
    this.__gv_url = resolveUrl(url);
    this.__gv_headers = {};
    return origOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
  };

  XMLHttpRequest.prototype.setRequestHeader = function patchedSetRequestHeader(
    this: TrackedXHR,
    name: string,
    value: string
  ) {
    if (this.__gv_headers) {
      this.__gv_headers[name] = value;
    }
    return origSetHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function patchedSend(
    this: TrackedXHR,
    body?: Document | XMLHttpRequestBodyInit | null
  ) {
    const rawReq = {
      url: this.__gv_url || '',
      method: this.__gv_method || 'GET',
      headers: { ...(this.__gv_headers || {}) },
      bodyText: extractSyncBodyText(body),
    };

    if (rawReq.url && detectGraphQLRequest(rawReq) !== null) {
      const startTime = performance.now();
      const timestamp = Date.now();
      let handled = false;

      const finalize = (networkError?: string) => {
        if (handled) return;
        handled = true;
        const durationMs = performance.now() - startTime;
        let responseText = '';
        try {
          if (this.responseType === '' || this.responseType === 'text') {
            responseText = this.responseText || '';
          } else if (this.responseType === 'json' && this.response !== undefined) {
            responseText = JSON.stringify(this.response);
          }
        } catch {
          responseText = '';
        }

        const entries = buildCapturedEntries(
          rawReq,
          {
            status: this.status,
            statusText: this.statusText || (networkError ? 'Network Error' : ''),
            bodyText: responseText,
            durationMs,
            networkError,
          },
          timestamp
        );
        emitEntries(entries);
      };

      this.addEventListener('load', () => finalize());
      this.addEventListener('error', () => finalize('XMLHttpRequest network error'));
      this.addEventListener('timeout', () => finalize('XMLHttpRequest timeout'));
      this.addEventListener('abort', () => finalize('XMLHttpRequest aborted'));
    }

    return origSend.call(this, body ?? null);
  };
})();
