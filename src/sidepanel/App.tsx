import { useCallback, useEffect, useRef, useState } from 'react';
import { Hexagon, Monitor, Moon, Pin, Sun, Trash2 } from 'lucide-react';
import type { GraphQLOperationEntry, RuntimeMessage, ThemePreference } from '../shared/types';
import { OperationDetail, type DetailTab } from './components/OperationDetail';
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
  const [selectedIdByTab, setSelectedIdByTab] = useState<Record<number, string | null>>({});
  const [detailTabByTab, setDetailTabByTab] = useState<Record<number, DetailTab>>({});
  const [preserveLog, setPreserveLog] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filter, setFilter] = useState<OperationFilter>('all');
  const [themePref, setThemePref] = useState<ThemePreference>('auto');

  const activeTabIdRef = useRef<number | null>(null);
  const currentWindowIdRef = useRef<number | null>(null);
  const entriesCacheRef = useRef<Map<number, GraphQLOperationEntry[]>>(new Map());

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

    // Immediately show cached entries for this tab to avoid flicker while syncing
    const cached = entriesCacheRef.current.get(tabId);
    if (cached) {
      setEntries(cached);
    } else {
      setEntries([]);
    }

    chrome.runtime.sendMessage(
      { type: 'GET_TAB_ENTRIES', tabId } satisfies RuntimeMessage,
      (response?: { entries?: GraphQLOperationEntry[]; preserveLog?: boolean }) => {
        if (chrome.runtime.lastError) return;
        if (response) {
          const fetched = response.entries ?? [];
          entriesCacheRef.current.set(tabId, fetched);
          if (activeTabIdRef.current === tabId) {
            setEntries(fetched);
          }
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
          activeTabIdRef.current = tab.id;
          currentWindowIdRef.current = tab.windowId ?? null;
          setActiveTabId(tab.id);
          setActiveHost(getHostname(tab.url));
          loadEntriesForTab(tab.id);
        }
      });
    };

    syncActiveTab();

    const onActivated = (activeInfo: chrome.tabs.TabActiveInfo) => {
      if (
        currentWindowIdRef.current !== null &&
        activeInfo.windowId !== currentWindowIdRef.current
      ) {
        return;
      }

      chrome.tabs.get(activeInfo.tabId, (tab) => {
        if (chrome.runtime.lastError) return;
        activeTabIdRef.current = activeInfo.tabId;
        setActiveTabId(activeInfo.tabId);
        setActiveHost(getHostname(tab?.url));
        loadEntriesForTab(activeInfo.tabId);
      });
    };

    const onUpdated = (tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (changeInfo.url && activeTabIdRef.current === tabId) {
        setActiveHost(getHostname(changeInfo.url));
      }
    };

    const onRemoved = (tabId: number) => {
      entriesCacheRef.current.delete(tabId);
      setSelectedIdByTab((prev) => {
        if (!(tabId in prev)) return prev;
        const next = { ...prev };
        delete next[tabId];
        return next;
      });
      setDetailTabByTab((prev) => {
        if (!(tabId in prev)) return prev;
        const next = { ...prev };
        delete next[tabId];
        return next;
      });
    };

    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);

    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
    };
  }, [loadEntriesForTab]);

  // Listen for live GraphQL events from background
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

    const onMessage = (message: RuntimeMessage) => {
      if (message.type === 'GQL_NEW_ENTRIES') {
        const prevForTab = entriesCacheRef.current.get(message.tabId) ?? [];
        const merged = [...prevForTab, ...message.entries];
        entriesCacheRef.current.set(message.tabId, merged);

        if (message.tabId === activeTabIdRef.current) {
          setEntries(merged);
        }
      } else if (message.type === 'GQL_TAB_CLEARED') {
        entriesCacheRef.current.set(message.tabId, []);
        setSelectedIdByTab((prev) => ({ ...prev, [message.tabId]: null }));
        if (message.tabId === activeTabIdRef.current) {
          setEntries([]);
        }
      }
    };

    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, []);

  const handleSelectEntry = (id: string | null) => {
    if (activeTabId === null) return;
    setSelectedIdByTab((prev) => ({ ...prev, [activeTabId]: id }));
  };

  const handleDetailTabChange = (tab: DetailTab) => {
    if (activeTabId === null) return;
    setDetailTabByTab((prev) => ({ ...prev, [activeTabId]: tab }));
  };

  const handleClear = () => {
    if (activeTabId === null) return;
    entriesCacheRef.current.set(activeTabId, []);
    setEntries([]);
    setSelectedIdByTab((prev) => ({ ...prev, [activeTabId]: null }));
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

  const selectedId = activeTabId !== null ? selectedIdByTab[activeTabId] ?? null : null;
  const activeDetailTab: DetailTab =
    activeTabId !== null ? detailTabByTab[activeTabId] ?? 'query' : 'query';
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
        <OperationDetail
          key={selectedEntry.id}
          entry={selectedEntry}
          onBack={() => handleSelectEntry(null)}
          activeTab={activeDetailTab}
          onActiveTabChange={handleDetailTabChange}
        />
      ) : (
        <OperationList
          entries={entries}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filter={filter}
          onFilterChange={setFilter}
          onSelect={(entry) => handleSelectEntry(entry.id)}
        />
      )}
    </div>
  );
}
