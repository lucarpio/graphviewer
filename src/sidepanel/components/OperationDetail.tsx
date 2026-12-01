import { useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Copy, Terminal } from 'lucide-react';
import { buildCurlCommand, formatBytes, formatDuration, formatTime } from '../../shared/curl';
import { formatGraphQL } from '../../shared/formatGraphQL';
import type { GraphQLOperationEntry } from '../../shared/types';
import { GraphQLCodeView } from './GraphQLCodeView';
import { JsonTreeViewer } from './JsonTreeViewer';

type DetailTab = 'query' | 'variables' | 'payload' | 'response';
type CopyTarget = 'query' | 'variables' | 'payload' | 'response' | 'curl';

function getEntryPayload(entry: GraphQLOperationEntry): unknown {
  if (entry.requestPayload !== undefined) {
    return entry.requestPayload;
  }

  const fallback: Record<string, unknown> = {};
  if (entry.operationName && entry.operationName !== 'Anonymous' && entry.operationName !== 'PersistedQuery') {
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
}

export function OperationDetail({ entry, onBack }: OperationDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('query');
  const [copiedKey, setCopiedKey] = useState<CopyTarget | null>(null);

  const hasErr = entry.hasGraphQLErrors || entry.status === 0 || entry.status >= 400;
  const payload = getEntryPayload(entry);

  async function handleCopy(target: CopyTarget) {
    let text = '';
    switch (target) {
      case 'query':
        text = entry.query ? formatGraphQL(entry.query) : '';
        break;
      case 'variables':
        text = JSON.stringify(entry.variables ?? {}, null, 2);
        break;
      case 'payload':
        text = JSON.stringify(payload ?? {}, null, 2);
        break;
      case 'response':
        text =
          typeof entry.responseBody === 'string'
            ? entry.responseBody
            : JSON.stringify(entry.responseBody ?? null, null, 2);
        break;
      case 'curl':
        text = buildCurlCommand(entry);
        break;
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(target);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === target ? null : current));
      }, 1500);
    } catch {
      // Clipboard fallback ignored
    }
  }

  return (
    <div className="detail-view">
      <div className="detail-header">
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

        <div className="detail-url" title={entry.url}>
          {entry.url}
        </div>

        <div className="copy-bar">
          <button
            type="button"
            className={`copy-chip ${copiedKey === 'query' ? 'copied' : ''}`}
            onClick={() => handleCopy('query')}
            disabled={!entry.query}
          >
            {copiedKey === 'query' ? <Check size={11} /> : <Copy size={11} />}
            Query
          </button>
          <button
            type="button"
            className={`copy-chip ${copiedKey === 'variables' ? 'copied' : ''}`}
            onClick={() => handleCopy('variables')}
          >
            {copiedKey === 'variables' ? <Check size={11} /> : <Copy size={11} />}
            Variables
          </button>
          <button
            type="button"
            className={`copy-chip ${copiedKey === 'payload' ? 'copied' : ''}`}
            onClick={() => handleCopy('payload')}
          >
            {copiedKey === 'payload' ? <Check size={11} /> : <Copy size={11} />}
            Payload
          </button>
          <button
            type="button"
            className={`copy-chip ${copiedKey === 'response' ? 'copied' : ''}`}
            onClick={() => handleCopy('response')}
          >
            {copiedKey === 'response' ? <Check size={11} /> : <Copy size={11} />}
            Response
          </button>
          <button
            type="button"
            className={`copy-chip ${copiedKey === 'curl' ? 'copied' : ''}`}
            onClick={() => handleCopy('curl')}
          >
            {copiedKey === 'curl' ? <Check size={11} /> : <Terminal size={11} />}
            cURL
          </button>
        </div>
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
          />
        )}

        {activeTab === 'payload' && (
          <JsonTreeViewer
            data={payload}
            emptyMessage="Esta operación no envió payload."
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
            />
          </div>
        )}
      </div>
    </div>
  );
}
