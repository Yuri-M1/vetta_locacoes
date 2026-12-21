import { z } from 'zod'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { CONTRACTS_BUCKET, sha256Hex } from '@/modules/contracts/service'
import { formatContractNumber } from '@/modules/contracts/template'

/**
 * Entrega um PDF do contrato (original ou assinado) a usuários internos.
 * Confere o SHA-256 com o registrado: arquivo alterado no armazenamento não é servido.
 * Cada acesso fica na auditoria (documento com dados pessoais).
 */
export async function GET(request: Request, { params }: RouteContext<'/contratos/documentos/[id]'>) {
  await requirePermission('contracts.manage')
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return new Response('Documento não encontrado.', { status: 404 })

  const supabase = await createClient()
  const { data: doc } = await supabase
    .from('contract_documents')
    .select('id, kind, storage_path, sha256, version:contract_versions(id, version, contract:contracts!contract_versions_contract_id_fkey(number))')
    .eq('id', id)
    .maybeSingle()
  if (!doc) return new Response('Documento não encontrado.', { status: 404 })

  const { data: blob, error } = await supabase.storage.from(CONTRACTS_BUCKET).download(doc.storage_path)
  if (error || !blob) return new Response('Arquivo indisponível no armazenamento.', { status: 404 })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const hash = sha256Hex(bytes)

  const number = formatContractNumber(doc.version?.contract?.number)
  const versionNo = doc.version?.version ?? 0
  if (hash !== doc.sha256) {
    await supabase.rpc('log_event', {
      p_action: 'contract.integrity_failed', p_table_name: 'contract_documents', p_record_id: doc.id,
      p_context: { kind: doc.kind, expected: doc.sha256, found: hash },
    })
    return new Response('O arquivo não confere com o hash SHA-256 registrado. Ele não será exibido; avise o administrador.', {
      status: 409, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }

  const download = new URL(request.url).searchParams.get('download') === '1'
  await supabase.rpc('log_event', {
    p_action: download ? 'contract.downloaded' : 'contract.viewed', p_table_name: 'contract_documents', p_record_id: doc.id,
    p_context: { kind: doc.kind, version: versionNo, number },
  })

  const fileName = `${number}-v${versionNo}${doc.kind === 'assinado' ? '-assinado' : ''}.pdf`
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Content-SHA256': hash,
    },
  })
}
