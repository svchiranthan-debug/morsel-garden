import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import { verifyRoute, starsFor, NOTES, KIND_NAME, checkGarden, type Kind, KINDS, difficultyFor, routeKinds } from '../../shared/morsel';
import type {
  ErrorResponse,
  GardenInfo,
  GardenRequest,
  HubResponse,
  PlayResponse,
  PuzzleRef,
  GardenResponse,
  InitResponse,
  LikeResponse,
  NoteRequest,
  NoteResponse,
  PlayerResult,
  ShareResponse,
  SubmitRequest,
  SubmitResponse,
} from '../../shared/api';
import {
  boardFor,
  bumpStreak,
  crowdFor,
  featuredBy,
  recordFound,
  topCandidate,
  createGardenPost,
  currentPuzzle,
  getGarden,
  getNotes,
  getResult,
  getStreak,
  meta,
  routesFor,
  setFlair,
  todayKey,
  KIND_EMOJI,
  WEEKDAY,
} from '../core/game';
import { hubGardens, hubWeek, recordTrail, resolveRef, trailCleared, trailStars } from '../core/levels';
import { TRAIL_LEVELS } from '../../shared/morsel';

export const api = new Hono();

async function gardenInfo(id: string, username: string | null): Promise<GardenInfo | null> {
  const g = await getGarden(id);
  if (!g) return null;
  const likes = Number((await redis.zScore('garden-likes', id)) ?? 0);
  const liked = username ? Boolean(await redis.hGet(`liked:${id}`, username)) : false;
  return { id, author: g.author, likes, liked };
}

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) return c.json<ErrorResponse>({ status: 'error', message: 'postId missing' }, 400);
  try {
    const p = currentPuzzle();
    const board = await boardFor(p);
    const username = context.username ?? null;
    const dayKey = p.kind === 'daily' ? p.key : todayKey();
    const m = meta(dayKey);
    const [result, streak, solvers, notes, avatar, garden] = await Promise.all([
      username ? getResult(p.scope, username) : Promise.resolve(null),
      username ? getStreak(username) : Promise.resolve({ count: 0, last: null }),
      redis.get(`solvers:${p.scope}`),
      getNotes(p.scope),
      username ? reddit.getSnoovatarUrl(username).catch(() => undefined) : Promise.resolve(undefined),
      p.kind === 'garden' ? gardenInfo(p.id, username) : Promise.resolve(null),
    ]);
    const mine = username ? notes.find((x) => x.username === username) : undefined;
    const by = p.kind === 'daily' ? await featuredBy(p.key) : null;
    const title =
      p.kind === 'garden' && garden
        ? `Garden by u/${garden.author} · ${board.n}×${board.n}`
        : `Morsel #${m.number} · ${WEEKDAY[m.weekday]} · ${board.n}×${board.n}`;
    const crowd = result ? await crowdFor(p.scope, await routesFor(p.scope, board), username, [result.routeIndex]) : null;
    return c.json<InitResponse>({
      type: 'init',
      postId,
      title,
      garden,
      day: { key: m.key, number: m.number, weekday: m.weekday },
      board,
      username,
      avatar: avatar ?? null,
      result,
      streak: streak.count,
      solvers: Number(solvers ?? 0),
      notes,
      myNote: mine ? mine.note : null,
      difficulty: difficultyFor(board.n),
      featuredBy: by,
      crowd,
    });
  } catch (e) {
    console.error('init failed', e);
    return c.json<ErrorResponse>({ status: 'error', message: 'init failed' }, 500);
  }
});

