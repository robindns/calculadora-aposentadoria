// Fator previdenciário (Lei 8.213/91, art. 29 §7º, com redação da Lei 9.876/99).
// f = (Tc × a / Es) × [1 + (Id + Tc × a) / 100], a = 0,31
// Tc = tempo de contribuição (mulher: +5 anos), Id = idade, Es = expectativa de sobrevida (IBGE, ambos os sexos).
import tabuas from "../data/tabua-ibge.json";
import { Day, parts } from "./dates";

const ALIQUOTA = 0.31;
type Tabua = Record<string, number>;
const TABUAS = tabuas as Record<string, Tabua>;
const ANOS = Object.keys(TABUAS).map(Number).sort((a, b) => a - b);

/**
 * A tábua do ano Y é publicada pelo IBGE em novembro de Y+1 e vale para benefícios
 * com início a partir de 1º de dezembro de Y+1. Para datas futuras usa a mais recente.
 */
export function anoTabua(dib: Day): number {
  const { y, m } = parts(dib);
  const ultimoAnoPublicado = m === 12 ? y - 1 : y - 2;
  const candidatos = ANOS.filter((a) => a <= ultimoAnoPublicado);
  return candidatos.length ? candidatos[candidatos.length - 1] : ANOS[0];
}

export function expectativaSobrevida(idade: number, dib: Day): { es: number; tabua: number } {
  const ano = anoTabua(dib);
  const t = TABUAS[String(ano)];
  const chave = String(Math.min(Math.floor(idade), 89));
  return { es: t[chave], tabua: ano };
}

export function fatorPrevidenciario(tcAnos: number, idade: number, mulher: boolean, dib: Day) {
  const { es, tabua } = expectativaSobrevida(idade, dib);
  const tc = tcAnos + (mulher ? 5 : 0);
  const f = ((tc * ALIQUOTA) / es) * (1 + (idade + tc * ALIQUOTA) / 100);
  return { fator: Math.round(f * 10000) / 10000, es, tabua };
}
