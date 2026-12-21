-- =============================================================================
-- Fase 5 — Contratos (parte 1): novos valores de enum.
-- Ficam em migration própria porque um valor novo de enum só pode ser usado
-- (índices, funções SQL) depois que a transação que o criou é confirmada.
-- =============================================================================

-- Locação com contrato assinado, pronta para a entrega do veículo.
alter type public.rental_status add value if not exists 'contrato_assinado' after 'aguardando_assinatura';

-- Eventos do histórico da locação ligados ao contrato.
alter type public.rental_event_kind add value if not exists 'contrato';
