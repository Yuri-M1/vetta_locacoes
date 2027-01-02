import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']

export type Tone = 'positive' | 'negative' | 'warning' | 'info' | 'neutral' | 'signal'

export const DRIVER_STATUS: Record<Enums['driver_status'], { label: string; tone: Tone }> = {
  ativo: { label: 'Ativo', tone: 'positive' },
  em_analise: { label: 'Em análise', tone: 'info' },
  inativo: { label: 'Inativo', tone: 'neutral' },
  bloqueado: { label: 'Bloqueado', tone: 'negative' },
}

export const VEHICLE_STATUS: Record<Enums['vehicle_status'], { label: string; tone: Tone }> = {
  disponivel: { label: 'Disponível', tone: 'positive' },
  locado: { label: 'Locado', tone: 'signal' },
  em_manutencao: { label: 'Em manutenção', tone: 'warning' },
  indisponivel: { label: 'Indisponível', tone: 'neutral' },
  vendido: { label: 'Vendido', tone: 'neutral' },
}

export const MARITAL_STATUS: Record<Enums['marital_status'], string> = {
  solteiro: 'Solteiro(a)',
  casado: 'Casado(a)',
  uniao_estavel: 'União estável',
  divorciado: 'Divorciado(a)',
  separado: 'Separado(a)',
  viuvo: 'Viúvo(a)',
}

export const DRIVER_APPS = {
  uber: 'Uber', '99': '99', indrive: 'inDrive', ifood: 'iFood', rappi: 'Rappi', lalamove: 'Lalamove', loggi: 'Loggi',
  mercado_livre: 'Mercado Livre', outros: 'Outros',
} as const
export type DriverApp = keyof typeof DRIVER_APPS

/** Categoria base de um tipo de veículo: escolhe o ícone e a tabela FIPE consultada. */
export const VEHICLE_BASE_KINDS: Record<Enums['vehicle_base_kind'], string> = {
  carro: 'Carro',
  moto: 'Moto',
  utilitario: 'Utilitário (van, furgão, picape)',
  caminhao: 'Caminhão',
}
export type VehicleBaseKind = Enums['vehicle_base_kind']

/** Tabela FIPE consultada para cada categoria base (vans e furgões ficam na tabela de carros). */
export const FIPE_CATEGORIES = { cars: 'Carros e utilitários', motorcycles: 'Motos', trucks: 'Caminhões' } as const
export type FipeCategory = keyof typeof FIPE_CATEGORIES
export const FIPE_CATEGORY_BY_KIND: Record<VehicleBaseKind, FipeCategory> = {
  carro: 'cars', utilitario: 'cars', moto: 'motorcycles', caminhao: 'trucks',
}

export const DRIVER_DOCUMENT_KINDS: Record<Enums['driver_document_kind'], string> = {
  foto_perfil: 'Foto de perfil',
  cnh_frente: 'CNH (frente)',
  cnh_verso: 'CNH (verso)',
  identidade: 'Documento de identidade',
  comprovante_residencia: 'Comprovante de residência',
  outro: 'Outro documento',
}

export const VEHICLE_PHOTO_KINDS: Record<Enums['vehicle_photo_kind'], string> = {
  frontal: 'Frente',
  traseira: 'Traseira',
  lateral_esquerda: 'Lateral esquerda',
  lateral_direita: 'Lateral direita',
  interna: 'Interior',
  painel: 'Painel',
  adicional: 'Adicional',
}

export const VEHICLE_DOCUMENT_KINDS: Record<Enums['vehicle_document_kind'], string> = {
  crlv: 'CRLV',
  apolice_seguro: 'Apólice de seguro',
  ipva: 'Comprovante de IPVA',
  nota_fiscal: 'Nota fiscal / contrato de compra',
  outro: 'Outro documento',
}

