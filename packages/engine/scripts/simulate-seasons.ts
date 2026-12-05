/**
 * Balance check: simulate many seasons with AI-only leagues and print
 * league-wide numbers that should stay realistic and stable over time.
 *
 *   npm run sim -- --seasons 20 --leagues 3 --seed 1 [--json reports/out.json]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  generateLeague,
  playToSeasonEnd,
  runOffseason,
  rosterOf,
  payroll,
  wageBudget,
  type League,
  type OffseasonReport,
  type SeasonSummary,
} from '../src/index.js';

function arg(name: string, def: number): number;
function arg(name: string, def: string): string;
function arg(name: string, def: number | string): number | string {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || i + 1 >= process.argv.length) return def;
  const v = process.argv[i + 1] as string;
  return typeof def === 'number' ? Number(v) : v;
}

const seasons = arg('seasons', 20);
const leagues = arg('leagues', 3);
const seed = arg('seed', 1);
const jsonOut = arg('json', '');

interface SeasonRow {
  league: number;
  season: number;
  avg: Record<string, number>;
  rosterOvr: { top: number; p90: number; median: number; p10: number };
  avgAge: number;
  rosterPlayers: number;
  freeAgents: number;
  academy: number;
  minRoster: number;
  maxRoster: number;
  transfers: number;
  trades: number;
  faSignings: number;
  championStrengthRank: number;
  championId: string;
  bestRecord: string;
  worstRecord: string;
  cashMedian: number;
  cashMin: number;
  payrollShareMedian: number;
  overBudgetTeams: number;
  fansMedian: number;
  topScorerPpg: number;
  maxSale: number;
  offseason?: OffseasonReport;
  msPerSeason: number;
}

const pct = (arr: number[], q: number): number => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))] ?? 0;
};

function snapshot(lg: League, li: number, summary: SeasonSummary, ms: number): SeasonRow {
  const roster = Object.values(lg.players).filter((p) => p.status === 'roster');
  const ovrs = roster.map((p) => p.ovr);
  const sizes = lg.teams.map((t) => rosterOf(lg, t.id).length);
  const cash = lg.teams.map((t) => t.finances.cash);
  const payShare = lg.teams.map((t) => payroll(lg, t.id) / Math.max(1, t.finances.lastSeasonRevenue));
  const strength = (id: string) => rosterOf(lg, id).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 8).reduce((a, b) => a + b, 0);
  const champRank = [...lg.teams].sort((a, b) => strength(b.id) - strength(a.id)).findIndex((t) => t.id === summary.championId);
  const best = summary.standings[0];
  const worst = summary.standings[summary.standings.length - 1];
  const scorers = Object.values(lg.players).filter((p) => p.stats.gp >= 10).map((p) => p.stats.pts / p.stats.gp);
  const sales = lg.transfers.filter((t) => t.season === summary.season && t.kind === 'transfer').map((t) => t.fee);
  return {
    league: li,
    season: summary.season,
    avg: summary.leagueAverages,
    rosterOvr: { top: Math.max(...ovrs), p90: pct(ovrs, 0.9), median: pct(ovrs, 0.5), p10: pct(ovrs, 0.1) },
    avgAge: roster.reduce((s, p) => s + p.age, 0) / roster.length,
    rosterPlayers: roster.length,
    freeAgents: Object.values(lg.players).filter((p) => p.status === 'freeAgent').length,
    academy: Object.values(lg.players).filter((p) => p.status === 'academy').length,
    minRoster: Math.min(...sizes),
    maxRoster: Math.max(...sizes),
    transfers: summary.transfers,
    trades: summary.trades,
    faSignings: summary.freeAgentSignings,
    championStrengthRank: champRank + 1,
    championId: summary.championId,
    bestRecord: best ? `${best.w}-${best.l}` : '',
    worstRecord: worst ? `${worst.w}-${worst.l}` : '',
    cashMedian: pct(cash, 0.5),
    cashMin: Math.min(...cash),
    payrollShareMedian: pct(payShare, 0.5),
    overBudgetTeams: lg.teams.filter((t) => payroll(lg, t.id) > wageBudget(t)).length,
    fansMedian: pct(lg.teams.map((t) => t.finances.fans), 0.5),
    topScorerPpg: Math.max(0, ...scorers),
    maxSale: Math.max(0, ...sales),
    msPerSeason: ms,
  };
}

const rows: SeasonRow[] = [];
const titles: Record<string, number>[] = [];
const t0 = Date.now();
for (let li = 0; li < leagues; li++) {
  const lg = generateLeague({ seed: seed * 1000 + li, name: `Test ${li + 1}` });
  titles.push({});
  for (let s = 0; s < seasons; s++) {
    const ts = Date.now();
    const summary = playToSeasonEnd(lg);
    const row = snapshot(lg, li, summary, Date.now() - ts);
    const tl = titles[li] as Record<string, number>;
    tl[summary.championId] = (tl[summary.championId] ?? 0) + 1;
    row.offseason = runOffseason(lg);
    rows.push(row);
  }
}
const totalMs = Date.now() - t0;

// ---- Print report ----
const f1 = (n: number) => n.toFixed(1);
const f3 = (n: number) => n.toFixed(3);
const k = (n: number) => `${Math.round(n / 1000)}k`;
console.log(`\nSimulated ${leagues} league(s) x ${seasons} seasons in ${(totalMs / 1000).toFixed(1)} s\n`);
console.log('L  S   PTS   FG%   3P%   FT%  3PA  FTA  REB  AST  TOV  HOME  topOVR p90 med p10  age  FA  min/max  xfer trd  FA+  champ#  best  worst     cash min/med  pay%  overB  fans');
for (const r of rows) {
  const a = r.avg;
  console.log(
    [
      String(r.league + 1).padStart(1),
      String(r.season).padStart(2),
      f1(a.ptsPerTeamGame ?? 0).padStart(5),
      f3(a.fgPct ?? 0).padStart(5),
      f3(a.tpPct ?? 0).padStart(5),
      f3(a.ftPct ?? 0).padStart(5),
      f1(a.tpaPerTeamGame ?? 0).padStart(4),
      f1(a.ftaPerTeamGame ?? 0).padStart(4),
      f1(a.rebPerTeamGame ?? 0).padStart(4),
      f1(a.astPerTeamGame ?? 0).padStart(4),
      f1(a.tovPerTeamGame ?? 0).padStart(4),
      f3(a.homeWinPct ?? 0).padStart(5),
      String(r.rosterOvr.top).padStart(6),
      String(r.rosterOvr.p90).padStart(3),
      String(r.rosterOvr.median).padStart(3),
      String(r.rosterOvr.p10).padStart(3),
      f1(r.avgAge).padStart(4),
      String(r.freeAgents).padStart(3),
      `${r.minRoster}/${r.maxRoster}`.padStart(7),
      String(r.transfers + (r.offseason?.transfers ?? 0)).padStart(5),
      String(r.trades + (r.offseason?.trades ?? 0)).padStart(3),
      String(r.faSignings + (r.offseason?.freeAgentSignings ?? 0)).padStart(4),
      String(r.championStrengthRank).padStart(6),
      r.bestRecord.padStart(5),
      r.worstRecord.padStart(6),
      `${k(r.cashMin)}/${k(r.cashMedian)}`.padStart(12),
      (r.payrollShareMedian * 100).toFixed(0).padStart(5),
      String(r.overBudgetTeams).padStart(5),
      k(r.fansMedian).padStart(5),
    ].join(' '),
  );
}

const mean = (f: (r: SeasonRow) => number) => rows.reduce((s, r) => s + f(r), 0) / rows.length;
console.log('\nAverages over all seasons:');
console.log(`  points/team ${f1(mean((r) => r.avg.ptsPerTeamGame ?? 0))}, FG ${f3(mean((r) => r.avg.fgPct ?? 0))}, 3P ${f3(mean((r) => r.avg.tpPct ?? 0))}, FT ${f3(mean((r) => r.avg.ftPct ?? 0))}`);
console.log(`  home win ${f3(mean((r) => r.avg.homeWinPct ?? 0))}, overtime ${f3(mean((r) => r.avg.overtimePct ?? 0))}`);
console.log(`  champion was the #${f1(mean((r) => r.championStrengthRank))} strongest roster on average`);
console.log(
  `  per season: transfers ${f1(mean((r) => r.transfers + (r.offseason?.transfers ?? 0)))}, trades ${f1(mean((r) => r.trades + (r.offseason?.trades ?? 0)))}, FA signings ${f1(mean((r) => r.faSignings + (r.offseason?.freeAgentSignings ?? 0)))}, extensions ${f1(mean((r) => r.offseason?.extensions ?? 0))}, retirements ${f1(mean((r) => r.offseason?.retired ?? 0))}, academy promotions ${f1(mean((r) => r.offseason?.academyPromoted ?? 0))}`,
);
console.log(`  top scorer ppg ${f1(mean((r) => r.topScorerPpg))}, ms per season ${f1(mean((r) => r.msPerSeason))}`);
titles.forEach((t, i) => {
  const counts = Object.values(t).sort((a, b) => b - a);
  console.log(`  league ${i + 1}: ${counts.length} different champions in ${seasons} seasons (most titles by one club: ${counts[0] ?? 0})`);
});

// Simple automatic sanity checks; non-zero exit if something drifts badly.
const problems: string[] = [];
const last = rows.filter((r) => r.season === seasons);
// Compare against season 3: the first seasons settle the generated league into its long-run shape.
const first = rows.filter((r) => r.season === Math.min(3, seasons));
const avgOf = (rs: SeasonRow[], f: (r: SeasonRow) => number) => rs.reduce((s, r) => s + f(r), 0) / rs.length;
const check = (ok: boolean, msg: string) => {
  if (!ok) problems.push(msg);
};
const pts = mean((r) => r.avg.ptsPerTeamGame ?? 0);
check(pts > 70 && pts < 92, `points per team ${f1(pts)} outside 70-92`);
const fg = mean((r) => r.avg.fgPct ?? 0);
check(fg > 0.42 && fg < 0.52, `FG% ${f3(fg)} outside 0.42-0.52`);
const tp = mean((r) => r.avg.tpPct ?? 0);
check(tp > 0.31 && tp < 0.4, `3P% ${f3(tp)} outside 0.31-0.40`);
const home = mean((r) => r.avg.homeWinPct ?? 0);
check(home > 0.5 && home < 0.68, `home win ${f3(home)} outside 0.50-0.68`);
check(rows.every((r) => r.minRoster >= 13 && r.maxRoster <= 15), 'roster size outside 13-15');
if (seasons >= 5) {
  const drift = avgOf(last, (r) => r.rosterOvr.median) - avgOf(first, (r) => r.rosterOvr.median);
  check(Math.abs(drift) <= 4, `median OVR drifted by ${f1(drift)} between season 3 and ${seasons}`);
  const ageDrift = avgOf(last, (r) => r.avgAge) - avgOf(first, (r) => r.avgAge);
  check(Math.abs(ageDrift) <= 2.5, `average age drifted by ${f1(ageDrift)}`);
  check(avgOf(last, (r) => r.cashMin) > -3_000_000, 'some clubs are deep in debt');
}
if (problems.length) {
  console.log('\nPROBLEMS:');
  for (const p of problems) console.log(`  - ${p}`);
} else {
  console.log('\nAll sanity checks passed.');
}

if (jsonOut) {
  mkdirSync(dirname(jsonOut), { recursive: true });
  writeFileSync(jsonOut, JSON.stringify({ seasons, leagues, seed, rows, titles, problems }, null, 2));
  console.log(`\nWrote ${jsonOut}`);
}
process.exitCode = problems.length ? 1 : 0;
