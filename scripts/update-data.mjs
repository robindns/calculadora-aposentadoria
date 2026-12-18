// Atualiza src/data/indices.json com séries oficiais do Banco Central (SGS):
//   188  = INPC, variação mensal (%)       -> correção dos salários de contribuição
//   1619 = salário mínimo (R$)             -> piso do benefício
// O teto do RGPS não tem série no SGS: fica na tabela TETOS abaixo (portarias interministeriais anuais).
// Rodar: npm run update-data   (todo início de ano e quando sair novo INPC)
import { writeFileSync } from "node:fs";

const TETOS = [
  // [vigência AAAA-MM, valor R$]  Fonte: portarias interministeriais MPS/MF; conferido com
  // https://previdenciarista.com/tabela-historica-de-tetos-previdenciarios-da-previdencia-social-inss-a-partir-de-1994/
  ["1994-03", 582.86], ["1995-05", 832.66], ["1996-05", 957.56], ["1997-06", 1031.87],
  ["1998-06", 1081.5], ["1998-12", 1200.0], ["1999-06", 1255.32], ["2000-06", 1328.25],
  ["2001-06", 1430.0], ["2002-06", 1561.56], ["2003-06", 1869.34], ["2004-01", 2400.0],
  ["2004-05", 2508.72], ["2005-05", 2668.15], ["2006-04", 2801.56], ["2006-08", 2801.82],
  ["2007-04", 2894.28], ["2008-03", 3038.99], ["2009-02", 3218.9], ["2010-01", 3467.4],
  ["2011-01", 3691.74], ["2012-01", 3916.2], ["2013-01", 4159.0], ["2014-01", 4390.24],
  ["2015-01", 4663.75], ["2016-01", 5189.82], ["2017-01", 5531.31], ["2018-01", 5645.8],
  ["2019-01", 5839.45], ["2020-01", 6101.06], ["2021-01", 6433.57], ["2022-01", 7087.22],
  ["2023-01", 7507.49], ["2024-01", 7786.02], ["2025-01", 8157.41], ["2026-01", 8475.55],
];

async function sgs(code, from) {
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${from}&dataFinal=31/12/2099`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`SGS ${code}: HTTP ${res.status}`);
  const rows = await res.json();
  const out = {};
  for (const { data, valor } of rows) {
    const [, m, y] = data.split("/");
    out[`${y}-${m}`] = Number(valor);
  }
  return out;
}

const inpc = await sgs(188, "01/07/1994");
const sm = await sgs(1619, "01/07/1994");
const months = Object.keys(inpc).sort();
const data = {
  atualizadoEm: new Date().toISOString().slice(0, 10),
  fontes: {
    inpc: "Banco Central SGS 188 (INPC, variação % mensal)",
    salarioMinimo: "Banco Central SGS 1619",
    teto: "Portarias interministeriais MPS/MF",
  },
  ultimoInpc: months[months.length - 1],
  inpc,
  salarioMinimo: sm,
  tetos: Object.fromEntries(TETOS),
};
writeFileSync(new URL("../src/data/indices.json", import.meta.url), JSON.stringify(data, null, 0) + "\n");
console.log(`INPC até ${data.ultimoInpc}; salário mínimo atual R$ ${sm[Object.keys(sm).sort().pop()]}; teto atual R$ ${TETOS.at(-1)[1]}`);
