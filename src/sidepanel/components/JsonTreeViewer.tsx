import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Copy,
  Filter,
  Focus,
  Highlighter,
  Layers,
  Link2,
  Search,
  X,
} from 'lucide-react';

interface JsonTreeViewerProps {
  data: unknown;
  emptyMessage?: string;
  copyLabel?: string;
}

type ViewMode = 'structured' | 'raw';
type SearchMode = 'filter' | 'highlight';

interface PathSegment {
  key: string;
  isArrayIndex: boolean;
}

function isObjectOrArray(val: unknown): val is Record<string, unknown> | unknown[] {
  return typeof val === 'object' && val !== null;
}

function formatPath(segments: PathSegment[]): string {
  if (segments.length === 0) return '$';
  let result = '';
  for (const seg of segments) {
    if (seg.isArrayIndex) {
      result += `[${seg.key}]`;
    } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(seg.key)) {
      result += result ? `.${seg.key}` : seg.key;
    } else {
      result += `["${seg.key}"]`;
    }
  }
  return result;
}

function getValueAtPath(root: unknown, segments: PathSegment[]): unknown {
  let current: unknown = root;
  for (const seg of segments) {
    if (!isObjectOrArray(current)) return undefined;
    if (Array.isArray(current)) {
      current = current[Number(seg.key)];
    } else {
      current = current[seg.key];
    }
  }
  return current;
}

function getCollapsedPreview(value: Record<string, unknown> | unknown[]): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return 'vacío';
    const first = value[0];
    if (isObjectOrArray(first) && !Array.isArray(first)) {
      const keys = Object.keys(first).slice(0, 3);
      if (keys.length > 0) {
        return `{ ${keys.join(', ')}${Object.keys(first).length > 3 ? ', …' : ''} }`;
      }
    }
    if (!isObjectOrArray(first)) {
      const sample = value
        .slice(0, 3)
        .map((v) => (typeof v === 'string' ? `"${v.slice(0, 18)}${v.length > 18 ? '…' : ''}"` : String(v)))
        .join(', ');
      return value.length > 3 ? `${sample}, …` : sample;
    }
    return '';
  }

  const keys = Object.keys(value);
  if (keys.length === 0) return 'vacío';
  const preview = keys.slice(0, 3).join(', ');
  return keys.length > 3 ? `${preview}, …` : preview;
}

function highlightText(text: string, query: string) {
  if (!query) return text;
  const lower = text.toLowerCase();
  const qLower = query.toLowerCase();
  const parts: Array<string | { match: string }> = [];
  let cursor = 0;
  let matchIdx = lower.indexOf(qLower, cursor);

  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push({ match: text.slice(matchIdx, matchIdx + query.length) });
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

function nodeSelfMatches(key: string | undefined, value: unknown, queryLower: string): boolean {
  if (!queryLower) return false;
  if (key !== undefined && key.toLowerCase().includes(queryLower)) return true;
  if (value === null) return 'null'.includes(queryLower);
  if (typeof value === 'string') return value.toLowerCase().includes(queryLower);
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).toLowerCase().includes(queryLower);
  }
  return false;
}

