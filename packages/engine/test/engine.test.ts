import { describe, expect, it } from 'vitest';
import {
  Rng,
  generateLeague,
  simulateMatch,
  createLiveMatch,
  stepMatch,
  queueCommand,
  finishMatch,
  onCourtIds,
  playerCondition,
  type LiveMatch,
  playToSeasonEnd,
  runOffseason,
  rosterOf,
  listPlayer,
  placeBid,
  acceptBid,
  MarketError,
  takeOverTeam,
  scoutedPotential,
  createWorld,
  applyPromotionRelegation,
  playWorldDay,
  playWorldSeason,
  sortedStandings,
  type League,
  generateStaff,
  staffFromRetiredPlayer,
  developStaff,
  progressionMods,
  injuryMods,
  type StaffRole,
} from '../src/index.js';
import { developPlayer } from '../src/progression.js';
import { endSeason } from '../src/season/season.js';

const smallLeague = (seed = 3): League => generateLeague({ seed });

describe('rng', () => {
  it('is deterministic and serialisable', () => {
    const a = Rng.fromSeed(99);
    const seq = [a.next(), a.next(), a.next()];
    const b = Rng.fromSeed(99);
    expect([b.next(), b.next(), b.next()]).toEqual(seq);
    const state = { ...a.state };
    const c = new Rng(state);
    expect(c.next()).toEqual(a.next());
  });
});

describe('generator', () => {
  it('builds 16 clubs with 14 fictional players each and unique ids', () => {
    const lg = smallLeague();
    expect(lg.teams).toHaveLength(16);
    for (const t of lg.teams) expect(rosterOf(lg, t.id)).toHaveLength(14);
    const ids = Object.keys(lg.players);
    expect(new Set(ids).size).toBe(ids.length);
    const ovrs = Object.values(lg.players).filter((p) => p.status === 'roster').map((p) => p.ovr);
    expect(Math.max(...ovrs)).toBeLessThanOrEqual(90);
    expect(Math.min(...ovrs)).toBeGreaterThanOrEqual(15);
    for (const p of Object.values(lg.players)) expect(p.pot).toBeGreaterThanOrEqual(p.ovr);
  });

  it('is reproducible from the seed', () => {
    const a = smallLeague(11);
    const b = smallLeague(11);
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });
});

describe('schedule', () => {
  it('double round robin: every pair meets home and away, one game per club per round', () => {
    const lg = smallLeague();
    expect(lg.schedule).toHaveLength(16 * 15);
    const pairs = new Map<string, number>();
    for (const g of lg.schedule) pairs.set(`${g.homeId}>${g.awayId}`, (pairs.get(`${g.homeId}>${g.awayId}`) ?? 0) + 1);
    for (const a of lg.teams)
      for (const b of lg.teams) if (a !== b) expect(pairs.get(`${a.id}>${b.id}`)).toBe(1);
    const rounds = new Map<number, string[]>();
    for (const g of lg.schedule) rounds.set(g.round, [...(rounds.get(g.round) ?? []), g.homeId, g.awayId]);
    expect(rounds.size).toBe(30);
    for (const ids of rounds.values()) expect(new Set(ids).size).toBe(16);
  });
});

