import { hash01, nationalityOf, type CountryCode } from '@basketbam/engine';
import { memo } from 'react';
import type { JerseyPattern } from '@basketbam/engine';
import { PatternLayer, useSvgId } from './Jersey';

/**
 * Procedural player portraits: head and shoulders drawn as SVG from a seed (the player id),
 * so the same player always looks the same on every screen and device, with no images to
 * download. Skin, hair and eye colours lean on the player's country; age adds beards and grey.
 */

const SKIN = ['#F6D7C3', '#EEC1A2', '#E3AD8A', '#CC946F', '#AE7450', '#8D5B3D', '#6E4430', '#4F3023'];
const HAIR = { black: '#1C1712', dark: '#3B2A1E', brown: '#6A4A2F', light: '#9C7448', blonde: '#D9B46A', red: '#A8512B', grey: '#9A9A9A' };
const EYES = { brown: '#4A2E1A', dark: '#24170F', blue: '#4A7DB5', green: '#5C8A4E', hazel: '#7A5A2E' };

type HairStyle = 'buzz' | 'crop' | 'quiff' | 'side' | 'afro' | 'curly' | 'bald' | 'long' | 'rows';
type Beard = 'none' | 'stubble' | 'goatee' | 'full' | 'mustache';

export interface FaceSpec {
  skin: string;
  shade: string;
  hair: string;
  style: HairStyle;
  beard: Beard;
  eyes: string;
  w: number;
  jaw: number;
  eyeGap: number;
  eyeSize: number;
  brow: number;
  browTilt: number;
  nose: number;
  mouth: number;
  headband: boolean;
}

const NORTH: CountryCode[] = ['SE', 'NO', 'DK', 'FI', 'NL', 'DE', 'LT', 'LV', 'EE', 'PL', 'UA'];
const SOUTH: CountryCode[] = ['IT', 'ES', 'PT', 'FR', 'HR', 'SI', 'RS'];
const MIXED: CountryCode[] = ['BR', 'MX', 'AR'];

function pick<T>(r: number, list: readonly T[]): T {
  return list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
}

/** Mix two #rrggbb colours: share of `a` 0..1. */
function mix(a: string, b: string, share: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const c = (s: number) => Math.round(((x >> s) & 255) * share + ((y >> s) & 255) * (1 - share)).toString(16).padStart(2, '0');
  return `#${c(16)}${c(8)}${c(0)}`;
}

/** Darken a #rrggbb colour by a share (0..1). */
function darken(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - by)))).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

