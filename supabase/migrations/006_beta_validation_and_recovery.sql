-- 006_beta_validation_and_recovery.sql
-- Closed-Beta Upgrade:
-- 1. Soft-delete support on goals (deleted_at)
-- 2. Server-enforced anti-spam guard on log_goal_deposit (10s cooldown, 5/goal/IST day) + deposit_id return
-- 3. Mistake recovery RPCs: delete_active_goal & undo_goal_deposit
-- 4. Append-only user_events table & validated log_user_event RPC

-- 1. Soft-delete column on goals
alter table public.goals
  add column if not exists deleted_at timestamptz;

create index if not exists idx_goals_user_deleted
  on public.goals (user_id, deleted_at);

-- 2. Append-only user_events table
create table if not exists public.user_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_name text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  event_date_ist date not null default (now() at time zone 'Asia/Kolkata')::date
);

create index if not exists idx_user_events_user_created
  on public.user_events (user_id, created_at desc);

create index if not exists idx_user_events_user_date
  on public.user_events (user_id, event_date_ist);

alter table public.user_events enable row level security;

revoke insert, update, delete on public.user_events from anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_events'
      and policyname = 'Users can view own events'
  ) then
    create policy "Users can view own events"
      on public.user_events
      for select
      to authenticated
      using (auth.uid() = user_id);
  end if;
end $$;