api.post('/submit', async (c) => {
  let body: SubmitRequest;
  try {
    body = await c.req.json<SubmitRequest>();
  } catch {
    return c.json<SubmitResponse>({ type: 'submit', ok: false, reason: 'bad request' }, 400);
  }
  const moves = Array.isArray(body.moves) ? body.moves.filter((x) => Number.isInteger(x)).slice(0, 60) : [];
  const undos = Number.isInteger(body.undos) && body.undos >= 0 ? Math.min(body.undos, 99) : 0;
  const username = context.username ?? null;
  const target = await resolveRef(body.ref, username);
  if (typeof target === 'string') return c.json<SubmitResponse>({ type: 'submit', ok: false, reason: target });
  const { board, scope } = target;
  const v = verifyRoute(board, moves);
  if (!v.ok) return c.json<SubmitResponse>({ type: 'submit', ok: false, reason: v.reason });

  const routes = await routesFor(scope, board);
  const routeIndex = Math.max(1, routes.indexOf(v.routeKey) + 1);
  const base = { stars: starsFor(undos), finalForm: v.finalForm, routeIndex, totalRoutes: routes.length, undos, route: moves };

  if (!username) {
    const crowd = await crowdFor(scope, routes, null, [routeIndex]);
    return c.json<SubmitResponse>({ type: 'submit', ok: true, result: { ...base, sameRoutePct: 0 }, streak: 0, solvers: crowd.solvers, firstSolve: false, crowd });
  }

  // Trail levels: per-player progress, best stars kept, replays allowed.
  if (target.kind === 'trail' && target.level) {
    const first = !(await redis.hGet(`trail-seen:${target.level}`, username));
    await recordTrail(username, target.level, base.stars);
    let solvers = Number((await redis.get(`solvers:${scope}`)) ?? 0);
    let same = Number((await redis.zScore(`routes:${scope}`, v.routeKey)) ?? 0);
    if (first && !body.replay) {
      await redis.hSet(`trail-seen:${target.level}`, { [username]: '1' });
      solvers = await redis.incrBy(`solvers:${scope}`, 1);
      same = await redis.zIncrBy(`routes:${scope}`, v.routeKey, 1);
    }
    await recordFound(scope, username, routeIndex, moves[0]!, first && !body.replay);
    const s = await getStreak(username);
    const crowd = await crowdFor(scope, routes, username);
    return c.json<SubmitResponse>({ type: 'submit', ok: true, result: { ...base, sameRoutePct: solvers ? Math.round((same / solvers) * 100) : 0 }, streak: s.count, solvers, firstSolve: first, crowd });
  }

  const existing = await getResult(scope, username);
  if (existing) {
    // A replay: it can't change your result, but every new route you find counts.
    await recordFound(scope, username, routeIndex, moves[0]!, false);
    const s = await getStreak(username);
    const crowd = await crowdFor(scope, routes, username);
    return c.json<SubmitResponse>({ type: 'submit', ok: true, result: existing, streak: s.count, solvers: crowd.solvers, firstSolve: false, crowd });
  }

  const solvers = await redis.incrBy(`solvers:${scope}`, 1);
  const same = await redis.zIncrBy(`routes:${scope}`, v.routeKey, 1);
  const result: PlayerResult = { ...base, sameRoutePct: Math.round((same / solvers) * 100) };
  await redis.hSet(`results:${scope}`, { [username]: JSON.stringify(result) });
  let streak = (await getStreak(username)).count;
  if (target.kind === 'daily' && target.dayKey) {
    streak = await bumpStreak(username, target.dayKey);
    if (target.dayKey === todayKey()) await setFlair(username, v.finalForm, streak);
  }
  await recordFound(scope, username, routeIndex, moves[0]!, true);
  const crowd = await crowdFor(scope, routes, username);
  return c.json<SubmitResponse>({ type: 'submit', ok: true, result, streak, solvers, firstSolve: true, crowd });
});

/** Loads any puzzle (archive day, trail level, community garden) to play inside the current post. */
api.post('/play', async (c) => {
  let ref: PuzzleRef;
  try {
    ref = await c.req.json<PuzzleRef>();
  } catch {
    return c.json<PlayResponse>({ type: 'play', ok: false, reason: 'bad request' }, 400);
  }
  const username = context.username ?? null;
  const t = await resolveRef(ref, username);
  if (typeof t === 'string') return c.json<PlayResponse>({ type: 'play', ok: false, reason: t });
  let result: PlayerResult | null = null;
  if (username && t.kind !== 'trail') result = await getResult(t.scope, username);
  const notes = t.kind === 'trail' ? [] : await getNotes(t.scope);
  const solvedTrail: Record<string, string> = t.kind === 'trail' && username ? await redis.hGetAll(`found:${t.scope}:${username}`) : {};
  const crowd = result || Object.keys(solvedTrail).length ? await crowdFor(t.scope, await routesFor(t.scope, t.board), username) : null;
  const by = t.kind === 'daily' && t.dayKey ? await featuredBy(t.dayKey) : null;
  return c.json<PlayResponse>({ type: 'play', ok: true, ref, title: t.title, board: t.board, result, notes, crowd, featuredBy: by });
});

/** Everything for the Levels screen. */
api.get('/hub', async (c) => {
  const username = context.username ?? null;
  const [cleared, stars, week, gardens, nextPick] = await Promise.all([
    trailCleared(username),
    username ? trailStars(username) : Promise.resolve({}),
    hubWeek(username),
    hubGardens(username),
    topCandidate(),
  ]);
  return c.json<HubResponse>({ type: 'hub', trail: { cleared, total: TRAIL_LEVELS, stars }, week, gardens, nextPick });
});