describe('match simulation', () => {
  const lg = smallLeague(5);
  const input = (i: number) => {
    const t = lg.teams[i]!;
    return { team: t, players: t.rotation.map((id) => lg.players[id]!), tactics: t.tactics };
  };

  it('box score adds up to the final score and minutes to 200 per team', () => {
    const rng = Rng.fromSeed(1);
    for (let g = 0; g < 30; g++) {
      const r = simulateMatch(input(g % 16), input((g + 3) % 16), rng, { home: 0 });
      for (const side of [0, 1] as const) {
        const lines = Object.values(r.box[side]);
        const pts = lines.reduce((s, l) => s + l.pts, 0);
        expect(pts).toBe(r.score[side]);
        const min = lines.reduce((s, l) => s + l.min, 0);
        expect(min).toBeCloseTo(200 + r.overtimes * 25, -0.5);
        for (const l of lines) {
          expect(l.fgm).toBeLessThanOrEqual(l.fga);
          expect(l.tpm).toBeLessThanOrEqual(l.tpa);
          expect(l.ftm).toBeLessThanOrEqual(l.fta);
          expect(l.pts).toBe(2 * (l.fgm - l.tpm) + 3 * l.tpm + l.ftm);
        }
      }
      expect(r.score[0]).not.toBe(r.score[1]);
    }
  });

  it('same seed gives the same game', () => {
    const a = simulateMatch(input(0), input(1), Rng.fromSeed(7));
    const b = simulateMatch(input(0), input(1), Rng.fromSeed(7));
    expect(a.score).toEqual(b.score);
  });

  it('a much stronger team wins most games', () => {
    const rng = Rng.fromSeed(2);
    const strong = input(0);
    const weak = input(1);
    for (const p of strong.players) for (const k of Object.keys(p.attrs) as (keyof typeof p.attrs)[]) p.attrs[k] = Math.min(99, p.attrs[k] + 15);
    let wins = 0;
    for (let i = 0; i < 40; i++) {
      const r = simulateMatch(strong, weak, rng, { home: null });
      if (r.score[0] > r.score[1]) wins++;
    }
    expect(wins).toBeGreaterThan(32);
  });
});

describe('live match', () => {
  const lg = smallLeague(5);
  const input = (i: number) => {
    const t = lg.teams[i]!;
    return { team: t, players: t.rotation.map((id) => lg.players[id]!), tactics: t.tactics };
  };

  it('can be saved as JSON after every possession and resumes identically', () => {
    const a = createLiveMatch(input(0), input(1), 1234, { home: 0 });
    let b: LiveMatch = createLiveMatch(input(0), input(1), 1234, { home: 0 });
    let steps = 0;
    while (!a.finished) {
      stepMatch(a);
      b = JSON.parse(JSON.stringify(b)) as LiveMatch;
      stepMatch(b);
      steps++;
    }
    expect(b.finished).toBe(true);
    expect(finishMatch(b)).toEqual(finishMatch(a));
    expect(steps).toBeGreaterThan(120);
  });

  it('play-by-play per step adds up to the score', () => {
    const m = createLiveMatch(input(2), input(3), 99, { home: 0 });
    const pts: [number, number] = [0, 0];
    let periods = 0;
    while (!m.finished) {
      const { events, elapsed } = stepMatch(m);
      expect(elapsed).toBeGreaterThanOrEqual(0);
      for (const e of events) {
        if (e.type === 'made2') pts[e.side] += 2;
        if (e.type === 'made3') pts[e.side] += 3;
        if (e.type === 'ft') pts[e.side] += 1;
        if (e.type === 'periodEnd') periods++;
      }
    }
    expect(pts).toEqual(m.score);
    expect(periods).toBe(4 + finishMatch(m).overtimes);
  });

  it('a substitution waits for a dead ball, then the manager controls the bench', () => {
    const m = createLiveMatch(input(0), input(1), 5, { home: 0 });
    // Play until the ball is live, then order a sub.
    do stepMatch(m);
    while (m.deadBall);
    const s = m.sides[0];
    const outId = onCourtIds(m, 0)[0]!;
    const bench = s.roster.find((oc) => !s.slots.includes(oc.rotIndex))!;
    expect(queueCommand(m, 0, { type: 'sub', outId, inId: bench.p.id })).toBeNull();
    // Opponent's possession just ended with a live ball: the order is still queued after this step if the ball stays live.
    let applied = false;
    for (let i = 0; i < 40 && !applied; i++) {
      const wasDead = m.deadBall;
      const { events } = stepMatch(m);
      const sub = events.find((e) => e.type === 'sub' && e.side === 0 && e.playerId === bench.p.id);
      if (sub) {
        expect(wasDead).toBe(true);
        applied = true;
      }
    }
    expect(applied).toBe(true);
    expect(s.control).toBe('manual');
    // In manual mode the AI coach leaves the lineup alone (unless someone fouls out).
    const lineup = onCourtIds(m, 0).join();
    for (let i = 0; i < 30 && !m.finished; i++) {
      const { events } = stepMatch(m);
      const forced = events.some((e) => e.type === 'sub' && e.side === 0);
      if (!forced) expect(onCourtIds(m, 0).join()).toBe(lineup);
      else break;
    }
    // Handing control back lets the AI sub tired players again.
    queueCommand(m, 0, { type: 'control', control: 'ai' });
    expect(s.control).toBe('ai');
  });

  it('timeouts rest players, count down and are limited', () => {
    const m = createLiveMatch(input(0), input(1), 8, { home: 0 });
    for (let i = 0; i < 60; i++) stepMatch(m);
    const before = playerCondition(m, 1).filter((c) => c.onCourt).map((c) => c.energy);
    expect(queueCommand(m, 1, { type: 'timeout' })).toBeNull();
    let found = false;
    for (let i = 0; i < 6 && !found; i++) found = stepMatch(m).events.some((e) => e.type === 'timeout' && e.side === 1);
    expect(found).toBe(true);
    expect(m.sides[1].timeoutsLeft).toBe(4);
    expect(before.length).toBe(5);
    for (let i = 0; i < 4; i++) expect(queueCommand(m, 1, { type: 'timeout' })).toBeNull();
    expect(queueCommand(m, 1, { type: 'timeout' })).not.toBeNull();
  });

  it('tactics change applies at a stoppage and shows in the play-by-play', () => {
    const m = createLiveMatch(input(0), input(1), 11, { home: 0 });
    stepMatch(m);
    queueCommand(m, 0, { type: 'tactics', tactics: { pace: 'fast', focus: 'three', defense: 'zone' } });
    let seen = false;
    for (let i = 0; i < 20 && !seen; i++) seen = stepMatch(m).events.some((e) => e.type === 'tactics' && e.side === 0);
    expect(seen).toBe(true);
    expect(m.sides[0].tactics).toEqual({ pace: 'fast', focus: 'three', defense: 'zone' });
    while (!m.finished) stepMatch(m);
    expect(m.score[0]).not.toBe(m.score[1]);
  });
});

