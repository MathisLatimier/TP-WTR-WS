import express from "express";
import { createServer } from "node:http";
import { Server, type Socket } from "socket.io";
import type {
  ClientToServerEvents,
  InterServerEvents,
  Participant,
  Poll,
  PollInput,
  PollResults,
  PrivateMessageInput,
  RoomStats,
  ServerToClientEvents,
  SocketData,
  Vote,
  VoteInput,
} from "./types.ts";

const PORT = Number(process.env.PORT) || 3001;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? "";

const ROOMS = ["Salle A", "Salle B", "Salle C"];

const participants = new Map<Participant["pseudo"], Participant>();
const sockets = new Map<Participant["pseudo"], string>();
const sessions = new Map<Participant["pseudo"], string>();
const polls: Poll[] = [];
const votes: Vote[] = [];
let nextPollId = 1;
const deadlines = new Map<Poll["id"], { endsAt: number; timer: NodeJS.Timeout }>();
const MIN_DURATION = 5;
const MAX_DURATION = 3600;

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
  const deadline = poll.open ? deadlines.get(poll.id) : undefined;
  const remainingMs = deadline ? Math.max(0, deadline.endsAt - Date.now()) : null;
  return { poll, results, remainingMs };
}

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: ROOMS, participants: participants.size, polls: polls.length, votes: votes.length });
});

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
  cors: { origin: "*" },
});

type ParticipantSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

io.use((socket, next) => {
  const pseudo: unknown = socket.handshake.auth.pseudo;
  const session: unknown = socket.handshake.auth.session;
  if (typeof pseudo !== "string") {
    return next(new Error("Pseudo absent"));
  }
  const trimmed = pseudo.trim();
  if (trimmed === "") {
    return next(new Error("Pseudo vide"));
  }
  const sameSession = typeof session === "string" && session !== "" && sessions.get(trimmed) === session;
  if (sockets.has(trimmed) && !sameSession) {
    return next(new Error(`Le pseudo "${trimmed}" est déjà pris`));
  }
  socket.data.pseudo = trimmed;
  socket.data.session = typeof session === "string" ? session : "";
  next();
});

function presentIn(room: string) {
  return [...participants.values()]
    .filter((participant) => participant.room === room && sockets.has(participant.pseudo))
    .map((participant) => participant.pseudo);
}

function sendMembers(room: string) {
  io.to(room).emit("room:members", presentIn(room));
  sendRoomStats();
}

function roomStats(): RoomStats[] {
  return ROOMS.map((room) => {
    const openPoll = findOpenPoll(room);
    const members = presentIn(room);
    return {
      room,
      present: members.length,
      members,
      voted: openPoll ? votes.filter((vote) => vote.pollId === openPoll.id).length : null,
    };
  });
}

function sendRoomStats() {
  admin.emit("room:stats", roomStats());
}

function sendRoomPoll(socket: ParticipantSocket, pseudo: Participant["pseudo"], room: string) {
  const lastPoll = findLastPoll(room);
  if (!lastPoll) return;
  socket.emit(lastPoll.open ? "poll:opened" : "poll:closed", withResults(lastPoll));
  const myVote = votes.find((vote) => vote.pollId === lastPoll.id && vote.pseudo === pseudo);
  if (myVote) socket.emit("poll:voted", myVote);
}

io.on("connection", (socket) => {
  const { pseudo, session } = socket.data;
  const previousSocketId = sockets.get(pseudo);
  sockets.set(pseudo, socket.id);
  sessions.set(pseudo, session);
  if (previousSocketId) io.sockets.sockets.get(previousSocketId)?.disconnect(true);

  let participant = participants.get(pseudo);
  if (!participant) {
    participant = { pseudo, room: null };
    participants.set(pseudo, participant);
  }
  console.log(`[participant] connexion ${pseudo} (${socket.id})`);

  socket.emit("room:list", ROOMS);

  if (participant.room) {
    socket.join(participant.room);
    socket.emit("room:restored", participant.room);
    sendMembers(participant.room);
    sendRoomPoll(socket, pseudo, participant.room);
  }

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
    sendRoomPoll(socket, pseudo, room);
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
    sendRoomStats();
  });

  socket.on("disconnect", (reason) => {
    console.log(`[participant] déconnexion ${pseudo} (${reason})`);
    if (sockets.get(pseudo) !== socket.id) return;
    sockets.delete(pseudo);
    const room = participants.get(pseudo)?.room;
    if (room) sendMembers(room);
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
  if (input.duration !== undefined) {
    const { duration } = input;
    if (typeof duration !== "number" || !Number.isInteger(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
      return `La durée doit être un nombre entier de secondes entre ${MIN_DURATION} et ${MAX_DURATION}`;
    }
  }
  if (findOpenPoll(input.room)) return `Un sondage est déjà ouvert dans ${input.room}`;
  return null;
}

function closePoll(poll: Poll): PollResults {
  poll.open = false;
  const deadline = deadlines.get(poll.id);
  if (deadline) clearTimeout(deadline.timer);
  deadlines.delete(poll.id);
  const final = withResults(poll);
  io.to(poll.room).emit("poll:closed", final);
  sendPollList();
  return final;
}

function validatePrivateMessage(input: PrivateMessageInput): string | null {
  if (!input) return "Message invalide";
  if (typeof input.text !== "string" || input.text.trim() === "") return "Le message est vide";
  if (!sockets.has(input.pseudo) || !participants.get(input.pseudo)?.room) {
    return "Ce participant n'est présent dans aucune salle";
  }
  return null;
}

function sendPollList() {
  admin.emit("poll:list", polls.map(withResults));
  sendRoomStats();
}

admin.on("connection", (socket) => {
  console.log(`[admin] connexion ${socket.id}`);

  socket.emit("room:list", ROOMS);
  socket.emit("poll:list", polls.map(withResults));
  socket.emit("room:stats", roomStats());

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
    if (input.duration !== undefined) {
      const durationMs = input.duration * 1000;
      const timer = setTimeout(() => {
        closePoll(poll);
        console.log(`[auto] sondage #${poll.id} clos à la fin de sa durée`);
      }, durationMs);
      deadlines.set(poll.id, { endsAt: Date.now() + durationMs, timer });
    }
    io.to(poll.room).emit("poll:opened", withResults(poll));
    console.log(`[admin] sondage #${poll.id} ouvert dans ${poll.room}`);
    ack({ ok: true, data: poll });
    sendPollList();
  });

  socket.on("poll:close", (room, ack) => {
    if (!ROOMS.includes(room)) return ack({ ok: false, error: "Salle inconnue" });
    const poll = findOpenPoll(room);
    if (!poll) return ack({ ok: false, error: `Aucun sondage ouvert dans ${room}` });

    const final = closePoll(poll);
    console.log(`[admin] sondage #${poll.id} clos dans ${room}`);
    ack({ ok: true, data: final });
  });

  socket.on("message:private", (input, ack) => {
    const error = validatePrivateMessage(input);
    if (error) return ack({ ok: false, error });

    const socketId = sockets.get(input.pseudo);
    if (!socketId) return ack({ ok: false, error: "Ce participant n'est présent dans aucune salle" });
    io.to(socketId).emit("message:private", { text: input.text.trim() });
    console.log(`[admin] message privé à ${input.pseudo}`);
    ack({ ok: true, data: null });
  });
});

httpServer.listen(PORT, () => {
  console.log(`Serveur sur http://localhost:${PORT}`);
  if (!ADMIN_TOKEN) console.warn("ADMIN_TOKEN non défini");
});
