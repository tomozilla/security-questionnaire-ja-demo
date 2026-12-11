#!/bin/sh
# 未ログインの訪問者と同じ条件（公開用キーだけ）で表を読む。
# 使い方: SUPABASE_URL=https://<PROJECT_REF>.supabase.co SUPABASE_PUBLISHABLE_KEY=... sh scripts/anon-read.sh qa_demo_customers
TABLE=${1:-qa_demo_customers}
curl -s -w '\nHTTP %{http_code}\n' "$SUPABASE_URL/rest/v1/$TABLE?select=*" \
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY"