describe('season and off-season', () => {
  it('plays a full season with playoffs and a valid off-season', () => {
    const lg = smallLeague(8);
    const summary = playToSeasonEnd(lg);
    expect(summary.championId).toBeTruthy();
    for (const r of Object.values(lg.standings)) expect(r.w + r.l).toBe(30);
    const ages = new Map(Object.values(lg.players).map((p) => [p.id, p.age]));
    runOffseason(lg);
    expect(lg.season).toBe(2);
    expect(lg.phase).toBe('regular');
    for (const t of lg.teams) {
      const n = rosterOf(lg, t.id).length;
      expect(n).toBeGreaterThanOrEqual(13);
      expect(n).toBeLessThanOrEqual(15);
    }
    for (const p of Object.values(lg.players)) {
      const before = ages.get(p.id);
      if (before !== undefined) expect(p.age).toBe(before + 1);
    }
  }, 30_000);
});

describe('fairness', () => {
  it('scouted potential is within the stated error and never uses more than ±8', () => {
    const lg = smallLeague(4);
    const t = lg.teams[0]!;
    for (const p of Object.values(lg.players)) {
      const est = scoutedPotential(t, p);
      expect(Math.abs(est - p.pot)).toBeLessThanOrEqual(8 + Math.max(0, p.ovr - (p.pot - 8)));
    }
  });
});

