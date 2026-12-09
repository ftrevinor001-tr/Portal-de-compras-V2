-- plan_tablas_31.sql · 09-dic-2026 · ya aplicado en Supabase
-- dias_cargados no tenía permiso de actualización: el archivo del detalle no podía marcar los días como archivados
create policy p_dias_update on public.dias_cargados for update using (true) with check (true);
-- Días ya archivados el 09-dic (31-ago a 08-oct) y sin filas en detalle_diario
update public.dias_cargados d set archivado=true where d.fecha<'2026-10-09' and not exists (select 1 from public.detalle_diario x where x.fecha=d.fecha);
-- Después del archivo: vacuum full analyze public.detalle_diario;  (base de 470 MB → 341 MB)