export function faceSpec(id: string, name: string, age = 26): FaceSpec {
  const r = (k: string) => hash01('face', id, k);
  const nat = nationalityOf(id, name);
  // Skin tone index 0..7: by country, with a share of players from every background.
  let tone: number;
  const roll = r('tone');
  if (nat === 'NG') tone = 5 + Math.floor(roll * 3);
  else if (nat === 'US' || nat === 'GB' || nat === 'FR' || nat === 'CA') tone = roll < 0.4 ? 4 + Math.floor(r('t2') * 4) : Math.floor(r('t2') * 3);
  else if (MIXED.includes(nat)) tone = 1 + Math.floor(roll * 6);
  else if (SOUTH.includes(nat)) tone = roll < 0.1 ? 4 + Math.floor(r('t2') * 4) : 1 + Math.floor(r('t2') * 3);
  else tone = roll < 0.08 ? 4 + Math.floor(r('t2') * 4) : Math.floor(r('t2') * 3);
  const skin = SKIN[tone]!;
  const dark = tone >= 5;

  const old = age >= 33 && r('grey') < (age - 30) * 0.08;
  let hair: string;
  if (old) hair = HAIR.grey;
  else if (dark) hair = r('hc') < 0.85 ? HAIR.black : HAIR.dark;
  else if (NORTH.includes(nat) || nat === 'IE' || nat === 'GB') hair = pick(r('hc'), [HAIR.blonde, HAIR.light, HAIR.light, HAIR.brown, HAIR.brown, HAIR.dark, HAIR.dark, HAIR.black, ...(r('red') < 0.3 ? [HAIR.red] : [])]);
  else hair = pick(r('hc'), [HAIR.black, HAIR.black, HAIR.dark, HAIR.dark, HAIR.brown, HAIR.light]);

  const styles: HairStyle[] = dark ? ['buzz', 'buzz', 'afro', 'curly', 'rows', 'bald', 'crop'] : ['buzz', 'crop', 'crop', 'quiff', 'side', 'side', 'curly', 'long'];
  let style = pick(r('style'), styles);
  if (age >= 30 && r('bald') < (age - 28) * 0.035) style = 'bald';

  const beardRoll = r('beard');
  const beard: Beard = age < 20 ? (beardRoll < 0.15 ? 'stubble' : 'none') : pick(beardRoll, ['none', 'none', 'none', 'stubble', 'stubble', 'goatee', 'full', 'full', 'mustache'] as const);

  const light = !dark && tone <= 2;
  const eyes = dark || tone >= 3 ? pick(r('eye'), [EYES.brown, EYES.dark, EYES.dark, EYES.hazel]) : pick(r('eye'), light && NORTH.includes(nat) ? [EYES.blue, EYES.blue, EYES.green, EYES.brown, EYES.hazel] : [EYES.brown, EYES.brown, EYES.blue, EYES.green, EYES.hazel]);

  return {
    skin,
    shade: darken(skin, 0.16),
    hair,
    style,
    beard,
    eyes,
    w: 18.5 + r('w') * 3.5,
    jaw: 1 + r('jaw') * 4.5,
    eyeGap: 7 + r('gap') * 2,
    eyeSize: 0.85 + r('es') * 0.3,
    brow: 1.3 + r('brow') * 1.3,
    browTilt: (r('bt') - 0.5) * 2.4,
    nose: Math.floor(r('nose') * 4),
    mouth: Math.floor(r('mouth') * 4),
    headband: r('band') < 0.1,
  };
}

function HairBack({ f }: { f: FaceSpec }) {
  const { w } = f;
  if (f.style === 'afro') return <ellipse cx="50" cy="30" rx={w + 8} ry={22} fill={f.hair} />;
  if (f.style === 'long') return <path d={`M${50 - w - 3} 40 Q${50 - w - 4} 9 50 9 Q${50 + w + 4} 9 ${50 + w + 3} 40 L${50 + w + 1} 66 Q50 70 ${50 - w - 1} 66Z`} fill={f.hair} />;
  return null;
}

function HairFront({ f }: { f: FaceSpec }) {
  const { w } = f;
  const L = 50 - w;
  const R = 50 + w;
  switch (f.style) {
    case 'bald':
      return <ellipse cx="44" cy="24" rx="6" ry="3" fill="#fff" opacity=".18" />;
    case 'buzz':
      return <path d={`M${L} 40 Q${L} 15 50 15 Q${R} 15 ${R} 40 Q${R - 2} 28 50 27 Q${L + 2} 28 ${L} 40Z`} fill={f.hair} opacity=".85" />;
    case 'rows':
      return (
        <g>
          <path d={`M${L} 40 Q${L} 15 50 15 Q${R} 15 ${R} 40 Q${R - 2} 28 50 27 Q${L + 2} 28 ${L} 40Z`} fill={f.hair} />
          {[-8, -3, 2, 7].map((x) => (
            <path key={x} d={`M${50 + x} 28 Q${50 + x * 1.2} 20 ${50 + x * 1.4} 15`} stroke={darken(f.hair, -0.6)} strokeWidth=".7" opacity=".5" fill="none" />
          ))}
        </g>
      );
    case 'crop':
      return <path d={`M${L - 1} 42 Q${L - 2} 12 50 12 Q${R + 2} 12 ${R + 1} 42 L${R - 1} 32 Q50 23 ${L + 1} 32Z`} fill={f.hair} />;
    case 'quiff':
      return <path d={`M${L} 38 Q${L + 1} 7 53 7 Q${R + 3} 9 ${R} 38 Q${R - 2} 24 51 23 Q${L + 3} 24 ${L} 38Z`} fill={f.hair} />;
    case 'side':
      return (
        <g>
          <path d={`M${L - 1} 44 Q${L - 3} 10 50 10 Q${R + 3} 11 ${R + 1} 42 Q${R - 2} 26 57 25 Q48 22 ${L + 3} 30 Z`} fill={f.hair} />
          <path d={`M${L + 6} 15 Q${L + 7} 21 ${L + 6} 27`} stroke={darken(f.hair, 0.3)} strokeWidth=".8" fill="none" />
        </g>
      );
    case 'curly':
      return (
        <g fill={f.hair}>
          <path d={`M${L} 38 Q${L} 15 50 15 Q${R} 15 ${R} 38 Q${R - 2} 27 50 26 Q${L + 2} 27 ${L} 38Z`} />
          {Array.from({ length: 9 }, (_, i) => {
            const a = Math.PI * (1 - i / 8);
            return <circle key={i} cx={50 + Math.cos(a) * (w - 1)} cy={30 - Math.sin(a) * 15} r="5" />;
          })}
        </g>
      );
    case 'afro':
      return <path d={`M${L} 38 Q${L} 17 50 17 Q${R} 17 ${R} 38 Q${R - 2} 28 50 27 Q${L + 2} 28 ${L} 38Z`} fill={f.hair} />;
    case 'long':
      return <path d={`M${L - 1} 44 Q${L - 2} 11 50 11 Q${R + 2} 11 ${R + 1} 44 Q${R - 3} 25 50 26 Q${L + 3} 25 ${L - 1} 44Z`} fill={f.hair} />;
  }
}

