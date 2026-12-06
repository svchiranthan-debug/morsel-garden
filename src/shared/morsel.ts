// Morsel: become what you eat.
// Shared by client and server so both apply exactly the same rules.
//
// Every move must land on a critter and eat it; you then move like that critter.
//   snail   - one step in any of 8 directions
//   frog    - jumps exactly 2 in any of 8 directions (over anything)
//   snake   - slides any distance orthogonally, stops at the first critter
//   bee     - slides any distance diagonally, stops at the first critter
//   cricket - L-shaped leap (2 + 1)
// Clear the board to win.

export type Kind = 'snail' | 'frog' | 'snake' | 'bee' | 'cricket';
export const KINDS: readonly Kind[] = ['snail', 'frog', 'snake', 'bee', 'cricket'];

export const KIND_NAME: Record<Kind, string> = {
  snail: 'Snail',
  frog: 'Frog',
  snake: 'Snake',
  bee: 'Bee',
  cricket: 'Cricket',
};

export const KIND_MOVE: Record<Kind, string> = {
  snail: '1 step, any direction',
  frog: 'Jumps exactly 2',
  snake: 'Slides straight',
  bee: 'Slides diagonally',
  cricket: 'Leaps in an L',
};

/** A board as sent over the wire. Cells are indexes r * n + c. */
export type Board = {
  n: number;
  start: number;
  critters: [number, Kind][];
  solutions: number;
};

type Dir = readonly [number, number];
const DIR8: readonly Dir[] = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1],
];
const ORTH: readonly Dir[] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG: readonly Dir[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const KNIGHT: readonly Dir[] = [
  [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1],
];

const inBounds = (r: number, c: number, n: number) => r >= 0 && r < n && c >= 0 && c < n;

/** Cells holding a critter that `form` standing on `pos` can eat. */
export function targets(form: Kind, pos: number, critters: ReadonlyMap<number, Kind>, n: number): number[] {
  const r = Math.floor(pos / n);
  const c = pos % n;
  const out: number[] = [];
  const hop = (steps: readonly Dir[], k: number) => {
    for (const [dr, dc] of steps) {
      const rr = r + dr * k;
      const cc = c + dc * k;
      if (inBounds(rr, cc, n) && critters.has(rr * n + cc)) out.push(rr * n + cc);
    }
  };
  if (form === 'snail') hop(DIR8, 1);
  else if (form === 'frog') hop(DIR8, 2);
  else if (form === 'cricket') hop(KNIGHT, 1);
  else {
    for (const [dr, dc] of form === 'snake' ? ORTH : DIAG) {
      let k = 1;
      while (inBounds(r + dr * k, c + dc * k, n)) {
        const p = (r + dr * k) * n + (c + dc * k);
        if (critters.has(p)) {
          out.push(p);
          break;
        }
        k++;
      }
    }
  }
  return out;
}

/** Cells a form could land on if the board were otherwise empty (for drawing move hints). */
export function reach(form: Kind, pos: number, n: number): number[] {
  const r = Math.floor(pos / n);
  const c = pos % n;
  const out: number[] = [];
  const add = (rr: number, cc: number) => {
    if (inBounds(rr, cc, n)) out.push(rr * n + cc);
  };
  if (form === 'snail') for (const [a, b] of DIR8) add(r + a, c + b);
  else if (form === 'frog') for (const [a, b] of DIR8) add(r + 2 * a, c + 2 * b);
  else if (form === 'cricket') for (const [a, b] of KNIGHT) add(r + a, c + b);
  else
    for (const [a, b] of form === 'snake' ? ORTH : DIAG) {
      let k = 1;
      while (inBounds(r + a * k, c + b * k, n)) {
        add(r + a * k, c + b * k);
        k++;
      }
    }
  return out;
}

/** All winning routes (lists of cells eaten in order), up to `limit`. */
export function solve(board: Pick<Board, 'n' | 'start' | 'critters'>, limit = 200): number[][] {
  const rem = new Map(board.critters);
  const sols: number[][] = [];
  const path: number[] = [];
  const dfs = (pos: number, form: Kind) => {
    if (sols.length >= limit) return;
    if (rem.size === 0) {
      sols.push([...path]);
      return;
    }
    for (const p of targets(form, pos, rem, board.n)) {
      const k = rem.get(p)!;
      rem.delete(p);
      path.push(p);
      dfs(p, k);
      path.pop();
      rem.set(p, k);
    }
  };
  dfs(board.start, 'snail');
  return sols;
}

export type Verdict =
  | { ok: true; finalForm: Kind; routeKey: string }
  | { ok: false; reason: string; eaten: number };

/** Server-side check of a submitted route. */
export function verifyRoute(board: Board, moves: readonly number[]): Verdict {
  const rem = new Map(board.critters);
  let pos = board.start;
  let form: Kind = 'snail';
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!;
    if (!targets(form, pos, rem, board.n).includes(m)) return { ok: false, reason: 'illegal move', eaten: i };
    form = rem.get(m)!;
    rem.delete(m);
    pos = m;
  }
  if (rem.size > 0) return { ok: false, reason: 'board not cleared', eaten: moves.length };
  return { ok: true, finalForm: form, routeKey: moves.join('-') };
}

