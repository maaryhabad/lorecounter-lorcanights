import { Hono } from "hono";
import { structuredLogger } from "./middleware/logger.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { healthRoutes } from "./routes/health.ts";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", structuredLogger);

app.route("/api/health", healthRoutes);
app.route("/api/catalog", catalogRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.text("Not found", 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      level: "error",
      message: err.message,
      path: c.req.path,
      timestamp: new Date().toISOString(),
    }),
  );
  return c.json({ error: "Internal server error" }, 500);
});

export { app };

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
