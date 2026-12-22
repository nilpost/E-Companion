// A rejected sign-up must come back as a 400 with a message per field. The
// check fails before any query, so this needs no database.

import express from "express";
import request from "supertest";
import { expect, it, vi } from "vitest";

vi.mock("./storage", () => ({ storage: { sessionStore: undefined } }));

it("answers an invalid sign-up with a message for each field", async () => {
  process.env.SESSION_SECRET = "test-only-session-secret";
  const { setupAuth } = await import("./auth");
  const app = express();
  app.use(express.json());
  setupAuth(app);

  const res = await request(app).post("/api/register").send({ username: "a", email: 5 });

  expect(res.status).toBe(400);
  expect(res.body.message).toBe("Validation failed");
  expect(Object.keys(res.body.errors).sort()).toEqual(["email", "firstName", "lastName", "password"]);
});
