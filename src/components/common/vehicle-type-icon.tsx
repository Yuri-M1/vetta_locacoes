import { Car, Motorbike, Truck, Van, type LucideProps } from 'lucide-react'
import type { VehicleBaseKind } from '@/lib/labels'

const ICONS = { carro: Car, moto: Motorbike, utilitario: Van, caminhao: Truck } as const

/** Ícone da categoria base do tipo de veículo (carro, moto, utilitário, caminhão). */
export function VehicleTypeIcon({ kind, ...props }: { kind: VehicleBaseKind | null | undefined } & LucideProps) {
  const Icon = ICONS[kind ?? 'carro'] ?? Car
  return <Icon {...props} />
}
