import type { JSX } from 'react';
import type { Kind } from '../shared/morsel';

// One family of critters: same outline, same eye, same cheek, same ground shadow.
// Everyone faces right, so a board reads like a little parade.
const O = '#1f2a1f'; // outline
const W = 3.5; // outline width (viewBox units)
const CHEEK = '#f29a8a';

function Eye({ x, y, r = 6.5 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#fffdf6" stroke={O} strokeWidth={W * 0.8} />
      <circle cx={x + r * 0.28} cy={y + r * 0.05} r={r * 0.52} fill={O} />
      <circle cx={x + r * 0.45} cy={y - r * 0.2} r={r * 0.18} fill="#fffdf6" />
    </g>
  );
}

const Cheek = ({ x, y }: { x: number; y: number }) => <ellipse cx={x} cy={y} rx="4.2" ry="2.6" fill={CHEEK} opacity="0.85" />;
const Shadow = ({ rx = 36 }: { rx?: number }) => <ellipse cx="50" cy="90" rx={rx} ry="4.5" fill={O} opacity="0.16" />;

/** A limb or stalk drawn as an outlined stroke. */
function Limb({ d, color, w = 4 }: { d: string; color: string; w?: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={O} strokeWidth={w + W * 1.6} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

function Snail() {
  const body = '#ecca8f';
  return (
    <>
      <Shadow rx={40} />
      <Limb d="M84 52 L80 31" color={body} w={4.5} />
      <Limb d="M91 52 L95 33" color={body} w={4.5} />
      <path
        d="M8 85 Q8 73 24 72 L68 72 Q76 72 78 62 Q80 48 89 47 Q99 47 98 62 Q97 80 85 85 Z"
        fill={body}
        stroke={O}
        strokeWidth={W}
        strokeLinejoin="round"
      />
      <circle cx="44" cy="51" r="26" fill="#d66a3a" stroke={O} strokeWidth={W} />
      <path
        d="M45 53 a4 4 0 1 1 3 -6 a9.5 9.5 0 1 1 -16 7 a16 16 0 1 1 29 -9"
        fill="none"
        stroke="#8f3e1c"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path d="M26 40 Q32 30 42 28" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.45" />
      <Eye x={80} y={30} r={5.5} />
      <Eye x={95} y={32} r={5.5} />
      <Cheek x={90} y={66} />
      <path d="M86 72 Q90 75 94 71" fill="none" stroke={O} strokeWidth="2.6" strokeLinecap="round" />
    </>
  );
}

function Frog() {
  const g = '#4e9b63';
  const dk = '#367a4b';
  return (
    <>
      <Shadow rx={38} />
      <ellipse cx="30" cy="75" rx="18" ry="11" fill={dk} stroke={O} strokeWidth={W} />
      <path d="M12 82 Q10 50 44 44 Q72 40 87 57 Q95 68 89 82 Z" fill={g} stroke={O} strokeWidth={W} strokeLinejoin="round" />
      <path d="M44 81 Q50 66 70 65 Q84 66 86 81 Z" fill="#b5d99a" />
      <circle cx="31" cy="56" r="3.2" fill={dk} />
      <circle cx="42" cy="51" r="2.4" fill={dk} />
      <circle cx="24" cy="66" r="2.6" fill={dk} />
      <ellipse cx="29" cy="71" rx="13" ry="10" fill="#43875a" stroke={O} strokeWidth={W * 0.8} />
      <ellipse cx="22" cy="83" rx="10" ry="3.8" fill={dk} stroke={O} strokeWidth={W * 0.8} />
      <circle cx="66" cy="40" r="13" fill={g} stroke={O} strokeWidth={W} />
      <path d="M53 46 Q66 52 79 46" fill={g} />
      <Eye x={67} y={39} r={7.5} />
      <ellipse cx="74" cy="83" rx="10" ry="4.2" fill={dk} stroke={O} strokeWidth={W * 0.8} />
      <path d="M70 60 Q81 64 90 57" fill="none" stroke={O} strokeWidth="2.8" strokeLinecap="round" />
      <Cheek x={80} y={55} />
      <path d="M50 49 Q56 46 62 49" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />
    </>
  );
}

function Snake() {
  const c = '#a9b83a';
  const path = 'M10 80 C22 64 36 92 52 79 S72 64 72 56';
  return (
    <>
      <Shadow rx={38} />
      <path d={path} fill="none" stroke={O} strokeWidth={16 + W * 2} strokeLinecap="round" />
      <path d={path} fill="none" stroke={c} strokeWidth="16" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#7d8c26" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="1 9" />
      <path d="M92 52 L100 50 M92 52 L99 56" stroke="#d8473a" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="78" cy="49" rx="15" ry="12" fill={c} stroke={O} strokeWidth={W} />
      <Eye x={80} y={45} r={6} />
      <Cheek x={87} y={54} />
      <path d="M84 57 Q88 59 92 56" fill="none" stroke={O} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M66 43 Q71 38 77 38" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />
    </>
  );
}

function Bee() {
  const y = '#e8b83f';
  return (
    <>
      <Shadow rx={30} />
      <ellipse cx="42" cy="30" rx="11" ry="17" transform="rotate(-24 42 30)" fill="#e4f1f6" stroke={O} strokeWidth={W * 0.8} />
      <ellipse cx="57" cy="29" rx="10" ry="15" transform="rotate(16 57 29)" fill="#e4f1f6" stroke={O} strokeWidth={W * 0.8} />
      <path d="M17 61 L7 64 L17 67 Z" fill={O} stroke={O} strokeWidth="2" strokeLinejoin="round" />
      <ellipse cx="46" cy="61" rx="30" ry="21" fill={y} stroke={O} strokeWidth={W} />
      <path d="M38 42 Q33 61 38 80" fill="none" stroke={O} strokeWidth="7" strokeLinecap="round" />
      <path d="M54 41 Q49 61 54 81" fill="none" stroke={O} strokeWidth="7" strokeLinecap="round" />
      <path d="M26 50 Q30 45 36 44" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
      <path d="M82 46 Q86 34 93 30" fill="none" stroke={O} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="93" cy="30" r="3" fill={O} />
      <circle cx="79" cy="58" r="14" fill={y} stroke={O} strokeWidth={W} />
      <Eye x={82} y={55} r={6} />
      <Cheek x={88} y={64} />
      <path d="M80 67 Q84 70 88 67" fill="none" stroke={O} strokeWidth="2.4" strokeLinecap="round" />
    </>
  );
}

function Cricket() {
  const c = '#4f8d72';
  const dk = '#3a6e57';
  return (
    <>
      <Shadow rx={36} />
      <path d="M85 47 Q90 30 96 21" fill="none" stroke={O} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M80 46 Q77 28 69 18" fill="none" stroke={O} strokeWidth="2.6" strokeLinecap="round" />
      <Limb d="M56 72 L50 86" color={dk} w={3.5} />
      <Limb d="M68 72 L73 86" color={dk} w={3.5} />
      <ellipse cx="50" cy="64" rx="29" ry="12.5" fill={c} stroke={O} strokeWidth={W} />
      <path d="M24 63 Q46 47 74 57 Q52 67 24 63 Z" fill="#7cb894" stroke={O} strokeWidth={W * 0.6} strokeLinejoin="round" />
      <Limb d="M42 64 L26 36 L13 85" color={dk} w={5} />
      <circle cx="79" cy="58" r="12.5" fill={c} stroke={O} strokeWidth={W} />
      <Eye x={82} y={55} r={5.8} />
      <Cheek x={86} y={64} />
      <path d="M79 66 Q83 68 87 66" fill="none" stroke={O} strokeWidth="2.4" strokeLinecap="round" />
    </>
  );
}

const ART: Record<Kind, () => JSX.Element> = { snail: Snail, frog: Frog, snake: Snake, bee: Bee, cricket: Cricket };

export function Critter({ kind, size, className }: { kind: Kind; size?: number | string; className?: string }) {
  const Art = ART[kind];
  return (
    <svg viewBox="0 0 100 100" width={size ?? '100%'} height={size ?? '100%'} className={className} aria-label={kind} role="img" overflow="visible">
      <Art />
    </svg>
  );
}

/** Small line icons in one style, used instead of emoji in the interface. */
export function Icon({ name, size = 18 }: { name: 'levels' | 'sound' | 'mute' | 'help' | 'flame' | 'sprout' | 'lock' | 'share' | 'heart' | 'back'; size?: number }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const art: Record<string, JSX.Element> = {
    levels: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="2" {...p} />
        <rect x="13.5" y="3.5" width="7" height="7" rx="2" {...p} />
        <rect x="3.5" y="13.5" width="7" height="7" rx="2" {...p} />
        <rect x="13.5" y="13.5" width="7" height="7" rx="2" {...p} />
      </>
    ),
    sound: (
      <>
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" {...p} />
        <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" {...p} />
      </>
    ),
    mute: (
      <>
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" {...p} />
        <path d="M16 9.5l5 5M21 9.5l-5 5" {...p} />
      </>
    ),
    help: (
      <>
        <circle cx="12" cy="12" r="8.5" {...p} />
        <path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6" {...p} />
        <circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="currentColor" strokeWidth="1" />
      </>
    ),
    flame: <path d="M12 21c3.6 0 6-2.4 6-5.6 0-3.3-2.5-5-3.5-8.4-1.6 1.4-2.2 3-2.2 4.6-1.4-.8-2-2.2-2-3.6C8.3 9.6 6 12.4 6 15.4 6 18.6 8.4 21 12 21z" {...p} />,
    sprout: (
      <>
        <path d="M12 21v-8" {...p} />
        <path d="M12 13c0-3.5-2.6-6-6.5-6 0 3.6 2.6 6 6.5 6zM12 11c0-3.2 2.3-5.5 6-5.5 0 3.3-2.3 5.5-6 5.5z" {...p} />
      </>
    ),
    lock: (
      <>
        <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" {...p} />
        <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" {...p} />
      </>
    ),
    share: (
      <>
        <path d="M4 12.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-6.5" {...p} />
        <path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" {...p} />
      </>
    ),
    heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" {...p} />,
    back: <path d="M14.5 5.5 8 12l6.5 6.5" {...p} />,
  };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-0.2em', flex: 'none' }}>
      {art[name]}
    </svg>
  );
}