// ---------------------------------------------------------------- daily generation

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Forward random walk that places critters along a legal route, so a solution always exists. */
function walk(rand: () => number, n: number, count: number, kinds: readonly Kind[] = KINDS): Board | null {
  const start = (n - 1) * n + Math.floor(n / 2);
  const critters = new Map<number, Kind>();
  const used = new Set<number>([start]);
  const order: number[] = [];
  let pos = start;
  let form: Kind = 'snail';
  for (let i = 0; i < count; i++) {
    const r = Math.floor(pos / n);
    const c = pos % n;
    const cands: number[] = [];
    if (form === 'snail' || form === 'frog' || form === 'cricket') {
      const steps =
        form === 'snail' ? DIR8 : form === 'frog' ? DIR8.map(([a, b]) => [2 * a, 2 * b] as const) : KNIGHT;
      for (const [a, b] of steps) {
        const rr = r + a;
        const cc = c + b;
        if (inBounds(rr, cc, n) && !used.has(rr * n + cc)) cands.push(rr * n + cc);
      }
    } else {
      for (const [a, b] of form === 'snake' ? ORTH : DIAG) {
        let k = 1;
        while (inBounds(r + a * k, c + b * k, n)) {
          const p = (r + a * k) * n + (c + b * k);
          if (critters.has(p)) break;
          if (!used.has(p)) cands.push(p);
          k++;
        }
      }
    }
    if (cands.length === 0) return null;
    const p = cands[Math.floor(rand() * cands.length)]!;
    const others = kinds.filter((k) => k !== form);
    const pool = others.length ? others : kinds;
    const kind = rand() < 0.85 ? pool[Math.floor(rand() * pool.length)]! : kinds[Math.floor(rand() * kinds.length)]!;
    critters.set(p, kind);
    used.add(p);
    order.push(p);
    pos = p;
    form = kind;
  }
  const board: Board = { n, start, critters: [...critters.entries()], solutions: 0 };
  const sols = solve(board, 50);
  if (!sols.some((s) => s.join('-') === order.join('-'))) return null;
  board.solutions = sols.length;
  return board;
}

export type DayInfo = { key: string; number: number; weekday: number; n: number; count: number };

const EPOCH = Date.UTC(2026, 11, 1); // puzzle #1 = 1 Dec 2026 (UTC)

export function dayInfo(date: Date): DayInfo {
  const key = date.toISOString().slice(0, 10);
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const number = Math.floor((day - EPOCH) / 86400000) + 1;
  const weekday = date.getUTCDay(); // 0 Sun .. 6 Sat
  const size = [7, 5, 5, 6, 6, 6, 7][weekday]!;
  const count = size === 5 ? 8 : size === 6 ? 10 : 12;
  return { key, number, weekday, n: size, count };
}

export type GenSpec = {
  seed: string;
  n: number;
  count: number;
  kinds?: readonly Kind[];
  minKinds?: number;
  minRoutes?: number;
  maxRoutes?: number;
  spread?: boolean;
};

