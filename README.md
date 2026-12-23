# Rodatrampo — Toda roda no controle.

Controle de frotas de **carros, motos e utilitários** alugados a motoristas de aplicativo e
entregadores (Uber, 99, iFood, Lalamove…): frota classificada por tipo de veículo, motoristas,
locações, cobranças, manutenção, contratos, vistorias, mensagens e simulações de compra.
Mobile first e instalável como PWA. Domínio: **rodatrampo.com**.

Sistema desenvolvido pela **Vetta Locações** (CNPJ 41.221.432/0001-00), que detém todos os
direitos autorais. Identidade visual em [docs/marca/README.md](docs/marca/README.md).

> Status: **Fases 1 a 7 concluídas.** Veja o plano em [docs/fases.md](docs/fases.md).
> Em uso: https://vetta-locacoes.yuri-yca.workers.dev (Cloudflare Workers; ver [docs/implantacao.md](docs/implantacao.md)).

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui (Radix) · React Hook Form + Zod ·
Supabase (PostgreSQL, Auth, Storage, RLS) · Vitest · Playwright · pgTAP.

## Pré-requisitos

- Node.js 24+ e pnpm 9+
- Docker Desktop (Supabase local)

## Primeiros passos (ambiente local)

```bash
pnpm install
pnpm db:start                 # sobe o Supabase local (Docker) e aplica as migrations
cp .env.example .env.local    # preencha com os valores impressos por `pnpm db:start`
pnpm db:usuarios-demo         # cria admin/gerente/operador de demonstração
pnpm dev                      # http://localhost:3000
```

Usuários de demonstração (somente local): `admin@vetta.demo`, `gerente@vetta.demo`,
`operador@vetta.demo` — senha `Vetta@Demo2026`.

Serviços locais: Studio <http://127.0.0.1:54323> · e-mails (Mailpit) <http://127.0.0.1:54324>.

## Scripts

| Script | O que faz |
| --- | --- |
| `pnpm dev` / `pnpm build` / `pnpm start` | Desenvolvimento, build e servidor de produção |
| `pnpm lint` / `pnpm typecheck` | ESLint e TypeScript |
| `pnpm test` | Testes unitários (Vitest) |
| `pnpm test:db` | Testes de RLS e regras do banco (pgTAP) |
| `pnpm test:e2e` | Testes E2E (Playwright, celular 360px e desktop) — exige `pnpm build` |
| `pnpm db:reset` | Recria o banco local e os usuários de demonstração |
| `pnpm db:demo` | Opcional, só local: locações, pagamentos, despesas e contratos de demonstração |
| `pnpm db:types` | Regenera `src/types/database.ts` a partir do banco local |
| `pnpm admin:criar -- --email x --nome "Y"` | Cria o primeiro administrador (qualquer ambiente) |
| `pnpm marca:gerar` | Regenera logotipos e ícones do PWA |
| `pnpm deploy:cloudflare` | Build e publicação no Cloudflare Workers (exige Docker e `wrangler login`) |

## Documentação

- [Arquitetura](docs/arquitetura.md) — estrutura, decisões e convenções
- [Segurança e LGPD](docs/seguranca-lgpd.md) — papéis, RLS, storage, auditoria
- [Implantação](docs/implantacao.md) — Supabase em nuvem e hospedagem
- [Marca](docs/marca/README.md) — arquivos de logotipo e tokens visuais
- [Fases](docs/fases.md) — plano e relatório de cada fase