function BeardShape({ f }: { f: FaceSpec }) {
  const { w, jaw } = f;
  const L = 50 - w;
  const R = 50 + w;
  const jawPath = `M${L + 0.5} 48 L${L + jaw} 56 Q${L + jaw + 3} 70 50 72 Q${R - jaw - 3} 70 ${R - jaw} 56 L${R - 0.5} 48 Q${R - 3} 60 57 61 Q50 59 43 61 Q${L + 3} 60 ${L + 0.5} 48Z`;
  switch (f.beard) {
    case 'none':
      return null;
    case 'stubble':
      return <path d={jawPath} fill={f.hair} opacity=".22" />;
    case 'full':
      return <path d={jawPath} fill={f.hair} opacity=".92" />;
    case 'goatee':
      return <path d="M45 65 Q50 63.5 55 65 L54 71 Q50 73.5 46 71Z" fill={f.hair} opacity=".9" />;
    case 'mustache':
      return <path d="M43.5 62 Q50 57.5 56.5 62 Q50 60 43.5 62Z" fill={f.hair} stroke={f.hair} strokeWidth="1.2" />;
  }
}

const NOSES = ['M50 46 Q48 53 46.5 55 Q50 57 53.5 55', 'M49 47 L47 54 Q45 56.5 47.5 57 Q50 58.5 52.5 57 Q55 56.5 53 54', 'M47 55.5 Q50 57.3 53 55.5', 'M50.5 45 L48.5 55 Q50 56.6 52 55.2'];
const MOUTHS = ['M44.5 64 Q50 65 55.5 64', 'M43.5 63 Q50 67.5 56.5 63', 'M44.5 64 Q51 66 56.5 62.5', 'M45 64.2 Q50 63.4 55 64.2'];

const BUST = 'M19 100 L23 85 Q28 80 37 79 Q50 93 63 79 Q72 80 77 85 L81 100Z';

