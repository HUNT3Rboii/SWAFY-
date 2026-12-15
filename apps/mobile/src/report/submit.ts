import { ApiError } from '@/api/api-error';
import type { Category, PresignedUpload, Report } from '@/api/client';
import { completePhotoUpload, createReport } from '@/api/reports';
import type { CapturedLocation } from '@/report/location';
import type { PreparedPhoto } from '@/report/photo';
import { isUploadExpired, UploadError, uploadPhoto } from '@/report/upload';

export type ReportDraft = {
  photo: PreparedPhoto;
  location: CapturedLocation;
  category: Category;
  description: string;
};

export type SubmitStep = 'creating' | 'uploading' | 'completing';

/**
 * What has already been done on the server for one draft.
 * The screen keeps it between attempts, so "Try again" continues where it stopped
 * instead of creating the same report twice.
 */
export type SubmitProgress = {
  report?: Report;
  upload?: PresignedUpload;
  uploaded: boolean;
};

export function emptyProgress(): SubmitProgress {
  return { uploaded: false };
}

/**
 * The three steps of the contract:
 * 1. POST /reports            -> report + presigned upload URL
 * 2. PUT photo to upload.url  -> the private quarantine bucket
 * 3. POST /reports/{id}/photo/complete -> photo safety check starts (photo_state: pending_check)
 *
 * onStep is called with the current step and its progress (0 to 1).
 */
export async function submitReport(
  draft: ReportDraft,
  progress: SubmitProgress,
  onStep: (step: SubmitStep, fraction: number) => void
): Promise<Report> {
  // 1. Create the report, unless a previous attempt already did and its URL is still valid.
  if (!progress.report || !progress.upload || (!progress.uploaded && isUploadExpired(progress.upload))) {
    onStep('creating', 0);
    const description = draft.description.trim();
    const created = await createReport({
      category: draft.category,
      latitude: draft.location.latitude,
      longitude: draft.location.longitude,
      ...(description ? { description } : {}),
      photo: {
        filename: draft.photo.filename,
        content_type: draft.photo.contentType,
        size_bytes: draft.photo.sizeBytes,
      },
    });
    progress.report = created.report;
    progress.upload = created.upload;
    progress.uploaded = false;
  }

  // 2. Upload the photo bytes.
  if (!progress.uploaded) {
    onStep('uploading', 0);
    await uploadPhoto(progress.upload, draft.photo.uri, (fraction) => onStep('uploading', fraction));
    progress.uploaded = true;
  }

  // 3. Tell the API the upload is finished (safe to repeat: the call is idempotent).
  onStep('completing', 0);
  const report = await completePhotoUpload(progress.report.id);
  progress.report = report;
  return report;
}

/** Turns any submit error into a sentence the citizen understands. */
export function submitErrorMessage(error: unknown): { message: string; sessionExpired: boolean } {
  if (error instanceof UploadError) {
    if (error.status === 0) {
      return { message: 'The photo could not be sent. Check your internet connection and try again.', sessionExpired: false };
    }
    return { message: 'The photo upload was refused. Please try again.', sessionExpired: false };
  }
  if (error instanceof ApiError) {
    switch (error.status) {
      case 0:
        return { message: 'Cannot reach the server. Check your internet connection and try again.', sessionExpired: false };
      case 401:
        return { message: 'Your session has expired. Please log in again.', sessionExpired: true };
      case 413:
        return { message: 'The photo is too large (maximum 10 MB). Please take it again.', sessionExpired: false };
      case 422:
        return { message: 'Some information is not valid. Please check the report and try again.', sessionExpired: false };
      case 429:
        return { message: 'You sent many reports in a short time. Please wait a moment and try again.', sessionExpired: false };
    }
  }
  return { message: 'Sending the report failed. Please try again.', sessionExpired: false };
}