/** Deterministic board from a seed string, filtered for a fair, interesting puzzle. */
export function generateBoard(spec: GenSpec): Board {
  const kinds = spec.kinds ?? KINDS;
  const minKinds = spec.minKinds ?? Math.min(5, kinds.length);
  const minRoutes = spec.minRoutes ?? 1;
  const maxRoutes = spec.maxRoutes ?? 50;
  const base = hashString(`morsel:${spec.seed}`);
  let fallback: Board | null = null;
  for (let attempt = 0; attempt < 20000; attempt++) {
    const b = walk(mulberry32(base + attempt * 7919), spec.n, spec.count, kinds);
    if (!b) continue;
    fallback ??= b;
    const used = new Set(b.critters.map(([, k]) => k));
    const rows = new Set(b.critters.map(([p]) => Math.floor(p / spec.n)));
    const cols = new Set(b.critters.map(([p]) => p % spec.n));
    const first = targets('snail', b.start, new Map(b.critters), spec.n).length;
    const spreadOk = !spec.spread || (rows.size >= spec.n - 1 && cols.size >= spec.n - 1);
    if (used.size >= minKinds && b.solutions >= minRoutes && b.solutions <= maxRoutes && first >= 2 && spreadOk) return b;
  }
  if (!fallback) throw new Error('could not generate a board');
  return fallback;
}

/** Deterministic daily board for a date key like "2026-12-05". */
export function dailyBoard(info: Pick<DayInfo, 'key' | 'n' | 'count'>): Board {
  return generateBoard({ seed: info.key, n: info.n, count: info.count, minKinds: 5, minRoutes: 2, maxRoutes: 6, spread: true });
}

// ---------------------------------------------------------------- Garden Trail (levels)

export const TRAIL_LEVELS = 60;

/** Level 1 is gentle: critters are introduced one at a time, boards grow, routes get scarcer. */
export function trailSpec(level: number): GenSpec {
  const L = Math.max(1, Math.min(TRAIL_LEVELS, Math.floor(level)));
  const kinds: readonly Kind[] =
    L <= 2 ? ['frog'] : L <= 4 ? ['frog', 'snake'] : L <= 7 ? ['frog', 'snake', 'bee'] : L <= 10 ? ['frog', 'snake', 'bee', 'snail'] : KINDS;
  const n = L <= 15 ? 5 : L <= 35 ? 6 : 7;
  const count =
    n === 5 ? Math.min(9, 3 + Math.floor(L / 2)) : n === 6 ? Math.min(12, 7 + Math.floor((L - 15) / 4)) : Math.min(14, 10 + Math.floor((L - 35) / 6));
  const maxRoutes = L <= 5 ? 50 : L <= 15 ? 12 : L <= 35 ? 6 : 3;
  return { seed: `trail:${L}`, n, count, kinds, minKinds: Math.min(kinds.length, L <= 10 ? kinds.length : 5), minRoutes: 1, maxRoutes, spread: L > 5 };
}

export const trailBoard = (level: number) => generateBoard(trailSpec(level));

/** A fresh practice garden: random but still solver-checked. */
export function practiceBoard(n: 5 | 6 | 7, seed: string): Board {
  const count = n === 5 ? 8 : n === 6 ? 10 : 12;
  return generateBoard({ seed: `practice:${seed}`, n, count, minKinds: 5, minRoutes: 1, maxRoutes: 8, spread: true });
}

/** Stars: 3 for a clean solve, minus one per undo, minimum 1. */
export const starsFor = (undos: number) => Math.max(1, 3 - undos);

/** Preset hints players can leave for later solvers (no free text, so nothing to moderate). */
export const NOTES = [
  'Start here',
  'Save this one for last',
  'Eat this early',
  'Dead end, careful',
  'Big slide from here',
  'The frog is the key',
  'Think backwards',
  'Easier than it looks',
] as const;

// ---------------------------------------------------------------- Garden Maker (player-made puzzles)

/** Empty cells a maker can place the next critter on: reachable by the current form, path clear for sliders. */
export function placeTargets(form: Kind, pos: number, placed: ReadonlyMap<number, Kind>, start: number, n: number): number[] {
  const r = Math.floor(pos / n);
  const c = pos % n;
  const out: number[] = [];
  const free = (p: number) => !placed.has(p) && p !== start;
  if (form === 'snail' || form === 'frog' || form === 'cricket') {
    const steps = form === 'snail' ? DIR8 : form === 'frog' ? DIR8.map(([a, b]) => [2 * a, 2 * b] as const) : KNIGHT;
    for (const [a, b] of steps) {
      const rr = r + a;
      const cc = c + b;
      if (inBounds(rr, cc, n) && free(rr * n + cc)) out.push(rr * n + cc);
    }
  } else {
    for (const [a, b] of form === 'snake' ? ORTH : DIAG) {
      let k = 1;
      while (inBounds(r + a * k, c + b * k, n)) {
        const p = (r + a * k) * n + (c + b * k);
        if (placed.has(p)) break;
        if (p !== start) out.push(p);
        k++;
      }
    }
  }
  return out;
}

