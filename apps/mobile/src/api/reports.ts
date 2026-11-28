import { call } from '@/api/api-error';
import { api, type CreateReportRequest, type CreateReportResponse, type Report } from '@/api/client';

/**
 * Report calls (docs/contracts/openapi.yaml):
 * POST /reports                               -> 201 { report, upload } (413 if the photo is too big)
 * POST /reports/{report_id}/photo/complete    -> 202 report, photo_state stays pending_check
 *
 * Between the two calls, the app PUTs the photo to upload.url (see src/report/upload.ts).
 */

export function createReport(body: CreateReportRequest): Promise<CreateReportResponse> {
  return call(api.POST('/reports', { body }));
}

export function completePhotoUpload(reportId: string): Promise<Report> {
  return call(
    api.POST('/reports/{report_id}/photo/complete', { params: { path: { report_id: reportId } } })
  );
}
