-- 認証の監査ログ: 何が何回起きたか（直近7日）
-- 「Write audit logs to the database」がオフだと0件になります（私のプロジェクトではオフでした）
select payload->>'action' as action, count(*) as events, max(created_at) as last_seen
from auth.audit_log_entries
where created_at > now() - interval '7 days'
group by 1
order by 2 desc;
