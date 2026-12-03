/** Our own line drawings (equipment and people). Decorative: hidden from screen readers. */

const INK = 'var(--ink)';
const PAPER = 'var(--on-dark)';

/** Person holding a barbell on their shoulders (welcome screen). */
export function Lifter({ size = 300 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 320) / 300} viewBox="0 0 300 320" aria-hidden="true">
      <g fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="246" cy="44" r="26" />
        <circle cx="58" cy="210" r="6" />
        <circle cx="40" cy="240" r="4" />
        <circle cx="262" cy="182" r="5" />
        <path d="M14 58 q14 -10 28 0 t28 0" />
        <path d="M14 72 q14 -10 28 0 t28 0" />
        <path d="M30 300 H270" />
        <path d="M44 300 q10 -26 2 -44" />
        <path d="M254 300 q-8 -30 4 -50" />
        <path d="M264 300 q-2 -18 10 -30" />
      </g>
      <line x1="22" y1="112" x2="278" y2="112" stroke={INK} strokeWidth="7" strokeLinecap="round" />
      <rect x="30" y="80" width="16" height="64" rx="4" fill={INK} />
      <rect x="48" y="90" width="10" height="44" rx="3" fill="var(--bg)" stroke={INK} strokeWidth="3" />
      <rect x="254" y="80" width="16" height="64" rx="4" fill={INK} />
      <rect x="242" y="90" width="10" height="44" rx="3" fill="var(--bg)" stroke={INK} strokeWidth="3" />
      <path d="M124 136 L100 113 M176 136 L200 113" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="100" cy="112" r="7" fill="var(--bg)" stroke={INK} strokeWidth="3" />
      <circle cx="200" cy="112" r="7" fill="var(--bg)" stroke={INK} strokeWidth="3" />
      <path d="M122 132 Q150 122 178 132 L172 212 Q150 218 128 212 Z" fill={INK} />
      <path
        d="M128 210 L118 288 L141 290 L150 234 L159 290 L182 288 L172 210 Z"
        fill="var(--bg)"
        stroke={INK}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <ellipse cx="129" cy="295" rx="14" ry="6" fill={INK} />
      <ellipse cx="171" cy="295" rx="14" ry="6" fill={INK} />
      <path d="M143 104 L143 118 L157 118 L157 104" fill="var(--bg)" stroke={INK} strokeWidth="3" />
      <circle cx="150" cy="82" r="21" fill="var(--bg)" stroke={INK} strokeWidth="3" />
      <path d="M129 80 Q130 56 152 58 Q174 60 172 82 Q162 70 146 72 Q136 74 129 80 Z" fill={INK} />
      <path d="M143 90 q7 5 14 0" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="143" cy="83" r="2" fill={INK} />
      <circle cx="157" cy="83" r="2" fill={INK} />
    </svg>
  );
}

/** Squat rack with a loaded bar (grey card). */
export function Rack() {
  return (
    <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
      <g fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M28 140 V30 M112 140 V30" />
        <path d="M20 140 h16 M104 140 h16" />
        <path d="M28 58 h10 M102 58 h10" />
      </g>
      <line x1="6" y1="52" x2="134" y2="52" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <rect x="10" y="30" width="10" height="44" rx="3" fill={INK} />
      <rect x="120" y="30" width="10" height="44" rx="3" fill={INK} />
      <rect x="22" y="38" width="6" height="28" rx="2" fill="var(--card)" stroke={INK} strokeWidth="2" />
      <rect x="112" y="38" width="6" height="28" rx="2" fill="var(--card)" stroke={INK} strokeWidth="2" />
    </svg>
  );
}

/** Tilted barbell in light lines (dark card). */
export function TiltedBar() {
  return (
    <svg width="130" height="120" viewBox="0 0 130 120" aria-hidden="true">
      <g transform="rotate(-18 65 60)">
        <line x1="20" y1="60" x2="110" y2="60" stroke={PAPER} strokeWidth="5" strokeLinecap="round" />
        <rect x="22" y="36" width="14" height="48" rx="4" fill={PAPER} />
        <rect x="94" y="36" width="14" height="48" rx="4" fill={PAPER} />
        <rect x="38" y="44" width="8" height="32" rx="3" fill={INK} stroke={PAPER} strokeWidth="2" />
        <rect x="84" y="44" width="8" height="32" rx="3" fill={INK} stroke={PAPER} strokeWidth="2" />
      </g>
      <path d="M8 112 q12 -8 24 0 t24 0" fill="none" stroke={PAPER} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Two people side by side with a dumbbell between them (crew, not joined yet). */
export function Partners() {
  return (
    <svg width="220" height="150" viewBox="0 0 220 150" aria-hidden="true">
      <g fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="62" cy="38" r="18" />
        <path d="M30 140 v-30 a32 32 0 0 1 64 0 v30" />
        <circle cx="158" cy="38" r="18" />
        <path d="M126 140 v-30 a32 32 0 0 1 64 0 v30" />
        <path d="M14 140 H206" />
      </g>
      <line x1="92" y1="96" x2="128" y2="96" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <rect x="86" y="84" width="8" height="24" rx="2" fill={INK} />
      <rect x="126" y="84" width="8" height="24" rx="2" fill={INK} />
    </svg>
  );
}
