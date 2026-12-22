'use client'

import { useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/forms/form-field'
import { FormSection } from '@/components/forms/form-section'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { formatCep, lookupCep, UFS } from '@/lib/br/cep'
import { formatCnpj, formatDocument } from '@/lib/br/cnpj'
import { formatCpf } from '@/lib/br/cpf'
import { MARITAL_STATUS } from '@/lib/labels'
import { formatPhone, maskPhone } from '@/lib/br/phone'
import { BANK_ACCOUNT_TYPES, PERSON_TYPES, PIX_KEY_TYPES, companySettingsSchema, type CompanySettingsData, type CompanySettingsInput } from '@/schemas/company'
import { updateCompanySettingsAction } from '@/modules/settings/actions'
import type { Database } from '@/types/database'

type Settings = Database['public']['Tables']['company_settings']['Row']

const pct = (n: number) => n.toFixed(2).replace('.', ',')

function toFormValues(s: Settings): CompanySettingsInput {
  return {
    person_type: s.person_type === 'pf' ? 'pf' : 'pj',
    legal_name: s.legal_name ?? '',
    trade_name: s.trade_name ?? '',
    cnpj: s.cnpj ? formatCnpj(s.cnpj) : '',
    cpf: s.cpf ? formatCpf(s.cpf) : '',
    rg: s.rg ?? '',
    rg_issuer: s.rg_issuer ?? '',
    nationality: s.nationality ?? '',
    marital_status: s.marital_status ?? '',
    profession: s.profession ?? '',
    legal_rep_name: s.legal_rep_name ?? '',
    legal_rep_cpf: s.legal_rep_cpf ? formatCpf(s.legal_rep_cpf) : '',
    state_registration: s.state_registration ?? '',
    municipal_registration: s.municipal_registration ?? '',
    email: s.email ?? '',
    phone: formatPhone(s.phone),
    whatsapp: formatPhone(s.whatsapp),
    website: s.website ?? '',
    address_zip: formatCep(s.address_zip),
    address_street: s.address_street ?? '',
    address_number: s.address_number ?? '',
    address_complement: s.address_complement ?? '',
    address_district: s.address_district ?? '',
    address_city: s.address_city ?? '',
    address_state: s.address_state ?? '',
    bank_name: s.bank_name ?? '',
    bank_code: s.bank_code ?? '',
    bank_agency: s.bank_agency ?? '',
    bank_account: s.bank_account ?? '',
    bank_account_type: s.bank_account_type ?? '',
    bank_holder_name: s.bank_holder_name ?? '',
    bank_holder_document: s.bank_holder_document ? formatDocument(s.bank_holder_document) : '',
    pix_key_type: s.pix_key_type ?? '',
    pix_key: s.pix_key ?? '',
    late_fee_percent: pct(Number(s.late_fee_percent)),
    monthly_interest_percent: pct(Number(s.monthly_interest_percent)),
    grace_days: String(s.grace_days),
    expiry_alert_days: String(s.expiry_alert_days),
    contract_jurisdiction: s.contract_jurisdiction ?? '',
  }
}

export function CompanyForm({ settings }: { settings: Settings }) {
  const [pending, startTransition] = useTransition()
  const form = useForm<CompanySettingsInput, unknown, CompanySettingsData>({
    resolver: zodResolver(companySettingsSchema),
    defaultValues: toFormValues(settings),
    mode: 'onBlur',
  })
  const { register, control, formState: { errors, isDirty } } = form
  const err = (k: keyof CompanySettingsInput) => errors[k]?.message
  const personType = useWatch({ control, name: 'person_type' })
  const pf = personType === 'pf'

  async function fillAddress(cep: string) {
    const address = await lookupCep(cep)
    if (!address) return
    const opts = { shouldDirty: true, shouldValidate: true }
    if (address.street) form.setValue('address_street', address.street, opts)
    if (address.district) form.setValue('address_district', address.district, opts)
    if (address.city) form.setValue('address_city', address.city, opts)
    if (address.state) form.setValue('address_state', address.state, opts)
    form.setFocus('address_number')
  }

  // Envia os valores digitados; o servidor valida e normaliza com o mesmo schema.
  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const values = form.getValues()
      const result = await updateCompanySettingsAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      form.reset(values)
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormSection title="Identificação" description="Quem aluga os veículos (a LOCADORA nos contratos): empresa com CNPJ ou pessoa física com CPF.">
        <FormField id="person_type" label="Tipo de locador" required error={err('person_type')} className="sm:col-span-2">
          <NativeSelect {...register('person_type')}>
            {Object.entries(PERSON_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="legal_name" label={pf ? 'Nome completo' : 'Razão social'} required error={err('legal_name')} className="sm:col-span-2">
          <Input autoComplete={pf ? 'name' : 'organization'} {...register('legal_name')} />
        </FormField>
        <FormField id="trade_name" label="Nome fantasia" error={err('trade_name')} hint={pf ? 'Opcional: nome usado no sistema e nos recibos.' : undefined}>
          <Input {...register('trade_name')} />
        </FormField>
        {pf ? (
          <>
            <FormField id="cpf" label="CPF" required error={err('cpf')}>
              <MaskedInput mask={formatCpf} inputMode="numeric" placeholder="000.000.000-00" {...register('cpf')} />
            </FormField>
            <FormField id="rg" label="RG" error={err('rg')}>
              <Input {...register('rg')} />
            </FormField>
            <FormField id="rg_issuer" label="Órgão emissor do RG" error={err('rg_issuer')} hint="Ex.: SSP/SP">
              <Input autoCapitalize="characters" {...register('rg_issuer')} />
            </FormField>
            <FormField id="nationality" label="Nacionalidade" error={err('nationality')} hint="Ex.: brasileiro(a)">
              <Input {...register('nationality')} />
            </FormField>
            <FormField id="marital_status" label="Estado civil" error={err('marital_status')}>
              <NativeSelect {...register('marital_status')}>
                <option value="">Não informado</option>
                {Object.entries(MARITAL_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </NativeSelect>
            </FormField>
            <FormField id="profession" label="Profissão" error={err('profession')}>
              <Input {...register('profession')} />
            </FormField>
          </>
        ) : (
          <>
            <FormField id="cnpj" label="CNPJ" required error={err('cnpj')} hint="Aceita o formato alfanumérico.">
              <MaskedInput mask={formatCnpj} autoCapitalize="characters" placeholder="00.000.000/0000-00" {...register('cnpj')} />
            </FormField>
            <FormField id="state_registration" label="Inscrição estadual" error={err('state_registration')}>
              <Input {...register('state_registration')} />
            </FormField>
            <FormField id="municipal_registration" label="Inscrição municipal" error={err('municipal_registration')}>
              <Input {...register('municipal_registration')} />
            </FormField>
            <FormField id="legal_rep_name" label="Representante legal" error={err('legal_rep_name')} hint="Nome completo de quem assina pela empresa. Necessário para emitir contratos.">
              <Input autoComplete="name" {...register('legal_rep_name')} />
            </FormField>
            <FormField id="legal_rep_cpf" label="CPF do representante legal" error={err('legal_rep_cpf')}>
              <MaskedInput mask={formatCpf} inputMode="numeric" placeholder="000.000.000-00" {...register('legal_rep_cpf')} />
            </FormField>
          </>
        )}
      </FormSection>

      <FormSection title="Contato">
        <FormField id="email" label="E-mail" error={err('email')}>
          <Input type="email" inputMode="email" autoCapitalize="none" {...register('email')} />
        </FormField>
        <FormField id="phone" label="Telefone" error={err('phone')}>
          <MaskedInput mask={maskPhone} type="tel" inputMode="tel" placeholder="(00) 00000-0000" {...register('phone')} />
        </FormField>
        <FormField id="whatsapp" label="WhatsApp" error={err('whatsapp')}>
          <MaskedInput mask={maskPhone} type="tel" inputMode="tel" placeholder="(00) 00000-0000" {...register('whatsapp')} />
        </FormField>
        <FormField id="website" label="Site" error={err('website')}>
          <Input inputMode="url" autoCapitalize="none" {...register('website')} />
        </FormField>
      </FormSection>

      <FormSection title="Endereço" description="Digite o CEP para preencher o endereço automaticamente.">
        <FormField id="address_zip" label="CEP" error={err('address_zip')}>
          <MaskedInput
            mask={formatCep}
            inputMode="numeric"
            placeholder="00000-000"
            {...register('address_zip', {
              onChange: (e) => {
                if (e.target.value.replace(/\D/g, '').length === 8) void fillAddress(e.target.value)
              },
            })}
          />
        </FormField>
        <FormField id="address_street" label="Logradouro" error={err('address_street')}>
          <Input {...register('address_street')} />
        </FormField>
        <FormField id="address_number" label="Número" error={err('address_number')}>
          <Input {...register('address_number')} />
        </FormField>
        <FormField id="address_complement" label="Complemento" error={err('address_complement')}>
          <Input {...register('address_complement')} />
        </FormField>
        <FormField id="address_district" label="Bairro" error={err('address_district')}>
          <Input {...register('address_district')} />
        </FormField>
        <FormField id="address_city" label="Cidade" error={err('address_city')}>
          <Input {...register('address_city')} />
        </FormField>
        <FormField id="address_state" label="UF" error={err('address_state')}>
          <NativeSelect {...register('address_state')}>
            <option value="">Selecione</option>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>{uf}</option>
            ))}
          </NativeSelect>
        </FormField>
      </FormSection>

      <FormSection title="Recebimentos" description="Exibidos em recibos e cobranças enviadas aos motoristas.">
        <FormField id="pix_key_type" label="Tipo de chave Pix" error={err('pix_key_type')}>
          <NativeSelect {...register('pix_key_type')}>
            <option value="">Sem Pix</option>
            {Object.entries(PIX_KEY_TYPES).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="pix_key" label="Chave Pix" error={err('pix_key')}>
          <Input autoCapitalize="none" {...register('pix_key')} />
        </FormField>
        <FormField id="bank_name" label="Banco" error={err('bank_name')}>
          <Input {...register('bank_name')} />
        </FormField>
        <FormField id="bank_code" label="Código do banco" error={err('bank_code')}>
          <Input inputMode="numeric" maxLength={3} placeholder="000" {...register('bank_code')} />
        </FormField>
        <FormField id="bank_agency" label="Agência" error={err('bank_agency')}>
          <Input inputMode="numeric" {...register('bank_agency')} />
        </FormField>
        <FormField id="bank_account" label="Conta" error={err('bank_account')}>
          <Input inputMode="numeric" {...register('bank_account')} />
        </FormField>
        <FormField id="bank_account_type" label="Tipo de conta" error={err('bank_account_type')}>
          <NativeSelect {...register('bank_account_type')}>
            <option value="">Selecione</option>
            {Object.entries(BANK_ACCOUNT_TYPES).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="bank_holder_name" label="Titular" error={err('bank_holder_name')}>
          <Input {...register('bank_holder_name')} />
        </FormField>
        <FormField id="bank_holder_document" label="CPF/CNPJ do titular" error={err('bank_holder_document')}>
          <MaskedInput mask={formatDocument} autoCapitalize="characters" {...register('bank_holder_document')} />
        </FormField>
      </FormSection>

      <FormSection
        title="Cobrança e contratos"
        description="Padrões aplicados às novas locações quando o contrato prever encargos por atraso."
      >
        <FormField id="late_fee_percent" label="Multa por atraso (%)" error={err('late_fee_percent')}>
          <Input inputMode="decimal" {...register('late_fee_percent')} />
        </FormField>
        <FormField id="monthly_interest_percent" label="Juros de mora ao mês (%)" error={err('monthly_interest_percent')}>
          <Input inputMode="decimal" {...register('monthly_interest_percent')} />
        </FormField>
        <FormField id="grace_days" label="Tolerância (dias)" error={err('grace_days')}>
          <Input inputMode="numeric" {...register('grace_days')} />
        </FormField>
        <FormField id="contract_jurisdiction" label="Foro dos contratos" hint="Ex.: Comarca de São Paulo/SP" error={err('contract_jurisdiction')}>
          <Input {...register('contract_jurisdiction')} />
        </FormField>
      </FormSection>

      <FormSection title="Alertas" description="Quando avisar sobre CNH, licenciamento, IPVA e seguro perto do vencimento.">
        <FormField id="expiry_alert_days" label="Antecedência dos alertas (dias)" hint="De 1 a 120 dias." error={err('expiry_alert_days')}>
          <Input inputMode="numeric" {...register('expiry_alert_days')} />
        </FormField>
      </FormSection>

      {/* Com alterações pendentes, o botão fica fixo acima da navegação inferior. */}
      <div
        className={
          isDirty
            ? 'sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 -mx-1 flex justify-end rounded-xl bg-vetta-navy/95 p-1 backdrop-blur lg:bottom-4'
            : 'flex justify-end'
        }
      >
        <SubmitButton pending={pending} size="lg" disabled={!isDirty} className="w-full shadow-card sm:w-auto">
          {isDirty ? 'Salvar alterações' : 'Nenhuma alteração'}
        </SubmitButton>
      </div>
    </form>
  )
}
