# Marca Vetta

Referência oficial: [identidade-visual.png](identidade-visual.png).

## Arquivos

| Arquivo | Uso |
| --- | --- |
| `public/brand/vetta-logo-escuro.svg` | Logo horizontal sobre fundo marinho (app) |
| `public/brand/vetta-logo-claro.svg` | Logo horizontal sobre fundo branco (PDFs, documentos) |
| `public/brand/vetta-logo-documento.png` | PNG do logo claro, usado nos PDFs gerados pelo servidor (pdfkit não desenha SVG) |
| `public/brand/vetta-simbolo.svg` | Símbolo "V" isolado |
| `public/icons/*`, `src/app/icon.svg`, `src/app/apple-icon.png` | Ícones do PWA / favicon |

> **Pendente:** não havia arquivo vetorial oficial no projeto. Os SVGs acima são uma
> reconstrução vetorial fiel, medida sobre o quadro de identidade (`scripts/gerar-marca.mjs`).
> Quando a Vetta fornecer o arquivo original (SVG/AI/PDF), substitua os arquivos de
> `public/brand/` mantendo os nomes e rode `pnpm marca:gerar` apenas para os ícones (ou
> exporte-os do original).

## Tokens

Definidos em `src/app/globals.css` (`--vetta-*`), consumidos via Tailwind (`bg-vetta-panel`,
`text-gold`, `text-positive`…). Regra: o dourado marca hierarquia (título, número, botão),
nunca blocos grandes. Tipografia: Archivo 700 (títulos), IBM Plex Sans (texto),
IBM Plex Mono (medidas e códigos).
