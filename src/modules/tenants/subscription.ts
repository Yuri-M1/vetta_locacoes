import type { Subscription, SubscriptionState } from '@/lib/auth/session'
import type { Tone } from '@/lib/labels'

export const SUBSCRIPTION_STATE_LABELS: Record<SubscriptionState, string> = {
  teste: 'Teste gratuito',
  teste_expirado: 'Teste encerrado',
  em_dia: 'Em dia',
  atrasada: 'Em atraso',
  bloqueada: 'Bloqueada',
  suspensa: 'Suspensa',
  isenta: 'Isenta',
}

export const SUBSCRIPTION_STATE_TONES: Record<SubscriptionState, Tone> = {
  teste: 'info',
  teste_expirado: 'negative',
  em_dia: 'positive',
  atrasada: 'warning',
  bloqueada: 'negative',
  suspensa: 'neutral',
  isenta: 'signal',
}

/** Dias inteiros que faltam até o instante (arredondado para cima; 0 se já passou). */
export function daysUntil(iso: string, now: Date = new Date()): number {
  const ms = new Date(iso).getTime() - now.getTime()
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000)
}

/** Aviso curto exibido no topo do sistema (null quando não há nada a avisar). */
export function subscriptionNotice(s: Subscription, now: Date = new Date()): { tone: 'info' | 'warning'; text: string } | null {
  if (s.state === 'teste') {
    const days = daysUntil(s.trial_ends_at, now)
    const when = days <= 1 ? 'termina hoje' : `termina em ${days} dias`
    return { tone: days <= 2 ? 'warning' : 'info', text: `Teste gratuito: ${when}.` }
  }
  if (s.state === 'atrasada') {
    return { tone: 'warning', text: 'Mensalidade em atraso. Regularize para não ter o acesso bloqueado.' }
  }
  return null
}

export type ChargeStatus = 'criando' | 'pendente' | 'vencida' | 'paga' | 'cancelada' | 'estornada' | 'erro'

export const CHARGE_STATUS_LABELS: Record<ChargeStatus, string> = {
  criando: 'Gerando',
  pendente: 'Aguardando pagamento',
  vencida: 'Vencida',
  paga: 'Paga',
  cancelada: 'Cancelada',
  estornada: 'Estornada',
  erro: 'Falha ao gerar',
}

export const CHARGE_STATUS_TONES: Record<ChargeStatus, Tone> = {
  criando: 'neutral',
  pendente: 'info',
  vencida: 'warning',
  paga: 'positive',
  cancelada: 'neutral',
  estornada: 'negative',
  erro: 'negative',
}
