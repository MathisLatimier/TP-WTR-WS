import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "../types.ts";

type AdminSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export default function Animateur() {
  const [token, setToken] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  function login(formData: FormData) {
    setToken(String(formData.get("token") ?? ""));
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
    </main>
  );
}
