import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

export default function Participant() {
  const [pseudo, setPseudo] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (pseudo === null) return;
    const socket = io({ auth: { pseudo } });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setError(null);
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", (err) => {
      setError(err.message);
      setPseudo(null);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [pseudo]);

  function login(formData: FormData) {
    setPseudo(String(formData.get("pseudo") ?? ""));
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
    </main>
  );
}
