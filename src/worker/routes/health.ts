import { Hono } from "hono";
import { getCatalogCount } from "../db/queries.ts";

export const healthRoutes = new Hono<{ Bindings: Env }>();

healthRoutes.get("/", async (c) => {
  try {
    const catalogCount = await getCatalogCount(c.env.DB);
    return c.json({
      status: "ok",
      service: "lorecounter-lorcanights",
      env: c.env.APP_ENV ?? "development",
      d1: "connected",
      catalogCount,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return c.json(
      {
        status: "degraded",
        service: "lorecounter-lorcanights",
        d1: "error",
        error: err instanceof Error ? err.message : "Database unavailable",
        timestamp: new Date().toISOString(),
      },
      503,
    );
  }
});
