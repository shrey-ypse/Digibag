-- Read-Only User-Wise Habit & SNBL Validation Queries (Run in Supabase SQL Editor)
-- Query 1: Per-User Validation Scorecard (1 row per user)
-- Query 2: Single-User Chronological Timeline (parameterized by email)

-- ============================================================================
-- QUERY 1: Per-User Validation Scorecard (1 row per user)
-- ============================================================================
with user_goals_agg as (
  select
    g.user_id,
    count(*) filter (where g.deleted_at is null and g.target_paise < 100000)::int as goals_low_under_1k,
    count(*) filter (where g.deleted_at is null and g.target_paise >= 100000 and g.target_paise <= 300000)::int as goals_mid_1k_3k,
    count(*) filter (where g.deleted_at is null and g.target_paise > 300000)::int as goals_high_over_3k,
    round(coalesce(sum(g.target_paise) filter (where g.deleted_at is null), 0) / 100.0, 0)::bigint as total_target_inr,
    round(coalesce(sum(g.saved_paise) filter (where g.deleted_at is null), 0) / 100.0, 0)::bigint as net_saved_inr,
    count(*) filter (where g.deleted_at is null and g.status in ('unlocked', 'completed', 'withdrawn'))::int as goals_unlocked,
    count(*) filter (where g.deleted_at is not null)::int as goals_deleted
  from public.goals g
  group by g.user_id
),
goal_deposit_stats as (
  select
    g.user_id,
    g.id as goal_id,
    g.status,
    g.unlocked_at,
    count(distinct d.deposit_date_ist)::int as distinct_deposit_days,
    min(d.created_at) as first_deposit_at,
    max(d.created_at) as last_deposit_at
  from public.goals g
  join public.deposits d on d.goal_id = g.id
  where g.deleted_at is null
  group by g.user_id, g.id, g.status, g.unlocked_at
),
user_goal_proof as (
  select
    user_id,
    count(*) filter (where distinct_deposit_days >= 3)::int as verified_multi_day_goals,
    count(*) filter (
      where status in ('unlocked', 'completed', 'withdrawn')
        and (
          distinct_deposit_days = 1
          or extract(epoch from (coalesce(unlocked_at, last_deposit_at) - first_deposit_at)) < 300
        )
    )::int as speed_run_test_goals
  from goal_deposit_stats
  group by user_id
),
user_deposit_gaps as (
  select
    d.user_id,
    d.created_at,
    lag(d.created_at) over (partition by d.user_id order by d.created_at) as prev_created_at
  from public.deposits d
  join public.goals g on g.id = d.goal_id
  where g.deleted_at is null
),
user_avg_gap as (
  select
    user_id,
    round(avg(extract(epoch from (created_at - prev_created_at)) / 3600.0)::numeric, 1) as avg_hours_between_deposits
  from user_deposit_gaps
  where prev_created_at is not null
  group by user_id
),
user_deposit_days as (
  select
    p.id as user_id,
    count(distinct d.deposit_date_ist)::int as deposit_ist_days,
    bool_or(d.deposit_date_ist = (p.created_at at time zone 'Asia/Kolkata')::date + 2) as d3_retained,
    bool_or(d.deposit_date_ist = (p.created_at at time zone 'Asia/Kolkata')::date + 6) as d7_retained,
    bool_or(d.deposit_date_ist = (p.created_at at time zone 'Asia/Kolkata')::date + 13) as d14_retained
  from public.profiles p
  left join public.deposits d on d.user_id = p.id
  left join public.goals g on g.id = d.goal_id and g.deleted_at is null
  group by p.id
),
user_checkouts as (
  select
    user_id,
    count(*) filter (where intent_type = 'affiliate_checkout')::int as checkout_0pct_clicked,
    count(*) filter (where intent_type = 'cash_withdraw')::int as cash_withdrawn
  from public.checkout_intents
  group by user_id
),
user_events_agg as (
  select
    user_id,
    count(distinct event_date_ist)::int as active_ist_days,
    max(created_at at time zone 'Asia/Kolkata') as last_seen_ist,
    count(*) filter (where event_name = 'withdraw_kept_goal')::int as withdraw_kept_goal,
    max(metadata->>'action') filter (where event_name = 'reminder_action' and metadata->>'action' in ('gcal', 'ics')) as reminder_set_type,
    bool_or(event_name = 'install_prompt_action' and metadata->>'action' = 'installed') as pwa_installed,
    count(*) filter (where event_name = 'app_session_started' and (metadata->>'is_standalone')::boolean is true)::int as standalone_sessions,
    count(*) filter (where event_name = 'link_fetch_attempted')::int as link_fetch_hits,
    count(*) filter (where event_name = 'link_fetch_attempted' and metadata->>'tier_or_status' = 'fallback')::int as link_fallback_count,
    count(*) filter (where event_name = 'deposit_undone')::int as deposits_undone
  from public.user_events
  group by user_id
),
user_learn as (
  select
    user_id,
    count(*)::int as learn_cards_read
  from public.learn_progress
  group by user_id
),
distinct_deposit_dates as (
  select distinct
    d.user_id,
    d.deposit_date_ist
  from public.deposits d
  join public.goals g on g.id = d.goal_id
  where g.deleted_at is null
),
streak_groups as (
  select
    user_id,
    deposit_date_ist,
    deposit_date_ist - (row_number() over (partition by user_id order by deposit_date_ist))::int as grp
  from distinct_deposit_dates
),
streak_lengths as (
  select
    user_id,
    count(*)::int as streak_len
  from streak_groups
  group by user_id, grp
),
user_longest_streak as (
  select
    user_id,
    max(streak_len)::int as longest_streak
  from streak_lengths
  group by user_id
)
select
  p.email,
  (p.created_at at time zone 'Asia/Kolkata')::timestamp(0) as signup_ist,
  p.income_rhythm,
  p.loan_exposure,
  p.money_leak,
  p.parking_spot,
  coalesce(ue.active_ist_days, 0) as active_ist_days,
  coalesce(udd.deposit_ist_days, 0) as deposit_ist_days,
  round(
    100.0 * coalesce(udd.deposit_ist_days, 0)
    / greatest(1, ((now() at time zone 'Asia/Kolkata')::date - (p.created_at at time zone 'Asia/Kolkata')::date + 1)),
    1
  ) as consistency_pct,
  coalesce(udd.d3_retained, false) as d3_retained,
  coalesce(udd.d7_retained, false) as d7_retained,
  coalesce(udd.d14_retained, false) as d14_retained,
  coalesce(uls.longest_streak, 0) as longest_streak,
  uag.avg_hours_between_deposits,
  ue.last_seen_ist::timestamp(0) as last_seen_ist,
  coalesce(uga.goals_low_under_1k, 0) as goals_low_under_1k,
  coalesce(uga.goals_mid_1k_3k, 0) as goals_mid_1k_3k,
  coalesce(uga.goals_high_over_3k, 0) as goals_high_over_3k,
  coalesce(uga.total_target_inr, 0) as total_target_inr,
  coalesce(uga.net_saved_inr, 0) as net_saved_inr,
  coalesce(ugp.verified_multi_day_goals, 0) as verified_multi_day_goals,
  coalesce(ugp.speed_run_test_goals, 0) as speed_run_test_goals,
  coalesce(uga.goals_unlocked, 0) as goals_unlocked,
  coalesce(uc.checkout_0pct_clicked, 0) as checkout_0pct_clicked,
  coalesce(uc.cash_withdrawn, 0) as cash_withdrawn,
  coalesce(ue.withdraw_kept_goal, 0) as withdraw_kept_goal,
  ue.reminder_set_type,
  coalesce(ue.pwa_installed, false) as pwa_installed,
  coalesce(ue.standalone_sessions, 0) as standalone_sessions,
  coalesce(ul.learn_cards_read, 0) as learn_cards_read,
  coalesce(ue.link_fetch_hits, 0) as link_fetch_hits,
  coalesce(ue.link_fallback_count, 0) as link_fallback_count,
  coalesce(uga.goals_deleted, 0) as goals_deleted,
  coalesce(ue.deposits_undone, 0) as deposits_undone
