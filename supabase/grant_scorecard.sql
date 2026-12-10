-- Read-Only Grant Scorecard Query (Run in Supabase SQL Editor)
-- Outputs Persona (income_rhythm) x Loan Exposure metrics for closed-beta proof:
--   1. Total signups who completed behavioural onboarding
--   2. Activation Rate (% creating >= 1 goal)
--   3. Total Goal Value (sum of target INR)
--   4. Day-7 Habit Retention (% logging deposits on >= 3 distinct IST days within first 7 days of signup)
--   5. Checkout Intent Split (Buy Product 0% Fee vs. Withdraw Cash)
--   6. Repeat Goal Rate (% creating >= 2 goals)
--   7. Top Money Leak per Persona x Loan Exposure cohort (plus standalone Money Leak summary below)

with user_goals as (
  select
    user_id,
    count(*)::int as goal_count,
    coalesce(sum(target_paise), 0)::bigint as total_target_paise
  from public.goals
  where deleted_at is null
  group by user_id
),
user_first7_deposits as (
  select
    p.id as user_id,
    count(distinct d.deposit_date_ist)::int as distinct_days_first_7d
  from public.profiles p
  join public.deposits d
    on d.user_id = p.id
   and d.deposit_date_ist >= (p.created_at at time zone 'Asia/Kolkata')::date
   and d.deposit_date_ist <= ((p.created_at at time zone 'Asia/Kolkata')::date + 6)
  where p.onboarding_completed_at is not null
  group by p.id
),
user_checkouts as (
  select
    user_id,
    count(*) filter (where intent_type = 'affiliate_checkout')::int as buy_count,
    count(*) filter (where intent_type = 'cash_withdraw')::int as withdraw_count
  from public.checkout_intents
  group by user_id
)
select
  p.income_rhythm,
  p.loan_exposure,
  mode() within group (order by p.money_leak) as top_money_leak,
  count(p.id)::int as completed_signups,
  count(p.id) filter (where coalesce(ug.goal_count, 0) >= 1)::int as activated_users,
  round(
    100.0 * count(p.id) filter (where coalesce(ug.goal_count, 0) >= 1)
    / nullif(count(p.id), 0),
    1
  ) as activation_rate_pct,
  round(coalesce(sum(ug.total_target_paise), 0) / 100.0, 0)::bigint as total_goal_value_inr,
  count(p.id) filter (where coalesce(uf7.distinct_days_first_7d, 0) >= 3)::int as day7_habit_users,
  round(
    100.0 * count(p.id) filter (where coalesce(uf7.distinct_days_first_7d, 0) >= 3)
    / nullif(count(p.id), 0),
    1
  ) as day7_retention_pct,
  coalesce(sum(uc.buy_count), 0)::int as checkout_buy_0_fee_count,
  coalesce(sum(uc.withdraw_count), 0)::int as checkout_withdraw_cash_count,
  round(
    100.0 * coalesce(sum(uc.buy_count), 0)
    / nullif(coalesce(sum(uc.buy_count), 0) + coalesce(sum(uc.withdraw_count), 0), 0),
    1
  ) as buy_0_fee_pct,
  round(
    100.0 * coalesce(sum(uc.withdraw_count), 0)
    / nullif(coalesce(sum(uc.buy_count), 0) + coalesce(sum(uc.withdraw_count), 0), 0),
    1
  ) as withdraw_cash_pct,
  count(p.id) filter (where coalesce(ug.goal_count, 0) >= 2)::int as repeat_goal_users,
  round(
    100.0 * count(p.id) filter (where coalesce(ug.goal_count, 0) >= 2)
    / nullif(count(p.id), 0),
    1
  ) as repeat_goal_rate_pct
from public.profiles p
left join user_goals ug on ug.user_id = p.id
left join user_first7_deposits uf7 on uf7.user_id = p.id
left join user_checkouts uc on uc.user_id = p.id
where p.onboarding_completed_at is not null
group by p.income_rhythm, p.loan_exposure
order by p.income_rhythm, p.loan_exposure;
