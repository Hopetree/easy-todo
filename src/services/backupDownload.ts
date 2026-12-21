import { browser } from 'wxt/browser';

export const OFFSCREEN_CREATE_BLOB_URL_MESSAGE = 'easy-todo-offscreen-create-blob-url';
export const OFFSCREEN_REVOKE_BLOB_URL_MESSAGE = 'easy-todo-offscreen-revoke-blob-url';

export interface DownloadResult {
  ok: boolean;
  error?: string;
  downloadId?: number;
  filename?: string;
}

export interface OffscreenCreateBlobUrlMessage {
  type: typeof OFFSCREEN_CREATE_BLOB_URL_MESSAGE;
  payload: string;
}

export interface OffscreenRevokeBlobUrlMessage {
  type: typeof OFFSCREEN_REVOKE_BLOB_URL_MESSAGE;
  url: string;
}

export interface OffscreenCreateBlobUrlResponse {
  url?: string;
  error?: string;
}

const DOWNLOAD_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// 轮询 downloads.search，只有 state=complete 且文件实际存在才算成功
export async function waitForDownloadCompletion(downloadId: number): Promise<DownloadResult> {
  const deadline = Date.now() + DOWNLOAD_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      const items = await browser.downloads.search({ id: downloadId });
      const item = items[0];

      if (item) {
        if (item.state === 'complete') {
          if (item.exists === false) {
            return {
              ok: false,
              error: '下载完成但文件未写入磁盘',
              downloadId,
              filename: item.filename,
            };
          }
          return { ok: true, downloadId, filename: item.filename };
        }

        if (item.state === 'interrupted') {
          return {
            ok: false,
            error: item.error ? `下载被中断：${item.error}` : '下载被中断',
            downloadId,
            filename: item.filename,
          };
        }
      }
    } catch (e) {
      console.warn('[easy-todo] 查询下载状态失败:', e);
    }

    await sleep(POLL_INTERVAL_MS);
  }

  return { ok: false, error: '下载超时，未确认文件写入完成', downloadId };
}

async function downloadWithUrl(url: string, filename: string): Promise<DownloadResult> {
  try {
    const downloadId = await browser.downloads.download({
      url,
      filename,
      conflictAction: 'overwrite',
      saveAs: false,
    });
    return await waitForDownloadCompletion(downloadId);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// 在具备 DOM/Blob 能力的上下文（popup / Firefox background page）使用 blob: URL 下载
export async function downloadViaBlobUrl(payload: string, filename: string): Promise<DownloadResult> {
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  try {
    return await downloadWithUrl(url, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function downloadViaDataUrl(payload: string, filename: string): Promise<DownloadResult> {
  const url = `data:application/json;base64,${encodeBase64Utf8(payload)}`;
  return downloadWithUrl(url, filename);
}

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  const offscreen = browser.offscreen;
  if (!offscreen) throw new Error('当前浏览器不支持 offscreen API');

  if (typeof offscreen.hasDocument === 'function' && (await offscreen.hasDocument())) {
    return;
  }

  if (!creatingOffscreen) {
    creatingOffscreen = offscreen
      .createDocument({
        url: 'offscreen.html',
        reasons: ['BLOBS'],
        justification: '创建备份文件的 Blob URL 并确认下载完成',
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        if (message.includes('Only a single offscreen document')) return;
        throw e;
      })
      .finally(() => {
        creatingOffscreen = null;
      });
  }

  await creatingOffscreen;
}

async function createBlobUrlViaOffscreen(payload: string): Promise<string> {
  await ensureOffscreenDocument();

  const message: OffscreenCreateBlobUrlMessage = {
    type: OFFSCREEN_CREATE_BLOB_URL_MESSAGE,
    payload,
  };
  const response = (await browser.runtime.sendMessage(
    message,
  )) as OffscreenCreateBlobUrlResponse | undefined;

  if (!response?.url) {
    throw new Error(response?.error ?? '离屏页面创建 Blob URL 失败');
  }
  return response.url;
}

async function revokeBlobUrlViaOffscreen(url: string): Promise<void> {
  try {
    const message: OffscreenRevokeBlobUrlMessage = {
      type: OFFSCREEN_REVOKE_BLOB_URL_MESSAGE,
      url,
    };
    await browser.runtime.sendMessage(message);
  } catch {
    // offscreen 已关闭时忽略
  }
}

// MV3 service worker 没有 URL.createObjectURL，由 offscreen 生成 blob URL 后回到后台下载
async function downloadViaOffscreen(payload: string, filename: string): Promise<DownloadResult> {
  const url = await createBlobUrlViaOffscreen(payload);
  try {
    return await downloadWithUrl(url, filename);
  } finally {
    await revokeBlobUrlViaOffscreen(url);
  }
}

// 优先 blob: URL；service worker 中通过 offscreen 文档生成，最后才回退 data URL
export async function downloadBackupFile(payload: string, filename: string): Promise<DownloadResult> {
  if (typeof URL.createObjectURL === 'function') {
    return downloadViaBlobUrl(payload, filename);
  }

  if (browser.offscreen) {
    try {
      return await downloadViaOffscreen(payload, filename);
    } catch (e) {
      console.warn('[easy-todo] 离屏下载失败，回退 data URL:', e);
    }
  }

  return downloadViaDataUrl(payload, filename);
}