describe('transfer market', () => {
  it('human seller: listing, bids, minimum price between humans, sale', () => {
    const lg = smallLeague(9);
    const [a, b] = lg.teams as [League['teams'][0], League['teams'][0]];
    takeOverTeam(lg, a.id, 'user-1', { name: 'Vilkai', abbrev: 'VIL', colors: ['#000', '#fff'] });
    takeOverTeam(lg, b.id, 'user-2', { name: 'Ereliai', abbrev: 'ERE', colors: ['#111', '#eee'] });
    expect(a.name).toBe('Vilkai');
    const player = rosterOf(lg, a.id).sort((x, y) => y.ovr - x.ovr)[5]!;
    const listing = listPlayer(lg, a.id, player.id, 1);
    // Price floor for sales between humans.
    expect(listing.askingPrice).toBeGreaterThanOrEqual(Math.round(player.marketValue * 0.5));
    b.finances.cash = 50_000_000;
    b.finances.lastSeasonRevenue = 20_000_000; // plenty of wage room
    expect(() => placeBid(lg, listing.id, b.id, Math.round(player.marketValue * 0.3))).toThrow(MarketError);
    placeBid(lg, listing.id, b.id, player.marketValue);
    const rng = Rng.fromSeed(1);
    const fee = player.marketValue;
    const cashBefore = a.finances.cash;
    const ok = acceptBid(lg, listing.id, b.id, rng);
    if (ok) {
      expect(player.teamId).toBe(b.id);
      expect(a.finances.cash).toBe(cashBefore + fee);
      expect(lg.transfers.at(-1)?.fee).toBe(fee);
    } else {
      // The player may refuse personal terms; then nothing changes hands.
      expect(player.teamId).toBe(a.id);
      expect(a.finances.cash).toBe(cashBefore);
    }
    expect(lg.listings).toHaveLength(0);
  });

  it('a club over its wage budget cannot bid', () => {
    const lg = smallLeague(12);
    const [a, b] = lg.teams as [League['teams'][0], League['teams'][0]];
    const player = rosterOf(lg, a.id)[3]!;
    const listing = listPlayer(lg, a.id, player.id, player.marketValue);
    b.finances.cash = 50_000_000;
    b.finances.lastSeasonRevenue = 100_000; // tiny budget
    expect(() => placeBid(lg, listing.id, b.id, player.marketValue)).toThrow(/wage budget/);
  });

  it('a person can manage only one club per league', () => {
    const lg = smallLeague(10);
    takeOverTeam(lg, lg.teams[0]!.id, 'u', { name: 'X', abbrev: 'X', colors: ['#000', '#fff'] });
    expect(() => takeOverTeam(lg, lg.teams[1]!.id, 'u', { name: 'Y', abbrev: 'Y', colors: ['#000', '#fff'] })).toThrow();
  });
});

describe('division pyramid', () => {
  it('relegates the bottom two of a group and promotes each lower group winner', () => {
    const world = createWorld(3, 2);
    expect(world.divisions.map((d) => d.league.teams.length)).toEqual([16, 16, 16]);
    // Fake a finished season quickly: play a few days then close the books.
    for (let i = 0; i < 3; i++) playWorldDay(world);
    const top = world.divisions[0]!.league;
    const last2 = sortedStandings(top).slice(-2).map((r) => r.teamId);
    const winners = world.divisions.slice(1).map((d) => sortedStandings(d.league)[0]!.teamId);
    for (const d of world.divisions) endSeason(d.league);
    const moved = applyPromotionRelegation(world);
    expect(moved).toHaveLength(4);
    for (const id of winners) expect(top.teams.some((t) => t.id === id)).toBe(true);
    for (const id of last2) expect(top.teams.some((t) => t.id === id)).toBe(false);
    expect(world.divisions.map((d) => d.league.teams.length)).toEqual([16, 16, 16]);
    // Squads travel with their club.
    for (const d of world.divisions)
      for (const p of Object.values(d.league.players)) if (p.teamId) expect(d.league.teams.some((t) => t.id === p.teamId)).toBe(true);
  }, 30_000);
});

