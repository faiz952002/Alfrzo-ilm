-- =====================================================================
-- Alfrzo Ilm migration 020_dashboards.sql                       *** NOT RUN ON PRODUCTION ***
-- Role dashboards: three READ-ONLY functions that return totals for the scholar dashboard and admin analytics.
--   * scholar_dashboard_stats(p_days): the signed-in scholar's OWN figures for the last p_days days (7..365):
--     rating, star counts, reviews (also hidden ones, counted apart), followers, answers, consultations by status,
--     calls (count, minutes, missed), money received for their consultations, refunded, net.
--   * scholar_earnings(p_limit, p_offset): the signed-in scholar's OWN paid consultations, newest first:
--     date, kind, length, amount, refunded, payment status, consultation status. No client name or id.
--     "Money received" is what clients paid for the scholar's consultations; there is no payout / commission
--     system in the app, so nothing here is a payout.
--   * admin_analytics(p_days): admins only (is_admin(): also two-step verification when an admin turned that on):
--     day-by-day counts (new users, questions, answers, consultations, money received / refunded, calls, minutes,
--     call requests) and totals, top categories, top scholars, how many questions were answered. Totals only:
--     no names of members, no e-mails, no payment ids.
--   The caller is always auth.uid(); nobody can ask for another scholar's figures. p_days is limited to 7..365 and
--   p_limit to 1..100, so no call can scan without bounds. No table is created or changed; no row is written.
-- Requires 019. Safe-run guard: refuses before 019 or a second time; changes nothing when it refuses. One transaction.
-- Rollback (never automatic): supabase/rollback/020_revert_dashboards.sql
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.call_requests') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '019_call_requests.sql';
  end if;
  if to_regprocedure('public.admin_analytics(integer)') is not null or to_regprocedure('public.scholar_dashboard_stats(integer)') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '020_dashboards.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- the scholar's own figures
-- ---------------------------------------------------------------------
create function public.scholar_dashboard_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); since timestamptz;
begin
  if me is null or not exists (select 1 from public.scholars where id = me) then
    raise exception 'FORBIDDEN: scholars only' using errcode = '42501';
  end if;
  if p_days is null or p_days < 7 or p_days > 365 then raise exception 'BAD_RANGE: 7 to 365 days' using errcode = '22023'; end if;
  since := now() - make_interval(days => p_days);
  return jsonb_build_object(
    'days', p_days,
    'rating_avg', (select round(avg(rating)::numeric, 1) from public.scholar_review_feed where scholar_id = me),
    'reviews', (select count(*) from public.scholar_review_feed where scholar_id = me),
    'reviews_hidden', (select count(*) from public.scholar_reviews where scholar_id = me and hidden),
    'stars', (select jsonb_object_agg(s, (select count(*) from public.scholar_review_feed r where r.scholar_id = me and r.rating = s))
                from generate_series(1, 5) s),
    'reviews_new', (select count(*) from public.scholar_reviews where scholar_id = me and created_at > since),
    'followers', (select count(*) from public.scholar_followers where scholar_id = me),
    'answers', (select count(*) from public.answers where scholar_id = me and status = 'published'),
    'answers_new', (select count(*) from public.answers where scholar_id = me and status = 'published' and created_at > since),
    'consultations', (select jsonb_build_object(
        'confirmed', count(*) filter (where status = 'confirmed'),
        'completed', count(*) filter (where status = 'completed'),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'waiting_payment', count(*) filter (where status = 'pending_payment'))
      from public.consultations where scholar_id = me and starts_at > since),
    'upcoming', (select count(*) from public.consultations where scholar_id = me and status = 'confirmed' and starts_at > now()),
    'calls', (select jsonb_build_object(
        'total', count(*),
        'answered', count(*) filter (where c.started_at is not null),
        'missed', count(*) filter (where p.status = 'missed'),
        'minutes', coalesce(round(sum(extract(epoch from (c.ended_at - c.started_at))) filter (where c.started_at is not null and c.ended_at is not null) / 60), 0))
      from public.call_participants p join public.calls c on c.id = p.call_id
     where p.user_id = me and c.created_at > since),
    'call_requests', (select jsonb_build_object(
        'accepted', count(*) filter (where status = 'accepted'),
        'declined', count(*) filter (where status = 'declined'),
        'expired', count(*) filter (where status = 'expired'))
      from public.call_requests where scholar_id = me and created_at > since),
    'money', (select jsonb_build_object(
        'received', coalesce(sum(y.amount_paise), 0),
        'refunded', coalesce(sum(y.refunded_paise), 0),
        'net', coalesce(sum(y.amount_paise - y.refunded_paise), 0),
        'paid_consultations', count(*))
      from public.payments y join public.consultations k on k.id = y.ref_id
     where y.purpose = 'consultation' and y.status in ('paid','refunded') and k.scholar_id = me and y.created_at > since)
  );
