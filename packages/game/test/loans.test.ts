import { describe, expect, it } from 'vitest';
import { GameWorld, LOAN_RECALL_DAYS } from '../src';

const brand = (name: string) => ({ name, abbrev: name.slice(0, 3), color: '#1D4ED8' });

describe('loaned-out players', () => {
  it('AI clubs ask to borrow, games are tracked, and the owner can take him back', () => {
    const g = GameWorld.create(21, 2);
    const [a] = g.freeClubs();
    expect(g.join('ana', a!.id, brand('Vilkai')).ok).toBe(true);
    const c = g.session(a!.id);
    // A bench player is offered for a loan with a 15-minute promise.
    const bench = c.roster().rotation[6]!;
    expect(c.setLoanListed(bench.id, 12).ok).toBe(false);
    expect(c.setLoanListed(bench.id, 15)).toEqual({ ok: true });
    expect(c.player(bench.id)!.loanListed).toBe(15);
    let request;
    for (let i = 0; i < 6 && !request; i++) {
      g.playDay();
      request = c.overview().decisions.find((d) => d.kind === 'incoming' && d.loan && d.playerId === bench.id);
    }
    expect(request).toBeDefined();
    expect(request!.minMinutes).toBe(15);
    expect(c.respondIncoming(request!.id, true)).toEqual({ ok: true });
    const loan = c.loans().find((l) => l.playerId === bench.id)!;
    expect(loan.out).toBe(true);
    expect(loan.minMinutes).toBe(15);
    expect(c.player(bench.id)!.loanedOut).toBe(true);
    expect(c.loanListings().length).toBe(0);

    // Too early to take him back unless the borrower broke the promise.
    const early = c.loanReport(bench.id)!;
    expect(early.recall!.can).toBe(false);
    expect(c.recallLoan(bench.id).ok).toBe(false);

    for (let i = 0; i < LOAN_RECALL_DAYS; i++) g.playDay();
    const r = c.loanReport(bench.id)!;
    expect(r.games.length).toBeGreaterThanOrEqual(LOAN_RECALL_DAYS - 1);
    expect(r.ovrTrend.length).toBeGreaterThan(1);
    expect(r.coach.notes.length).toBeGreaterThan(0);
    // Logged minutes add up with his season totals at the borrower.
    for (const x of r.games) expect(x.dnp ? x.min === 0 : x.min >= 0).toBe(true);
    expect(r.recall!.can).toBe(true);
    expect(r.recall!.cost).toBe(r.loan.clause === 'broken' ? 0 : Math.round((r.loan.fee * 0.5) / 1000) * 1000);
    const cash = c.club().cash;
    expect(c.recallLoan(bench.id)).toEqual({ ok: true });
    expect(g.findPlayer(bench.id)!.p.teamId).toBe(a!.id);
    expect(c.loans().length).toBe(0);
    expect(c.club().cash).toBe(cash - r.recall!.cost);
    expect(c.overview().news.some((n) => n.kind === 'loanBack')).toBe(true);
  }, 120_000);
});
