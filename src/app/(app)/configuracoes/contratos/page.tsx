import type { Metadata } from 'next'
import Link from 'next/link'
import { Eye, FileText, MessageCircle, PenLine, Pencil, Scale } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/lib/br/date'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { GOVBR_SIGNER_URL, GOVBR_VALIDATOR_URL, signatureStatus } from '@/lib/integrations/signature'
import { listTemplates } from '@/modules/contracts/queries'
import { CONTRACT_KINDS, CONTRACT_KIND_KEYS } from '@/modules/contracts/template'
import { NewDraftButton, RequireSignedSwitch } from '@/modules/contracts/template-controls'

export const metadata: Metadata = { title: 'Contratos e integrações' }

export default async function ContractSettingsPage() {
  await requirePermission('contracts.templates')
  const supabase = await createClient()
  const [templates, { data: settings }] = await Promise.all([
    listTemplates(),
    supabase.from('company_settings').select('require_signed_contract').eq('id', 1).single(),
  ])
  const wa = whatsappStatus()
  const sig = signatureStatus()

  return (
    <>
      <PageHeader eyebrow="Configurações" title="Contratos e integrações"
        description="Modelos do contrato de locação, regra de assinatura, WhatsApp e assinatura eletrônica." />

      <div className="grid gap-4">
        <Card><CardContent className="grid gap-4">
          <h2 className="flex items-center gap-2 text-base font-semibold"><FileText className="size-5 text-signal" /> Modelos de contrato</h2>
          <p className="flex items-start gap-2 rounded-lg bg-secondary p-3 text-xs text-muted-foreground">
            <Scale className="mt-0.5 size-4 shrink-0 text-signal" />
            Ao gerar o contrato de uma locação, a equipe escolhe o modelo: locação simples ou locação + compra. Cada tipo tem a sua versão
            em uso. Os modelos não são parecer jurídico: submeta o texto à revisão de um advogado antes do uso comercial e publique a
            versão revisada marcando a revisão.
          </p>
          {CONTRACT_KIND_KEYS.map((kind) => {
            const list = templates.filter((t) => t.kind === kind)
            const current = list.find((t) => t.is_current)
            const draft = list.find((t) => !t.published_at)
            return (
              <section key={kind} aria-labelledby={`tpl-${kind}`} className="grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id={`tpl-${kind}`} className="text-sm font-semibold text-signal">{CONTRACT_KINDS[kind].label}</h3>
                  {current && !draft && <NewDraftButton fromId={current.id} fromVersion={current.version} />}
                </div>
                {!current && <p className="text-sm text-muted-foreground">Nenhuma versão publicada: contratos deste tipo não podem ser gerados.</p>}
                <ul className="grid gap-2">
                  {list.map((t) => (
                    <li key={t.id} className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">v{t.version} · {t.name}</p>
                          {t.is_current && <StatusBadge label="Em uso" tone="positive" />}
                          {!t.published_at && <StatusBadge label="Rascunho" tone="warning" />}
                          {t.published_at && !t.is_current && <StatusBadge label="Histórico" tone="neutral" />}
                          {t.published_at && <StatusBadge label={t.legal_reviewed ? 'Revisado por advogado' : 'Revisão jurídica pendente'} tone={t.legal_reviewed ? 'info' : 'signal'} />}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {t.clauses.length} {t.layout === 'secoes' ? 'seções' : 'cláusulas'} · {t.published_at
                            ? `publicado em ${formatDateTime(t.published_at)}${t.published_by_profile ? ` por ${t.published_by_profile.full_name}` : ''}`
                            : `editado em ${formatDateTime(t.updated_at)}`}
                        </p>
                      </div>
                      <div className="flex gap-1 self-end sm:self-auto">
                        <Button asChild variant="ghost" size="sm">
                          <a href={`/configuracoes/contratos/${t.id}/previa`} target="_blank" rel="noopener"><Eye /> Prévia</a>
                        </Button>
                        <Button asChild variant={t.published_at ? 'ghost' : 'default'} size="sm">
                          <Link href={`/configuracoes/contratos/${t.id}`}>{t.published_at ? <><FileText /> Ver</> : <><Pencil /> Editar</>}</Link>
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </CardContent></Card>

        <Card><CardContent className="grid gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold"><PenLine className="size-5 text-signal" /> Assinatura eletrônica</h2>
          <div className="flex items-start justify-between gap-4">
            <div>
              <Label htmlFor="require-signed" className="font-medium">Exigir contrato assinado para ativar a locação</Label>
              <p className="text-sm text-muted-foreground">Quando ligado, o veículo só pode ser entregue (ativação) depois do registro do PDF assinado.</p>
            </div>
            <RequireSignedSwitch value={Boolean(settings?.require_signed_contract)} />
          </div>
          <div className="grid gap-1 rounded-lg bg-secondary/60 p-3 text-sm">
            <p className="font-medium">{sig.label}</p>
            <p className="text-muted-foreground">
              O motorista assina em <a href={GOVBR_SIGNER_URL} target="_blank" rel="noopener noreferrer" className="text-signal underline underline-offset-4">assinador.iti.br</a> (conta
              gov.br prata ou ouro) e devolve o PDF; a equipe confere em <a href={GOVBR_VALIDATOR_URL} target="_blank" rel="noopener noreferrer" className="text-signal underline underline-offset-4">validar.iti.gov.br</a> e
              registra o arquivo. O sistema nunca pede nem guarda a senha gov.br.
            </p>
            <p className="text-xs text-muted-foreground">
              Integração direta com a API de assinatura do gov.br (OAuth 2.0): não configurada. Requer credenciamento da empresa junto ao ITI.
            </p>
          </div>
        </CardContent></Card>

        <Card><CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold"><MessageCircle className="size-5 text-signal" /> WhatsApp</h2>
            <StatusBadge label={wa.configured ? 'Configurado' : 'Não configurado'} tone={wa.configured ? 'positive' : 'neutral'} />
          </div>
          {wa.configured ? (
            <p className="text-sm text-muted-foreground">
              {wa.label}. {wa.usesTemplate
                ? 'Envio por modelo de mensagem aprovado: o contrato pode ser enviado a qualquer momento.'
                : 'Sem modelo aprovado: o documento só é entregue se o motorista conversou com a empresa nas últimas 24 horas. Configure WHATSAPP_CONTRACT_TEMPLATE para enviar a qualquer momento.'}
            </p>
          ) : (
            <div className="grid gap-1 text-sm text-muted-foreground">
              <p>O envio automático fica desativado — nada é simulado. Enquanto isso, a equipe pode enviar pelo celular e registrar a entrega manual.</p>
              <p>Variáveis ausentes no servidor: <span className="font-mono text-foreground">{wa.missing.join(', ')}</span>. Veja o passo a passo em docs/implantacao.md.</p>
            </div>
          )}
        </CardContent></Card>
      </div>
    </>
  )
}
