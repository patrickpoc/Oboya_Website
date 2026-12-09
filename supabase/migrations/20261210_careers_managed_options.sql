-- Careers: admin-managed option lists (Dec 2026).
-- Employment type and seniority (experience level) values now come from the managed lists stored in
-- cms_documents id 'careers-options' (Admin -> Careers -> Filters & options) and are validated server-side
-- by /api/cms/careers/openings. The fixed CHECK constraints would reject new admin-created values, so they
-- are dropped. Values stay short snake_case ids (length-capped below). Department / country stay free text.
-- Replaces the never-applied 20261209_careers_option_lists.sql.

alter table public.cms_job_openings
  drop constraint if exists cms_job_openings_employment_type_check;
alter table public.cms_job_openings
  drop constraint if exists cms_job_openings_seniority_check;

alter table public.cms_job_openings
  drop constraint if exists cms_job_openings_employment_type_format;
alter table public.cms_job_openings
  add constraint cms_job_openings_employment_type_format
  check (employment_type is null or employment_type ~ '^[a-z0-9][a-z0-9_]{0,63}$');

alter table public.cms_job_openings
  drop constraint if exists cms_job_openings_seniority_format;
alter table public.cms_job_openings
  add constraint cms_job_openings_seniority_format
  check (seniority is null or seniority ~ '^[a-z0-9][a-z0-9_]{0,63}$');
