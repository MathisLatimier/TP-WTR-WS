import { useEffect, useMemo, useState } from "react";

export default function Countdown({ remainingMs }: { remainingMs: number }) {
  const endsAt = useMemo(() => Date.now() + remainingMs, [remainingMs]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, []);

  const seconds = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return <p className="countdown">Temps restant : {seconds} s</p>;
}
