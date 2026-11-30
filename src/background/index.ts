import type { GraphQLOperationEntry, RuntimeMessage } from '../shared/types';

const MAX_ENTRIES_PER_TAB = 500;
const PRESERVE_LOG_STORAGE_KEY = 'gv_preserve_log';

const entriesByTab = new Map<number, GraphQLOperationEntry[]>();
let preserveLog = false;

function initSidePanelBehavior() {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.warn('[GraphViewer] setPanelBehavior error:', err));
}

chrome.runtime.onInstalled.addListener(() => {
  initSidePanelBehavior();
});

chrome.runtime.onStartup.addListener(() => {
  initSidePanelBehavior();
});

initSidePanelBehavior();

// Restore persisted preserveLog preference
chrome.storage.local.get([PRESERVE_LOG_STORAGE_KEY], (result) => {
  if (typeof result[PRESERVE_LOG_STORAGE_KEY] === 'boolean') {
    preserveLog = result[PRESERVE_LOG_STORAGE_KEY];
  }
});

function broadcastToSidePanel(message: RuntimeMessage) {
  chrome.runtime.sendMessage(message).catch(() => {
    // Side panel might not be open; ignore
  });
}

// Clear tab entries on page reload/navigation unless preserveLog is enabled
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && !preserveLog) {
    if (entriesByTab.has(tabId) && (entriesByTab.get(tabId)?.length ?? 0) > 0) {
      entriesByTab.set(tabId, []);
      broadcastToSidePanel({ type: 'GQL_TAB_CLEARED', tabId });
    }
  }
});

// Clean up memory when a tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  entriesByTab.delete(tabId);
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  switch (message.type) {
    case 'GQL_CAPTURED': {
      const tabId = sender.tab?.id;
      if (tabId === undefined) {
        sendResponse({ ok: false });
        return false;
      }

      const fullEntries: GraphQLOperationEntry[] = message.entries.map((entry) => ({
        ...entry,
        tabId,
      }));

      const existing = entriesByTab.get(tabId) ?? [];
      const updated = [...existing, ...fullEntries];
      if (updated.length > MAX_ENTRIES_PER_TAB) {
        updated.splice(0, updated.length - MAX_ENTRIES_PER_TAB);
      }
      entriesByTab.set(tabId, updated);

      broadcastToSidePanel({
        type: 'GQL_NEW_ENTRIES',
        tabId,
        entries: fullEntries,
      });

      sendResponse({ ok: true });
      return false;
    }

    case 'GET_TAB_ENTRIES': {
      sendResponse({
        entries: entriesByTab.get(message.tabId) ?? [],
        preserveLog,
      });
      return false;
    }

    case 'CLEAR_TAB_ENTRIES': {
      entriesByTab.set(message.tabId, []);
      broadcastToSidePanel({ type: 'GQL_TAB_CLEARED', tabId: message.tabId });
      sendResponse({ ok: true });
      return false;
    }

    case 'SET_PRESERVE_LOG': {
      preserveLog = Boolean(message.preserveLog);
      chrome.storage.local.set({ [PRESERVE_LOG_STORAGE_KEY]: preserveLog });
      sendResponse({ ok: true, preserveLog });
      return false;
    }

    case 'GET_PRESERVE_LOG': {
      sendResponse({ preserveLog });
      return false;
    }

    default:
      return false;
  }
});
