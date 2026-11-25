/** Source routes: thin adapters over the sources service. Mounting a
 *  server directory decides what gets indexed, so every route here is
 *  for content admins and up. */

import type { FastifyInstance } from "fastify";
import { authGuard, contentAdminGuard } from "../auth/guards";
import type { WorkerClient } from "../worker/client";
import {
  listSources,
  mountSource,
  removeSource,
  rescanSource,
} from "../services/sources.service";

export function registerSourceRoutes(
  app: FastifyInstance,
  deps: { worker: WorkerClient; jwtSecret: Uint8Array },
) {
  const guarded = {
    preHandler: [authGuard(deps), contentAdminGuard()],
  };

  app.get("/api/sources", guarded, async () => ({
    sources: await listSources(),
  }));

  app.post<{ Body: { rootPath?: string } }>(
    "/api/sources",
    guarded,
    async (request, reply) => {
      const source = await mountSource(
        request.body?.rootPath ?? "",
        deps.worker,
      );
      return reply.code(201).send({ source });
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/sources/:id",
    guarded,
    async (request) => ({
      ok: true,
      removedAssets: await removeSource(request.params.id),
    }),
  );

  app.post<{ Params: { id: string } }>(
    "/api/sources/:id/rescan",
    guarded,
    async (request) => {
      await rescanSource(request.params.id, deps.worker);
      return { ok: true };
    },
  );
}
