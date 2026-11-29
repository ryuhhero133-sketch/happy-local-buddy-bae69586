-- FASE 1 / P6 — suaviza o lote de limpeza de idempotência.
-- 1.000 deletes a cada 5 min geravam picos de WAL; 250 mantém a
-- retenção de 7 dias e limpa o backlog ao longo do dia com menos IO.
do $$
begin
  perform cron.unschedule('cleanup-idempotency-batch');
exception
  when others then null;
end;
$$;

select cron.schedule(
  'cleanup-idempotency-batch',
  '*/5 * * * *',
  $$select public.cleanup_idempotency_batch(7, 250);$$
);
