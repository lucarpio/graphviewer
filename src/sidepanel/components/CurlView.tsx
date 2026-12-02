import { useMemo, useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { buildCurlCommand } from '../../shared/curl';
import type { GraphQLOperationEntry } from '../../shared/types';

interface CurlViewProps {
  entry: GraphQLOperationEntry;
}

export function CurlView({ entry }: CurlViewProps) {
  const [copied, setCopied] = useState(false);

  const curlCommand = useMemo(() => buildCurlCommand(entry), [entry]);
  const lines = useMemo(() => curlCommand.split('\n'), [curlCommand]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(curlCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="panel-pane">
      <div className="pane-toolbar">
        <span className="curl-label">
          <Terminal size={12} />
          Comando cURL
        </span>
        <div className="pane-toolbar-actions">
          <button
            type="button"
            className={`icon-btn ${copied ? 'copied' : ''}`}
            onClick={handleCopy}
            title="Copiar comando cURL"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </div>

      <pre className="code-scroll code-wrap curl-code">
        <code>
          {lines.map((line, idx) => {
            const trimmed = line.trimStart();
            const isHeader = trimmed.startsWith('-H ');
            const isData = trimmed.startsWith('--data-raw ');
            const isMethod = trimmed.startsWith('-X ');
            const isCurl = trimmed.startsWith('curl ');

            let lineClass = '';
            if (isCurl) lineClass = 'curl-line-cmd';
            else if (isMethod) lineClass = 'curl-line-flag';
            else if (isHeader) lineClass = 'curl-line-header';
            else if (isData) lineClass = 'curl-line-data';

            return (
              <div key={idx} className={`curl-line ${lineClass}`}>
                {line}
              </div>
            );
          })}
        </code>
      </pre>
    </div>
  );
}
