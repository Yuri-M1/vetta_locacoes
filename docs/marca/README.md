# Marca Rodatrampo

**Rodatrampo — Toda roda no controle.**
Controle de frotas de carros, motos e utilitários alugados a motoristas de aplicativo e entregadores.
Domínio: `rodatrampo.com`. Sistema desenvolvido pela **Vetta Locações** (CNPJ 41.221.432/0001-00),
que detém todos os direitos autorais (aviso no menu lateral, no menu "Mais" do celular e nas telas
de acesso: `src/components/common/developer-credit.tsx`; textos em `src/lib/brand.ts`).

## Conceito

- **Nome:** *roda* (o veículo, seja carro, moto ou utilitário) + *trampo* (o trabalho de quem vive de
  aplicativo e de entregas).
- **Slogan:** "Toda roda no controle." Vale para qualquer tipo de veículo da frota e resume a promessa
  do produto: cada veículo, locação e parcela sob controle.
- **Símbolo:** uma roda de cinco raios em movimento, com três traços de velocidade. Funciona em
  tamanho de favicon e sem a palavra.
- **Logotipo:** símbolo + "rodatrampo" em minúsculas, Archivo ExtraBold, com **roda** na cor sinal e
  **trampo** na cor do texto. As letras são contornos (não dependem de fonte instalada).

## Cores

| Token (`src/app/globals.css`) | Cor | Uso |
| --- | --- | --- |
| `--rt-asphalt` | `#0E1217` | Asfalto — fundo padrão do app |
| `--rt-panel` / `--rt-panel-raised` | `#161B22` / `#1E252E` | Cartões, campos, hover |
| `--rt-line` | `#2A333E` | Linhas e bordas |
| `--rt-signal` | `#F5B82E` | Sinal — cor da marca: títulos, números, botão principal |
| `--rt-signal-light` / `--rt-signal-dark` | `#FFD27A` / `#C48A0A` | Variações; o escuro é o sinal sobre fundo claro (PDFs) |
| `--rt-white` / `--rt-muted` | `#F3F5F7` / `#939EAC` | Texto e texto secundário |

Regra: o amarelo sinal marca hierarquia, nunca blocos grandes. As cores de estado (positivo, negativo,
aviso, informação) e as cores dos gráficos (`src/components/dashboard/charts.tsx`) não mudaram com a
marca: foram validadas para daltonismo e não devem ser trocadas uma a uma.

Tipografia: Archivo 600/700 (títulos), IBM Plex Sans (texto), IBM Plex Mono (medidas e códigos).
Classes Tailwind: `bg-asphalt`, `bg-panel`, `text-signal`, `ring-signal/40`…

## Arquivos

| Arquivo | Uso |
| --- | --- |
| `public/brand/rodatrampo-logo-escuro.svg` | Logo horizontal sobre fundo escuro (app) |
| `public/brand/rodatrampo-logo-claro.svg` | Logo horizontal sobre fundo branco |
| `public/brand/rodatrampo-logo-documento.png` | PNG do logo claro, padrão dos PDFs e e-mails quando a empresa não enviou o seu (também embutido em `src/lib/pdf-logo.ts`) |
| `public/brand/rodatrampo-simbolo.svg` | Símbolo isolado |
| `public/icons/*`, `src/app/icon.svg`, `src/app/apple-icon.png` | Ícones do PWA / favicon |

Todos saem de `pnpm marca:gerar` (`scripts/gerar-marca.mjs`), que lê a fonte Archivo do cache do
build (`pnpm build` antes) ou de `MARCA_FONTE=<arquivo>`. Para mudar a marca, altere o gerador e rode
de novo; não edite os SVGs à mão.

`vetta-identidade-visual.png` é o quadro de identidade da Vetta (desenvolvedora), guardado como referência.
