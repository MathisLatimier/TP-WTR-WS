import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import Countdown from "../components/Countdown.tsx";
import type { ClientToServerEvents, PollResults, ServerToClientEvents, Vote } from "../types.ts";

type ParticipantSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function getSession() {
  const saved = sessionStorage.getItem("session");
  if (saved) return saved;
  const session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  sessionStorage.setItem("session", session);
  return session;
}

export default function Participant() {
  const [pseudo, setPseudo] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<string[]>([]);
  const [currentRoom, setCurrentRoom] = useState<string | null>(null);
  const [members, setMembers] = useState<string[]>([]);
  const [poll, setPoll] = useState<PollResults | null>(null);
  const [myVote, setMyVote] = useState<Vote | null>(null);
  const [privateMessages, setPrivateMessages] = useState<string[]>([]);
  const socketRef = useRef<ParticipantSocket | null>(null);

  useEffect(() => {
    if (pseudo === null) return;
    const socket: ParticipantSocket = io({ auth: { pseudo, session: getSession() } });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setError(null);
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", (err) => {
      if (socket.active) return;
      setError(err.message);
      setPseudo(null);
    });
    socket.on("room:list", setRooms);
    socket.on("room:restored", setCurrentRoom);
    socket.on("room:members", setMembers);
    socket.on("poll:voted", setMyVote);
    socket.on("message:private", ({ text }) => {
      setPrivateMessages((current) => [...current, text]);
    });
    socket.on("poll:opened", setPoll);
    socket.on("poll:closed", setPoll);
    socket.on("poll:results", (current) => {
      setPoll((shown) => (shown?.poll.id === current.poll.id ? current : shown));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [pseudo]);

  function login(formData: FormData) {
    setPseudo(String(formData.get("pseudo") ?? ""));
  }

  function joinRoom(room: string) {
    setPoll(null);
    socketRef.current?.emit("room:join", room, (res) => {
      if (res.ok) {
        setCurrentRoom(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    });
  }

  function vote(choice: string) {
    if (!poll) return;
    socketRef.current?.emit("poll:vote", { pollId: poll.poll.id, choice }, (res) => {
      if (res.ok) {
        setMyVote(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    });
  }

  function leaveRoom() {
    socketRef.current?.emit("room:leave", (res) => {
      if (res.ok) {
        setCurrentRoom(null);
        setMembers([]);
        setPoll(null);
        setError(null);
      } else {
        setError(res.error);
      }
    });
  }

  if (pseudo === null) {
    return (
      <main>
        <h1>Sondages en direct</h1>
        <form action={login}>
          <input name="pseudo" placeholder="Votre pseudo" autoComplete="off" />
          <button type="submit">Se connecter</button>
        </form>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  return (
    <main>
      <h1>Bonjour {pseudo}</h1>
      <p>Socket : {connected ? "connecté" : "connexion perdue, reconnexion…"}</p>

      <h2>Salles</h2>
      <ul className="rooms">
        {rooms.map((room) => (
          <li key={room}>
            <button
              type="button"
              disabled={room === currentRoom}
              onClick={() => joinRoom(room)}
            >
              {room}
            </button>
          </li>
        ))}
      </ul>
      {currentRoom ? (
        <p>
          Vous êtes dans : <strong>{currentRoom}</strong>{" "}
          <button type="button" onClick={leaveRoom}>Quitter</button>
        </p>
      ) : (
        <p>Choisissez une salle.</p>
      )}
      {currentRoom && (
        <>
          <h2>Présents ({members.length})</h2>
          <ul>
            {members.map((member) => (
              <li key={member}>{member === pseudo.trim() ? <strong>{member} (vous)</strong> : member}</li>
            ))}
          </ul>
        </>
      )}
      {currentRoom && poll && (
        <>
          <h2>{poll.poll.open ? "Sondage en cours" : "Résultats finaux"}</h2>
          <p>{poll.poll.question}</p>
          {poll.poll.open && poll.remainingMs !== null && <Countdown remainingMs={poll.remainingMs} />}
          <ul>
            {poll.poll.choices.map((choice) => (
              <li key={choice}>
                {poll.poll.open && myVote?.pollId !== poll.poll.id && (
                  <button type="button" onClick={() => vote(choice)}>Voter</button>
                )}{" "}
                {choice} : {poll.results[choice] ?? 0}
              </li>
            ))}
          </ul>
          {myVote?.pollId === poll.poll.id && <p className="success">Vous avez voté : {myVote.choice}</p>}
        </>
      )}
      {privateMessages.length > 0 && (
        <>
          <h2>Messages de l'animateur</h2>
          <ul>
            {privateMessages.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
