-- Demo: a table created without RLS (what the Security Advisor should catch)
create table public.qa_demo_customers (
  id bigint generated always as identity primary key,
  company text not null,
  contact_email text not null
);
insert into public.qa_demo_customers (company, contact_email) values
  ('Sample Trading (fictional)', 'contact@example.com'),
  ('Test Industries (fictional)', 'info@example.com');
