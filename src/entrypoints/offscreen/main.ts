import { browser } from 'wxt/browser';
import {
  OFFSCREEN_CREATE_BLOB_URL_MESSAGE,
  OFFSCREEN_REVOKE_BLOB_URL_MESSAGE,
  type OffscreenCreateBlobUrlMessage,
  type OffscreenCreateBlobUrlResponse,
  type OffscreenRevokeBlobUrlMessage,
} from '@/services/backupDownload';

const AUTO_REVOKE_MS = 5 * 60_000;
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleRevoke(url: string): void {
  const timer = setTimeout(() => {
    URL.revokeObjectURL(url);
    pendingTimers.delete(url);
  }, AUTO_REVOKE_MS);
  pendingTimers.set(url, timer);
}

browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = (message as { type?: string } | null)?.type;

  if (type === OFFSCREEN_CREATE_BLOB_URL_MESSAGE) {
    try {
      const { payload } = message as OffscreenCreateBlobUrlMessage;
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      scheduleRevoke(url);
      const response: OffscreenCreateBlobUrlResponse = { url };
      sendResponse(response);
    } catch (e) {
      sendResponse({ error: e instanceof Error ? e.message : String(e) } satisfies OffscreenCreateBlobUrlResponse);
    }
    return;
  }

  if (type === OFFSCREEN_REVOKE_BLOB_URL_MESSAGE) {
    const { url } = message as OffscreenRevokeBlobUrlMessage;
    const timer = pendingTimers.get(url);
    if (timer) {
      clearTimeout(timer);
      pendingTimers.delete(url);
    }
    URL.revokeObjectURL(url);
    sendResponse({ ok: true });
    return;
  }

  return;
});
