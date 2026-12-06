import '@fontsource/fraunces/latin-600.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-700.css';
import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import { KIND_EMOJI, KIND_MOVE, KIND_NAME, KINDS, NOTES, difficultyFor, reach, routeKinds, solve, starsFor, targets, tutorialBoard, type Board, type Kind } from '../shared/morsel';
import type {
  Crowd,
  GardenNote,
  InitResponse,
  LikeResponse,
  NoteResponse,
  PlayerResult,
  PuzzleRef,
  ShareResponse,
  SubmitResponse,
} from '../shared/api';
import { Critter, Icon } from './critters';
import { Maker } from './maker';
import { Hub, type Pick } from './hub';
import { isMuted, setMuted, sfx } from './sound';

const MOVE_MS = 380;
const HUE: Record<Kind, string[]> = {
  snail: ['#c7783f', '#e8c48a', '#8c4a22'],
  frog: ['#60b452', '#a8e094', '#2f6e2c'],
  snake: ['#96c03c', '#c8e07a', '#5f8a26'],
  bee: ['#f3c22f', '#28221c', '#fff3b0'],
  cricket: ['#488238', '#7cb86a', '#2c5a22'],
};
const PETALS = ['#f4a6b8', '#f0c45c', '#ffffff', '#b9a6f4', '#f48a6a', '#a8e094'];

export function Stars({ n }: { n: number }) {
  return (
    <span className="stars" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < n ? 'star on' : 'star'}>
          ★
        </span>
      ))}
    </span>
  );
}

function useTutorial() {
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem('morsel-tutorial') === '1';
    } catch {
      return false;
    }
  });
  const done = useCallback(() => {
    setSeen(true);
    try {
      localStorage.setItem('morsel-tutorial', '1');
    } catch {
      /* ignore */
    }
  }, []);
  return { seen, done };
}

