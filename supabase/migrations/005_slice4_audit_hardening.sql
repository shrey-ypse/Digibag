-- Slice 4: Audit Hardening — Prevent post-onboarding cohort overwrite & pin search_path

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = public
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

  if p_income_rhythm is null
     or p_loan_exposure is null
     or p_money_leak is null
     or p_parking_spot is null then
    raise exception 'All onboarding fields are required';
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
    onboarding_completed_at = now()
  where id = v_uid
    and onboarding_completed_at is null
  returning * into v_profile;

  if not found then
    raise exception 'Onboarding already completed';
  end if;

  return v_profile;
end;
$$;

revoke all on function public.complete_onboarding_profile(text, text, text, text) from public;
grant execute on function public.complete_onboarding_profile(text, text, text, text) to authenticated;