export const FUEL_TYPES: Record<Enums['fuel_type'], string> = {
  flex: 'Flex',
  gasolina: 'Gasolina',
  etanol: 'Etanol',
  diesel: 'Diesel',
  gnv: 'GNV',
  eletrico: 'Elétrico',
  hibrido: 'Híbrido',
}

export const ACQUISITION_TYPES: Record<Enums['acquisition_type'], string> = {
  a_vista: 'À vista',
  financiado: 'Financiado',
  consorcio: 'Consórcio',
  leasing: 'Leasing',
  outro: 'Outro',
}

export const MAINTENANCE_KINDS: Record<Enums['maintenance_kind'], string> = {
  preventiva: 'Preventiva',
  corretiva: 'Corretiva',
}

/** Nomes dos campos para o histórico de alterações. */
export const FIELD_LABELS: Record<string, string> = {
  full_name: 'nome', cpf: 'CPF', rg: 'RG', rg_issuer: 'órgão emissor', birth_date: 'data de nascimento',
  marital_status: 'estado civil', email: 'e-mail', mobile_phone: 'celular', whatsapp: 'WhatsApp',
  address_zip: 'CEP', address_street: 'logradouro', address_number: 'número', address_complement: 'complemento',
  address_district: 'bairro', address_city: 'cidade', address_state: 'UF', cnh_number: 'número da CNH',
  cnh_category: 'categoria da CNH', cnh_expiry_date: 'validade da CNH', cnh_ear: 'EAR', apps: 'aplicativos',
  experience_years: 'experiência', status: 'situação', status_reason: 'motivo', notes: 'observações',
  deleted_at: 'exclusão', brand: 'marca', model: 'modelo', version: 'versão', manufacture_year: 'ano de fabricação',
  model_year: 'ano/modelo', color: 'cor', plate: 'placa', renavam: 'Renavam', chassis: 'chassi', fuel: 'combustível',
  engine: 'motorização', odometer_km: 'quilometragem', licensing_due_date: 'licenciamento', ipva_due_date: 'IPVA',
  has_insurance: 'seguro', insurer: 'seguradora', insurance_policy_number: 'apólice', insurance_due_date: 'vencimento do seguro',
  acquisition_date: 'data de aquisição', acquisition_value: 'valor de aquisição', acquisition_type: 'forma de aquisição',
  acquisition_notes: 'observações da aquisição',
}

export const TONE_CLASSES: Record<Tone, string> = {
  positive: 'bg-positive/15 text-positive ring-positive/30',
  negative: 'bg-negative/15 text-negative ring-negative/30',
  warning: 'bg-warning/15 text-warning ring-warning/30',
  info: 'bg-info/15 text-info ring-info/30',
  neutral: 'bg-secondary text-muted-foreground ring-border',
  signal: 'bg-signal/15 text-signal ring-signal/30',
}

export const RENTAL_STATUS: Record<Enums['rental_status'], { label: string; tone: Tone }> = {
  pre_cadastro: { label: 'Pré-cadastro', tone: 'info' },
  aguardando_contrato: { label: 'Contrato gerado', tone: 'info' },
  aguardando_assinatura: { label: 'Aguardando assinatura', tone: 'warning' },
  contrato_assinado: { label: 'Contrato assinado', tone: 'info' },
  ativa: { label: 'Ativa', tone: 'positive' },
  suspensa: { label: 'Suspensa', tone: 'warning' },
  encerrada: { label: 'Encerrada', tone: 'neutral' },
  cancelada: { label: 'Cancelada', tone: 'negative' },
}

export const BILLING_PERIODS: Record<Enums['billing_period'], string> = { semanal: 'Semanal', mensal: 'Mensal' }

export const PAYMENT_METHODS: Record<Enums['payment_method'], string> = {
  pix: 'Pix', boleto: 'Boleto', transferencia: 'Transferência', dinheiro: 'Dinheiro', cartao: 'Cartão', outro: 'Outro',
}

