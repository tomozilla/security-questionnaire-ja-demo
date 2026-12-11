# security-questionnaire-ja-demo

[English](README.md) | 日本語

Supabaseで作ったアプリについて、**取引先のセキュリティチェックシートに答える**ための学習用デモです。Security Advisorで穴を見つける、自分の接続の暗号化を確かめる、漏えいパスワードの拒否を試す、認証の監査ログを集計する、そして回答を残す。あわせて、質問ごとに回答・根拠のリンク・確認した日を残し、簡単な設定チェックの結果を日付つきで保存する小さなWebアプリ「**セキュリティ回答メモ帳**」（編集者／閲覧者の2役）を入れています。

> **個人の学習記録・非公式**です。どの会社の公式ツールでもなく、法的・コンプライアンス上の助言でもありません。プランの条件や料金は変わります。ここの内容はすべて 2026-12-11 に確認したものです。

Qiitaの2本の記事（手順編：分類ごとに根拠を集める／アプリ編：回答メモ帳）のコードです。

画面の文言とコードのコメントは英語が基本で、日本語版（日本語のコメント・画面・日本語の質問）は [`ja/`](ja/) にあります。データはすべて架空です。

## ファイル

| ファイル | 内容 |
|---|---|
| `sql/howto/01-demo-table-without-rls.sql` | **RLSなし**の実験用の表を作る（Security Advisorが見つけるはずのもの） |
| `sql/howto/02-enable-rls.sql` | その表のRLSを有効にする |
| `sql/howto/03-my-connection-tls.sql` | 今の自分の接続の `pg_stat_ssl`（TLSのバージョンと暗号方式） |
| `sql/howto/04-auth-audit-summary.sql` | `auth.audit_log_entries` から直近7日の認証イベントを数える |
| `sql/howto/05-cleanup.sql` | 実験用の表を消す |
| `scripts/anon-read.sh` | 公開用キーだけで表を読む（未ログインの訪問者に見えるもの） |
| `scripts/leaked-password-check.mjs` | **デモ用**ユーザーのパスワードを `password` / `password123` に変えようとして、拒否されるかを表示 |
| `sql/app/01-app-schema.sql` | メモ帳のスキーマ（`qa_private.team`、`public.qa_items`、`public.qa_checks`、RLS、トリガー、`qa_run_check()`、`qa_team_names()`） |
| `sql/app/02-seed.sql` | サンプルの質問10件と回答の下書き（1回だけ実行） |
| `sql/app/03-demo-users.sql` | デモ用ユーザー2人をメンバーに入れる（編集者／閲覧者） |
| `app/index.html`, `app/app.js`, `app/style.css` | メモ帳のページ（素のHTML/JS、supabase-jsはCDN） |
| `app/config.example.js` | `config.js`（gitに入らない）にコピーして、URLと**公開用キー**を入れる |
| `ja/` | 上と同じファイルの日本語版 |

## 必要なもの

- Supabaseのプロジェクト。Security Advisor・RLS・TLSの確認・アプリはどのプランでも動く想定です。**漏えいパスワードの拒否と毎日のバックアップはPro以上**（費用の表を参照）。
- `scripts/leaked-password-check.mjs` 用に Node.js（`npm install` で `@supabase/supabase-js` 2.120.0）。
- `scripts/anon-read.sh` 用に `curl`。

## 手順（手順編）

1. SQLエディタで `sql/howto/01-demo-table-without-rls.sql` を実行（RLSがないという警告が出ます。それがこの実験の目的です）。
2. **Advisors → Security Advisor** に、`public.qa_demo_customers` の「RLS Disabled in Public」エラーが出る。
3. `SUPABASE_URL=https://<PROJECT_REF>.supabase.co SUPABASE_PUBLISHABLE_KEY=<公開用キー> sh scripts/anon-read.sh qa_demo_customers` で2件とも返る。
4. `sql/howto/02-enable-rls.sql` を実行。同じリクエストが **HTTP 200** で `[]` を返す（エラーにはならない）。Advisorを再実行するとエラー0件。
5. `sql/howto/03-my-connection-tls.sql` を実行。`ssl = true` と、**この接続だけ**のTLSバージョン・暗号方式が出る。直接接続でSSLを必須にする設定は別（Database → Settings）。
6. **Prevent use of leaked passwords** をオン（Authentication → Providers → Email、Pro以上）。使い捨てのデモ用ユーザーを作り、
   `SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... DEMO_EMAIL=... DEMO_PASSWORD=... node scripts/leaked-password-check.mjs`。
   どちらも `AuthWeakPasswordError weak_password ["pwned"]` になるはず。受け付けられた場合は元のパスワードに戻します。
7. `sql/howto/04-auth-audit-summary.sql` を実行。私のプロジェクトでは **「Write audit logs to the database」がオフ**で0件でした（イベントは Logs → Auth で見えました）。
8. `sql/howto/05-cleanup.sql` を実行。

