-- Create the two demo users first: Authentication -> Users -> Add user -> Create new user
-- (demo-sec-editor@example.com, demo-sec-viewer@example.com, "Auto confirm user" on). Then run this.
insert into qa_private.team (user_id, display_name, role)
select id, 'Editor (sample)', 'editor' from auth.users where email = 'demo-sec-editor@example.com'
on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name;

insert into qa_private.team (user_id, display_name, role)
select id, 'Viewer (sample)', 'viewer' from auth.users where email = 'demo-sec-viewer@example.com'
on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name;

select t.display_name, t.role, u.email from qa_private.team t join auth.users u on u.id = t.user_id;
