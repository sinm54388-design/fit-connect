alter table public.fit_meal_feedback add column if not exists checked_at timestamptz, add column if not exists review_invalidated boolean not null default false;
create or replace function public.fit_mark_meal_checked(p_member uuid,p_date date,p_meal text,p_checked boolean)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare stamp timestamptz;
begin
 if p_meal not in ('breakfast','lunch','dinner','snack') then raise exception 'invalid meal'; end if;
 stamp := case when p_checked then clock_timestamp() else null end;
 insert into public.fit_meal_feedback(member_id,record_date,meal_key,feedback,checked_at,review_invalidated)
 values(p_member,p_date,p_meal,'',stamp,not p_checked)
 on conflict(member_id,record_date,meal_key) do update set checked_at=excluded.checked_at,review_invalidated=excluded.review_invalidated;
 return stamp;
end $$;
revoke all on function public.fit_mark_meal_checked(uuid,date,text,boolean) from public,anon,authenticated;
grant execute on function public.fit_mark_meal_checked(uuid,date,text,boolean) to service_role;
create or replace function public.fit_invalidate_daily_meal_check() returns trigger language plpgsql security invoker set search_path='' as $$
declare k text;
begin
 foreach k in array array['breakfast','lunch','dinner','snack'] loop
  if (old.data->'diet'->k) is distinct from (new.data->'diet'->k) then
   update public.fit_meal_feedback set checked_at=null,review_invalidated=true where member_id=new.member_id and record_date=new.record_date and meal_key=k and (checked_at is not null or feedback<>'');
  end if;
 end loop;
 return new;
end $$;
revoke all on function public.fit_invalidate_daily_meal_check() from public,anon,authenticated;
create trigger fit_invalidate_daily_meal_check after update of data on public.fit_daily_records for each row execute function public.fit_invalidate_daily_meal_check();
create or replace function public.fit_invalidate_photo_meal_check() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' or old.photo is distinct from new.photo then
  update public.fit_meal_feedback set checked_at=null,review_invalidated=true where member_id=new.member_id and record_date=new.record_date and meal_key=new.meal_key and (checked_at is not null or feedback<>'');
 end if;
 return new;
end $$;
revoke all on function public.fit_invalidate_photo_meal_check() from public,anon,authenticated;
create trigger fit_invalidate_photo_meal_check after insert or update of photo on public.fit_meal_photos for each row execute function public.fit_invalidate_photo_meal_check();
