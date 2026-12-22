import { ServerResponse, type IncomingMessage, type Server } from "http";
import type { RequestHandler } from "express";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";

// Real-time chat. The HTTP upgrade does not pass through Express, so the
// session is checked here before the socket is accepted, and room access is
// checked again for every join.

function sessionUserId(
  sessionMiddleware: RequestHandler,
  req: IncomingMessage,
): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    sessionMiddleware(req as any, new ServerResponse(req) as any, (err?: unknown) => {
      if (err) return reject(err);
      const id = (req as any).session?.passport?.user;
      resolve(typeof id === "number" ? id : undefined);
    });
  });
}

function isSameOrigin(req: IncomingMessage): boolean {
  const { origin, host } = req.headers;
  if (!origin) return true; // not a browser; the session is still required
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function setupChatSocket(httpServer: Server, sessionMiddleware: RequestHandler) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const roomClients = new Map<number, Set<WebSocket>>();

  httpServer.on("upgrade", async (req, socket, head) => {
    // Other upgrades on this server (Vite's hot reload) are not ours.
    if ((req.url ?? "").split("?")[0] !== "/ws") return;

    const reject = (status: string) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    };
    socket.on("error", () => socket.destroy());

    try {
      if (!isSameOrigin(req)) return reject("403 Forbidden");
      const userId = await sessionUserId(sessionMiddleware, req);
      if (userId === undefined || !(await storage.getUser(userId))) {
        return reject("401 Unauthorized");
      }
      wss.handleUpgrade(req, socket, head, (ws) => accept(ws, userId));
    } catch (error) {
      console.error("WebSocket upgrade error:", error);
      reject("500 Internal Server Error");
    }
  });

  function accept(ws: WebSocket, userId: number) {
    const joined = new Set<number>();

    ws.on("error", () => ws.terminate());
    ws.on("close", () => {
      joined.forEach((roomId) => {
        const clients = roomClients.get(roomId);
        clients?.delete(ws);
        if (clients?.size === 0) roomClients.delete(roomId);
      });
    });

    ws.on("message", async (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message?.type !== "join_room") return;

        const roomId = message.roomId;
        if (!Number.isSafeInteger(roomId) || roomId < 1) return;
        if (!(await storage.canAccessChatRoom(userId, roomId))) {
          ws.send(JSON.stringify({ type: "join_denied", roomId }));
          return;
        }
        if (ws.readyState !== WebSocket.OPEN) return;

        if (!roomClients.has(roomId)) roomClients.set(roomId, new Set());
        roomClients.get(roomId)!.add(ws);
        joined.add(roomId);
        ws.send(JSON.stringify({ type: "joined", roomId }));
      } catch (error) {
        console.error("WebSocket message error:", error);
      }
    });
  }

  return function broadcastToRoom(roomId: number, data: unknown) {
    const message = JSON.stringify(data);
    roomClients.get(roomId)?.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    });
  };
}
