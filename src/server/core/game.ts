import { redis, reddit, context } from '@devvit/web/server';
import { dailyBoard, dayInfo, solve, type Board, type Kind, KIND_NAME } from '../../shared/morsel';
import type { Crowd, DayMeta, GardenNote, PlayerResult } from '../../shared/api';

export const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const KIND_EMOJI: Record<Kind, string> = { snail: '🐌', frog: '🐸', snake: '🐍', bee: '🐝', cricket: '🦗' };

export const todayKey = () => new Date().toISOString().slice(0, 10);

/** Which puzzle this post shows: the daily garden for a date, or a player-made garden. */
export type Puzzle = { kind: 'daily'; key: string; scope: string } | { kind: 'garden'; id: string; scope: string };

export function currentPuzzle(): Puzzle {
  const g = context.postData?.['garden'];
  if (typeof g === 'string' && /^[a-z0-9]{6,20}$/.test(g)) return { kind: 'garden', id: g, scope: `g:${g}` };
  const d = context.postData?.['day'];
  const key = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayKey();
  return { kind: 'daily', key, scope: key };
}

export function meta(dayKey: string): DayMeta & { n: number; count: number } {
  const info = dayInfo(new Date(`${dayKey}T12:00:00Z`));
  return { key: info.key, number: info.number, weekday: info.weekday, n: info.n, count: info.count };
}

export type StoredGarden = { board: Board; author: string; created: string };

export async function getGarden(id: string): Promise<StoredGarden | null> {
  const g = await redis.get(`garden:${id}`);
  return g ? (JSON.parse(g) as StoredGarden) : null;
}

export async function boardFor(p: Puzzle): Promise<Board> {
  if (p.kind === 'garden') {
    const g = await getGarden(p.id);
    if (!g) throw new Error('garden not found');
    return g.board;
  }
  const cached = await redis.get(`board:${p.key}`);
  if (cached) return JSON.parse(cached) as Board;
  // A community "Garden of the Day" replaces the generated garden for that date.
  const featured = await redis.get(`featured:${p.key}`);
  if (featured) {
    const g = await getGarden(featured);
    if (g) {
      await redis.set(`board:${p.key}`, JSON.stringify(g.board));
      return g.board;
    }
  }
  const m = meta(p.key);
  const b = dailyBoard({ key: m.key, n: m.n, count: m.count });
  await redis.set(`board:${p.key}`, JSON.stringify(b));
  return b;
}

/** Winning routes in a stable order, so "Route 2 of 4" means the same thing for everyone. */
export async function routesFor(scope: string, b: Board): Promise<string[]> {
  const cached = await redis.get(`routes-list:${scope}`);
  if (cached) return JSON.parse(cached) as string[];
  const list = solve(b, 50).map((s) => s.join('-')).sort();
  await redis.set(`routes-list:${scope}`, JSON.stringify(list));
  return list;
}