export const startCell = (n: number) => (n - 1) * n + Math.floor(n / 2);

/** Cells that earlier slides passed through. A critter placed there would block that slide. */
export function slideLanes(placements: readonly [number, Kind][], n: number): Set<number> {
  const lanes = new Set<number>();
  let pos = startCell(n);
  let form: Kind = 'snail';
  for (const [cell, kind] of placements) {
    if (form === 'snake' || form === 'bee') {
      const r0 = Math.floor(pos / n), c0 = pos % n, r1 = Math.floor(cell / n), c1 = cell % n;
      const dr = Math.sign(r1 - r0), dc = Math.sign(c1 - c0);
      let r = r0 + dr, c = c0 + dc;
      while (r !== r1 || c !== c1) {
        lanes.add(r * n + c);
        r += dr;
        c += dc;
      }
    }
    pos = cell;
    form = kind;
  }
  return lanes;
}

/** Spots offered in the maker: reachable, and not on the lane of an earlier slide. */
export function makerSpots(placements: readonly [number, Kind][], n: number): number[] {
  const start = startCell(n);
  const placed = new Map(placements);
  const last = placements[placements.length - 1];
  const pos = last ? last[0] : start;
  const form: Kind = last ? last[1] : 'snail';
  const lanes = slideLanes(placements, n);
  return placeTargets(form, pos, placed, start, n).filter((p) => !lanes.has(p));
}

export const MAKER = { minCritters: 6, maxCritters: 14, sizes: [5, 6, 7] as const };

export type GardenCheck =
  | { ok: true; board: Board; route: number[] }
  | { ok: false; reason: string };

/** Validates a player-made garden: placements in the order they were made form a legal route. */
export function checkGarden(n: number, placements: readonly [number, Kind][]): GardenCheck {
  if (!MAKER.sizes.includes(n as 5 | 6 | 7)) return { ok: false, reason: 'board size must be 5, 6 or 7' };
  if (placements.length < MAKER.minCritters) return { ok: false, reason: `place at least ${MAKER.minCritters} critters` };
  if (placements.length > MAKER.maxCritters) return { ok: false, reason: `at most ${MAKER.maxCritters} critters` };
  const start = startCell(n);
  const placed = new Map<number, Kind>();
  let pos = start;
  let form: Kind = 'snail';
  for (const [cell, kind] of placements) {
    if (!KINDS.includes(kind)) return { ok: false, reason: 'unknown critter' };
    if (!Number.isInteger(cell) || !placeTargets(form, pos, placed, start, n).includes(cell))
      return { ok: false, reason: 'a critter is placed where you could not reach' };
    placed.set(cell, kind);
    pos = cell;
    form = kind;
  }
  const route = placements.map(([cell]) => cell);
  const board: Board = { n, start, critters: [...placements], solutions: 0 };
  const v = verifyRoute(board, route);
  if (!v.ok) return { ok: false, reason: 'a later critter blocks one of your earlier slides; try another spot' };
  board.solutions = solve(board, 50).length;
  return { ok: true, board, route };
}

/** How hard a garden feels, shown next to its name. */
export type Difficulty = 'gentle' | 'medium' | 'tricky';
export function difficultyFor(n: number): Difficulty {
  return n <= 5 ? 'gentle' : n === 6 ? 'medium' : 'tricky';
}

/** The first-time garden: 3 critters, one way through, each bite teaches one move. */
export function tutorialBoard(): Board {
  const critters: [number, Kind][] = [
    [8, 'frog'],
    [10, 'bee'],
    [5, 'cricket'],
  ];
  const b: Board = { n: 4, start: 12, critters, solutions: 1 };
  return b;
}

/** Critter order of a route, e.g. snail → frog → bee, for spoiler-free sharing. */
export function routeKinds(board: Board, route: number[]): Kind[] {
  const at = new Map(board.critters);
  return ['snail', ...route.map((c) => at.get(c)!)];
}

export const KIND_EMOJI: Record<Kind, string> = { snail: '🐌', frog: '🐸', snake: '🐍', bee: '🐝', cricket: '🦗' };
