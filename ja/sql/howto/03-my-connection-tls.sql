-- 「今の自分の接続」は暗号化されている？（接続ごとに1行）
select ssl, version, cipher
from pg_stat_ssl
where pid = pg_backend_pid();
