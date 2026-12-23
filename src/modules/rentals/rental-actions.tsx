'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Ban, CalendarPlus, Car, ChevronDown, FilePenLine, Flag, Loader2, Pause, Pencil, Play, Power } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ActionDialog as SimpleDialog, DialogField as Field } from '@/components/common/action-dialog'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { formatBRL, maskMoneyInput, toMoneyInput } from '@/lib/br/money'
import { formatDate } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { BILLING_PERIODS, RETURN_VEHICLE_STATUS, VEHICLE_STATUS } from '@/lib/labels'
import {
  activateRentalAction, amendRentalAction, cancelRentalAction, changeVehicleAction, closePreviewAction, closeRentalAction,
  renewRentalAction, resumeRentalAction, suspendRentalAction, type ClosePreview,
} from './actions'

type Kind = 'activate' | 'close' | 'change' | 'suspend' | 'renew' | 'amend' | 'cancel'

export type RentalActionsProps = {
  rental: {
    id: string
    status: string
    start_date: string
    expected_end_date: string
    billing_period: 'semanal' | 'mensal'
    rent_amount: number
    fee_amount: number
    discount_amount: number
  }
  today: string
  vehicleOdometer: number
  segment: { start_date: string; odometer_start: number } | null
  amendStarts: string[]
  availableVehicles: { id: string; brand: string; model: string; plate: string; odometer_km: number }[]
  canAmend: boolean
  /** Situação do contrato (null = sem contrato) e exigência de assinatura antes da entrega. */
  contract?: { status: string | null; requireSigned: boolean }
  /** Vistorias do veículo atual (km da concluída, se houver). Só orienta: a vistoria não é obrigatória. */
  inspections?: { delivery: InspectionHint; ret: InspectionHint }
}

type InspectionHint = { status: 'rascunho' | 'concluida'; odometer: number | null } | null

function InspectionNotice({ hint, kind }: { hint: InspectionHint | undefined; kind: 'entrega' | 'devolução' }) {
  if (hint?.status === 'concluida') {
    return <p className="rounded-lg bg-positive/10 p-3 text-sm text-positive">Vistoria de {kind} concluída{hint.odometer !== null ? ` com ${hint.odometer.toLocaleString('pt-BR')} km` : ''}.</p>
  }
  return (
    <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
      {hint?.status === 'rascunho' ? `A vistoria de ${kind} está em andamento. Recomenda-se concluí-la antes.` : `Recomenda-se fazer a vistoria de ${kind} (aba Vistorias) antes de confirmar.`}
    </p>
  )
}

