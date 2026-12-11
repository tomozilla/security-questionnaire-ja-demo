-- Is MY current connection encrypted? (one row per connection)
select ssl, version, cipher
from pg_stat_ssl
where pid = pg_backend_pid();
