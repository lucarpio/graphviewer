import { useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Copy, Info } from 'lucide-react';
import { formatBytes, formatDuration, formatTime } from '../../shared/curl';
import type { GraphQLOperationEntry } from '../../shared/types';
import { CurlView } from './CurlView';
import { GraphQLCodeView } from './GraphQLCodeView';
import { JsonTreeViewer } from './JsonTreeViewer';

export type DetailTab = 'query' | 'variables' | 'payload' | 'response' | 'curl';

function getEntryPayload(entry: GraphQLOperationEntry): unknown {
  if (entry.requestPayload !== undefined) {
    return entry.requestPayload;
  }

  const fallback: Record<string, unknown> = {};
  if (
    entry.operationName &&
    entry.operationName !== 'Anonymous' &&
    entry.operationName !== 'PersistedQuery'
  ) {
    fallback.operationName = entry.operationName;
  }
  if (entry.query) {
    fallback.query = entry.query;
  }
  if (entry.variables !== null && entry.variables !== undefined) {
    fallback.variables = entry.variables;
  }
  if (entry.extensions !== undefined) {
    fallback.extensions = entry.extensions;
  }

  return Object.keys(fallback).length > 0 ? fallback : null;
}

interface OperationDetailProps {
  entry: GraphQLOperationEntry;
  onBack: () => void;
  activeTab?: DetailTab;
  onActiveTabChange?: (tab: DetailTab) => void;
}

export function OperationDetail({
  entry,
  onBack,
  activeTab: controlledTab,
  onActiveTabChange,
}: OperationDetailProps) {
  const [internalTab, setInternalTab] = useState<DetailTab>('query');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: DetailTab) => {
    setInternalTab(tab);
    onActiveTabChange?.(tab);
  };
  const [showUrlInfo, setShowUrlInfo] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const hasErr = entry.hasGraphQLErrors || entry.status === 0 || entry.status >= 400;
  const payload = getEntryPayload(entry);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(entry.url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1400);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="detail-view">
      <div className="detail-header detail-header-compact">
        <div className="detail-nav-row">
          <button type="button" className="back-btn" onClick={onBack}>
            <ArrowLeft size={13} />
            Volver
          </button>
          <span className={`op-badge ${entry.operationType}`}>
            {entry.operationType === 'query'
              ? 'Q'
              : entry.operationType === 'mutation'
                ? 'M'
                : entry.operationType === 'subscription'
                  ? 'S'
                  : '?'}
          </span>
          <span className="detail-title" title={entry.operationName}>
            {entry.operationName}
          </span>
          <button
            type="button"
            className={`icon-btn ${showUrlInfo ? 'active' : ''}`}
            onClick={() => setShowUrlInfo((v) => !v)}
            title={`Endpoint: ${entry.url} (clic para ver/copiar URL)`}
            aria-label="Ver endpoint"
          >
            <Info size={13} />
          </button>
        </div>

        <div className="detail-submeta">
          <span className={`status-badge ${hasErr ? 'err' : 'ok'}`}>
            {hasErr && <AlertCircle size={10} />}
            {entry.status === 0
              ? 'Network Error'
              : entry.hasGraphQLErrors
                ? `${entry.status} · ${entry.graphQLErrors?.length ?? 1} error(es)`
                : `${entry.status} ${entry.statusText || 'OK'}`}
          </span>
          <span>{entry.method}</span>
          <span>{formatDuration(entry.durationMs)}</span>
          <span>{formatBytes(entry.responseSizeBytes)}</span>
          <span>{formatTime(entry.timestamp)}</span>
        </div>

        {showUrlInfo && (
          <div className="detail-url-drawer">
            <span className="detail-url-text" title={entry.url}>
              {entry.url}
            </span>
            <button
              type="button"
              className={`mini-icon-btn ${copiedUrl ? 'copied' : ''}`}
              onClick={handleCopyUrl}
              title="Copiar URL"
            >
              {copiedUrl ? <Check size={11} /> : <Copy size={11} />}
            </button>
          </div>
        )}
      </div>

      <div className="tabs-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'query' ? 'active' : ''}`}
          onClick={() => setActiveTab('query')}
        >
          Query
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'variables' ? 'active' : ''}`}
          onClick={() => setActiveTab('variables')}
        >
          Variables
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'payload' ? 'active' : ''}`}
          onClick={() => setActiveTab('payload')}
        >
          Payload
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'response' ? 'active' : ''}`}
          onClick={() => setActiveTab('response')}
        >
          Response
          {hasErr && <span className="tab-dot-err" />}
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'curl' ? 'active' : ''}`}
          onClick={() => setActiveTab('curl')}
        >
          cURL
        </button>
      </div>

      <div className="detail-body">
        {activeTab === 'query' && (
          <GraphQLCodeView
            query={entry.query}
            isPersistedQuery={entry.isPersistedQuery}
            extensions={entry.extensions}
          />
        )}

        {activeTab === 'variables' && (
          <JsonTreeViewer
            data={entry.variables}
            emptyMessage="Esta operación no envió variables."
            copyLabel="Variables"
          />
        )}

        {activeTab === 'payload' && (
          <JsonTreeViewer
            data={payload}
            emptyMessage="Esta operación no envió payload."
            copyLabel="Payload"
          />
        )}

        {activeTab === 'response' && (
          <div className="panel-pane">
            {(entry.hasGraphQLErrors || entry.networkError) && (
              <div className="error-callout">
                <div className="error-callout-title">
                  <AlertCircle size={13} />
                  {entry.networkError
                    ? 'Error de red'
                    : `Errores GraphQL (${entry.graphQLErrors?.length ?? 1})`}
                </div>
                {entry.networkError && (
                  <div className="error-callout-item">{entry.networkError}</div>
                )}
                {entry.graphQLErrors?.slice(0, 3).map((err, i) => (
                  <div key={i} className="error-callout-item">
                    • {typeof err?.message === 'string' ? err.message : JSON.stringify(err)}
                  </div>
                ))}
              </div>
            )}

            <JsonTreeViewer
              data={entry.responseBody}
              emptyMessage="La respuesta no contiene cuerpo."
              copyLabel="Response"
            />
          </div>
        )}

        {activeTab === 'curl' && <CurlView entry={entry} />}
      </div>
    </div>
  );
}
