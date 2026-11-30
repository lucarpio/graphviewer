import { useCallback, useEffect, useState } from 'react';
import { Hexagon, Monitor, Moon, Pin, Sun, Trash2 } from 'lucide-react';
import type { GraphQLOperationEntry, RuntimeMessage, ThemePreference } from '../shared/types';
import { OperationDetail } from './components/OperationDetail';
import { OperationList, type OperationFilter } from './components/OperationList';

const THEME_STORAGE_KEY = 'gv_theme_preference';

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getHostname(url?: string): string {
  if (!url) return 'Pestaña activa';
  try {
    const parsed = new URL(url);
    return parsed.hostname || url;
  } catch {
    return url;
  }
}

export function App() {
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [activeHost, setActiveHost] = useState<string>('Pestaña activa');
  const [entries, setEntries] = useState<GraphQLOperationEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preserveLog, setPreserveLog] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filter, setFilter] = useState<OperationFilter>('all');
  const [themePref, setThemePref] = useState<ThemePreference>('auto');

  // Apply theme to document root & react to OS theme changes when in 'auto'
  useEffect(() => {
    const apply = () => {
      document.documentElement.setAttribute('data-theme', resolveTheme(themePref));
    };
    apply();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (themePref === 'auto') apply();
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [themePref]);

  // Load saved theme preference
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    chrome.storage.local.get([THEME_STORAGE_KEY], (res) => {
      const saved = res[THEME_STORAGE_KEY];
      if (saved === 'auto' || saved === 'light' || saved === 'dark') {
        setThemePref(saved);
      }
    });
  }, []);

  const cycleTheme = () => {
    const next: ThemePreference =
      themePref === 'auto' ? 'dark' : themePref === 'dark' ? 'light' : 'auto';
    setThemePref(next);
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({ [THEME_STORAGE_KEY]: next });
    }
  };

  const loadEntriesForTab = useCallback((tabId: number) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    chrome.runtime.sendMessage(
      { type: 'GET_TAB_ENTRIES', tabId } satisfies RuntimeMessage,
      (response?: { entries?: GraphQLOperationEntry[]; preserveLog?: boolean }) => {
        if (chrome.runtime.lastError) return;
        if (response) {
          setEntries(response.entries ?? []);
          if (typeof response.preserveLog === 'boolean') {
            setPreserveLog(response.preserveLog);
          }
        }
      }
    );
  }, []);

  // Track active tab in the current Chrome window
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs) return;

    const syncActiveTab = () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (tab?.id !== undefined) {
          setActiveTabId(tab.id);
          setActiveHost(getHostname(tab.url));
          setSelectedId(null);
          loadEntriesForTab(tab.id);
        }
      });
    };

    syncActiveTab();

    const onActivated = (activeInfo: chrome.tabs.TabActiveInfo) => {
      chrome.tabs.get(activeInfo.tabId, (tab) => {
        if (chrome.runtime.lastError) return;
        setActiveTabId(activeInfo.tabId);
        setActiveHost(getHostname(tab?.url));
        setSelectedId(null);
        loadEntriesForTab(activeInfo.tabId);
      });
    };

    const onUpdated = (tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (changeInfo.url) {
        setActiveTabId((currentId) => {
          if (currentId === tabId) {
            setActiveHost(getHostname(changeInfo.url));
          }
          return currentId;
        });
      }
    };

    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);

    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [loadEntriesForTab]);

  // Listen for live GraphQL events from background
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

    const onMessage = (message: RuntimeMessage) => {
      if (message.type === 'GQL_NEW_ENTRIES' && message.tabId === activeTabId) {
        setEntries((prev) => [...prev, ...message.entries]);
      } else if (message.type === 'GQL_TAB_CLEARED' && message.tabId === activeTabId) {
        setEntries([]);
        setSelectedId(null);
      }
    };

    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [activeTabId]);

  const handleClear = () => {
    if (activeTabId === null) return;
    setEntries([]);
    setSelectedId(null);
    chrome.runtime?.sendMessage({
      type: 'CLEAR_TAB_ENTRIES',
      tabId: activeTabId,
    } satisfies RuntimeMessage);
  };

  const handleTogglePreserveLog = () => {
    const next = !preserveLog;
    setPreserveLog(next);
    chrome.runtime?.sendMessage({
      type: 'SET_PRESERVE_LOG',
      preserveLog: next,
    } satisfies RuntimeMessage);
  };

  const selectedEntry = selectedId ? entries.find((e) => e.id === selectedId) ?? null : null;

  const themeTitle =
    themePref === 'auto'
      ? 'Tema: Automático (clic para cambiar)'
      : themePref === 'dark'
        ? 'Tema: Oscuro (clic para cambiar)'
        : 'Tema: Claro (clic para cambiar)';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Hexagon size={14} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <span className="brand-title">GraphViewer</span>
            <span className="brand-subtitle" title={activeHost}>
              {activeHost}
            </span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className={`icon-btn ${preserveLog ? 'active' : ''}`}
            onClick={handleTogglePreserveLog}
            title="Preserve log: conservar consultas al recargar la página"
          >
            <Pin size={13} />
            Preserve
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={handleClear}
            disabled={entries.length === 0}
            title="Limpiar lista"
          >
            <Trash2 size={14} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={cycleTheme}
            title={themeTitle}
          >
            {themePref === 'auto' ? (
              <Monitor size={14} />
            ) : themePref === 'dark' ? (
              <Moon size={14} />
            ) : (
              <Sun size={14} />
            )}
          </button>
        </div>
      </header>

      {selectedEntry ? (
        <OperationDetail entry={selectedEntry} onBack={() => setSelectedId(null)} />
      ) : (
        <OperationList
          entries={entries}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filter={filter}
          onFilterChange={setFilter}
          onSelect={(entry) => setSelectedId(entry.id)}
        />
      )}
    </div>
  );
}
