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
  stockSummary() { return this.request("/api/stock/summary", "GET"); },
  redeemCard(code) { return this.request("/api/cards/redeem", "POST", { code }); },
  redeemCardV2(code, phone, user_name) { return this.request("/api/cards/redeem-v2", "POST", { code, phone, user_name }); },
  dispenseCard(kind, user_phone, criteria = {}, count = 1) { return this.request("/api/cards/dispense", "POST", { kind, user_phone, criteria, count }); },
  purchaseCard(kind, card_type, price) { return this.request("/api/cards/purchase", "POST", { kind, card_type, price }); },
  adminUsers() { return this.request("/api/admin/users", "GET"); },
  adminOrders() { return this.request("/api/admin/orders", "GET"); },
  adminCardAction(collection, action, extra = {}) { return this.request("/api/admin/cards/manage", "POST", { collection, action, ...extra }); },
};
