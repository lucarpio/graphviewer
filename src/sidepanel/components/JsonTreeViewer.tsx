import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Search, X } from 'lucide-react';

interface JsonTreeViewerProps {
  data: unknown;
  emptyMessage?: string;
}

function isObjectOrArray(val: unknown): val is Record<string, unknown> | unknown[] {
  return typeof val === 'object' && val !== null;
}

function highlightText(text: string, query: string) {
  if (!query) return text;
  const lower = text.toLowerCase();
  const qLower = query.toLowerCase();
  const parts: Array<string | { match: string; idx: number }> = [];
  let cursor = 0;
  let matchIdx = lower.indexOf(qLower, cursor);

  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push({ match: text.slice(matchIdx, matchIdx + query.length), idx: matchIdx });
    cursor = matchIdx + query.length;
    matchIdx = lower.indexOf(qLower, cursor);
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return parts.map((part, i) =>
    typeof part === 'string' ? (
      <span key={i}>{part}</span>
    ) : (
      <mark key={i} className="json-match">
        {part.match}
      </mark>
    )
  );
}

function subtreeMatches(key: string | undefined, value: unknown, queryLower: string): boolean {
  if (!queryLower) return false;
  if (key !== undefined && key.toLowerCase().includes(queryLower)) return true;

  if (value === null) return 'null'.includes(queryLower);
  if (typeof value === 'string') return value.toLowerCase().includes(queryLower);
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).toLowerCase().includes(queryLower);
  }
  if (Array.isArray(value)) {
    return value.some((item, idx) => subtreeMatches(String(idx), item, queryLower));
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(([k, v]) =>
      subtreeMatches(k, v, queryLower)
    );
  }
  return false;
}

function countMatches(key: string | undefined, value: unknown, queryLower: string): number {
  if (!queryLower) return 0;
  let count = 0;
  if (key !== undefined && key.toLowerCase().includes(queryLower)) {
    count++;
  }
  if (value === null) {
    if ('null'.includes(queryLower)) count++;
  } else if (typeof value === 'string') {
    if (value.toLowerCase().includes(queryLower)) count++;
  } else if (typeof value === 'number' || typeof value === 'boolean') {
    if (String(value).toLowerCase().includes(queryLower)) count++;
  } else if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      count += countMatches(undefined, value[i], queryLower);
    }
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      count += countMatches(k, v, queryLower);
    }
  }
  return count;
}

interface JsonNodeProps {
  nodeKey?: string;
  value: unknown;
  depth: number;
  searchQuery: string;
  expandSignal: { mode: 'default' | 'expand' | 'collapse'; version: number };
}

function JsonNode({ nodeKey, value, depth, searchQuery, expandSignal }: JsonNodeProps) {
  const queryLower = searchQuery.trim().toLowerCase();
  const hasDescendantMatch = useMemo(
    () => (queryLower ? subtreeMatches(nodeKey, value, queryLower) : false),
    [nodeKey, value, queryLower]
  );

  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const [lastSignalVersion, setLastSignalVersion] = useState(expandSignal.version);

  if (lastSignalVersion !== expandSignal.version) {
    setLastSignalVersion(expandSignal.version);
    setManualOpen(null);
  }

  const defaultOpen =
    expandSignal.mode === 'expand'
      ? true
      : expandSignal.mode === 'collapse'
        ? depth === 0
        : depth < 2;

  const isOpen = manualOpen !== null ? manualOpen : queryLower && hasDescendantMatch ? true : defaultOpen;

  const renderKey = () =>
    nodeKey !== undefined ? (
      <>
        <span className="json-key">"{highlightText(nodeKey, searchQuery.trim())}"</span>
        <span className="json-punct">: </span>
      </>
    ) : null;

  if (!isObjectOrArray(value)) {
    let valEl: React.ReactNode;
    if (value === null) {
      valEl = <span className="json-null">{highlightText('null', searchQuery.trim())}</span>;
    } else if (typeof value === 'string') {
      valEl = <span className="json-string">"{highlightText(value, searchQuery.trim())}"</span>;
    } else if (typeof value === 'number') {
      valEl = <span className="json-number">{highlightText(String(value), searchQuery.trim())}</span>;
    } else if (typeof value === 'boolean') {
      valEl = <span className="json-boolean">{highlightText(String(value), searchQuery.trim())}</span>;
    } else {
      valEl = <span className="json-null">{String(value)}</span>;
    }

    return (
      <div className="json-row">
        <span className="json-spacer" />
        <span>
          {renderKey()}
          {valEl}
        </span>
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray
    ? value.map((item, idx) => [String(idx), item] as const)
    : Object.entries(value);
  const openBracket = isArray ? '[' : '{';
  const closeBracket = isArray ? ']' : '}';

  if (entries.length === 0) {
    return (
      <div className="json-row">
        <span className="json-spacer" />
        <span>
          {renderKey()}
          <span className="json-punct">
            {openBracket}
            {closeBracket}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div>
      <div className="json-row">
        <button
          type="button"
          className="json-toggle"
          onClick={() => setManualOpen(!isOpen)}
          aria-label={isOpen ? 'Colapsar' : 'Expandir'}
        >
          {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
        <span onClick={() => setManualOpen(!isOpen)} style={{ cursor: 'pointer' }}>
          {renderKey()}
          <span className="json-punct">{openBracket}</span>
          {!isOpen && (
            <>
              <span className="json-summary">
                {isArray ? `${entries.length} items` : `${entries.length} keys`}
              </span>
              <span className="json-punct"> {closeBracket}</span>
            </>
          )}
        </span>
      </div>

      {isOpen && (
        <>
          <div className="json-children">
            {entries.map(([k, v]) => (
              <JsonNode
                key={k}
                nodeKey={isArray ? undefined : k}
                value={v}
                depth={depth + 1}
                searchQuery={searchQuery}
                expandSignal={expandSignal}
              />
            ))}
          </div>
          <div className="json-row">
            <span className="json-spacer" />
            <span className="json-punct">{closeBracket}</span>
          </div>
        </>
      )}
    </div>
  );
}

export function JsonTreeViewer({ data, emptyMessage = 'Sin datos' }: JsonTreeViewerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandSignal, setExpandSignal] = useState<{
    mode: 'default' | 'expand' | 'collapse';
    version: number;
  }>({ mode: 'default', version: 0 });

  const totalMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || data === undefined || data === null) return 0;
    return countMatches(undefined, data, q);
  }, [data, searchQuery]);

  if (data === undefined || data === null || (typeof data === 'string' && data.trim() === '')) {
    return (
      <div className="empty-state">
        <p className="empty-desc">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="panel-pane">
      <div className="pane-toolbar">
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={13} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Buscar en JSON..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Limpiar búsqueda"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {searchQuery.trim() && (
          <span className="match-badge">
            {totalMatches} {totalMatches === 1 ? 'coincidencia' : 'coincidencias'}
          </span>
        )}

        <div className="pane-toolbar-actions">
          <button
            type="button"
            className="icon-btn"
            title="Expandir todo"
            onClick={() => setExpandSignal((s) => ({ mode: 'expand', version: s.version + 1 }))}
          >
            <ChevronsUpDown size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Colapsar todo"
            onClick={() => setExpandSignal((s) => ({ mode: 'collapse', version: s.version + 1 }))}
          >
            <ChevronsDownUp size={14} />
          </button>
        </div>
      </div>

      <div className="json-scroll">
        <JsonNode
          value={data}
          depth={0}
          searchQuery={searchQuery}
          expandSignal={expandSignal}
        />
      </div>
    </div>
  );
}
