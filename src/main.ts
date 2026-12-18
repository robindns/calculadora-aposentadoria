import "./style.css";
import { simular, Entrada, Periodo, Resultado, ResultadoRegra } from "./engine";
import indices from "./data/indices.json";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const form = $<HTMLFormElement>("#form");
const lista = $<HTMLDivElement>("#periodos");
const saida = $<HTMLElement>("#resultado");
const erro = $<HTMLParagraphElement>("#erro");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (isoDate: string) => isoDate.split("-").reverse().join("/");
const pct = (x: number) => `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
const anos = (x: number) => `${Math.floor(x)} anos e ${Math.floor((x % 1) * 12)} meses`;

/** "1.234,56" ou "1234.56" -> 1234.56 */
export function numeroBr(s: string): number {
  const t = s.trim().replace(/^R\$\s*/, "");
  if (!t) return NaN;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  return Number(t);
}

/** Lê linhas "MM/AAAA valor" (formato do CNIS) em { "AAAA-MM": valor }. */
export function lerSalarios(texto: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const linha of texto.split(/\r?\n/)) {
    const m = /(\d{2})\/(\d{4})\D+?([\d.]+,\d{1,2}|\d+(?:\.\d{1,2})?)/.exec(linha);
    if (m) {
      const v = numeroBr(m[3]);
      if (v > 0) out[`${m[2]}-${m[1]}`] = v;
    }
  }
  return out;
}

function linhaPeriodo(p: Partial<Periodo> = {}) {
  const div = document.createElement("div");
  div.className = "periodo";
  div.innerHTML = `
    <label>Início <input type="date" name="inicio" required value="${esc(p.inicio ?? "")}" /></label>
    <label>Fim <input type="date" name="fim" value="${esc(p.fim ?? "")}" /></label>
    <label class="desc">Descrição <input type="text" name="descricao" placeholder="Ex.: Empresa X" value="${esc(p.descricao ?? "")}" /></label>
    <button type="button" class="remover" aria-label="Remover período">×</button>`;
  div.querySelector(".remover")!.addEventListener("click", () => {
    div.remove();
    if (!lista.children.length) lista.append(linhaPeriodo());
  });
  return div;
}

function lerEntrada(): Entrada {
  const fd = new FormData(form);
  const periodos: Periodo[] = [...lista.querySelectorAll<HTMLDivElement>(".periodo")]
    .map((el) => ({
      inicio: (el.querySelector('[name="inicio"]') as HTMLInputElement).value,
      fim: (el.querySelector('[name="fim"]') as HTMLInputElement).value || undefined,
      descricao: (el.querySelector('[name="descricao"]') as HTMLInputElement).value || undefined,
    }))
    .filter((p) => p.inicio);
  if (!fd.get("nascimento")) throw new Error("Informe a data de nascimento.");
  if (!fd.get("sexo")) throw new Error("Informe o sexo.");
  if (!periodos.length) throw new Error("Informe pelo menos um período de contribuição.");
  const continuar = fd.get("continuar") === "on";
  const valor = numeroBr(String(fd.get("valorMensal") ?? ""));
  if (continuar && !(valor > 0)) throw new Error("Informe o valor mensal que vai continuar contribuindo.");
  return {
    nascimento: String(fd.get("nascimento")),
    sexo: fd.get("sexo") as "M" | "F",
    periodos,
    salarios: lerSalarios(String(fd.get("salarios") ?? "")),
    continuarContribuindo: continuar ? { valorMensal: valor } : null,
  };
}

function quando(r: ResultadoRegra, hoje: string): string {
  if (!r.dataElegivel) return "";
  if (r.id.startsWith("direito-adquirido")) return "Você já tinha esse direito antes da reforma";
  if (r.jaElegivel) return `Você já pode desde ${dataBr(r.dataElegivel)}`;
  const [y1, m1] = hoje.split("-").map(Number);
  const [y2, m2] = r.dataElegivel.split("-").map(Number);
  const meses = (y2 - y1) * 12 + (m2 - m1);
  const falta = meses >= 12 ? `${Math.floor(meses / 12)} ano${meses >= 24 ? "s" : ""}${meses % 12 ? ` e ${meses % 12} ${meses % 12 === 1 ? "mês" : "meses"}` : ""}` : `${Math.max(meses, 0)} ${meses === 1 ? "mês" : "meses"}`;
  return `A partir de ${dataBr(r.dataElegivel)} (daqui a ${falta})`;
}

function cartaoRegra(r: ResultadoRegra, res: Resultado): string {
  const tags = [
    res.maisCedo?.id === r.id ? `<span class="tag cedo">Chega primeiro</span>` : "",
    res.maiorValor?.id === r.id ? `<span class="tag valor">Maior valor</span>` : "",
  ].join("");
  if (!r.aplicavel) {
    return `<article class="regra off"><header><h3>${esc(r.nome)}</h3><small>${esc(r.baseLegal)}</small></header>
      <p class="resumo">${esc(r.resumo)}</p><p class="motivo">✗ ${esc(r.motivo ?? "")}</p></article>`;
  }
  const c = r.calculo!;
  return `<article class="regra ${r.jaElegivel ? "ja" : ""}">
    <header><h3>${esc(r.nome)}</h3>${tags}<small>${esc(r.baseLegal)}</small></header>
    <p class="quando">${quando(r, res.hoje)}</p>
    <p class="valor-beneficio">${brl(c.valor)}<span>/mês (estimativa em valores de hoje)</span></p>
    <p class="resumo">${esc(r.resumo)}</p>
    <details><summary>Ver o cálculo</summary>
      <dl>
        <dt>Início do benefício</dt><dd>${dataBr(c.dib)}</dd>
        <dt>Idade</dt><dd>${anos(c.idade)}</dd>
        <dt>Tempo de contribuição</dt><dd>${esc(c.tempoContribuicao)}</dd>
        <dt>Carência</dt><dd>${c.carencia} meses</dd>
        <dt>Média (${c.tipoMedia})</dt><dd>${brl(c.media)} · ${c.qtdSalarios} salários${c.salariosEstimados ? ` (${c.salariosEstimados} estimados)` : ""}</dd>
        ${c.coeficiente !== undefined ? `<dt>Coeficiente</dt><dd>${pct(c.coeficiente)}</dd>` : ""}
        ${c.fator !== undefined ? `<dt>Fator previdenciário</dt><dd>${c.fator.toFixed(4).replace(".", ",")} (expectativa de sobrevida ${String(c.expectativaSobrevida).replace(".", ",")} anos, tábua IBGE ${c.tabuaIbge})</dd>` : ""}
        <dt>Conta</dt><dd>${esc(c.formula)} = ${brl(c.valorBruto)}${c.valor !== c.valorBruto ? ` → ${brl(c.valor)} (piso/teto)` : ""}</dd>
      </dl>
      ${r.observacao ? `<p class="obs">${esc(r.observacao)}</p>` : ""}
    </details>
  </article>`;
}

function linhaDoTempo(res: Resultado): string {
  const itens = res.regras.filter((r) => r.aplicavel && r.dataElegivel && !r.id.startsWith("direito-adquirido"));
  if (!itens.length) return "";
  const t = (s: string) => new Date(s).getTime();
  const ini = Math.min(t(res.hoje), ...itens.map((r) => t(r.dataElegivel!)));
  const fim = Math.max(t(res.hoje), ...itens.map((r) => t(r.dataElegivel!)));
  const pos = (s: string) => 8 + (fim === ini ? 0 : ((t(s) - ini) / (fim - ini)) * 84);
  return `<div class="timeline" aria-hidden="true">
    <div class="eixo"></div>
    <div class="marco hoje" style="left:${pos(res.hoje)}%"><span>Hoje</span></div>
    ${itens
      .sort((a, b) => (a.dataElegivel! < b.dataElegivel! ? -1 : 1))
      .map((r, i) => `<div class="marco ${i % 2 ? "baixo" : ""}" style="left:${pos(r.dataElegivel!)}%"><span>${esc(r.nome.replace("Transição ", ""))}<b>${r.dataElegivel!.slice(0, 4)}</b></span></div>`)
      .join("")}
  </div>`;
}

function render(res: Resultado) {
  const destaque = res.maisCedo
    ? `<div class="destaque">
        <div><small>Chega primeiro</small><strong>${esc(res.maisCedo.nome)}</strong><span>${quando(res.maisCedo, res.hoje)}</span><em>${brl(res.maisCedo.calculo!.valor)}/mês</em></div>
        ${res.maiorValor && res.maiorValor.id !== res.maisCedo.id ? `<div><small>Paga mais</small><strong>${esc(res.maiorValor.nome)}</strong><span>${quando(res.maiorValor, res.hoje)}</span><em>${brl(res.maiorValor.calculo!.valor)}/mês</em></div>` : ""}
      </div>`
    : `<div class="destaque vazio"><div><strong>Nenhuma regra alcançada com os dados informados.</strong><span>Marque "Vou continuar contribuindo" para projetar o futuro.</span></div></div>`;
  saida.innerHTML = `
    <div class="card">
      <h2>Seu resultado</h2>
      <div class="resumo-grid">
        <div><small>Idade hoje</small><strong>${anos(res.idadeHoje)}</strong></div>
        <div><small>Tempo de contribuição hoje</small><strong>${esc(res.tempoHoje)}</strong></div>
        <div><small>Carência</small><strong>${res.carenciaHoje} meses</strong></div>
        <div><small>Tempo em 13/11/2019 (reforma)</small><strong>${res.filiadoAntesDaReforma ? esc(res.tempoNaReforma) : "Começou depois da reforma"}</strong></div>
      </div>
      ${destaque}
      ${linhaDoTempo(res)}
      ${res.avisos.map((a) => `<p class="aviso-calc">ℹ️ ${esc(a)}</p>`).join("")}
    </div>
    <div class="regras">${res.regras.map((r) => cartaoRegra(r, res)).join("")}</div>`;
  saida.scrollIntoView({ behavior: "smooth", block: "start" });
}

form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  erro.textContent = "";
  try {
    render(simular(lerEntrada()));
  } catch (e) {
    erro.textContent = e instanceof Error ? e.message : String(e);
  }
});

$("#addPeriodo").addEventListener("click", () => lista.append(linhaPeriodo()));

$("#exemplo").addEventListener("click", () => {
  (form.elements.namedItem("nascimento") as HTMLInputElement).value = "1968-04-22";
  (form.querySelector('input[name="sexo"][value="F"]') as HTMLInputElement).checked = true;
  lista.innerHTML = "";
  [
    { inicio: "1987-03-02", fim: "1995-08-31", descricao: "Loja de departamentos" },
    { inicio: "1996-02-01", fim: "2012-06-30", descricao: "Banco" },
    { inicio: "2014-01-01", descricao: "Autônoma (carnê)" },
  ].forEach((p) => lista.append(linhaPeriodo(p)));
  // salários fictícios: 3 a 5 salários mínimos de cada época, como num CNIS real
  const sm = indices.salarioMinimo as Record<string, number>;
  const linhas = Object.keys(sm)
    .filter((k) => k >= "1994-07" && k <= "2026-11")
    .map((k) => {
      const mult = k < "1996-02" ? 3 : k < "2012-07" ? 5 : 4;
      const [y, m] = k.split("-");
      return `${m}/${y} ${(sm[k] * mult).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
    });
  (form.elements.namedItem("salarios") as HTMLTextAreaElement).value = linhas.join("\n");
  (form.elements.namedItem("continuar") as HTMLInputElement).checked = true;
  (form.elements.namedItem("valorMensal") as HTMLInputElement).value = "4.200,00";
  form.requestSubmit();
});

lista.append(linhaPeriodo());
$("#dados").textContent = `Dados oficiais: INPC até ${indices.ultimoInpc.split("-").reverse().join("/")} · atualizado em ${dataBr(indices.atualizadoEm)}`;
