-- Registration Approvals redesign: read-only inbox and detail projections.
-- Mutations, locking, idempotency and RLS are unchanged (F12 U3). Both readers
-- reuse the PO/WO gate of registration_approval_queue.

create function app_private.registration_search_text(value text) returns text
language sql immutable security definer set search_path='' as $$
  select translate(
    regexp_replace(normalize(lower(coalesce(value,'')),NFKD),'[̀-ًͯ-ٰٟـ]','','g'),
    'ٱ','ا')
$$;
alter function app_private.registration_search_text(text) owner to postgres;
revoke all on function app_private.registration_search_text(text) from public,anon,authenticated,service_role;

create function public.registration_approval_inbox(
  workspace_id uuid,
  status_filter text,
  search text default null,
  package_filter text default null,
  currency_filter text default null,
  sort text default 'newest',
  page_number integer default 1
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  words text[];
  result jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'approve_registration',true) then
    return jsonb_build_object('status','not_permitted');
  end if;
  if status_filter is null or status_filter not in ('pending-approval','approved','rejected')
    or sort is null or sort not in ('newest','oldest','payment_low','payment_high')
    -- Amounts in different currencies are never ordered against each other.
    or (sort in ('payment_low','payment_high') and currency_filter is null)
    or (currency_filter is not null and currency_filter !~ '^[A-Z]{3}$')
    or char_length(coalesce(search,''))>200
    or page_number is null or page_number<1 or page_number>100000 then
    return jsonb_build_object('status','invalid_input');
  end if;
  words:=array_remove(regexp_split_to_array(app_private.registration_search_text(search),'\s+'),'');

  with base as materialized (
    select c.id,c.name,c.created_at,c.approval_state,v.name_en as package_name,
      coalesce(l.currency,m.currency) as currency,
      coalesce(li.amount_minor,mi.amount_minor,l.price_minor,m.price_minor) as first_minor
    from public.clients c
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m
      on c.registration_link_id is null and m.workspace_id=c.workspace_id and m.client_id=c.id
    left join public.registration_link_installments li
      on li.workspace_id=l.workspace_id and li.link_id=l.id and li.seq=1
    left join app_private.manual_client_installments mi
      on mi.workspace_id=m.workspace_id and mi.client_id=m.client_id and mi.seq=1
    join public.package_versions v on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    where c.workspace_id=registration_approval_inbox.workspace_id
      and c.approval_state in ('pending-approval','approved','rejected')
      and coalesce(l.currency,m.currency) is not null
  ), matched as materialized (
    select b.* from base b
    where b.approval_state=status_filter
      and (package_filter is null or b.package_name=package_filter)
      and (currency_filter is null or b.currency=currency_filter)
      and not exists(select 1 from unnest(words) w
        where strpos(app_private.registration_search_text(b.name),w)=0)
  ), paging as (
    select count(*)::integer as total,
      least(page_number,greatest(1,ceil(count(*)/15.0)::integer)) as page
    from matched
  ), ordered as (
    select q.*,row_number() over(order by
      case when sort='payment_low' then q.first_minor end asc,
      case when sort='payment_high' then q.first_minor end desc,
      case when sort='oldest' then q.created_at end asc,
      case when sort<>'oldest' then q.created_at end desc,
      q.id) as rn
    from matched q
  )
  select jsonb_build_object(
    'status','ok',
    'page',p.page,
    'matched',p.total,
    'totals',(select jsonb_build_object(
      'pending',count(*) filter(where b.approval_state='pending-approval'),
      'approved',count(*) filter(where b.approval_state='approved'),
      'rejected',count(*) filter(where b.approval_state='rejected')) from base b),
    'packages',coalesce((select jsonb_agg(x.package_name order by x.package_name)
      from (select distinct b.package_name from base b) x),'[]'::jsonb),
    'currencies',coalesce((select jsonb_agg(x.currency order by x.currency)
      from (select distinct b.currency from base b) x),'[]'::jsonb),
    -- Required first payments of matching pending registrations; not revenue.
    'pending_first_payments',coalesce((select jsonb_agg(jsonb_build_object(
        'currency',x.currency,'amount_minor',x.total::text) order by x.currency)
      from (select q.currency,sum(q.first_minor) as total from matched q
        where q.approval_state='pending-approval' group by q.currency) x),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(jsonb_build_object(
        'client_id',o.id,'name',o.name,'signup_time',o.created_at,'approval_state',o.approval_state,
        'package_name',o.package_name,'first_amount_minor',o.first_minor::text,'currency',o.currency
      ) order by o.rn)
      from ordered o where o.rn>(p.page-1)*15 and o.rn<=p.page*15),'[]'::jsonb)
  ) into result from paging p;
  return result;
