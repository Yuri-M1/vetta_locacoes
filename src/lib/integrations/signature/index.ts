/**
 * Assinatura eletrônica do contrato.
 *
 * Fluxo atual (sem credenciais de API): o motorista assina o PDF no Assinador gov.br
 * (assinatura avançada, conta prata ou ouro) e devolve o arquivo; a equipe confere em
 * validar.iti.gov.br e faz o upload. O sistema nunca pede, recebe ou guarda a senha gov.br.
 *
 * Integração futura: a API de assinatura avançada do gov.br usa OAuth 2.0 (autorização do
 * próprio cidadão no portal gov.br) e exige credenciamento da empresa junto ao ITI. Quando a
 * locadora obtiver as credenciais, um provedor que implemente `SignatureProvider` poderá ser
 * adicionado sem mudar o restante do fluxo (o registro do PDF assinado continua o mesmo:
 * upload no bucket `contracts`, SHA-256 e `contract_register_signed`).
 */

export const GOVBR_SIGNER_URL = 'https://assinador.iti.br'
export const GOVBR_VALIDATOR_URL = 'https://validar.iti.gov.br'

export type SignatureMode = 'manual_govbr'

export interface SignatureProvider {
  readonly mode: string
  readonly label: string
  /**
   * Inicia a assinatura de um documento. Um provedor OAuth devolveria a URL de autorização
   * do gov.br para o motorista; o retorno (callback) traria o PDF assinado.
   */
  start(input: { versionId: string; fileName: string; file: Uint8Array }): Promise<{ redirectUrl: string }>
}

export type SignatureStatus = { mode: SignatureMode; label: string; apiConfigured: false }

/** Hoje só existe o fluxo manual (gov.br + upload). Não há provedor de API configurado. */
export function signatureStatus(): SignatureStatus {
  return { mode: 'manual_govbr', label: 'Assinatura gov.br com devolução do PDF assinado', apiConfigured: false }
}

/** Instruções enviadas ao motorista (mensagem do WhatsApp e tela do contrato). */
export function signingInstructions(): string[] {
  return [
    `Acesse ${GOVBR_SIGNER_URL} e entre com a sua conta gov.br (nível prata ou ouro).`,
    'Envie o PDF do contrato, posicione a assinatura e confirme pelo aplicativo gov.br.',
    'Baixe o PDF assinado e devolva para a locadora por este WhatsApp.',
    'A locadora nunca pede a sua senha gov.br.',
  ]
}
