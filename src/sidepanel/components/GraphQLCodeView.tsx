import { useMemo, useState } from 'react';
import { Code2, Sparkles } from 'lucide-react';
import { formatGraphQL, tokenizeGraphQL } from '../../shared/formatGraphQL';

interface GraphQLCodeViewProps {
  query: string;
  isPersistedQuery: boolean;
  extensions?: unknown;
}

export function GraphQLCodeView({ query, isPersistedQuery, extensions }: GraphQLCodeViewProps) {
  const [pretty, setPretty] = useState(true);

  const displayedCode = useMemo(() => {
    if (!query) return '';
    return pretty ? formatGraphQL(query) : query;
  }, [query, pretty]);

  const tokens = useMemo(() => tokenizeGraphQL(displayedCode), [displayedCode]);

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
            className="code-scroll"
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

  return (
    <div className="panel-pane">
      <div className="pane-toolbar">
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          {pretty ? 'Formateada' : 'Original'}
        </span>
        <div className="pane-toolbar-actions">
          <button
            type="button"
            className={`icon-btn ${pretty ? 'active' : ''}`}
            onClick={() => setPretty(true)}
            title="Formatear consulta GraphQL"
          >
            <Sparkles size={13} />
            Formatear
          </button>
          <button
            type="button"
            className={`icon-btn ${!pretty ? 'active' : ''}`}
            onClick={() => setPretty(false)}
            title="Ver consulta original sin formatear"
          >
            <Code2 size={13} />
            Raw
          </button>
        </div>
      </div>

      <pre className="code-scroll">
        <code>
          {tokens.map((tok, idx) =>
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
    </div>
  );
}
