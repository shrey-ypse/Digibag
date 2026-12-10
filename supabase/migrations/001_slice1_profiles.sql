-- Slice 1: Profiles, Auth Auto-Provisioning, Strict RLS & Server-Enforced Onboarding

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  income_rhythm text check (income_rhythm in ('fixed_allowance', 'irregular_gigs', 'mixed_upi_drain')),
  loan_exposure text check (loan_exposure in ('currently_using', 'used_before', 'never')),
  desire_category text check (desire_category in (
    'skincare_grooming',
    'sneakers_fashion',
    'tech_gadgets',
    'fitness_gym',
    'trips_outings',
    'other'
  )),
  parking_spot text check (parking_spot in ('secondary_bank', 'upi_lite', 'physical_cash')),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (strict user isolation)
alter table public.profiles enable row level security;

-- Lock down direct table mutations from browser roles; mutations run via validated RPCs
revoke all on table public.profiles from anon;
revoke insert, update, delete on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

-- Auto-create profile row whenever a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update
    set email = excluded.email,
        updated_at = now()
  where public.profiles.email = '';
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Guard against tampering with immutable fields or setting onboarding_completed_at prematurely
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

  if new.onboarding_completed_at is not null then
    if new.income_rhythm is null
       or new.loan_exposure is null
       or new.desire_category is null
       or new.parking_spot is null then
      raise exception 'Cannot complete onboarding without all behavioural fields';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_profile_update on public.profiles;
create trigger trg_guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Server-validated RPC to complete 4-tap onboarding for the authenticated user only
create or replace function public.complete_onboarding_profile(
  p_income_rhythm text,
  p_loan_exposure text,
  p_desire_category text,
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

  -- Ensure profile exists even for pre-migration auth users
  insert into public.profiles (id, email)
  select u.id, coalesce(u.email, '')
  from auth.users u
  where u.id = v_uid
  on conflict (id) do nothing;

  update public.profiles
  set
    income_rhythm = p_income_rhythm,
    loan_exposure = p_loan_exposure,
    desire_category = p_desire_category,
    parking_spot = p_parking_spot,
    onboarding_completed_at = coalesce(onboarding_completed_at, now())
  where id = v_uid
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.complete_onboarding_profile(text, text, text, text) from public;
grant execute on function public.complete_onboarding_profile(text, text, text, text) to authenticated;
