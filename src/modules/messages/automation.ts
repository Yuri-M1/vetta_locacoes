/** Hora (Brasília) em que a cobrança sai, contada da meia-noite que encerra o dia do vencimento. */
export function sendMomentText(hours: number): string {
  if (!Number.isFinite(hours) || hours < 0) return ''
  const days = Math.floor(hours / 24) + 1
  const hh = String(hours % 24).padStart(2, '0')
  return days === 1
    ? `às ${hh}h do dia seguinte ao vencimento`
    : `às ${hh}h do ${days}º dia depois do vencimento`
}
