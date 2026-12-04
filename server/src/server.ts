import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  InterServerEvents,
  Participant,
  Poll,
  ServerToClientEvents,
  SocketData,
  Vote,
} from "./types.ts";

const PORT = Number(process.env.PORT) || 3001;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? "";

const ROOMS = ["Salle A", "Salle B", "Salle C"];

const participants = new Map<Participant["pseudo"], Participant>();
const connected = new Set<Participant["pseudo"]>();
const polls: Poll[] = [];
const votes: Vote[] = [];

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: ROOMS, participants: participants.size, polls: polls.length, votes: votes.length });
});

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
  cors: { origin: "*" },
});

io.use((socket, next) => {
  const pseudo: unknown = socket.handshake.auth.pseudo;
  if (typeof pseudo !== "string") {
    return next(new Error("Pseudo absent"));
  }
  const trimmed = pseudo.trim();
  if (trimmed === "") {
    return next(new Error("Pseudo vide"));
  }
  if (connected.has(trimmed)) {
    return next(new Error(`Le pseudo "${trimmed}" est déjà pris`));
  }
  socket.data.pseudo = trimmed;
  next();
});

function sendMembers(room: string) {
  const members = [...participants.values()]
    .filter((participant) => participant.room === room)
    .map((participant) => participant.pseudo);
  io.to(room).emit("room:members", members);
}

io.on("connection", (socket) => {
  const { pseudo } = socket.data;
  connected.add(pseudo);
  if (!participants.has(pseudo)) {
    participants.set(pseudo, { pseudo, room: null });
  }
  console.log(`[participant] connexion ${pseudo} (${socket.id})`);

  socket.emit("room:list", ROOMS);

  socket.on("room:join", (room, ack) => {
    const participant = participants.get(pseudo);
    if (!participant) return ack({ ok: false, error: "Participant inconnu" });
    if (!ROOMS.includes(room)) return ack({ ok: false, error: "Salle inconnue" });
    if (participant.room === room) return ack({ ok: false, error: "Vous êtes déjà dans cette salle" });

    const previousRoom = participant.room;
    if (previousRoom) socket.leave(previousRoom);
    socket.join(room);
    participant.room = room;
    if (previousRoom) sendMembers(previousRoom);
    sendMembers(room);
    ack({ ok: true, data: room });
  });

  socket.on("room:leave", (ack) => {
    const participant = participants.get(pseudo);
    if (!participant?.room) return ack({ ok: false, error: "Vous n'êtes dans aucune salle" });

    const previousRoom = participant.room;
    socket.leave(previousRoom);
    participant.room = null;
    sendMembers(previousRoom);
    ack({ ok: true, data: null });
  });

  socket.on("disconnect", (reason) => {
    connected.delete(pseudo);
    const participant = participants.get(pseudo);
    if (participant?.room) {
      const previousRoom = participant.room;
      participant.room = null;
      sendMembers(previousRoom);
    }
    console.log(`[participant] déconnexion ${pseudo} (${reason})`);
  });
});

const admin = io.of("/admin");

admin.use((socket, next) => {
  const token: unknown = socket.handshake.auth.token;
  if (typeof token !== "string" || token === "") {
    return next(new Error("Token absent"));
  }
  if (token !== ADMIN_TOKEN) {
    return next(new Error("Token invalide"));
  }
  next();
});

admin.on("connection", (socket) => {
  console.log(`[admin] connexion ${socket.id}`);
});

httpServer.listen(PORT, () => {
  console.log(`Serveur sur http://localhost:${PORT}`);
  if (!ADMIN_TOKEN) console.warn("ADMIN_TOKEN non défini");
});
