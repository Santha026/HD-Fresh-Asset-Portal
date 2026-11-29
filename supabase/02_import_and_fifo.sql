-- NEW TEST PROJECT: run after 01_new_project_schema.sql.
-- Do NOT run against an existing production database without a schema review/backup.
create table if not exists public.import_stage (
 batch_id uuid not null references public.import_batches(id) on delete cascade,
 row_no integer not null,
 payload jsonb not null,
 primary key(batch_id,row_no)
);
alter table public.import_stage enable row level security;
-- Stage is written only via SECURITY DEFINER RPC; no direct client grants.
revoke all on public.import_stage from anon,authenticated;

create or replace function public.begin_master_import(p_kind text,p_filename text)
returns uuid language plpgsql security definer set search_path=public as $$
declare b uuid;
begin
 if not public.is_admin() then raise exception 'Admin only'; end if;
 if p_kind not in ('hd','asset','stock','mapping') then raise exception 'Invalid master type'; end if;
 insert into public.import_batches(kind,filename,uploaded_by,status) values(p_kind,p_filename,auth.uid(),'loading') returning id into b;
 return b;
end $$;

create or replace function public.append_master_import(p_batch uuid,p_start integer,p_rows jsonb)
returns integer language plpgsql security definer set search_path=public as $$
declare n integer;
begin
 if not public.is_admin() then raise exception 'Admin only'; end if;
 if not exists(select 1 from public.import_batches where id=p_batch and status='loading' and uploaded_by=auth.uid()) then raise exception 'Invalid import batch'; end if;
 if jsonb_typeof(p_rows)<>'array' then raise exception 'Expected JSON array'; end if;
 n=jsonb_array_length(p_rows);
 if p_start<1 or n<1 or n>500 or p_start+n-1>250000 then raise exception 'Invalid batch size/offset'; end if;
 insert into public.import_stage(batch_id,row_no,payload)
 select p_batch,p_start+ordinality-1,value from jsonb_array_elements(p_rows) with ordinality;
 update public.import_batches set row_count=(select count(*) from public.import_stage where batch_id=p_batch) where id=p_batch;
 return n;
end $$;

create or replace function public.finish_master_import(p_batch uuid)
returns integer language plpgsql security definer set search_path=public as $$
declare k text;n integer;
begin
 if not public.is_admin() then raise exception 'Admin only'; end if;
 select kind,row_count into k,n from public.import_batches where id=p_batch and uploaded_by=auth.uid() and status='loading' for update;
 if k is null or n<1 then raise exception 'Empty or invalid batch'; end if;
 if exists(select 1 from (select row_no,lag(row_no) over(order by row_no) prev from public.import_stage where batch_id=p_batch) t where (prev is null and row_no<>1) or (prev is not null and row_no<>prev+1)) then raise exception 'Missing staged rows'; end if;
 if k='hd' then
  if exists(select 1 from public.import_stage where batch_id=p_batch and nullif(trim(payload->>'HD Code'),'') is null) then raise exception 'Missing HD Code'; end if;
  delete from public.hd_master;
  insert into public.hd_master(hd_code,hd_name,location,cfa_code,total_deposit,security_deposit,sdm_name,rsm_name,zsm_name,dd_date,dd_number,dd_value,block,batch_id)
  select payload->>'HD Code',payload->>'HD Name',payload->>'Location',payload->>'CFA Code',coalesce(nullif(payload->>'Total Deposit','')::numeric,0),coalesce(nullif(payload->>'Security Deposit','')::numeric,0),payload->>'SDM Name',payload->>'RSM Name',payload->>'ZSM Name',payload->>'DD Date',payload->>'DD Number',payload->>'DD Value',payload->>'Block',p_batch from public.import_stage where batch_id=p_batch;
 elsif k='asset' then
  if exists(select 1 from public.import_stage where batch_id=p_batch and (nullif(trim(payload->>'Asset Tag Number'),'') is null or nullif(trim(payload->>'HD Code'),'') is null)) then raise exception 'Missing asset tag or HD code'; end if;
  delete from public.asset_master;
  insert into public.asset_master(tag,hd_code,cooler_capacity,asset_value,batch_id)
  select payload->>'Asset Tag Number',payload->>'HD Code',payload->>'Cooler Capacity',coalesce(nullif(payload->>'Asset Value','')::numeric,0),p_batch from public.import_stage where batch_id=p_batch;
 elsif k='mapping' then
  delete from public.mail_mapping;
  insert into public.mail_mapping(hd_code,cfa_code,cfa_name,cfa_location,requester_email,cfa_email,sdm_name,sdm_email,rsm_name,rsm_email,zsm_name,zsm_email,batch_id)
  select payload->>'HD Code',payload->>'CFA Code',payload->>'CFA Name',payload->>'CFA Location',payload->>'Requester Email',payload->>'CFA Email',payload->>'SDM Name',payload->>'SDM Email',payload->>'RSM Name',payload->>'RSM Email',payload->>'ZSM Name',payload->>'ZSM Email',p_batch from public.import_stage where batch_id=p_batch;
 elsif k='stock' then
  if exists(select 1 from public.import_stage where batch_id=p_batch and nullif(trim(payload->>'Asset Tag Number'),'') is null) then raise exception 'Missing stock asset tag'; end if;
  insert into public.stock_snapshots(batch_id,tag,cooler_capacity,asset_value,receipt_date,cfa_code,cfa_name,cfa_location,stock_status,allocation_status)
  select p_batch,payload->>'Asset Tag Number',payload->>'Cooler Capacity',coalesce(nullif(payload->>'Asset Value','')::numeric,0),nullif(payload->>'Stock Receipt Date','')::date,payload->>'CFA Code',payload->>'CFA Name',payload->>'CFA Location',payload->>'Stock Status',payload->>'Allocation Status' from public.import_stage where batch_id=p_batch;
 end if;
 update public.import_batches set status='complete' where id=p_batch;
 insert into public.audit_log(actor,action,details) values(auth.uid(),'master_import',jsonb_build_object('batch',p_batch,'kind',k,'rows',n));
 delete from public.import_stage where batch_id=p_batch;
 return n;
