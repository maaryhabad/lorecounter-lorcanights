import { Hono } from "hono";
import { MatchRoom } from "./durable-objects/MatchRoom.ts";
import { structuredLogger } from "./middleware/logger.ts";
import { authRoutes } from "./routes/auth.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { contactRoutes } from "./routes/contacts.ts";
import { groupRoutes } from "./routes/groups.ts";
import { healthRoutes } from "./routes/health.ts";
import { roomRoutes } from "./routes/rooms.ts";
import { visionRoutes } from "./routes/vision.ts";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", structuredLogger);

app.route("/api/health", healthRoutes);
app.route("/api/auth", authRoutes);
app.route("/api/contacts", contactRoutes);
app.route("/api/catalog", catalogRoutes);
app.route("/api/rooms", roomRoutes);
app.route("/api/groups", groupRoutes);
app.route("/api/vision", visionRoutes);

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

export { app, MatchRoom };

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
