import { Hono } from "hono";
import {
  createRoomRequestSchema,
  cryptoRng,
  formatRoomCode,
  generateShortCode,
  nextSessionMatchRequestSchema,
} from "../../domain/index.ts";
import { rateLimit } from "../middleware/rateLimit.ts";

export const roomRoutes = new Hono<{ Bindings: Env }>();

roomRoutes.post(
  "/",
  rateLimit({ keyPrefix: "rooms:create", maxRequests: 30, windowMs: 60_000 }),
  async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = createRoomRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid room configuration", details: parsed.error.flatten() }, 400);
    }

    const roomCode = generateShortCode("LORC", cryptoRng);
    const stub = c.env.MATCH_ROOM.getByName(roomCode);
    const payload = await stub.initRoom(roomCode, parsed.data.config, parsed.data.groupId ?? null);

    return c.json(payload, 201);
  },
);

roomRoutes.post("/:code/next-match", async (c) => {
  const code = formatRoomCode(c.req.param("code"));
  if (!/^LORC-[A-Z0-9]{4}$/.test(code)) {
    return c.json({ error: "Invalid room code format" }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = nextSessionMatchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid match configuration", details: parsed.error.flatten() }, 400);
  }

  const stub = c.env.MATCH_ROOM.getByName(code);
  const payload = await stub.startNextMatchInSession(parsed.data.config);
  if (!payload) {
    return c.json({ error: "Session room not found" }, 404);
  }

  return c.json(payload, 200);
});

roomRoutes.get("/:code", async (c) => {
  const code = formatRoomCode(c.req.param("code"));
  if (!/^LORC-[A-Z0-9]{4}$/.test(code)) {
    return c.json({ error: "Invalid room code format" }, 400);
  }

  const stub = c.env.MATCH_ROOM.getByName(code);
  const snapshot = await stub.getRoomState();
  if (!snapshot) {
    return c.json({ error: "Room not found" }, 404);
  }

  return c.json(snapshot);
});

roomRoutes.get("/:code/ws", async (c) => {
  const code = formatRoomCode(c.req.param("code"));
  if (!/^LORC-[A-Z0-9]{4}$/.test(code)) {
    return c.json({ error: "Invalid room code format" }, 400);
  }

  const upgrade = c.req.header("Upgrade");
  if (upgrade?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected WebSocket upgrade" }, 426);
  }

  const stub = c.env.MATCH_ROOM.getByName(code);
  return stub.fetch(c.req.raw);
});
