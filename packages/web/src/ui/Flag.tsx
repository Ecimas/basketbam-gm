import { COUNTRIES, nationalityOf, type CountryCode } from '@basketbam/engine';
import { useI18n } from '../i18n';

/** Hand-drawn flags that do not fit the stripe/cross shapes. Drawn on a 30x20 box. */
function Special({ id }: { id: 'BR' | 'US' | 'GB' | 'CA' }) {
  switch (id) {
    case 'BR':
      return (
        <>
          <rect width="30" height="20" fill="#009C3B" />
          <path d="M15 2.5 27 10 15 17.5 3 10Z" fill="#FFDF00" />
          <circle cx="15" cy="10" r="4.6" fill="#002776" />
        </>
      );
    case 'US':
      return (
        <>
          <rect width="30" height="20" fill="#FFFFFF" />
          {Array.from({ length: 7 }, (_, i) => (
            <rect key={i} y={(i * 20) / 6.5} width="30" height={20 / 13} fill="#B22234" />
          ))}
          <rect width="13" height={(20 / 13) * 7} fill="#3C3B6E" />
        </>
      );
    case 'GB':
      return (
        <>
          <rect width="30" height="20" fill="#012169" />
          <path d="M0 0 30 20M30 0 0 20" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M0 0 30 20M30 0 0 20" stroke="#C8102E" strokeWidth="1.4" />
          <path d="M15 0v20M0 10h30" stroke="#FFFFFF" strokeWidth="6" />
          <path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="3.4" />
        </>
      );
    case 'CA':
      return (
        <>
          <rect width="30" height="20" fill="#FFFFFF" />
          <rect width="7.5" height="20" fill="#D52B1E" />
          <rect x="22.5" width="7.5" height="20" fill="#D52B1E" />
          <path d="M15 4.5 16.4 8 19 7.2 18 11 20 11.6 15 15.6 10 11.6 12 11 11 7.2 13.6 8Z" fill="#D52B1E" />
        </>
      );
  }
}

function Drawing({ code }: { code: CountryCode }) {
  const f = COUNTRIES[code].flag;
  if (f.kind === 'special') return <Special id={f.id} />;
  if (f.kind === 'nordic')
    return (
      <>
        <rect width="30" height="20" fill={f.bg} />
        <path d="M11 0v20M0 10h30" stroke={f.cross} strokeWidth={f.inner ? 5 : 4} />
        {f.inner && <path d="M11 0v20M0 10h30" stroke={f.inner} strokeWidth="2.4" />}
      </>
    );
  const w = f.weights ?? f.colors.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0);
  const size = f.kind === 'h' ? 20 : 30;
  let at = 0;
  return (
    <>
      {f.colors.map((c, i) => {
        const len = (w[i]! / total) * size;
        const r = f.kind === 'h' ? <rect key={i} y={at} width="30" height={len + 0.05} fill={c} /> : <rect key={i} x={at} width={len + 0.05} height="20" fill={c} />;
        at += len;
        return r;
      })}
      {f.dot && <circle cx={f.kind === 'v' && f.weights ? 12 : 15} cy="10" r="2.6" fill={f.dot} />}
    </>
  );
}

/** A country's mini flag. */
export function CountryFlag({ code, size = 16 }: { code: CountryCode; size?: number }) {
  const { lang } = useI18n();
  const name = COUNTRIES[code][lang];
  return (
    <svg className="flag" width={size} height={(size * 2) / 3} viewBox="0 0 30 20" role="img" aria-label={name}>
      <title>{name}</title>
      <Drawing code={code} />
    </svg>
  );
}

/** Mini flag of a player's country, worked out from his id and name. */
export function Flag({ id, name, size }: { id: string; name: string; size?: number }) {
  return <CountryFlag code={nationalityOf(id, name)} size={size} />;
}

/** Flag followed by the player's name. */
export function FlagName({ id, name }: { id: string; name: string }) {
  return (
    <>
      <Flag id={id} name={name} /> {name}
    </>
  );
}
