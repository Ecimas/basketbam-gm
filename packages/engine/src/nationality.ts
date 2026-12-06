/**
 * Player nationalities. A player's country follows the origin of his (invented)
 * surname, with a seeded pick when a surname fits several countries. It is derived
 * from the player id and name, so saves made before nationalities existed get the
 * same country on every screen and on every device, and no random draws change.
 */
import { hash01 } from './rng.js';

export type CountryCode =
  | 'LT' | 'LV' | 'EE' | 'PL' | 'DE' | 'SE' | 'NO' | 'DK' | 'FI' | 'NL' | 'BE' | 'FR' | 'IT' | 'ES'
  | 'PT' | 'BR' | 'AR' | 'MX' | 'US' | 'GB' | 'IE' | 'CA' | 'NG' | 'HR' | 'SI' | 'RS' | 'UA';

/**
 * Small flag drawings (3:2). h = horizontal stripes top to bottom, v = vertical stripes
 * left to right, each with optional relative widths; nordic = cross flag; special = drawn by hand in the UI.
 */
export type FlagSpec =
  | { kind: 'h' | 'v'; colors: string[]; weights?: number[]; dot?: string }
  | { kind: 'nordic'; bg: string; cross: string; inner?: string }
  | { kind: 'special'; id: 'BR' | 'US' | 'GB' | 'CA' };

export interface Country {
  code: CountryCode;
  lt: string;
  en: string;
  flag: FlagSpec;
}

export const COUNTRIES: Record<CountryCode, Country> = {
  LT: { code: 'LT', lt: 'Lietuva', en: 'Lithuania', flag: { kind: 'h', colors: ['#FDB913', '#006A44', '#C1272D'] } },
  LV: { code: 'LV', lt: 'Latvija', en: 'Latvia', flag: { kind: 'h', colors: ['#9E3039', '#FFFFFF', '#9E3039'], weights: [2, 1, 2] } },
  EE: { code: 'EE', lt: 'Estija', en: 'Estonia', flag: { kind: 'h', colors: ['#0072CE', '#000000', '#FFFFFF'] } },
  PL: { code: 'PL', lt: 'Lenkija', en: 'Poland', flag: { kind: 'h', colors: ['#FFFFFF', '#DC143C'] } },
  DE: { code: 'DE', lt: 'Vokietija', en: 'Germany', flag: { kind: 'h', colors: ['#000000', '#DD0000', '#FFCE00'] } },
  SE: { code: 'SE', lt: 'Švedija', en: 'Sweden', flag: { kind: 'nordic', bg: '#006AA7', cross: '#FECC00' } },
  NO: { code: 'NO', lt: 'Norvegija', en: 'Norway', flag: { kind: 'nordic', bg: '#BA0C2F', cross: '#FFFFFF', inner: '#00205B' } },
  DK: { code: 'DK', lt: 'Danija', en: 'Denmark', flag: { kind: 'nordic', bg: '#C8102E', cross: '#FFFFFF' } },
  FI: { code: 'FI', lt: 'Suomija', en: 'Finland', flag: { kind: 'nordic', bg: '#FFFFFF', cross: '#002F6C' } },
  NL: { code: 'NL', lt: 'Nyderlandai', en: 'Netherlands', flag: { kind: 'h', colors: ['#AE1C28', '#FFFFFF', '#21468B'] } },
  BE: { code: 'BE', lt: 'Belgija', en: 'Belgium', flag: { kind: 'v', colors: ['#000000', '#FDDA24', '#EF3340'] } },
  FR: { code: 'FR', lt: 'Prancūzija', en: 'France', flag: { kind: 'v', colors: ['#0055A4', '#FFFFFF', '#EF4135'] } },
  IT: { code: 'IT', lt: 'Italija', en: 'Italy', flag: { kind: 'v', colors: ['#009246', '#FFFFFF', '#CE2B37'] } },
  ES: { code: 'ES', lt: 'Ispanija', en: 'Spain', flag: { kind: 'h', colors: ['#AA151B', '#F1BF00', '#AA151B'], weights: [1, 2, 1] } },
  PT: { code: 'PT', lt: 'Portugalija', en: 'Portugal', flag: { kind: 'v', colors: ['#006600', '#FF0000'], weights: [2, 3], dot: '#FFCC00' } },
  BR: { code: 'BR', lt: 'Brazilija', en: 'Brazil', flag: { kind: 'special', id: 'BR' } },
  AR: { code: 'AR', lt: 'Argentina', en: 'Argentina', flag: { kind: 'h', colors: ['#74ACDF', '#FFFFFF', '#74ACDF'], dot: '#F6B40E' } },
  MX: { code: 'MX', lt: 'Meksika', en: 'Mexico', flag: { kind: 'v', colors: ['#006847', '#FFFFFF', '#CE1126'], dot: '#8C5A2B' } },
  US: { code: 'US', lt: 'JAV', en: 'USA', flag: { kind: 'special', id: 'US' } },
  GB: { code: 'GB', lt: 'Didžioji Britanija', en: 'Great Britain', flag: { kind: 'special', id: 'GB' } },
  IE: { code: 'IE', lt: 'Airija', en: 'Ireland', flag: { kind: 'v', colors: ['#169B62', '#FFFFFF', '#FF883E'] } },
  CA: { code: 'CA', lt: 'Kanada', en: 'Canada', flag: { kind: 'special', id: 'CA' } },
  NG: { code: 'NG', lt: 'Nigerija', en: 'Nigeria', flag: { kind: 'v', colors: ['#008751', '#FFFFFF', '#008751'] } },
  HR: { code: 'HR', lt: 'Kroatija', en: 'Croatia', flag: { kind: 'h', colors: ['#FF0000', '#FFFFFF', '#171796'] } },
  SI: { code: 'SI', lt: 'Slovėnija', en: 'Slovenia', flag: { kind: 'h', colors: ['#FFFFFF', '#005DA4', '#ED1C24'] } },
  RS: { code: 'RS', lt: 'Serbija', en: 'Serbia', flag: { kind: 'h', colors: ['#C6363C', '#0C4076', '#FFFFFF'] } },
  UA: { code: 'UA', lt: 'Ukraina', en: 'Ukraine', flag: { kind: 'h', colors: ['#0057B7', '#FFD700'] } },
};

