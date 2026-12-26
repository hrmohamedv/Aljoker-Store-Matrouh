/**
 * Aljoker Store Matrouh — Secure API Client (Cloudflare Worker)
 * Disabled until ALJOKER_API_URL is deployed and verified.
 */
window.ALJOKER_API_URL = "https://aljoker-api.hr-mohamedv.workers.dev";
window.ALJOKER_API_TOKEN_KEY = "aljoker_api_jwt";

window.aljokerApi = {
  isEnabled() {
    return Boolean(window.ALJOKER_API_URL && /^https?:\/\//i.test(window.ALJOKER_API_URL));
  },
  getToken() {
    try { return localStorage.getItem(window.ALJOKER_API_TOKEN_KEY) || ""; } catch (_) { return ""; }
  },
  setToken(tok) {
    try {
      if (tok) localStorage.setItem(window.ALJOKER_API_TOKEN_KEY, tok);
      else localStorage.removeItem(window.ALJOKER_API_TOKEN_KEY);
    } catch (_) { }
  },
  async request(path, method = "GET", body = null) {
    const base = String(window.ALJOKER_API_URL || "").replace(/\/$/, "");
    const headers = { "Content-Type": "application/json" };
    const tok = this.getToken();
    if (tok) headers["Authorization"] = `Bearer ${tok}`;
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    return { status: res.status, ...data };
  },
  login(phone, password) { return this.request("/api/auth/login", "POST", { phone, password }); },
  me() { return this.request("/api/auth/me", "GET"); },
  myOrders() { return this.request("/api/orders/my", "GET"); },
  redeemCard(code) { return this.request("/api/cards/redeem", "POST", { code }); },
  purchaseCard(kind, card_type, price) { return this.request("/api/cards/purchase", "POST", { kind, card_type, price }); },
  adminUsers() { return this.request("/api/admin/users", "GET"); },
  adminOrders() { return this.request("/api/admin/orders", "GET"); },
};
