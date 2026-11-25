/** Self-service account routes (/api/me/*): interface preferences, the
 *  email-change flow and session control. Auth guard and rate limits
 *  stay here (HTTP policy); domain logic lives in auth.service. */

import type { FastifyInstance } from "fastify";
import { authGuard } from "../auth/guards";
import {
  confirmEmailChange,
  requestEmailChange,
  signOutOthers,
  updatePreferences,
} from "../services/auth.service";

export function registerAccountRoutes(
  app: FastifyInstance,
  deps: { jwtSecret: Uint8Array },
) {
  const guarded = { preHandler: authGuard(deps) };
  // Rate limits are per IP — a whole office can share one — so they stay
  // loose; the per-account cooldown in the service is what stops one
  // user from mailing in a loop.
  const sendMail = {
    preHandler: authGuard(deps),
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
  };

  app.patch<{
    Body: { locale?: string | null; theme?: string | null };
  }>("/api/me/preferences", guarded, async (request) => {
    await updatePreferences(request.user!.id, request.body ?? {});
    return { ok: true };
  });

  // Step 1: a 6-digit code goes to the NEW address.
  app.post<{ Body: { email?: string } }>(
    "/api/me/email",
    sendMail,
    async (request) => {
      await requestEmailChange(request.user!.id, request.body?.email);
      return { ok: true };
    },
  );

  // Step 2: confirm the code (it is a 6-digit secret, so guess-limited).
  app.post<{ Body: { code?: string } }>(
    "/api/me/email/confirm",
    {
      preHandler: authGuard(deps),
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    },
    async (request) => ({
      ok: true,
      email: await confirmEmailChange(request.user!.id, request.body?.code),
    }),
  );

  // Sign out every other device; the calling one stays signed in.
  app.post<{ Body: { refreshToken?: string } }>(
    "/api/me/sessions/revoke-others",
    guarded,
    async (request) => ({
      revoked: await signOutOthers(
        request.user!.id,
        request.body?.refreshToken,
      ),
    }),
  );
}
