/**
 * What a club paid for a player: kept on the player at every move so the
 * seller can see a profit or a loss when another club bids.
 */
import type { Acquired, League, Player, TransferRecord } from '../types.js';

export function noteAcquired(p: Player, rec: TransferRecord): void {
  p.acquired = { fee: rec.fee, season: rec.season, how: rec.kind };
}

/**
 * How his current club got him. Older saves have no `acquired`, so the
 * latest move to his club in the transfer records is used; with none he came
 * from the club's academy or was there from the start (paid nothing).
 */
export function acquisitionOf(p: Player, leagues: readonly Pick<League, 'transfers'>[]): Acquired & { known: boolean } {
  if (p.acquired) return { ...p.acquired, known: true };
  let best: TransferRecord | null = null;
  for (const lg of leagues)
    for (const r of lg.transfers)
      if (r.playerId === p.id && r.toTeamId === p.teamId && (!best || r.season > best.season || (r.season === best.season && r.round >= best.round))) best = r;
  if (best) return { fee: best.fee, season: best.season, how: best.kind, known: true };
  return { fee: 0, season: 0, how: 'academy', known: false };
}