-- 3. Validated, rate-guarded event logging RPC
create or replace function public.log_user_event(
  p_event_name text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meta jsonb := coalesce(p_metadata, '{}'::jsonb);
  v_recent_count integer := 0;
begin
  if v_uid is null then
    return;
  end if;

  if p_event_name not in (
    'app_session_started',
    'tab_viewed',
    'link_fetch_attempted',
    'starter_chip_selected',
    'goal_deleted',
    'deposit_undone',
    'withdraw_sheet_opened',
    'withdraw_kept_goal',
    'learn_card_expanded',
    'reminder_action',
    'install_prompt_action'
  ) then
    raise exception 'Invalid event name';
  end if;

  if jsonb_typeof(v_meta) <> 'object' then
    v_meta := '{}'::jsonb;
  end if;

  if octet_length(v_meta::text) > 512 then
    raise exception 'Event metadata too large';
  end if;

  -- Silent rate guard: max 60 events per user per minute
  select count(*)::integer into v_recent_count
  from public.user_events
  where user_id = v_uid
    and created_at >= now() - interval '1 minute';

  if v_recent_count >= 60 then
    return;
  end if;

  insert into public.user_events (
    user_id,
    event_name,
    metadata,
    event_date_ist
  ) values (
    v_uid,
    p_event_name,
    v_meta,
    (now() at time zone 'Asia/Kolkata')::date
  );
end;
$$;

revoke all on function public.log_user_event(text, jsonb) from public;
grant execute on function public.log_user_event(text, jsonb) to authenticated;

-- 4. Update log_goal_deposit with anti-spam guards, deleted_at check, and deposit_id return
create or replace function public.log_goal_deposit(
  p_goal_id uuid,
  p_amount_paise integer,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_goal public.goals;
  v_parking_spot text;
  v_deposit_id uuid;
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_last_deposit_at timestamptz;
  v_today_count integer := 0;
  v_expected_date date;
  v_day date;
  v_streak_days integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_idempotency_key is null then
    raise exception 'Idempotency key is required';
  end if;

  if p_amount_paise is null or p_amount_paise < 1000 or p_amount_paise > 5000000 then
    raise exception 'Deposit amount must be between ₹10 and ₹50,000';
  end if;

  -- Lock the goal row strictly owned by auth.uid() and not soft-deleted
  select * into v_goal
  from public.goals
  where id = p_goal_id
    and user_id = v_uid
    and deleted_at is null
  for update;

  if not found then
    raise exception 'Goal not found';
  end if;

  if v_goal.status <> 'active' then
    raise exception 'Deposits can only be logged to active goals';
  end if;

  -- Anti-spam guard 1: 10-second per-goal cooldown
  select max(created_at) into v_last_deposit_at
  from public.deposits
  where goal_id = p_goal_id
    and user_id = v_uid;

  if v_last_deposit_at is not null and (now() - v_last_deposit_at) < interval '10 seconds' then
    raise exception 'Please wait a few seconds before logging another deposit.';
  end if;

  -- Anti-spam guard 2: 5 deposits per goal per IST day soft cap
  select count(*)::integer into v_today_count
  from public.deposits
  where goal_id = p_goal_id
    and user_id = v_uid
    and deposit_date_ist = v_today_ist;

  if v_today_count >= 5 then
    raise exception 'Daily limit of 5 deposits reached for this goal. Come back tomorrow!';
  end if;

  select parking_spot into v_parking_spot
  from public.profiles
  where id = v_uid;

  if v_parking_spot is null then
    raise exception 'Set a parking spot before logging deposits';
  end if;

  insert into public.deposits (
    goal_id,
    user_id,
    amount_paise,
    parking_spot_snapshot,
    idempotency_key,
    deposit_date_ist
  ) values (
    p_goal_id,
    v_uid,
    p_amount_paise,
    v_parking_spot,
    p_idempotency_key,
    v_today_ist
  )
  on conflict (user_id, goal_id, idempotency_key) do nothing
  returning id into v_deposit_id;

  if v_deposit_id is not null then
    update public.goals
    set
      saved_paise = saved_paise + p_amount_paise,
      status = case
        when saved_paise + p_amount_paise >= target_paise then 'unlocked'
        else 'active'
      end,
      unlocked_at = case
        when saved_paise + p_amount_paise >= target_paise then coalesce(unlocked_at, now())
        else unlocked_at
      end,
      updated_at = now()
    where id = p_goal_id
      and user_id = v_uid
    returning * into v_goal;
  end if;

  -- Compute consecutive IST deposit streak across non-deleted goals
  v_expected_date := v_today_ist;
  if not exists (
    select 1
    from public.deposits d
    join public.goals g on g.id = d.goal_id
    where d.user_id = v_uid
      and g.deleted_at is null
      and d.deposit_date_ist = v_today_ist
  ) then
    v_expected_date := v_today_ist - 1;
  end if;

  for v_day in
    select distinct d.deposit_date_ist
    from public.deposits d
    join public.goals g on g.id = d.goal_id
    where d.user_id = v_uid
      and g.deleted_at is null
      and d.deposit_date_ist <= v_expected_date
    order by d.deposit_date_ist desc
  loop
    exit when v_day <> v_expected_date;
    v_streak_days := v_streak_days + 1;
    v_expected_date := v_expected_date - 1;
  end loop;

  return jsonb_build_object(
    'goal', row_to_json(v_goal),
    'deposit_id', v_deposit_id,
    'deposit_created', (v_deposit_id is not null),
    'streak_days', v_streak_days,
    'parking_spot', v_parking_spot
  );
end;
$$;

revoke all on function public.log_goal_deposit(uuid, integer, uuid) from public;
grant execute on function public.log_goal_deposit(uuid, integer, uuid) to authenticated;

-- 5. Guard complete_goal_checkout against soft-deleted goals
create or replace function public.complete_goal_checkout(
  p_goal_id uuid,
  p_intent_type text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_goal public.goals;
  v_fee_paise integer := 0;
  v_next_status text;
  v_intent public.checkout_intents;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_intent_type not in ('affiliate_checkout', 'cash_withdraw') then
    raise exception 'Invalid checkout intent type';
  end if;

  select * into v_goal
  from public.goals
  where id = p_goal_id
    and user_id = v_uid
    and deleted_at is null
  for update;

  if not found then
    raise exception 'Goal not found';
  end if;

  if v_goal.status <> 'unlocked' or v_goal.saved_paise < v_goal.target_paise then
    raise exception 'Goal must be unlocked at 100%% before checkout';
  end if;

  if p_intent_type = 'cash_withdraw' then
    v_fee_paise := round(v_goal.saved_paise * 0.025)::integer;
    v_next_status := 'withdrawn';
  else
    v_fee_paise := 0;
    v_next_status := 'completed';
  end if;

  insert into public.checkout_intents (
    goal_id,
    user_id,
    intent_type,
    amount_paise,
    fee_paise
  ) values (
    p_goal_id,
    v_uid,
    p_intent_type,
    v_goal.saved_paise,
    v_fee_paise
  )
  returning * into v_intent;

  update public.goals
  set
    status = v_next_status,
    updated_at = now()
  where id = p_goal_id
    and user_id = v_uid
  returning * into v_goal;

  return jsonb_build_object(
    'goal', row_to_json(v_goal),
    'intent', row_to_json(v_intent)
  );
end;
$$;

revoke all on function public.complete_goal_checkout(uuid, text) from public;
grant execute on function public.complete_goal_checkout(uuid, text) to authenticated;

-- 6. Mistake Recovery: Soft-delete active or unlocked goal
create or replace function public.delete_active_goal(
  p_goal_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_goal public.goals;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_goal
  from public.goals
  where id = p_goal_id
    and user_id = v_uid
    and deleted_at is null
  for update;

  if not found then
    raise exception 'Goal not found';
  end if;

  if v_goal.status not in ('active', 'unlocked') then
    raise exception 'Only active or unlocked goals can be deleted';
  end if;

  update public.goals
  set
    deleted_at = now(),
    updated_at = now()
  where id = p_goal_id
    and user_id = v_uid
  returning * into v_goal;

  insert into public.user_events (user_id, event_name, metadata, event_date_ist)
  values (
    v_uid,
    'goal_deleted',
    jsonb_build_object('goal_id', p_goal_id, 'status_before', v_goal.status),
    (now() at time zone 'Asia/Kolkata')::date
  );

  return jsonb_build_object('deleted', true, 'goal_id', p_goal_id);
end;
$$;

revoke all on function public.delete_active_goal(uuid) from public;
grant execute on function public.delete_active_goal(uuid) to authenticated;

-- 7. Mistake Recovery: Undo a recent deposit (within 60s server window)
create or replace function public.undo_goal_deposit(
  p_deposit_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deposit public.deposits;
  v_goal public.goals;
  v_new_saved integer;
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_expected_date date;
  v_day date;
  v_streak_days integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_deposit
  from public.deposits
  where id = p_deposit_id
    and user_id = v_uid
  for update;

  if not found then
    raise exception 'Deposit not found';
  end if;

  if (now() - v_deposit.created_at) > interval '60 seconds' then
    raise exception 'Undo window has expired';
  end if;

  select * into v_goal
  from public.goals
  where id = v_deposit.goal_id
    and user_id = v_uid
  for update;

  if not found or v_goal.deleted_at is not null then
    raise exception 'Goal not found';
  end if;

  if v_goal.status in ('completed', 'withdrawn') then
    raise exception 'Cannot undo deposit on a completed or withdrawn goal';
  end if;

  delete from public.deposits
  where id = p_deposit_id
    and user_id = v_uid;

  v_new_saved := greatest(0, v_goal.saved_paise - v_deposit.amount_paise);

  update public.goals
  set
    saved_paise = v_new_saved,
    status = case
      when v_new_saved >= target_paise then 'unlocked'
      else 'active'
    end,
    unlocked_at = case
      when v_new_saved >= target_paise then unlocked_at
      else null
    end,
    updated_at = now()
  where id = v_goal.id
    and user_id = v_uid
  returning * into v_goal;

  -- Recalculate consecutive IST deposit streak strictly from remaining deposits on non-deleted goals
  v_expected_date := v_today_ist;
  if not exists (
    select 1
    from public.deposits d
    join public.goals g on g.id = d.goal_id
    where d.user_id = v_uid
      and g.deleted_at is null
      and d.deposit_date_ist = v_today_ist
  ) then
    v_expected_date := v_today_ist - 1;
  end if;

  for v_day in
    select distinct d.deposit_date_ist
    from public.deposits d
    join public.goals g on g.id = d.goal_id
    where d.user_id = v_uid
      and g.deleted_at is null
      and d.deposit_date_ist <= v_expected_date
    order by d.deposit_date_ist desc
  loop
    exit when v_day <> v_expected_date;
    v_streak_days := v_streak_days + 1;
    v_expected_date := v_expected_date - 1;
  end loop;

  insert into public.user_events (user_id, event_name, metadata, event_date_ist)
  values (
    v_uid,
    'deposit_undone',
    jsonb_build_object('goal_id', v_goal.id, 'amount_paise', v_deposit.amount_paise),
    v_today_ist
  );

  return jsonb_build_object(
    'goal', row_to_json(v_goal),
    'streak_days', v_streak_days,
    'undone_amount_paise', v_deposit.amount_paise
  );
end;
$$;

revoke all on function public.undo_goal_deposit(uuid) from public;
grant execute on function public.undo_goal_deposit(uuid) to authenticated;
