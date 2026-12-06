import { useEffect, useState } from 'react';
import type { HubResponse, InitResponse } from '../shared/api';
import { difficultyFor } from '../shared/morsel';
import { Critter, Icon } from './critters';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type Pick =
  | { type: 'post' }
  | { type: 'daily'; day: string }
  | { type: 'trail'; level: number }
  | { type: 'garden'; id: string }
  | { type: 'practice'; n: 5 | 6 | 7 };

const star = (n: number | null | undefined) => (n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '');

export function Hub({
  init,
  streak,
  onBack,
  onOpen,
  onMaker,
}: {
  init: InitResponse;
  streak: number;
  onBack: () => void;
  onOpen: (p: Pick) => void;
  onMaker: () => void;
}) {
  const [hub, setHub] = useState<HubResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/hub')
      .then((r) => r.json() as Promise<HubResponse>)
      .then((d) => setHub(d))
      .catch(() => setFailed(true));
  }, []);

  const cleared = hub?.trail.cleared ?? 0;
  const total = hub?.trail.total ?? 60;
  const unlocked = init.username ? cleared + 1 : 3;

  return (
    <div className="app hub">
      <header className="top">
        <div>
          <div className="eyebrow">Morsel</div>
          <h1>All gardens</h1>
        </div>
        <div className="top-actions">
          {streak > 0 && <span className="pill">
              <Icon name="flame" size={15} /> {streak}
            </span>}
          <button className="btn" onClick={onBack}>
            <Icon name="back" size={16} /> Back
          </button>
        </div>
      </header>

      <section className="card today" onClick={() => onOpen({ type: 'post' })}>
        <span className="you-pic big">
          <Critter kind="snail" size={44} />
        </span>
        <div className="grow">
          <b>{init.garden ? 'This garden' : "Today's garden"}</b>
          <span className="muted">
            {init.title} {init.result ? `· ${star(init.result.stars)}` : '· not played yet'}
          </span>
        </div>
        <span className="go">▶</span>
      </section>

      <section>
        <div className="sec-head">
          <h2>Garden Trail</h2>
          <span className="muted">
            {cleared}/{total} cleared
          </span>
        </div>
        <p className="muted small-text">60 levels. New critters join one at a time and the gardens grow.</p>
        <div className="trail">
          {Array.from({ length: total }, (_, i) => i + 1).map((L) => {
            const open = L <= unlocked;
            const s = hub?.trail.stars[String(L)];
            const size = L <= 15 ? 5 : L <= 35 ? 6 : 7;
            const isNext = L === unlocked && L <= total;
            return (
              <button
                key={L}
                className={`lvl ${open ? '' : 'locked'} ${s ? 'done' : ''} ${isNext ? 'next' : ''} ${open && (L === 16 || L === 36) ? 'gate-lvl' : ''}`}
                disabled={!open}
                onClick={() => onOpen({ type: 'trail', level: L })}
                title={`Level ${L} · ${size}×${size}`}
              >
                <span className="num">{open ? L : <Icon name="lock" size={16} />}</span>
                {s ? <span className="lstars">{star(s)}</span> : isNext ? <span className="lstars">play</span> : null}
              </button>
            );
          })}
        </div>
        {!init.username && <p className="muted small-text">Log in to save your trail progress. Levels 1–3 are open to everyone.</p>}
      </section>

      <section>
        <div className="sec-head">
          <h2>Past week</h2>
          <span className="muted">missed a day? catch up</span>
        </div>
        <div className="week">
          {(hub?.week ?? []).map((d, i) => (
            <button key={d.day} className={`daychip ${d.stars ? 'done' : ''}`} onClick={() => onOpen(i === 0 && !init.garden ? { type: 'post' } : { type: 'daily', day: d.day })}>
              <b>{i === 0 ? 'Today' : DAY[d.weekday]}</b>
              <span>
                #{d.number} · {difficultyFor(d.n)}
              </span>
              <span className="lstars">{d.stars ? star(d.stars) : ' '}</span>
            </button>
          ))}
          {!hub && !failed && <span className="muted">Loading…</span>}
        </div>
      </section>

      <section>
        <div className="sec-head">
          <h2>Community gardens</h2>
          <span className="muted">made by players</span>
        </div>
        <p className="muted small-text">The most-liked new garden becomes tomorrow's daily garden for everyone, and its maker gets Gardener flair.</p>
        {hub?.nextPick && (
          <button className="card pick" onClick={() => onOpen({ type: 'garden', id: hub.nextPick!.id })}>
            <Icon name="sprout" size={20} />
            <span className="grow">
              <b>Leading for tomorrow</b>
              <span className="muted">
                u/{hub.nextPick.author} · {hub.nextPick.likes} {hub.nextPick.likes === 1 ? 'like' : 'likes'}
              </span>
            </span>
            <span className="go">▶</span>
          </button>
        )}
        {hub && hub.gardens.length === 0 && <p className="muted small-text">No player gardens yet. Be the first!</p>}
        <div className="gardens">
          {(hub?.gardens ?? []).map((g) => (
            <button key={g.id} className={`gcard ${g.stars ? 'done' : ''}`} onClick={() => onOpen({ type: 'garden', id: g.id })}>
              <b>u/{g.author}</b>
              <span className="muted">
                {g.n}×{g.n} · {g.count} critters
              </span>
              <span>
                <Icon name="heart" size={13} /> {g.likes} {g.stars ? `· ${star(g.stars)}` : ''}
              </span>
            </button>
          ))}
        </div>
        <button className="btn primary wide-btn" onClick={onMaker}>
          <Icon name="sprout" size={17} /> Make your own garden
        </button>
      </section>

      <section>
        <div className="sec-head">
          <h2>Endless practice</h2>
          <span className="muted">a fresh garden every time</span>
        </div>
        <div className="maker-row">
          {([5, 6, 7] as const).map((n) => (
            <button key={n} className="btn" onClick={() => onOpen({ type: 'practice', n })}>
              {n}×{n} practice
            </button>
          ))}
        </div>
      </section>
      {failed && <p className="muted">Couldn't load levels. Try again in a moment.</p>}
    </div>
  );
}
