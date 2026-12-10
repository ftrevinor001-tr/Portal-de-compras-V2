-- YA APLICADO en Supabase el 09-dic-2026
-- plan_tablas_32.sql · 09-dic-2026
-- Consulta histórica: los días que se archivan en Storage (plan/detalle_archivo/AAAA-MM.json.gz) dejan sus
-- faltantes en esta tabla ligera para poder consultarlos por SQL (solo filas FALTANTE, unas 150 por día).
create table if not exists public.detalle_hist (
  fecha date not null,
  clave text not null,
  nombre text, marca text, grupo text, comprador text, rotacion text, clasificacion text,
  existencias numeric, back_order numeric, meses_inv numeric, estatus text,
  primary key (fecha, clave)
);
create index if not exists detalle_hist_comprador on public.detalle_hist (comprador, fecha);
alter table public.detalle_hist enable row level security;
create policy p_hist_select on public.detalle_hist for select using (true);
create policy p_hist_insert on public.detalle_hist for insert with check (true);
create policy p_hist_update on public.detalle_hist for update using (true) with check (true);
create policy p_hist_delete on public.detalle_hist for delete using (true);
-- Faltantes de todo el periodo: archivados + los que siguen en la tabla diaria
create or replace view public.v_faltantes_completo with (security_invoker = true) as
  select fecha, clave, nombre, marca, grupo, comprador, rotacion, clasificacion, existencias, back_order, meses_inv, estatus, 'base'::text origen
  from public.detalle_diario where estatus='FALTANTE'
  union all
  select h.fecha, h.clave, h.nombre, h.marca, h.grupo, h.comprador, h.rotacion, h.clasificacion, h.existencias, h.back_order, h.meses_inv, h.estatus, 'archivo'
  from public.detalle_hist h where not exists (select 1 from public.detalle_diario d where d.fecha=h.fecha limit 1);
