import { useMemo } from 'react';
import { AlertCircle, Radio, Search, X } from 'lucide-react';
import { formatBytes, formatDuration, formatTime } from '../../shared/curl';
import type { GraphQLOperationEntry } from '../../shared/types';

export type OperationFilter = 'all' | 'query' | 'mutation' | 'errors';

interface OperationListProps {
  entries: GraphQLOperationEntry[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filter: OperationFilter;
  onFilterChange: (f: OperationFilter) => void;
  onSelect: (entry: GraphQLOperationEntry) => void;
}

function isEntryError(entry: GraphQLOperationEntry): boolean {
  return entry.hasGraphQLErrors || entry.status === 0 || entry.status >= 400;
}

function getBadgeLabel(type: GraphQLOperationEntry['operationType']): string {
  switch (type) {
    case 'query':
      return 'Q';
    case 'mutation':
      return 'M';
    case 'subscription':
      return 'S';
    default:
      return '?';
  }
}

export function OperationList({
  entries,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
  onSelect,
}: OperationListProps) {
  const counts = useMemo(() => {
    let query = 0;
    let mutation = 0;
    let errors = 0;
    for (const e of entries) {
      if (e.operationType === 'query') query++;
      if (e.operationType === 'mutation') mutation++;
      if (isEntryError(e)) errors++;
    }
    return { all: entries.length, query, mutation, errors };
  }, [entries]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    // Show newest first so newly triggered queries appear immediately at the top
    const reversed = [...entries].reverse();

    return reversed.filter((entry) => {
      if (filter === 'query' && entry.operationType !== 'query') return false;
      if (filter === 'mutation' && entry.operationType !== 'mutation') return false;
      if (filter === 'errors' && !isEntryError(entry)) return false;

      if (q) {
        const matchName = entry.operationName.toLowerCase().includes(q);
        const matchQuery = entry.query.toLowerCase().includes(q);
        const matchUrl = entry.url.toLowerCase().includes(q);
        if (!matchName && !matchQuery && !matchUrl) return false;
      }

      return true;
    });
  }, [entries, filter, searchQuery]);

  return (
    <>
      <div className="toolbar">
        <div className="search-box">
          <Search size={13} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Filtrar por nombre o consulta..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Limpiar búsqueda"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="filter-pills">
          <button
            type="button"
            className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => onFilterChange('all')}
          >
            Todas <span className="pill-count">{counts.all}</span>
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'query' ? 'active' : ''}`}
            onClick={() => onFilterChange('query')}
          >
            Query <span className="pill-count">{counts.query}</span>
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'mutation' ? 'active' : ''}`}
            onClick={() => onFilterChange('mutation')}
          >
            Mutation <span className="pill-count">{counts.mutation}</span>
          </button>
          <button
            type="button"
            className={`filter-pill error-pill ${filter === 'errors' ? 'active' : ''}`}
            onClick={() => onFilterChange('errors')}
          >
            Errores <span className="pill-count">{counts.errors}</span>
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Radio size={20} />
          </div>
          <p className="empty-title">Esperando consultas GraphQL</p>
          <p className="empty-desc">
            Navega o interactúa con la app web en la pestaña activa. Las peticiones GraphQL
            aparecerán aquí automáticamente.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">Sin resultados</p>
          <p className="empty-desc">
            Ninguna operación coincide con el filtro o texto de búsqueda actual.
          </p>
        </div>
      ) : (
        <div className="list-container">
          {filtered.map((entry) => {
            const hasErr = isEntryError(entry);
            return (
              <button
                key={entry.id}
                type="button"
                className={`op-card ${hasErr ? 'has-error' : ''}`}
                onClick={() => onSelect(entry)}
              >
                <div className="op-card-top">
                  <span
                    className={`op-badge ${entry.operationType}`}
                    title={entry.operationType.toUpperCase()}
                  >
                    {getBadgeLabel(entry.operationType)}
                  </span>
                  <span className="op-name" title={entry.operationName}>
                    {entry.operationName}
                  </span>
                  {entry.isBatched && (
                    <span
                      className="mini-tag"
                      title={`Batch ${(entry.batchIndex ?? 0) + 1} de ${entry.batchSize ?? 1}`}
                    >
                      Batch
                    </span>
                  )}
                  {entry.isPersistedQuery && (
                    <span className="mini-tag" title="Automatic Persisted Query">
                      APQ
                    </span>
                  )}
                </div>

                <div className="op-card-meta">
                  <div className="meta-left">
                    <span className={`status-badge ${hasErr ? 'err' : 'ok'}`}>
                      {hasErr && <AlertCircle size={10} />}
                      {entry.status === 0
                        ? 'ERR'
                        : entry.hasGraphQLErrors
                          ? `${entry.status} · GQL Err`
                          : entry.status}
                    </span>
                    <span>{formatDuration(entry.durationMs)}</span>
                    <span>{formatBytes(entry.responseSizeBytes)}</span>
                  </div>
                  <div className="meta-right">
                    <span>{formatTime(entry.timestamp)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
