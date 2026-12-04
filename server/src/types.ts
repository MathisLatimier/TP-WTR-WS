export type Participant = {
  pseudo: string;
  room: string | null;
};

export type Poll = {
  id: number;
  room: string;
  question: string;
  choices: string[];
  open: boolean;
};

export type Vote = {
  pollId: Poll["id"];
  pseudo: Participant["pseudo"];
  choice: string;
};

export type Ack<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface ClientToServerEvents {}

export interface ServerToClientEvents {}

export interface InterServerEvents {}

export interface SocketData {
  pseudo: Participant["pseudo"];
}