function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
        <h2>How to play</h2>
        <p>
          Every move must <b>land on a critter and eat it</b>. Then you move like whatever you just ate. Eat every critter
          to clear the garden.
        </p>
        <div className="rules-grid">
          {KINDS.map((k) => (
            <div key={k} className="rule">
              <Critter kind={k} size={44} />
              <div>
                <b>{KIND_NAME[k]}</b>
                <span>{KIND_MOVE[k]}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="muted">Each undo costs one of your three stars. Everyone gets the same garden each day.</p>
        <button className="btn primary" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  );
}

/** A few grass tufts and flowers around the garden frame (never on the tiles). */
function Tufts() {
  const tuft = (flower: string) => (
    <svg viewBox="0 0 40 30" width="100%" height="100%" aria-hidden="true">
      <path d="M6 29 Q8 14 4 6 M12 29 Q12 12 16 4 M18 29 Q20 18 26 12 M24 29 Q28 20 34 18" fill="none" stroke="#5f9a5c" strokeWidth="3" strokeLinecap="round" />
      <circle cx="31" cy="10" r="4.5" fill={flower} stroke="#1f2a1f" strokeWidth="1.6" />
      <circle cx="31" cy="10" r="1.6" fill="#f3d36b" />
    </svg>
  );
  return (
    <>
      <span className="tuft t1">{tuft('#f4a6b8')}</span>
      <span className="tuft t2">{tuft('#fffdf6')}</span>
      <span className="tuft t3">{tuft('#b9a6f4')}</span>
    </>
  );
}

/** What is being played right now. */
type Active = {
  key: string;
  ref: PuzzleRef | { type: 'practice'; n: 5 | 6 | 7; seed: string } | { type: 'tutorial' };
  title: string;
  board: Board;
  result: PlayerResult | null;
  notes: GardenNote[];
  isPost: boolean; // the puzzle of the post you're in (notes, sharing and likes work here)
  crowd: Crowd | null;
  featuredBy: string | null;
};

type PlayProps = {
  a: Active;
  init: InitResponse;
  streak: number;
  setStreak: (n: number) => void;
  onHub: () => void;
  onMaker: () => void;
  onNext: (() => void) | null;
  nextLabel: string;
};

function Play({ a, init, streak, setStreak, onHub, onMaker, onNext, nextLabel }: PlayProps) {
  const board = a.board;
  const n = board.n;
  const tutorial = a.ref.type === 'tutorial';
  const practiceRef = a.ref.type === 'practice' || tutorial;
  const [phase, setPhase] = useState<'play' | 'won'>(a.result ? 'won' : 'play');
  const [moves, setMoves] = useState<number[]>(a.result?.route ?? []);
  const [undos, setUndos] = useState(0);
  const [eating, setEating] = useState<{ cell: number; kind: Kind; from: Kind } | null>(null);
  const [shownForm, setShownForm] = useState<Kind>(a.result?.route?.length ? a.result.finalForm : 'snail');
  const [hopKey, setHopKey] = useState(0);
  const [bursts, setBursts] = useState<{ id: number; cell: number; kind: Kind }[]>([]);
  const [callout, setCallout] = useState<{ id: number; kind: Kind } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlayerResult | null>(a.result);
  const [crowd, setCrowd] = useState<Crowd | null>(a.crowd);
  const [localFound, setLocalFound] = useState<number[]>(a.result ? [a.result.routeIndex] : []);
  const [solvers, setSolvers] = useState(a.isPost ? init.solvers : 0);
  const [notes, setNotes] = useState<GardenNote[]>(a.notes);
  const [showNotes, setShowNotes] = useState(false);
  const [peeked, setPeeked] = useState(false);
  const [noteCell, setNoteCell] = useState<number | null>(null);
  const [myNote, setMyNote] = useState<number | null>(a.isPost ? init.myNote : null);
  const [rules, setRules] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [replay, setReplay] = useState(false);
  const [likes, setLikes] = useState({ n: init.garden?.likes ?? 0, mine: init.garden?.liked ?? false });
  const tut = useTutorial();
  const timer = useRef<number | null>(null);

  const state = useMemo(() => {
    const rem = new Map(board.critters);
    let pos = board.start;
    let form: Kind = 'snail';
    for (const m of moves) {
      form = rem.get(m)!;
      rem.delete(m);
      pos = m;
    }
    const legal = targets(form, pos, rem, n);
    return { rem, pos, form, legal, stuck: rem.size > 0 && legal.length === 0 };
  }, [board, moves, n]);

  const stars = starsFor(undos + (peeked ? 1 : 0));

  const finish = async (finalMoves: number[], undoCount: number) => {
    if (practiceRef || replay) {
      // practice and replays are scored locally and never change saved results
      const routes = solve(board, 50).map((s) => s.join('-')).sort();
      const routeIndex = Math.max(1, routes.indexOf(finalMoves.join('-')) + 1);
      setResult({
        stars: starsFor(undoCount),
        finalForm: board.critters.find(([p]) => p === finalMoves[finalMoves.length - 1])![1],
        routeIndex,
        totalRoutes: routes.length,
        sameRoutePct: 0,
        undos: undoCount,
        route: finalMoves,
      });
      setLocalFound((f) => (f.includes(routeIndex) ? f : [...f, routeIndex]));
      setPhase('won');
      sfx.win();
      if (replay && !practiceRef) {
        // the server records the newly found route (your saved result stays the same)
        fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ moves: finalMoves, undos: undoCount, replay: true, ...(a.isPost ? {} : { ref: a.ref }) }),
        })
          .then((r) => r.json() as Promise<SubmitResponse>)
          .then((d) => {
            if (d.ok) setCrowd(d.crowd);
          })
          .catch(() => undefined);
      }
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moves: finalMoves, undos: undoCount, ...(a.isPost ? {} : { ref: a.ref }) }),
      });
      const d = (await r.json()) as SubmitResponse;
      if (d.ok) {
        setResult(d.result);
        setCrowd(d.crowd);
        setLocalFound((f) => (f.includes(d.result.routeIndex) ? f : [...f, d.result.routeIndex]));
        if (a.ref.type !== 'trail') setStreak(d.streak);
        setSolvers(d.solvers);
        setPhase('won');
        sfx.win();
      } else showToast(`Couldn't verify that route (${d.reason})`);
    } catch {
      showToast('Network error, try again');
    } finally {
      setBusy(false);
    }
  };

  const eat = (cell: number, el?: HTMLElement) => {
    if (busy || eating || phase !== 'play') return;
    if (!state.legal.includes(cell)) {
      sfx.tap();
      el?.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }], { duration: 180 });
      return;
    }
    const kind = state.rem.get(cell)!;
    sfx.step(state.form);
    setEating({ cell, kind, from: state.form });
    setHopKey((k) => k + 1);
    const next = [...moves, cell];
    setMoves(next);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      sfx.chomp();
      sfx.voice(kind);
      try {
        navigator.vibrate?.(12);
      } catch {
        /* not supported */
      }
      const id = Date.now();
      setBursts((b) => [...b.slice(-3), { id, cell, kind }]);
      setCallout({ id, kind });
      window.setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 700);
      setShownForm(kind);
      setEating(null);
      window.setTimeout(() => sfx.morph(), 60);
      if (next.length === board.critters.length) void finish(next, undos + (peeked ? 1 : 0));
      if (next.length >= 2) tut.done();
    }, MOVE_MS);
  };

  const formAfter = (list: number[]): Kind => {
    const last = list[list.length - 1];
    return last === undefined ? 'snail' : board.critters.find(([p]) => p === last)![1];
  };

  const undo = () => {
    if (!moves.length || eating) return;
    const prev = moves.slice(0, -1);
    setMoves(prev);
    setUndos((u) => u + 1);
    setShownForm(formAfter(prev));
    sfx.undo();
  };

  const restart = () => {
    if (!moves.length || eating) return;
    setMoves([]);
    setUndos((u) => u + 1);
    setShownForm('snail');
    sfx.undo();
  };

  const playAgain = () => {
    setReplay(true);
    setMoves([]);
    setUndos(0);
    setShownForm('snail');
    setPeeked(false);
    setPhase('play');
  };

  const share = async () => {
    const r = await fetch('/api/share', { method: 'POST' });
    const d = (await r.json()) as ShareResponse;
    showToast(d.ok ? 'Posted your result in the comments' : `Couldn't post: ${d.reason ?? 'error'}`);
  };

  const copy = async () => {
    if (!result) return;
    const chain = routeKinds(board, result.route).map((k) => KIND_EMOJI[k]).join('→');
    const text = `${a.title} ${'⭐'.repeat(result.stars)}\n${chain}\nroute ${result.routeIndex}/${result.totalRoutes} · found ${found.length}/${result.totalRoutes} · Morsel on Reddit`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Result copied');
    } catch {
      showToast(text);
    }
  };

  const like = async () => {
    const r = await fetch('/api/like', { method: 'POST' });
    const d = (await r.json()) as LikeResponse;
    if (d.ok) setLikes({ n: d.likes, mine: d.liked });
  };

  const leaveNote = async (note: number) => {
    if (noteCell === null) return;
    const r = await fetch('/api/note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cell: noteCell, note }),
    });
    const d = (await r.json()) as NoteResponse;
    if (d.ok) {
      setNotes(d.notes);
      setMyNote(note);
      setNoteCell(null);
      showToast('Hint left for later players');
    } else showToast(d.reason ?? 'Could not save hint');
  };

  const found = [...new Set([...(crowd?.found ?? []), ...localFound])].sort((x, y) => x - y);
  const bites = phase === 'won' && crowd && crowd.solvers > 0 ? crowd.firstBites : [];
  const maxBite = Math.max(1, ...bites.map(([, v]) => v));
  const myFirst = result?.route[0];
  const myFirstPct = myFirst === undefined ? 0 : (bites.find(([c]) => c === myFirst)?.[1] ?? 0);
  const myFirstKind = myFirst === undefined ? null : (board.critters.find(([c]) => c === myFirst)?.[1] ?? null);
  const TUTOR = [
    "You're a snail: one step any way. Tap the frog to eat it.",
    'You became a frog! Frogs jump exactly 2. Eat the bee.',
    "Now you're a bee: bees slide diagonally. Eat the cricket.",
  ];

  const cellStyle = (p: number) => ({
    left: `${((p % n) * 100) / n}%`,
    top: `${(Math.floor(p / n) * 100) / n}%`,
    width: `${100 / n}%`,
    height: `${100 / n}%`,
  });

  const hints = phase === 'play' && !eating ? new Set(reach(state.form, state.pos, n)) : new Set<number>();
  const notesByCell = new Map<number, GardenNote[]>();
  for (const x of notes) notesByCell.set(x.cell, [...(notesByCell.get(x.cell) ?? []), x]);
  const showingNotes = showNotes || phase === 'won';
  const canNote = a.isPost && phase === 'won' && myNote === null && !replay && !!init.username;
  const pickingNote = canNote && noteCell === null;
  const shownStars = phase === 'won' && result && !replay ? result.stars : stars;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <div className="wordmark">Morsel</div>
          <div className="eyebrow">
            {a.title}
            {tutorial ? '' : ` · ${difficultyFor(n)}`}
          </div>
        </div>
        <div className="top-actions">
          <button className="icon" aria-label="All levels" title="All levels" onClick={onHub}>
            <Icon name="levels" />
          </button>
          <button className="icon" aria-label="How to play" title="How to play" onClick={() => setRules(true)}>
            <Icon name="help" />
          </button>
          <button
            className="icon"
            aria-label={muted ? 'Sound on' : 'Sound off'}
            title={muted ? 'Sound on' : 'Sound off'}
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
          >
            <Icon name={muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </header>

      {a.featuredBy && (
        <div className="ribbon">
          <Icon name="sprout" size={16} /> Garden of the Day · picked by the community · made by u/{a.featuredBy}
        </div>
      )}

      <div className="status">
        <span className="you">
          <span key={shownForm} className="you-pic">
            <Critter kind={shownForm} size={36} />
          </span>
          <span className="you-text">
            <b>You're a {KIND_NAME[shownForm].toLowerCase()}</b>
            <small>{KIND_MOVE[shownForm]}</small>
          </span>
        </span>
        <span className="status-right">
          <Stars n={shownStars} />
          <small>{phase === 'won' ? 'cleared' : `${state.rem.size} left`}</small>
        </span>
      </div>

      <div className="board-wrap">
        <div className={`board ${phase === 'won' ? 'bloom' : ''}`}>
          <Tufts />
          {Array.from({ length: n * n }, (_, p) => {
            const legal = phase === 'play' && !eating && state.legal.includes(p);
            return (
              <button
                key={p}
                className={`tile ${(Math.floor(p / n) + (p % n)) % 2 ? 'b' : 'a'} ${legal ? 'legal' : ''} ${noteCell === p ? 'picked' : ''}`}
                style={cellStyle(p)}
                onClick={(e) => (pickingNote ? setNoteCell(p) : eat(p, e.currentTarget))}
                aria-label={`cell ${p}`}
              >
                {p === board.start && <span className="gate" />}
                {hints.has(p) && !state.rem.has(p) && <span className="dot" />}
                {legal && <span className="ring" />}
              </button>
            );
          })}
          {moves.slice(0, phase === 'won' ? moves.length : -1).map((p, i) => (
            <div key={`s${p}`} className="sprout" style={{ ...cellStyle(p), ['--i' as string]: i }}>
              <span />
            </div>
          ))}
          {[...state.rem.entries()].map(([p, k]) => (
            <div key={p} className={`critter idle-${k}`} style={{ ...cellStyle(p), ['--d' as string]: `${(p * 0.37) % 2}s` }}>
              <Critter kind={k} />
            </div>
          ))}
          {eating && (
            <div className="critter eaten" style={cellStyle(eating.cell)}>
              <Critter kind={eating.kind} />
            </div>
          )}
          {bites.map(([cell, pct]) => (
            <div key={`h${cell}`} className="heat" style={{ ...cellStyle(cell), ['--h' as string]: String(0.18 + (0.55 * pct) / maxBite) }}>
              <span>{pct}%</span>
            </div>
          ))}
          {bursts.map((b) => (
            <div key={b.id} className="burst" style={cellStyle(b.cell)}>
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} style={{ ['--a' as string]: `${i * 60 + 15}deg`, background: HUE[b.kind][i % 3] }} />
              ))}
            </div>
          ))}
          {phase === 'won' && !replay && (
            <div className="confetti" aria-hidden>
              {Array.from({ length: 18 }, (_, i) => (
                <span key={i} style={{ left: `${(i * 37) % 100}%`, background: PETALS[i % PETALS.length], ['--d' as string]: `${(i % 7) * 0.12}s`, ['--r' as string]: `${(i * 53) % 360}deg` }} />
              ))}
            </div>
          )}
          {callout && phase === 'play' && (
            <div key={callout.id} className="callout" style={cellStyle(state.pos)}>
              <span>{KIND_NAME[callout.kind]}!</span>
            </div>
          )}
          {showingNotes &&
            [...notesByCell.entries()].map(([p, list]) => (
              <div key={`n${p}`} className="note-pin" style={cellStyle(p)}>
                <div className="note-bubble">
                  {list[0]!.avatar ? <img src={list[0]!.avatar} alt="" /> : <span className="av">{list[0]!.username[0]}</span>}
                  <span>{NOTES[list[0]!.note]}</span>
                  {list.length > 1 && <span className="muted">+{list.length - 1}</span>}
                </div>
              </div>
            ))}
          <div className={`token ${eating ? `go-${eating.from}` : ''}`} style={cellStyle(state.pos)}>
            <div key={hopKey} className={eating ? `mv mv-${eating.from}` : ''}>
              <div key={shownForm} className="morph">
                <Critter kind={shownForm} />
              </div>
            </div>
            {moves.length > 0 && !eating && <span key={`f${moves.length}`} className="flash" />}
          </div>
        </div>
      </div>

      {phase === 'play' && tutorial && (
        <div className="coach tutor">
          <b>
            Bite {Math.min(moves.length + 1, 3)} of 3
          </b>
          {TUTOR[Math.min(moves.length, 2)]}
        </div>
      )}

      {phase === 'play' && !tut.seen && !tutorial && (
        <div className="coach">
          {moves.length === 0
            ? 'Tap a critter with a green ring to eat it.'
            : `You're a ${KIND_NAME[shownForm]} now, so you move like one. The gold dots show where you can go.`}
        </div>
      )}

      {phase === 'play' && state.stuck && !eating && (
        <div className="banner bad">
          <b>Stuck!</b> Nothing left in reach.
          <button className="btn" onClick={undo}>
            Undo (−1 ★)
          </button>
        </div>
      )}

      {phase === 'play' && (
        <div className="controls">
          <button className="btn" onClick={undo} disabled={!moves.length || !!eating}>
            Undo
          </button>
          <button className="btn" onClick={restart} disabled={!moves.length || !!eating}>
            Restart
          </button>
          {notes.length > 0 && !replay && (
            <button
              className="btn"
              onClick={() => {
                if (!showNotes && !peeked) setPeeked(true);
                setShowNotes(!showNotes);
              }}
            >
              {showNotes ? 'Hide hints' : `Peek at hints (${notes.length}) −1 ★`}
            </button>
          )}
          {tutorial && onNext && (
            <button className="btn" onClick={onNext}>
              Skip
            </button>
          )}
          {(replay || practiceRef) && !tutorial && (
            <span className="muted">{practiceRef ? 'Practice garden' : 'Replay: hunting for a new route'}</span>
          )}
        </div>
      )}

      {phase === 'won' && result && (
        <div className="result">
          <div className="plaque">
            <div className="eyebrow">{a.title}</div>
            <h2>{tutorial ? 'You got it!' : replay ? 'Cleared again' : (['Cleared!', 'Cleared!', 'Nicely done', 'Well eaten!'] as const)[result.stars]}</h2>
            <p className="sub">
              You ate the whole garden and finished as a <b>{KIND_NAME[result.finalForm].toLowerCase()}</b>.
            </p>
            <div className="stats">
              <div>
                <Stars n={replay ? stars : result.stars} />
                <span>stars</span>
              </div>
              <div>
                <b>
                  {result.routeIndex}
                  <small>/{result.totalRoutes}</small>
                </b>
                <span>route</span>
              </div>
              {a.ref.type === 'trail' ? (
                <div>
                  <b>{a.ref.level}</b>
                  <span>level</span>
                </div>
              ) : practiceRef ? (
                <div>
                  <b>{board.critters.length}</b>
                  <span>critters</span>
                </div>
              ) : (
                <div>
                  <b>
                    {streak}
                    <Icon name="flame" size={16} />
                  </b>
                  <span>day streak</span>
                </div>
              )}
            </div>
            {tutorial ? (
              <p className="fine">That's the whole game. Every garden is a chain like this, and the order you eat in is the puzzle.</p>
            ) : (
              <div className="hunt">
                <div className="hunt-head">
                  <b>Route hunt</b>
                  <span>
                    {found.length} of {result.totalRoutes} found
                  </span>
                </div>
                <div className="slots">
                  {Array.from({ length: Math.min(result.totalRoutes, 8) }, (_, i) => i + 1).map((r) => {
                    const on = found.includes(r);
                    const share = crowd && crowd.solvers > 0 ? crowd.routeShares[r - 1] : null;
                    return (
                      <span key={r} className={`slot ${on ? 'on' : ''} ${r === result.routeIndex ? 'now' : ''}`} title={on ? `Route ${r}` : 'Not found yet'}>
                        <b>{on ? r : '?'}</b>
                        {on && share !== null && share !== undefined && <small>{share}%</small>}
                      </span>
                    );
                  })}
                </div>
                {found.length < result.totalRoutes ? (
                  <button className="hunt-go" onClick={playAgain}>
                    Hunt for another route ▸
                  </button>
                ) : (
                  <p className="fine">Every route found. A true gardener.</p>
                )}
              </div>
            )}
            {myFirstKind && myFirstPct > 0 && !tutorial && (
              <p className="fine">
                {myFirstPct >= 95
                  ? `Every winning route starts with the ${KIND_NAME[myFirstKind].toLowerCase()}. The real choice comes later.`
                  : myFirstPct <= 25
                  ? `Only ${myFirstPct}% of players started with the ${KIND_NAME[myFirstKind].toLowerCase()}. The gold tiles show where everyone else began.`
                  : `${myFirstPct}% of players also started with the ${KIND_NAME[myFirstKind].toLowerCase()}. The gold tiles show where everyone began.`}
              </p>
            )}
            {result.sameRoutePct > 0 && solvers > 0 && !replay && (
              <p className="fine">
                {result.sameRoutePct}% of {solvers} players took your route.
              </p>
            )}
            <div className="actions">
              {onNext && (
                <button className="btn primary" onClick={onNext}>
                  {nextLabel}
                </button>
              )}
              {a.isPost && init.username && !replay && (
                <button className={`btn ${onNext ? '' : 'primary'}`} onClick={() => void share()}>
                  <Icon name="share" size={16} /> Share in comments
                </button>
              )}
            </div>
            <div className="links" hidden={tutorial}>
              <button onClick={() => void copy()}>Copy result</button>
              <button onClick={playAgain}>Play again</button>
              {a.isPost && init.garden && init.username && (
                <button onClick={() => void like()} disabled={likes.mine}>
                  <Icon name="heart" size={14} /> {likes.mine ? 'Liked' : 'Like'} · {likes.n}
                </button>
              )}
              <button onClick={onMaker}>Make a garden</button>
              <button onClick={onHub}>All levels</button>
            </div>
            {!a.isPost || a.ref.type === 'trail' ? null : <p className="fine">A new garden grows tomorrow.</p>}
          </div>
          {pickingNote && <p className="coach">Leave a hint for later players: tap a cell on the garden.</p>}
          {noteCell !== null && (
            <div className="note-picker">
              {NOTES.map((t, i) => (
                <button key={t} className="chip" onClick={() => void leaveNote(i)}>
                  {t}
                </button>
              ))}
              <button className="chip ghost" onClick={() => setNoteCell(null)}>
                Cancel
              </button>
            </div>
          )}
          {myNote !== null && a.isPost && <p className="muted">Your hint: "{NOTES[myNote]}".</p>}
        </div>
      )}

      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}