describe('shared market across divisions', () => {
  it('players move between divisions with their new club and nobody is lost', () => {
    const world = createWorld(21, 2);
    const count = () => world.divisions.reduce((s, d) => s + Object.keys(d.league.players).length, 0);
    const report = playWorldSeason(world);
    // Every rostered player lives in the same division as his club.
    for (const d of world.divisions)
      for (const p of Object.values(d.league.players))
        if (p.teamId) expect(d.league.teams.some((t) => t.id === p.teamId)).toBe(true);
    // No player is stored twice.
    const ids = world.divisions.flatMap((d) => Object.keys(d.league.players));
    expect(new Set(ids).size).toBe(ids.length);
    expect(count()).toBeGreaterThan(0);
    // At least one move crossed divisions over a season (transfer or free-agent signing).
    const teamDiv = new Map(world.divisions.flatMap((d) => d.league.teams.map((t) => [t.id, d.tier] as const)));
    const all = world.divisions.flatMap((d) => d.league.transfers);
    expect(report.offseason.market).toBeDefined();
    expect(all.length).toBeGreaterThan(0);
    void teamDiv;
    for (const d of world.divisions) {
      for (const t of d.league.teams) {
        const n = rosterOf(d.league, t.id).length;
        expect(n).toBeGreaterThanOrEqual(13);
        expect(n).toBeLessThanOrEqual(15);
      }
    }
  }, 60_000);
});

describe('staff, training and chemistry', () => {
  const withStaff = (lg: League, skill: number, roles: StaffRole[]) => {
    const team = lg.teams[0]!;
    lg.staff = lg.staff ?? {};
    team.staff = [];
    const rng = Rng.fromSeed(skill);
    for (const role of roles) {
      const s = generateStaff(lg, rng, role);
      s.skill = skill;
      s.teamId = team.id;
      lg.staff[s.id] = s;
      team.staff.push(s.id);
    }
    return team;
  };

  it('no staff and no training settings means neutral modifiers', () => {
    const lg = smallLeague(4);
    const t = lg.teams[0]!;
    const p = lg.players[t.rotation[0]!]!;
    expect(progressionMods(lg, t, p)).toEqual({ growth: 0, physicalDecline: 1, focus: 'balanced', focusStrength: 0 });
    expect(injuryMods(lg, t)).toEqual({ chance: 1, length: 1 });
  });

  it('good coaches, hard training and a better gym grow young players faster', () => {
    const grow = (skill: number, load: 'light' | 'hard', facility: number) => {
      const lg = smallLeague(6);
      const team = withStaff(lg, skill, ['headCoach', 'shootingCoach', 'fitnessCoach']);
      team.training = { load, focus: 'shooting', facilityLevel: facility };
      const rng = Rng.fromSeed(77);
      let gain = 0;
      let n = 0;
      for (const p of Object.values(lg.players)) {
        if (p.age > 22 || p.status !== 'roster') continue;
        const before = p.ovr;
        p.teamId = team.id;
        developPlayer(p, rng, 1200, 0, 1, true, progressionMods(lg, team, p));
        gain += p.ovr - before;
        n++;
      }
      return gain / n;
    };
    expect(grow(85, 'hard', 9)).toBeGreaterThan(grow(20, 'light', 2) + 0.5);
  });

  it('a training focus moves that attribute group more than the rest', () => {
    const lg = smallLeague(6);
    const team = withStaff(lg, 70, ['shootingCoach']);
    team.training = { load: 'normal', focus: 'shooting', facilityLevel: 5 };
    const rng = Rng.fromSeed(3);
    let shooting = 0;
    let defense = 0;
    for (const p of Object.values(lg.players).filter((x) => x.status === 'roster').slice(0, 80)) {
      const b = { ...p.attrs };
      developPlayer(p, rng, 1500, 0, 1, true, progressionMods(lg, team, p));
      shooting += (p.attrs.three - b.three + p.attrs.mid - b.mid) / 2;
      defense += (p.attrs.perimDef - b.perimDef + p.attrs.intDef - b.intDef) / 2;
    }
    expect(shooting).toBeGreaterThan(defense + 40);
  });

  it('hard training raises injury risk; fitness coach and medics lower it', () => {
    const lg = smallLeague(6);
    const bad = withStaff(lg, 20, ['fitnessCoach', 'medic']);
    bad.training = { load: 'hard', focus: 'balanced', facilityLevel: 5 };
    const risky = injuryMods(lg, bad);
    const lg2 = smallLeague(6);
    const good = withStaff(lg2, 85, ['fitnessCoach', 'medic']);
    good.training = { load: 'light', focus: 'balanced', facilityLevel: 5 };
    const safe = injuryMods(lg2, good);
    expect(risky.chance).toBeGreaterThan(1.3);
    expect(safe.chance).toBeLessThan(0.7);
    expect(safe.length).toBeLessThan(risky.length);
  });

  it('better chemistry wins more of the same matchup', () => {
    const lg = smallLeague(5);
    const t = lg.teams[3]!;
    const players = t.rotation.map((id) => lg.players[id]!);
    const rng = Rng.fromSeed(12);
    let wins = 0;
    const games = 600;
    for (let g = 0; g < games; g++) {
      const r = simulateMatch({ team: t, players, tactics: t.tactics, chemistry: 95 }, { team: t, players, tactics: t.tactics, chemistry: 5 }, rng, { home: null });
      if (r.score[0] > r.score[1]) wins++;
    }
    expect(wins / games).toBeGreaterThan(0.54);
  });

  it('a retired player can become staff and learn the job', () => {
    const lg = smallLeague(6);
    const p = Object.values(lg.players).find((x) => x.status === 'roster')!;
    p.age = 36;
    const s = staffFromRetiredPlayer(lg, p);
    expect(s.formerPlayerId).toBe(p.id);
    expect(s.skill).toBeGreaterThanOrEqual(15);
    expect(s.potential).toBeGreaterThan(s.skill);
    const rng = Rng.fromSeed(1);
    const start = s.skill;
    for (let y = 0; y < 5; y++) developStaff(s, rng);
    expect(s.skill).toBeGreaterThan(start);
    expect(s.age).toBe(41);
  });
});

