// What must never leave the server: password hashes, other people's contact
// details, and chat messages to anyone without a session and room access.
//
// The last block runs the real app against a real database. It is skipped
// unless TEST_DATABASE_URL points at a disposable Postgres with the schema
// pushed. It creates its own rows and does not clean up after itself.

import type { AddressInfo } from "net";
import express from "express";
import request from "supertest";
import { WebSocket } from "ws";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { publicPetColumns, publicUserColumns, toOwnUser, toPublicUser } from "@shared/public-user";
import { insertUserSchema } from "@shared/schema";
import { requestLogger } from "./request-log";

const dbUrl = process.env.TEST_DATABASE_URL;

vi.mock("./db", async () => {
  const { default: pg } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const schema = await import("@shared/schema");
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  return { pool, db: drizzle(pool, { schema }) };
});

describe("public fields", () => {
  it("lists only fields meant for other users", () => {
    expect(Object.keys(publicUserColumns).sort()).toEqual(
      ["avatar", "firstName", "id", "lastName", "role", "verified"],
    );
    expect(Object.keys(publicPetColumns).sort()).toEqual(
      ["avatar", "breed", "id", "name", "species"],
    );
  });

  it("strips everything else from a full row", () => {
    const row = { id: 1, firstName: "A", lastName: "B", avatar: null, role: "owner", verified: false,
      password: "hash", email: "a@example.com", phone: "1", location: "x" } as any;
    expect(Object.keys(toPublicUser(row)).sort()).toEqual(Object.keys(publicUserColumns).sort());
    expect(toOwnUser(row)).not.toHaveProperty("password");
    expect(toOwnUser(row)).toHaveProperty("email");
  });

  it("does not let a new account mark itself as verified", () => {
    const parsed = insertUserSchema.parse({ username: "a", password: "b", email: "a@example.com",
      firstName: "A", lastName: "B", verified: true });
    expect(parsed).not.toHaveProperty("verified");
  });
});

describe("request log", () => {
  it("contains no response body", async () => {
    const lines: string[] = [];
    const app = express();
    app.use(requestLogger((line) => lines.push(line)));
    app.get("/api/user", (_req, res) => res.json({ password: "hash", email: "a@example.com" }));
    await request(app).get("/api/user").expect(200);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^GET \/api\/user 200 in \d+ms$/);
  });
});

