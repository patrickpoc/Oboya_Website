-- Careers: HR option lists (Dec 2026).
-- Adds 'freelance' employment type and 'specialist' experience level (seniority).
-- Legacy values stay allowed so existing openings remain valid/readable; the admin
-- UI only offers the new lists. Department / country / city are unconstrained text.

alter table public.cms_job_openings
  drop constraint if exists cms_job_openings_employment_type_check;
alter table public.cms_job_openings
  add constraint cms_job_openings_employment_type_check check (employment_type in
    ('full_time', 'freelance', 'part_time', 'contract', 'temporary', 'internship', 'apprenticeship'));

alter table public.cms_job_openings
  drop constraint if exists cms_job_openings_seniority_check;
alter table public.cms_job_openings
  add constraint cms_job_openings_seniority_check check (seniority in
    ('junior', 'specialist', 'senior', 'manager', 'director', 'intern', 'mid', 'lead', 'executive'));
