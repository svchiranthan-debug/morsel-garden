import { useState } from 'react';
import { navigateTo, showToast } from '@devvit/web/client';
import { KINDS, KIND_MOVE, KIND_NAME, MAKER, checkGarden, makerSpots, solve, startCell, type Kind } from '../shared/morsel';
import type { GardenResponse } from '../shared/api';
import { Critter } from './critters';
import { sfx } from './sound';

/**
 * Garden Maker: you build a puzzle by playing it.
 * Pick a critter, tap a gold spot your current critter can reach, and you jump there and become it.
 * Because you walked the route yourself, the garden is always solvable; the server checks it again.
 */
export function Maker({ onExit, canPublish }: { onExit: () => void; canPublish: boolean }) {
  const [n, setN] = useState<5 | 6 | 7>(6);
  const [kind, setKind] = useState<Kind>('frog');
  const [placements, setPlacements] = useState<[number, Kind][]>([]);
  const [busy, setBusy] = useState(false);

  const start = startCell(n);
  const last = placements[placements.length - 1];
  const pos = last ? last[0] : start;
  const form: Kind = last ? last[1] : 'snail';
  const spots = makerSpots(placements, n);
  const check = placements.length >= MAKER.minCritters ? checkGarden(n, placements) : null;
  const routes = placements.length ? solve({ n, start, critters: placements }, 50).length : 0;
  const full = placements.length >= MAKER.maxCritters;

  const place = (cell: number) => {
    if (full || !spots.includes(cell)) {
      sfx.tap();
      return;
    }
    sfx.voice(kind);
    setPlacements([...placements, [cell, kind]]);
  };

  const publish = async () => {
    if (!check?.ok) return;
    setBusy(true);
    try {
      const r = await fetch('/api/garden', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ n, placements }),
      });
      const d = (await r.json()) as GardenResponse;
      if (d.ok && d.url) {
        sfx.win();
        showToast('Your garden is posted!');
        navigateTo(d.url);
      } else showToast(d.reason ?? 'Could not post your garden');
    } catch {
      showToast('Network error, try again');
    } finally {
      setBusy(false);
    }
  };

  const cellStyle = (p: number) => ({
    left: `${((p % n) * 100) / n}%`,
    top: `${(Math.floor(p / n) * 100) / n}%`,
    width: `${100 / n}%`,
    height: `${100 / n}%`,
  });

  return (
    <div className="app">
      <header className="top">
        <div>
          <div className="eyebrow">Garden Maker</div>
          <h1>Build a garden by playing it</h1>
        </div>
        <div className="top-actions">
          <button className="btn" onClick={onExit}>
            Back
          </button>
        </div>
      </header>

      <div className="maker-row">
        <span className="muted">Size</span>
        {MAKER.sizes.map((s) => (
          <button
            key={s}
            className={`chip ${s === n ? 'on' : ''}`}
            disabled={placements.length > 0}
            onClick={() => setN(s)}
          >
            {s}×{s}
          </button>
        ))}
      </div>

      <div className="maker-row palette">
        {KINDS.map((k) => (
          <button key={k} className={`pal ${k === kind ? 'on' : ''}`} onClick={() => setKind(k)} aria-label={KIND_NAME[k]}>
            <Critter kind={k} size={40} />
            <span>{KIND_NAME[k]}</span>
          </button>
        ))}
      </div>

      <div className="status">
        <span className="you">
          <Critter kind={form} size={30} />
          You are a <b>{KIND_NAME[form]}</b>
          <span className="muted">· {KIND_MOVE[form]}</span>
        </span>
        <span className="muted">
          {placements.length}/{MAKER.maxCritters}
        </span>
      </div>

      <div className="board-wrap">
        <div className="board">
          {Array.from({ length: n * n }, (_, p) => (
            <button
              key={p}
              className={`tile ${(Math.floor(p / n) + (p % n)) % 2 ? 'b' : 'a'}`}
              style={cellStyle(p)}
              onClick={() => place(p)}
              aria-label={`cell ${p}`}
            >
              {p === start && <span className="gate" />}
              {spots.includes(p) && !full && <span className="spot" />}
            </button>
          ))}
          {placements.slice(0, -1).map(([p, k], i) => (
            <div key={p} className="critter" style={cellStyle(p)}>
              <Critter kind={k} />
              <span className="order">{i + 1}</span>
            </div>
          ))}
          <div className="token" style={cellStyle(pos)}>
            <div>
              <div key={`${pos}-${form}`} className="morph">
                <Critter kind={form} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="coach">
        {placements.length === 0
          ? `Pick a critter above, then tap a gold spot. You hop there and become it. Players will have to eat them in an order that works.`
          : spots.length === 0 && !full
            ? 'No room left for this critter to reach. Undo, or post your garden if it has enough critters.'
            : check && !check.ok
              ? check.reason
              : placements.length < MAKER.minCritters
                ? `Place ${MAKER.minCritters - placements.length} more. Ways to clear it so far: ${routes}.`
                : `Ready to post. Ways to clear it: ${routes}${routes > 8 ? ' (lots, so it may be easy)' : routes <= 2 ? ' (tricky!)' : ''}.`}
      </div>

      <div className="controls">
        <button className="btn" onClick={() => setPlacements(placements.slice(0, -1))} disabled={!placements.length}>
          Undo
        </button>
        <button className="btn" onClick={() => setPlacements([])} disabled={!placements.length}>
          Clear
        </button>
        <button
          className="btn primary"
          disabled={!check?.ok || busy || !canPublish}
          onClick={() => void publish()}
          title={canPublish ? '' : 'Log in to post a garden'}
        >
          {busy ? 'Posting…' : 'Post my garden'}
        </button>
      </div>
    </div>
  );
}
