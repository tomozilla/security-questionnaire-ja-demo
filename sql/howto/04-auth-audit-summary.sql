-- Auth audit log: what happened, how often (last 7 days)
-- Returns 0 rows when "Write audit logs to the database" is off (it was off on my project)
select payload->>'action' as action, count(*) as events, max(created_at) as last_seen
from auth.audit_log_entries
where created_at > now() - interval '7 days'
group by 1
order by 2 desc;