export function previousDay(dayKey: string): string {
  const d = new Date(`${dayKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function getStreak(username: string): Promise<{ count: number; last: string | null }> {
  const h = await redis.hGetAll(`streak:${username}`);
  const count = Number(h['count'] ?? 0);
  const last = h['last'] ?? null;
  // A streak is only alive if the last daily solve was today or yesterday.
  const today = todayKey();
  const alive = last === today || last === previousDay(today);
  return { count: alive ? count : 0, last };
}

/** Streaks count only today's daily garden (archive posts and player gardens don't). */
export async function bumpStreak(username: string, dayKey: string): Promise<number> {
  const s = await getStreak(username);
  if (dayKey !== todayKey()) return s.count;
  if (s.last === dayKey) return s.count;
  const count = s.last === previousDay(dayKey) ? s.count + 1 : 1;
  const best = Math.max(count, Number((await redis.hGet(`streak:${username}`, 'best')) ?? 0));
  await redis.hSet(`streak:${username}`, { count: String(count), last: dayKey, best: String(best) });
  return count;
}

export async function getResult(scope: string, username: string): Promise<PlayerResult | null> {
  const r = await redis.hGet(`results:${scope}`, username);
  return r ? (JSON.parse(r) as PlayerResult) : null;
}

export async function getNotes(scope: string): Promise<GardenNote[]> {
  const all = await redis.hGetAll(`notes:${scope}`);
  return Object.values(all)
    .map((v) => JSON.parse(v) as GardenNote)
    .slice(0, 12);
}

export async function setFlair(username: string, form: Kind, streak: number): Promise<void> {
  try {
    await reddit.setUserFlair({
      subredditName: context.subredditName,
      username,
      text: `${KIND_EMOJI[form]} ${KIND_NAME[form]} · 🔥 ${streak}`,
      backgroundColor: '#2f4a33',
      textColor: 'light',
    });
  } catch (e) {
    console.warn('flair failed (the app may need flair permission in this subreddit)', e);
  }
}

/** Who made this day's garden, if the community picked one. */
export async function featuredBy(dayKey: string): Promise<string | null> {
  const id = await redis.get(`featured:${dayKey}`);
  if (!id) return null;
  return (await getGarden(id))?.author ?? null;
}

const PICK_MIN_LIKES = 1;
const PICK_MAX_AGE_DAYS = 7;

/** The most-liked recent player garden that hasn't been featured yet. */
export async function topCandidate(): Promise<{ id: string; author: string; likes: number } | null> {
  const top = await redis.zRange('garden-likes', 0, 14, { by: 'rank', reverse: true });
  const cutoff = Date.now() - PICK_MAX_AGE_DAYS * 86400000;
  for (const { member: id, score } of top) {
    if (score < PICK_MIN_LIKES) break;
    if (await redis.hGet('featured-gardens', id)) continue;
    const g = await getGarden(id);
    if (!g || Date.parse(g.created) < cutoff) continue;
    return { id, author: g.author, likes: score };
  }
  return null;
}

/** Picks the Garden of the Day for a date, before anyone has played that date's garden. */
export async function pickFeatured(dayKey: string): Promise<string | null> {
  if (dayKey !== todayKey()) return null; // only today's post can be a community pick
  if (await redis.get(`featured:${dayKey}`)) return redis.get(`featured:${dayKey}`).then((x) => x ?? null);
  if (await redis.get(`board:${dayKey}`)) return null; // already being played as a generated garden
  const c = await topCandidate();
  if (!c) return null;
  await redis.set(`featured:${dayKey}`, c.id);
  await redis.hSet('featured-gardens', { [c.id]: dayKey });
  try {
    await reddit.setUserFlair({
      subredditName: context.subredditName,
      username: c.author,
      text: `🌱 Gardener · Morsel #${meta(dayKey).number}`,
      backgroundColor: '#e1b54a',
      textColor: 'dark',
    });
  } catch (e) {
    console.warn('gardener flair failed', e);
  }
  return c.id;
}

/** Records a verified solve: which routes this player has found, and what everyone ate first. */
export async function recordFound(scope: string, username: string | null, routeIndex: number, firstCell: number, firstSolve: boolean) {
  if (username) await redis.hSet(`found:${scope}:${username}`, { [String(routeIndex)]: '1' });
  if (firstSolve) await redis.hIncrBy(`firstbite:${scope}`, String(firstCell), 1);
}

export async function crowdFor(scope: string, routes: string[], username: string | null, extraFound: number[] = []): Promise<Crowd> {
  const solvers = Number((await redis.get(`solvers:${scope}`)) ?? 0);
  const [foundH, bites, shares] = await Promise.all([
    username ? redis.hGetAll(`found:${scope}:${username}`) : Promise.resolve({} as Record<string, string>),
    redis.hGetAll(`firstbite:${scope}`),
    Promise.all(routes.map((r) => redis.zScore(`routes:${scope}`, r))),
  ]);
  const found = [...new Set([...Object.keys(foundH).map(Number), ...extraFound])].filter((x) => x >= 1).sort((a, b) => a - b);
  const pct = (x: number) => (solvers ? Math.round((x / solvers) * 100) : 0);
  return {
    found,
    routeShares: shares.map((x) => pct(Number(x ?? 0))),
    firstBites: Object.entries(bites).map(([cell, n]) => [Number(cell), pct(Number(n))] as [number, number]),
    solvers,
  };
}

export async function createDailyPost(dayKey: string) {
  await pickFeatured(dayKey);
  const m = meta(dayKey);
  const by = await featuredBy(dayKey);
  const n = by ? (await boardFor({ kind: 'daily', key: dayKey, scope: dayKey })).n : m.n;
  const title = by
    ? `Morsel #${m.number} · ${WEEKDAY[m.weekday]}: Garden of the Day by u/${by} (${n}×${n})`
    : `Morsel #${m.number} · ${WEEKDAY[m.weekday]}'s garden (${m.n}×${m.n})`;
  const post = await reddit.submitCustomPost({
    title,
    postData: { day: dayKey },
    textFallback: { text: `${title}: a daily puzzle where you become what you eat. Open on new Reddit or the app to play.` },
  });
  await redis.set(`posted:${dayKey}`, post.id);
  return post;
}

export async function createGardenPost(id: string, author: string, n: number, count: number) {
  const title = `Garden by u/${author} · ${n}×${n}, ${count} critters`;
  return reddit.submitCustomPost({
    title,
    postData: { garden: id },
    textFallback: { text: `${title}. A player-made Morsel garden: eat every critter, and become what you eat.` },
  });
}