export const RECEIVABLE_KINDS: Record<Enums['receivable_kind'], string> = { aluguel: 'Aluguel', km_excedente: 'Km excedente' }

/** Situação exibida do título ("vencido" é derivado: em aberto com vencimento passado). */
export type ReceivableSituation = Enums['receivable_status'] | 'vencido'
export const RECEIVABLE_SITUATION: Record<ReceivableSituation, { label: string; tone: Tone }> = {
  em_aberto: { label: 'Em aberto', tone: 'info' },
  vencido: { label: 'Vencido', tone: 'negative' },
  parcialmente_pago: { label: 'Parcialmente pago', tone: 'warning' },
  pago: { label: 'Pago', tone: 'positive' },
  cancelado: { label: 'Cancelado', tone: 'neutral' },
}

/** Situações que o veículo pode assumir ao ser devolvido. */
export const RETURN_VEHICLE_STATUS = ['disponivel', 'em_manutencao', 'indisponivel'] as const

// --- Financeiro e manutenção (Fase 4) --------------------------------------------

export const ADJUSTMENT_KINDS: Record<Enums['adjustment_kind'], string> = { desconto: 'Desconto', juros: 'Juros', multa: 'Multa' }

export const PAYABLE_STATUS: Record<Enums['payable_status'], { label: string; tone: Tone }> = {
  pendente: { label: 'A pagar', tone: 'warning' },
  pago: { label: 'Pago', tone: 'positive' },
  cancelado: { label: 'Cancelado', tone: 'neutral' },
}

export const EXPENSE_CATEGORIES: Record<Enums['expense_category'], string> = {
  seguro: 'Seguro', ipva: 'IPVA', licenciamento: 'Licenciamento', rastreador: 'Rastreador', administracao: 'Administração',
  despesas_administrativas: 'Despesas administrativas', outras: 'Outras despesas',
}

/** Periodicidade das outras despesas da simulação de locação. */
export const SIMULATION_COST_FREQUENCIES = { mensal: 'Por mês', anual: 'Por ano', percentual: '% do aluguel' } as const
export type SimulationCostFrequency = keyof typeof SIMULATION_COST_FREQUENCIES

export const EXPENSE_FREQUENCIES: Record<Enums['expense_frequency'], string> = { semanal: 'Semanal', mensal: 'Mensal' }

