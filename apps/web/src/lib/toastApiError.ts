/** Report a failed request as a toast. A 401 is skipped: it means the
 *  session expired, and the shell already handles that path. */

import { toast } from "vue-sonner";
import { ApiError } from "@/api/client";

export function toastApiError(err: unknown): void {
  if (err instanceof ApiError && err.status === 401) return;
  toast.error(err instanceof ApiError ? err.message : String(err));
}
