import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  InterServerEvents,
  Participant,
  Poll,
  PollInput,
  PollResults,
  ServerToClientEvents,
  SocketData,
  Vote,
  VoteInput,
} from "./types.ts";

const PORT = Number(process.env.PORT) || 3001;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? "";

const ROOMS = ["Salle A", "Salle B", "Salle C"];

const participants = new Map<Participant["pseudo"], Participant>();
const connected = new Set<Participant["pseudo"]>();
const polls: Poll[] = [];
const votes: Vote[] = [];
let nextPollId = 1;

function findOpenPoll(room: string) {
  return polls.find((poll) => poll.room === room && poll.open);
}

function findLastPoll(room: string) {
  return polls.findLast((poll) => poll.room === room);
}

function validateVote(pseudo: Participant["pseudo"], input: VoteInput): string | null {
  if (!input) return "Vote invalide";
  const poll = polls.find((candidate) => candidate.id === input.pollId);
  if (!poll) return "Sondage inconnu";
  if (!poll.open) return "Le sondage est clos";
  if (participants.get(pseudo)?.room !== poll.room) return "Vous n'êtes pas dans la salle de ce sondage";
  if (!poll.choices.includes(input.choice)) return "Choix inconnu";
  if (votes.some((vote) => vote.pollId === poll.id && vote.pseudo === pseudo)) return "Vous avez déjà voté";
  return null;
}

function withResults(poll: Poll): PollResults {
  const results: PollResults["results"] = {};
  for (const choice of poll.choices) {
    results[choice] = votes.filter((vote) => vote.pollId === poll.id && vote.choice === choice).length;
  }
  return { poll, results };
}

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

    const lastPoll = findLastPoll(room);
    if (lastPoll?.open) socket.emit("poll:opened", withResults(lastPoll));
    else if (lastPoll) socket.emit("poll:closed", withResults(lastPoll));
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

  socket.on("poll:vote", (input, ack) => {
    const error = validateVote(pseudo, input);
    if (error) return ack({ ok: false, error });

    const vote: Vote = { pollId: input.pollId, pseudo, choice: input.choice };
    votes.push(vote);
    console.log(`[participant] ${pseudo} vote "${vote.choice}" au sondage #${vote.pollId}`);
    ack({ ok: true, data: vote });

    const poll = polls.find((candidate) => candidate.id === vote.pollId);
    if (!poll) return;
    const current = withResults(poll);
    io.to(poll.room).emit("poll:results", current);
    admin.emit("poll:results", current);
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

function validatePoll(input: PollInput): string | null {
  if (!input) return "Sondage invalide";
  if (!ROOMS.includes(input.room)) return "Salle inconnue";
  if (typeof input.question !== "string" || input.question.trim() === "") return "La question est vide";
  if (!Array.isArray(input.choices) || input.choices.length < 2 || input.choices.length > 4) {
    return "Il faut entre 2 et 4 choix";
  }
  const choices = input.choices.map((choice) => (typeof choice === "string" ? choice.trim() : ""));
  if (choices.includes("")) return "Un choix est vide";
  if (new Set(choices).size !== choices.length) return "Les choix doivent être différents";
  if (findOpenPoll(input.room)) return `Un sondage est déjà ouvert dans ${input.room}`;
  return null;
}

function sendPollList() {
  admin.emit("poll:list", polls.map(withResults));
}

admin.on("connection", (socket) => {
  console.log(`[admin] connexion ${socket.id}`);

  socket.emit("room:list", ROOMS);
  socket.emit("poll:list", polls.map(withResults));

  socket.on("poll:open", (input, ack) => {
    const error = validatePoll(input);
    if (error) return ack({ ok: false, error });

    const poll: Poll = {
      id: nextPollId++,
      room: input.room,
      question: input.question.trim(),
      choices: input.choices.map((choice) => choice.trim()),
      open: true,
    };
    polls.push(poll);
    io.to(poll.room).emit("poll:opened", withResults(poll));
    console.log(`[admin] sondage #${poll.id} ouvert dans ${poll.room}`);
    ack({ ok: true, data: poll });
    sendPollList();
  });

  socket.on("poll:close", (room, ack) => {
    if (!ROOMS.includes(room)) return ack({ ok: false, error: "Salle inconnue" });
    const poll = findOpenPoll(room);
    if (!poll) return ack({ ok: false, error: `Aucun sondage ouvert dans ${room}` });

    poll.open = false;
    const final = withResults(poll);
    io.to(room).emit("poll:closed", final);
    console.log(`[admin] sondage #${poll.id} clos dans ${room}`);
    ack({ ok: true, data: final });
    sendPollList();
  });
});

httpServer.listen(PORT, () => {
  console.log(`Serveur sur http://localhost:${PORT}`);
  if (!ADMIN_TOKEN) console.warn("ADMIN_TOKEN non défini");
});
