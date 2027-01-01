-- T02-B R7: `due` on a week that is sent and not reviewed, by the one rule of a waiting check-in (coach_checkin_gym): the open
-- window's deadline, or 24 hours after sending where there never was a window. No open window after one, or an open dispute:
-- the check-in is nobody's work, so no `due`. coach_client_rows, coach_client_file and coach_client_terms all answer through this.
-- Weeks as a coach may see them. Who reviewed is never said: only whether it was me. A refusal and its reason are told for my
-- own report or my own client.
create or replace function app_private.coach_weeks(p_workspace_id uuid, p_actor uuid, p_mine boolean, p_weeks jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app_private.only_keys(w.v, array['id', 'on', 'until', 'sent', 'seen'])
      || jsonb_build_object('by_me', coalesce(w.v->>'by' = p_actor::text, false))
      || coalesce((select jsonb_build_object('due', coalesce(rw.deadline_at, s.submitted_at + interval '24 hours'))
        from app_private.form_submissions s
        left join app_private.responsibility_windows rw on rw.workspace_id = s.workspace_id and rw.task_kind = 'checkin'
          and rw.task_id = s.assignment_id and rw.ended_at is null
        where s.workspace_id = p_workspace_id and s.assignment_id = (w.v->>'id')::uuid and w.v->>'seen' is null
          and (rw.id is not null or not exists (select 1 from app_private.responsibility_windows x
            where x.workspace_id = p_workspace_id and x.task_kind = 'checkin' and x.task_id = s.assignment_id))
          and not exists (select 1 from app_private.workforce_checkin_disputes d
            left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
            where d.workspace_id = p_workspace_id and d.assignment_id = s.assignment_id and r.id is null)), '{}'::jsonb)
      || coalesce((select jsonb_build_object('mark', f.state, 'why', f.reason) from app_private.checkin_followups f
        where f.workspace_id = p_workspace_id and f.assignment_id = (w.v->>'id')::uuid and (p_mine or f.reported_by = p_actor)), '{}'::jsonb)
    order by w.n), '[]'::jsonb)
  from jsonb_array_elements(p_weeks) with ordinality w(v, n)
$$;
notify pgrst, 'reload schema';
