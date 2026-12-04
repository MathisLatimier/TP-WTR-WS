import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  Participant,
  Poll,
  ServerToClientEvents,
  Vote,
} from "./types.ts";

const PORT = Number(process.env.PORT) || 3001;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? "";

const ROOMS = ["Salle A", "Salle B", "Salle C"];

const participants = new Map<Participant["pseudo"], Participant>();
const polls: Poll[] = [];
const votes: Vote[] = [];

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: ROOMS, participants: participants.size, polls: polls.length, votes: votes.length });
});

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: "*" },
});

io.on("connection", (socket) => {
  console.log(`[participant] connexion ${socket.id}`);

  socket.on("disconnect", (reason) => {
    console.log(`[participant] déconnexion ${socket.id} (${reason})`);
  });
});

const admin = io.of("/admin");
admin.on("connection", (socket) => {
  console.log(`[admin] connexion ${socket.id}`);
});

httpServer.listen(PORT, () => {
  console.log(`Serveur sur http://localhost:${PORT}`);
  if (!ADMIN_TOKEN) console.warn("ADMIN_TOKEN non défini");
});
