// Salários de contribuição: teto da época, correção pelo INPC e médias (100% e 80% maiores).
import indices from "../data/indices.json";
import { monthIndex, monthKeyFromIndex } from "./dates";

type Series = Record<string, number>;
const INPC = indices.inpc as Series;
const SM = indices.salarioMinimo as Series;
const TETOS = Object.entries(indices.tetos as Series).sort(([a], [b]) => a.localeCompare(b));

/** Primeira competência usada no cálculo (Plano Real, Lei 9.876/99). */
export const PBC_START = "1994-07";

function lastOnOrBefore(sorted: [string, number][], key: string): number {
  let v = sorted[0][1];
  for (const [k, val] of sorted) {
    if (k <= key) v = val;
    else break;
  }
  return v;
}

const SM_SORTED = Object.entries(SM).sort(([a], [b]) => a.localeCompare(b));

export function tetoEm(competencia: string): number {
  return lastOnOrBefore(TETOS, competencia);
}

export function salarioMinimoEm(competencia: string): number {
  return lastOnOrBefore(SM_SORTED, competencia);
}

export const TETO_ATUAL = TETOS[TETOS.length - 1][1];
export const SALARIO_MINIMO_ATUAL = SM_SORTED[SM_SORTED.length - 1][1];

/**
 * Fator de atualização de um salário da competência `comp` até a data de início do benefício
 * (mês `dibMonth`): INPC acumulado de `comp` até o mês anterior ao início.
 * Meses sem INPC publicado (futuro) contam como 0% — os valores ficam em reais de hoje.
 */
export function fatorCorrecao(comp: string, dibMonth: string): number {
  let f = 1;
  for (let i = monthIndex(comp); i < monthIndex(dibMonth); i++) {
    const v = INPC[monthKeyFromIndex(i)];
    if (v !== undefined) f *= 1 + v / 100;
  }
  return f;
}

export interface SalarioCorrigido {
  competencia: string;
  original: number;
  limitado: number; // após teto da época / piso
  corrigido: number;
  estimado: boolean; // true = não informado, assumido salário mínimo
}

/**
 * Monta a lista de salários do período básico de cálculo (jul/1994 até o mês anterior à DIB).
 * `competencias` = meses com contribuição; `salarios` = valores informados por competência.
 * Mês sem valor informado é estimado pelo salário mínimo da época (e marcado como estimado).
 */
export function salariosDoPbc(
  competencias: string[],
  salarios: Record<string, number>,
  dibMonth: string,
): SalarioCorrigido[] {
  const out: SalarioCorrigido[] = [];
  for (const comp of competencias) {
    if (comp < PBC_START || comp >= dibMonth) continue;
    const informado = salarios[comp];
    const estimado = informado === undefined || !(informado > 0);
    const original = estimado ? salarioMinimoEm(comp) : informado;
    const limitado = Math.min(original, tetoEm(comp));
    out.push({ competencia: comp, original, limitado, estimado, corrigido: limitado * fatorCorrecao(comp, dibMonth) });
  }
  return out;
}

/** Média de 100% dos salários (regra da EC 103/2019, art. 26). */
export function media100(lista: SalarioCorrigido[]): number {
  if (!lista.length) return SALARIO_MINIMO_ATUAL;
  return lista.reduce((s, x) => s + x.corrigido, 0) / lista.length;
}

/** Média dos 80% maiores salários (regra anterior à reforma, Lei 9.876/99). */
export function media80(lista: SalarioCorrigido[]): number {
  if (!lista.length) return SALARIO_MINIMO_ATUAL;
  const sorted = lista.map((x) => x.corrigido).sort((a, b) => b - a);
  const n = Math.max(1, Math.ceil(sorted.length * 0.8));
  return sorted.slice(0, n).reduce((s, v) => s + v, 0) / n;
}

/** Aplica piso (salário mínimo) e teto atuais ao valor do benefício. */
export function limitarBeneficio(valor: number): number {
  return Math.min(Math.max(valor, SALARIO_MINIMO_ATUAL), TETO_ATUAL);
}