describe.skipIf(!dbUrl)("with a database", () => {
  const tag = `t${Date.now()}`;
  let server: import("http").Server;
  let pool: import("pg").Pool;
  let port: number;

  beforeAll(async () => {
    process.env.SESSION_SECRET = "test-only-session-secret";
    const { registerRoutes } = await import("./routes");
    ({ pool } = (await import("./db")) as any);
    const app = express();
    app.use(express.json());
    server = registerRoutes(app);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    server?.closeAllConnections();
    await new Promise((done) => server?.close(done));
    await pool?.end();
  });

  async function account(name: string) {
    const agent = request.agent(server);
    const res = await agent.post("/api/register").send({
      username: `${tag}${name}`, password: `pw-${name}`, email: `${tag}${name}@example.com`,
      firstName: name, lastName: "Test", phone: "SECRET-PHONE", location: "SECRET-PLACE",
    });
    expect(res.status).toBe(201);
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    return { agent, id: res.body.id as number, body: res.body, cookie: cookie.split(";")[0] };
  }

  async function room(isPrivate: boolean) {
    const { rows } = await pool.query(
      "INSERT INTO chat_rooms (name, type, is_private) VALUES ($1, 'general', $2) RETURNING id",
      [`${tag} room`, isPrivate],
    );
    return rows[0].id as number;
  }

  function connect(headers: Record<string, string> = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
    const seen: any[] = [];
    ws.on("message", (data) => seen.push(JSON.parse(data.toString())));
    const outcome = new Promise<number>((done, fail) => {
      ws.on("open", () => done(101));
      ws.on("unexpected-response", (_req, res) => { done(res.statusCode!); ws.terminate(); });
      ws.on("error", fail);
    });
    return { ws, seen, outcome };
  }

  const SENSITIVE = /SECRET-PHONE|SECRET-PLACE|SECRET-NOTE|"password"|"email"|[0-9a-f]{128}\./;

  it("never returns a password hash to the account holder", async () => {
    const { agent, body } = await account("self");
    expect(body).not.toHaveProperty("password");
    const login = await agent.post("/api/login").send({ username: `${tag}self`, password: "pw-self" });
    expect(login.status).toBe(200);
    expect(login.body).not.toHaveProperty("password");
    const me = await agent.get("/api/user").expect(200);
    expect(me.body).not.toHaveProperty("password");
    expect(me.body.email).toBe(`${tag}self@example.com`);
  });

  it("hides private fields of other users in every shared response", async () => {
    const author = await account("author");
    const reader = await account("reader");
    const pet = await author.agent.post("/api/pets")
      .send({ name: "Rex", breed: "Mix", species: "dog", medicalNotes: "SECRET-NOTE" }).expect(201);
    const post = await author.agent.post("/api/posts")
      .send({ content: "hello", petId: pet.body.id }).expect(201);
    await author.agent.post(`/api/posts/${post.body.id}/comments`).send({ content: "hi" }).expect(201);
    await author.agent.post("/api/providers").send({ businessName: "Walks" }).expect(201);
    const roomId = await room(false);
    await author.agent.post(`/api/chat/rooms/${roomId}/messages`).send({ content: "hey" }).expect(201);
    await reader.agent.post("/api/appointments").send({ providerId: author.id, serviceType: "walking",
      title: "Walk", startTime: "2030-01-01T10:00:00Z", endTime: "2030-01-01T11:00:00Z" }).expect(201);

    for (const path of ["/api/posts", `/api/posts/${post.body.id}`, "/api/providers",
      "/api/appointments", `/api/chat/rooms/${roomId}/messages`]) {
      const res = await reader.agent.get(path).expect(200);
      expect(JSON.stringify(res.body), path).toContain('"firstName":"author"');
      expect(JSON.stringify(res.body), path).not.toMatch(SENSITIVE);
    }
  });

  it("does not attach somebody else's pet to a post or appointment", async () => {
    const owner = await account("petowner");
    const other = await account("petthief");
    const pet = await owner.agent.post("/api/pets").send({ name: "Mia", breed: "Mix", species: "cat" });
    await other.agent.post("/api/posts").send({ content: "x", petId: pet.body.id }).expect(403);
    await other.agent.post("/api/appointments").send({ petId: pet.body.id, serviceType: "vet", title: "x",
      startTime: "2030-01-01T10:00:00Z", endTime: "2030-01-01T11:00:00Z" }).expect(403);
  });

  it("refuses chat sockets without a valid session or from another site", async () => {
    const user = await account("socket");
    expect(await connect().outcome).toBe(401);
    expect(await connect({ cookie: "connect.sid=s%3Aforged.signature" }).outcome).toBe(401);
    expect(await connect({ cookie: user.cookie, origin: "https://evil.example" }).outcome).toBe(403);
  });

  it("delivers messages to members of the room only, without private fields", async () => {
    const sender = await account("sender");
    const listener = await account("listener");
    const open = await room(false);
    const closed = await room(true);
    await pool.query("INSERT INTO chat_participants (room_id, user_id) VALUES ($1, $2)", [closed, sender.id]);

    const client = connect({ cookie: listener.cookie, origin: `http://127.0.0.1:${port}` });
    expect(await client.outcome).toBe(101);
    client.ws.send(JSON.stringify({ type: "join_room", roomId: closed }));
    client.ws.send(JSON.stringify({ type: "join_room", roomId: String(open) }));
    client.ws.send("not json");
    client.ws.send(JSON.stringify({ type: "join_room", roomId: open }));
    await vi.waitFor(() => expect(client.seen).toHaveLength(2));
    expect(client.seen).toEqual(expect.arrayContaining([
      { type: "join_denied", roomId: closed }, { type: "joined", roomId: open }]));

    await listener.agent.get(`/api/chat/rooms/${closed}/messages`).expect(404);
    await listener.agent.post(`/api/chat/rooms/${closed}/messages`).send({ content: "x" }).expect(404);
    await sender.agent.post(`/api/chat/rooms/${closed}/messages`).send({ content: "private" }).expect(201);
    await sender.agent.post(`/api/chat/rooms/${open}/messages`).send({ content: "public" }).expect(201);
    await vi.waitFor(() => expect(client.seen).toHaveLength(3));

    expect(client.seen[2].message.content).toBe("public");
    expect(client.seen[2].message.sender.firstName).toBe("sender");
    expect(JSON.stringify(client.seen)).not.toMatch(SENSITIVE);
    client.ws.close();
  });
});
