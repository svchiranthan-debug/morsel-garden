import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyBoard, dayInfo, solve, verifyRoute, targets } from '../src/shared/morsel.ts';

test('every day in a two-week span yields a solvable, well-formed board', () => {
  for (let d = 0; d < 14; d++) {
    const info = dayInfo(new Date(Date.UTC(2026, 11, 4 + d)));
    const t0 = Date.now();
    const b = dailyBoard(info);
    const ms = Date.now() - t0;
    const sols = solve(b, 50);
    assert.ok(sols.length >= 1, `day ${info.key} unsolvable`);
    assert.equal(b.n, info.n);
    assert.equal(b.critters.length, info.count);
    assert.ok(ms < 3000, `generation too slow: ${ms}ms`);
    const v = verifyRoute(b, sols[0]!);
    assert.ok(v.ok, `verify failed for ${info.key}`);
    console.log(info.key, `n=${b.n}`, `critters=${b.critters.length}`, `routes=${b.solutions}`, `${ms}ms`);
  }
});

test('same date gives the same board (client and server agree)', () => {
  const info = dayInfo(new Date(Date.UTC(2026, 11, 5)));
  assert.deepEqual(dailyBoard(info), dailyBoard(info));
});

test('illegal and incomplete routes are rejected', () => {
  const b = dailyBoard(dayInfo(new Date(Date.UTC(2026, 11, 5))));
  const sol = solve(b, 1)[0]!;
  assert.equal(verifyRoute(b, sol.slice(0, -1)).ok, false);
  const bogus = [...sol];
  bogus[0] = b.start;
  assert.equal(verifyRoute(b, bogus).ok, false);
});

test('sliders stop at the first critter', () => {
  const n = 5;
  const crit = new Map<number, 'snail' | 'frog'>([
    [0 * n + 2, 'snail'],
    [2 * n + 2, 'frog'],
  ]);
  // snake at bottom middle sliding up must stop at row 2, not reach row 0
  assert.deepEqual(targets('snake', 4 * n + 2, crit, n), [2 * n + 2]);
});

test('garden maker: a played route is accepted, a blocked slide is rejected', async () => {
  const { checkGarden, startCell } = await import('../src/shared/morsel.ts');
  const n = 5;
  const s = startCell(n); // 22
  // snail steps up to 17 (snake), snake slides up to 2 (bee), bee slides diag to 8? (2 -> 8 is +1 row +1 col)
  const ok = checkGarden(n, [[17, 'snake'], [2, 'bee'], [8, 'frog'], [18, 'snail'], [13, 'cricket'], [16, 'bee']]);
  assert.ok(ok.ok, JSON.stringify(ok));
  // the snake at 17 slides up to 2, then a critter placed at 7 (between them) blocks that slide
  const blocked = checkGarden(n, [[17, 'snake'], [2, 'bee'], [8, 'snail'], [7, 'frog'], [19, 'snail'], [24, 'bee']]);
  assert.equal(blocked.ok, false);
  assert.equal(s, 22);
});

test('maker never offers a spot that would block an earlier slide', async () => {
  const { makerSpots, checkGarden, KINDS } = await import('../src/shared/morsel.ts');
  for (let seed = 1; seed <= 300; seed++) {
    let x = seed;
    const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
    const n = [5, 6, 7][seed % 3]!;
    const pl: [number, (typeof KINDS)[number]][] = [];
    for (let i = 0; i < 10; i++) {
      const spots = makerSpots(pl, n);
      if (!spots.length) break;
      pl.push([spots[Math.floor(rnd() * spots.length)]!, KINDS[Math.floor(rnd() * 5)]!]);
    }
    if (pl.length >= 6) assert.ok(checkGarden(n, pl).ok, `seed ${seed}: ${JSON.stringify(checkGarden(n, pl))}`);
  }
});

test('garden trail: all 60 levels generate, are solvable and get bigger', async () => {
  const { trailBoard, trailSpec, solve, TRAIL_LEVELS } = await import('../src/shared/morsel.ts');
  const t0 = Date.now();
  let prevN = 0;
  for (let L = 1; L <= TRAIL_LEVELS; L++) {
    const b = trailBoard(L);
    const spec = trailSpec(L);
    assert.ok(solve(b, 1).length === 1, `level ${L} unsolvable`);
    assert.equal(b.critters.length, spec.count, `level ${L} critter count`);
    assert.ok(b.n >= prevN);
    prevN = b.n;
  }
  console.log('trail generated in', Date.now() - t0, 'ms');
  const first = trailBoard(1);
  assert.ok(first.critters.every(([, k]) => k === 'frog'), 'level 1 is frogs only');
});

test('practice boards are solvable and differ by seed', async () => {
  const { practiceBoard, solve } = await import('../src/shared/morsel.ts');
  const a = practiceBoard(6, 'a'), b = practiceBoard(6, 'b');
  assert.ok(solve(a, 1).length && solve(b, 1).length);
  assert.notDeepEqual(a.critters, b.critters);
});

test('tutorial garden has exactly one route: frog, bee, cricket', async () => {
  const { tutorialBoard, solve, routeKinds } = await import('../src/shared/morsel.ts');
  const b = tutorialBoard();
  const sols = solve(b, 10);
  assert.equal(sols.length, 1);
  assert.deepEqual(routeKinds(b, sols[0]!), ['snail', 'frog', 'bee', 'cricket']);
});

test('difficulty labels follow board size', async () => {
  const { difficultyFor } = await import('../src/shared/morsel.ts');
  assert.equal(difficultyFor(5), 'gentle');
  assert.equal(difficultyFor(6), 'medium');
  assert.equal(difficultyFor(7), 'tricky');
});
