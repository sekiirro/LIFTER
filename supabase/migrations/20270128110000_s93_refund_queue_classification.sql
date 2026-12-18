-- Fix currency grouping and ensure queue totals count the same subscription rows as paging.
-- Preserve F13's same-transaction refund deactivation transition after the
-- later F01-006 guard replacement.

create or replace function public.workspace_payment_queue(
  workspace_id uuid,status_filter text,cursor_id uuid default null,page_size integer default 20
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; more boolean; next_id uuid; totals jsonb; unpaid_totals jsonb;
begin
  if not app_private.f12_u5_authorized(workspace_id,'record_payment') then return jsonb_build_object('status','not_permitted'); end if;
  if status_filter is null or status_filter not in ('all','installment','paid','refunded','notApproved')
    or page_size is null or page_size<1 or page_size>100 then return jsonb_build_object('status','invalid_input'); end if;
  with base as (
    select c.id client_id,s.id subscription_id,c.name,c.approval_state,
      coalesce(s.price_minor,l.price_minor,m.price_minor,0)::bigint price_minor,
      coalesce(s.currency,l.currency,m.currency,'EGP') currency,
      coalesce(sum(i.amount_minor) filter(where tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations cancel
          where cancel.workspace_id=i.workspace_id and cancel.obligation_id=i.id)),0)::bigint unpaid_minor
    from public.clients c
    left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.registration_links l on l.workspace_id=c.workspace_id and l.id=c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id=c.workspace_id and m.client_id=c.id
    left join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
    left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
    where c.workspace_id=workspace_payment_queue.workspace_id
    group by c.id,s.id,l.price_minor,m.price_minor,l.currency,m.currency
  ), classified as (
    select b.*,case when b.approval_state is distinct from 'approved' then 'notApproved'
      when b.subscription_id is not null and app_private.f22_refund_scope(workspace_payment_queue.workspace_id,b.subscription_id)='full' then 'refunded'
      when b.unpaid_minor>0 then 'installment' else 'paid' end payment_status
    from base b
  ), page as (
    select c.* from classified c
    where (workspace_payment_queue.status_filter='all' or c.payment_status=workspace_payment_queue.status_filter)
      and (workspace_payment_queue.cursor_id is null or coalesce(c.subscription_id,c.client_id)>workspace_payment_queue.cursor_id)
    order by coalesce(c.subscription_id,c.client_id) limit workspace_payment_queue.page_size+1
  ), numbered as (select row_number() over(order by coalesce(p.subscription_id,p.client_id)) rn,p.* from page p)
  select coalesce(jsonb_agg(jsonb_build_object('client_id',n.client_id,'subscription_id',n.subscription_id,
      'name',n.name,'approval_state',n.approval_state,'package_name',(select v.name_en from public.package_versions v
        where v.workspace_id=workspace_payment_queue.workspace_id and v.id=coalesce(
          (select sx.package_version_id from public.subscriptions sx where sx.workspace_id=workspace_payment_queue.workspace_id and sx.id=n.subscription_id),
          (select cx.package_version_id from public.clients cx where cx.workspace_id=workspace_payment_queue.workspace_id and cx.id=n.client_id))),
      'price_minor',n.price_minor::text,'currency',n.currency,'payment_status',n.payment_status,
      'unpaid_by_currency',case when n.subscription_id is null then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('currency',q.currency,'unpaid_minor',q.unpaid_minor::text) order by q.currency)
        from (select i.currency,sum(i.amount_minor)::bigint unpaid_minor
          from public.subscription_installments i
          left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
          where i.workspace_id=workspace_payment_queue.workspace_id and i.subscription_id=n.subscription_id
            and tail.kind is distinct from 'collection' and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
          group by i.currency) q),'[]'::jsonb) end) order by n.rn) filter(where n.rn<=workspace_payment_queue.page_size),'[]'::jsonb),
      count(*)>workspace_payment_queue.page_size,
      (array_agg(coalesce(n.subscription_id,n.client_id) order by n.rn) filter(where n.rn<=workspace_payment_queue.page_size))[workspace_payment_queue.page_size]
    into items,more,next_id from numbered n;
  with row_balances as (
    select c.approval_state,s.id subscription_id,
      (app_private.f22_refund_scope(c.workspace_id,s.id)='full') has_full_refund,
      coalesce(sum(i.amount_minor) filter(where tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)),0)::bigint unpaid_minor
    from public.clients c left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
    left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
    where c.workspace_id=workspace_payment_queue.workspace_id group by c.id,s.id
  ), classified_rows as (
    select case when approval_state is distinct from 'approved' then 'notApproved'
      when has_full_refund then 'refunded'
      when unpaid_minor>0 then 'installment' else 'paid' end payment_status
    from row_balances
  ) select jsonb_build_object('all',count(*)::integer,
    'installment',count(*) filter(where payment_status='installment')::integer,
    'paid',count(*) filter(where payment_status='paid')::integer,
    'refunded',count(*) filter(where payment_status='refunded')::integer,
    'notApproved',count(*) filter(where payment_status='notApproved')::integer) into totals from classified_rows;
  select coalesce(jsonb_agg(jsonb_build_object('currency',q.currency,'unpaid_minor',q.amount::text) order by q.currency),'[]'::jsonb)
    into unpaid_totals from (select i.currency,sum(i.amount_minor) amount from public.subscription_installments i
      join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
      left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
      where i.workspace_id=workspace_payment_queue.workspace_id and tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations x where x.workspace_id=i.workspace_id and x.obligation_id=i.id)
      group by i.currency) q;
  return jsonb_build_object('status','ok','items',items,'next_cursor',case when more then next_id else null end,'totals',totals,'unpaid_totals',unpaid_totals);
end $$;
alter function public.workspace_payment_queue(uuid,text,uuid,integer) owner to postgres;
revoke all on function public.workspace_payment_queue(uuid,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_payment_queue(uuid,text,uuid,integer) to authenticated;

-- The legacy three-argument F13 queue represents outstanding obligations only.
create or replace function public.workspace_payment_queue(workspace_id uuid,cursor_id uuid default null,page_size integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  result:=public.workspace_payment_queue(workspace_id,'installment',cursor_id,page_size);
  if result->>'status'<>'ok' then return result; end if;
  return jsonb_build_object('status','ok','items',result->'items','next_cursor',result->'next_cursor','totals',result->'unpaid_totals');
end $$;
alter function public.workspace_payment_queue(uuid,uuid,integer) owner to postgres;
revoke all on function public.workspace_payment_queue(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_payment_queue(uuid,uuid,integer) to authenticated;
notify pgrst,'reload schema';
