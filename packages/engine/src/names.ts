/**
 * Fictional name pools. Combinations are random, so any resemblance to real
 * people is coincidental. City names are invented.
 */
export const FIRST_NAMES = [
  'Adas', 'Aidas', 'Alan', 'Aleks', 'Andrius', 'Arnas', 'Artur', 'Benas', 'Bruno', 'Caleb',
  'Darius', 'Dario', 'Deividas', 'Dominik', 'Edvin', 'Elias', 'Emil', 'Erik', 'Evan', 'Felix',
  'Filip', 'Gabriel', 'Gytis', 'Henrik', 'Hugo', 'Ignas', 'Ilan', 'Ivo', 'Jakob', 'Jonas',
  'Joris', 'Julian', 'Justas', 'Kai', 'Karol', 'Kasper', 'Kostas', 'Laurynas', 'Leon', 'Liam',
  'Lukas', 'Mantas', 'Marco', 'Marius', 'Matas', 'Mateo', 'Milan', 'Mykolas', 'Nojus', 'Noel',
  'Oskar', 'Otto', 'Paulius', 'Pijus', 'Rafael', 'Rokas', 'Ruben', 'Rytis', 'Saulius', 'Sebastian',
  'Simas', 'Stefan', 'Tadas', 'Teo', 'Tobias', 'Tomas', 'Ugnius', 'Valentin', 'Viktor', 'Vytas',
  'Xavier', 'Yanis', 'Zane', 'Ziggy', 'Andre', 'Bastian', 'Cyril', 'Dorian', 'Eamon', 'Florin',
] as const;

export const LAST_NAMES = [
  'Albrecht', 'Ambrazas', 'Arvidsson', 'Balsys', 'Barbosa', 'Bartkus', 'Bellamy', 'Brandt', 'Butkus', 'Carvalho',
  'Ceplis', 'Dambrauskas', 'Delacroix', 'Dovydaitis', 'Draxler', 'Eckert', 'Ferraro', 'Galdikas', 'Gerulis', 'Grimaldi',
  'Halvorsen', 'Hartmann', 'Ivanauskas', 'Jakaitis', 'Janssen', 'Juodka', 'Kairys', 'Kalvaitis', 'Keller', 'Kovacic',
  'Kriauciunas', 'Lambert', 'Laurinaitis', 'Lindqvist', 'Lukosevicius', 'Mallory', 'Marcinkus', 'Meier', 'Mockus', 'Moreau',
  'Navickas', 'Nielsen', 'Norkus', 'Okafor', 'Olsson', 'Paulauskas', 'Pereira', 'Petraitis', 'Quinlan', 'Radzevicius',
  'Ramanauskas', 'Rinaldi', 'Rossetti', 'Sakalauskas', 'Santoro', 'Schneider', 'Silva', 'Simkus', 'Strand', 'Sutkus',
  'Tamulis', 'Thorsen', 'Urbonas', 'Valaitis', 'Vance', 'Varnas', 'Vasquez', 'Vilkas', 'Weller', 'Whitlock',
  'Zabielskis', 'Zeller', 'Zukauskas', 'Aldridge', 'Bergstrom', 'Castellano', 'Danilenko', 'Ekdahl', 'Fontaine', 'Gutierrez',
] as const;

export const CITY_NAMES = [
  'Ravenmoor', 'Kalnava', 'Port Elden', 'Varsena', 'Silverbrook', 'Dunmere', 'Aukštuva', 'Westhaven',
  'Marvale', 'Norbury', 'Gelmiai', 'Ironford', 'Lake Corin', 'Ashby Vale', 'Brightwater', 'Stonekirk',
  'Riverton', 'Pušynas', 'Highmoor', 'Calder Bay', 'Emberfield', 'Vėjava', 'Northgate', 'Oakhollow',
] as const;

export const TEAM_NICKNAMES = [
  'Wolves', 'Falcons', 'Storm', 'Titans', 'Owls', 'Mariners', 'Bisons', 'Comets',
  'Foxes', 'Knights', 'Lynx', 'Ravens', 'Rockets', 'Stags', 'Thunder', 'Vipers',
  'Aurora', 'Pilots', 'Hornets', 'Giants',
] as const;

export const COLOR_POOL = [
  '#1d4ed8', '#b91c1c', '#047857', '#7c3aed', '#c2410c', '#0f766e', '#a16207', '#be185d',
  '#334155', '#15803d', '#1e3a8a', '#9f1239', '#065f46', '#4c1d95', '#92400e', '#111827',
] as const;

export const SPONSOR_NAMES = [
  'Nordvia Energy', 'Ąžuolas Bank', 'Kestrel Mobile', 'Baltlink Logistics', 'Vira Foods', 'Helion Air',
  'Granite Insurance', 'Pikas Tech', 'Lumo Drinks', 'Meridian Motors', 'Rasa Dairy', 'Corvo Sportswear',
  'Svyturiai Lighting', 'Bluepeak Software', 'Amberline Ferries', 'Tilto Construction',
] as const;

const CITY_START = ['Ash', 'Bel', 'Bright', 'Cal', 'Dun', 'Elm', 'Fair', 'Glen', 'Gran', 'Hart', 'Iron', 'Kal', 'Lin', 'Mar', 'Nor', 'Oak', 'Pin', 'Raven', 'Sil', 'Stone', 'Var', 'Vėj', 'West', 'Wil', 'Žal', 'Rud', 'Mel', 'Tor'];
const CITY_END = ['ford', 'mere', 'vale', 'haven', 'brook', 'kirk', 'gate', 'moor', 'field', 'ton', 'ava', 'iai', 'ynas', 'ena', 'bury', 'wick', 'holm', 'stad'];

/** Unique invented city names: the fixed list first, then generated combinations. */
export function cityNames(n: number, shuffle: <T>(a: T[]) => T[]): string[] {
  const out: string[] = shuffle([...CITY_NAMES] as string[]);
  const extra = shuffle(CITY_START.flatMap((a) => CITY_END.map((b) => a + b)));
  for (const c of extra) {
    if (out.length >= n) break;
    if (!out.includes(c)) out.push(c);
  }
  return out.slice(0, n);
}
