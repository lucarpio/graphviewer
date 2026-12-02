import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { formatGraphQL, tokenizeGraphQL } from '../../shared/formatGraphQL';
import {
  getVisibleSelections,
  parseGraphQLDocument,
  selectionMatchesSearch,
  type GraphQLDefinitionNode,
  type GraphQLSelectionNode,
} from '../../shared/parseGraphQL';

interface GraphQLCodeViewProps {
  query: string;
  isPersistedQuery: boolean;
  extensions?: unknown;
}

type QueryViewMode = 'structured' | 'pretty' | 'raw';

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

interface SelectionNodeViewProps {
  node: GraphQLSelectionNode;
  depth: number;
  searchQuery: string;
  hideTypename: boolean;
  expandSignal: { mode: 'default' | 'expand' | 'collapse'; version: number };
  copiedId: string | null;
  onCopyText: (text: string, id: string) => void;
  nodePath: string;
}

function SelectionNodeView({
  node,
  depth,
  searchQuery,
  hideTypename,
  expandSignal,
  copiedId,
  onCopyText,
  nodePath,
}: SelectionNodeViewProps) {
  const trimmedSearch = searchQuery.trim();
  const queryLower = trimmedSearch.toLowerCase();

  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const [lastVersion, setLastVersion] = useState(expandSignal.version);

  if (lastVersion !== expandSignal.version) {
    setLastVersion(expandSignal.version);
    setManualOpen(null);
  }

  if (hideTypename && node.kind === 'field' && node.name === '__typename') {
    return null;
  }

  if (queryLower && !selectionMatchesSearch(node, queryLower, hideTypename)) {
    return null;
  }

  const visibleChildren = getVisibleSelections(node.selections, hideTypename);
  const hasChildren = visibleChildren.length > 0;

  const defaultOpen =
    expandSignal.mode === 'expand'
      ? true
      : expandSignal.mode === 'collapse'
        ? false
        : depth < 2;

  const isOpen =
    manualOpen !== null
      ? manualOpen
      : queryLower && hasChildren
        ? true
        : defaultOpen;

  const copyId = `gql:${nodePath}`;

  // Fragment spread (...FragmentName)
  if (node.kind === 'fragmentSpread') {
    return (
      <div className="sv-row sv-leaf">
        <span className="sv-spacer" />
        <div className="sv-leaf-content">
          <span className="gql-struct-spread">...{highlightText(node.name, trimmedSearch)}</span>
          {node.directives.map((d, i) => (
            <span key={i} className="gql-struct-directive">
              {highlightText(d, trimmedSearch)}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // Leaf field (no nested selections)
  if (!hasChildren) {
    return (
      <div className="sv-row sv-leaf">
        <span className="sv-spacer" />
        <div className="sv-leaf-content gql-field-line">
          {node.alias && (
            <>
              <span className="gql-struct-alias">{highlightText(node.alias, trimmedSearch)}</span>
              <span className="sv-sep">:</span>
            </>
          )}
          <span className={`gql-struct-field ${node.name === '__typename' ? 'typename' : ''}`}>
            {highlightText(node.name, trimmedSearch)}
          </span>
          {node.arguments.length > 0 && (
            <span className="gql-arg-list">
              {node.arguments.map((arg, i) => (
                <span key={i} className="gql-arg-chip">
                  <span className="gql-arg-name">{highlightText(arg.name, trimmedSearch)}</span>
                  <span>: </span>
                  <span className="gql-arg-val">{highlightText(arg.value, trimmedSearch)}</span>
                </span>
              ))}
            </span>
          )}
          {node.directives.map((d, i) => (
            <span key={i} className="gql-struct-directive">
              {highlightText(d, trimmedSearch)}
            </span>
          ))}
        </div>
        <div className="sv-row-actions">
          <button
            type="button"
            className={`sv-action-btn ${copiedId === copyId ? 'copied' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onCopyText(node.name, copyId);
            }}
            title="Copiar nombre del campo"
          >
            {copiedId === copyId ? <Check size={11} /> : <Copy size={11} />}
          </button>
        </div>
      </div>
    );
  }

  const fieldCountLabel = `${visibleChildren.length} ${visibleChildren.length === 1 ? 'campo' : 'campos'}`;
  const previewFields = !isOpen
    ? visibleChildren
        .slice(0, 3)
        .map((c) => (c.kind === 'fragmentSpread' ? `...${c.name}` : c.kind === 'inlineFragment' ? `...on ${c.name}` : c.name))
        .join(', ') + (visibleChildren.length > 3 ? ', …' : '')
    : '';

  return (
    <div className="sv-branch">
      <div className="sv-row sv-branch-header" onClick={() => setManualOpen(!isOpen)}>
        <button
          type="button"
          className="sv-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setManualOpen(!isOpen);
          }}
          aria-label={isOpen ? 'Colapsar bloque' : 'Expandir bloque'}
        >
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        <div className="sv-branch-title">
          {node.kind === 'inlineFragment' ? (
            <span className="gql-struct-spread">
              ... on {highlightText(node.name || 'InlineFragment', trimmedSearch)}
            </span>
          ) : (
            <>
              {node.alias && (
                <>
                  <span className="gql-struct-alias">{highlightText(node.alias, trimmedSearch)}</span>
                  <span className="sv-sep">:</span>
                </>
              )}
              <span className="gql-struct-block-name">{highlightText(node.name, trimmedSearch)}</span>
            </>
          )}

          <span className="sv-meta-pill object">{fieldCountLabel}</span>

          {!isOpen && previewFields && (
            <span className="sv-preview" title={previewFields}>
              {previewFields}
            </span>
          )}
        </div>

        <div className="sv-row-actions">
          <button
            type="button"
            className={`sv-action-btn ${copiedId === copyId ? 'copied' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onCopyText(node.name, copyId);
            }}
            title="Copiar nombre del bloque"
          >
            {copiedId === copyId ? <Check size={11} /> : <Copy size={11} />}
          </button>
        </div>
      </div>

      {/* Wrapped arguments bar under block header so long args never overflow */}
      {isOpen && node.arguments.length > 0 && (
        <div className="gql-block-args">
          {node.arguments.map((arg, i) => (
            <span key={i} className="gql-arg-chip">
              <span className="gql-arg-name">{highlightText(arg.name, trimmedSearch)}</span>
              <span>: </span>
              <span className="gql-arg-val">{highlightText(arg.value, trimmedSearch)}</span>
            </span>
          ))}
        </div>
      )}

      {isOpen && (
        <div className="sv-children">
          {visibleChildren.map((child, idx) => (
            <SelectionNodeView
              key={`${child.kind}-${child.name}-${idx}`}
              node={child}
              depth={depth + 1}
              searchQuery={searchQuery}
              hideTypename={hideTypename}
              expandSignal={expandSignal}
              copiedId={copiedId}
              onCopyText={onCopyText}
              nodePath={`${nodePath}.${child.name}[${idx}]`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface DefinitionCardProps {
  def: GraphQLDefinitionNode;
  index: number;
  searchQuery: string;
  hideTypename: boolean;
  expandSignal: { mode: 'default' | 'expand' | 'collapse'; version: number };
  copiedId: string | null;
  onCopyText: (text: string, id: string) => void;
}

function DefinitionCard({
  def,
  index,
  searchQuery,
  hideTypename,
  expandSignal,
  copiedId,
  onCopyText,
}: DefinitionCardProps) {
  const [varsOpen, setVarsOpen] = useState(true);
  const trimmedSearch = searchQuery.trim();
  const queryLower = trimmedSearch.toLowerCase();

  const visibleSelections = getVisibleSelections(def.selections, hideTypename);
  const matchingSelections = queryLower
    ? visibleSelections.filter((sel) => selectionMatchesSearch(sel, queryLower, hideTypename))
    : visibleSelections;

  const matchingVars = queryLower
    ? def.variables.filter(
        (v) =>
          v.name.toLowerCase().includes(queryLower) || v.type.toLowerCase().includes(queryLower)
      )
    : def.variables;

  if (queryLower && matchingSelections.length === 0 && matchingVars.length === 0) {
    return null;
  }

  const label =
    def.kind === 'fragment'
      ? `fragment ${def.name ?? ''} on ${def.typeCondition ?? ''}`
      : `${def.operationType ?? 'query'}${def.name ? ` ${def.name}` : ''}`;

  return (
    <div className="gql-def-section">
      <div className="gql-def-header">
        <span className="gql-def-keyword">
          {def.kind === 'fragment' ? 'fragment' : def.operationType ?? 'query'}
        </span>
        {def.name && <span className="gql-def-name">{highlightText(def.name, trimmedSearch)}</span>}
        {def.typeCondition && (
          <span className="gql-def-type">on {highlightText(def.typeCondition, trimmedSearch)}</span>
        )}
      </div>

      {def.variables.length > 0 && (
        <div className="gql-vars-box">
          <button
            type="button"
            className="gql-vars-toggle"
            onClick={() => setVarsOpen(!varsOpen)}
          >
            {varsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            <span>Parámetros</span>
            <span className="sv-meta-pill">{def.variables.length}</span>
          </button>

          {varsOpen && (
            <div className="gql-vars-list">
              {(queryLower && matchingVars.length > 0 ? matchingVars : def.variables).map((v, i) => (
                <span key={i} className="gql-var-chip">
                  <span className="gql-variable">{highlightText(v.name, trimmedSearch)}</span>
                  <span className="sv-sep">:</span>
                  <span className="gql-type">{highlightText(v.type, trimmedSearch)}</span>
                  {v.defaultValue && (
                    <span className="gql-var-default"> = {v.defaultValue}</span>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="gql-selections-root">
        {matchingSelections.map((sel, idx) => (
          <SelectionNodeView
            key={`${sel.kind}-${sel.name}-${idx}`}
            node={sel}
            depth={0}
            searchQuery={searchQuery}
            hideTypename={hideTypename}
            expandSignal={expandSignal}
            copiedId={copiedId}
            onCopyText={onCopyText}
            nodePath={`${label}.${sel.name}[${index}-${idx}]`}
          />
        ))}
      </div>
    </div>
  );
}

export function GraphQLCodeView({ query, isPersistedQuery, extensions }: GraphQLCodeViewProps) {
  const [viewMode, setViewMode] = useState<QueryViewMode>('structured');
  const [searchQuery, setSearchQuery] = useState('');
  const [hideTypename, setHideTypename] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandSignal, setExpandSignal] = useState<{
    mode: 'default' | 'expand' | 'collapse';
    version: number;
  }>({ mode: 'default', version: 0 });

  const parsedDoc = useMemo(() => parseGraphQLDocument(query), [query]);

  const formattedCode = useMemo(() => (query ? formatGraphQL(query) : ''), [query]);
  const displayedCode = viewMode === 'raw' ? query : formattedCode;
  const tokens = useMemo(() => tokenizeGraphQL(displayedCode), [displayedCode]);

  const hasTypenameInQuery = useMemo(() => query.includes('__typename'), [query]);

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1400);
    } catch {
      // Ignore clipboard errors
    }
  };

  if (!query) {
    return (
      <div className="empty-state">
        <p className="empty-title">
          {isPersistedQuery ? 'Persisted Query (APQ)' : 'Sin documento GraphQL'}
        </p>
        <p className="empty-desc">
          {isPersistedQuery
            ? 'Esta petición utilizó un hash de Persisted Query sin enviar el texto completo de la consulta.'
            : 'No se encontró texto de consulta en esta petición.'}
        </p>
        {extensions !== undefined && (
          <pre
            className="code-scroll code-wrap"
            style={{
              width: '100%',
              maxHeight: 180,
              borderRadius: 6,
              border: '1px solid var(--border)',
              textAlign: 'left',
            }}
          >
            {JSON.stringify(extensions, null, 2)}
          </pre>
        )}
      </div>
    );
  }

  const effectiveMode: QueryViewMode = viewMode === 'structured' && !parsedDoc ? 'pretty' : viewMode;

  return (
    <div className="panel-pane">
      <div className="pane-toolbar pane-toolbar-wrap">
        <div className="search-box" style={{ flex: 1, minWidth: 110 }}>
          <Search size={13} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Buscar campo o argumento..."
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

        <div className="pane-toolbar-actions">
          {effectiveMode === 'structured' && (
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

          <div className="segmented-toggle" role="group" aria-label="Formato de consulta">
            {parsedDoc && (
              <button
                type="button"
                className={`seg-btn ${effectiveMode === 'structured' ? 'active' : ''}`}
                onClick={() => setViewMode('structured')}
                title="Vista estructurada colapsable"
              >
                <Layers size={12} />
                Vista
              </button>
            )}
            <button
              type="button"
              className={`seg-btn ${effectiveMode === 'pretty' ? 'active' : ''}`}
              onClick={() => setViewMode('pretty')}
              title="Código GraphQL formateado"
            >
              <Sparkles size={12} />
              Código
            </button>
            <button
              type="button"
              className={`seg-btn ${effectiveMode === 'raw' ? 'active' : ''}`}
              onClick={() => setViewMode('raw')}
              title="Consulta original sin formatear"
            >
              <Code2 size={12} />
              Raw
            </button>
          </div>

          <button
            type="button"
            className={`icon-btn ${copiedId === 'query' ? 'copied' : ''}`}
            onClick={() => handleCopyText(formattedCode || query, 'query')}
            title="Copiar Query"
          >
            {copiedId === 'query' ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      </div>

      {/* Optional subtle __typename toggle bar in structured mode */}
      {effectiveMode === 'structured' && hasTypenameInQuery && (
        <div className="search-strip">
          <span className="match-badge">
            {hideTypename ? '__typename oculto' : 'Mostrando __typename'}
          </span>
          <button
            type="button"
            className={`mini-chip ${hideTypename ? 'active' : ''}`}
            onClick={() => setHideTypename(!hideTypename)}
            title="Mostrar u ocultar campos __typename"
          >
            {hideTypename ? <EyeOff size={11} /> : <Eye size={11} />}
            __typename
          </button>
        </div>
      )}

      {effectiveMode === 'structured' && parsedDoc ? (
        <div className="sv-scroll">
          {parsedDoc.definitions.map((def, idx) => (
            <DefinitionCard
              key={idx}
              def={def}
              index={idx}
              searchQuery={searchQuery}
              hideTypename={hideTypename}
              expandSignal={expandSignal}
              copiedId={copiedId}
              onCopyText={handleCopyText}
            />
          ))}
        </div>
      ) : (
        <pre className="code-scroll code-wrap">
          <code>
            {searchQuery.trim()
              ? highlightText(displayedCode, searchQuery.trim())
              : tokens.map((tok, idx) =>
                  tok.type === 'text' ? (
                    <span key={idx}>{tok.value}</span>
                  ) : (
                    <span key={idx} className={`gql-${tok.type}`}>
                      {tok.value}
                    </span>
                  )
                )}
          </code>
        </pre>
      )}
    </div>
  );
}
