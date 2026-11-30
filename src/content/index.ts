import { WINDOW_MESSAGE_SOURCE, type RuntimeMessage, type WindowCapturedMessage } from '../shared/types';

function isCapturedMessage(data: unknown): data is WindowCapturedMessage {
  if (typeof data !== 'object' || data === null) return false;
  const candidate = data as Partial<WindowCapturedMessage>;
  return (
    candidate.source === WINDOW_MESSAGE_SOURCE &&
    candidate.type === 'GQL_CAPTURED' &&
    Array.isArray(candidate.entries)
  );
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window) return;
  if (!isCapturedMessage(event.data)) return;

  const message: RuntimeMessage = {
    type: 'GQL_CAPTURED',
    entries: event.data.entries,
  };

  try {
    chrome.runtime.sendMessage(message).catch(() => {
      // Extension context may be reloading or no listeners yet
    });
  } catch {
    // Ignore invalidated extension context
  }
});
