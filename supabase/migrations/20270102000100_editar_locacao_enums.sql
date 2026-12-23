-- Edição de locação em andamento (23/12/2026): novo tipo de evento no histórico.
-- Separado da migração principal: um valor novo de enum só pode ser usado depois do commit.
alter type public.rental_event_kind add value if not exists 'editada';
