alter table public.profiles
  add column planning_areas text[] not null default '{}',
  add constraint profiles_planning_areas_valid check (
    coalesce(array_ndims(planning_areas), 1) = 1
    and planning_areas <@ array['study', 'work', 'daily']::text[]
    and cardinality(planning_areas) =
      (('study' = any(planning_areas))::int
       + ('work' = any(planning_areas))::int
       + ('daily' = any(planning_areas))::int)
  );

update public.profiles
set planning_areas = array[goal]
where goal is not null;

grant update (planning_areas) on public.profiles to authenticated;
