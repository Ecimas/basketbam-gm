import { describe, expect, it } from 'vitest';
import { GameWorld } from '../src';

describe('shared world', () => {
  it('two people can not buy the same player: the earlier offer wins', () => {
    const g = GameWorld.create(11, 2);
    const [a, b] = g.freeClubs();
    expect(g.join('ana', a!.id, { name: 'Vilkai', abbrev: 'VIL', color: '#1D4ED8' }).ok).toBe(true);
    expect(g.join('ben', b!.id, { name: 'Ereliai', abbrev: 'ERE', color: '#C2410C' }).ok).toBe(true);
    const ana = g.session(a!.id);
    const ben = g.session(b!.id);
    const f = { scope: 'freeAgents' as const, position: 'any' as const, maxAge: 40, maxFee: null, sort: 'ovr' as const };
    const target = ana.market(f).rows.find((r) => ana.submitOffer(r.id, 0, Math.round(r.salaryDemand * 1.5), 2).ok);
    expect(target).toBeDefined();
    expect(ben.submitOffer(target!.id, 0, Math.round(target!.salaryDemand * 1.5), 2).ok).toBe(true);
    const day = g.playDay();
    const owner = g.findPlayer(target!.id)!.p.teamId;
    // At most one of them got him, and ben (later offer) never ahead of ana if ana succeeded.
    if (day.reports[a!.id]!.news.some((n) => n.kind === 'offerAccepted')) expect(owner).toBe(a!.id);
    expect(day.reports[b!.id]!.news.filter((n) => n.kind === 'offerAccepted' && n.params.player === target!.name).length + (owner === a!.id ? 1 : 0)).toBeLessThanOrEqual(1);
    // Players of a person's club show as owned by a person (no AI asking fee).
    for (const r of ben.market({ ...f, scope: 'all' }).rows.filter((r) => r.team?.id === a!.id)) {
      expect(r.humanOwned).toBe(true);
      expect(r.askingFee).toBeNull();
    }
    // Leaving gives the club back to the AI.
    expect(g.leave('ana').ok).toBe(true);
    expect(g.freeClubs().some((c) => c.id === a!.id)).toBe(true);
  }, 60_000);
});

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('full club features', () => {
  it('schedule, match reports, club, training and staff', () => {
    const g = GameWorld.create(5, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    expect(c.schedule().fixtures.length).toBeGreaterThan(10);
    for (let i = 0; i < 3; i++) g.playDay();
    const played = c.schedule().fixtures.filter((f) => f.result);
    expect(played.length).toBeGreaterThan(0);
    const rep = c.gameReport(played[played.length - 1]!.gameId)!;
    expect(rep).not.toBeNull();
    expect(rep.box[0].length).toBeGreaterThan(4);
    expect(rep.box[0].reduce((s, b) => s + b.pts, 0)).toBe(rep.score[0]);
    expect(rep.events!.length).toBeGreaterThan(50);

    const club = c.club();
    expect(c.setTicketPrice(30).ok).toBe(true);
    expect(c.club().ticketPrice).toBe(30);
    c.setTicketPrice(500);
    expect(c.club().ticketPrice).toBe(80);
    const cash = club.cash;
    if (cash > club.arenaExpandCost) {
      expect(c.expandArena().ok).toBe(true);
      expect(c.club().arenaCapacity).toBe(club.arenaCapacity + club.arenaExpandSeats);
    }

    const t = c.training();
    expect(c.setTraining('hard', t.focus).ok).toBe(true);
    expect(c.training().load).toBe('hard');
    const role = t.emptyRoles[0] ?? t.staff[0]!.role;
    const before = JSON.stringify(g.save);
    const mk = c.staffMarket(role)!;
    c.club();
    c.schedule();
    c.training();
    c.loans();
    c.receivedHumanOffers();
    const mrows = c.market({ scope: 'all', position: 'any', maxAge: 40, maxFee: null, sort: 'ovr' }).rows;
    c.offerQuote(mrows[0]!.id);
    c.player(mrows[0]!.id);
    c.overview();
    c.roster();
    // Looking never changes the world (the server replays only actions).
    expect(JSON.stringify(g.save)).toBe(before);
    expect(c.staffMarket(role)).toEqual(mk);
    expect(mk.candidates.length).toBeGreaterThan(0);
    expect(c.hireStaff(mk.candidates[0]!.id).ok).toBe(true);
    expect(c.training().staff.some((x) => x.id === mk.candidates[0]!.id)).toBe(true);
  }, 60_000);

  it('releasing a player costs half the remaining contract', () => {
    const g = GameWorld.create(6, 2);
    const [a] = g.freeClubs();
    g.join('ana', a!.id, brand('Vilkai'));
    const c = g.session(a!.id);
    const r = c.roster();
    const last = r.rotation[r.rotation.length - 1]!;
    const card = c.player(last.id)!;
    const before = c.club().cash;
    const res = c.releasePlayer(last.id);
    if (r.rotation.length > r.rosterMin) {
      expect(res.ok).toBe(true);
      expect(g.findPlayer(last.id)!.p.teamId).toBeNull();
      expect(Math.round(before - c.club().cash)).toBe(Math.round(card.releaseCost!));
    } else expect(res.ok).toBe(false);
  });

  it('two people trade a player; loans return after the season', () => {
    const g = GameWorld.create(8, 2);
    const [a, b] = g.freeClubs();
    g.join('ana', a!.id, brand('Vilkai'));
    g.join('ben', b!.id, brand('Ereliai'));
    const ana = g.session(a!.id);
    const ben = g.session(b!.id);
    const target = ben.roster().rotation[3]!;
    const q = ana.offerQuote(target.id)!;
    expect(q.humanOwned).toBe(true);
    expect(ana.submitOffer(target.id, 50_000, Math.round(q.salaryDemand * 1.1), 2)).toEqual({ ok: true });
    expect(ana.market({ scope: 'all', position: 'any', maxAge: 40, maxFee: null, sort: 'ovr' }).myOffers.some((o) => o.toPerson)).toBe(true);
    const d = ben.overview().decisions.find((x) => x.kind === 'humanOffer')!;
    expect(d.playerId).toBe(target.id);
    const res = ben.respondHumanOffer(d.id, true);
    expect(res.ok).toBe(true);
    expect(g.findPlayer(target.id)!.p.teamId).toBe(a!.id);

    // Loan the next one (make room first).
    const anaRot = ana.roster().rotation;
    expect(ana.releasePlayer(anaRot[anaRot.length - 1]!.id).ok).toBe(true);
    const loanTarget = ben.roster().rotation[4]!;
    expect(ana.submitOffer(loanTarget.id, 20_000, 1, 1, 'loan')).toEqual({ ok: true });
    const d2 = ben.overview().decisions.find((x) => x.kind === 'humanOffer')!;
    expect(d2.loan).toBe(true);
    // A person's club may go down to 7 players, so Ben can lend him straight away.
    expect(ben.respondHumanOffer(d2.id, true)).toEqual({ ok: true });
    expect(g.findPlayer(loanTarget.id)!.p.teamId).toBe(a!.id);
    expect(ana.loans().some((l) => l.playerId === loanTarget.id)).toBe(true);
    expect(ana.player(loanTarget.id)!.borrowed).toBe(true);
    expect(ana.releasePlayer(loanTarget.id).ok).toBe(false);

    for (let i = 0; i < 200 && g.world.season === 1; i++) g.playDay();
    expect(g.world.season).toBe(2);
    expect(g.findPlayer(loanTarget.id)?.p.teamId ?? b!.id).toBe(b!.id);
    expect(ana.loans().length).toBe(0);
  }, 180_000);
});

describe('training details', () => {
  it('tracks fitness, risk, progress and individual training; staff courses', () => {
    const g = GameWorld.create(9, 2);
    const [a] = g.freeClubs();
    g.join('ana', a!.id, brand('Vilkai'));
    const c = g.session(a!.id);
    const star = c.roster().rotation[0]!;
    expect(c.setPlayerTraining(star.id, 'rest', 'shooting').ok).toBe(true);
    expect(c.setPlayerTraining(star.id, 'nap', 'team').ok).toBe(false);
    for (let i = 0; i < 7; i++) g.playDay();
    const t = c.training();
    expect(t.players.length).toBeGreaterThan(10);
    const me = t.players.find((p) => p.id === star.id)!;
    expect(me.load).toBe('rest');
    expect(me.ownLoad).toBe(true);
    expect(me.focus).toBe('shooting');
    // Someone who played is less than fully fresh; the rested star recovers faster than a starter on normal load.
    expect(t.players.some((p) => p.fitness < 100)).toBe(true);
    expect(t.stats.avgFitness).toBeLessThanOrEqual(100);
    expect(t.weeks.length).toBeGreaterThan(0);
    expect(t.players.every((p) => p.injuryRisk >= 0 && p.injuryRisk < 0.2)).toBe(true);
    expect(t.report.notes.length).toBeGreaterThan(0);
    const card = c.player(star.id)!;
    expect(card.condition).not.toBeNull();
    expect(card.condition!.load).toBe('rest');
    expect(c.setPlayerTraining(star.id, 'team', 'team').ok).toBe(true);
    expect(c.training().players.find((p) => p.id === star.id)!.ownLoad).toBe(false);

    // Courses: hire someone, then train him once this season.
    const role = t.emptyRoles[0]!;
    const cand = c.staffMarket(role)!.candidates[0]!;
    expect(c.hireStaff(cand.id).ok).toBe(true);
    const hired = c.training().staff.find((s) => s.id === cand.id)!;
    expect(hired.courseCost).not.toBeNull();
    expect(c.staffCourse(cand.id).ok).toBe(true);
    const after = c.training().staff.find((s) => s.id === cand.id)!;
    expect(after.skill).toBeGreaterThan(hired.skill);
    expect(after.courseCost).toBeNull();
    expect(c.staffCourse(cand.id)).toEqual({ ok: false, reason: 'late' });
  }, 60_000);
});

describe('playoffs in every division', () => {
  it('old worlds switch at the start of a new season; the playoff champion goes up', () => {
    const g = GameWorld.create(9, 2);
    const [a] = g.freeClubs().filter((c) => c.division.tier === 1);
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    g.playDay();
    // Pretend this world was made before: playoffs only in the top league, the table winner goes up.
    const w = g.world;
    delete g.save.allPlayoffs;
    w.config.playoffsOnlyInTop = true;
    w.config.promotionBy = 'table';
    for (const d of w.divisions) if (d.tier > 0) d.league.config.playoffTeams = 0;
    // The running season keeps its rules.
    let r = g.playDay();
    expect(g.save.allPlayoffs).toBeUndefined();
    while (!r.seasonEnded) r = g.playDay();
    expect(w.divisions.filter((d) => d.tier > 0).every((d) => d.league.playoffs.length === 0)).toBe(true);
    // Next season: every group has playoffs and all finish on the same day.
    r = g.playDay();
    expect(g.save.allPlayoffs).toBe(true);
    const c = g.session(a!.id);
    // (Her club may have gone up into the top league, where nobody is promoted.)
    expect(c.overview().upByPlayoffs).toBe(c.overview().division.tier > 0);
    expect(c.standings().rows.filter((x) => x.zone === 'playoff')).toHaveLength(8);
    const lastDay = new Map<string, number>();
    let champs: string[] = [];
    while (!r.seasonEnded) {
      for (const d of w.divisions) if (d.league.phase !== 'offseason') lastDay.set(d.league.id, g.save.day);
      champs = w.divisions.filter((d) => d.tier > 0).map((d) => {
        const fin = Math.max(-1, ...d.league.playoffs.map((s) => s.round));
        return d.league.playoffs.find((s) => s.round === fin && s.winnerId)?.winnerId ?? '';
      });
      // Once my club is out, the overview explains the wait.
      const o = c.overview();
      if (!o.nextGame && o.phase !== 'regular') expect(o.seasonWait).not.toBeNull();
      r = g.playDay();
    }
    expect(champs.filter(Boolean)).toHaveLength(2);
    const moved = w.movements.filter((m) => m.season === w.season - 1 && m.kind === 'promoted').map((m) => m.teamId);
    expect(moved.sort()).toEqual(champs.sort());
    // All groups finish within a few days of each other (series can end 2:0 or 2:1).
    expect(Math.max(...lastDay.values()) - Math.min(...lastDay.values())).toBeLessThanOrEqual(3);
  }, 120_000);
});

describe('scouts and coach advice', () => {
  it('advice can be applied; the card shows the scout report; queries change nothing', () => {
    const g = GameWorld.create(13, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const before = JSON.stringify(g.save);
    const tr = c.training();
    expect(tr.players.every((p) => p.advice.reasons.length > 0)).toBe(true);
    const card = c.player(tr.players[0]!.id)!;
    expect(card.advice).not.toBeNull();
    expect(card.scouting.skill).toBe(50);
    expect(card.scouting.traits).toHaveLength(6); // own players: an average scout is enough
    expect(JSON.stringify(g.save)).toBe(before);
    // Apply for everyone: afterwards everybody follows the advice.
    const todo = tr.players.filter((p) => !p.advice.followed).length;
    const r = c.applyAdvice('all');
    expect(r.ok).toBe(true);
    if (r.ok) expect(Number(r.message)).toBe(todo);
    expect(c.training().players.every((p) => p.advice.followed)).toBe(true);
    // Someone else's player: traits need a better scout; hiring a top scout narrows the range.
    const other = g.world.divisions[0]!.league.teams.find((t) => t.id !== a!.id)!;
    const young = Object.values(g.world.divisions.flatMap((d) => Object.values(d.league.players))).find((p) => p.teamId === other.id && p.age < 24)!;
    const plain = c.player(young.id)!;
    expect(plain.scouting.traits).toEqual([]);
    const mk = c.staffMarket('scout')!;
    const best = [...mk.candidates].sort((x, y) => y.skill - x.skill)[0]!;
    expect(c.hireStaff(best.id).ok).toBe(true);
    const sharp = c.player(young.id)!;
    expect(sharp.scouting.skill).toBe(best.skill);
    if (best.skill > 50) expect(sharp.scouting.potRange).toBeLessThanOrEqual(plain.scouting.potRange);
  }, 60_000);
});

describe('coach licences and experience', () => {
  it('experience on game days, licence course raises the limit', () => {
    const g = GameWorld.create(17, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const cand = c.staffMarket('headCoach')!.candidates[0]!;
    expect(c.hireStaff(cand.id).ok).toBe(true);
    const lg = g.world.divisions.find((d) => d.league.teams.some((t) => t.id === a!.id))!.league;
    const s = lg.staff![cand.id]!;
    expect(s.licence).toBeDefined();
    expect(c.staffMarket('headCoach')!.current!.specialty).not.toBeNull();
    // Put him right under his limit with a C licence.
    s.licence = 0;
    s.skill = 58;
    s.potential = 80;
    g.save.managers[a!.id]!.myOffers = [];
    const dto = c.staffMarket('headCoach')!.current!;
    expect(dto.nextLicence?.ready).toBe(true);
    expect(c.staffLicence(s.id).ok).toBe(true);
    expect(c.staffLicence(s.id).ok).toBe(false); // already on a course
    for (let i = 0; i < 3; i++) g.playDay();
    expect(s.courseDaysLeft).toBe(0);
    expect(s.licence).toBe(1);
    expect(c.staffMarket('headCoach')!.current!.licenceCap).toBe(72);
    // Experience: 15 game days give a point.
    const before = s.skill;
    for (let i = 0; i < 15; i++) g.playDay();
    expect(s.skill).toBe(before + 1);
    // Ordinary course stops at the licence limit.
    s.skill = 72;
    expect(c.staffCourse(s.id)).toEqual({ ok: false, reason: 'licenceCap' });
  }, 120_000);
});

describe('mentors, positions, camp and grumbling', () => {
  it('works through training steps', () => {
    const g = GameWorld.create(21, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    let tr = c.training();
    expect(tr.camp.open).toBe(true);
    expect(c.trainingCamp(1).ok).toBe(true);
    expect(c.trainingCamp(2).ok).toBe(false);
    expect(c.training().camp.done).toBe(1);
    const lg = g.world.divisions.find((d) => d.league.teams.some((t) => t.id === a!.id))!.league;
    const roster = tr.players;
    // Make sure there is a young player and a veteran.
    const kid = lg.players[roster[roster.length - 1]!.id]!;
    const vet = lg.players[roster[0]!.id]!;
    kid.age = 20;
    vet.age = 32;
    expect(c.setMentor(kid.id, vet.id).ok).toBe(true);
    expect(c.setMentor(vet.id, kid.id)).toEqual({ ok: false, reason: 'mentorAge' });
    // Retrain the veteran one position over, and push a third player hard.
    const POS = ['PG', 'SG', 'SF', 'PF', 'C'];
    const to = POS[POS.indexOf(vet.position) === 4 ? 3 : POS.indexOf(vet.position) + 1]!;
    expect(c.retrainPosition(vet.id, to).ok).toBe(true);
    const worker = roster[1]!.id;
    expect(c.setPlayerTraining(worker, 'hard', 'team').ok).toBe(true);
    for (let i = 0; i < 12; i++) g.playDay(); // 4 training steps
    tr = c.training();
    expect(tr.players.find((p) => p.id === kid.id)!.mentor?.id).toBe(vet.id);
    expect(lg.players[vet.id]!.position).toBe(to);
    expect(tr.players.find((p) => p.id === worker)!.grumbling).toBe(true);
    expect(g.save.managers[a!.id]!.news.some((n) => n.kind === 'retrained')).toBe(true);
  }, 120_000);
});

describe('second team (academy games)', () => {
  it('academy plays on game days, a first-team player can be sent down and called back', () => {
    const g = GameWorld.create(9, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const before = c.youth();
    expect(before.games.length).toBeGreaterThan(10);
    expect(before.games.every((x) => x.result === null)).toBe(true);

    // Send the last first-team player down.
    const r0 = c.roster();
    const down = r0.rotation[r0.rotation.length - 1]!;
    expect(c.setSecondTeam(down.id, true).ok).toBe(true);
    const r1 = c.roster();
    expect(r1.rotation.some((p) => p.id === down.id)).toBe(false);
    expect(r1.secondTeam.map((p) => p.id)).toContain(down.id);
    expect(c.player(down.id)!.sentDown).toBe(true);
    expect(c.youth().players.find((p) => p.id === down.id)?.kind).toBe('sentDown');

    // The first team keeps at least 7 players.
    for (const p of r1.rotation) c.setSecondTeam(p.id, true);
    expect(c.roster().rotation.length).toBe(7);

    // A query never changes the world.
    const snap = JSON.stringify(g.save);
    c.youth();
    c.roster();
    expect(JSON.stringify(g.save)).toBe(snap);

    for (let i = 0; i < 3; i++) g.playDay();
    const y = c.youth();
    const played = y.games.filter((x) => x.result);
    expect(played.length).toBe(3);
    expect(played.every((x) => x.hasReport)).toBe(true);
    const rep = c.gameReport(played[0]!.id)!;
    expect(rep.youth).toBe(true);
    const side = rep.home.isMine ? 0 : 1;
    expect(rep.box[side].reduce((s, b) => s + b.pts, 0)).toBe(rep.score[side]);
    expect(y.players.find((p) => p.id === down.id)!.gp).toBeGreaterThan(0);
    expect(c.player(down.id)!.youth!.gp).toBeGreaterThan(0);
    expect(y.table.reduce((s, r) => s + r.w + r.l, 0)).toBe(y.table.length * 3);
    // Players sent down never play for the first team.
    const first = c.gameReport(c.schedule().fixtures.filter((f) => f.result).at(-1)!.gameId)!;
    expect(first.box[first.home.isMine ? 0 : 1].some((b) => b.playerId === down.id)).toBe(false);

    expect(c.setSecondTeam(down.id, false).ok).toBe(true);
    expect(c.roster().rotation.some((p) => p.id === down.id)).toBe(true);
  }, 60_000);
});

describe('captain, reminders and honours', () => {
  it('picking a captain, injured-player reminder, team of the round news and honours page', () => {
    const g = GameWorld.create(13, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const r = c.roster();
    const pick = r.rotation[1]!;
    expect(c.setCaptain(pick.id).ok).toBe(true);
    expect(c.roster().captainId).toBe(pick.id);
    expect(c.overview().captain?.id).toBe(pick.id);
    expect(c.player(pick.id)!.isCaptain).toBe(true);
    expect(c.setCaptain('nobody').ok).toBe(false);

    // An injured starter shows up as a reminder before the next game.
    const starter = c.myLeague.players[c.myTeam.rotation[0]!]!;
    starter.injuryGames = 3;
    const warn = c.overview().squadWarnings;
    expect(warn.some((w) => w.playerId === starter.id && w.starter && w.injuryGames === 3)).toBe(true);
    starter.injuryGames = 0;

    // Play days until one of our players makes the team of the round.
    let got = false;
    for (let i = 0; i < 12 && !got; i++) got = g.playDay().reports[a!.id]!.news.some((n) => n.kind === 'roundTeam');
    const h = c.honours();
    expect(h.rounds.length).toBeGreaterThan(0);
    expect(h.rounds[0]!.players).toHaveLength(5);
    expect(c.overview().roundTeam).not.toBeNull();
    expect(h.race.mvp.length).toBeGreaterThan(0);
    expect(got).toBe(true);
  }, 60_000);
});

describe('opponent scouting and game plan', () => {
  it('reports on the next opponent, saves a plan only for that opponent, and plays with it', () => {
    const g = GameWorld.create(9, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const r = c.opponentReport()!;
    expect(r).not.toBeNull();
    expect(r.opponent.id).not.toBe(a!.id);
    expect(r.leaders.length).toBeGreaterThan(0);
    expect(r.areas.length).toBe(8);
    expect(r.scout.error).toBeGreaterThan(0);
    expect(r.myPlayers.length).toBeGreaterThan(4);
    expect(r.theirPlayers.every((p) => p.pps.inside > 0 && p.position)).toBe(true);
    // Defensive matchup advice: every opponent in the top 8 gets our defenders ranked, and the
    // suggested plan pairs starters with starters, one man each.
    expect(r.matchupAdvice.length).toBe(Math.min(8, r.theirPlayers.length));
    for (const adv of r.matchupAdvice) {
      expect(adv.options.length).toBe(r.myPlayers.length);
      for (let i = 1; i < adv.options.length; i++) expect(adv.options[i]!.pps).toBeGreaterThanOrEqual(adv.options[i - 1]!.pps);
    }
    const pairs = Object.entries(r.suggested.matchups ?? {});
    expect(new Set(pairs.map(([, d]) => d)).size).toBe(pairs.length);
    const myFive = new Set(r.myPlayers.slice(0, 5).map((p) => p.id));
    for (const o of r.theirPlayers.slice(0, 5)) expect(myFive.has(r.suggested.matchups![o.id]!)).toBe(true);
    // Same report when asked twice (the scout's errors do not flicker).
    expect(c.opponentReport()).toEqual(r);
    // A plan for another club or with garbage is refused or cleaned.
    expect(c.setGamePlan({ opponentId: 'nope', stopPlayerId: null, defend: 'paint', tactics: null }).ok).toBe(false);
    const stop = r.leaders[0]!.id;
    expect(c.setGamePlan({ opponentId: r.opponent.id, stopPlayerId: stop, defend: 'bogus' as never, tactics: { pace: 'fast', focus: 'three', defense: 'zone' } }).ok).toBe(true);
    const saved = c.opponentReport()!.plan!;
    expect(saved).toMatchObject({ opponentId: r.opponent.id, stopPlayerId: stop, defend: 'balanced', tactics: { pace: 'fast', focus: 'three', defense: 'zone' } });
    g.playDay();
    // Next opponent is a different club: the old plan does not show as this game's plan.
    const r2 = c.opponentReport();
    if (r2 && r2.opponent.id !== r.opponent.id) expect(r2.plan).toBeNull();
    expect(c.setGamePlan(null).ok).toBe(true);
    expect(c.opponentReport()?.plan ?? null).toBeNull();
  }, 60_000);
});

describe('league ratings and stats', () => {
  it('EuroLeague-style team ratings, ranks and player leaders', () => {
    const g = GameWorld.create(3, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    expect(c.leagueStats().rows.length).toBe(0);
    for (let i = 0; i < 6; i++) g.playDay();
    const s = c.leagueStats();
    expect(s.rows.length).toBe(16);
    const mine = s.rows.find((r) => r.team.isMine)!;
    expect(mine.games).toBe(6);
    for (const r of s.rows) {
      const v = r.values;
      expect(v.ortg).toBeGreaterThan(70);
      expect(v.ortg).toBeLessThan(150);
      expect(v.pace).toBeGreaterThan(55);
      expect(v.pace).toBeLessThan(95);
      expect(v.net).toBeCloseTo(v.ortg - v.drtg, 6);
      expect(v.efg).toBeGreaterThan(0.3);
      expect(v.ts).toBeLessThan(0.75);
    }
    // Ranks: 1..16 for every stat; best ORtg is rank 1, lowest DRtg is rank 1.
    const byOrtg = [...s.rows].sort((x, y) => y.values.ortg - x.values.ortg);
    expect(byOrtg[0]!.ranks.ortg).toBe(1);
    const byDrtg = [...s.rows].sort((x, y) => x.values.drtg - y.values.drtg);
    expect(byDrtg[0]!.ranks.drtg).toBe(1);
    expect(s.leaders.pir.length).toBeGreaterThan(5);
    expect(s.leaders.pir[0]!.value).toBeGreaterThanOrEqual(s.leaders.pir[1]!.value);
    // Other divisions too.
    const other = s.divisions.find((d) => d.key !== s.division.key)!;
    expect(c.leagueStats(other.key).division.key).toBe(other.key);
  }, 120_000);
});

describe('transfer scouting', () => {
  it('finds players for the team, follows them, sharpens the estimate and offers from the report', () => {
    const g = GameWorld.create(13, 3);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const t0 = Date.now();
    const s = c.scout({ position: 'need', minAge: 0, maxAge: 40, maxFee: null, focus: 'now' });
    const ms = Date.now() - t0;
    if (process.env.SCOUT_DEBUG) console.log(ms, 'ms', JSON.stringify({ ...s, results: s.results.slice(0, 3) }, null, 1));
    expect(s.results.length).toBeGreaterThan(0);
    expect(s.results.length).toBeLessThanOrEqual(s.resultMax);
    expect(s.results.every((r) => r.player.position === s.needPositions[0])).toBe(true);
    expect(s.results.every((r) => r.worthLo <= r.worth && r.worth <= r.worthHi)).toBe(true);
    // Same search, same answer (queries never change the world).
    expect(c.scout({ position: 'need', minAge: 0, maxAge: 40, maxFee: null, focus: 'now' })).toEqual(s);

    const fut = c.scout({ position: 'any', minAge: 0, maxAge: 40, maxFee: 500_000, focus: 'future' });
    expect(fut.results.every((r) => r.player.age < 24 && (r.player.askingFee ?? r.worth) <= 500_000)).toBe(true);

    const target = s.results[0]!.player.id;
    const r0 = c.scoutReport(target)!;
    if (process.env.SCOUT_DEBUG) console.log(JSON.stringify(r0, null, 1));
    expect(r0.reasons.length + r0.concerns.length).toBeGreaterThan(0);
    expect(r0.following).toBeNull();
    expect(c.scoutFollow(target, true).ok).toBe(true);
    expect(c.scout({ position: 'any', minAge: 0, maxAge: 40, maxFee: null, focus: 'now' }).following.map((f) => f.player.id)).toEqual([target]);
    for (let i = 0; i < 6; i++) g.playDay();
    const r1 = c.scoutReport(target);
    if (r1 && r1.following) {
      expect(r1.following.days).toBe(6);
      // Following sharpens the estimate.
      expect(r1.worthError).toBeLessThan(r0.worthError);
      expect(r1.potHi - r1.potLo).toBeLessThanOrEqual(r0.potHi - r0.potLo);
    }
    expect(c.scoutFollow(target, false).ok).toBe(true);
    expect(c.scoutReport(target)?.following ?? null).toBeNull();
    // A report's suggested fee is a valid offer.
    const ok = c.scout({ position: 'any', minAge: 0, maxAge: 40, maxFee: null, focus: 'bargain' }).results.find((x) => x.player.askingFee !== null && !x.player.pendingOffer);
    if (ok) {
      const rep = c.scoutReport(ok.player.id)!;
      expect(rep.suggestedFee).toBe(ok.player.askingFee);
    }
  }, 120_000);

  it('a better scout is closer to the truth', async () => {
    const { scoutEstimate, trueWorth } = await import('@basketbam/engine');
    const g = GameWorld.create(3, 1);
    const lg = g.world.divisions[0]!.league;
    const team = lg.teams[0]!;
    const players = Object.values(lg.players).filter((p) => p.teamId !== team.id && p.status === 'roster' && p.age < 25);
    const err = (skill: number, days: number) =>
      players.reduce((s, p) => s + Math.abs(scoutEstimate(lg, team, p, skill, days).worth / Math.max(10_000, trueWorth(p, lg)) - 1), 0) / players.length;
    expect(err(90, 0)).toBeLessThan(err(30, 0));
    expect(err(50, 10)).toBeLessThan(err(50, 0));
    // Character only from a good scout (or after following long enough).
    const p = players[0]!;
    expect(scoutEstimate(lg, team, p, 40, 0).traits).toBeNull();
    expect(scoutEstimate(lg, team, p, 70, 0).traits).not.toBeNull();
    expect(scoutEstimate(lg, team, p, 45, 10).traits).not.toBeNull();
  });
});

describe('short squads', () => {
  it('a person may go down to 7 players; the coach calls up academy players and trialists to fill the game', async () => {
    const { RULES, rosterOf } = await import('@basketbam/engine');
    const g = GameWorld.create(17, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const lg = c.myLeague;
    c.myTeam.finances.cash = 1e9;
    const mine = () => rosterOf(lg, a!.id);
    while (mine().length > RULES.personRosterMin) expect(c.releasePlayer(mine().at(-1)!.id).ok).toBe(true);
    expect(c.releasePlayer(mine()[0]!.id)).toEqual({ ok: false, reason: 'rosterMin' });
    // Two of the seven get hurt: five healthy left.
    mine()[0]!.injuryGames = 5;
    mine()[1]!.injuryGames = 5;
    for (const p of Object.values(lg.players)) if (p.teamId === a!.id && p.status === 'academy') p.teamId = null as never;
    g.playDay();
    const id = c.schedule().fixtures.find((f) => f.result)!.gameId;
    const rep = c.gameReport(id)!;
    const side = rep.box.findIndex((b) => b.some((l) => mine().some((p) => p.id === l.playerId)));
    expect(side).toBeGreaterThanOrEqual(0);
    // Five healthy and no academy: everyone who played is one of ours (no trialist needed yet).
    expect(rep.box[side]!.length).toBeGreaterThanOrEqual(5);
    // Now only three healthy: trialists step in.
    mine()[2]!.injuryGames = 5;
    mine()[3]!.injuryGames = 5;
    g.playDay();
    const fx = c.schedule().fixtures.filter((f) => f.result);
    const rep2 = c.gameReport(fx.at(-1)!.gameId)!;
    const box2 = rep2.box.find((b) => b.some((l) => l.playerId.startsWith('trial-')));
    expect(box2).toBeDefined();
    expect(box2!.every((l) => l.name !== '?')).toBe(true);
  }, 120_000);
});

describe('depth chart', () => {
  it('a person sets 1st/2nd/3rd per position and minutes; bad charts are refused', () => {
    const g = GameWorld.create(5, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    const r = c.roster();
    expect(r.depth.auto).toBe(true);
    const ids = r.rotation.map((p) => p.id);
    // Swap PG 1st and 2nd, give minutes.
    const chart = r.depth.chart.map((l) => [...l]);
    chart[0] = [chart[0]![1]!, chart[0]![0]!];
    const ok = c.setDepth({ chart, minutes: { [chart[0]![0]!]: 30, [chart[0]![1]!]: 10 }, fatigue: 'late', fouls: 'careful' });
    expect(ok.ok).toBe(true);
    const r2 = c.roster();
    expect(r2.depth.auto).toBe(false);
    expect(r2.depth.chart[0]![0]).toBe(chart[0]![0]);
    expect(r2.rotation[0]!.id).toBe(chart[0]![0]);
    expect(r2.depth.minutes[chart[0]![0]!]).toBe(30);
    // Same starter twice, too many minutes, more than 12 players: refused.
    const twice = chart.map((l) => [...l]);
    twice[1]![0] = twice[0]![0]!;
    expect(c.setDepth({ chart: twice, minutes: {}, fatigue: 'normal', fouls: 'normal' })).toEqual({ ok: false, reason: 'depthStarterTwice' });
    const mins = Object.fromEntries(ids.slice(0, 6).map((id) => [id, 40]));
    expect(c.setDepth({ chart, minutes: mins, fatigue: 'normal', fouls: 'normal' })).toEqual({ ok: false, reason: 'depthMinutes' });
    if (ids.length > 12) {
      const many = [0, 1, 2, 3, 4].map((i) => [ids[i]!, ids[(i + 5) % ids.length]!, ids[(i + 10) % ids.length]!]);
      many[0]!.push(ids[13 % ids.length]!);
      many[1]![2] = ids[12]!;
      const res = c.setDepth({ chart: many, minutes: {}, fatigue: 'normal', fouls: 'normal' });
      if (new Set(many.flatMap((l) => l.slice(0, 3))).size > 12) expect(res).toEqual({ ok: false, reason: 'depthTooMany' });
    }
    // Games are played with it; auto lineup gives it back to the coach.
    g.playDay();
    expect(c.autoLineup().ok).toBe(true);
    expect(c.roster().depth.auto).toBe(true);
  }, 60_000);
});

describe('scouting other academies', () => {
  it('finds academy talents in other clubs and a bought one joins my academy', () => {
    const g = GameWorld.create(21, 3);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    c.myTeam.finances.cash = 1e8;
    const s = c.scout({ position: 'any', minAge: 0, maxAge: 40, maxFee: null, focus: 'academy', tier: 'any' });
    expect(s.results.length).toBeGreaterThan(0);
    expect(s.results.every((r) => r.academy && r.player.team && r.player.team.id !== a!.id)).toBe(true);
    // Division filter: only lower divisions than mine (none below the lowest tier).
    const lower = c.scout({ position: 'any', minAge: 0, maxAge: 40, maxFee: null, focus: 'now', tier: 'lower' });
    expect(lower.results.every((r) => (r.player.divisionTier ?? 99) > lower.myTier)).toBe(true);
    const higher = c.scout({ position: 'any', minAge: 0, maxAge: 40, maxFee: null, focus: 'now', tier: 'higher' });
    expect(higher.results.every((r) => (r.player.divisionTier ?? -1) < higher.myTier)).toBe(true);

    const kid = s.results[0]!;
    const rep = c.scoutReport(kid.player.id)!;
    expect(rep.academy).toBe(true);
    expect(['grow', 'nearPeak']).toContain(rep.outlook.kind);
    const q = c.offerQuote(kid.player.id)!;
    expect(q.academy).toBe(true);
    expect(c.submitOffer(kid.player.id, q.askingFee!, 0, 1).ok).toBe(true);
    g.playDay();
    const p = g.findPlayer(kid.player.id)!.p;
    expect(p.teamId).toBe(a!.id);
    expect(p.status).toBe('academy');
    expect(p.contract).toBeNull();
    expect(c.myTeam.rotation).not.toContain(p.id);
  }, 120_000);
});
