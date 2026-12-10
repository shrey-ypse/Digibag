-- Slice 3: Checkout Intents, Learn Progress, Profile Parking Spot RPC & Strict Lockdown

-- 1. Checkout Intents (permanent audit log of Buy 0%-Fee vs. Cash Withdraw)
create table if not exists public.checkout_intents (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null unique references public.goals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  intent_type text not null check (intent_type in ('affiliate_checkout', 'cash_withdraw')),
  goal_amount_paise integer not null check (goal_amount_paise > 0),
  simulated_fee_paise integer not null default 0 check (simulated_fee_paise >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_checkout_intents_user_created
  on public.checkout_intents (user_id, created_at desc);

alter table public.checkout_intents enable row level security;

revoke all on table public.checkout_intents from anon;
revoke insert, update, delete on table public.checkout_intents from authenticated;
grant select on table public.checkout_intents to authenticated;

drop policy if exists "Users can read own checkout intents" on public.checkout_intents;
create policy "Users can read own checkout intents"
  on public.checkout_intents
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 2. Learn Progress (Got it toggles across the 5 editorial cards)
create table if not exists public.learn_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  card_slug text not null check (card_slug in (
    'cibil_wreck',
    'apr_math',
    'upi_drain',
    'digital_gold_gst',
    'ten_day_rule'
  )),
  acknowledged_at timestamptz not null default now(),
  primary key (user_id, card_slug)
);

alter table public.learn_progress enable row level security;

revoke all on table public.learn_progress from anon;
revoke insert, update, delete on table public.learn_progress from authenticated;
grant select on table public.learn_progress to authenticated;

drop policy if exists "Users can read own learn progress" on public.learn_progress;
create policy "Users can read own learn progress"
  on public.learn_progress
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 3. Server-validated Checkout Intent RPC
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
  for update;

  if not found then
    raise exception 'Goal not found';
  end if;

  if v_goal.status <> 'unlocked' or v_goal.saved_paise < v_goal.target_paise then
    raise exception 'Goal must be unlocked at 100%% before checkout';
  end if;

  if p_intent_type = 'cash_withdraw' then
    -- 2.5% discipline fee capped at ₹199 (19,900 paise)
    v_fee_paise := least(round(v_goal.saved_paise * 0.025)::integer, 19900);
    v_next_status := 'withdrawn_cash';
  else
    v_fee_paise := 0;
    v_next_status := 'bought_0_fee';
  end if;

  insert into public.checkout_intents (
    goal_id,
    user_id,
    intent_type,
    goal_amount_paise,
    simulated_fee_paise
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
    completed_at = coalesce(completed_at, now()),
    updated_at = now()
  where id = p_goal_id
    and user_id = v_uid
  returning * into v_goal;

  return jsonb_build_object(
    'goal', row_to_json(v_goal),
    'checkout_intent', row_to_json(v_intent)
  );
end;
$$;

revoke all on function public.complete_goal_checkout(uuid, text) from public;
grant execute on function public.complete_goal_checkout(uuid, text) to authenticated;

-- 4. Toggle Learn Card Acknowledgment RPC
create or replace function public.toggle_learn_card(
  p_card_slug text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_card_slug not in (
    'cibil_wreck',
    'apr_math',
    'upi_drain',
    'digital_gold_gst',
    'ten_day_rule'
  ) then
    raise exception 'Invalid learn card identifier';
  end if;

  delete from public.learn_progress
  where user_id = v_uid
    and card_slug = p_card_slug;

  get diagnostics v_deleted = row_count;

  if v_deleted > 0 then
    return jsonb_build_object('card_slug', p_card_slug, 'acknowledged', false);
  end if;

  insert into public.learn_progress (user_id, card_slug)
  values (v_uid, p_card_slug);

  return jsonb_build_object('card_slug', p_card_slug, 'acknowledged', true);
end;
$$;

revoke all on function public.toggle_learn_card(text) from public;
grant execute on function public.toggle_learn_card(text) to authenticated;

-- 5. Update Parking Spot RPC (keeps direct PATCH on profiles revoked)
create or replace function public.update_parking_spot(
  p_parking_spot text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_parking_spot not in ('secondary_bank', 'upi_lite', 'physical_cash') then
    raise exception 'Invalid parking spot';
  end if;

  update public.profiles
  set
    parking_spot = p_parking_spot,
    updated_at = now()
  where id = v_uid
    and onboarding_completed_at is not null
  returning * into v_profile;

  if not found then
    raise exception 'Complete onboarding before updating parking spot';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.update_parking_spot(text) from public;
grant execute on function public.update_parking_spot(text) to authenticated;
