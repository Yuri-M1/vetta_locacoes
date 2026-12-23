<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Projeto Rodatrampo (desenvolvido pela Vetta Locações)

- Idioma do produto: pt-BR (moeda BRL, datas DD/MM/AAAA, fuso America/Sao_Paulo).
- Leia `docs/arquitetura.md` e `docs/seguranca-lgpd.md` antes de criar módulos.
- Toda tabela nova: RLS + políticas com `private.is_staff()` / `private.has_role(...)`,
  trigger de `updated_at` e, se relevante, `private.audit_row_change()`. Escreva testes pgTAP.
- Depois de mudar o banco: `pnpm db:types`. Datas de negócio com `private.today_br()`.
- Cálculos financeiros oficiais ficam no PostgreSQL, nunca só no frontend.
- Verificação completa: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm build && pnpm test:e2e`.
