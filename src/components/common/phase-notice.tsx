import { Clock } from 'lucide-react'
import { EmptyState } from './empty-state'

/** Aba de um módulo ainda não entregue: informa a fase, sem simular dados. */
export function PhaseNotice({ title, phase }: { title: string; phase: number }) {
  return <EmptyState icon={Clock} title={title} description={`Disponível a partir da Fase ${phase} do plano de implantação.`} />
}
