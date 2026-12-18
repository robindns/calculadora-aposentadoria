// Simulador de aposentadoria do RGPS (INSS) — regras da EC 103/2019 e direito adquirido.
// Todo o cálculo roda localmente; nenhum dado sai do navegador.
import { Day, day, iso, monthKey, ageInMonths, ageYears, addMonths, parts, monthIndex, monthKeyFromIndex } from "./dates";
import { Timeline, Interval, YEAR_DAYS, formatTc } from "./time";
import { salariosDoPbc, media100, media80, limitarBeneficio, SalarioCorrigido } from "./salary";
import { fatorPrevidenciario } from "./fator";

export { formatTc } from "./time";
export { iso, day } from "./dates";

export const DATA_REFORMA = day("2019-11-13");

export type Sexo = "M" | "F";

export interface Periodo {
  inicio: string; // AAAA-MM-DD
  fim?: string; // vazio = vínculo em aberto (até hoje)
  descricao?: string;
}

export interface Entrada {
  nascimento: string;
  sexo: Sexo;
  periodos: Periodo[];
  /** Salários de contribuição por competência "AAAA-MM" (valores da época). */
  salarios?: Record<string, number>;
  /** Projeção: continua contribuindo a partir de amanhã com este valor mensal (em reais de hoje). */
  continuarContribuindo?: { valorMensal: number } | null;
  /** Data de referência (padrão: hoje). */
  hoje?: string;
}

export interface Calculo {
  dib: string;
  tempoContribuicao: string;
  tcAnos: number;
  idade: number;
  carencia: number;
  media: number;
  tipoMedia: "100% dos salários" | "80% maiores salários";
  coeficiente?: number; // ex.: 0.84 = 84%
  fator?: number;
  expectativaSobrevida?: number;
  tabuaIbge?: number;
  valorBruto: number;
  valor: number; // com piso e teto
  formula: string;
  qtdSalarios: number;
  salariosEstimados: number;
}

export interface ResultadoRegra {
  id: string;
  nome: string;
  baseLegal: string;
  resumo: string;
  aplicavel: boolean;
  motivo?: string;
  dataElegivel?: string;
  jaElegivel: boolean;
  calculo?: Calculo;
  observacao?: string;
}

export interface Resultado {
  hoje: string;
  idadeHoje: number;
  tempoHoje: string;
  tcAnosHoje: number;
  carenciaHoje: number;
  tempoNaReforma: string;
  filiadoAntesDaReforma: boolean;
  regras: ResultadoRegra[];
  maisCedo?: ResultadoRegra;
  maiorValor?: ResultadoRegra;
  avisos: string[];
}

const ano = (d: Day) => parts(d).y;
const delta2019 = (d: Day) => Math.max(0, ano(d) - 2019);

interface Ctx {
  sexo: Sexo;
  mulher: boolean;
  nasc: Day;
  hoje: Day;
  tl: Timeline;
  salarios: Record<string, number>;
  tcReformaDias: number;
  reqTcAnos: number; // 35 homem / 30 mulher
}

function idadeMeses(ctx: Ctx, d: Day) {
  return ageInMonths(ctx.nasc, d);
}

