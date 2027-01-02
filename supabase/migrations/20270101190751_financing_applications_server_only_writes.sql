-- Record of a change ALREADY APPLIED to production on 2027-01-01 as
-- 20270101190751 (financing_applications_server_only_writes). The repo had no
-- file for it. The statements below are the ones production ran, so a rebuilt
-- database matches. Do not apply it to production again (harmless if you do).
--
-- Effect: customers can read their own financing applications; only the server
-- (service role) can create or change them.
drop policy if exists "Users can insert own applications" on public.financing_applications;
revoke all on public.financing_applications from anon, authenticated;
grant select on public.financing_applications to authenticated;
