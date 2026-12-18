# ⏳ Calculadora de Aposentadoria INSS (código aberto)

**Descubra quando você se aposenta e quanto vai receber, testando todas as regras de transição da Reforma da Previdência ao mesmo tempo.**

👉 **Use agora: https://robindns.github.io/calculadora-aposentadoria/**

🔒 **100% no navegador.** Nenhum dado é enviado a servidor nenhum: o cálculo roda no seu computador. Pode conferir no código.

![testes](https://github.com/robindns/calculadora-aposentadoria/actions/workflows/deploy.yml/badge.svg)

---

## Por que isso existe

Saber quando e com quanto você se aposenta exige cruzar 7 regras diferentes, corrigir cada salário desde 1994 pela inflação, aplicar tetos e pisos de cada época e, às vezes, o fator previdenciário. Hoje isso fica com ferramentas pagas ou com o advogado.

Este projeto faz tudo de graça, com o cálculo aberto e testado, para qualquer pessoa conferir.

## O que calcula

| Regra | Base legal | Quem |
|---|---|---|
| Transição por pontos | EC 103/2019, art. 15 | quem contribuía antes de 13/11/2019 |
| Idade mínima progressiva | EC 103/2019, art. 16 | idem |
| Pedágio de 50% (com fator previdenciário) | EC 103/2019, art. 17 | quem estava a menos de 2 anos de se aposentar em 13/11/2019 |
| Transição por idade | EC 103/2019, art. 18 | idem |
| Pedágio de 100% | EC 103/2019, art. 20 | idem |
| Regra geral (permanente) | EC 103/2019, art. 19 | quem começou depois da reforma |
| Direito adquirido (tempo e idade) | Lei 8.213/91 | quem já tinha os requisitos antes da reforma |

Para cada regra, mostra **a data em que você atinge os requisitos**, o **valor estimado** e **o cálculo passo a passo**: média, coeficiente, fator, piso e teto. Também destaca **a que chega primeiro** e **a que paga mais**. Às vezes esperar alguns anos aumenta o benefício em milhares de reais.

### Detalhes técnicos

- Tempo de contribuição com **períodos concomitantes contados uma vez só**; carência por competência.
- Salários limitados ao **teto de cada época** e corrigidos pelo **INPC** (Banco Central, série SGS 188) até o mês anterior ao início do benefício.
- Média de **100% dos salários** desde 07/1994 (EC 103) ou dos **80% maiores** (regra anterior).
- **Fator previdenciário** com a **tábua de mortalidade do IBGE** (ambos os sexos) vigente na data de início, com +5 anos para mulheres.
- Coeficiente de **60% + 2% por ano** acima de 20 anos (homens) ou 15 anos (mulheres).
- **Projeção**: marcando "vou continuar contribuindo", simula o futuro com o valor que você informar.

## Ainda não calcula (contribuições bem-vindas!)

- [ ] Importar o **PDF do CNIS** direto (em desenvolvimento)
- [ ] Atividade especial (insalubridade/periculosidade) e conversão de tempo especial
- [ ] Professor, pessoa com deficiência, tempo rural
- [ ] Descarte de contribuições que reduzem a média (art. 26, §6º)
- [ ] Tábuas do IBGE anteriores a 2024 (para o fator previdenciário do direito adquirido)

## Rodar localmente

```bash
npm install
npm run dev          # abre em http://localhost:5173
npm test             # testes do motor de cálculo
npm run update-data  # atualiza INPC e salário mínimo direto do Banco Central
```

O motor de cálculo (`src/engine/`) é TypeScript puro, sem dependências, e pode ser usado em outros projetos.

## Fontes oficiais dos dados

- INPC e salário mínimo: [Banco Central — SGS](https://www3.bcb.gov.br/sgspub/) (séries 188 e 1619)
- Teto do RGPS: portarias interministeriais MPS/MF (2026: R$ 8.475,55, Portaria Interministerial nº 13/2026)
- Expectativa de sobrevida: [IBGE — Tábuas Completas de Mortalidade](https://www.ibge.gov.br/estatisticas/sociais/populacao/9126-tabuas-de-mortalidade.html) 2024 e 2025

## ⚠️ Aviso

Isto é um **simulador**, não um parecer jurídico. O resultado depende dos dados informados e de regras que têm exceções. Antes de pedir a aposentadoria, confira no Meu INSS ou com um advogado ou advogada previdenciária. Encontrou um erro de cálculo? [Abra uma issue](https://github.com/robindns/calculadora-aposentadoria/issues) com o caso, sem dados pessoais.

MIT © Robin Sartorio