export function App() {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [error, setError] = useState(false);
  const [view, setView] = useState<'play' | 'hub' | 'maker'>(() => {
    try {
      const want = localStorage.getItem('morsel-open-maker') === '1';
      localStorage.removeItem('morsel-open-maker');
      return want ? 'maker' : 'play';
    } catch {
      return 'play';
    }
  });
  const [active, setActive] = useState<Active | null>(null);
  const [streak, setStreak] = useState(0);

  const postActive = (d: InitResponse): Active => ({
    key: 'post',
    ref: { type: 'post' },
    title: d.title.replace(/ · \d×\d$/, ''),
    board: d.board,
    result: d.result,
    notes: d.notes,
    isPost: true,
    crowd: d.crowd,
    featuredBy: d.featuredBy,
  });
  const tutorialActive = (): Active => ({
    key: 'tutorial',
    ref: { type: 'tutorial' },
    title: 'Learn Morsel in 3 bites',
    board: tutorialBoard(),
    result: null,
    notes: [],
    isPost: false,
    crowd: null,
    featuredBy: null,
  });

  useEffect(() => {
    fetch('/api/init')
      .then((r) => r.json() as Promise<InitResponse>)
      .then((d) => {
        if (d.type !== 'init') throw new Error('bad init');
        setInit(d);
        setStreak(d.streak);
        let learned = true;
        try {
          learned = localStorage.getItem('morsel-learned') === '1';
        } catch {
          /* ignore */
        }
        // brand-new players learn the rule in a 3-critter garden first
        setActive(!learned && !d.result ? tutorialActive() : postActive(d));
      })
      .catch(() => setError(true));
  }, []);

  const open = async (pick: Pick) => {
    if (!init) return;
    if (pick.type === 'post') {
      setActive(postActive(init));
      setView('play');
      return;
    }
    if (pick.type === 'practice') {
      const { practiceBoard } = await import('../shared/morsel');
      const seed = Math.random().toString(36).slice(2, 10);
      setActive({ key: `p:${seed}`, ref: { type: 'practice', n: pick.n, seed }, title: 'Practice garden', board: practiceBoard(pick.n, seed), result: null, notes: [], isPost: false, crowd: null, featuredBy: null });
      setView('play');
      return;
    }
    try {
      const r = await fetch('/api/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pick) });
      const d = (await r.json()) as import('../shared/api').PlayResponse;
      if (!d.ok) {
        showToast(d.reason);
        return;
      }
      setActive({ key: JSON.stringify(pick), ref: pick, title: d.title, board: d.board, result: d.result, notes: d.notes, isPost: false, crowd: d.crowd, featuredBy: d.featuredBy });
      setView('play');
    } catch {
      showToast('Network error, try again');
    }
  };

  if (error) return <div className="center">Couldn't load today's garden. Pull to refresh.</div>;
  if (!init || !active)
    return (
      <div className="center">
        <Critter kind="snail" size={64} className="bob" />
      </div>
    );

  if (view === 'maker') return <Maker onExit={() => setView('play')} canPublish={!!init.username} />;
  if (view === 'hub')
    return (
      <Hub
        init={init}
        streak={streak}
        onBack={() => setView('play')}
        onOpen={(p) => void open(p)}
        onMaker={() => setView('maker')}
      />
    );

  const ref = active.ref;
  let onNext: (() => void) | null = null;
  let nextLabel = '';
  if (ref.type === 'tutorial') {
    onNext = () => {
      try {
        localStorage.setItem('morsel-learned', '1');
        localStorage.setItem('morsel-tutorial', '1');
      } catch {
        /* ignore */
      }
      void open({ type: 'post' });
    };
    nextLabel = init.garden ? 'Play this garden ▶' : "Play today's garden ▶";
  } else if (ref.type === 'trail' && ref.level < 60) {
    onNext = () => void open({ type: 'trail', level: ref.level + 1 });
    nextLabel = `Next level ▶ ${ref.level + 1}`;
  } else if (ref.type === 'practice') {
    onNext = () => void open({ type: 'practice', n: ref.n });
    nextLabel = 'New practice garden ▶';
  } else if (ref.type === 'post' || ref.type === 'daily' || ref.type === 'garden') {
    onNext = () => {
      fetch('/api/hub')
        .then((r) => r.json() as Promise<import('../shared/api').HubResponse>)
        .then((h) => void open({ type: 'trail', level: Math.min(h.trail.total, h.trail.cleared + 1) }))
        .catch(() => void open({ type: 'trail', level: 1 }));
    };
    nextLabel = 'Play the Garden Trail ▶';
  }

  return (
    <Play
      key={active.key}
      a={active}
      init={init}
      streak={streak}
      setStreak={setStreak}
      onHub={() => setView('hub')}
      onMaker={() => setView('maker')}
      onNext={onNext}
      nextLabel={nextLabel}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
