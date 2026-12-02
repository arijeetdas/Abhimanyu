/**
 * PREVIEW assistant: answers are assembled from the sample data, so the "Ask Abhimanyu" panel can be
 * designed and tested before the AI agents exist (docs/AI_SYSTEM_DESIGN.md). It follows the product's
 * language rules: evidence with every answer, no buy/sell advice, missing data stated as missing.
 */
import { labelOf, DOMAINS, HORIZONS } from '@/lib/profile/options';
import type { UserProfile } from '@/lib/profile/types';

import { amountUnit, BAND_LABEL, bandOf, changeLabel, COMPANIES, debtToEquity, formatAmount, type Company, type LineItem } from './companies';

export type Reply = { text: string; sources: string[] };

const domainTitle = (id: string) => DOMAINS.find((d) => d.value === id)?.title ?? id;

export function greeting(company: Company | null, profile: UserProfile | null): Reply {
  if (company) {
    return {
      text: `${company.name} has a Red Flag Score of ${company.score} (${BAND_LABEL[bandOf(company.score)]}). Ask why it was flagged, about possible links, or what data is missing.`,
      sources: [company.flags[0]?.source ?? company.citations[0].ref],
    };
  }
  const n = profile?.watchlist.length ?? 0;
  return {
    text: `This preview answers from the fictional sample reports until the AI agents are connected. Ask why a sample company was flagged, about possible links, or what the evidence says.${n ? ` You are watching ${n} ${n === 1 ? 'company' : 'companies'}.` : ''}`,
    sources: [],
  };
}

export function answer(question: string, company: Company | null, profile: UserProfile | null): Reply {
  const q = question.toLowerCase();
  const style = profile?.explanationStyle ?? 'balanced';
  const target = company ?? COMPANIES.find((c) => q.includes(c.ticker.toLowerCase()) || q.includes(c.name.toLowerCase().split(' ')[0])) ?? null;

  if (/buy|sell|invest|should i|safe|horizon|hold/.test(q)) {
    const horizon = labelOf(HORIZONS, profile?.horizon) ?? 'your holding period';
    const subject = target ? target.name : 'any company';
    const points = target ? target.flags.slice(0, 2).map((f) => f.title.toLowerCase()) : [];
    return {
      text: `Abhimanyu does not give buy or sell advice. For ${subject}, with a holding period of ${horizon.toLowerCase()}, the points worth reviewing are${points.length ? `: ${points.join('; ')}` : ' its open flags and the evidence behind them'}. A qualified adviser can weigh these against your goals.`,
      sources: target ? target.flags.slice(0, 2).map((f) => f.source) : [],
    };
  }

  if (!target) {
    const top = [...COMPANIES].sort((a, b) => b.score - a.score).slice(0, 2);
    return {
      text: `The highest scores in your sample feed are ${top.map((c) => `${c.name} (${c.score}, ${BAND_LABEL[bandOf(c.score)]})`).join(' and ')}. Open a company or name it to see why.`,
      sources: top.map((c) => c.flags[0].source),
    };
  }

  if (/p\/e|\bpe\b|ratio|profit|earning|income|borrow|debt|reserve|financ|leverage|valuation/.test(q)) {
    const f = target.financials;
    const last = f.periods.length - 1;
    const format = profile?.locale.numberFormat ?? 'indian';
    const figure = (label: string, item: LineItem) => {
      const v = item.values[last];
      const change = changeLabel(item.values);
      return v == null ? `${label} not available` : `${label} ${formatAmount(v, format)}${change ? ` (${change} vs ${f.periods[last - 1]})` : ''}`;
    };
    const de = debtToEquity(f, last);
    const pe = f.peRatio.value == null ? 'The P/E ratio is not available' : `The P/E ratio is ${f.peRatio.value.toFixed(1)} as of ${f.peRatio.asOf}`;
    return {
      text: `${target.name}, ${f.periods[last]} (${f.basis}, ${amountUnit(format)}): ${figure('net profit', f.netProfit)}, ${figure('reserves and surplus', f.reserves)}, ${figure('borrowings', f.borrowings)}, debt to equity ${de == null ? 'not available' : de.toFixed(2)}. ${pe}; it is market context, not part of the Red Flag Score and not a view on value.${f.note ? ` ${f.note}.` : ''}`,
      sources: [f.netProfit.source, f.borrowings.source, f.peRatio.source].filter((s, i, all) => all.indexOf(s) === i),
    };
  }

  if (/link|connect|entit|director|related/.test(q)) {
    const links = target.entities.filter((e) => e.status !== 'verified');
    return links.length
      ? {
          text: `${links.length} possible ${links.length === 1 ? 'link needs' : 'links need'} verification for ${target.name}: ${links.map((e) => `${e.name} (${e.relation.toLowerCase()}): ${e.detail.toLowerCase()}`).join('; ')}. These are inferred from filings and are not confirmed relationships.`,
          sources: links.map((e) => e.source),
        }
      : { text: `No unverified links were found for ${target.name}. Its known related parties are disclosed in its filings.`, sources: target.entities.map((e) => e.source) };
  }

  if (/missing|coverage|data|not analysed/.test(q)) {
    return { text: `For ${target.name}: ${target.coverage.join('. ')}. Everything else was analysed on ${target.analysedOn}.`, sources: [] };
  }

  if (/why|flag|risk|score|explain/.test(q)) {
    const top = target.flags.slice(0, 3);
    return {
      text: `${target.summary[style]} Main drivers: ${top.map((f) => `${f.title} (${domainTitle(f.domain).toLowerCase()})`).join('; ')}.`,
      sources: top.map((f) => f.source),
    };
  }

  return { text: target.summary[style], sources: [target.citations[0].ref] };
}

export const QUICK_PROMPTS = ['Why was it flagged?', 'How much does it borrow?', 'Any possible links?', 'What data is missing?', 'Is it right for my horizon?'];
