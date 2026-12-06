// Local test server: plays Morsel in a normal browser without uploading to Reddit.
// Usage:  npm run build  then  npm run mock   (open http://localhost:5174/game.html)
// It serves dist/client and fakes the /api routes in memory with the same game rules.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import {
  checkGarden,
  dailyBoard,
  difficultyFor,
  dayInfo,
  solve,
  starsFor,
  trailBoard,
  verifyRoute,
  TRAIL_LEVELS,
  type Board,
} from '../src/shared/morsel.ts';

const root = join(import.meta.dirname, '..', 'dist', 'client');
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const today = process.env['MORSEL_DAY'] ?? new Date().toISOString().slice(0, 10);
const info = dayInfo(new Date(`${today}T12:00:00Z`));
const board = dailyBoard(info);
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

// in-memory state (resets when the server restarts)
const results = new Map<string, any>(); // scope -> result
let cleared = Number(process.env['MORSEL_TRAIL'] ?? 0);
const trailStars: Record<string, number> = {};
const gardens = new Map<string, { board: Board; author: string; likes: number }>();
gardens.set('demo123abc', { board: trailBoard(20), author: 'maya', likes: 12 });
gardens.set('demo456def', { board: trailBoard(9), author: 'dev_k', likes: 5 });
const notes: unknown[] = [{ cell: board.critters[0]![0], note: 0, username: 'maya', avatar: null }];
const FEATURED = process.env['MORSEL_FEATURED'] === '1' ? 'maya' : null;
gardens.get('demo123abc')!.likes = 12;

// fake community: 37 earlier solvers spread over the routes and first bites
const found = new Map<string, Set<number>>();
const crowdOf = (scope: string, b: Board) => {
  const routes = solve(b, 50).map((s) => s.join('-')).sort();
  const solvers = 37;
  const weights = routes.map((_, i) => Math.max(1, Math.round(solvers / (i + 1.6))));
  const total = weights.reduce((x, y) => x + y, 0);
  const shares = weights.map((w) => Math.round((w / total) * 100));
  const bites = new Map<number, number>();
  routes.forEach((r, i) => {
    const c = Number(r.split('-')[0]);
    bites.set(c, (bites.get(c) ?? 0) + shares[i]!);
  });
  return { found: [...(found.get(scope) ?? [])].sort((x, y) => x - y), routeShares: shares, firstBites: [...bites.entries()], solvers };
};

const daysBack = (k: number) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - k);
  return d.toISOString().slice(0, 10);
};

function resolve(ref: any): { board: Board; scope: string; title: string; kind: string; level?: number } | string {
  if (!ref || ref.type === 'post') return { board, scope: today, title: `Morsel #${info.number} · ${WEEK[info.weekday]}`, kind: 'daily' };
  if (ref.type === 'daily') {
    const di = dayInfo(new Date(`${ref.day}T12:00:00Z`));
    return { board: dailyBoard(di), scope: ref.day, title: `Morsel #${di.number} · ${WEEK[di.weekday]}`, kind: 'daily' };
  }
  if (ref.type === 'trail') {
    if (ref.level > cleared + 1) return 'clear the previous level first';
    return { board: trailBoard(ref.level), scope: `t:${ref.level}`, title: `Garden Trail · Level ${ref.level}`, kind: 'trail', level: ref.level };
  }
  if (ref.type === 'garden') {
    const g = gardens.get(ref.id);
    if (!g) return 'garden not found';
    return { board: g.board, scope: `g:${ref.id}`, title: `Garden by u/${g.author}`, kind: 'garden' };
  }
  return 'unknown';
}