function calcular(ctx: Ctx, dib: Day, opts: { media: "100" | "80"; coef?: number; fator?: boolean; ateCompetencia?: string; corrigirAte?: Day }): Calculo {
  const dibMonth = monthKey(opts.corrigirAte ?? dib);
  const competencias = ctx.tl.monthsUntil(dib);
  let lista: SalarioCorrigido[] = salariosDoPbc(competencias, ctx.salarios, dibMonth);
  if (opts.ateCompetencia) lista = lista.filter((s) => s.competencia < opts.ateCompetencia!);
  const media = opts.media === "100" ? media100(lista) : media80(lista);
  const tcDias = ctx.tl.daysAt(dib);
  const tcAnos = tcDias / YEAR_DAYS;
  const idade = ageYears(ctx.nasc, dib);
  let valorBruto = media;
  let formula = "";
  let fp: ReturnType<typeof fatorPrevidenciario> | undefined;
  if (opts.coef !== undefined) {
    valorBruto = media * opts.coef;
    formula = `${pct(opts.coef)} × média`;
  }
  if (opts.fator) {
    fp = fatorPrevidenciario(tcAnos, idade, ctx.mulher, dib);
    valorBruto = media * fp.fator;
    formula = `fator previdenciário ${fp.fator.toFixed(4)} × média`;
  }
  if (!formula) formula = "100% da média";
  return {
    dib: iso(dib),
    tempoContribuicao: formatTc(tcDias),
    tcAnos,
    idade,
    carencia: ctx.tl.carenciaAt(dib),
    media,
    tipoMedia: opts.media === "100" ? "100% dos salários" : "80% maiores salários",
    coeficiente: opts.coef,
    fator: fp?.fator,
    expectativaSobrevida: fp?.es,
    tabuaIbge: fp?.tabua,
    valorBruto,
    valor: limitarBeneficio(valorBruto),
    formula,
    qtdSalarios: lista.length,
    salariosEstimados: lista.filter((s) => s.estimado).length,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Coeficiente da EC 103: 60% + 2% por ano que exceder `base` anos de contribuição. */
function coefEc103(tcAnos: number, base: number) {
  return 0.6 + 0.02 * Math.max(0, Math.floor(tcAnos) - base);
}

/** Primeira data (a partir de `from`) em que `ok` é verdadeiro, até `ate`. */
function primeiraData(from: Day, ate: Day, ok: (d: Day) => boolean): Day | undefined {
  // varre por mês e refina por dia (as regras só ficam "mais fáceis" com o passar do tempo)
  let d = from;
  if (ok(d)) return d;
  let prev = d;
  while (d <= ate) {
    prev = d;
    d = addMonths(d, 1);
    if (d > ate) d = ate;
    if (ok(d)) {
      for (let x = prev + 1; x <= d; x++) if (ok(x)) return x;
      return d;
    }
    if (d === ate) break;
  }
  return undefined;
}

export function simular(e: Entrada): Resultado {
  const hoje = day(e.hoje ?? new Date().toISOString().slice(0, 10));
  const nasc = day(e.nascimento);
  const mulher = e.sexo === "F";
  const avisos: string[] = [];

  const intervals: Interval[] = e.periodos.map((p) => {
    const ini = day(p.inicio);
    let fim = p.fim ? day(p.fim) : hoje;
    if (fim > hoje) {
      avisos.push(`O período iniciado em ${p.inicio} termina no futuro; contei só até hoje.`);
      fim = hoje;
    }
    if (fim < ini) throw new Error(`Período com fim antes do início: ${p.inicio} a ${p.fim}`);
    return { start: ini, end: fim };
  });

  const salarios = { ...(e.salarios ?? {}) };
  const horizonte = addMonths(nasc, 85 * 12);
  if (e.continuarContribuindo && e.continuarContribuindo.valorMensal > 0) {
    const ini = hoje + 1;
    intervals.push({ start: ini, end: horizonte });
    for (let i = monthIndex(monthKey(ini)); i <= monthIndex(monthKey(horizonte)); i++) {
      const k = monthKeyFromIndex(i);
      if (salarios[k] === undefined) salarios[k] = e.continuarContribuindo.valorMensal;
    }
  }

  const tl = new Timeline(intervals);
  const reqTcAnos = mulher ? 30 : 35;
  const ctx: Ctx = { sexo: e.sexo, mulher, nasc, hoje, tl, salarios, tcReformaDias: tl.daysAt(DATA_REFORMA), reqTcAnos };
  const filiadoAntes = tl.first !== undefined && tl.first <= DATA_REFORMA;
  const tcReformaAnos = ctx.tcReformaDias / YEAR_DAYS;
  const reqTcDias = reqTcAnos * YEAR_DAYS;
  const baseCoef = mulher ? 15 : 20;
  const inicioBusca = Math.max(DATA_REFORMA, tl.first ?? DATA_REFORMA);
  const regras: ResultadoRegra[] = [];

  const naoAplica = (r: Omit<ResultadoRegra, "aplicavel" | "jaElegivel">, motivo: string): ResultadoRegra => ({ ...r, aplicavel: false, jaElegivel: false, motivo });

  function fechar(r: Omit<ResultadoRegra, "aplicavel" | "jaElegivel">, data: Day | undefined, calc: (dib: Day) => Calculo, motivoNunca: string): ResultadoRegra {
    if (data === undefined) return naoAplica(r, motivoNunca);
    const dib = Math.max(data, hoje);
    return { ...r, aplicavel: true, dataElegivel: iso(data), jaElegivel: data <= hoje, calculo: calc(dib) };
  }

  const semProjecao = e.continuarContribuindo ? "" : " Experimente ativar \"continuar contribuindo\".";

  // ---------- Regras de transição (para quem já contribuía antes de 13/11/2019) ----------
  if (filiadoAntes) {
    // 1. Pontos (art. 15)
    const reqPontos = (d: Day) => (mulher ? Math.min(86 + delta2019(d), 100) : Math.min(96 + delta2019(d), 105));
    regras.push(
      fechar(
        { id: "pontos", nome: "Transição por pontos", baseLegal: "EC 103/2019, art. 15", resumo: `${reqTcAnos} anos de contribuição + pontos (idade + tempo): ${mulher ? "86 em 2019, +1 por ano até 100" : "96 em 2019, +1 por ano até 105"}.` },
        primeiraData(inicioBusca, horizonte, (d) => tl.daysAt(d) >= reqTcDias && ageYears(nasc, d) + tl.yearsAt(d) >= reqPontos(d)),
        (dib) => calcular(ctx, dib, { media: "100", coef: coefEc103(tl.yearsAt(dib), baseCoef) }),
        "Não alcança os pontos com o tempo informado." + semProjecao,
      ),
    );

    // 2. Idade mínima progressiva (art. 16)
    const reqIdadeProg = (d: Day) => (mulher ? Math.min(56 + 0.5 * delta2019(d), 62) : Math.min(61 + 0.5 * delta2019(d), 65));
    regras.push(
      fechar(
        { id: "idade-progressiva", nome: "Transição por idade mínima progressiva", baseLegal: "EC 103/2019, art. 16", resumo: `${reqTcAnos} anos de contribuição + idade mínima ${mulher ? "de 56 anos em 2019, +6 meses por ano até 62" : "de 61 anos em 2019, +6 meses por ano até 65"}.` },
        primeiraData(inicioBusca, horizonte, (d) => tl.daysAt(d) >= reqTcDias && idadeMeses(ctx, d) >= reqIdadeProg(d) * 12),
        (dib) => calcular(ctx, dib, { media: "100", coef: coefEc103(tl.yearsAt(dib), baseCoef) }),
        "Não alcança o tempo de contribuição exigido." + semProjecao,
      ),
    );

    // 3. Pedágio de 50% (art. 17) — só para quem faltava até 2 anos em 13/11/2019
    const r50 = { id: "pedagio-50", nome: "Transição com pedágio de 50%", baseLegal: "EC 103/2019, art. 17", resumo: `Só para quem, em 13/11/2019, tinha mais de ${reqTcAnos - 2} anos de contribuição. Cumpre ${reqTcAnos} anos + 50% do tempo que faltava. Sem idade mínima, com fator previdenciário.` };
    if (tcReformaAnos > reqTcAnos - 2) {
      const falta = Math.max(0, reqTcDias - ctx.tcReformaDias);
      regras.push(
        fechar(
          r50,
          primeiraData(inicioBusca, horizonte, (d) => tl.daysAt(d) >= reqTcDias + falta * 0.5),
          (dib) => calcular(ctx, dib, { media: "100", fator: true }),
          "Não alcança o tempo com pedágio." + semProjecao,
        ),
      );
    } else regras.push(naoAplica(r50, `Em 13/11/2019 você tinha ${formatTc(ctx.tcReformaDias)}; era preciso mais de ${reqTcAnos - 2} anos.`));

    // 4. Pedágio de 100% (art. 20)
    const faltava = Math.max(0, reqTcDias - ctx.tcReformaDias);
    const idadeMin = mulher ? 57 : 60;
    regras.push(
      fechar(
        { id: "pedagio-100", nome: "Transição com pedágio de 100%", baseLegal: "EC 103/2019, art. 20", resumo: `Idade mínima de ${idadeMin} anos + ${reqTcAnos} anos de contribuição + 100% do tempo que faltava em 13/11/2019. Benefício de 100% da média.` },
        primeiraData(inicioBusca, horizonte, (d) => idadeMeses(ctx, d) >= idadeMin * 12 && tl.daysAt(d) >= reqTcDias + faltava),
        (dib) => calcular(ctx, dib, { media: "100", coef: 1 }),
        "Não alcança o tempo com pedágio." + semProjecao,
      ),
    );

    // 5. Transição por idade (art. 18)
    const reqIdadeT = (d: Day) => (mulher ? Math.min(60 + 0.5 * delta2019(d), 62) : 65);
    regras.push(
      fechar(
        { id: "idade-transicao", nome: "Transição por idade", baseLegal: "EC 103/2019, art. 18", resumo: `Idade de ${mulher ? "60 anos em 2019, +6 meses por ano até 62" : "65 anos"} + 15 anos de contribuição (180 meses de carência).` },
        primeiraData(inicioBusca, horizonte, (d) => idadeMeses(ctx, d) >= reqIdadeT(d) * 12 && tl.yearsAt(d) >= 15 && tl.carenciaAt(d) >= 180),
        (dib) => calcular(ctx, dib, { media: "100", coef: coefEc103(tl.yearsAt(dib), baseCoef) }),
        "Não alcança 15 anos de contribuição (180 meses)." + semProjecao,
      ),
    );

    // ---------- Direito adquirido (requisitos cumpridos até 13/11/2019) ----------
    const r = DATA_REFORMA;
    const idadeR = ageYears(nasc, r);
    const pontosR = idadeR + tcReformaAnos;
    const daTc = { id: "direito-adquirido-tc", nome: "Direito adquirido: tempo de contribuição", baseLegal: "Lei 8.213/91 (regra anterior à reforma)", resumo: `${reqTcAnos} anos de contribuição até 13/11/2019. Sem fator previdenciário se somava ${mulher ? 86 : 96} pontos.` };
    if (ctx.tcReformaDias >= reqTcDias) {
      const semFator = pontosR >= (mulher ? 86 : 96);
      const calc = calcular(ctx, r, { media: "80", coef: semFator ? 1 : undefined, fator: !semFator, ateCompetencia: "2019-11", corrigirAte: hoje });
      regras.push({
        ...daTc,
        aplicavel: true,
        jaElegivel: true,
        dataElegivel: iso(tl.dateReachingDays(reqTcDias) ?? r),
        calculo: { ...calc, dib: iso(r) },
        observacao: semFator
          ? "Valor calculado na data da reforma e corrigido até hoje (aproximação)."
          : "Usa fator previdenciário com a tábua mais antiga disponível no simulador; o valor real usa a tábua de 2018. Confirme com um especialista.",
      });
    } else regras.push(naoAplica(daTc, `Em 13/11/2019 você tinha ${formatTc(ctx.tcReformaDias)}.`));

    const daId = { id: "direito-adquirido-idade", nome: "Direito adquirido: idade", baseLegal: "Lei 8.213/91, art. 48 (regra anterior)", resumo: `${mulher ? 60 : 65} anos de idade e 180 meses de carência até 13/11/2019. 70% + 1% a cada 12 contribuições.` };
    if (idadeMeses(ctx, r) >= (mulher ? 60 : 65) * 12 && tl.carenciaAt(r) >= 180) {
      const coef = Math.min(1, 0.7 + 0.01 * Math.floor(tl.carenciaAt(r) / 12));
      regras.push({ ...daId, aplicavel: true, jaElegivel: true, dataElegivel: iso(r), calculo: { ...calcular(ctx, r, { media: "80", coef, ateCompetencia: "2019-11", corrigirAte: hoje }), dib: iso(r) }, observacao: "Valor calculado na data da reforma e corrigido até hoje (aproximação)." });
    } else regras.push(naoAplica(daId, "Não tinha idade e carência em 13/11/2019."));
  } else {
    // ---------- Regra permanente (quem começou a contribuir depois da reforma) ----------
    const idadeP = mulher ? 62 : 65;
    const tcP = mulher ? 15 : 20;
    regras.push(
      fechar(
        { id: "permanente", nome: "Regra geral (permanente)", baseLegal: "EC 103/2019, art. 19", resumo: `${idadeP} anos de idade + ${tcP} anos de contribuição.` },
        primeiraData(inicioBusca, horizonte, (d) => idadeMeses(ctx, d) >= idadeP * 12 && tl.yearsAt(d) >= tcP && tl.carenciaAt(d) >= 180),
        (dib) => calcular(ctx, dib, { media: "100", coef: coefEc103(tl.yearsAt(dib), baseCoef) }),
        `Não alcança ${tcP} anos de contribuição.` + semProjecao,
      ),
    );
  }

  const elegiveis = regras.filter((x) => x.aplicavel && x.calculo);
  const futurasOuHoje = elegiveis.filter((x) => !x.id.startsWith("direito-adquirido"));
  const maisCedo = [...elegiveis].sort((a, b) => (a.dataElegivel! < b.dataElegivel! ? -1 : 1))[0];
  const maiorValor = [...(futurasOuHoje.length ? futurasOuHoje : elegiveis)].sort((a, b) => b.calculo!.valor - a.calculo!.valor)[0];

  const salHoje = salariosDoPbc(tl.monthsUntil(hoje), salarios, monthKey(hoje));
  const estimados = salHoje.filter((s) => s.estimado).length;
  if (estimados) avisos.push(`${estimados} competência(s) sem salário informado foram estimadas pelo salário mínimo da época. Importe o CNIS para um valor mais preciso.`);

  return {
    hoje: iso(hoje),
    idadeHoje: ageYears(nasc, hoje),
    tempoHoje: formatTc(tl.daysAt(hoje)),
    tcAnosHoje: tl.yearsAt(hoje),
    carenciaHoje: tl.carenciaAt(hoje),
    tempoNaReforma: formatTc(ctx.tcReformaDias),
    filiadoAntesDaReforma: filiadoAntes,
    regras,
    maisCedo,
    maiorValor,
    avisos,
  };
}
