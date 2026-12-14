import type { MiddlewareHandler } from "hono";

export const structuredLogger: MiddlewareHandler = async (c, next) => {
  const start = Date.now();
  const requestId = c.req.header("cf-ray") ?? crypto.randomUUID();
  c.header("x-request-id", requestId);

  try {
    await next();
  } finally {
    const durationMs = Date.now() - start;
    const entry = {
      level: c.res.status >= 500 ? "error" : c.res.status >= 400 ? "warn" : "info",
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs,
      timestamp: new Date().toISOString(),
    };
    console.log(JSON.stringify(entry));
  }
};
