// デモ用ユーザーのパスワードを、よく知られた漏えいパスワードに変えてみる。
// 「Prevent use of leaked passwords」がオンなら、Supabase Authが拒否する（weak_password / "pwned"）。
// 使い捨てのデモ用ユーザーでだけ実行すること:
//   SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... DEMO_EMAIL=... DEMO_PASSWORD=... node scripts/leaked-password-check.mjs
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DEMO_EMAIL, DEMO_PASSWORD } = process.env;
const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

const { error: signInError } = await sb.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
console.log('sign in:', signInError ? signInError.message : 'ok');
if (signInError) process.exit(1);

for (const candidate of ['password', 'password123']) {
  const { error } = await sb.auth.updateUser({ password: candidate });
  if (error) {
    console.log(`"${candidate}": rejected ->`, error.name, error.code ?? '', JSON.stringify(error.reasons ?? ''));
  } else {
    console.log(`"${candidate}": ACCEPTED (leaked password protection is off?)`);
    await sb.auth.updateUser({ password: DEMO_PASSWORD }); // 元に戻す
    console.log('  restored the original password');
  }
}
