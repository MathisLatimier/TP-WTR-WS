import { useEffect, useRef, useState, type FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, Poll, ServerToClientEvents } from "../types.ts";

type AdminSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const CHOICE_FIELDS = ["choice1", "choice2", "choice3", "choice4"];

export default function Animateur() {
  const [token, setToken] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [polls, setPolls] = useState<Poll[]>([]);
  const socketRef = useRef<AdminSocket | null>(null);

  useEffect(() => {
    if (token === null) return;
    const socket: AdminSocket = io("/admin", { auth: { token } });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setError(null);
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", (err) => {
      setError(err.message);
      setToken(null);
    });
    socket.on("room:list", setRooms);

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  function login(formData: FormData) {
    setToken(String(formData.get("token") ?? ""));
  }

  function openPoll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const room = String(formData.get("room") ?? "");
    const question = String(formData.get("question") ?? "");
    const choices = CHOICE_FIELDS
      .map((field) => String(formData.get(field) ?? "").trim())
      .filter((choice) => choice !== "");

    socketRef.current?.emit("poll:open", { room, question, choices }, (res) => {
      if (res.ok) {
        form.reset();
        setPolls((current) => [...current, res.data]);
        setMessage(`Sondage #${res.data.id} ouvert dans ${res.data.room}`);
        setError(null);
      } else {
        setError(res.error);
        setMessage(null);
      }
    });
  }

  if (token === null) {
    return (
      <main>
        <h1>Espace animateur</h1>
        <form action={login}>
          <input name="token" type="password" placeholder="Token" />
          <button type="submit">Entrer</button>
        </form>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  return (
    <main>
      <h1>Espace animateur</h1>
      <p>Socket : {connected ? "connecté" : "déconnecté"}</p>

      <h2>Ouvrir un sondage</h2>
      <form onSubmit={openPoll} className="poll-form">
        <select name="room">
          {rooms.map((room) => (
            <option key={room} value={room}>{room}</option>
          ))}
        </select>
        <input name="question" placeholder="Question" autoComplete="off" />
        {CHOICE_FIELDS.map((field, index) => (
          <input
            key={field}
            name={field}
            placeholder={`Choix ${index + 1}${index < 2 ? "" : " (facultatif)"}`}
            autoComplete="off"
          />
        ))}
        <button type="submit">Ouvrir</button>
      </form>
      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}

      <h2>Sondages ouverts</h2>
      {polls.length === 0 ? (
        <p>Aucun sondage.</p>
      ) : (
        <ul>
          {polls.map((poll) => (
            <li key={poll.id}>
              #{poll.id} {poll.room} : {poll.question} ({poll.choices.join(", ")})
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