const LT: CountryCode[] = ['LT'];
/** Where each surname in the name pool comes from. */
const SURNAME_ORIGIN: Record<string, CountryCode[]> = {
  Albrecht: ['DE'], Brandt: ['DE'], Draxler: ['DE'], Eckert: ['DE'], Hartmann: ['DE'], Keller: ['DE'], Meier: ['DE'], Schneider: ['DE'], Weller: ['DE'], Zeller: ['DE'],
  Arvidsson: ['SE'], Lindqvist: ['SE', 'FI'], Olsson: ['SE'], Bergstrom: ['SE'], Ekdahl: ['SE'],
  Halvorsen: ['NO'], Thorsen: ['NO', 'DK'], Strand: ['NO'], Nielsen: ['DK', 'NO'],
  Janssen: ['NL', 'BE'], Lambert: ['FR', 'BE'], Delacroix: ['FR'], Moreau: ['FR'], Fontaine: ['FR', 'CA'],
  Ferraro: ['IT'], Grimaldi: ['IT'], Rinaldi: ['IT'], Rossetti: ['IT'], Santoro: ['IT'], Castellano: ['IT', 'ES'],
  Barbosa: ['BR', 'PT'], Carvalho: ['PT', 'BR'], Pereira: ['PT', 'BR'], Silva: ['BR', 'PT'],
  Vasquez: ['ES', 'MX', 'AR'], Gutierrez: ['AR', 'ES', 'MX'],
  Bellamy: ['GB', 'US'], Mallory: ['US', 'IE'], Quinlan: ['IE', 'US'], Vance: ['US', 'CA'], Whitlock: ['GB', 'US', 'CA'], Aldridge: ['US', 'GB'],
  Okafor: ['NG'], Kovacic: ['HR', 'SI', 'RS'], Danilenko: ['UA'], Ceplis: ['LV'],
};
/** Surnames not in the list: mostly home-grown, some from the region. */
const FALLBACK: CountryCode[] = ['LT', 'LT', 'LT', 'LT', 'LV', 'EE', 'PL'];

/** The country of a player, from his id and his full name (or surname). */
export function nationalityOf(id: string, name: string): CountryCode {
  const surname = name.trim().split(/\s+/).pop() ?? '';
  const opts = SURNAME_ORIGIN[surname] ?? (/(as|is|ys|us|ius|ka)$/.test(surname) ? LT : FALLBACK);
  return opts.length === 1 ? opts[0]! : opts[Math.floor(hash01('nat', id) * opts.length)]!;
}

export function countryName(code: CountryCode, lang: 'lt' | 'en'): string {
  return COUNTRIES[code][lang];
}
