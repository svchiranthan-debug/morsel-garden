import type { Board, Kind } from './morsel';

export type DayMeta = { key: string; number: number; weekday: number };

export type PlayerResult = {
  stars: number;
  finalForm: Kind;
  routeIndex: number; // 1-based position among all winning routes
  totalRoutes: number;
  sameRoutePct: number; // share of today's solvers who took the same route
  undos: number;
  route: number[]; // cells eaten in order, so a returning player sees their cleared garden
};

export type GardenNote = { cell: number; note: number; username: string; avatar: string | null };

export type GardenInfo = { id: string; author: string; likes: number; liked: boolean };

export type InitResponse = {
  type: 'init';
  postId: string;
  title: string; // e.g. "Morsel #5 · Saturday · 7×7" or "Garden by u/maya · 6×6"
  garden: GardenInfo | null; // set when this post is a player-made garden
  day: DayMeta;
  board: Board;
  username: string | null;
  avatar: string | null;
  result: PlayerResult | null;
  streak: number;
  solvers: number;
  notes: GardenNote[];
  myNote: number | null;
  difficulty: import('./morsel').Difficulty;
  featuredBy: string | null; // set when today's daily is a community "Garden of the Day"
  crowd: Crowd | null;
};

export type SubmitRequest = { moves: number[]; undos: number; ref?: PuzzleRef; replay?: boolean };

export type SubmitResponse =
  | { type: 'submit'; ok: true; result: PlayerResult; streak: number; solvers: number; firstSolve: boolean; crowd: Crowd }
  | { type: 'submit'; ok: false; reason: string };

export type NoteRequest = { cell: number; note: number };
export type NoteResponse = { type: 'note'; ok: boolean; notes: GardenNote[]; reason?: string };

export type ShareResponse = { type: 'share'; ok: boolean; reason?: string };

export type ErrorResponse = { status: 'error'; message: string };

export type GardenRequest = { n: number; placements: [number, string][] };
export type GardenResponse = { type: 'garden'; ok: boolean; url?: string; reason?: string };
export type LikeResponse = { type: 'like'; ok: boolean; likes: number; liked: boolean };

/** Which puzzle a play/submit request is about. 'post' = the puzzle of the post you're in. */
export type PuzzleRef =
  | { type: 'post' }
  | { type: 'daily'; day: string }
  | { type: 'trail'; level: number }
  | { type: 'garden'; id: string };

export type PlayResponse =
  | { type: 'play'; ok: true; ref: PuzzleRef; title: string; board: import('./morsel').Board; result: PlayerResult | null; notes: GardenNote[]; crowd: Crowd | null; featuredBy: string | null }
  | { type: 'play'; ok: false; reason: string };

export type HubDay = { day: string; number: number; weekday: number; n: number; stars: number | null };
export type HubGarden = { id: string; author: string; n: number; count: number; likes: number; stars: number | null };
export type HubResponse = {
  type: 'hub';
  trail: { cleared: number; total: number; stars: Record<string, number> };
  week: HubDay[];
  gardens: HubGarden[];
  nextPick: { id: string; author: string; likes: number } | null; // tomorrow's Garden of the Day if voting ended now
};

/** What the community did on a garden; only sent to players who have solved it. */
export type Crowd = {
  found: number[]; // route numbers (1-based) this player has found
  routeShares: number[]; // % of solvers per route, same order as route numbers
  firstBites: [number, number][]; // [cell, % of solvers who ate it first]
  solvers: number;
};