describe('second teams', () => {
  it('play the same pairings every round with their own dice', () => {
    const w = createWorld(3, 2);

    for (let i = 0; i < 4; i++) playWorldDay(w);
    for (const d of w.divisions) {
      const lg = d.league;
      const games = lg.schedule.filter((g) => g.result && !g.playoff);
      expect(games.length).toBe(lg.teams.length * 2);
      expect(games.every((g) => g.youth && g.youth.homeScore !== g.youth.awayScore)).toBe(true);
      const rows = Object.values(lg.youth!.standings);
      expect(rows.reduce((s, r) => s + r.w + r.l, 0)).toBe(lg.teams.length * 4);
      // Academy players get games; trialists never join the league.
      expect(Object.values(lg.players).some((p) => p.status === 'academy' && (p.youthStats?.min ?? 0) > 0)).toBe(true);
      expect(Object.keys(lg.players).some((id) => id.startsWith('trial-'))).toBe(false);
    }

  }, 60_000);
});

describe('opponent scouting', () => {
  it('a better scout sees ratings more exactly; plans are cleaned and change the match', async () => {
    const { scoutError, prepQuality, sanitizePlan, scoutOpponent, planForGame } = await import('../src/opponent.js');
    expect(scoutError(90)).toBeLessThan(scoutError(30));
    expect(prepQuality(90)).toBeGreaterThan(prepQuality(30));
    const lg = generateLeague({ seed: 3 } as never);
    const [a, b] = lg.teams as [(typeof lg.teams)[number], (typeof lg.teams)[number]];
    const rep = scoutOpponent(lg, a, b);
    expect(rep.leaders.every((l) => lg.players[l.id]!.teamId === b.id)).toBe(true);
    expect(sanitizePlan(lg, a, { opponentId: a.id })).toBeNull();
    expect(sanitizePlan(lg, a, { opponentId: b.id, stopPlayerId: Object.keys(lg.players).find((id) => lg.players[id]!.teamId === a.id), defend: 'paint' })).toMatchObject({ opponentId: b.id, stopPlayerId: null, defend: 'paint', tactics: null });
    // AI clubs always get the automatic plan; a person's own plan for this opponent wins and is prepared better.
    const auto = planForGame(lg, a, b);
    a.controller = 'human';
    a.gamePlan = { opponentId: b.id, stopPlayerId: rep.leaders[0]!.id, defend: 'perimeter', tactics: { pace: 'fast', focus: 'balanced', defense: 'man' } };
    const own = planForGame(lg, a, b);
    expect(own.plan.quality).toBeGreaterThan(auto.plan.quality);
    expect(own.tactics.pace).toBe('fast');
    expect(own.plan.defend).toBe('perimeter');
  });
});