export const PLANNED_MAINTENANCE_STATUS: Record<Enums['planned_maintenance_status'], { label: string; tone: Tone }> = {
  prevista: { label: 'Prevista', tone: 'info' },
  realizada: { label: 'Realizada', tone: 'positive' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
}

export const DEPOSIT_MOVEMENT_KINDS: Record<Enums['deposit_movement_kind'], string> = {
  recebimento: 'Recebimento', desconto: 'Desconto', devolucao: 'Devolução',
}

export const MAINTENANCE_FILE_KINDS: Record<Enums['maintenance_file_kind'], string> = {
  foto: 'Foto', nota_fiscal: 'Nota fiscal', comprovante: 'Comprovante de pagamento',
}

export const FINANCE_FILE_KINDS: Record<Enums['finance_file_kind'], string> = {
  comprovante: 'Comprovante', nota_fiscal: 'Nota fiscal', boleto: 'Boleto', outro: 'Outro',
}

export type MaintenanceAlertState = 'vencida' | 'proxima' | 'sem_registro' | 'ok'
export const MAINTENANCE_ALERT_STATE: Record<MaintenanceAlertState, { label: string; tone: Tone }> = {
  vencida: { label: 'Vencida', tone: 'negative' },
  proxima: { label: 'Próxima', tone: 'warning' },
  sem_registro: { label: 'Sem registro', tone: 'neutral' },
  ok: { label: 'Em dia', tone: 'positive' },
}

export const CONTRACT_STATUS: Record<Enums['contract_status'], { label: string; tone: Tone }> = {
  gerado: { label: 'Documento gerado', tone: 'info' },
  enviado_whatsapp: { label: 'Enviado pelo WhatsApp', tone: 'warning' },
  aguardando_assinatura: { label: 'Aguardando assinatura', tone: 'warning' },
  assinado: { label: 'Assinado', tone: 'positive' },
  cancelado: { label: 'Cancelado', tone: 'negative' },
  substituido: { label: 'Substituído por nova versão', tone: 'neutral' },
}

export const MESSAGE_STATUS: Record<Enums['message_status'], { label: string; tone: Tone }> = {
  pendente: { label: 'Programada', tone: 'info' },
  enviando: { label: 'Enviando', tone: 'info' },
  enviada: { label: 'Enviada', tone: 'neutral' },
  entregue: { label: 'Entregue', tone: 'positive' },
  lida: { label: 'Lida', tone: 'positive' },
  falhou: { label: 'Falhou', tone: 'negative' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
  recebida: { label: 'Recebida', tone: 'signal' },
}

export const MESSAGE_DISPATCH_STATUS: Record<Enums['message_dispatch_status'], { label: string; tone: Tone }> = {
  ativa: { label: 'Ativa', tone: 'positive' },
  pausada: { label: 'Pausada', tone: 'warning' },
  concluida: { label: 'Concluída', tone: 'neutral' },
  cancelada: { label: 'Cancelada', tone: 'negative' },
}

export const MESSAGE_AUDIENCE: Record<Enums['message_audience'], string> = {
  motoristas: 'Motoristas escolhidos',
  ativos: 'Todos os motoristas ativos',
  locacao_ativa: 'Motoristas com locação ativa',
  parcela_vencida: 'Motoristas com parcela vencida',
}

export const MESSAGE_RECURRENCE: Record<Enums['message_recurrence'], string> = {
  unica: 'Uma vez',
  diaria: 'Todo dia',
  semanal: 'Toda semana',
  mensal: 'Todo mês',
}

/** Quem paga manutenção e seguro do veículo anunciado. */
export const COST_RESPONSIBILITY: Record<Enums['cost_responsibility'], string> = {
  locador: 'Locador',
  motorista: 'Motorista',
  dividido: 'Dividido',
}

export const LISTING_POST_STATUS: Record<Enums['listing_post_status'], { label: string; tone: Tone }> = {
  pendente: { label: 'Aguardando aprovação', tone: 'info' },
  publicando: { label: 'Publicando', tone: 'info' },
  publicada: { label: 'Publicada', tone: 'positive' },
  recusada: { label: 'Recusada', tone: 'negative' },
  falhou: { label: 'Falha ao publicar', tone: 'warning' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
}

/** Cadastro do motorista interessado (link "Cadastre-se" do anúncio). */
export const DRIVER_LEAD_STATUS: Record<Enums['driver_lead_status'], { label: string; tone: Tone }> = {
  enviando: { label: 'Enviando', tone: 'neutral' },
  em_analise: { label: 'Em análise', tone: 'info' },
  aprovado: { label: 'Aprovado', tone: 'positive' },
  reprovado: { label: 'Reprovado', tone: 'negative' },
}

export const LEAD_APPS = { uber: 'Uber', '99': '99', indrive: 'inDrive', particular: 'Particular', outro: 'Outro' } as const
export type LeadApp = keyof typeof LEAD_APPS

export const LEAD_APP_EXPERIENCE = { '0-1': '0 a 1 ano', '1-2': '1 a 2 anos', '2-4': '2 a 4 anos', '4+': 'Mais de 4 anos' } as const
export type LeadAppExperience = keyof typeof LEAD_APP_EXPERIENCE

export const LEAD_FILE_KINDS = {
  comprovante_residencia: 'Comprovante de residência',
  cnh: 'CNH',
  prints_app: 'Prints do aplicativo',
  selfie_documento: 'Foto segurando um documento',
} as const
export type LeadFileKind = keyof typeof LEAD_FILE_KINDS
