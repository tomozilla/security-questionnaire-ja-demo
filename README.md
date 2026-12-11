# security-questionnaire-ja-demo

English | [日本語](README.ja.md)

A small learning demo for **answering a client's security questionnaire about an app built on Supabase**: find the gaps with the Security Advisor, check encryption in transit for your own connection, test leaked-password protection, summarize the Auth audit log, and keep the answers. Plus a tiny **"security answers notebook"** web app: one row per question with the answer, an evidence link and the date it was checked, a small database settings check saved with a date, and editor / read-only roles.

> **A personal learning project.** Not an official tool of any company, and not legal or compliance advice. Plan conditions and prices change; everything here was checked on 2026-12-11.

This is the code for two Japanese articles on Qiita: a how-to (collecting the evidence per category) and a web-app article about the notebook.

Page/UI texts and code comments are English. Japanese copies (Japanese comments and UI, Japanese sample questions) are in [`ja/`](ja/). All sample data is fictional.

## Files

| File | What it is |
|---|---|
| `sql/howto/01-demo-table-without-rls.sql` | Creates a demo table **without RLS** (what the Security Advisor should catch) |
| `sql/howto/02-enable-rls.sql` | Turns RLS on for it |
| `sql/howto/03-my-connection-tls.sql` | `pg_stat_ssl` for your current connection (TLS version and cipher) |
| `sql/howto/04-auth-audit-summary.sql` | Counts Auth audit events of the last 7 days from `auth.audit_log_entries` |
| `sql/howto/05-cleanup.sql` | Drops the demo table |
| `scripts/anon-read.sh` | Reads a table with only the publishable key (what an anonymous visitor can see) |
| `scripts/leaked-password-check.mjs` | Tries to change a **demo** user's password to `password` / `password123` and prints whether Auth rejects it |
| `sql/app/01-app-schema.sql` | Notebook schema: `qa_private.team`, `public.qa_items`, `public.qa_checks`, RLS policies, trigger, `qa_run_check()`, `qa_team_names()` |
| `sql/app/02-seed.sql` | 10 sample questions with draft answers (run once) |
| `sql/app/03-demo-users.sql` | Adds the two demo users to the team (editor / viewer) |
| `app/index.html`, `app/app.js`, `app/style.css` | The notebook page (plain HTML/JS, supabase-js from a CDN) |
| `app/config.example.js` | Copy to `config.js` (git-ignored) and put in your project URL and **publishable** key |
| `ja/` | The same files with Japanese comments and UI |

## Prerequisites

- A Supabase project. The Security Advisor, RLS, the TLS check and the app work on every plan; **leaked-password protection and daily backups need Pro or above** (see Cost).
- Node.js 20+ for `scripts/leaked-password-check.mjs` (`npm install` installs `@supabase/supabase-js` 2.120.0).
- `curl` for `scripts/anon-read.sh`.

## Steps (how-to)

1. Run `sql/howto/01-demo-table-without-rls.sql` in the SQL editor (the editor warns that the table has no RLS; that is the point of the demo).
2. Open **Advisors -> Security Advisor**: you should see the error "RLS Disabled in Public" for `public.qa_demo_customers`.
3. `SUPABASE_URL=https://<PROJECT_REF>.supabase.co SUPABASE_PUBLISHABLE_KEY=<publishable key> sh scripts/anon-read.sh qa_demo_customers` returns both rows.
4. Run `sql/howto/02-enable-rls.sql`. The same request now returns `[]` with **HTTP 200** (not an error). Rerun the linter: 0 errors.
5. Run `sql/howto/03-my-connection-tls.sql`: `ssl = true`, the TLS version and cipher of **this** connection only. SSL enforcement for direct database connections is a separate setting (Database -> Settings).
6. Turn on **Prevent use of leaked passwords** (Authentication -> Providers -> Email; Pro and above). Create a throwaway demo user, then run
   `SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... DEMO_EMAIL=... DEMO_PASSWORD=... node scripts/leaked-password-check.mjs`.
   Expected: `AuthWeakPasswordError weak_password ["pwned"]` for both. If a password is accepted, the script puts the original back.
