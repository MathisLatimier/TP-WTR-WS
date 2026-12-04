import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import Participant from "./pages/Participant.tsx";
import Animateur from "./pages/Animateur.tsx";

const isAdmin = window.location.pathname.startsWith("/animateur");

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isAdmin ? <Animateur /> : <Participant />}</StrictMode>,
);
