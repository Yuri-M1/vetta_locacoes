-- =============================================================================
-- Fase 7 — Vistorias (parte 1): novo valor de enum, em migration própria
-- (um valor novo de enum só pode ser usado depois que a transação que o criou termina).
-- =============================================================================

-- Eventos do histórico da locação ligados às vistorias de entrega e devolução.
alter type public.rental_event_kind add value if not exists 'vistoria';
