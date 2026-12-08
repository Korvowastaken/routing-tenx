// Give Pi your existing Codex sign-in without logging Codex out.
// Copies only the access token (valid ~10 days) from Codex's auth.json into a Pi auth.json.
// The refresh token is NOT copied: if Pi renewed it, OpenAI would retire the one Codex holds
// and Codex/T3 would be signed out. When the token nears expiry, use Codex once (it renews
// itself) and run this again.
// Usage: node scripts/codex-to-pi.mjs [codex auth.json] [pi auth.json to write/merge]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const src = process.argv[2] ?? join(homedir(), ".codex", "auth.json");
const out = process.argv[3] ?? join(homedir(), ".pi-harbor", "auth.json");
const t = JSON.parse(readFileSync(src, "utf8")).tokens;
if (!t?.access_token) throw new Error(`${src} has no ChatGPT sign-in (tokens.access_token)`);
const claims = JSON.parse(Buffer.from(t.access_token.split(".")[1], "base64url"));
const accountId = claims["https://api.openai.com/auth"]?.chatgpt_account_id ?? t.account_id;
const expires = claims.exp * 1000;
const pi = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
pi["openai-codex"] = { type: "oauth", access: t.access_token, refresh: "not-copied", expires, accountId };
writeFileSync(out, JSON.stringify(pi, null, 2), { mode: 0o600 });
const days = ((expires - Date.now()) / 864e5).toFixed(1);
console.log(`Wrote ${out}: openai-codex, token valid until ${new Date(expires).toISOString()} (${days} days).`);
