"use strict";

const { createReadStream } = require("node:fs");
const { stat } = require("node:fs/promises");
const { createServer } = require("node:http");
const { extname, resolve, sep } = require("node:path");
const { randomInt, randomUUID } = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");
const NeonRules = require("./public/neon-rules");

const publicRoot = resolve(__dirname, "public");
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
};
const roomLifetime = 45 * 60 * 1000;

async function route(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" }).end("ok");
      return;
    }
    const file = resolve(publicRoot, "." + (pathname === "/" ? "/index.html" : pathname));
    const type = contentTypes[extname(file)];
    if (!file.startsWith(publicRoot + sep) || !type) {
      res.writeHead(404).end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": info.size,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).on("error", () => res.destroy()).pipe(res);
  } catch (error) {
    res.writeHead(error instanceof URIError ? 400 : 404).end();
  }
}

function launch() {
  const rooms = new Map();
  const server = createServer(route);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });

  function send(socket, message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function publish(room) {
    const connected = room.players.map((player) => player?.socket?.readyState === WebSocket.OPEN);
    const ready = room.plans.map(Boolean);
    const names = room.players.map((player) => player?.name ?? "");
    room.players.forEach((player, seat) => send(player?.socket, {
      type: "state", state: room.state, connected, ready, seat, code: room.code, round: room.round,
      occupied: room.players.map(Boolean), names,
    }));
  }

  function resolveReadyTurn(room) {
    if (room.state.result || !room.state.rabbits.every((pos, seat) => pos === null ||
      (room.plans[seat] && room.players[seat]?.socket?.readyState === WebSocket.OPEN))) return;
    room.state = NeonRules.resolve(room.state, room.plans);
    room.plans = [null, null];
  }

  function roomCode() {
    let code;
    do {
      code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    } while (rooms.has(code));
    return code;
  }

  server.on("upgrade", (req, socket, head) => {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(req.headers.origin).host === req.headers.host;
    } catch {
      // Co-op connections are opened from the game's origin.
    }
    if (req.url !== "/neon/socket" || !sameOrigin || sockets.clients.size >= 200) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(req, socket, head, (client) => sockets.emit("connection", client));
  });

  sockets.on("connection", (socket) => {
    let room, seat;
    let budget = 24;
    let windowStart = Date.now();
    socket.alive = true;
    socket.on("error", () => {});
    socket.on("pong", () => { socket.alive = true; });

    const error = (message) => send(socket, { type: "error", message });

    function attach(joined, index, player) {
      room = joined;
      seat = index;
      const oldSocket = player.socket;
      player.socket = socket;
      room.players[index] = player;
      room.lastActive = Date.now();
      oldSocket?.close(4001, "Another tab resumed this seat");
      send(socket, { type: "session", code: room.code, token: player.token, seat });
      resolveReadyTurn(room);
      publish(room);
    }

    socket.on("message", (raw, binary) => {
      const now = Date.now();
      if (now - windowStart >= 1000) {
        budget = 24;
        windowStart = now;
      }
      if (--budget < 0) {
        socket.close(1008, "Too many messages");
        return;
      }
      let msg;
      try { msg = binary ? null : JSON.parse(raw.toString()); } catch { return; }
      if (!msg || typeof msg !== "object") return;

      if (!room) {
        if (msg.type === "create") {
          if (rooms.size >= 100) return error("All rooms are in use. Try again or play solo.");
          const code = roomCode();
          const opened = { code, players: [null, null], plans: [null, null], round: 0, state: NeonRules.start(), lastActive: now };
          rooms.set(code, opened);
          attach(opened, 0, { token: randomUUID(), socket: null, name: NeonRules.cleanName(msg.name) });
        } else if (msg.type === "join" || msg.type === "resume") {
          const joined = rooms.get(msg.code);
          if (!joined) return error("Room not found. Check the code or play solo.");
          if (msg.type === "resume") {
            const index = joined.players.findIndex((player) => player?.token === msg.token && player);
            if (index < 0) return error("This seat could not reconnect. Create a room or play solo.");
            const player = joined.players[index];
            if (typeof msg.name === "string") player.name = NeonRules.cleanName(msg.name);
            attach(joined, index, player);
          } else {
            if (joined.players[1]) return error("Both seats in this room are taken.");
            attach(joined, 1, { token: randomUUID(), socket: null, name: NeonRules.cleanName(msg.name) });
          }
        }
        return;
      }

      if (room.players[seat].socket !== socket || rooms.get(room.code) !== room) return;
      room.lastActive = now;
      if (msg.type === "leave") {
        if (room.state.rabbits[seat] === null) {
          socket.close();
          return;
        }
        rooms.delete(room.code);
        room.players.forEach((player) => send(player?.socket, {
          type: "ended", message: "A rabbit left the room. You can finish the run in solo.",
        }));
      } else if (msg.type === "rename" && typeof msg.name === "string") {
        room.players[seat].name = NeonRules.cleanName(msg.name);
        publish(room);
      } else if (msg.type === "restart" && room.state.result && msg.round === room.round) {
        const advance = msg.next === true && room.state.result === "won" && room.state.level + 1 < NeonRules.levels.length;
        room.state = NeonRules.start(room.state.level + Number(advance));
        room.plans = [null, null];
        room.round++;
        publish(room);
      } else if (msg.type === "plan" && !room.state.result && room.state.rabbits[seat] !== null && msg.round === room.round && msg.turn === room.state.turn &&
        NeonRules.actions.includes(msg.action) && !room.plans[seat]) {
        room.plans[seat] = msg.action;
        resolveReadyTurn(room);
        publish(room);
      }
    });

    socket.on("close", () => {
      if (!room || room.players[seat].socket !== socket || rooms.get(room.code) !== room) return;
      room.players[seat].socket = null;
      room.lastActive = Date.now();
      publish(room);
    });
  });

  const pulse = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) socket.terminate();
      else {
        socket.alive = false;
        socket.ping();
      }
    }
    for (const room of rooms.values()) {
      if (Date.now() - room.lastActive < roomLifetime) continue;
      room.players.forEach((player) => send(player?.socket, { type: "ended", message: "The idle room expired. You can finish the run in solo." }));
      rooms.delete(room.code);
    }
  }, 25_000).unref();

  function close(callback) {
    clearInterval(pulse);
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close(callback);
  }

  return { server, close };
}

if (require.main === module) {
  const app = launch();
  const port = Number(process.env.PORT ?? 8080);
  app.server.listen(port, process.env.HOST || "0.0.0.0", () => console.log(`Bunny Burrow listening on port ${port}`));
  process.once("SIGTERM", () => app.close());
  process.once("SIGINT", () => app.close());
}

module.exports = { launch };
