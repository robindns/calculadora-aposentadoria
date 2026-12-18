// Datas como número inteiro de dias desde 1970-01-01 (UTC). Evita bugs de fuso horário.
export type Day = number;

const MS = 86_400_000;

export function day(iso: string): Day {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Data inválida: ${iso} (use AAAA-MM-DD)`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) throw new Error(`Data inexistente: ${iso}`);
  return Math.round(t / MS);
}

export function fromParts(y: number, m: number, d: number): Day {
  return Math.round(Date.UTC(y, m - 1, d) / MS);
}

export function iso(d: Day): string {
  return new Date(d * MS).toISOString().slice(0, 10);
}

export function parts(d: Day): { y: number; m: number; d: number } {
  const t = new Date(d * MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** "AAAA-MM" da data */
export function monthKey(d: Day): string {
  return iso(d).slice(0, 7);
}

/** Índice absoluto do mês (ano*12 + mês-1), útil para aritmética de competências. */
export function monthIndex(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return y * 12 + (m - 1);
}

export function monthKeyFromIndex(i: number): string {
  const y = Math.floor(i / 12);
  const m = (i % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** Soma meses de calendário (dia 31 + 1 mês -> último dia do mês seguinte). */
export function addMonths(d: Day, months: number): Day {
  const p = parts(d);
  const target = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(target / 12);
  const m = (target % 12) + 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return fromParts(y, m, Math.min(p.d, lastDay));
}

/** Idade em meses completos na data. */
export function ageInMonths(birth: Day, at: Day): number {
  const b = parts(birth);
  const a = parts(at);
  let months = (a.y - b.y) * 12 + (a.m - b.m);
  if (a.d < b.d) months -= 1;
  return months;
}

/** Idade em anos com fração (para pontos e fator previdenciário). */
export function ageYears(birth: Day, at: Day): number {
  const whole = Math.floor(ageInMonths(birth, at) / 12);
  const lastBirthday = addMonths(birth, whole * 12);
  const nextBirthday = addMonths(birth, (whole + 1) * 12);
  return whole + (at - lastBirthday) / (nextBirthday - lastBirthday);
}

/** Data em que a pessoa completa `months` meses de idade. */
export function dateAtAge(birth: Day, months: number): Day {
  return addMonths(birth, months);
}
