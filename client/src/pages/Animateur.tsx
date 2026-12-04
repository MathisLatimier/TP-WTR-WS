import { useEffect, useRef, useState, type FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import Countdown from "../components/Countdown.tsx";
import type { ClientToServerEvents, PollResults, RoomStats, ServerToClientEvents } from "../types.ts";

type AdminSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const CHOICE_FIELDS = ["choice1", "choice2", "choice3", "choice4"];

export default function Animateur() {
  const [token, setToken] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [polls, setPolls] = useState<PollResults[]>([]);
  const [stats, setStats] = useState<RoomStats[]>([]);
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
    socket.on("poll:list", setPolls);
    socket.on("room:stats", setStats);
    socket.on("poll:results", (current) => {
      setPolls((list) => list.map((item) => (item.poll.id === current.poll.id ? current : item)));
    });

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
    const durationField = String(formData.get("duration") ?? "").trim();
    const duration = durationField === "" ? undefined : Number(durationField);

    socketRef.current?.emit("poll:open", { room, question, choices, duration }, (res) => {
      if (res.ok) {
        form.reset();
        setMessage(`Sondage #${res.data.id} ouvert dans ${res.data.room}`);
        setError(null);
      } else {
        setError(res.error);
        setMessage(null);
      }
    });
  }

  function sendPrivateMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const pseudo = String(formData.get("pseudo") ?? "");
    const text = String(formData.get("text") ?? "");

    socketRef.current?.emit("message:private", { pseudo, text }, (res) => {
      if (res.ok) {
        form.reset();
        setMessage(`Message envoyé à ${pseudo}`);
        setError(null);
      } else {
        setError(res.error);
        setMessage(null);
      }
    });
  }

  function closePoll(room: string) {
    socketRef.current?.emit("poll:close", room, (res) => {
      if (res.ok) {
        setMessage(`Sondage #${res.data.poll.id} clos dans ${res.data.poll.room}`);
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
        <input name="duration" type="number" min="5" max="3600" placeholder="Durée en secondes (facultatif)" />
        <button type="submit">Ouvrir</button>
      </form>
      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}

      <h2>Salles</h2>
      <table className="stats">
        <thead>
          <tr>
            <th>Salle</th>
            <th>Présents</th>
            <th>Ont voté</th>
          </tr>
        </thead>
        <tbody>
          {stats.map(({ room, present, voted }) => (
            <tr key={room}>
              <td>{room}</td>
              <td>{present}</td>
              <td>{voted === null ? "aucun sondage ouvert" : voted}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Message privé</h2>
      <form onSubmit={sendPrivateMessage} className="poll-form">
        <select name="pseudo">
          {stats.map(({ room, members }) => (
            <optgroup key={room} label={room}>
              {members.map((member) => (
                <option key={member} value={member}>{member}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <input name="text" placeholder="Message" autoComplete="off" />
        <button type="submit">Envoyer</button>
      </form>

      <h2>Sondages</h2>
      {polls.length === 0 ? (
        <p>Aucun sondage.</p>
      ) : (
        <ul className="polls">
          {polls.map(({ poll, results, remainingMs }) => (
            <li key={poll.id}>
              <p>
                <strong>#{poll.id} {poll.room}</strong> : {poll.question}{" "}
                {poll.open ? (
                  <button type="button" onClick={() => closePoll(poll.room)}>Clore</button>
                ) : (
                  <em>clos</em>
                )}
              </p>
              {poll.open && remainingMs !== null && <Countdown remainingMs={remainingMs} />}
              <ul>
                {poll.choices.map((choice) => (
                  <li key={choice}>{choice} : {results[choice] ?? 0}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
