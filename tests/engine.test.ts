import { describe, it, expect } from "vitest";
import { day, iso, addMonths, ageInMonths, ageYears } from "../src/engine/dates";
import { Timeline, YEAR_DAYS } from "../src/engine/time";
import { fatorCorrecao, tetoEm, media80, media100, salariosDoPbc } from "../src/engine/salary";
import { fatorPrevidenciario, anoTabua } from "../src/engine/fator";
import { simular, DATA_REFORMA } from "../src/engine";
import indices from "../src/data/indices.json";

const HOJE = "2026-12-18";
const regra = (r: ReturnType<typeof simular>, id: string) => r.regras.find((x) => x.id === id)!;

describe("datas", () => {
  it("soma meses respeitando o fim do mês", () => {
    expect(iso(addMonths(day("2024-01-31"), 1))).toBe("2024-02-29");
    expect(iso(addMonths(day("2023-01-31"), 1))).toBe("2023-02-28");
  });
  it("idade em meses e anos", () => {
    expect(ageInMonths(day("1965-03-10"), day("2026-03-09"))).toBe(731);
    expect(ageInMonths(day("1965-03-10"), day("2026-03-10"))).toBe(732);
    expect(ageYears(day("1965-03-10"), day("2026-03-10"))).toBe(61);
  });
});

describe("tempo de contribuição", () => {
  it("períodos concomitantes contam uma vez só", () => {
    const tl = new Timeline([
      { start: day("2000-01-01"), end: day("2000-12-31") },
      { start: day("2000-06-01"), end: day("2001-06-30") }, // sobreposto
      { start: day("2001-07-01"), end: day("2001-07-31") }, // encostado
    ]);
    expect(tl.intervals).toHaveLength(1);
    expect(tl.daysAt(day("2001-07-31"))).toBe(day("2001-07-31") - day("2000-01-01") + 1);
    expect(tl.carenciaAt(day("2001-07-31"))).toBe(19);
  });
  it("carência conta o mês com qualquer dia trabalhado", () => {
    const tl = new Timeline([{ start: day("2020-01-31"), end: day("2020-02-01") }]);
    expect(tl.carenciaAt(day("2020-12-31"))).toBe(2);
    expect(tl.daysAt(day("2020-12-31"))).toBe(2);
  });
});

describe("salários", () => {
  it("correção pelo INPC acumulado até o mês anterior à DIB", () => {
    const inpc = indices.inpc as Record<string, number>;
    const esperado = (1 + inpc["2025-12"] / 100) * (1 + inpc["2026-01"] / 100);
    expect(fatorCorrecao("2025-12", "2026-02")).toBeCloseTo(esperado, 12);
    expect(fatorCorrecao("2026-02", "2026-02")).toBe(1);
    expect(fatorCorrecao("2030-01", "2031-01")).toBe(1); // futuro: reais de hoje
  });
  it("aplica o teto da época", () => {
    expect(tetoEm("2026-05")).toBe(8475.55);
    expect(tetoEm("2019-11")).toBe(5839.45);
    const [s] = salariosDoPbc(["2026-03"], { "2026-03": 20000 }, "2026-04");
    expect(s.limitado).toBe(8475.55);
  });
  it("médias de 100% e dos 80% maiores", () => {
    const l = [1, 2, 3, 4, 5].map((v, i) => ({ competencia: `2026-0${i + 1}`, original: v, limitado: v, corrigido: v * 1000, estimado: false }));
    expect(media100(l)).toBe(3000);
    expect(media80(l)).toBe(3500); // 4 maiores: 5,4,3,2
  });
});

describe("fator previdenciário", () => {
  it("usa a tábua vigente na data de início", () => {
    expect(anoTabua(day("2026-11-30"))).toBe(2024);
    expect(anoTabua(day("2026-12-01"))).toBe(2025);
    expect(anoTabua(day("2030-01-01"))).toBe(2025);
  });
  it("fórmula: homem, 35 anos de contribuição, 60 anos de idade, tábua 2024 (Es 22,6)", () => {
    const { fator, es } = fatorPrevidenciario(35, 60, false, day("2026-06-01"));
    expect(es).toBe(22.6);
    const esperado = ((35 * 0.31) / 22.6) * (1 + (60 + 35 * 0.31) / 100);
    expect(fator).toBeCloseTo(esperado, 4);
  });
  it("mulher ganha 5 anos no tempo do fator", () => {
    const h = fatorPrevidenciario(35, 60, false, day("2026-06-01")).fator;
    const m = fatorPrevidenciario(30, 60, true, day("2026-06-01")).fator;
    expect(m).toBeCloseTo(h, 4);
  });
});

