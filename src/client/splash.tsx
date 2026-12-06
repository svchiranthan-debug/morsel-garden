import '@fontsource/fraunces/latin-600.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-700.css';
import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { dayInfo, type Kind } from '../shared/morsel';
import type { InitResponse } from '../shared/api';
import { Critter, Icon } from './critters';

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A little garden that shows the idea: eat the frog, hop like a frog, reach the bee. */
function MiniGarden() {
  const cols = 5;
  const rows = 3;
  const at: [number, number, Kind][] = [
    [0, 2, 'snail'],
    [1, 1, 'frog'],
    [3, 1, 'bee'],
    [4, 0, 'cricket'],
  ];
  const cx = (c: number) => c * 20 + 10;
  const cy = (r: number) => r * 20 + 10;
  return (
    <div className="mini">
      {Array.from({ length: cols * rows }, (_, i) => (
        <span key={i} className={`mt ${(Math.floor(i / cols) + (i % cols)) % 2 ? 'b' : ''}`} />
      ))}
      <svg className="mini-path" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M${cx(0)} ${cy(2)} Q${cx(0)} ${cy(1)} ${cx(1) - 3} ${cy(1) + 3}`} />
        <path d={`M${cx(1)} ${cy(1) - 4} Q${cx(2)} ${cy(0) - 6} ${cx(3)} ${cy(1) - 5}`} />
      </svg>
      {at.map(([c, r, k], i) => (
        <span key={k} className={`mc mc${i}`} style={{ left: `${c * 20}%`, top: `${(r * 100) / 3}%` }}>
          <Critter kind={k} />
        </span>
      ))}
      <span className="mini-note n1" style={{ left: '20%', top: '0%' }}>
        eat
      </span>
      <span className="mini-note n2" style={{ left: '40%', top: '-8%' }}>
        hop!
      </span>
    </div>
  );
}

export const Splash = () => {
  const today = dayInfo(new Date());
  const [info, setInfo] = useState<{ title: string; garden: string | null; stars: number | null; streak: number; solvers: number; difficulty?: string; featuredBy?: string | null }>({
    title: `Morsel #${today.number} · ${WEEKDAY[today.weekday]} · ${today.n}×${today.n} garden`,
    garden: null,
    stars: null,
    streak: 0,
    solvers: 0,
  });

  useEffect(() => {
    fetch('/api/init')
      .then((r) => r.json() as Promise<InitResponse>)
      .then((d) => {
        if (d.type !== 'init') return;
        setInfo({
          title: d.title,
          garden: d.garden ? d.garden.author : null,
          stars: d.result ? d.result.stars : null,
          streak: d.streak,
          solvers: d.solvers,
          difficulty: d.difficulty,
          featuredBy: d.featuredBy,
        });
      })
      .catch(() => undefined);
  }, []);

  const playLabel = info.stars !== null ? 'See your garden' : info.garden ? 'Play this garden' : "Play today's garden";
  return (
    <div className="splash">
      <div className="splash-top">
        <div className="eyebrow">
          {info.garden ? `A garden by u/${info.garden}` : info.title.replace(/ · \d×\d.*$/, '')}
          {info.difficulty ? ` · ${info.difficulty}` : ''}
        </div>
        {info.featuredBy && (
          <div className="ribbon small">
            <Icon name="sprout" size={14} /> Garden of the Day by u/{info.featuredBy}
          </div>
        )}
        <h1>Morsel</h1>
        <div className="tag">Become what you eat.</div>
      </div>
      <MiniGarden />
      <p className="pitch">Eat every critter in the garden. Each bite changes how you move.</p>
      <button className="btn primary play" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
        {playLabel}
      </button>
      <div className="splash-foot">
        {info.stars !== null ? (
          <span>
            Solved {'★'.repeat(info.stars)}
            {'☆'.repeat(3 - info.stars)}
          </span>
        ) : (
          <span>{info.solvers > 0 ? `${info.solvers} solved today` : 'A new garden every day'}</span>
        )}
        {info.streak > 0 && (
          <span>
            <Icon name="flame" size={14} /> {info.streak} day streak
          </span>
        )}
        <button
          className="linkish"
          onClick={(e) => {
            try {
              localStorage.setItem('morsel-open-maker', '1');
            } catch {
              /* ignore */
            }
            requestExpandedMode(e.nativeEvent, 'game');
          }}
        >
          <Icon name="sprout" size={14} /> Make a garden
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