end $$;
alter function public.registration_approval_inbox(uuid,text,text,text,text,text,integer) owner to postgres;
revoke all on function public.registration_approval_inbox(uuid,text,text,text,text,text,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_inbox(uuid,text,text,text,text,text,integer) to authenticated;

-- Detail for link-issued and manually created clients. receipt_date is the
-- recorded first collection only; it is null when no collection stands.
create function public.registration_approval_detail(workspace_id uuid, client_id uuid)
returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  c public.clients%rowtype;
  sid uuid;
  package_name text;
  price bigint;
  money text;
  schedule jsonb;
  receipt date;
begin
  if not app_private.f12_u5_authorized(workspace_id,'approve_registration',true) then
    return jsonb_build_object('status','not_permitted');
  end if;
  select x.* into c from public.clients x
    where x.workspace_id=registration_approval_detail.workspace_id
      and x.id=registration_approval_detail.client_id
      and x.approval_state in ('pending-approval','approved','rejected');
  if not found then return jsonb_build_object('status','not_permitted'); end if;
  select v.name_en into package_name from public.package_versions v
    where v.workspace_id=c.workspace_id and v.id=c.package_version_id;

  if c.approval_state='approved' then
    select s.id,s.price_minor,s.currency into sid,price,money from public.subscriptions s
      where s.workspace_id=c.workspace_id and s.client_id=c.id order by s.created_at,s.id limit 1;
  end if;

  if sid is not null then
    select jsonb_agg(jsonb_build_object('seq',i.seq,'amount_minor',i.amount_minor::text,
        'day_offset',i.issued_day_offset) order by i.seq) into schedule
      from public.subscription_installments i
      where i.workspace_id=c.workspace_id and i.subscription_id=sid and i.renewal_id is null;
    select case when e.kind='collection' then e.collected_on end into receipt
      from public.subscription_installments i
      join public.payment_events e on e.workspace_id=i.workspace_id and e.obligation_id=i.id
      where i.workspace_id=c.workspace_id and i.subscription_id=sid and i.seq=1
      order by e.revision desc limit 1;
  elsif c.registration_link_id is not null then
    select l.price_minor,l.currency into price,money from public.registration_links l
      where l.workspace_id=c.workspace_id and l.id=c.registration_link_id;
    select jsonb_agg(jsonb_build_object('seq',i.seq,'amount_minor',i.amount_minor::text,
        'day_offset',i.due_offset_days) order by i.seq) into schedule
      from public.registration_link_installments i
      where i.workspace_id=c.workspace_id and i.link_id=c.registration_link_id;
  else
    select m.price_minor,m.currency into price,money from app_private.manual_client_terms m
      where m.workspace_id=c.workspace_id and m.client_id=c.id;
    select jsonb_agg(jsonb_build_object('seq',i.seq,'amount_minor',i.amount_minor::text,
        'day_offset',i.due_offset_days) order by i.seq) into schedule
      from app_private.manual_client_installments i
      where i.workspace_id=c.workspace_id and i.client_id=c.id;
  end if;
  if price is null then return jsonb_build_object('status','not_permitted'); end if;

  return jsonb_build_object('status','ok','item',jsonb_build_object(
    'client_id',c.id,'name',c.name,'signup_time',c.created_at,'approval_state',c.approval_state,
    'package_name',package_name,'price_minor',price::text,'currency',money,
    'installments',coalesce(schedule,jsonb_build_array(
      jsonb_build_object('seq',1,'amount_minor',price::text,'day_offset',0))),
    'receipt_date',receipt,'subscription_id',sid));
end $$;
alter function public.registration_approval_detail(uuid,uuid) owner to postgres;
revoke all on function public.registration_approval_detail(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.registration_approval_detail(uuid,uuid) to authenticated;
