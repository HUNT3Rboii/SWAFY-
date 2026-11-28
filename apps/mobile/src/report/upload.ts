import { File, UploadType } from 'expo-file-system';

import type { PresignedUpload } from '@/api/client';

/** Thrown when the PUT to storage fails. status 0 = the storage could not be reached. */
export class UploadError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Photo upload failed (status ${status}).`);
    this.name = 'UploadError';
    this.status = status;
  }
}

/**
 * The mock API (Prism) answers with the contract's example URL, which does not exist.
 * In development only, we pretend that upload worked so the rest of the flow can be tested.
 * The real API returns a real MinIO/S3 URL, so this never triggers there.
 */
const MOCK_UPLOAD_URL = /^https:\/\/storage\.example\.com\//;

/** True when the presigned URL is too close to its expiry to start an upload. */
export function isUploadExpired(upload: PresignedUpload): boolean {
  const expiresAt = Date.parse(upload.expires_at);
  return Number.isFinite(expiresAt) && expiresAt - Date.now() < 30_000;
}

/**
 * Sends the photo file to the presigned URL.
 *
 * The URL is signed for this exact size and these exact headers, so we send the file bytes
 * as they are (not a form) with upload.headers unchanged.
 * onProgress receives a number between 0 and 1.
 */
export async function uploadPhoto(
  upload: PresignedUpload,
  fileUri: string,
  onProgress: (fraction: number) => void
): Promise<void> {
  if (__DEV__ && MOCK_UPLOAD_URL.test(upload.url)) {
    console.warn('Mock API: skipping the photo PUT to', upload.url);
    for (let i = 1; i <= 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 80));
      onProgress(i / 10);
    }
    return;
  }

  const task = new File(fileUri).createUploadTask(upload.url, {
    httpMethod: upload.method,
    uploadType: UploadType.BINARY_CONTENT,
    headers: upload.headers,
    onProgress: ({ bytesSent, totalBytes }) => {
      if (totalBytes > 0) onProgress(Math.min(bytesSent / totalBytes, 1));
    },
  });

  let status: number;
  try {
    status = (await task.uploadAsync()).status;
  } catch {
    throw new UploadError(0);
  }
  if (status < 200 || status >= 300) {
    throw new UploadError(status);
  }
  onProgress(1);
}