from public.profiles p
left join user_goals_agg uga on uga.user_id = p.id
left join user_goal_proof ugp on ugp.user_id = p.id
left join user_avg_gap uag on uag.user_id = p.id
left join user_deposit_days udd on udd.user_id = p.id
left join user_checkouts uc on uc.user_id = p.id
left join user_events_agg ue on ue.user_id = p.id
left join user_learn ul on ul.user_id = p.id
left join user_longest_streak uls on uls.user_id = p.id
where p.onboarding_completed_at is not null
order by p.created_at desc;

-- ============================================================================
-- QUERY 2: Single-User Chronological Timeline (Replace email literal to inspect)
-- ============================================================================
with target_user as (
  select id
  from public.profiles
  where email = 'user@example.com'
  limit 1
)
select
  (created_at at time zone 'Asia/Kolkata')::timestamp(0) as ist_timestamp,
  source_type,
  action_name,
  details
from (
  select
    e.created_at,
    'event' as source_type,
    e.event_name as action_name,
    e.metadata::text as details
  from public.user_events e
  join target_user u on u.id = e.user_id

  union all

  select
    d.created_at,
    'deposit' as source_type,
    'deposit_logged' as action_name,
    jsonb_build_object('goal_id', d.goal_id, 'amount_inr', round(d.amount_paise / 100.0, 0), 'spot', d.parking_spot_snapshot)::text as details
  from public.deposits d
  join target_user u on u.id = d.user_id

  union all

  select
    g.created_at,
    'goal' as source_type,
    'goal_created' as action_name,
    jsonb_build_object('goal_id', g.id, 'title', g.title, 'target_inr', round(g.target_paise / 100.0, 0))::text as details
  from public.goals g
  join target_user u on u.id = g.user_id

  union all

  select
    g.unlocked_at as created_at,
    'goal' as source_type,
    'goal_unlocked' as action_name,
    jsonb_build_object('goal_id', g.id, 'title', g.title)::text as details
  from public.goals g
  join target_user u on u.id = g.user_id
  where g.unlocked_at is not null
) timeline
order by ist_timestamp desc;
