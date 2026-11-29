-- Replace YOUR_EMAIL with an existing Supabase Auth user's email.
-- Run in a NEW TEST project only. No passwords are stored in this table.
insert into public.profiles(user_id,email,role,active)
select id,email,'main_admin',true from auth.users
where lower(email)=lower('YOUR_EMAIL@example.com')
on conflict(user_id) do update set role='main_admin',active=true;
-- To create a Sales profile, first create that user in Authentication > Users.
-- Then change the role to sales in this example, using their actual email.
