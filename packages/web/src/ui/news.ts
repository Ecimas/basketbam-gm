import type { I18n, Key } from '../i18n';
import type { NewsItem } from '../game/dto';

export function newsText(n: NewsItem, i: I18n): string {
  const p = n.params;
  const params: Record<string, string | number> = { ...p };
  if (typeof p.fee === 'number') params.fee = i.money(p.fee);
  if (typeof p.salary === 'number') params.salary = i.money(p.salary);
  if (typeof p.tier === 'number' && typeof p.index === 'number') params.division = i.division(p.tier, p.index);
  if (typeof p.reason === 'string') params.reason = i.t(`reason.${p.reason}` as Key);
  if (n.kind === 'award' && typeof p.award === 'string') params.award = i.t(`hn.award.${p.award}` as Key);
  if (n.kind === 'lockerEvent' && typeof p.event === 'string') params.text = i.t(`lk.ev.${p.event}` as Key, { a: String(p.player ?? ''), b: String(p.other ?? '') });
  if ((n.kind === 'pressQuote' || n.kind === 'pressProvoked') && typeof p.topic === 'string') params.text = i.t(`pr.a.${p.topic}.${p.tone}` as Key, { player: String(p.player ?? '') });
  if (n.kind === 'legendCoach' && typeof p.role === 'string') params.role = i.t(`role.${p.role}` as Key);
  if (n.kind === 'roundTeam' && p.best === 1) return i.t('news.roundTeamBest', params);
  if (n.kind === 'offerAccepted' && (!p.team || p.fee === 0)) return i.t('news.offerAcceptedFree', params);
  return i.t(`news.${n.kind}` as Key, params);
}
