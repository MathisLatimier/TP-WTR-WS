import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "../types.ts";

type ParticipantSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export default function Participant() {
  const [pseudo, setPseudo] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<string[]>([]);
  const [currentRoom, setCurrentRoom] = useState<string | null>(null);
  const [members, setMembers] = useState<string[]>([]);
  const socketRef = useRef<ParticipantSocket | null>(null);

  useEffect(() => {
    if (pseudo === null) return;
    const socket: ParticipantSocket = io({ auth: { pseudo } });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setError(null);
    });
    socket.on("disconnect", () => {
      setConnected(false);
      setCurrentRoom(null);
      setMembers([]);
    });
    socket.on("connect_error", (err) => {
      setError(err.message);
      setPseudo(null);
    });
    socket.on("room:list", setRooms);
    socket.on("room:members", setMembers);

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [pseudo]);

  function login(formData: FormData) {
    setPseudo(String(formData.get("pseudo") ?? ""));
  }

  function joinRoom(room: string) {
    socketRef.current?.emit("room:join", room, (res) => {
      if (res.ok) {
        setCurrentRoom(res.data);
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
      <p>Socket : {connected ? "connecté" : "déconnecté"}</p>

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
      {error && <p className="error">{error}</p>}
    </main>
  );
}