api.post('/note', async (c) => {
  const username = context.username;
  const p = currentPuzzle();
  if (!username) return c.json<NoteResponse>({ type: 'note', ok: false, notes: [], reason: 'log in to leave a note' });
  const result = await getResult(p.scope, username);
  if (!result) return c.json<NoteResponse>({ type: 'note', ok: false, notes: [], reason: 'solve first' });
  let body: NoteRequest;
  try {
    body = await c.req.json<NoteRequest>();
  } catch {
    return c.json<NoteResponse>({ type: 'note', ok: false, notes: [], reason: 'bad request' }, 400);
  }
  const board = await boardFor(p);
  const valid =
    Number.isInteger(body.cell) && body.cell >= 0 && body.cell < board.n * board.n &&
    Number.isInteger(body.note) && body.note >= 0 && body.note < NOTES.length;
  if (!valid) return c.json<NoteResponse>({ type: 'note', ok: false, notes: [], reason: 'invalid note' });
  const existing = await redis.hGet(`notes:${p.scope}`, username);
  if (existing) return c.json<NoteResponse>({ type: 'note', ok: false, notes: await getNotes(p.scope), reason: 'one note per garden' });
  const avatar = (await reddit.getSnoovatarUrl(username).catch(() => undefined)) ?? null;
  await redis.hSet(`notes:${p.scope}`, { [username]: JSON.stringify({ cell: body.cell, note: body.note, username, avatar }) });
  return c.json<NoteResponse>({ type: 'note', ok: true, notes: await getNotes(p.scope) });
});

/** Posts the player's result as a comment. Only ever called from its own button. */
api.post('/share', async (c) => {
  const { postId, username } = context;
  if (!postId || !username) return c.json<ShareResponse>({ type: 'share', ok: false, reason: 'log in to share' });
  const p = currentPuzzle();
  const result = await getResult(p.scope, username);
  if (!result) return c.json<ShareResponse>({ type: 'share', ok: false, reason: 'solve first' });
  const label = p.kind === 'daily' ? `Morsel #${meta(p.key).number}` : 'This garden';
  const board = await boardFor(p);
  const chain = routeKinds(board, result.route).map((k) => KIND_EMOJI[k]).join('→');
  const found = Object.keys(await redis.hGetAll(`found:${p.scope}:${username}`)).length || 1;
  const rare = result.sameRoutePct > 0 && result.sameRoutePct <= 20 ? ' (rare!)' : '';
  const text = `${label} ${'⭐'.repeat(result.stars)}  \n${chain}  \nFinished as a ${KIND_NAME[result.finalForm].toLowerCase()} · route ${result.routeIndex} of ${result.totalRoutes}${rare} · found ${found}/${result.totalRoutes} routes`;
  try {
    await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    return c.json<ShareResponse>({ type: 'share', ok: true });
  } catch (e) {
    console.error('share failed', e);
    return c.json<ShareResponse>({ type: 'share', ok: false, reason: 'could not post comment' });
  }
});

/** Publishes a player-made garden as its own post, after the server re-checks it. */
api.post('/garden', async (c) => {
  const username = context.username;
  if (!username) return c.json<GardenResponse>({ type: 'garden', ok: false, reason: 'log in to share a garden' });
  let body: GardenRequest;
  try {
    body = await c.req.json<GardenRequest>();
  } catch {
    return c.json<GardenResponse>({ type: 'garden', ok: false, reason: 'bad request' }, 400);
  }
  const placements = Array.isArray(body.placements)
    ? body.placements
        .slice(0, 20)
        .filter((x): x is [number, Kind] => Array.isArray(x) && Number.isInteger(x[0]) && KINDS.includes(x[1] as Kind))
    : [];
  const check = checkGarden(Number(body.n), placements);
  if (!check.ok) return c.json<GardenResponse>({ type: 'garden', ok: false, reason: check.reason });

  const quotaKey = `maker:${username}:${todayKey()}`;
  const made = await redis.incrBy(quotaKey, 1);
  await redis.expire(quotaKey, 60 * 60 * 26);
  if (made > 3) return c.json<GardenResponse>({ type: 'garden', ok: false, reason: 'you can share 3 gardens a day' });

  const id = Math.random().toString(36).slice(2, 12);
  await redis.set(`garden:${id}`, JSON.stringify({ board: check.board, author: username, created: new Date().toISOString() }));
  await redis.zAdd('garden-likes', { member: id, score: 0 });
  await redis.zAdd('garden-recent', { member: id, score: Date.now() });
  try {
    const post = await createGardenPost(id, username, check.board.n, check.board.critters.length);
    return c.json<GardenResponse>({ type: 'garden', ok: true, url: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` });
  } catch (e) {
    console.error('garden post failed', e);
    return c.json<GardenResponse>({ type: 'garden', ok: false, reason: 'could not create the post' });
  }
});

api.post('/like', async (c) => {
  const username = context.username;
  const p = currentPuzzle();
  if (!username || p.kind !== 'garden') return c.json<LikeResponse>({ type: 'like', ok: false, likes: 0, liked: false });
  const already = await redis.hGet(`liked:${p.id}`, username);
  if (!already) {
    await redis.hSet(`liked:${p.id}`, { [username]: '1' });
    await redis.zIncrBy('garden-likes', p.id, 1);
  }
  const likes = Number((await redis.zScore('garden-likes', p.id)) ?? 0);
  return c.json<LikeResponse>({ type: 'like', ok: true, likes, liked: true });
});