## アプリ（`app/`）

1. `sql/app/01-app-schema.sql`（もう一度流しても大丈夫）、`sql/app/02-seed.sql`（1回だけ。日本語の質問は `ja/sql/app/02-seed.sql`）を実行。
2. Authentication → Users → Add user → Create new user で `demo-sec-editor@example.com` と `demo-sec-viewer@example.com` を作る（Auto confirm をオン）。パスワードは自分だけが見る場所に。
3. `sql/app/03-demo-users.sql` を実行。
4. `cp app/config.example.js app/config.js` して、URLと公開用キーを入れる。
5. `cd app && python3 -m http.server 8728` で `http://127.0.0.1:8728/` を開く（日本語版は `ja/app/`）。

できること：編集者は回答・根拠のリンク・確認した日・状態（下書き／回答済み）を書き、設定チェック（`public` スキーマだけ。RLSのない表、RLSありでポリシーのない表、`anon` や `authenticated` が呼べる SECURITY DEFINER 関数）を実行できます。閲覧者は読むだけで、「要確認だけ表示」（回答なし・根拠なし・未確認・確認から180日超・下書き）と、タブ区切りのコピーができます。保存は、その行の `updated_at` が画面を開いたときと同じ場合だけ成功します（開きっぱなしの画面が同僚の回答を上書きしないため）。

2026-12-11 にProプロジェクトで確認：全部消してから `01-app-schema.sql` を2回、`02`・`03` を実行。未ログイン／閲覧者／編集者で権限をテスト。クリーンなコピーで編集者・閲覧者として操作。2つ目のクライアントで同時保存の衝突を再現。

## 費用

Supabaseの料金ページとドキュメント（2026-12-11）の数字です。使う前にもう一度確かめてください。

| 項目 | 無料 | Pro（$25/月〜） | Team（$599/月〜） |
|---|---|---|---|
| Security Advisor・RLS | ○ | ○ | ○ |
| 毎日のバックアップ | なし | 7日分 | 14日分 |
| 時点復元（PITR） | — | 追加機能。7日分で月$100前後（$0.137/時からの計算）。コンピュートの条件はドキュメントに2通りの記述あり（バックアップのページ: すべてのサイズで可／責任共有モデルのページ: Small以上） | 同左 |
| 漏えいパスワードの拒否 | なし | ○ | ○ |
| 組織のMFA必須化 | なし | ○ | ○ |
| APIとデータベースのログ | 1日 | 7日 | 28日 |
| 認証の監査ログ | 24時間 | 7日 | 28日 |
| 組織の操作ログ | なし | なし | ○（最大62日） |
| SOC 2 Type 2レポート・ISO 27001・標準質問票 | なし | なし | ○ |

アプリ自体は、表3つ・関数5つ（うち1つはトリガー用）・ログインだけを使います。画面を開くとデータAPIを3回＋ログイン確認1回、保存1回で1〜2回、チェック1回で2回呼びます。ポーリングもEdge Functionもありません。私はProプロジェクトで動かしました。無料プランでは試していません。

## セキュリティの注意

- ページは**公開用キー**で動きます。公開されてよい鍵で、誰が読めて書けるかは `01-app-schema.sql` のRLSだけが決めます。`service_role` / secret キーは絶対に `config.js` に入れないでください。
- `qa_run_check()` と `qa_team_names()` は `SECURITY DEFINER` です（システムカタログやメンバー表を読むため）。メンバー以外（`qa_run_check()` は編集者以外）を断り、`search_path = ''` にしています。Security Advisorには「ログインした人なら呼べる」警告として出ますが、想定どおりです。
- 設定チェックは **`public` スキーマだけ**・3種類だけです。Security Advisorの代わりにはなりません。
- コピーでは、`= + - @` で始まるセルの先頭に `'` を付けて、表計算で数式として扱われないようにしています。実際の表計算ソフトへの貼り付けは**試していません**。
- `scripts/leaked-password-check.mjs` はパスワードを変更します。使い捨てのデモ用ユーザーでだけ使ってください。

## 確かめていないこと

- 保存データの暗号化（提供元のドキュメントのみ）、バックアップからの復元、Teamプランの画面と書類、HIPAA。
- 「Write audit logs to the database」をオンにしたあとの動き、Logs Explorerで `auth_audit_logs` が0件だった理由。
- 無料プラン・スマートフォン・3人以上の同時編集でのアプリ。

## 後片付け

```sql
drop table if exists public.qa_demo_customers;
drop function if exists public.qa_run_check();
drop function if exists public.qa_team_names();
drop table if exists public.qa_checks;
drop table if exists public.qa_items;
drop schema if exists qa_private cascade;
```

そのあと Authentication → Users でデモ用ユーザーを削除します。

## ライセンス

MIT（[LICENSE](LICENSE)）。
