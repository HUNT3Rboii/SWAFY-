import { call } from '@/api/api-error';
import {
  api,
  type Category,
  type CreateReportRequest,
  type CreateReportResponse,
  type Report,
  type ReportDetail,
} from '@/api/client';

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

/** GET /reports/{report_id}: used to follow photo_state after sending. */
export function getReport(reportId: string): Promise<ReportDetail> {
  return call(api.GET('/reports/{report_id}', { params: { path: { report_id: reportId } } }));
}

/** The owner accepts the AI suggestion. Only allowed once the photo is approved. */
export function confirmReportCategory(reportId: string): Promise<ReportDetail> {
  return call(
    api.POST('/reports/{report_id}/category/confirm', { params: { path: { report_id: reportId } } })
  );
}

/** The owner picks another category. Only allowed once the photo is approved. */
export function changeReportCategory(reportId: string, category: Category): Promise<ReportDetail> {
  return call(
    api.PATCH('/reports/{report_id}/category', {
      params: { path: { report_id: reportId } },
      body: { category },
    })
  );
}
