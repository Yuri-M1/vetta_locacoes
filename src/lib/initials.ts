/** Iniciais para avatares: ignora partículas ("da", "de"…) e marcações como "(DEMO)". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p) && !/^(da|de|do|das|dos|e)$/i.test(p))
  if (parts.length === 0) return '?'
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}
