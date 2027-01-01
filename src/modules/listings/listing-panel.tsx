'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Download, Loader2, Megaphone, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { createClient } from '@/lib/supabase/client'
import { applyFieldErrors } from '@/lib/forms'
import { maskMoneyInput, parseBRL } from '@/lib/br/money'
import { listingSchema, type ListingData, type ListingInput } from '@/schemas/listings'
import { requestListingPostAction, saveListingAction } from './actions'
import { AD_HEIGHT, AD_WIDTH, DEFAULT_FRAMING, drawAd, type AdFraming, type AdImage } from './ad-render'
import { adArt } from './form-values'
import { hasTerms, type CostResponsibility, type ListingAd, type ListingTerms } from './format'
import type { ListingPhoto } from './queries'

const RESPONSIBILITY_OPTIONS: { value: CostResponsibility; label: string }[] = [
  { value: 'locador', label: 'Locador (por conta da locadora)' },
  { value: 'motorista', label: 'Motorista' },
  { value: 'dividido', label: 'Dividido entre locador e motorista' },
]

type Props = {
  vehicleId: string
  ad: ListingAd
  defaults: ListingInput
  photos: ListingPhoto[]
  logoUrl: string | null
  canEdit: boolean
  hasOpenPost: boolean
}

/** Carrega uma imagem do Storage sem "contaminar" o canvas (o arquivo vem por fetch, como blob). */
async function loadImage(url: string): Promise<AdImage> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const objectUrl = URL.createObjectURL(await res.blob())
  try {
    const img = new Image()
    img.src = objectUrl
    await img.decode()
    return img
  } finally {
    // A imagem decodificada continua utilizável depois de liberar o endereço.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  }
}

function cssFont(variable: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return v || fallback
}

/** Condições digitadas (ainda não salvas) só para a prévia; o valor oficial da parcela vem do banco. */
function liveTerms(values: Partial<ListingInput>, ad: ListingAd, dirty: boolean): ListingTerms | null {
  const weekly = parseBRL(values.weekly_price ?? '')
  const deposit = values.deposit_amount ? parseBRL(values.deposit_amount) : 0
  const installments = Number(values.deposit_installments || '1')
  const m = values.maintenance_by as CostResponsibility | ''
  const i = values.insurance_by as CostResponsibility | ''
  if (!weekly || weekly <= 0 || deposit === null || deposit < 0 || !m || !i || !Number.isInteger(installments) || installments < 1) return null
  const official = !dirty && hasTerms(ad) ? ad.deposit_installment_amount : null
  return {
    weekly_price: weekly,
    deposit_amount: deposit,
    deposit_installments: deposit > 0 ? installments : 1,
    deposit_installment_amount: official ?? Math.round((deposit * 100) / installments) / 100,
    maintenance_by: m,
    insurance_by: i,
  }
}