export function RentalActions(props: RentalActionsProps) {
  const { rental, canAmend } = props
  const [open, setOpen] = useState<Kind | null>(null)
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const pre = ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado'].includes(rental.status)
  const running = rental.status === 'ativa' || rental.status === 'suspensa'

  function resume() {
    startTransition(async () => {
      const r = await resumeRentalAction(rental.id)
      if (r.ok) {
        toast.success(r.message)
        router.refresh()
      } else toast.error(r.error)
    })
  }

  if (!pre && !running) return null

  const more: { kind: Kind | 'resume'; label: string; icon: typeof Car }[] = running
    ? [
        { kind: 'change', label: 'Trocar veículo', icon: Car },
        rental.status === 'ativa' ? { kind: 'suspend', label: 'Suspender', icon: Pause } : { kind: 'resume', label: 'Retomar', icon: Play },
        ...(canAmend
          ? [
              { kind: 'renew' as const, label: 'Renovar', icon: CalendarPlus },
              { kind: 'amend' as const, label: 'Aditamento', icon: FilePenLine },
              { kind: 'cancel' as const, label: 'Cancelar locação', icon: Ban },
            ]
          : []),
      ]
    : [{ kind: 'cancel', label: 'Cancelar', icon: Ban }]

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
        {pre && (
          <>
            <Button onClick={() => setOpen('activate')}><Power /> Ativar</Button>
            <Button asChild variant="outline"><Link href={`/locacoes/${rental.id}/editar`}><Pencil /> Editar</Link></Button>
          </>
        )}
        {running && <Button onClick={() => setOpen('close')}><Flag /> Encerrar</Button>}
        {running && canAmend && <Button asChild variant="outline"><Link href={`/locacoes/${rental.id}/editar`}><Pencil /> Editar</Link></Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" disabled={pending} className={pre || (running && canAmend) ? 'col-span-2 sm:col-span-1' : ''}>
              {pending ? <Loader2 className="animate-spin" /> : null} Mais ações <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {more.map(({ kind, label, icon: Icon }) => (
              <DropdownMenuItem key={kind} onSelect={() => (kind === 'resume' ? resume() : setOpen(kind))} className="min-h-11">
                <Icon /> {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {open === 'activate' && <ActivateDialog {...props} onClose={() => setOpen(null)} />}
      {open === 'close' && <CloseDialog {...props} onClose={() => setOpen(null)} />}
      {open === 'change' && <ChangeVehicleDialog {...props} onClose={() => setOpen(null)} />}
      {open === 'suspend' && (
        <SimpleDialog title="Suspender locação" description="A suspensão não altera as cobranças nem a situação do veículo." submitLabel="Suspender"
          onClose={() => setOpen(null)} action={(fd) => suspendRentalAction(rental.id, { reason: fd.get('reason') ?? '' })}>
          <Field name="reason" label="Motivo" required><Textarea id="reason" name="reason" rows={2} required /></Field>
        </SimpleDialog>
      )}
      {open === 'renew' && <RenewDialog {...props} onClose={() => setOpen(null)} />}
      {open === 'amend' && <AmendDialog {...props} onClose={() => setOpen(null)} />}
      {open === 'cancel' && (
        <SimpleDialog title="Cancelar locação"
          description={running ? 'Cancela as parcelas em aberto e devolve o veículo. Use apenas se a locação não deveria existir; para devoluções, encerre.' : 'A locação deixa de reservar o motorista e o veículo.'}
          submitLabel="Cancelar locação" destructive onClose={() => setOpen(null)}
          action={(fd) => cancelRentalAction(rental.id, { reason: fd.get('reason') ?? '', vehicle_status: fd.get('vehicle_status') ?? 'disponivel' })}>
          <Field name="reason" label="Motivo" required><Textarea id="reason" name="reason" rows={2} required /></Field>
          {running ? <ReturnStatusField /> : <input type="hidden" name="vehicle_status" value="disponivel" />}
        </SimpleDialog>
      )}
    </>
  )
}

// --- Infraestrutura dos diálogos ----------------------------------------------------

function ReturnStatusField({ name = 'vehicle_status', label = 'Situação do veículo devolvido' }: { name?: string; label?: string }) {
  return (
    <Field name={name} label={label} required>
      <NativeSelect id={name} name={name} defaultValue="disponivel">
        {RETURN_VEHICLE_STATUS.map((s) => <option key={s} value={s}>{VEHICLE_STATUS[s].label}</option>)}
      </NativeSelect>
    </Field>
  )
}

// --- Diálogos específicos ------------------------------------------------------------

function ActivateDialog({ rental, vehicleOdometer, contract, inspections, onClose }: RentalActionsProps & { onClose: () => void }) {
  const unsigned = contract && contract.status !== 'assinado'
  const inspected = inspections?.delivery?.status === 'concluida' ? inspections.delivery.odometer : null
  return (
    <SimpleDialog title="Ativar locação" onClose={onClose} submitLabel="Ativar e gerar parcelas"
      description="Confirma a entrega do veículo: ele passa a constar como locado e as parcelas são geradas."
      action={(fd) => activateRentalAction(rental.id, { odometer_start: fd.get('odometer_start') ?? '' })}>
      {unsigned && (
        <p role="alert" className={`rounded-lg p-3 text-sm ${contract.requireSigned ? 'bg-negative/10 text-negative' : 'bg-warning/10 text-warning'}`}>
          {contract.requireSigned
            ? 'A empresa exige contrato assinado antes da entrega. Registre o PDF assinado na aba Contrato para ativar.'
            : contract.status ? 'O contrato desta locação ainda não foi assinado. Recomenda-se ativar só depois da assinatura.' : 'Esta locação ainda não tem contrato gerado.'}
        </p>
      )}
      {inspections && <InspectionNotice hint={inspections.delivery} kind="entrega" />}
      <Field name="odometer_start" label="Km na entrega" required hint={`Km cadastrada do veículo: ${vehicleOdometer.toLocaleString('pt-BR')}.`}>
        <Input id="odometer_start" name="odometer_start" inputMode="numeric" defaultValue={String(inspected ?? vehicleOdometer)} required />
      </Field>
    </SimpleDialog>
  )
}

function CloseDialog({ rental, today, segment, inspections, onClose }: RentalActionsProps & { onClose: () => void }) {
  const [endDate, setEndDate] = useState(today < rental.expected_end_date ? today : rental.expected_end_date)
  const inspectedKm = inspections?.ret?.status === 'concluida' ? inspections.ret.odometer : null
  const [km, setKm] = useState(inspectedKm !== null ? String(inspectedKm) : '')
  const [preview, setPreview] = useState<ClosePreview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const r = await closePreviewAction(rental.id, endDate, km)
      if (cancelled) return
      if (r.ok) {
        setPreview(r.data ?? null)
        setPreviewError(null)
      } else {
        setPreview(null)
        setPreviewError(r.error)
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [rental.id, endDate, km])

  return (
    <SimpleDialog title="Encerrar locação" onClose={onClose} submitLabel="Encerrar locação"
      description="Registra a devolução do veículo e ajusta as parcelas ao período efetivamente usado."
      action={(fd) => closeRentalAction(rental.id, {
        end_date: fd.get('end_date') ?? '', odometer_end: fd.get('odometer_end') ?? '',
        vehicle_status: fd.get('vehicle_status') ?? '', notes: fd.get('notes') ?? '',
      })}
      extra={
        <div className="grid gap-1 rounded-lg border border-border p-3 text-sm" aria-live="polite">
          <p className="font-semibold text-signal">Efeito nas cobranças</p>
          {previewError && <p className="text-muted-foreground">{previewError}</p>}
          {preview && (
            <>
              {preview.extends && <p>Devolução após o término previsto: os dias a mais serão cobrados.</p>}
              {preview.partial_installment && !preview.partial_paid && (
                <p>Parcela {preview.partial_installment}: {formatBRL(preview.partial_old_amount)} → <strong>{formatBRL(preview.partial_new_amount)}</strong> (proporcional).</p>
              )}
              {preview.partial_installment && preview.partial_paid && (
                <p>A parcela {preview.partial_installment} já tem pagamento; eventual crédito é tratado no financeiro.</p>
              )}
              <p>{preview.canceled_count > 0 ? `${preview.canceled_count} parcela(s) futura(s) cancelada(s) (${formatBRL(preview.canceled_amount)}).` : 'Nenhuma parcela futura a cancelar.'}</p>
              {km && <p>Km rodados: {preview.km_driven.toLocaleString('pt-BR')}{preview.km_allowed !== null && ` · franquia ${preview.km_allowed.toLocaleString('pt-BR')}`}.</p>}
              {preview.excess_amount > 0 && <p>Km excedente: {preview.km_excess.toLocaleString('pt-BR')} km → <strong>{formatBRL(preview.excess_amount)}</strong>.</p>}
            </>
          )}
        </div>
      }>
      {inspections && <InspectionNotice hint={inspections.ret} kind="devolução" />}
      <div className="grid grid-cols-2 gap-3">
        <Field name="end_date" label="Data da devolução" required>
          <Input id="end_date" name="end_date" type="date" value={endDate} min={segment?.start_date} max={today} onChange={(e) => setEndDate(e.target.value)} required />
        </Field>
        <Field name="odometer_end" label="Km na devolução" required>
          <Input id="odometer_end" name="odometer_end" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)}
            placeholder={segment ? `≥ ${segment.odometer_start.toLocaleString('pt-BR')}` : ''} required />
        </Field>
      </div>
      <ReturnStatusField />
      <Field name="notes" label="Observações"><Textarea id="notes" name="notes" rows={2} /></Field>
    </SimpleDialog>
  )
}

function ChangeVehicleDialog({ rental, today, segment, availableVehicles, onClose }: RentalActionsProps & { onClose: () => void }) {
  const [vehicleId, setVehicleId] = useState('')
  const selected = availableVehicles.find((v) => v.id === vehicleId)
  return (
    <SimpleDialog title="Trocar veículo" onClose={onClose} submitLabel="Confirmar troca"
      description="A locação continua com as mesmas condições; o veículo atual é devolvido e o novo passa a constar como locado."
      action={(fd) => changeVehicleAction(rental.id, {
        new_vehicle_id: fd.get('new_vehicle_id') ?? '', change_date: fd.get('change_date') ?? '',
        odometer_old_end: fd.get('odometer_old_end') ?? '', odometer_new_start: fd.get('odometer_new_start') ?? '',
        old_vehicle_status: fd.get('old_vehicle_status') ?? '', notes: fd.get('notes') ?? '',
      })}>
      <Field name="new_vehicle_id" label="Novo veículo" required hint={availableVehicles.length === 0 ? 'Nenhum veículo disponível.' : undefined}>
        <NativeSelect id="new_vehicle_id" name="new_vehicle_id" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
          <option value="">Selecione</option>
          {availableVehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} · {formatPlate(v.plate)}</option>)}
        </NativeSelect>
      </Field>
      <Field name="change_date" label="Data da troca" required>
        <Input id="change_date" name="change_date" type="date" defaultValue={today} min={segment?.start_date} max={today} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field name="odometer_old_end" label="Km do veículo devolvido" required>
          <Input id="odometer_old_end" name="odometer_old_end" inputMode="numeric" placeholder={segment ? `≥ ${segment.odometer_start.toLocaleString('pt-BR')}` : ''} required />
        </Field>
        <Field name="odometer_new_start" label="Km do novo veículo" required>
          <Input id="odometer_new_start" name="odometer_new_start" inputMode="numeric" key={vehicleId} defaultValue={selected ? String(selected.odometer_km) : ''} required />
        </Field>
      </div>
      <ReturnStatusField name="old_vehicle_status" />
      <Field name="notes" label="Motivo / observações"><Textarea id="notes" name="notes" rows={2} /></Field>
    </SimpleDialog>
  )
}