export function FaceArt({ f, jersey = ['#64748b', '#e5e7eb'], pattern = 'plain' }: { f: FaceSpec; jersey?: [string, string]; pattern?: JerseyPattern }) {
  const clip = useSvgId('bust');
  const { w, jaw } = f;
  const L = 50 - w;
  const R = 50 + w;
  const eye = (cx: number, side: 1 | -1) => (
    <g>
      <ellipse cx={cx} cy="45" rx={3.5 * f.eyeSize} ry={2.2 * f.eyeSize} fill="#fff" />
      <circle cx={cx + side * 0.3} cy="45.2" r={1.7 * f.eyeSize} fill={f.eyes} />
      <circle cx={cx + side * 0.3} cy="45.2" r={0.7 * f.eyeSize} fill="#111" />
      <path d={`M${cx - 3.7 * f.eyeSize} 44.6 Q${cx} ${42.2 - f.eyeSize} ${cx + 3.7 * f.eyeSize} 44.6`} stroke={darken(f.skin, 0.55)} strokeWidth=".9" fill="none" />
    </g>
  );
  const brow = (cx: number, side: 1 | -1) => (
    <path d={`M${cx - 4.5 * side} ${39.5 + f.browTilt} Q${cx} 36.6 ${cx + 4.5 * side} 39`} stroke={darken(f.hair === HAIR.grey ? '#7a7a7a' : f.hair, 0.15)} strokeWidth={f.brow} strokeLinecap="round" fill="none" />
  );
  return (
    <>
      <HairBack f={f} />
      {/* Shoulders and a sleeveless jersey in the club colours. */}
      <path d="M4 100 Q6 83 30 79 L70 79 Q94 83 96 100Z" fill={f.skin} />
      <defs>
        <clipPath id={clip}>
          <path d={BUST} />
        </clipPath>
      </defs>
      <path d={BUST} fill={jersey[0]} />
      {pattern !== 'plain' && (
        <g clipPath={`url(#${clip})`}>
          <PatternLayer pattern={pattern} base={jersey[0]} accent={jersey[1]} x={19} y={79} w={62} h={22} />
        </g>
      )}
      <path d="M23 85 Q28 80 37 79 Q50 93 63 79 Q72 80 77 85" stroke={jersey[1]} strokeWidth="2.6" fill="none" />
      <rect x="42" y="62" width="16" height="20" rx="4" fill={f.skin} />
      <path d="M42 70 Q50 76 58 70 L58 66 L42 66Z" fill={f.shade} opacity=".6" />
      <path d="M37 79 Q50 93 63 79" stroke={jersey[1]} strokeWidth="2.6" fill="none" />
      {/* Ears and head. */}
      <ellipse cx={L + 0.5} cy="47" rx="3.4" ry="5.6" fill={f.skin} />
      <ellipse cx={R - 0.5} cy="47" rx="3.4" ry="5.6" fill={f.skin} />
      <ellipse cx={L + 0.5} cy="47" rx="1.6" ry="3.4" fill={f.shade} />
      <ellipse cx={R - 0.5} cy="47" rx="1.6" ry="3.4" fill={f.shade} />
      <path d={`M${L} 40 Q${L} 16 50 16 Q${R} 16 ${R} 40 L${R - jaw} 56 Q${R - jaw - 3} 70 50 72 Q${L + jaw + 3} 70 ${L + jaw} 56Z`} fill={f.skin} />
      <BeardShape f={f} />
      {eye(50 - f.eyeGap, -1)}
      {eye(50 + f.eyeGap, 1)}
      {brow(50 - f.eyeGap, -1)}
      {brow(50 + f.eyeGap, 1)}
      <path d={NOSES[f.nose]} stroke={darken(f.skin, 0.3)} strokeWidth="1.1" strokeLinecap="round" fill="none" />
      <path d={MOUTHS[f.mouth]} stroke={darken(f.skin, 0.45)} strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <HairFront f={f} />
      {f.headband && <path d={`M${L - 0.5} 31 Q50 25 ${R + 0.5} 31 L${R + 0.5} 35 Q50 29 ${L - 0.5} 35Z`} fill={jersey[1] === '#ffffff' ? jersey[0] : jersey[1]} />}
    </>
  );
}

/**
 * A player's portrait in a circle. `bg` is the circle's colour (club colour by default);
 * the jersey uses the club colours, grey for players without a club.
 */
export const Face = memo(function Face({ id, name, age, kit, size = 52, className }: { id: string; name: string; age?: number; kit?: { colors: [string, string]; pattern?: JerseyPattern } | null; size?: number; className?: string }) {
  const f = faceSpec(id, name, age);
  const colors = kit?.colors;
  const jersey: [string, string] = colors ? [colors[0], colors[1] && colors[1] !== colors[0] ? colors[1] : '#ffffff'] : ['#64748b', '#e5e7eb'];
  return (
    <svg className={`face${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" fill={colors && /^#[0-9a-f]{6}$/i.test(colors[0]) ? mix(colors[0], '#eef1f5', 0.22) : '#e5e9ef'} />
      <FaceArt f={f} jersey={jersey} pattern={kit?.pattern} />
    </svg>
  );
});