7. Run `sql/howto/04-auth-audit-summary.sql`. It returned 0 rows on my project because **"Write audit logs to the database" was off** (Authentication settings); the events were visible in Logs -> Auth.
8. Run `sql/howto/05-cleanup.sql`.

## The app (`app/`)

1. Run `sql/app/01-app-schema.sql` (safe to re-run), then `sql/app/02-seed.sql` once (`ja/sql/app/02-seed.sql` for Japanese questions).
2. Authentication -> Users -> Add user -> Create new user: `demo-sec-editor@example.com` and `demo-sec-viewer@example.com` (Auto confirm on). Keep the passwords to yourself.
3. Run `sql/app/03-demo-users.sql`.
4. `cp app/config.example.js app/config.js`, fill in the URL and the publishable key.
5. `cd app && python3 -m http.server 8728`, open `http://127.0.0.1:8728/`.

What it does: editors write answers, evidence links, checked-on dates and a draft/ready status, and run the settings check (tables without RLS, tables with RLS and no policy, SECURITY DEFINER functions callable by `anon` or `authenticated`, in the `public` schema only). Viewers read, filter "needs review" (no answer, no evidence, never checked, checked more than 180 days ago, or draft) and copy everything as tab-separated text. A save only succeeds if the row's `updated_at` is still the one the page loaded, so a stale page does not overwrite a colleague's answer.

Verified on 2026-12-11 on a Pro project: all objects dropped, `01-app-schema.sql` run twice, then `02` and `03`; permission tests with no session / viewer / editor; the page used as editor and viewer in a clean copy; the concurrent-save conflict reproduced with a second client.

## Cost

Prices from the Supabase pricing page and docs on 2026-12-11; check them again before you rely on them.

| Item | Free | Pro ($25/month and up) | Team ($599/month and up) |
|---|---|---|---|
| Security Advisor, RLS | yes | yes | yes |
| Daily backups | none | 7 days | 14 days |
| Point-in-time recovery | - | add-on, about $100/month for 7 days ($0.137/hour, calculated), the docs disagree on whether Small compute or larger is required (Backups page: all compute sizes; shared responsibility page: at least Small) | same |
| Leaked-password protection | no | yes | yes |
| Org-wide MFA enforcement | no | yes | yes |
| API & database log retention | 1 day | 7 days | 28 days |
| Auth audit log retention | 24 hours | 7 days | 28 days |
| Platform audit logs | no | no | yes (up to 62 days) |
| SOC 2 Type 2 report, ISO 27001 certificate, standard security questionnaire | no | no | yes |

The app itself uses three tables, five functions (one is the trigger function) and Auth. Opening the page makes three data API calls plus one Auth call; a save makes one or two; a check makes two. There is no polling and no Edge Function. I ran everything on a Pro project; I did not try the app on the Free plan.

## Security notes

- The page uses the **publishable key**. It is meant to be public; who can read or write is decided only by the RLS policies in `01-app-schema.sql`. Never put a `service_role` / secret key in `config.js`.
- `qa_run_check()` and `qa_team_names()` are `SECURITY DEFINER` (they read the system catalog / the private team table). Both refuse non-members (and `qa_run_check()` refuses non-editors) and use `search_path = ''`. The Security Advisor still lists them as warnings ("callable by signed-in users"); that is expected.
- The settings check covers **only the `public` schema** and three kinds of findings. It is not a replacement for the Security Advisor.
- The export adds a leading apostrophe to cells starting with `= + - @` so a spreadsheet does not treat them as formulas. Pasting into a real spreadsheet was **not** tested.
- `scripts/leaked-password-check.mjs` changes a user's password. Use a throwaway demo user only.

## Not verified

- Encryption at rest (only the provider's documentation), restoring from a backup, Team-plan screens and documents, HIPAA.
- The behavior after turning on "Write audit logs to the database"; why a Logs Explorer query on `auth_audit_logs` returned no rows.
- The app on the Free plan, on phones, and with three or more people editing at once.

## Cleanup

```sql
drop table if exists public.qa_demo_customers;
drop function if exists public.qa_run_check();
drop function if exists public.qa_team_names();
drop table if exists public.qa_checks;
drop table if exists public.qa_items;
drop schema if exists qa_private cascade;
```

Then delete the demo users in Authentication -> Users.

## License

MIT (see [LICENSE](LICENSE)).
