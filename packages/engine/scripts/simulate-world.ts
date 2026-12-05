/**
 * Simulate the division pyramid: npm run sim:world -- --seasons 5 --tiers 3
 * Prints promotions/relegations and average club strength per tier.
 */
import { createWorld, playWorldSeason, teamStrength } from '../src/index.js';

const argv = process.argv;
const num = (name: string, def: number) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : def;
};
const seasons = num('seasons', 5);
const tiers = num('tiers', 3);
const world = createWorld(num('seed', 1), tiers);
console.log(`World: ${world.divisions.length} groups, ${world.divisions.reduce((s, d) => s + d.league.teams.length, 0)} clubs`);
const t0 = Date.now();
for (let s = 0; s < seasons; s++) {
  const divOf = new Map(world.divisions.flatMap((d) => d.league.teams.map((t) => [t.id, d.tier] as const)));
  const before = world.divisions.reduce((n, d) => n + d.league.transfers.length, 0);
  const r = playWorldSeason(world);
  const recs = world.divisions.flatMap((d) => d.league.transfers).slice(0);
  const fresh = recs.filter((t) => t.season === r.season && t.kind === 'transfer');
  const cross = fresh.filter((t) => t.fromTeamId && divOf.get(t.fromTeamId) !== divOf.get(t.toTeamId));
  const up = cross.filter((t) => (divOf.get(t.toTeamId) ?? 0) < (divOf.get(t.fromTeamId as string) ?? 0)).length;
  void before;
  const byTier = Array.from({ length: tiers }, (_, t) => {
    const ds = world.divisions.filter((d) => d.tier === t);
    const v = ds.flatMap((d) => d.league.teams.map((team) => teamStrength(d.league, team)));
    return (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
  });
  const top = world.divisions[0]!.league;
  const champ = top.history.at(-1)?.championId;
  const champName = top.teams.find((t) => t.id === champ) ?? world.divisions.flatMap((d) => d.league.teams).find((t) => t.id === champ);
  console.log(
    `Season ${r.season}: champion ${champName ? `${champName.city} ${champName.name}` : '?'}; ${r.movements.filter((m) => m.kind === 'promoted').length} promoted, ${r.movements.filter((m) => m.kind === 'relegated').length} relegated; strength by tier ${byTier.join(' / ')}; transfers ${fresh.length} (between divisions ${cross.length}, ${up} of them to a higher division)`,
  );
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s`);