end $$;

-- FIFO approval locks eligible rows, prevents duplicate tag allocations, and is transactional.
create or replace function public.approve_fifo_request(p_request uuid)
returns text language plpgsql security definer set search_path=public as $$
declare r public.cooler_requests%rowtype; b uuid; t text; picked int:=0;
begin
 if not public.is_admin() then raise exception 'Admin only'; end if;
 select * into r from public.cooler_requests where id=p_request for update;
 if not found or r.status<>'pending' then raise exception 'Request not pending'; end if;
 select id into b from public.import_batches where kind='stock' and status='complete' order by created_at desc,id desc limit 1;
 if b is null then raise exception 'No completed stock upload'; end if;
 for t in
  select s.tag from public.stock_snapshots s
  where s.batch_id=b and s.cfa_code=r.cfa_code and s.cooler_capacity=r.capacity
   and lower(trim(coalesce(s.stock_status,'')))='available'
   and lower(trim(coalesce(s.allocation_status,'')))='available'
   and not exists(select 1 from public.allocations a where a.tag=s.tag)
  order by s.receipt_date nulls last,s.tag limit r.quantity for update of s skip locked
 loop
  insert into public.allocations(request_id,tag,hd_code,cfa_code,capacity,approved_by)
  values(r.id,t,r.hd_code,r.cfa_code,r.capacity,auth.uid());
  picked:=picked+1;
 end loop;
 if picked<>r.quantity then raise exception 'Insufficient FIFO stock: % available, % required',picked,r.quantity; end if;
 update public.cooler_requests set status='approved',decided_at=now(),decided_by=auth.uid() where id=r.id;
 insert into public.audit_log(actor,action,details) values(auth.uid(),'fifo_approval',jsonb_build_object('request',r.id,'qty',picked));
 return 'Approved and allocated '||picked||' tags';
end $$;

create or replace function public.reject_cooler_request(p_request uuid)
returns text language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Admin only'; end if;
 update public.cooler_requests set status='rejected',decided_at=now(),decided_by=auth.uid() where id=p_request and status='pending';
 if not found then raise exception 'Request not pending'; end if;
 insert into public.audit_log(actor,action,details) values(auth.uid(),'reject_request',jsonb_build_object('request',p_request));
 return 'Request rejected';
end $$;

revoke all on function public.begin_master_import(text,text),public.append_master_import(uuid,integer,jsonb),public.finish_master_import(uuid),public.approve_fifo_request(uuid),public.reject_cooler_request(uuid) from public,anon;
grant execute on function public.begin_master_import(text,text),public.append_master_import(uuid,integer,jsonb),public.finish_master_import(uuid),public.approve_fifo_request(uuid),public.reject_cooler_request(uuid) to authenticated;
