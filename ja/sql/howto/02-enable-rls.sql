-- 直す: RLSを有効にする（ポリシーがまだないので、APIからは誰も読めない）
alter table public.qa_demo_customers enable row level security;