describe("cenário A: homem, 1965, contribuição contínua desde 1985", () => {
  const r = simular({ nascimento: "1965-03-10", sexo: "M", periodos: [{ inicio: "1985-01-01" }], hoje: HOJE });

  it("pedágio de 50% se aplica (mais de 33 anos em 2019)", () => {
    const tcReforma = day("2019-11-13") - day("1985-01-01") + 1;
    const req = 35 * YEAR_DAYS;
    const alvo = Math.ceil(req + (req - tcReforma) * 0.5);
    const esperado = iso(day("1985-01-01") + alvo - 1);
    const p = regra(r, "pedagio-50");
    expect(p.aplicavel).toBe(true);
    expect(p.dataElegivel).toBe(esperado);
    expect(p.dataElegivel!.slice(0, 7)).toBe("2020-01");
    expect(p.calculo!.fator).toBeGreaterThan(0.5);
  });
  it("pedágio de 100% no dia em que faz 60 anos", () => {
    expect(regra(r, "pedagio-100").dataElegivel).toBe("2025-03-10");
    expect(regra(r, "pedagio-100").calculo!.coeficiente).toBe(1);
  });
  it("pontos: requisito de 103 em 2026", () => {
    const p = regra(r, "pontos");
    const d = day(p.dataElegivel!);
    expect(p.dataElegivel!.slice(0, 4)).toBe("2026");
    expect(ageYears(day("1965-03-10"), d) + (d - day("1985-01-01") + 1) / YEAR_DAYS).toBeGreaterThanOrEqual(103);
    expect(ageYears(day("1965-03-10"), d - 1) + (d - 1 - day("1985-01-01") + 1) / YEAR_DAYS).toBeLessThan(103);
    expect(p.calculo!.coeficiente).toBeCloseTo(0.6 + 0.02 * (41 - 20), 10);
  });
  it("idade progressiva e transição por idade aos 65", () => {
    expect(regra(r, "idade-progressiva").dataElegivel).toBe("2030-03-10");
    expect(regra(r, "idade-transicao").dataElegivel).toBe("2030-03-10");
  });
  it("sem direito adquirido (tinha menos de 35 anos em 2019)", () => {
    expect(regra(r, "direito-adquirido-tc").aplicavel).toBe(false);
  });
  it("benefício nunca abaixo do salário mínimo", () => {
    for (const x of r.regras.filter((x) => x.calculo)) expect(x.calculo!.valor).toBeGreaterThanOrEqual(1621);
  });
});

describe("cenário B: mulher que parou de contribuir com quase 21 anos de contribuição", () => {
  const r = simular({ nascimento: "1970-05-20", sexo: "F", periodos: [{ inicio: "1990-02-01", fim: "2010-12-31" }], hoje: HOJE });
  it("só a transição por idade, aos 62 anos, com 70%", () => {
    const t = regra(r, "idade-transicao");
    expect(t.dataElegivel).toBe("2032-05-20");
    expect(t.calculo!.coeficiente).toBeCloseTo(0.70, 10) // 20 anos e 11 meses: 60% + 2% x 5;
    expect(regra(r, "pontos").aplicavel).toBe(false);
    expect(regra(r, "pedagio-50").aplicavel).toBe(false);
    expect(r.maisCedo?.id).toBe("idade-transicao");
  });
});

describe("cenário C: direito adquirido antes da reforma", () => {
  const r = simular({ nascimento: "1950-01-01", sexo: "M", periodos: [{ inicio: "1975-01-01", fim: "2015-12-31" }], hoje: HOJE });
  it("tempo de contribuição sem fator (mais de 96 pontos) e por idade", () => {
    const tc = regra(r, "direito-adquirido-tc");
    expect(tc.aplicavel).toBe(true);
    expect(tc.calculo!.coeficiente).toBe(1);
    expect(tc.calculo!.tipoMedia).toBe("80% maiores salários");
    const id = regra(r, "direito-adquirido-idade");
    expect(id.aplicavel).toBe(true);
    expect(id.calculo!.coeficiente).toBe(1); // 70% + 41% limitado a 100%
  });
});

describe("cenário D: jovem com projeção de contribuição", () => {
  const sem = simular({ nascimento: "1990-06-15", sexo: "M", periodos: [{ inicio: "2010-03-01" }], hoje: HOJE });
  const com = simular({ nascimento: "1990-06-15", sexo: "M", periodos: [{ inicio: "2010-03-01" }], continuarContribuindo: { valorMensal: 3000 }, hoje: HOJE });
  it("sem projeção não chega aos 35 anos; com projeção chega", () => {
    expect(regra(sem, "pontos").aplicavel).toBe(false);
    expect(regra(com, "pontos").aplicavel).toBe(true);
    expect(regra(com, "idade-progressiva").dataElegivel).toBe("2055-06-15");
  });
  it("transição por idade aos 65 também com projeção", () => {
    expect(regra(com, "idade-transicao").dataElegivel).toBe("2055-06-15");
  });
});

describe("regra permanente", () => {
  it("quem começou depois da reforma: 65 anos + 20 de contribuição", () => {
    const r = simular({ nascimento: "2000-01-01", sexo: "M", periodos: [{ inicio: "2020-01-01" }], continuarContribuindo: { valorMensal: 2500 }, hoje: HOJE });
    expect(r.filiadoAntesDaReforma).toBe(false);
    expect(r.regras).toHaveLength(1);
    expect(regra(r, "permanente").dataElegivel).toBe("2065-01-01");
  });
  it("data da reforma", () => {
    expect(iso(DATA_REFORMA)).toBe("2019-11-13");
  });
});
