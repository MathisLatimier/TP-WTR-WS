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

export type PollInput = Pick<Poll, "room" | "question" | "choices">;

export interface ClientToServerEvents {
  "room:join": (room: string, ack: (res: Ack<string>) => void) => void;
  "room:leave": (ack: (res: Ack) => void) => void;
  "poll:open": (input: PollInput, ack: (res: Ack<Poll>) => void) => void;
}

export interface ServerToClientEvents {
  "room:list": (rooms: string[]) => void;
  "room:members": (members: Participant["pseudo"][]) => void;
}

export interface InterServerEvents {}

export interface SocketData {
  pseudo: Participant["pseudo"];
}
