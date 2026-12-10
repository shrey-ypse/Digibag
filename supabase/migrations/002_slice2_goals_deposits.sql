-- Slice 2: Goals, Append-Only Deposits Ledger, Strict RLS & Atomic Double-Tap-Safe RPCs

-- 1. Track Step 4 completion on profiles
alter table public.profiles
  add column if not exists first_goal_completed_at timestamptz;

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
as $$
begin
  new.id := old.id;
  new.email := old.email;
  new.created_at := old.created_at;
  new.updated_at := now();

  if old.onboarding_completed_at is not null then
    new.onboarding_completed_at := old.onboarding_completed_at;
  end if;

  if old.first_goal_completed_at is not null then
    new.first_goal_completed_at := old.first_goal_completed_at;
  end if;

  if new.onboarding_completed_at is not null then
    if new.income_rhythm is null
       or new.loan_exposure is null
       or new.desire_category is null
       or new.parking_spot is null then
      raise exception 'Cannot complete onboarding without all behavioural fields';
    end if;
  end if;

  if new.first_goal_completed_at is not null and new.onboarding_completed_at is null then
    raise exception 'Cannot complete first goal before behavioural onboarding';
  end if;

  return new;
end;
$$;

-- 2. Goals table (server-maintained balances & status transitions)
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  product_url text null check (product_url is null or product_url ~* '^https?://'),
  merchant_domain text not null default 'Manual Entry',
  image_url text null check (image_url is null or image_url ~ '^https://'),
  target_paise integer not null check (target_paise between 10000 and 50000000),
  saved_paise integer not null default 0 check (saved_paise >= 0),
  target_days integer not null check (target_days between 1 and 365),
  status text not null default 'active' check (status in ('active', 'unlocked', 'bought_0_fee', 'withdrawn_cash')),
  unlocked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_goals_user_status_created
  on public.goals (user_id, status, created_at desc);

alter table public.goals enable row level security;

revoke all on table public.goals from anon;
revoke insert, update, delete on table public.goals from authenticated;
grant select on table public.goals to authenticated;

drop policy if exists "Users can read own goals" on public.goals;
create policy "Users can read own goals"
  on public.goals
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 3. Append-only deposits ledger (idempotent & IST-anchored)
create table if not exists public.deposits (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_paise integer not null check (amount_paise between 1000 and 5000000),
  parking_spot_snapshot text not null check (parking_spot_snapshot in ('secondary_bank', 'upi_lite', 'physical_cash')),
  idempotency_key uuid not null,
  deposit_date_ist date not null default ((now() at time zone 'Asia/Kolkata')::date),
  created_at timestamptz not null default now(),
  unique (user_id, goal_id, idempotency_key)
);

create index if not exists idx_deposits_user_date_ist
  on public.deposits (user_id, deposit_date_ist desc);

create index if not exists idx_deposits_goal_created
  on public.deposits (goal_id, created_at desc);

alter table public.deposits enable row level security;

revoke all on table public.deposits from anon;
revoke insert, update, delete on table public.deposits from authenticated;
grant select on table public.deposits to authenticated;

drop policy if exists "Users can read own deposits" on public.deposits;
create policy "Users can read own deposits"
  on public.deposits
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 4. Server-enforced goal creation RPC (handles Step 4 completion + Add Goal)
create or replace function public.create_goal(
  p_title text,
  p_product_url text,
  p_merchant_domain text,
  p_image_url text,
  p_target_paise integer,
  p_target_days integer
)
returns public.goals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_clean_title text := trim(coalesce(p_title, ''));
  v_clean_url text := nullif(trim(coalesce(p_product_url, '')), '');
  v_clean_domain text := coalesce(nullif(trim(coalesce(p_merchant_domain, '')), ''), 'Manual Entry');
  v_clean_image text := nullif(trim(coalesce(p_image_url, '')), '');
  v_goal public.goals;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid;

  if not found or v_profile.onboarding_completed_at is null then
    raise exception 'Complete behavioural onboarding before creating a goal';
  end if;

  if char_length(v_clean_title) < 1 or char_length(v_clean_title) > 160 then
    raise exception 'Product name must be between 1 and 160 characters';
  end if;

  if p_target_paise is null or p_target_paise < 10000 or p_target_paise > 50000000 then
    raise exception 'Target amount must be between ₹100 and ₹5,00,000';
  end if;

  if p_target_days is null or p_target_days < 1 or p_target_days > 365 then
    raise exception 'Target timeline must be between 1 and 365 days';
  end if;

  if v_clean_url is not null and v_clean_url !~* '^https?://' then
    raise exception 'Product URL must start with http:// or https://';
  end if;

  if v_clean_image is not null and v_clean_image !~ '^https://' then
    v_clean_image := null;
  end if;

  insert into public.goals (
    user_id,
    title,
    product_url,
    merchant_domain,
    image_url,
    target_paise,
    saved_paise,
    target_days,
    status
  ) values (
    v_uid,
    v_clean_title,
    v_clean_url,
    left(v_clean_domain, 120),
    v_clean_image,
    p_target_paise,
    0,
    p_target_days,
    'active'
  )
  returning * into v_goal;

  update public.profiles
  set first_goal_completed_at = coalesce(first_goal_completed_at, now())
  where id = v_uid;

  return v_goal;
end;
$$;

revoke all on function public.create_goal(text, text, text, text, integer, integer) from public;
grant execute on function public.create_goal(text, text, text, text, integer, integer) to authenticated;

-- 5. Atomic, double-tap-safe deposit logging RPC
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

  -- Lock the goal row strictly owned by auth.uid()
  select * into v_goal
  from public.goals
  where id = p_goal_id
    and user_id = v_uid
  for update;

  if not found then
    raise exception 'Goal not found';
  end if;

  if v_goal.status <> 'active' then
    raise exception 'Deposits can only be logged to active goals';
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

  -- Compute consecutive IST deposit streak
  v_expected_date := v_today_ist;
  if not exists (
    select 1
    from public.deposits
    where user_id = v_uid
      and deposit_date_ist = v_today_ist
  ) then
    v_expected_date := v_today_ist - 1;
  end if;

  for v_day in
    select distinct deposit_date_ist
    from public.deposits
    where user_id = v_uid
      and deposit_date_ist <= v_expected_date
    order by deposit_date_ist desc
  loop
    exit when v_day <> v_expected_date;
    v_streak_days := v_streak_days + 1;
    v_expected_date := v_expected_date - 1;
  end loop;

  return jsonb_build_object(
    'goal', row_to_json(v_goal),
    'deposit_created', (v_deposit_id is not null),
    'streak_days', v_streak_days,
    'parking_spot', v_parking_spot
  );
end;
$$;

revoke all on function public.log_goal_deposit(uuid, integer, uuid) from public;
grant execute on function public.log_goal_deposit(uuid, integer, uuid) to authenticated;