end $$;

create function public.scholar_earnings(p_limit int default 50, p_offset int default 0)
returns table (paid_at timestamptz, starts_at timestamptz, kind text, duration_min int, amount_paise int, refunded_paise int,
               payment_status text, consultation_status text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.scholars where id = me) then
    raise exception 'FORBIDDEN: scholars only' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'BAD_RANGE: limit 1 to 100' using errcode = '22023';
  end if;
  return query
    select y.created_at, k.starts_at, k.kind, k.duration_min, y.amount_paise, y.refunded_paise, y.status, k.status
      from public.payments y join public.consultations k on k.id = y.ref_id
     where y.purpose = 'consultation' and y.status in ('paid','refunded') and k.scholar_id = me
     order by y.created_at desc
     limit p_limit offset p_offset;
end $$;

-- ---------------------------------------------------------------------
-- admin analytics (totals only)
-- ---------------------------------------------------------------------
create function public.admin_analytics(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare since date; since_ts timestamptz;
begin
  if not public.is_admin() or exists (select 1 from public.profiles where id = auth.uid() and suspended) then
    raise exception 'FORBIDDEN: admins only' using errcode = '42501';
  end if;
  if p_days is null or p_days < 7 or p_days > 365 then raise exception 'BAD_RANGE: 7 to 365 days' using errcode = '22023'; end if;
  since := (now() at time zone 'Asia/Kolkata')::date - (p_days - 1);
  since_ts := since::timestamp at time zone 'Asia/Kolkata';   -- midnight in India on the first day
  return jsonb_build_object(
    'days', p_days, 'since', since, 'timezone', 'Asia/Kolkata',
    'series', (
      with d as (select generate_series(since, (now() at time zone 'Asia/Kolkata')::date, interval '1 day')::date as day),
      u as (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) n from public.profiles where created_at >= since_ts group by 1),
      q as (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) n from public.questions where created_at >= since_ts group by 1),
      a as (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) n from public.answers where status = 'published' and created_at >= since_ts group by 1),
      k as (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) n from public.consultations where status <> 'cancelled' and created_at >= since_ts group by 1),
      y as (select (created_at at time zone 'Asia/Kolkata')::date as day, sum(amount_paise) n from public.payments where status in ('paid','refunded') and created_at >= since_ts group by 1),
      r as (select (created_at at time zone 'Asia/Kolkata')::date as day, sum(amount_paise) n from public.payment_refunds where created_at >= since_ts group by 1),
      c as (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) n,
                   round(coalesce(sum(extract(epoch from (ended_at - started_at))) filter (where started_at is not null and ended_at is not null), 0) / 60) m
              from public.calls where created_at >= since_ts group by 1)
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'users', coalesce(u.n, 0), 'questions', coalesce(q.n, 0), 'answers', coalesce(a.n, 0),
               'consultations', coalesce(k.n, 0), 'received', coalesce(y.n, 0), 'refunded', coalesce(r.n, 0),
               'calls', coalesce(c.n, 0), 'call_minutes', coalesce(c.m, 0)) order by d.day), '[]'::jsonb)
        from d left join u using (day) left join q using (day) left join a using (day) left join k using (day)
               left join y using (day) left join r using (day) left join c using (day)),
    'totals', (select jsonb_build_object(
        'users', (select count(*) from public.profiles),
        'scholars', (select count(*) from public.scholars where verified),
        'premium', (select count(*) from public.subscriptions where status = 'active'),
        'questions_answered', (select count(*) from public.questions where status = 'answered' and created_at >= since_ts),
        'questions_asked', (select count(*) from public.questions where created_at >= since_ts),
        'received_premium', (select coalesce(sum(amount_paise), 0) from public.payments where purpose = 'premium' and status in ('paid','refunded') and created_at >= since_ts),
        'received_consultations', (select coalesce(sum(amount_paise), 0) from public.payments where purpose = 'consultation' and status in ('paid','refunded') and created_at >= since_ts),
        'refunded', (select coalesce(sum(amount_paise), 0) from public.payment_refunds where created_at >= since_ts),
        'refunds_due', (select count(*) from public.consultations where refund_due),
        'pending_questions', (select count(*) from public.questions where status = 'pending_review'),
        'pending_articles', (select count(*) from public.articles where status = 'pending'),
        'open_reports', (select count(*) from public.reports where status = 'open'),
        'pending_applications', (select count(*) from public.scholar_applications where status = 'pending'),
        'call_requests', (select jsonb_build_object(
            'accepted', count(*) filter (where status = 'accepted'), 'declined', count(*) filter (where status = 'declined'),
            'expired', count(*) filter (where status = 'expired'), 'cancelled', count(*) filter (where status = 'cancelled'))
          from public.call_requests where created_at >= since_ts))),
    'top_categories', (select coalesce(jsonb_agg(x order by x->>'questions' desc), '[]'::jsonb) from (
        select jsonb_build_object('id', c.id, 'name_en', c.name_en, 'name_hi', c.name_hi, 'questions', count(q.id)) x
          from public.categories c join public.questions q on q.category_id = c.id and q.created_at >= since_ts
         group by c.id order by count(q.id) desc limit 8) t),
    'top_scholars', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select jsonb_build_object('id', s.id, 'name', p.display_name,
                 'consultations', (select count(*) from public.consultations k where k.scholar_id = s.id and k.status in ('confirmed','completed') and k.created_at >= since_ts),
                 'answers', (select count(*) from public.answers a where a.scholar_id = s.id and a.status = 'published' and a.created_at >= since_ts),
                 'rating_avg', (select round(avg(r.rating)::numeric, 1) from public.scholar_review_feed r where r.scholar_id = s.id),
                 'reviews', (select count(*) from public.scholar_review_feed r where r.scholar_id = s.id)) x
          from public.scholars s join public.profiles p on p.id = s.id
         where s.verified
         order by (select count(*) from public.consultations k where k.scholar_id = s.id and k.status in ('confirmed','completed') and k.created_at >= since_ts) desc,
                  (select count(*) from public.answers a where a.scholar_id = s.id and a.status = 'published' and a.created_at >= since_ts) desc
         limit 8) t)
  );
end $$;

revoke all on function public.scholar_dashboard_stats(int), public.scholar_earnings(int, int), public.admin_analytics(int) from public, anon, authenticated;
grant execute on function public.scholar_dashboard_stats(int), public.scholar_earnings(int, int), public.admin_analytics(int) to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_020_applied', '020_dashboards', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('anon', 'public.admin_analytics(integer)', 'execute')
     or has_function_privilege('anon', 'public.scholar_dashboard_stats(integer)', 'execute')
     or has_function_privilege('anon', 'public.scholar_earnings(integer, integer)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: visitors must not run the dashboard functions. Nothing was changed.';
  end if;
  if exists (select 1 from pg_proc where oid in ('public.admin_analytics(integer)'::regprocedure, 'public.scholar_dashboard_stats(integer)'::regprocedure,
                                                 'public.scholar_earnings(integer, integer)'::regprocedure) and provolatile <> 's') then
    raise exception 'SELF_CHECK_FAILED: the dashboard functions must be read-only (STABLE). Nothing was changed.';
  end if;
end $$;

commit;
