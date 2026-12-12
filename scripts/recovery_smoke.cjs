"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  parseRecoveryFragment, isValidPassword, verifyRecoveryToken, updatePassword
} = require("../site/auth/reset-password/recover.js");

const ROOT = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "site/auth/reset-password/index.html"), "utf8");
const js = fs.readFileSync(path.join(ROOT, "site/auth/reset-password/recover.js"), "utf8");
const headers = fs.readFileSync(path.join(ROOT, "site/_headers"), "utf8");

async function main() {
  let cases = 0;
  const check = (fn) => { fn(); cases++; };

  check(() => assert.equal(parseRecoveryFragment("#access_token="+"A".repeat(60)+"&token_type=bearer&type=recovery"), "A".repeat(60)));
  check(() => assert.throws(() => parseRecoveryFragment("#type=signup&token_type=bearer&access_token="+"A".repeat(60))));
  check(() => assert.throws(() => parseRecoveryFragment("#type=recovery&token_type=bearer&error=expired&access_token="+"A".repeat(60))));
  check(() => assert.throws(() => parseRecoveryFragment("#type=recovery&token_type=bearer&access_token=short")));
  check(() => assert.throws(() => parseRecoveryFragment("#type=recovery&token_type=bearer&access_token="+"A".repeat(16000))));
  check(() => assert.throws(() => parseRecoveryFragment("#type=recovery&token_type=bearer&access_token="+"A".repeat(35)+"%20")));
  check(() => assert.equal(isValidPassword("123456789012"), false));
  check(() => assert.equal(isValidPassword("lettersletters"), false));
  check(() => assert.equal(isValidPassword("strongpassword2026"), true));
  check(() => assert.equal(isValidPassword("A1"+"x".repeat(127)), false));
  check(() => assert.match(html, /id="resetForm"/));
  check(() => assert.match(html, /autocomplete="new-password"/));
  check(() => assert.match(html, /script src="\/auth\/reset-password\/recover\.js"/));
  check(() => assert.doesNotMatch(html, /<script[^>]*src="https:\/\//i));
  check(() => assert.doesNotMatch(js, /localStorage|sessionStorage|document\.cookie|console\.log|innerHTML/));
  check(() => assert.match(js, /window\.history\.replaceState\(null, "", window\.location\.pathname\)/));
  check(() => assert.match(js, /credentials: "omit", cache: "no-store"/));
  check(() => assert.match(js, /referrerPolicy: "no-referrer"/));
  check(() => assert.match(headers, /\/auth\/reset-password\/\*/));
  check(() => assert.match(headers, /Referrer-Policy: no-referrer/));
  check(() => assert.match(headers, /Cache-Control: no-store/));
  check(() => assert.match(headers, /connect-src https:\/\/asgiqgqfizyfmooyjnff\.supabase\.co/));
  check(() => assert.doesNotMatch(js, /sb_secret_|service_role|service-role|SUPABASE_SERVICE_KEY/));

  const apiCalls = [];
  async function validFetch(url, options) {
    apiCalls.push({url, options});
    assert.ok(url.startsWith("https://asgiqgqfizyfmooyjnff.supabase.co/auth/v1/"));
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.headers.Authorization, "Bearer pretend-fake-jwt");
    assert.ok(options.headers.apikey.startsWith("sb_publishable_"));
    return {ok:true,json:async()=>({id:"fictional-user-123",email_confirmed_at:"2026-11-14T00:00:00Z"})};
  }
  assert.equal(await verifyRecoveryToken("pretend-fake-jwt",validFetch),true);cases++;
  assert.equal(apiCalls[0].options.method,"GET");cases++;
  assert.equal(await updatePassword("pretend-fake-jwt","strongpassword2026",validFetch),true);cases++;
  assert.equal(apiCalls[1].options.method,"PUT");cases++;
  assert.equal(JSON.parse(apiCalls[1].options.body).password,"strongpassword2026");cases++;
  await assert.rejects(()=>updatePassword("pretend-fake-jwt","short",validFetch));cases++;
  await assert.rejects(()=>verifyRecoveryToken("pretend-fake-jwt",async()=>({ok:false})));cases++;
  await assert.rejects(()=>updatePassword("pretend-fake-jwt","strongpassword2026",async()=>({ok:false})));cases++;
  process.stdout.write("Recovery staging: "+cases+" security and API-contract checks passed (mocked; no real emails or accounts touched).\n");
}
main().catch(err=>{console.error(err);process.exit(1);});
