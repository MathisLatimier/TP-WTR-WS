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

export type PollInput = Pick<Poll, "room" | "question" | "choices"> & {
  duration?: number;
};

export type VoteInput = Omit<Vote, "pseudo">;

export type PollResults = {
  poll: Poll;
  results: Record<Vote["choice"], number>;
  remainingMs: number | null;
};

export type RoomStats = {
  room: string;
  present: number;
  members: Participant["pseudo"][];
  voted: number | null;
};

export type PrivateMessageInput = {
  pseudo: Participant["pseudo"];
  text: string;
};

export interface ClientToServerEvents {
  "room:join": (room: string, ack: (res: Ack<string>) => void) => void;
  "room:leave": (ack: (res: Ack) => void) => void;
  "poll:vote": (input: VoteInput, ack: (res: Ack<Vote>) => void) => void;
  "poll:open": (input: PollInput, ack: (res: Ack<Poll>) => void) => void;
  "poll:close": (room: string, ack: (res: Ack<PollResults>) => void) => void;
  "message:private": (input: PrivateMessageInput, ack: (res: Ack) => void) => void;
}

export interface ServerToClientEvents {
  "room:list": (rooms: string[]) => void;
  "room:restored": (room: string) => void;
  "room:members": (members: Participant["pseudo"][]) => void;
  "poll:voted": (vote: Vote) => void;
  "poll:opened": (current: PollResults) => void;
  "poll:results": (current: PollResults) => void;
  "poll:closed": (final: PollResults) => void;
  "poll:list": (polls: PollResults[]) => void;
  "room:stats": (stats: RoomStats[]) => void;
  "message:private": (message: { text: string }) => void;
}

export interface InterServerEvents {}

export interface SocketData {
  pseudo: Participant["pseudo"];
  session: string;
}