function RenewDialog({ rental, onClose }: RentalActionsProps & { onClose: () => void }) {
  return (
    <SimpleDialog title="Renovar locação" onClose={onClose} submitLabel="Renovar"
      description={`Término atual: ${formatDate(rental.expected_end_date)}. As parcelas do novo período são geradas com as condições vigentes.`}
      action={(fd) => renewRentalAction(rental.id, { new_end: fd.get('new_end') ?? '', notes: fd.get('notes') ?? '' })}>
      <Field name="new_end" label="Novo término" required>
        <Input id="new_end" name="new_end" type="date" min={rental.expected_end_date} required />
      </Field>
      <Field name="notes" label="Observações"><Textarea id="notes" name="notes" rows={2} /></Field>
    </SimpleDialog>
  )
}

function AmendDialog({ rental, amendStarts, onClose }: RentalActionsProps & { onClose: () => void }) {
  return (
    <SimpleDialog title="Aditamento" onClose={onClose} submitLabel="Registrar aditamento"
      description="Novas condições valem a partir do início de uma parcela ainda não paga. As parcelas seguintes são refeitas."
      action={(fd) => amendRentalAction(rental.id, {
        effective: fd.get('effective') ?? '', billing_period: fd.get('billing_period') ?? '', rent_amount: fd.get('rent_amount') ?? '',
        fee_amount: fd.get('fee_amount') ?? '', discount_amount: fd.get('discount_amount') ?? '', notes: fd.get('notes') ?? '',
      })}>
      <Field name="effective" label="Vale a partir de" required hint={amendStarts.length === 0 ? 'Não há parcelas em aberto para aditar.' : undefined}>
        <NativeSelect id="effective" name="effective" required>
          {amendStarts.map((d) => <option key={d} value={d}>{formatDate(d)}</option>)}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field name="billing_period" label="Periodicidade" required>
          <NativeSelect id="billing_period" name="billing_period" defaultValue={rental.billing_period}>
            {Object.entries(BILLING_PERIODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </Field>
        <Field name="rent_amount" label="Aluguel (R$)" required>
          <MaskedInput mask={maskMoneyInput} id="rent_amount" name="rent_amount" inputMode="decimal" defaultValue={toMoneyInput(rental.rent_amount)} required />
        </Field>
        <Field name="fee_amount" label="Taxas (R$)">
          <MaskedInput mask={maskMoneyInput} id="fee_amount" name="fee_amount" inputMode="decimal" defaultValue={Number(rental.fee_amount) ? toMoneyInput(rental.fee_amount) : ''} />
        </Field>
        <Field name="discount_amount" label="Desconto (R$)">
          <MaskedInput mask={maskMoneyInput} id="discount_amount" name="discount_amount" inputMode="decimal" defaultValue={Number(rental.discount_amount) ? toMoneyInput(rental.discount_amount) : ''} />
        </Field>
      </div>
      <Field name="notes" label="Descrição do aditamento" required><Textarea id="notes" name="notes" rows={2} required /></Field>
    </SimpleDialog>
  )
}
