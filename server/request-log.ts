import type { RequestHandler } from "express";

// Logs method, path, status and duration of API calls. Never bodies: responses
// carry account, pet and health data that does not belong in log storage.
export function requestLogger(log: (line: string) => void): RequestHandler {
  return (req, res, next) => {
    const start = Date.now();
    const path = req.path;
    res.on("finish", () => {
      if (path.startsWith("/api")) {
        log(`${req.method} ${path} ${res.statusCode} in ${Date.now() - start}ms`);
      }
    });
    next();
  };
}