export function ListingPanel({ vehicleId, ad, defaults, photos, logoUrl, canEdit, hasOpenPost }: Props) {
  const router = useRouter()
  const [saving, startSaving] = useTransition()
  const [requesting, setRequesting] = useState(false)
  const form = useForm<ListingInput, unknown, ListingData>({ resolver: zodResolver(listingSchema), defaultValues: defaults, mode: 'onBlur' })
  const { register, control, reset, setError, formState: { errors, isDirty } } = form
  const values = useWatch({ control })
  const err = (k: keyof ListingInput) => errors[k]?.message as string | undefined

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [photoId, setPhotoId] = useState(photos[0]?.id ?? '')
  const [framing, setFraming] = useState<AdFraming>(DEFAULT_FRAMING)
  const [photo, setPhoto] = useState<AdImage | null>(null)
  const [logo, setLogo] = useState<AdImage | null>(null)
  const [fonts, setFonts] = useState<{ display: string; body: string } | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)

  useEffect(() => { reset(defaults) }, [defaults, reset])

  // Fontes da marca (Archivo e IBM Plex Sans) carregadas antes de desenhar.
  useEffect(() => {
    const display = cssFont('--font-archivo', 'sans-serif')
    const body = cssFont('--font-plex-sans', 'sans-serif')
    Promise.all([
      document.fonts.load(`700 80px ${display}`),
      document.fonts.load(`500 40px ${body}`),
    ]).catch(() => undefined).finally(() => setFonts({ display, body }))
  }, [])

  useEffect(() => {
    let live = true
    if (!logoUrl) return
    loadImage(logoUrl).then((img) => { if (live) setLogo(img) }).catch(() => { if (live) setLogo(null) })
    return () => { live = false }
  }, [logoUrl])

  const photoUrl = photos.find((p) => p.id === photoId)?.url ?? null
  useEffect(() => {
    let live = true
    if (!photoUrl) return
    loadImage(photoUrl)
      .then((img) => { if (live) { setPhoto(img); setImageError(null) } })
      .catch(() => { if (live) { setPhoto(null); setImageError('Não foi possível carregar a foto. Recarregue a página.') } })
    return () => { live = false }
  }, [photoUrl])
  const currentPhoto = photoUrl ? photo : null

  const terms = useMemo(() => liveTerms(values, ad, isDirty), [values, ad, isDirty])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !fonts) return
    if (!terms) {
      ctx.fillStyle = '#0E1217'
      ctx.fillRect(0, 0, AD_WIDTH, AD_HEIGHT)
      ctx.fillStyle = '#AEB6C2'
      ctx.textAlign = 'center'
      ctx.font = `500 38px ${fonts.body}`
      ctx.fillText('Preencha o valor semanal, a manutenção', AD_WIDTH / 2, AD_HEIGHT / 2 - 24)
      ctx.fillText('e o seguro para ver a arte.', AD_WIDTH / 2, AD_HEIGHT / 2 + 30)
      return
    }
    drawAd(ctx, adArt(ad, terms), { photo: currentPhoto, logo, fonts }, framing)
  }, [terms, ad, currentPhoto, logo, fonts, framing])

  // A Server Action valida o texto digitado com o mesmo schema (não os valores já convertidos).
  function onSubmit() {
    const raw = form.getValues()
    startSaving(async () => {
      const r = await saveListingAction(vehicleId, raw)
      if (!r.ok) {
        applyFieldErrors(r, setError)
        toast.error(r.error)
        return
      }
      toast.success(r.message)
      reset(raw)
      router.refresh()
    })
  }

  function toJpeg(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvasRef.current?.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas vazio'))), 'image/jpeg', 0.92)
    })
  }

  async function download() {
    try {
      const blob = await toJpeg()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `anuncio-${`${ad.brand}-${ad.model}`.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')}.jpg`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch {
      toast.error('Não foi possível gerar a imagem.')
    }
  }

  async function requestPost() {
    setRequesting(true)
    try {
      const blob = await toJpeg()
      const path = `${vehicleId}/anuncios/${crypto.randomUUID()}.jpg`
      const { error } = await createClient().storage.from('vehicles').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
      if (error) throw new Error(error.message)
      const r = await requestListingPostAction(vehicleId, path)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(r.message)
      router.refresh()
    } catch {
      toast.error('Falha no envio da imagem. Verifique a conexão e tente novamente.')
    } finally {
      setRequesting(false)
    }
  }

  const blocker = !ad.listing_id ? 'Salve as condições do anúncio para pedir a publicação.'
    : isDirty ? 'Salve as alterações antes de pedir a publicação.'
    : !ad.active ? 'O anúncio está pausado.'
    : ad.vehicle_status !== 'disponivel' ? 'Só veículos disponíveis podem ser publicados.'
    : hasOpenPost ? 'Já existe um pedido em análise para este veículo.'
    : !photos.length ? 'Cadastre fotos do veículo na aba Fotos.'
    : !currentPhoto ? 'Aguarde a foto carregar.'
    : null

  const depositZero = !values.deposit_amount || parseBRL(values.deposit_amount) === 0

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <Card>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="grid gap-4" aria-label="Condições do anúncio">
            <div>
              <h2 className="text-sm font-semibold text-signal">Condições da locação</h2>
              <p className="text-xs text-muted-foreground">Esses valores aparecem na arte e na legenda da publicação.</p>
            </div>
            <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
              <FormField id="weekly_price" label="Valor semanal (R$)" required error={err('weekly_price')}>
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('weekly_price')} />
              </FormField>
              <FormField id="deposit_amount" label="Caução (R$)" error={err('deposit_amount')} hint="Deixe em branco se não houver caução.">
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('deposit_amount')} />
              </FormField>
              <FormField id="deposit_installments" label="Caução dividido em até" error={err('deposit_installments')}>
                <NativeSelect disabled={depositZero} {...register('deposit_installments')}>
                  {Array.from({ length: 24 }, (_, k) => k + 1).map((n) => (
                    <option key={n} value={n}>{n === 1 ? '1 vez (à vista)' : `${n} parcelas`}</option>
                  ))}
                </NativeSelect>
              </FormField>
              <div className="hidden sm:block" aria-hidden />
              <FormField id="maintenance_by" label="Manutenção paga pelo" required error={err('maintenance_by')}>
                <NativeSelect {...register('maintenance_by')}>
                  <option value="">Selecione</option>
                  {RESPONSIBILITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="insurance_by" label="Seguro pago pelo" required error={err('insurance_by')}>
                <NativeSelect {...register('insurance_by')}>
                  <option value="">Selecione</option>
                  {RESPONSIBILITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="notes" label="Observações para a legenda" error={err('notes')} hint="Ex.: km livre, retirada no centro, aceita Uber Black. Até 500 caracteres." className="sm:col-span-2">
                <Textarea rows={3} maxLength={500} {...register('notes')} />
              </FormField>
              <div className="flex items-center gap-3 sm:col-span-2">
                <Controller control={control} name="active" render={({ field }) => (
                  <Switch id="active" checked={field.value} onCheckedChange={field.onChange} disabled={!canEdit} />
                )} />
                <Label htmlFor="active" className="text-sm">Veículo anunciado para locação</Label>
              </div>
            </fieldset>
            {canEdit ? (
              <div className="flex justify-end">
                <SubmitButton pending={saving} disabled={!isDirty && Boolean(ad.listing_id)}>Salvar anúncio</SubmitButton>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Só administradores e gerentes alteram o anúncio.</p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-signal"><Megaphone className="size-4" aria-hidden /> Arte do anúncio</h2>
            <p className="text-xs text-muted-foreground">Imagem 1080 × 1350 (feed do Instagram), com o ano do veículo e os valores acima.</p>
          </div>
          <canvas
            ref={canvasRef}
            width={AD_WIDTH}
            height={AD_HEIGHT}
            role="img"
            aria-label={`Prévia da arte do anúncio de ${ad.brand} ${ad.model}`}
            data-testid="listing-canvas"
            className="aspect-[4/5] w-full rounded-lg bg-asphalt ring-1 ring-border"
          />
          {imageError && <p role="alert" className="text-xs text-negative">{imageError}</p>}
          {photos.length > 0 ? (
            <div className="grid gap-3">
              <FormField id="listing-photo" label="Foto do veículo" hint="A imagem vai a público: prefira foto sem pessoas e com a placa fora do quadro ou coberta.">
                <NativeSelect value={photoId} onChange={(e) => { setPhotoId(e.target.value); setFraming(DEFAULT_FRAMING) }}>
                  {photos.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </NativeSelect>
              </FormField>
              <div className="grid grid-cols-3 gap-3">
                {([['zoom', 'Zoom', 1, 2.5], ['x', 'Horizontal', -1, 1], ['y', 'Vertical', -1, 1]] as const).map(([key, label, min, max]) => (
                  <div key={key} className="grid gap-1">
                    <Label htmlFor={`framing-${key}`} className="text-xs text-muted-foreground">{label}</Label>
                    <input id={`framing-${key}`} type="range" min={min} max={max} step={0.01} value={framing[key]}
                      onChange={(e) => setFraming((f) => ({ ...f, [key]: Number(e.target.value) }))}
                      className="h-9 w-full accent-signal" />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma foto cadastrada. Envie fotos na aba Fotos para usar no anúncio.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="outline" onClick={download} disabled={!terms}><Download /> Baixar imagem</Button>
            {canEdit && (
              <Button type="button" onClick={requestPost} disabled={Boolean(blocker) || requesting || !terms}>
                {requesting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} Publicar no @rodatrampo
              </Button>
            )}
          </div>
          {canEdit && blocker && <p className="text-xs text-muted-foreground">{blocker}</p>}
          {canEdit && !blocker && (
            <p className="text-xs text-muted-foreground">A equipe do Rodatrampo revisa a arte antes de publicar no feed do Instagram @rodatrampo.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
