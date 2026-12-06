import { redis } from '@devvit/web/server';
import { trailBoard, TRAIL_LEVELS, type Board } from '../../shared/morsel';
import type { HubDay, HubGarden, PuzzleRef } from '../../shared/api';
import { boardFor, currentPuzzle, getGarden, getResult, meta, previousDay, todayKey, WEEKDAY } from './game';

export type Resolved = {
  board: Board;
  scope: string; // key suffix for shared results/solvers/notes
  title: string;
  kind: 'daily' | 'trail' | 'garden';
  dayKey?: string;
  level?: number;
};

export async function trailCleared(username: string | null): Promise<number> {
  if (!username) return 0;
  return Number((await redis.get(`trail:${username}`)) ?? 0);
}

/** Resolves any puzzle reference to its board, checking the player is allowed to play it. */
export async function resolveRef(ref: PuzzleRef | undefined, username: string | null): Promise<Resolved | string> {
  if (!ref || ref.type === 'post') {
    const p = currentPuzzle();
    const board = await boardFor(p);
    if (p.kind === 'garden') {
      const g = await getGarden(p.id);
      return { board, scope: p.scope, title: `Garden by u/${g?.author ?? 'someone'}`, kind: 'garden' };
    }
    const m = meta(p.key);
    return { board, scope: p.scope, title: `Morsel #${m.number} · ${WEEKDAY[m.weekday]}`, kind: 'daily', dayKey: p.key };
  }
  if (ref.type === 'daily') {
    if (typeof ref.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ref.day)) return 'bad day';
    const today = todayKey();
    let oldest = today;
    for (let i = 0; i < 13; i++) oldest = previousDay(oldest);
    if (ref.day > today || ref.day < oldest) return 'that garden is not available';
    const m = meta(ref.day);
    const board = await boardFor({ kind: 'daily', key: ref.day, scope: ref.day });
    return { board, scope: ref.day, title: `Morsel #${m.number} · ${WEEKDAY[m.weekday]}`, kind: 'daily', dayKey: ref.day };
  }
  if (ref.type === 'trail') {
    const level = Number(ref.level);
    if (!Number.isInteger(level) || level < 1 || level > TRAIL_LEVELS) return 'no such level';
    const cleared = await trailCleared(username);
    const unlocked = username ? cleared + 1 : 3;
    if (level > unlocked) return 'clear the previous level first';
    return { board: trailBoard(level), scope: `t:${level}`, title: `Garden Trail · Level ${level}`, kind: 'trail', level };
  }
  if (ref.type === 'garden') {
    if (typeof ref.id !== 'string' || !/^[a-z0-9]{6,20}$/.test(ref.id)) return 'bad garden';
    const g = await getGarden(ref.id);
    if (!g) return 'garden not found';
    return { board: g.board, scope: `g:${ref.id}`, title: `Garden by u/${g.author}`, kind: 'garden' };
  }
  return 'unknown puzzle';
}

/** Trail results are per player (everyone plays the same levels at their own pace). */
export async function trailStars(username: string): Promise<Record<string, number>> {
  const h = await redis.hGetAll(`trail-stars:${username}`);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(h)) out[k] = Number(v);
  return out;
}

export async function recordTrail(username: string, level: number, stars: number): Promise<void> {
  const prev = Number((await redis.hGet(`trail-stars:${username}`, String(level))) ?? 0);
  if (stars > prev) await redis.hSet(`trail-stars:${username}`, { [String(level)]: String(stars) });
  const cleared = await trailCleared(username);
  if (level > cleared) await redis.set(`trail:${username}`, String(level));
}

export async function hubWeek(username: string | null): Promise<HubDay[]> {
  const out: HubDay[] = [];
  let day = todayKey();
  for (let i = 0; i < 7; i++) {
    const m = meta(day);
    const r = username ? await getResult(day, username) : null;
    out.push({ day, number: m.number, weekday: m.weekday, n: m.n, stars: r ? r.stars : null });
    day = previousDay(day);
  }
  return out;
}

export async function hubGardens(username: string | null): Promise<HubGarden[]> {
  const top = await redis.zRange('garden-likes', 0, 7, { by: 'rank', reverse: true });
  const recent = await redis.zRange('garden-recent', 0, 7, { by: 'rank', reverse: true });
  const ids = [...new Set([...top.map((x) => x.member), ...recent.map((x) => x.member)])].slice(0, 12);
  const out: HubGarden[] = [];
  for (const id of ids) {
    const g = await getGarden(id);
    if (!g) continue;
    const likes = Number((await redis.zScore('garden-likes', id)) ?? 0);
    const r = username ? await getResult(`g:${id}`, username) : null;
    out.push({ id, author: g.author, n: g.board.n, count: g.board.critters.length, likes, stars: r ? r.stars : null });
  }
  return out.sort((a, b) => b.likes - a.likes);
}