const json = (res: import('node:http').ServerResponse, body: unknown) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};
const readBody = (req: import('node:http').IncomingMessage) =>
  new Promise<string>((ok) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => ok(s));
  });

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const p = url.pathname;
  if (p === '/api/init') {
    return json(res, {
      type: 'init', postId: 't3_mock', title: `Morsel #${info.number} · ${WEEK[info.weekday]} · ${board.n}×${board.n}`, garden: null,
      day: { key: info.key, number: info.number, weekday: info.weekday }, board,
      username: 'samarth', avatar: null, result: results.get(today) ?? null, streak: 4, solvers: 37, notes, myNote: null,
      difficulty: difficultyFor(board.n), featuredBy: FEATURED, crowd: results.get(today) ? crowdOf(today, board) : null,
    });
  }
  if (p === '/api/play') {
    const ref = JSON.parse(await readBody(req));
    const t = resolve(ref);
    if (typeof t === 'string') return json(res, { type: 'play', ok: false, reason: t });
    const r = t.kind === 'trail' ? null : results.get(t.scope) ?? null;
    return json(res, { type: 'play', ok: true, ref, title: t.title, board: t.board, result: r, notes: [], crowd: r || found.has(t.scope) ? crowdOf(t.scope, t.board) : null, featuredBy: null });
  }
  if (p === '/api/hub') {
    const week = Array.from({ length: 7 }, (_, k) => {
      const day = daysBack(k);
      const di = dayInfo(new Date(`${day}T12:00:00Z`));
      return { day, number: di.number, weekday: di.weekday, n: di.n, stars: results.get(day)?.stars ?? null };
    });
    const gl = [...gardens.entries()].map(([id, g]) => ({ id, author: g.author, n: g.board.n, count: g.board.critters.length, likes: g.likes, stars: results.get(`g:${id}`)?.stars ?? null }));
    const top = gl.sort((a, b) => b.likes - a.likes)[0];
    return json(res, { type: 'hub', trail: { cleared, total: TRAIL_LEVELS, stars: trailStars }, week, gardens: gl, nextPick: top ? { id: top.id, author: top.author, likes: top.likes } : null });
  }
  if (p === '/api/submit') {
    const { moves, undos, ref, replay } = JSON.parse(await readBody(req));
    const t = resolve(ref);
    if (typeof t === 'string') return json(res, { type: 'submit', ok: false, reason: t });
    const v = verifyRoute(t.board, moves);
    if (!v.ok) return json(res, { type: 'submit', ok: false, reason: v.reason });
    const routes = solve(t.board, 50).map((s) => s.join('-')).sort();
    const result = { stars: starsFor(undos), finalForm: v.finalForm, routeIndex: routes.indexOf(v.routeKey) + 1, totalRoutes: routes.length, sameRoutePct: 24, undos, route: moves };
    if (!found.has(t.scope)) found.set(t.scope, new Set());
    found.get(t.scope)!.add(result.routeIndex);
    if (replay && results.has(t.scope)) return json(res, { type: 'submit', ok: true, result: results.get(t.scope), streak: 5, solvers: 38, firstSolve: false, crowd: crowdOf(t.scope, t.board) });
    if (t.kind === 'trail' && t.level) {
      cleared = Math.max(cleared, t.level);
      trailStars[String(t.level)] = Math.max(trailStars[String(t.level)] ?? 0, result.stars);
    } else if (!results.has(t.scope)) results.set(t.scope, result);
    return json(res, { type: 'submit', ok: true, result: results.get(t.scope) ?? result, streak: 5, solvers: 38, firstSolve: true, crowd: crowdOf(t.scope, t.board) });
  }
  if (p === '/api/note') {
    const { cell, note } = JSON.parse(await readBody(req));
    notes.push({ cell, note, username: 'samarth', avatar: null });
    return json(res, { type: 'note', ok: true, notes });
  }
  if (p === '/api/share') return json(res, { type: 'share', ok: true });
  if (p === '/api/garden') {
    const { n, placements } = JSON.parse(await readBody(req));
    const c = checkGarden(n, placements);
    console.log('garden submitted:', c.ok ? `ok, ${c.board.solutions} routes` : c.reason);
    if (c.ok) gardens.set(Math.random().toString(36).slice(2, 12), { board: c.board, author: 'samarth', likes: 0 });
    return json(res, c.ok ? { type: 'garden', ok: true, url: 'http://localhost:5174/game.html' } : { type: 'garden', ok: false, reason: c.reason });
  }
  if (p === '/api/like') return json(res, { type: 'like', ok: true, likes: 1, liked: true });
  try {
    const path = p === '/' ? '/splash.html' : p;
    const data = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(5174, () => console.log(`Morsel mock: http://localhost:5174/game.html  (day ${info.key}, ${board.n}x${board.n})`));
