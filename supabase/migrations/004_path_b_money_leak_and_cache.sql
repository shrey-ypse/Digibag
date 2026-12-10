-- Path B: Money Leak Onboarding Upgrade & Server-Only 24h Product Preview Cache

-- 1. Add relatable Money Leak field to profiles (keep desire_category nullable for Slice 1-3 legacy rows)
alter table public.profiles
  add column if not exists money_leak text check (money_leak in (
    'swiggy_zomato',
    'blinkit_zepto',
    'chai_outings',
    'random_upi',
    'impulse_shopping',
    'other'
  ));

-- 2. Update guard_profile_update so only new onboarding completions require money_leak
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

  if old.onboarding_completed_at is null and new.onboarding_completed_at is not null then
    if new.income_rhythm is null
       or new.loan_exposure is null
       or new.money_leak is null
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

-- 3. Drop previous signature cleanly and create updated onboarding completion RPC
drop function if exists public.complete_onboarding_profile(text, text, text, text);

create or replace function public.complete_onboarding_profile(
  p_income_rhythm text,
  p_loan_exposure text,
  p_money_leak text,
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

  insert into public.profiles (id, email)
  select u.id, coalesce(u.email, '')
  from auth.users u
  where u.id = v_uid
  on conflict (id) do nothing;

  update public.profiles
  set
    income_rhythm = p_income_rhythm,
    loan_exposure = p_loan_exposure,
    money_leak = p_money_leak,
    parking_spot = p_parking_spot,
    onboarding_completed_at = coalesce(onboarding_completed_at, now())
  where id = v_uid
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.complete_onboarding_profile(text, text, text, text) from public;
grant execute on function public.complete_onboarding_profile(text, text, text, text) to authenticated;

-- 4. Server-only 24h product preview cache (strictly locked down: zero anon/authenticated access)
create table if not exists public.product_fetch_cache (
  normalized_url text primary key check (normalized_url ~* '^https?://'),
  merchant_domain text not null,
  title text not null,
  price_inr integer null check (price_inr is null or (price_inr between 100 and 500000)),
  image_url text null check (image_url is null or image_url ~ '^https://'),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_fetch_cache_expires
  on public.product_fetch_cache (expires_at);

alter table public.product_fetch_cache enable row level security;

-- Revoke all access from client-accessible roles; only server-side service_role (if configured) can read/write
revoke all on table public.product_fetch_cache from public, anon, authenticated;
