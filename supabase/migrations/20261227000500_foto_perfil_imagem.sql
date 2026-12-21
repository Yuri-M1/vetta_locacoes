-- =============================================================================
-- Ajustes pós-implantação (parte 5): foto de perfil do motorista só como imagem.
-- O formulário de documentos sugeria "Foto de perfil" como primeiro tipo e
-- aceitava PDF nele: um PDF de CNH acabou registrado como foto (e a foto não
-- aparecia). PDFs já registrados como foto passam para "Outro" (o arquivo e o
-- histórico continuam), e o banco passa a recusar PDF como foto de perfil.
-- =============================================================================

update public.driver_documents
   set kind = 'outro'
 where kind = 'foto_perfil' and mime_type not like 'image/%';

alter table public.driver_documents
  add constraint driver_documents_profile_photo_image check (kind <> 'foto_perfil' or mime_type like 'image/%');