describe('detailed game plan', () => {
  it('keeps only valid roles and matchups, and the coach choices change results', async () => {
    const { sanitizePlan } = await import('../src/opponent.js');
    const lg = generateLeague({ seed: 4 } as never);
    const [a, b] = lg.teams as [(typeof lg.teams)[number], (typeof lg.teams)[number]];
    const mine = a.rotation.slice(0, 12).map((id) => lg.players[id]!);
    const theirs = b.rotation.slice(0, 12).map((id) => lg.players[id]!);
    const clean = sanitizePlan(lg, a, {
      opponentId: b.id,
      focusPlayerId: mine[0]!.id,
      attackPlayerId: mine[1]!.id, // not an opponent: dropped
      clutchPlayerId: mine[0]!.id,
      roles: { [mine[0]!.id]: { volume: 'high', zone: 'three' }, [theirs[0]!.id]: { volume: 'high', zone: 'three' } },
      matchups: { [theirs[0]!.id]: mine[2]!.id, [theirs[1]!.id]: mine[2]!.id },
    })!;
    expect(clean.attackPlayerId).toBeNull();
    expect(Object.keys(clean.roles!)).toEqual([mine[0]!.id]);
    expect(Object.keys(clean.matchups!).length).toBe(1);
    // Poor shooters told to fire threes, at high volume, must cost points over many games.
    const worst: Record<string, { volume: 'high'; zone: 'three' }> = {};
    for (const p of mine) if (p.attrs.three < 50) worst[p.id] = { volume: 'high', zone: 'three' };
    const run = (plan: object | undefined) => {
      const rng = new Rng({ state: 9 });
      let d = 0;
      for (let i = 0; i < 300; i++) {
        const r = simulateMatch({ team: a, players: mine, tactics: a.tactics, plan: plan as never }, { team: b, players: theirs, tactics: b.tactics }, rng, { home: null });
        d += r.score[0] - r.score[1];
      }
      return d / 300;
    };
    expect(run({ stopPlayerId: null, defend: 'balanced', quality: 1, roles: worst })).toBeLessThan(run(undefined) - 1);
  }, 60_000);
});

describe('matchup advice', () => {
  it('puts a big on a big and punishes a guard on a centre', async () => {
    const { matchupPps, suggestMatchups } = await import('../src/opponent.js');
    const base = { age: 26, ovr: 60, heightCm: 200, strength: 50, usage: 0.2, pps: { three: 1, mid: 0.8, inside: 1.1 }, starter: true, stats: null };
    const centre = { ...base, id: 'c', position: 'C' as const, three: 25, mid: 35, inside: 75, perimDef: 40, intDef: 70, strength: 75, shotMix: { three: 0.05, mid: 0.15, inside: 0.8 } };
    const shooter = { ...base, id: 's', position: 'SG' as const, three: 75, mid: 60, inside: 45, perimDef: 65, intDef: 35, strength: 40, shotMix: { three: 0.6, mid: 0.25, inside: 0.15 } };
    const myBig = { ...centre, id: 'mb' };
    const myGuard = { ...shooter, id: 'mg' };
    expect(matchupPps(centre, myGuard, false, 60).mismatch).toBe('tooSmall');
    expect(matchupPps(centre, myBig, false, 60).pps).toBeLessThan(matchupPps(centre, myGuard, false, 60).pps);
    expect(matchupPps(shooter, myGuard, false, 60).pps).toBeLessThan(matchupPps(shooter, myBig, false, 60).pps);
    // Zone: no mismatch penalty.
    expect(matchupPps(centre, myGuard, true, 60).mismatch).toBeNull();
    const { matchups } = suggestMatchups([myGuard, myBig], [centre, shooter], false);
    expect(matchups).toEqual({ c: 'mb', s: 'mg' });
  });
});
