// Tempo de contribuição e carência a partir dos vínculos (períodos).
import { Day, monthKey } from "./dates";

/** Ano médio usado para converter dias em anos de contribuição. */
export const YEAR_DAYS = 365.25;

export interface Interval {
  start: Day;
  end: Day; // inclusivo
}

/** Une períodos concomitantes ou encostados: o mesmo dia nunca conta duas vezes. */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end >= i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur.start <= last.end + 1) last.end = Math.max(last.end, cur.end);
    else out.push({ ...cur });
  }
  return out;
}

/** Linha do tempo pré-calculada: consulta tempo e carência em qualquer data em O(log n). */
export class Timeline {
  readonly intervals: Interval[];
  private cumDays: number[]; // dias acumulados antes de cada intervalo
  private monthStarts: Day[]; // primeiro dia coberto de cada competência (mês) distinta, ordenado

  constructor(list: Interval[]) {
    this.intervals = mergeIntervals(list);
    this.cumDays = [];
    let acc = 0;
    for (const i of this.intervals) {
      this.cumDays.push(acc);
      acc += i.end - i.start + 1;
    }
    const seen = new Set<string>();
    this.monthStarts = [];
    for (const i of this.intervals) {
      for (let d = i.start; d <= i.end; ) {
        const key = monthKey(d);
        if (!seen.has(key)) {
          seen.add(key);
          this.monthStarts.push(d);
        }
        // pula para o primeiro dia do próximo mês
        const [y, m] = key.split("-").map(Number);
        d = Math.round(Date.UTC(y, m, 1) / 86_400_000);
      }
    }
  }

  get first(): Day | undefined {
    return this.intervals[0]?.start;
  }

  /** Dias de contribuição até a data (inclusive). */
  daysAt(at: Day): number {
    let lo = 0;
    let hi = this.intervals.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.intervals[mid].start <= at) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (idx < 0) return 0;
    const i = this.intervals[idx];
    return this.cumDays[idx] + Math.min(at, i.end) - i.start + 1;
  }

  yearsAt(at: Day): number {
    return this.daysAt(at) / YEAR_DAYS;
  }

  /** Carência: número de competências (meses) com contribuição até a data. */
  carenciaAt(at: Day): number {
    let lo = 0;
    let hi = this.monthStarts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.monthStarts[mid] <= at) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Competências ("AAAA-MM") cobertas até a data, inclusive o mês da data. */
  monthsUntil(at: Day): string[] {
    return this.monthStarts.filter((d) => d <= at).map(monthKey);
  }

  /** Primeira data em que o tempo de contribuição atinge `days` (ou undefined se nunca). */
  dateReachingDays(days: number): Day | undefined {
    if (days <= 0) return this.first;
    const need = Math.ceil(days);
    for (let k = 0; k < this.intervals.length; k++) {
      const i = this.intervals[k];
      const len = i.end - i.start + 1;
      if (this.cumDays[k] + len >= need) return i.start + (need - this.cumDays[k]) - 1;
    }
    return undefined;
  }
}

/** Formata dias como "35 anos, 2 meses e 10 dias" (meses de 30 dias, anos de 365,25). */
export function formatTc(days: number): string {
  const y = Math.floor(days / YEAR_DAYS);
  let rest = days - y * YEAR_DAYS;
  const m = Math.floor(rest / 30.4375);
  rest = Math.round(rest - m * 30.4375);
  const parts = [`${y} ${y === 1 ? "ano" : "anos"}`, `${m} ${m === 1 ? "mês" : "meses"}`, `${rest} ${rest === 1 ? "dia" : "dias"}`];
  return `${parts[0]}, ${parts[1]} e ${parts[2]}`;
}
