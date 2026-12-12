"use strict";
/**
 * Domonique 2.0 — browser-only recovery callback.
 * Static site: no persistent browser storage, third-party scripts or analytics.
 * Access JWT exists in memory only. URL fragment is removed immediately.
 * Deploy ONLY after Cloudflare route, strict redirect allowlist and SMTP acceptance.
 */
(function (root) {
  const AUTH_ORIGIN = "https://asgiqgqfizyfmooyjnff.supabase.co";
  // This is an intentionally public Supabase publishable key, NOT a secret or service-role key.
  const PUBLISHABLE = "sb_publishable_G0Kb8FpoiJSjMhcIRxSkSQ_GMjIV5-2";
  let activeToken = "";

  function parseRecoveryFragment(rawHash) {
    const raw = String(rawHash || "");
    if (raw.length > 16000 || !raw.startsWith("#")) throw new Error("missing_recovery_link");
    const fragment = new URLSearchParams(raw.slice(1));
    if (fragment.has("error") || fragment.has("error_code")) throw new Error("provider_rejected_link");
    if (fragment.get("type") !== "recovery") throw new Error("wrong_link_type");
    if (fragment.get("token_type") !== "bearer") throw new Error("wrong_token_type");
    const jwt = fragment.get("access_token") || "";
    if (jwt.length < 20 || jwt.length > 8192 || /[^A-Za-z0-9._-]/.test(jwt)) throw new Error("missing_access_token");
    return jwt;
  }

  function isValidPassword(value) {
    return typeof value === "string" && value.length >= 12 && value.length <= 128 &&
      /[A-Za-z]/.test(value) && /[0-9]/.test(value);
  }

  async function request(method, path, jwt, body, fetchImpl) {
    if (!jwt || typeof jwt !== "string" || !path.startsWith("/auth/v1/")) throw new Error("invalid_session");
    const options = {
      method: method,
      headers: {
        "apikey": PUBLISHABLE,
        "Authorization": "Bearer " + jwt,
        "Accept": "application/json",
        "Cache-Control": "no-store"
      },
      credentials: "omit", cache: "no-store", mode: "cors",
      redirect: "error", referrerPolicy: "no-referrer"
    };
    if (body !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }
    const response = await fetchImpl(AUTH_ORIGIN + path, options);
    if (!response.ok) throw new Error("request_rejected");
    return response;
  }

  async function verifyRecoveryToken(jwt, fetchImpl) {
    const res = await request("GET", "/auth/v1/user", jwt, undefined, fetchImpl);
    const user = await res.json();
    if (!user || typeof user.id !== "string" || !user.email_confirmed_at) throw new Error("unverified_link");
    return true;
  }

  async function updatePassword(jwt, password, fetchImpl) {
    if (!isValidPassword(password)) throw new Error("password_policy");
    const res = await request("PUT", "/auth/v1/user", jwt, {password}, fetchImpl);
    const user = await res.json();
    if (!user || typeof user.id !== "string") throw new Error("invalid_update_response");
    return true;
  }

  async function signOutRecoverySession(jwt, fetchImpl) {
    try { await request("POST", "/auth/v1/logout", jwt, {}, fetchImpl); }
    catch (_) { /* Never misstate success if logout unavailable. */ }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {parseRecoveryFragment, isValidPassword, verifyRecoveryToken, updatePassword};
  }

  if (typeof document === "undefined" || typeof window === "undefined") return;
  const form = document.getElementById("resetForm");
  const pass = document.getElementById("newPassword");
  const confirmPass = document.getElementById("confirmPassword");
  const submit = document.getElementById("submit");
  const status = document.getElementById("status");
  function message(value) { status.textContent = value; }
  const incomingHash = window.location.hash;
  try {
    // Prevent leaking access tokens into screenshots, back/forward navigation or URLs copied by users.
    window.history.replaceState(null, "", window.location.pathname);
  } catch (_) {
    // If the browser cannot erase a sensitive URL, do not process it.
    message("This browser could not safely clear the recovery link. Close the page.");
    return;
  }

  (async function initialize() {
    try {
      activeToken = parseRecoveryFragment(incomingHash);
      await verifyRecoveryToken(activeToken, window.fetch.bind(window));
      pass.disabled = false;
      confirmPass.disabled = false;
      submit.disabled = false;
      message("Your link was verified. Choose a new password.");
    } catch (_) {
      activeToken = "";
      message("This reset link is invalid or expired. Request another link from Domonique.");
    }
  })();

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!activeToken) return;
    const password = pass.value;
    const confirmation = confirmPass.value;
    if (!isValidPassword(password) || password !== confirmation) {
      message("Use 12–128 characters with a letter and number, and ensure both passwords match.");
      return;
    }
    submit.disabled = true;
    try {
      const tokenForRequest = activeToken;
      await updatePassword(tokenForRequest, password, window.fetch.bind(window));
      activeToken = "";
      pass.value = "";
      confirmPass.value = "";
      pass.disabled = true;
      confirmPass.disabled = true;
      await signOutRecoverySession(tokenForRequest, window.fetch.bind(window));
      message("Password update accepted. Return to the Domonique app and sign in with your new password.");
    } catch (_) {
      message("The password update could not be confirmed. Check the link and try again or request another.");
      submit.disabled = false;
    }
  });
})(typeof window !== "undefined" ? window : undefined);
