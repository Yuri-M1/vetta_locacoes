-- =============================================================================
-- Ajustes pós-implantação (parte 1): novos valores de enum.
-- Ficam em migration própria porque um valor novo de enum só pode ser usado
-- depois que a transação que o criou é confirmada.
-- =============================================================================

-- Histórico da locação: edição e exclusão de parcelas negociadas com o motorista.
alter type public.rental_event_kind add value if not exists 'parcela_editada';
alter type public.rental_event_kind add value if not exists 'parcela_excluida';
