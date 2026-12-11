-- 実験用: RLSなしで作った表（Security Advisorが見つけるはずのもの）
create table public.qa_demo_customers (
  id bigint generated always as identity primary key,
  company text not null,
  contact_email text not null
);
insert into public.qa_demo_customers (company, contact_email) values
  ('サンプル商事（架空）', 'contact@example.com'),
  ('テスト工業（架空）', 'info@example.com');