function subtreeMatches(key: string | undefined, value: unknown, queryLower: string): boolean {
  if (!queryLower) return false;
  if (nodeSelfMatches(key, value, queryLower)) return true;
  if (Array.isArray(value)) {
    return value.some((item, idx) => subtreeMatches(String(idx), item, queryLower));
  }
  if (typeof value === 'object' && value !== null) {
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

interface StructuredNodeProps {
  nodeKey?: string;
  isArrayItem?: boolean;
  value: unknown;
  depth: number;
  path: PathSegment[];
  searchQuery: string;
  searchMode: SearchMode;
  expandSignal: { mode: 'default' | 'expand' | 'collapse'; version: number };
  onFocusPath: (path: PathSegment[]) => void;
  onHoverPath: (path: PathSegment[] | null) => void;
  copiedToastId: string | null;
  onCopyText: (text: string, id: string) => void;
}

function StructuredNode({
  nodeKey,
  isArrayItem = false,
  value,
  depth,
  path,
  searchQuery,
  searchMode,
  expandSignal,
  onFocusPath,
  onHoverPath,
  copiedToastId,
  onCopyText,
}: StructuredNodeProps) {
  const trimmedSearch = searchQuery.trim();
  const queryLower = trimmedSearch.toLowerCase();

  const selfMatch = useMemo(
    () => (queryLower ? nodeSelfMatches(nodeKey, value, queryLower) : false),
    [nodeKey, value, queryLower]
  );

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

  // Filter mode hides branches with no matches
  if (queryLower && searchMode === 'filter' && depth > 0 && !hasDescendantMatch) {
    return null;
  }

  const defaultOpen =
    expandSignal.mode === 'expand'
      ? true
      : expandSignal.mode === 'collapse'
        ? depth === 0
        : depth < 2;

  const isOpen =
    manualOpen !== null
      ? manualOpen
      : queryLower && hasDescendantMatch
        ? true
        : defaultOpen;

  const pathId = formatPath(path);
  const copyValId = `val:${pathId}`;
  const copyPathId = `path:${pathId}`;

  const handleCopyValue = (e: React.MouseEvent) => {
    e.stopPropagation();
    const serialized =
      typeof value === 'string' ? value : JSON.stringify(value ?? null, null, 2);
    onCopyText(serialized, copyValId);
  };

  const handleCopyPath = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyText(pathId, copyPathId);
  };

  const renderKeyLabel = () => {
    if (nodeKey === undefined) return null;
    if (isArrayItem) {
      return <span className="sv-index">#{nodeKey}</span>;
    }
    return <span className="sv-key">{highlightText(nodeKey, trimmedSearch)}</span>;
  };

  // Primitive leaf node
  if (!isObjectOrArray(value)) {
    let valEl: React.ReactNode;
    if (value === null) {
      valEl = <span className="sv-val sv-null">{highlightText('null', trimmedSearch)}</span>;
    } else if (typeof value === 'string') {
      valEl = (
        <span className="sv-val sv-string">
          {value.length === 0 ? '""' : highlightText(value, trimmedSearch)}
        </span>
      );
    } else if (typeof value === 'number') {
      valEl = <span className="sv-val sv-number">{highlightText(String(value), trimmedSearch)}</span>;
    } else if (typeof value === 'boolean') {
      valEl = <span className="sv-val sv-boolean">{highlightText(String(value), trimmedSearch)}</span>;
    } else {
      valEl = <span className="sv-val sv-null">{String(value)}</span>;
    }

    return (
      <div
        className={`sv-row sv-leaf ${selfMatch ? 'sv-row-match' : ''}`}
        onMouseEnter={() => onHoverPath(path)}
      >
        <span className="sv-spacer" />
        <div className="sv-leaf-content">
          {renderKeyLabel()}
          {nodeKey !== undefined && <span className="sv-sep">:</span>}
          {valEl}
        </div>
        <div className="sv-row-actions">
          <button
            type="button"
            className={`sv-action-btn ${copiedToastId === copyValId ? 'copied' : ''}`}
            onClick={handleCopyValue}
            title="Copiar valor"
          >
            {copiedToastId === copyValId ? <Check size={11} /> : <Copy size={11} />}
          </button>
          {path.length > 0 && (
            <button
              type="button"
              className={`sv-action-btn ${copiedToastId === copyPathId ? 'copied' : ''}`}
              onClick={handleCopyPath}
              title={`Copiar ruta (${pathId})`}
            >
              {copiedToastId === copyPathId ? <Check size={11} /> : <Link2 size={11} />}
            </button>
          )}
        </div>
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray
    ? value.map((item, idx) => [String(idx), item] as const)
    : Object.entries(value);
  const countLabel = isArray
    ? `${entries.length} ${entries.length === 1 ? 'elemento' : 'elementos'}`
    : `${entries.length} ${entries.length === 1 ? 'campo' : 'campos'}`;
  const preview = !isOpen ? getCollapsedPreview(value) : '';

  // Root container at depth 0: render children directly without an extra redundant wrapper line
  if (depth === 0 && nodeKey === undefined) {
    if (entries.length === 0) {
      return (
        <div className="sv-empty-inline">
          {isArray ? 'Lista vacía (0 elementos)' : 'Objeto vacío (0 campos)'}
        </div>
      );
    }

    return (
      <div className="sv-root">
        {entries.map(([k, v]) => {
          const nextPath = [...path, { key: k, isArrayIndex: isArray }];
          return (
            <StructuredNode
              key={k}
              nodeKey={k}
              isArrayItem={isArray}
              value={v}
              depth={depth + 1}
              path={nextPath}
              searchQuery={searchQuery}
              searchMode={searchMode}
              expandSignal={expandSignal}
              onFocusPath={onFocusPath}
              onHoverPath={onHoverPath}
              copiedToastId={copiedToastId}
              onCopyText={onCopyText}
            />
          );
        })}
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="sv-row sv-leaf" onMouseEnter={() => onHoverPath(path)}>
        <span className="sv-spacer" />
        <div className="sv-leaf-content">
          {renderKeyLabel()}
          {nodeKey !== undefined && <span className="sv-sep">:</span>}
          <span className="sv-meta-pill">{isArray ? 'lista vacía' : 'objeto vacío'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="sv-branch">
      <div
        className={`sv-row sv-branch-header ${selfMatch ? 'sv-row-match' : ''}`}
        onClick={() => setManualOpen(!isOpen)}
        onMouseEnter={() => onHoverPath(path)}
      >
        <button
          type="button"
          className="sv-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setManualOpen(!isOpen);
          }}
          aria-label={isOpen ? 'Colapsar' : 'Expandir'}
        >
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        <div className="sv-branch-title">
          {renderKeyLabel()}
          <span className={`sv-meta-pill ${isArray ? 'array' : 'object'}`}>{countLabel}</span>
          {!isOpen && preview && (
            <span className="sv-preview" title={preview}>
              {preview}
            </span>
          )}
        </div>

        <div className="sv-row-actions">
          <button
            type="button"
            className="sv-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              onFocusPath(path);
            }}
            title="Enfocar este bloque a ancho completo"
          >
            <Focus size={11} />
          </button>
          <button
            type="button"
            className={`sv-action-btn ${copiedToastId === copyValId ? 'copied' : ''}`}
            onClick={handleCopyValue}
            title="Copiar bloque JSON"
          >
            {copiedToastId === copyValId ? <Check size={11} /> : <Copy size={11} />}
          </button>
          <button
            type="button"
            className={`sv-action-btn ${copiedToastId === copyPathId ? 'copied' : ''}`}
            onClick={handleCopyPath}
            title={`Copiar ruta (${pathId})`}
          >
            {copiedToastId === copyPathId ? <Check size={11} /> : <Link2 size={11} />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="sv-children">
          {entries.map(([k, v]) => {
            const nextPath = [...path, { key: k, isArrayIndex: isArray }];
            return (
              <StructuredNode
                key={k}
                nodeKey={k}
                isArrayItem={isArray}
                value={v}
                depth={depth + 1}
                path={nextPath}
                searchQuery={searchQuery}
                searchMode={searchMode}
                expandSignal={expandSignal}
                onFocusPath={onFocusPath}
                onHoverPath={onHoverPath}
                copiedToastId={copiedToastId}
                onCopyText={onCopyText}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export function JsonTreeViewer({
  data,
  emptyMessage = 'Sin datos',
  copyLabel = 'Copiar',
}: JsonTreeViewerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('structured');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('filter');
  const [focusPath, setFocusPath] = useState<PathSegment[]>([]);
  const [hoverPath, setHoverPath] = useState<PathSegment[] | null>(null);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandSignal, setExpandSignal] = useState<{
    mode: 'default' | 'expand' | 'collapse';
    version: number;
  }>({ mode: 'default', version: 0 });

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Reset focus path if underlying data changes
  useEffect(() => {
    setFocusPath([]);
    setHoverPath(null);
    setActiveMatchIndex(0);
  }, [data]);

  const focusedData = useMemo(() => {
    if (focusPath.length === 0) return data;
    const sub = getValueAtPath(data, focusPath);
    return sub === undefined ? data : sub;
  }, [data, focusPath]);

  const totalMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || focusedData === undefined || focusedData === null) return 0;
    return countMatches(undefined, focusedData, q);
  }, [focusedData, searchQuery]);

  // Reset active highlight index when search query or mode changes
  useEffect(() => {
    setActiveMatchIndex(0);
  }, [searchQuery, searchMode, focusPath, viewMode]);

  // Highlight active <mark> and scroll into view in highlight mode
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const marks = Array.from(container.querySelectorAll('mark.json-match'));
    marks.forEach((m) => m.classList.remove('active'));

    if (marks.length === 0 || !searchQuery.trim()) return;

    const safeIdx = ((activeMatchIndex % marks.length) + marks.length) % marks.length;
    const target = marks[safeIdx];
    if (target) {
      target.classList.add('active');
      if (searchMode === 'highlight') {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }, [activeMatchIndex, searchQuery, searchMode, viewMode, focusPath, expandSignal]);

  const rawJsonString = useMemo(() => {
    if (focusedData === undefined || focusedData === null) return '';
    return typeof focusedData === 'string'
      ? focusedData
      : JSON.stringify(focusedData, null, 2);
  }, [focusedData]);

  const fullJsonString = useMemo(() => {
    if (data === undefined || data === null) return '';
    return typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  }, [data]);

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1400);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  if (data === undefined || data === null || (typeof data === 'string' && data.trim() === '')) {
    return (
      <div className="empty-state">
        <p className="empty-desc">{emptyMessage}</p>
      </div>
    );
  }

  const jumpMatch = (delta: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const count = container.querySelectorAll('mark.json-match').length;
    if (count === 0) return;
    setActiveMatchIndex((prev) => (prev + delta + count) % count);
  };

  const displayBreadcrumb = focusPath.length > 0 ? focusPath : hoverPath ?? [];
  const isFocused = focusPath.length > 0;

  return (
    <div className="panel-pane">
      <div className="pane-toolbar pane-toolbar-wrap">
        <div className="search-box" style={{ flex: 1, minWidth: 120 }}>
          <Search size={13} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Buscar campo o valor..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchMode === 'highlight') {
                e.preventDefault();
                jumpMatch(e.shiftKey ? -1 : 1);
              }
            }}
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

        <div className="pane-toolbar-actions">
          {viewMode === 'structured' && (
            <>
              <button
                type="button"
                className="icon-btn"
                title="Expandir todo"
                onClick={() => setExpandSignal((s) => ({ mode: 'expand', version: s.version + 1 }))}
              >
                <ChevronsUpDown size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Colapsar todo"
                onClick={() => setExpandSignal((s) => ({ mode: 'collapse', version: s.version + 1 }))}
              >
                <ChevronsDownUp size={13} />
              </button>
            </>
          )}

          <div className="segmented-toggle" role="group" aria-label="Modo de visualización">
            <button
              type="button"
              className={`seg-btn ${viewMode === 'structured' ? 'active' : ''}`}
              onClick={() => setViewMode('structured')}
              title="Vista estructurada limpia"
            >
              <Layers size={12} />
              Vista
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'raw' ? 'active' : ''}`}
              onClick={() => setViewMode('raw')}
              title="Ver JSON crudo"
            >
              <Code2 size={12} />
              JSON
            </button>
          </div>

          <button
            type="button"
            className={`icon-btn ${copiedId === 'section' ? 'copied' : ''}`}
            onClick={() => handleCopyText(isFocused ? rawJsonString : fullJsonString, 'section')}
            title={isFocused ? 'Copiar bloque enfocado' : `Copiar ${copyLabel}`}
          >
            {copiedId === 'section' ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      </div>

      {/* Search mode & match navigation strip */}
      {searchQuery.trim() && viewMode === 'structured' && (
        <div className="search-strip">
          <span className="match-badge">
            {totalMatches} {totalMatches === 1 ? 'coincidencia' : 'coincidencias'}
          </span>

          <div className="search-strip-controls">
            <button
              type="button"
              className={`mini-chip ${searchMode === 'filter' ? 'active' : ''}`}
              onClick={() => setSearchMode('filter')}
              title="Mostrar solo las ramas que coinciden"
            >
              <Filter size={11} />
              Filtrar
            </button>
            <button
              type="button"
              className={`mini-chip ${searchMode === 'highlight' ? 'active' : ''}`}
              onClick={() => setSearchMode('highlight')}
              title="Mostrar todo y saltar entre coincidencias"
            >
              <Highlighter size={11} />
              Resaltar
            </button>

            {searchMode === 'highlight' && totalMatches > 0 && (
              <div className="jump-controls">
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => jumpMatch(-1)}
                  title="Coincidencia anterior (Shift+Enter)"
                >
                  <ChevronUp size={13} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() => jumpMatch(1)}
                  title="Siguiente coincidencia (Enter)"
                >
                  <ChevronDown size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sticky Breadcrumb bar */}
      {viewMode === 'structured' && (
        <div className={`breadcrumb-bar ${isFocused ? 'focused' : ''}`}>
          <button
            type="button"
            className={`crumb-btn ${!isFocused ? 'current' : ''}`}
            onClick={() => setFocusPath([])}
            title="Volver a la raíz"
          >
            raíz
          </button>
          {displayBreadcrumb.map((seg, idx) => {
            const isSegmentFocused = isFocused && idx < focusPath.length;
            const isLast = idx === displayBreadcrumb.length - 1;
            const targetPath = displayBreadcrumb.slice(0, idx + 1);
            return (
              <span key={`${seg.key}-${idx}`} className="crumb-item">
                <ChevronRight size={11} className="crumb-sep" />
                <button
                  type="button"
                  className={`crumb-btn ${isLast && isFocused ? 'current' : ''} ${!isSegmentFocused && !isFocused ? 'passive' : ''}`}
                  onClick={() => {
                    const targetVal = getValueAtPath(data, targetPath);
                    if (isObjectOrArray(targetVal)) {
                      setFocusPath(targetPath);
                    } else if (idx > 0) {
                      setFocusPath(targetPath.slice(0, -1));
                    }
                  }}
                  title={isFocused ? 'Ir a este nivel' : 'Clic para enfocar este nivel'}
                >
                  {seg.isArrayIndex ? `[${seg.key}]` : seg.key}
                </button>
              </span>
            );
          })}
          {isFocused && (
            <button
              type="button"
              className="crumb-reset"
              onClick={() => setFocusPath([])}
              title="Salir del modo enfoque"
            >
              <X size={11} />
            </button>
          )}
        </div>
      )}

      {/* Body */}
      {viewMode === 'raw' ? (
        <pre className="code-scroll code-wrap" ref={scrollContainerRef as unknown as React.RefObject<HTMLPreElement>}>
          <code>
            {searchQuery.trim() ? highlightText(rawJsonString, searchQuery.trim()) : rawJsonString}
          </code>
        </pre>
      ) : (
        <div
          className="sv-scroll"
          ref={scrollContainerRef}
          onMouseLeave={() => setHoverPath(null)}
        >
          {searchQuery.trim() && searchMode === 'filter' && totalMatches === 0 ? (
            <div className="empty-state" style={{ padding: '24px 16px' }}>
              <p className="empty-desc">No hay coincidencias para "{searchQuery.trim()}".</p>
            </div>
          ) : (
            <StructuredNode
              value={focusedData}
              depth={0}
              path={focusPath}
              searchQuery={searchQuery}
              searchMode={searchMode}
              expandSignal={expandSignal}
              onFocusPath={setFocusPath}
              onHoverPath={setHoverPath}
              copiedToastId={copiedId}
              onCopyText={handleCopyText}
            />
          )}
        </div>
      )}
    </div>
  );
}
