/**
 * Aljoker Store Matrouh - Firebase Realtime Database Cloud Sync Service
 * Connects the app directly to: https://aljoker-store-matrouh-default-rtdb.firebaseio.com
 * Allows storing & syncing users, prices, accounts, descriptions, orders, and live updates in Google Cloud!
 */

const FIREBASE_RTDB_URL = "https://aljoker-store-matrouh-default-rtdb.firebaseio.com";

function normalizeEgyptianPhone(phone) {
  if (!phone) return "";
  let digits = String(phone).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0020") && digits.length >= 14) {
    digits = digits.slice(4);
  } else if (digits.startsWith("20") && digits.length === 12) {
    digits = digits.slice(2);
  }
  if (digits.length === 10 && (digits.startsWith("10") || digits.startsWith("11") || digits.startsWith("12") || digits.startsWith("15"))) {
    digits = "0" + digits;
  }
  return digits;
}

function arePhonesMatching(p1, p2) {
  if (!p1 || !p2) return false;
  const n1 = normalizeEgyptianPhone(p1);
  const n2 = normalizeEgyptianPhone(p2);
  if (n1 && n2 && n1 === n2) return true;
  const c1 = String(p1).replace(/\D/g, "");
  const c2 = String(p2).replace(/\D/g, "");
  if (c1.length >= 9 && c2.length >= 9) {
    return c1.slice(-9) === c2.slice(-9);
  }
  return false;
}

if (typeof window !== "undefined") {
  window.normalizeEgyptianPhone = normalizeEgyptianPhone;
  window.arePhonesMatching = arePhonesMatching;
}

const firebaseService = {
  url: FIREBASE_RTDB_URL,
  isAvailable: null, // null = unknown, true = connected, false = permission denied / offline

  async testConnection() {
    try {
      const res = await fetch(`${this.url}/app_info.json?ts=${Date.now()}`);
      if (res.status === 200) {
        this.isAvailable = true;
        console.log("☁️ [Firebase Cloud RTDB] Connected successfully to Google Cloud!");
        return true;
      } else if (res.status === 401) {
        this.isAvailable = false;
        console.warn("⚠️ [Firebase Cloud RTDB] 401 Permission Denied. Please enable Read/Write rules in Firebase Console.");
        return false;
      }
    } catch (e) {
      this.isAvailable = false;
      console.warn("⚠️ [Firebase Cloud RTDB] Network offline or unreachable:", e);
      return false;
    }
    return false;
  },

  // 1. Get all store info & contacts
  async getAppInfo() {
    try {
      const res = await fetch(`${this.url}/app_info.json`);
      if (res.ok) return await res.json();
    } catch (e) { }
    return null;
  },

  // 2. Get all products (UC & Wi-Fi)
  async getProducts() {
    try {
      const res = await fetch(`${this.url}/products.json`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        // Convert object / map to array if necessary
        if (Array.isArray(data)) return data.filter(Boolean);
        return Object.values(data);
      }
    } catch (e) { }
    return null;
  },

  // 3. Update or Save product in Cloud
  async saveProduct(product) {
    try {
      const pid = product.product_id || product.id || Date.now();
      const res = await fetch(`${this.url}/products/${pid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: pid,
          product_id: pid,
          name: product.name,
          category: product.category,
          game_name: product.game_name || "",
          price: parseFloat(product.price),
          original_price: (product.original_price !== undefined && product.original_price !== null && product.original_price !== "") ? parseFloat(product.original_price) : null,
          offer_buy_qty: (product.offer_buy_qty !== undefined && product.offer_buy_qty !== null && product.offer_buy_qty !== "") ? parseInt(product.offer_buy_qty, 10) : null,
          offer_free_qty: (product.offer_free_qty !== undefined && product.offer_free_qty !== null && product.offer_free_qty !== "") ? parseInt(product.offer_free_qty, 10) : null,
          details: product.details || "",
          product_code: String(product.product_code || pid),
          auto_code: product.auto_code || "",
          icon: product.icon || (product.category === "WiFi" ? "assets/icons/wifi-ticket.svg" : (product.category === "Cyber" ? "assets/icons/cyber-pc.svg" : "assets/icons/uc-stack.svg")),
          icon_custom: !!product.icon_custom,
          is_active: product.is_active !== false
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateProductIcon(productId, iconVal, isCustom = true) {
    try {
      const res = await fetch(`${this.url}/products/${productId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ icon: iconVal, icon_custom: !!isCustom })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteProduct(productId) {
    try {
      const res = await fetch(`${this.url}/products/${productId}.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateProductPrice(productId, newPrice) {
    try {
      const res = await fetch(`${this.url}/products/${productId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: parseFloat(newPrice) })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Sequential atomic-like counters: Products start at 1, wifi follows, new items continue incrementally
  async getNextProductId() {
    try {
      let lastId = 11;
      const res = await fetch(`${this.url}/counters/products_last_id.json?ts=${Date.now()}`);
      if (res.ok) {
        const val = await res.json();
        if (typeof val === "number" && val >= 11) lastId = val;
      }
      const prods = await this.getProducts();
      if (Array.isArray(prods)) {
        for (const p of prods) {
          const num = parseInt(p.product_id || p.id, 10);
          if (!isNaN(num) && num > lastId && num < 1000000) {
            lastId = num;
          }
        }
      }
      const nextId = lastId + 1;
      await fetch(`${this.url}/counters/products_last_id.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextId)
      });
      return nextId;
    } catch (e) {
      return 12;
    }
  },

  // 3b. Online Game Sections (أقسام الألعاب الأونلاين)
  async getGameSections() {
    try {
      const res = await fetch(`${this.url}/game_sections.json`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        if (Array.isArray(data)) return data.filter(Boolean);
        return Object.values(data).filter(Boolean);
      }
    } catch (e) { }
    return [];
  },

  async saveGameSection(section) {
    try {
      const sid = section.id || ("sec_" + Date.now());
      const res = await fetch(`${this.url}/game_sections/${encodeURIComponent(sid)}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sid,
          key: section.key || section.name,
          name: section.name,
          icon: section.icon || "",
          wrapClass: section.wrapClass || "acc",
          is_builtin: Boolean(section.is_builtin),
          is_active: section.is_active !== false,
          created_at: section.created_at || new Date().toISOString()
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteGameSection(sectionId) {
    try {
      const res = await fetch(`${this.url}/game_sections/${encodeURIComponent(sectionId)}.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Sequential atomic-like counters: Marketplace starts at 1, new listings continue incrementally
  async getNextMarketplaceId() {
    try {
      let lastId = 12;
      const res = await fetch(`${this.url}/counters/marketplace_last_id.json?ts=${Date.now()}`);
      if (res.ok) {
        const val = await res.json();
        if (typeof val === "number" && val >= 12) lastId = val;
      }
      const items = await this.getMarketplace();
      if (Array.isArray(items)) {
        for (const it of items) {
          const num = parseInt(it.account_id || it.id, 10);
          if (!isNaN(num) && num > lastId && num < 1000000) {
            lastId = num;
          }
        }
      }
      const nextId = lastId + 1;
      await fetch(`${this.url}/counters/marketplace_last_id.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextId)
      });
      return nextId;
    } catch (e) {
      return 13;
    }
  },

  // 4. Get all marketplace accounts & popularity cards
  async getMarketplace() {
    try {
      const res = await fetch(`${this.url}/marketplace.json`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        if (Array.isArray(data)) return data.filter(Boolean);
        return Object.values(data);
      }
    } catch (e) { }
    return null;
  },

  async getMarketplaceAccounts() {
    return this.getMarketplace();
  },

  // 5. Add new account / card to Cloud marketplace
  async addMarketplaceAccount(account) {
    try {
      const aid = account.account_id || Date.now();
      const res = await fetch(`${this.url}/marketplace/${aid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(account)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 6. Update account status
  async updateMarketplaceStatus(accountId, status, extraFields = {}) {
    try {
      const payload = { status, ...(extraFields || {}) };
      const res = await fetch(`${this.url}/marketplace/${accountId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 6.5. Delete account from marketplace
  async deleteMarketplaceAccount(accountId) {
    try {
      const res = await fetch(`${this.url}/marketplace/${accountId}.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 7. Get user by phone number or pubg ID (handles any phone prefix 010 / 10 / +20)
  async getUser(identifier) {
    if (!identifier) return null;
    try {
      const raw = String(identifier).trim();
      const digitsOnly = raw.replace(/[^0-9]/g, "");

      // Normalize common Egyptian phone formats
      let variants = [raw];
      if (digitsOnly) {
        variants.push(digitsOnly);
        if (digitsOnly.startsWith("20") && digitsOnly.length === 12) {
          variants.push("0" + digitsOnly.slice(2));
          variants.push(digitsOnly.slice(2));
        } else if (digitsOnly.startsWith("0") && digitsOnly.length === 11) {
          variants.push(digitsOnly.slice(1));
          variants.push("2" + digitsOnly);
        } else if (!digitsOnly.startsWith("0") && digitsOnly.length === 10) {
          variants.push("0" + digitsOnly);
        }
      }

      // 1. Direct path check on Firebase RTDB
      for (const v of variants) {
        if (!v) continue;
        const res = await fetch(`${this.url}/users/${v}.json`);
        if (res.ok) {
          const u = await res.json();
          if (u && (u.phone_number || u.user_id || u.name)) {
            u._dbKey = v;
            const b = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
            u.balance = b;
            u.wallet_balance = b;
            const c = parseInt((u.coins !== undefined ? u.coins : u.points) || 0, 10);
            u.coins = c;
            u.points = c;
            const isAsst = !u.is_admin && !!(u.is_assistant || u.role === "assistant" || u.role === "cashier");
            u.is_assistant = isAsst;
            if (isAsst) u.role = "assistant";
            return u;
          }
        }
      }

      // 2. Query all users from RTDB if direct lookup failed
      const allRes = await fetch(`${this.url}/users.json`);
      if (allRes.ok) {
        const allUsers = await allRes.json();
        if (allUsers) {
          for (const key in allUsers) {
            const u = allUsers[key];
            if (!u) continue;
            const uPhone = String(u.phone_number || key).replace(/[^0-9]/g, "");
            const uPubg = String(u.pubg_id || "").trim();
            for (const v of variants) {
              if (v && (uPhone === v || arePhonesMatching(uPhone, v) || uPubg === v)) {
                u._dbKey = key;
                const b = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
                u.balance = b;
                u.wallet_balance = b;
                const c = parseInt((u.coins !== undefined ? u.coins : u.points) || 0, 10);
                u.coins = c;
                u.points = c;
                const isAsst = !u.is_admin && !!(u.is_assistant || u.role === "assistant" || u.role === "cashier");
                u.is_assistant = isAsst;
                if (isAsst) u.role = "assistant";
                return u;
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn("Firebase getUser error:", e);
    }
    return null;
  },

  // 7.5. Update user password in Firebase Realtime Database
  async updateUserPassword(phone, newHashedPassword, plainPassword = null) {
    try {
      const u = await this.getUser(phone);
      const keyPhone = u?.phone_number ? String(u.phone_number).replace(/[^0-9]/g, "") : String(phone).replace(/[^0-9]/g, "");
      if (!keyPhone) return false;

      const payload = { password_hash: newHashedPassword };
      // Security: never store plaintext passwords in Firebase RTDB.

      const res = await fetch(`${this.url}/users/${keyPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Internal helper: find first user matching a predicate in RTDB
  async _findUserInCloud(predicate) {
    try {
      const res = await fetch(`${this.url}/users.json`);
      if (res.ok) {
        const users = await res.json();
        if (users) {
          for (const key in users) {
            const u = users[key];
            if (u && predicate(u)) return u;
          }
        }
      }
    } catch (e) {
      console.warn("Cloud user lookup error:", e);
    }
    return null;
  },

  // 7.6. Get user by email address (Google or Facebook)
  async getUserByEmail(email) {
    if (!email) return null;
    const cleanEmail = String(email).trim().toLowerCase();
    return this._findUserInCloud(u =>
      (u.email && String(u.email).trim().toLowerCase() === cleanEmail) ||
      (u.google_email && String(u.google_email).trim().toLowerCase() === cleanEmail) ||
      (u.facebook_email && String(u.facebook_email).trim().toLowerCase() === cleanEmail)
    );
  },

  // 7.7. Get user by Google UID / sub
  async getUserByGoogleId(googleId) {
    if (!googleId) return null;
    const cleanId = String(googleId).trim();
    return this._findUserInCloud(u =>
      (u.google_id && String(u.google_id).trim() === cleanId) ||
      (u.google_sub && String(u.google_sub).trim() === cleanId)
    );
  },

  // 7.8. Get user by Facebook User ID
  async getUserByFacebookId(fbId) {
    if (!fbId) return null;
    const cleanId = String(fbId).trim();
    return this._findUserInCloud(u => u.facebook_id && String(u.facebook_id).trim() === cleanId);
  },

  // Helper: Secure password verification using WebCrypto PBKDF2-SHA256 (identical to backend)
  async verifyPassword(plainPassword, storedHash) {
    if (!storedHash) return false;
    if (storedHash === plainPassword) return true;
    if (!storedHash.includes("$")) return false;
    try {
      const [saltHex, expectedHex] = storedHash.split("$");
      const enc = new TextEncoder();
      const keyMaterial = await crypto.subtle.importKey(
        "raw",
        enc.encode(plainPassword),
        { name: "PBKDF2" },
        false,
        ["deriveBits"]
      );
      const derived = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: enc.encode(saltHex),
          iterations: 200000,
          hash: "SHA-256"
        },
        keyMaterial,
        256
      );
      const hex = Array.from(new Uint8Array(derived))
        .map(b => b.toString(16).padStart(2, "0"))
        .join("");
      return hex === expectedHex;
    } catch (e) {
      console.warn("Password verification error:", e);
      return false;
    }
  },

  // Helper: Secure password hashing using WebCrypto PBKDF2-SHA256
  async hashPassword(plainPassword) {
    const saltBytes = new Uint8Array(16);
    crypto.getRandomValues(saltBytes);
    const saltHex = Array.from(saltBytes).map(b => b.toString(16).padStart(2, "0")).join("");
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(plainPassword),
      { name: "PBKDF2" },
      false,
      ["deriveBits"]
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: enc.encode(saltHex),
        iterations: 200000,
        hash: "SHA-256"
      },
      keyMaterial,
      256
    );
    const hashHex = Array.from(new Uint8Array(derived)).map(b => b.toString(16).padStart(2, "0")).join("");
    return `${saltHex}$${hashHex}`;
  },

  // 8. Find user by PUBG ID
  async getUserByPubgId(pubgId) {
    try {
      const cleanId = String(pubgId || "").trim();
      const res = await fetch(`${this.url}/users.json`);
      if (res.ok) {
        const users = await res.json();
        if (!users) return null;
        for (const phone in users) {
          const u = users[phone];
          if (u && String(u.pubg_id).trim() === cleanId) {
            return u;
          }
        }
      }
    } catch (e) { }
    return null;
  },

  // 9. Save or update user (uses PATCH to prevent overwriting cloud roles, is_assistant, or balance)
  async saveUser(user) {
    try {
      const cleanPhone = (user.phone_number || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(user)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 10. Update user PUBG ID
  async updateUserPubgId(phone, pubgId) {
    try {
      const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pubg_id: String(pubgId).trim() })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 10.1 Check if PUBG ID is already used by another user
  async checkPubgIdExists(pubgId, excludePhone = "") {
    try {
      const targetId = String(pubgId || "").trim();
      if (!targetId) return false;
      const cleanExclude = (excludePhone || "").replace(/[^0-9]/g, "");

      const res = await fetch(`${this.url}/users.json`);
      if (res.ok) {
        const users = await res.json();
        if (users && typeof users === "object") {
          for (const [phoneKey, u] of Object.entries(users)) {
            if (!u) continue;
            const uPhone = String(u.phone_number || phoneKey).replace(/[^0-9]/g, "");
            if (cleanExclude && uPhone === cleanExclude) continue;
            if (u.pubg_id && String(u.pubg_id).trim() === targetId) {
              return true;
            }
          }
        }
      }
    } catch (e) {
      console.warn("checkPubgIdExists error:", e);
    }
    return false;
  },

  // 11. Create new purchase order
  async createOrder(order) {
    try {
      const oid = order.order_id || Date.now();
      order.order_id = oid;
      if (order.is_read_by_admin === undefined) {
        order.is_read_by_admin = false;
      }
      const res = await fetch(`${this.url}/orders/${oid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(order)
      });

      // Dispatch real-time alert to Admin Management Telegram Group
      if (!order.skip_default_telegram) try {
        const isRecharge = order.product_category === "Recharge" || String(order.product_name).includes("شحن رصيد");
        const isMarket = order.product_category === "Marketplace";
        const isUC = order.product_category === "UC" || String(order.product_name).includes("UC") || String(order.product_name).includes("شدات");
        const isCyber = order.product_category === "Cyber Gaming" || order.product_category === "Cyber" || String(order.product_name).includes("كمبيوتر");
        const isWiFi = order.product_category === "WiFi" || String(order.product_name).includes("واي فاي");

        let catTitle = "طلب شراء جديد وارد 📦";
        if (order.escrow_status === "frozen") catTitle = "🔒 طلب شحن لعبة أونلاين وارد (رصيد مجمد) 🎮";
        else if (isUC) catTitle = "🎮 طلب شحن شدات ببجي وارد ⚡";
        else if (isRecharge) catTitle = "طلب شحن رصيد محفظة 💳";
        else if (isMarket) catTitle = "عملية شراء من سوق المعروضات 🛍️";
        else if (isCyber) catTitle = "🎮 شراء كارت ساعات كمبيوتر 🖥️";
        else if (isWiFi) catTitle = "📶 شراء كارت واي فاي ⚡";

        const tgDetails = {
          "رقم المعاملة": `#${order.order_id}`,
          "الباقة / المنتج": order.product_name || "—",
          "القسم": order.product_category || "عام",
          "المبلغ": `${order.product_price || order.unit_price || 0} ج.م`,
          "العميل": order.user_name || order.user_phone || "عميل المتجر",
          "الهاتف": order.user_phone || "—",
          "طريقة الدفع": order.payment_method || order.payment_proof || "—",
          "الحالة": order.status || "قيد المراجعة"
        };
        if (order.player_id) {
          tgDetails["رقم الآيدي (Player ID)"] = order.player_id;
        }

        if (typeof window.sendAdminManagementTelegramLog === "function") {
          window.sendAdminManagementTelegramLog(
            "معاملات",
            catTitle,
            `تم تسجيل معاملة جديدة بقيمة <b>${order.product_price || order.unit_price || 0} ج.م</b>.`,
            tgDetails,
            isUC ? "SUCCESS" : "INFO"
          );
        } else {
          // Queue alert to server worker (no bot token in browser/APK)
          const CHAT_ID = "-1005872151296";
          let text = `💳 <b>[إشعار إدارة الجوكر - معاملات]</b> 💳\n`;
          text += `📌 <b>${catTitle}</b>\n`;
          text += `──────────────────\n`;
          text += `تم تسجيل معاملة جديدة بقيمة <b>${order.product_price || order.unit_price || 0} ج.م</b>.\n\n📋 <b>التفاصيل:</b>\n`;
          for (const [k, v] of Object.entries(tgDetails)) {
            text += `• <b>${k}:</b> <code>${v}</code>\n`;
          }
          text += `\n⏰ <code>${new Date().toLocaleString("ar-EG")}</code>`;
          this.enqueueTelegramAlert(CHAT_ID, text, "admin", "", "HTML").catch(() => {});
        }
      } catch (_) {}

      return res.ok ? oid : false;
    } catch (e) {
      return false;
    }
  },

  // Queue automated WhatsApp DM to customer (sent by server broadcast_worker.py from dedicated 012 bridge)
  async enqueueUserWhatsAppDM(phone, message) {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      const text = String(message || "").trim();
      if (!cleanPhone || !text) return false;
      const qid = `wadm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const res = await fetch(`${this.url}/user_wa_queue/${qid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: qid,
          phone: cleanPhone,
          message: text,
          status: "pending",
          created_at: new Date().toISOString()
        })
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  // Queue Telegram alert via Firebase (server broadcast_worker.py sends using .env tokens)
  async enqueueTelegramAlert(chatId, text, botKind = "admin", photoUrl = "", parseMode = "HTML") {
    try {
      const aid = `tga_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const res = await fetch(`${this.url}/telegram_alerts_queue/${aid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: aid,
          chat_id: String(chatId || ""),
          text: String(text || ""),
          photo_url: String(photoUrl || ""),
          bot_kind: String(botKind || "admin"),
          parse_mode: String(parseMode || "HTML"),
          status: "pending",
          created_at: new Date().toISOString()
        })
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  // 12. Get orders
  async getOrders(userPhone = null) {
    try {
      const res = await fetch(`${this.url}/orders.json`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        const all = Array.isArray(data) ? data.filter(Boolean) : Object.values(data);
        if (userPhone) {
          return all.filter(o => {
            if (!o) return false;
            return arePhonesMatching(o.user_phone, userPhone) || (o.assigned_to_phone && arePhonesMatching(o.assigned_to_phone, userPhone));
          });
        }
        return all;
      }
    } catch (e) { }
    return [];
  },

  // 13. Get Live Update config
  async getLiveUpdateConfig() {
    try {
      const res = await fetch(`${this.url}/live_updates.json`);
      if (res.ok) return await res.json();
    } catch (e) { }
    return null;
  },

  // 14. Save Live Update config
  async saveLiveUpdateConfig(config) {
    try {
      const res = await fetch(`${this.url}/live_updates.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 15. Update user wallet balance directly in Cloud RTDB
  async updateUserBalance(phone, newBalance) {
    try {
      const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const nb = parseFloat(newBalance);
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet_balance: nb, balance: nb })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateUserWallet(phone, newBalance) {
    return this.updateUserBalance(phone, newBalance);
  },

  // 15.5. Update user's client app version in Cloud RTDB
  async updateUserAppVersion(phone, appVersion) {
    try {
      const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app_version: appVersion,
          last_active_at: new Date().toISOString()
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 16. Update user KYC / National ID & Biometric Verification in Cloud RTDB
  async updateUserKYC(phone, kycData) {
    try {
      const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_id_verified: kycData.is_id_verified !== undefined ? kycData.is_id_verified : true,
          national_id: kycData.national_id,
          id_card_image: kycData.id_card_image || kycData.id_card_front || "",
          id_card_front: kycData.id_card_front || kycData.id_card_image || "",
          id_card_back: kycData.id_card_back || "",
          live_selfie_image: kycData.live_selfie_image || "",
          profile_photo: kycData.profile_photo || "",
          match_score: typeof kycData.match_score === "number" ? kycData.match_score : 92,
          kyc_status: kycData.kyc_status || "verified",
          governorate: kycData.governorate || "",
          birth_date: kycData.birth_date || "",
          gender: kycData.gender || "",
          kyc_updated_at: new Date().toISOString()
        })
      });

      // Dispatch KYC alert to Admin Management Telegram Group
      try {
        if (typeof window.sendAdminManagementTelegramLog === "function") {
          const isAuto = kycData.kyc_status === "verified";
          window.sendAdminManagementTelegramLog(
            "مشاكل",
            isAuto ? "توثيق هوية مستخدم معتمد آلياً 🪪" : "طلب توثيق هوية جديد قيد المراجعة 🪪",
            `قام المستخدم بتقديم بيانات بطاقة الهوية الوطنية والتحقق البيومتري.`,
            {
              "الهاتف": cleanPhone,
              "الرقم القومي": kycData.national_id || "—",
              "المحافظة": kycData.governorate || "—",
              "نسبة التطابق": `${kycData.match_score || 0}%`,
              "الحالة": isAuto ? "معتمد فورياً" : "معلق للمراجعة"
            },
            isAuto ? "SUCCESS" : "WARNING"
          );
        }
      } catch (_) {}

      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 16.1 Admin update KYC status (Approve / Reject) in Cloud RTDB
  async updateUserKYCStatus(phone, status, isVerified, notes = "") {
    try {
      const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const payload = {
        is_id_verified: !!isVerified,
        kyc_status: status,
        kyc_review_notes: notes || "",
        kyc_reviewed_at: new Date().toISOString()
      };
      if (status === "rejected" || !isVerified) {
        payload.national_id = null;
        payload.id_card_front = null;
        payload.id_card_back = null;
        payload.live_selfie_image = null;
        payload.national_id_image = null;
        payload.id_governorate = null;
        payload.id_birthdate = null;
        payload.id_gender = null;
        payload.match_score = null;
      }
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      // Dispatch admin KYC action alert to Telegram Admin Group
      try {
        if (typeof window.sendAdminManagementTelegramLog === "function") {
          const isAcc = status === "verified" || isVerified;
          window.sendAdminManagementTelegramLog(
            "مشاكل",
            isAcc ? "قبول واعتماد توثيق هوية مستخدم ✅" : "رفض توثيق هوية مستخدم ❌",
            isAcc ? `تمت مراجعة واعتماد بطاقة المستخدم وتوثيق حسابه بنجاح.` : `تم رفض توثيق حساب المستخدم وإعادته للحالة غير الموثقة.`,
            {
              "الهاتف": cleanPhone,
              "القرار": isAcc ? "معتمد وموثق" : "مرفوض",
              "الملاحظات": notes || "بدون ملاحظات"
            },
            isAcc ? "SUCCESS" : "WARNING"
          );
        }
      } catch (_) {}

      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 17. Get all users for admin
  async getAllUsers() {
    try {
      const res = await fetch(`${this.url}/users.json`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        return Object.values(data).map(u => {
          if (u && typeof u === "object") {
            const b = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
            u.balance = b;
            u.wallet_balance = b;
            const c = parseInt((u.coins !== undefined ? u.coins : u.points) || 0, 10);
            u.coins = c;
            u.points = c;
            const isAsst = !u.is_admin && !!(u.is_assistant || u.role === "assistant" || u.role === "cashier");
            u.is_assistant = isAsst;
            if (isAsst) u.role = "assistant";
          }
          return u;
        });
      }
    } catch (e) { }
    return [];
  },

  // 18. Update order status in Cloud RTDB
  async updateOrderStatus(orderId, status, deliveredCode = null) {
    try {
      const patch = { status, is_read_by_admin: true };
      if (deliveredCode) patch.delivered_code = deliveredCode;
      const res = await fetch(`${this.url}/orders/${orderId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 18b. Update order read status by admin
  async updateOrderReadStatus(orderId, isRead = true) {
    try {
      const res = await fetch(`${this.url}/orders/${orderId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_read_by_admin: !!isRead })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 19. Get Wi-Fi cards from Cloud RTDB
  async getWiFiCards() {
    try {
      let data = null;
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("wifi_cards", "list");
        if (aRes && aRes.ok && aRes.data) data = aRes.data;
      }
      if (!data) {
        const res = await fetch(`${this.url}/wifi_cards.json`);
        if (res.ok) data = await res.json();
      }
      if (data) {
        const entries = Array.isArray(data)
          ? data.map((c, idx) => [String(idx), c])
          : Object.entries(data);
        return entries
          .filter(([, c]) => Boolean(c))
          .map(([k, c]) => ({
            ...c,
            card_id: c.card_id || c.id || k,
            is_used: !!c.is_used
          }));
      }
    } catch (e) { }
    return [];
  },

  // Save single Wi-Fi card to Cloud
  async saveWiFiCard(card) {
    try {
      const cid = card.card_id || Date.now();
      const item = {
        ...card,
        card_id: cid,
        is_used: !!card.is_used,
        created_at: card.created_at || new Date().toISOString()
      };
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("wifi_cards", "save", { key: String(cid), item });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/wifi_cards/${cid}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Save batch Wi-Fi cards
  async saveWiFiCardsBatch(cardsArray) {
    if (!cardsArray || cardsArray.length === 0) return true;
    try {
      const patchObj = {};
      cardsArray.forEach((c, idx) => {
        const cid = c.card_id || (Date.now() + idx);
        patchObj[cid] = {
          ...c,
          card_id: cid,
          is_used: !!c.is_used,
          created_at: c.created_at || new Date().toISOString()
        };
      });
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("wifi_cards", "save_batch", { items: patchObj });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/wifi_cards.json`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patchObj) });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Delete Wi-Fi card
  async deleteWiFiCard(cardId) {
    try {
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("wifi_cards", "delete", { key: String(cardId) });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/wifi_cards/${cardId}.json`, { method: "DELETE" });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Delete batch of Wi-Fi cards in a single network request
  async deleteWiFiCardsBatch(cardIds) {
    if (!cardIds || cardIds.length === 0) return true;
    try {
      const patchObj = {};
      cardIds.forEach(id => {
        patchObj[id] = null;
      });
      const res = await fetch(`${this.url}/wifi_cards.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchObj)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // Delete all Wi-Fi cards (clear whole inventory)
  async deleteAllWiFiCards() {
    try {
      const res = await fetch(`${this.url}/wifi_cards.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 20. Dispense Wi-Fi card with cloud persistence
  async dispenseWiFiCard(userPhone, criteria = {}) {
    try {
      // Always route through Cloudflare Worker (works since /wifi_cards is locked HTTP 401 on Firebase!)
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.()) {
        const wRes = await window.aljokerApi.dispenseCard("wifi", userPhone, criteria, 1);
        if (wRes && wRes.ok && Array.isArray(wRes.cards) && wRes.cards.length > 0) {
          return wRes.cards[0];
        }
        return null;
      }
      const cards = await this.getWiFiCards();
      const cleanPhone = (userPhone || "").replace(/[^0-9]/g, "");

      // Target card type, product id or product code
      const rawType = (typeof criteria === "string" ? criteria : (criteria.card_type || "")).toUpperCase().trim();
      const targetPCode = ((typeof criteria === "object" ? criteria.product_code : "") || "").toUpperCase().trim();
      const targetPid = ((typeof criteria === "object" ? criteria.product_id : "") || "").toString().trim();

      // 1. Exact match first so custom WiFi categories (e.g. "MEGA-50" or specific product_id) don't get misclassified
      let availableCard = cards.find(c => {
        if (c.is_used) return false;
        const cType = (c.card_type || "").toUpperCase().trim();
        const cPCode = (c.product_code || "").toUpperCase().trim();
        const cPid = String(c.product_id || "").trim();

        if (targetPid && cPid && cPid === targetPid) return true;
        if (targetPCode && (cPCode === targetPCode || cType === targetPCode)) return true;
        if (rawType && (cType === rawType || cPCode === rawType || cPCode === `WIFI-${rawType}`)) return true;
        return false;
      });

      // 2. Boundary-safe duration normalize (e.g. 9 -> 1H, 10 -> 2H, 11 -> 7H), without hijacking custom codes like MEGA-50
      let targetType = rawType;
      if (/^(?:WIFI-)?30D$/.test(rawType) || rawType.includes("شهر") || rawType === "30") targetType = "30D";
      else if (/^(?:WIFI-)?1D$/.test(rawType) || rawType.includes("يوم") || /\b24\b/.test(rawType)) targetType = "1D";
      else if (/^(?:WIFI-)?12H$/.test(rawType) || /\b12\s*(?:H|س|$)/.test(rawType)) targetType = "12H";
      else if (/^(?:WIFI-)?7H$/.test(rawType) || /\b7\s*(?:H|س|$)/.test(rawType) || targetPCode === "11" || targetPid === "11") targetType = "7H";
      else if (/^(?:WIFI-)?5H$/.test(rawType) || /\b5\s*(?:H|س|$)/.test(rawType)) targetType = "5H";
      else if (/^(?:WIFI-)?3H$/.test(rawType) || /\b3\s*(?:H|س|$)/.test(rawType)) targetType = "3H";
      else if (/^(?:WIFI-)?2H$/.test(rawType) || /\b2\s*(?:H|س|$)/.test(rawType) || rawType.includes("ساعتين") || targetPCode === "10" || targetPid === "10") targetType = "2H";
      else if (/^(?:WIFI-)?1H$/.test(rawType) || /\b1\s*(?:H|س|$)/.test(rawType) || targetPCode === "9" || targetPid === "9" || rawType.includes("ساعة") || rawType.includes("ساعه")) targetType = "1H";

      // Find unused card matching normalized criteria
      if (!availableCard) {
        availableCard = cards.find(c => {
          if (c.is_used) return false;
          const cType = (c.card_type || "").toUpperCase().trim();
          const cPCode = (c.product_code || "").toUpperCase().trim();

          if (targetType && (cType === targetType || cPCode === targetType || cPCode === `WIFI-${targetType}`)) return true;
          if (targetPCode && (cPCode === targetPCode || cType === targetPCode)) return true;
          if (targetPid && (cPCode === targetPid || cType === targetPid)) return true;
          return false;
        });
      }

      // If still not found and no specific criteria, any unused card
      if (!availableCard && !targetType && !targetPCode && !targetPid) {
        availableCard = cards.find(c => !c.is_used);
      }

      if (!availableCard) {
        return null; // Out of stock! Do NOT generate fake random code!
      }

      // Mark existing card as used
      await fetch(`${this.url}/wifi_cards/${availableCard.card_id}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_used: true,
          used_by: cleanPhone,
          used_at: new Date().toISOString()
        })
      });

      const updatedPool = cards.map(c => c.card_id === availableCard.card_id ? { ...c, is_used: true } : c);
      this.checkLowCardStockAndNotify("wifi", updatedPool, true).catch(() => { });

      return {
        card_id: availableCard.card_id,
        card_code: availableCard.card_code,
        card_type: availableCard.card_type,
        product_code: availableCard.product_code
      };
    } catch (e) {
      console.error("dispenseWiFiCard error:", e);
      return null;
    }
  },

  async dispenseMultipleWiFiCards(userPhone, criteria = {}, count = 1) {
    try {
      // Always route through Cloudflare Worker (fixes locked /wifi_cards HTTP 401 for all customers!)
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.()) {
        const qty = Math.max(1, parseInt(count, 10) || 1);
        const wRes = await window.aljokerApi.dispenseCard("wifi", userPhone, criteria, qty);
        if (wRes && wRes.ok && Array.isArray(wRes.cards) && wRes.cards.length > 0) {
          return wRes.cards;
        }
        return null;
      }
      const cards = await this.getWiFiCards();
      const cleanPhone = (userPhone || "").replace(/[^0-9]/g, "");

      const rawType = (typeof criteria === "string" ? criteria : (criteria.card_type || "")).toUpperCase().trim();
      const targetPCode = ((typeof criteria === "object" ? criteria.product_code : "") || "").toUpperCase().trim();
      const targetPid = ((typeof criteria === "object" ? criteria.product_id : "") || "").toString().trim();

      // Normalize target type
      let targetType = rawType;
      if (rawType.includes("7") || targetPCode === "11" || targetPid === "11") targetType = "7H";
      else if (rawType.includes("2") || targetPCode === "10" || targetPid === "10") targetType = "2H";
      else if (rawType.includes("1") || targetPCode === "9" || targetPid === "9") targetType = "1H";

      // Find unused matching cards
      const availableCards = cards.filter(c => {
        if (c.is_used) return false;
        const cType = (c.card_type || "").toUpperCase().trim();
        const cPCode = (c.product_code || "").toUpperCase().trim();

        if (targetType && (cType === targetType || cPCode === targetType || cPCode === `WIFI-${targetType}`)) return true;
        if (targetPCode && (cPCode === targetPCode || cType === targetPCode)) return true;
        if (targetPid && (cPCode === targetPid || cType === targetPid)) return true;
        return false;
      });

      // If needed, fallback to broader search
      if (availableCards.length < count && targetType) {
        cards.forEach(c => {
          if (!c.is_used && !availableCards.some(a => a.card_id === c.card_id)) {
            if ((c.card_type || "").toUpperCase().includes(targetType)) {
              availableCards.push(c);
            }
          }
        });
      }

      if (availableCards.length < count) {
        return null; // Not enough cards in stock!
      }

      const pickedCards = availableCards.slice(0, count);
      const results = [];

      for (const card of pickedCards) {
        await fetch(`${this.url}/wifi_cards/${card.card_id}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            is_used: true,
            used_by: cleanPhone,
            used_at: new Date().toISOString()
          })
        });

        results.push({
          card_id: card.card_id,
          card_code: card.card_code,
          card_type: card.card_type,
          product_code: card.product_code
        });
      }

      if (results.length > 0) {
        const usedSet = new Set(results.map(x => String(x.card_id)));
        const updatedPool = cards.map(c => usedSet.has(String(c.card_id)) ? { ...c, is_used: true } : c);
        this.checkLowCardStockAndNotify("wifi", updatedPool, true).catch(() => { });
      }

      return results;
    } catch (e) {
      console.error("dispenseMultipleWiFiCards error:", e);
      return null;
    }
  },

  // 20.1 Cyber Gaming Cards Management (كروت وساعات لعب السيبر)
  async getCyberCards() {
    try {
      let data = null;
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("cyber_cards", "list");
        if (aRes && aRes.ok && aRes.data) data = aRes.data;
      }
      if (!data) {
        const res = await fetch(`${this.url}/cyber_cards.json`);
        if (res.ok) data = await res.json();
      }
      if (data) {
        const entries = Array.isArray(data)
          ? data.map((c, idx) => [String(idx), c])
          : Object.entries(data);
        return entries
          .filter(([, c]) => Boolean(c))
          .map(([k, c]) => ({
            ...c,
            card_id: c.card_id || c.id || k,
            is_used: !!c.is_used
          }));
      }
    } catch (e) {}
    return [];
  },

  async saveCyberCard(card) {
    try {
      const cid = card.card_id || Date.now();
      const item = {
        ...card,
        card_id: cid,
        is_used: !!card.is_used,
        created_at: card.created_at || new Date().toISOString()
      };
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("cyber_cards", "save", { key: String(cid), item });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/cyber_cards/${cid}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async saveCyberCardsBatch(cardsArray) {
    if (!cardsArray || cardsArray.length === 0) return true;
    try {
      const patchObj = {};
      cardsArray.forEach((c, idx) => {
        const cid = c.card_id || (Date.now() + idx);
        patchObj[cid] = {
          ...c,
          card_id: cid,
          is_used: !!c.is_used,
          created_at: c.created_at || new Date().toISOString()
        };
      });
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("cyber_cards", "save_batch", { items: patchObj });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/cyber_cards.json`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patchObj) });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteCyberCard(cardId) {
    try {
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("cyber_cards", "delete", { key: String(cardId) });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/cyber_cards/${cardId}.json`, { method: "DELETE" });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteCyberCardsBatch(cardIds) {
    if (!cardIds || cardIds.length === 0) return true;
    try {
      const patchObj = {};
      cardIds.forEach(id => {
        patchObj[id] = null;
      });
      const res = await fetch(`${this.url}/cyber_cards.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchObj)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteAllCyberCards() {
    try {
      const res = await fetch(`${this.url}/cyber_cards.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async dispenseCyberCard(userPhone, criteria = {}) {
    try {
      // Always route through Cloudflare Worker (works since /cyber_cards is locked HTTP 401 on Firebase!)
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.()) {
        const cRes = await window.aljokerApi.dispenseCard("cyber", userPhone, criteria, 1);
        if (cRes && cRes.ok && Array.isArray(cRes.cards) && cRes.cards.length > 0) {
          return cRes.cards[0];
        }
        return null;
      }
      const cards = await this.getCyberCards();
      const cleanPhone = (userPhone || "").replace(/[^0-9]/g, "");

      const rawType = (typeof criteria === "string" ? criteria : (criteria.card_type || criteria.product_code || criteria.product_name || "")).toUpperCase().trim();
      const isVip = rawType.includes("VIP") || (typeof criteria === "object" && ((criteria.product_name || "").toUpperCase().includes("VIP") || (criteria.name || "").toUpperCase().includes("VIP")));

      // Normalize target type: 1H, 2H, 3H, 5H, 1D (with VIP awareness and exact ID match)
      let targetType = "1H";
      if (typeof window !== "undefined" && typeof window.getCyberProductDuration === "function" && typeof criteria === "object") {
        targetType = window.getCyberProductDuration(criteria);
      } else {
        const pid = typeof criteria === "object" ? String(criteria.product_id || criteria.id || "") : "";
        if (pid === "12" || rawType === "12" || rawType === "CYBER-12") targetType = "1H";
        else if (pid === "13" || rawType === "13" || rawType === "CYBER-13") targetType = "2H";
        else if (pid === "14" || rawType === "14" || rawType === "CYBER-14") targetType = "3H";
        else if (pid === "15" || rawType === "15" || rawType === "CYBER-15") targetType = "1H-VIP";
        else if (pid === "16" || rawType === "16" || rawType === "CYBER-16") targetType = "2H-VIP";
        else if (pid === "17" || rawType === "17" || rawType === "CYBER-17") targetType = "3H-VIP";
        else if (rawType.includes("1D") || rawType.includes("يوم") || rawType.includes("DAY") || rawType.includes("24")) targetType = isVip ? "1D-VIP" : "1D";
        else if (rawType.includes("5H") || rawType.includes("5 س") || rawType.includes("5س")) targetType = isVip ? "5H-VIP" : "5H";
        else if (rawType.includes("3H") || rawType.includes("3 س") || rawType.includes("3س") || rawType.includes("3 ساعات")) targetType = isVip ? "3H-VIP" : "3H";
        else if (rawType.includes("2H") || rawType.includes("ساعتين") || rawType.includes("ساعتان") || rawType.includes("2 س") || rawType.includes("2س")) targetType = isVip ? "2H-VIP" : "2H";
        else targetType = isVip ? "1H-VIP" : "1H";
      }

      // Find unused matching cyber card: exact match first (custom pools), then VIP-aware duration fallback
      const targetPCode = (typeof criteria === "object" ? String(criteria.product_code || "") : "").toUpperCase().trim();
      const targetPid = typeof criteria === "object" ? String(criteria.product_id || criteria.id || "") : "";
      let availableCard = cards.find(c => {
        if (c.is_used) return false;
        const cType = (c.card_type || "1H").toUpperCase().trim();
        const cPCode = (c.product_code || "").toUpperCase().trim();
        const cPid = String(c.product_id || "");

        if (targetPid && cPid && cPid === targetPid) return true;
        if (targetPCode && (cPCode === targetPCode || cType === targetPCode)) return true;
        if (rawType && (cType === rawType || cPCode === rawType || cPCode === `CYBER-${rawType}`)) return true;
        return false;
      });

      if (!availableCard) {
        availableCard = cards.find(c => {
          if (c.is_used) return false;
          const cType = (c.card_type || "1H").toUpperCase().trim();
          const cPCode = (c.product_code || "").toUpperCase().trim();
          const isVipCard = cType.includes("VIP") || cPCode.includes("VIP");

          // VIP products require VIP cards; Normal products require Normal cards
          if (isVip !== isVipCard) return false;

          if (cType === targetType || cPCode === targetType || cPCode === `CYBER-${targetType}`) return true;
          const targetDur = targetType.replace("-VIP", "").replace("VIP", "");
          const cardDur = cType.replace("-VIP", "").replace("VIP", "");
          return targetDur === cardDur;
        });
      }

      if (!availableCard) {
        return null; // Out of stock for this specific tier!
      }

      // Mark card as used and permanently remove it from available stock
      await fetch(`${this.url}/cyber_cards/${availableCard.card_id}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_used: true,
          used_by: cleanPhone,
          used_at: new Date().toISOString()
        })
      });

      const updatedPool = cards.map(c => c.card_id === availableCard.card_id ? { ...c, is_used: true } : c);
      this.checkLowCardStockAndNotify("cyber", updatedPool, true).catch(() => { });

      const parsed = (typeof parseCyberCode === "function") ? parseCyberCode(availableCard.card_code) : null;

      return {
        card_id: availableCard.card_id,
        card_code: availableCard.card_code,
        ticket_id: availableCard.ticket_id || parsed?.ticketId || null,
        password: availableCard.password || parsed?.password || availableCard.card_code,
        card_type: availableCard.card_type,
        product_code: availableCard.product_code
      };
    } catch (e) {
      console.error("dispenseCyberCard error:", e);
      return null;
    }
  },

  async dispenseMultipleCyberCards(userPhone, criteria = {}, quantity = 1) {
    const dispensedList = [];
    const count = parseInt(quantity, 10) || 1;
    for (let i = 0; i < count; i++) {
      const card = await this.dispenseCyberCard(userPhone, criteria);
      if (card) {
        dispensedList.push(card);
      } else {
        break;
      }
    }
    return dispensedList;
  },

  // 21. Welcome Bonus Configuration (هدية التسجيل للعملاء الجدد)
  async getWelcomeBonusConfig() {
    try {
      const res = await fetch(`${this.url}/system_settings/welcome_bonus.json`);
      if (res.ok) {
        const data = await res.json();
        if (data) return data;
      }
    } catch (e) { }
    return { enabled: false, amount: 0 };
  },

  async saveWelcomeBonusConfig(config) {
    try {
      const res = await fetch(`${this.url}/system_settings/welcome_bonus.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 21.1 Check if device has already claimed the welcome bonus
  async checkDeviceBonusClaimed(deviceId, hardwareHash) {
    try {
      const devKey = String(deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const hwKey = String(hardwareHash || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();

      // Check by Device ID
      if (devKey && devKey !== "DEV-FALLBACK" && devKey.length >= 6) {
        const resDev = await fetch(`${this.url}/claimed_device_bonuses/${devKey}.json`);
        if (resDev.ok) {
          const valDev = await resDev.json();
          if (valDev) {
            return { claimed: true, reason: "device_id", record: valDev };
          }
        }
      }

      // Check by Hardware Fingerprint
      if (hwKey && hwKey !== "HW-UNKNOWN" && hwKey.length >= 5) {
        const resHw = await fetch(`${this.url}/claimed_device_bonuses/${hwKey}.json`);
        if (resHw.ok) {
          const valHw = await resHw.json();
          if (valHw) {
            return { claimed: true, reason: "hardware_fingerprint", record: valHw };
          }
        }
      }
    } catch (e) {
      console.warn("checkDeviceBonusClaimed error:", e);
    }
    return { claimed: false };
  },

  // 21.2 Record that this device has claimed the welcome bonus
  async recordDeviceBonusClaimed(deviceId, hardwareHash, phone, name, amount) {
    try {
      const devKey = String(deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const hwKey = String(hardwareHash || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const payload = {
        device_id: deviceId,
        hardware_hash: hardwareHash,
        phone_number: phone,
        user_name: name || "",
        amount: parseFloat(amount || 0),
        claimed_at: new Date().toISOString()
      };

      const promises = [];
      if (devKey && devKey.length >= 6) {
        promises.push(fetch(`${this.url}/claimed_device_bonuses/${devKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }));
      }
      if (hwKey && hwKey !== "HW-UNKNOWN" && hwKey.length >= 5) {
        promises.push(fetch(`${this.url}/claimed_device_bonuses/${hwKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }));
      }
      await Promise.allSettled(promises);
      return true;
    } catch (e) {
      console.warn("recordDeviceBonusClaimed error:", e);
      return false;
    }
  },

  // 21.3 Update user device ID & fingerprint
  async updateUserDeviceId(phone, deviceId, hardwareHash) {
    try {
      const cleanPhone = (phone || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: deviceId || null,
          device_fingerprint: hardwareHash || null,
          device_synced_at: new Date().toISOString()
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 21.3.1 Link Account to Device & Register Device Presence (سحب وربط معرف الجهاز بالحسابات)
  async linkDeviceToUser(deviceId, hardwareHash, phone, userName, markBonusClaimed = true) {
    try {
      const cleanPhone = String(phone || "").replace(/[^0-9]/g, "");
      if (!cleanPhone) return false;
      const devKey = String(deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const hwKey = String(hardwareHash || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();

      // 1. Update user profile in RTDB
      await this.updateUserDeviceId(cleanPhone, deviceId, hardwareHash);

      // 2. Register mapping in /device_accounts/{devKey}/{cleanPhone}
      const mappingPayload = {
        phone_number: cleanPhone,
        user_name: userName || "",
        device_id: deviceId || null,
        hardware_hash: hardwareHash || null,
        linked_at: new Date().toISOString(),
        last_seen: new Date().toISOString()
      };

      const promises = [];
      if (devKey && devKey !== "DEV-FALLBACK" && devKey.length >= 6) {
        promises.push(fetch(`${this.url}/device_accounts/${devKey}/${cleanPhone}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mappingPayload)
        }));
      }

      if (hwKey && hwKey !== "HW-UNKNOWN" && hwKey.length >= 5) {
        promises.push(fetch(`${this.url}/device_accounts/${hwKey}/${cleanPhone}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mappingPayload)
        }));
      }

      // 3. Permanently stamp device so duplicate new accounts cannot claim bonus
      if (markBonusClaimed) {
        const bonusPayload = {
          device_id: deviceId,
          hardware_hash: hardwareHash,
          phone_number: cleanPhone,
          user_name: userName || "",
          amount: 0,
          source: "existing_account_device_link",
          claimed_at: new Date().toISOString()
        };
        if (devKey && devKey !== "DEV-FALLBACK" && devKey.length >= 6) {
          promises.push(fetch(`${this.url}/claimed_device_bonuses/${devKey}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(bonusPayload)
          }));
        }
        if (hwKey && hwKey !== "HW-UNKNOWN" && hwKey.length >= 5) {
          promises.push(fetch(`${this.url}/claimed_device_bonuses/${hwKey}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(bonusPayload)
          }));
        }
      }

      await Promise.allSettled(promises);
      return true;
    } catch (e) {
      console.warn("linkDeviceToUser error:", e);
      return false;
    }
  },

  // 21.3.2 Check if Device Has Old/Existing Accounts (فحص وجود حسابات قديمة مسجلة على الجهاز)
  async checkDeviceExistingAccounts(deviceId, hardwareHash, currentPhone = "", customerName = "") {
    try {
      const cleanCurrent = String(currentPhone || "").replace(/[^0-9]/g, "");
      const cleanCustomerName = String(customerName || "").trim().toLowerCase();
      const devKey = String(deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const hwKey = String(hardwareHash || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();

      const foundAccountsMap = new Map();

      // 1. Check /device_accounts/{devKey}
      if (devKey && devKey !== "DEV-FALLBACK" && devKey.length >= 6) {
        try {
          const res = await fetch(`${this.url}/device_accounts/${devKey}.json`);
          if (res.ok) {
            const data = await res.json();
            if (data && typeof data === "object") {
              Object.entries(data).forEach(([phoneKey, acc]) => {
                const p = String(acc?.phone_number || phoneKey).replace(/[^0-9]/g, "");
                if (p && p !== cleanCurrent) {
                  foundAccountsMap.set(p, {
                    phone_number: p,
                    name: acc?.user_name || acc?.name || "",
                    source: "device_accounts"
                  });
                }
              });
            }
          }
        } catch (_) { }
      }

      // 2. Check /device_accounts/{hwKey}
      if (hwKey && hwKey !== "HW-UNKNOWN" && hwKey.length >= 5) {
        try {
          const resHw = await fetch(`${this.url}/device_accounts/${hwKey}.json`);
          if (resHw.ok) {
            const dataHw = await resHw.json();
            if (dataHw && typeof dataHw === "object") {
              Object.entries(dataHw).forEach(([phoneKey, acc]) => {
                const p = String(acc?.phone_number || phoneKey).replace(/[^0-9]/g, "");
                if (p && p !== cleanCurrent && !foundAccountsMap.has(p)) {
                  foundAccountsMap.set(p, {
                    phone_number: p,
                    name: acc?.user_name || acc?.name || "",
                    source: "hardware_accounts"
                  });
                }
              });
            }
          }
        } catch (_) { }
      }

      // 3. Check /claimed_device_bonuses
      let bonusClaimed = false;
      let bonusRecord = null;
      try {
        const bonusCheck = await this.checkDeviceBonusClaimed(deviceId, hardwareHash);
        if (bonusCheck && bonusCheck.claimed) {
          bonusClaimed = true;
          bonusRecord = bonusCheck.record;
          const p = String(bonusRecord?.phone_number || "").replace(/[^0-9]/g, "");
          if (p && p !== cleanCurrent && !foundAccountsMap.has(p)) {
            foundAccountsMap.set(p, {
              phone_number: p,
              name: bonusRecord?.user_name || bonusRecord?.name || "",
              source: "claimed_bonus"
            });
          }
        }
      } catch (_) { }

      // 4. Cross-check /users.json to find any other accounts with same device, hardware hash, or identical name
      let sameNameAccounts = [];
      try {
        const resUsers = await fetch(`${this.url}/users.json`);
        if (resUsers.ok) {
          const allUsers = await resUsers.json();
          if (allUsers && typeof allUsers === "object") {
            Object.values(allUsers).forEach(u => {
              if (!u || !u.phone_number) return;
              const p = String(u.phone_number).replace(/[^0-9]/g, "");
              if (p === cleanCurrent) return;
              const uDev = String(u.device_id || u.deviceId || "").trim();
              const uHw = String(u.device_fingerprint || u.deviceFingerprint || u.hardwareHash || "").trim();
              const uName = String(u.name || "").trim().toLowerCase();

              if ((uDev && devKey && uDev === deviceId) || (uHw && hwKey && uHw === hardwareHash)) {
                foundAccountsMap.set(p, {
                  phone_number: p,
                  name: u.name || "",
                  source: "users_query"
                });
              }

              if (cleanCustomerName && cleanCustomerName.length >= 2 && uName === cleanCustomerName) {
                sameNameAccounts.push({
                  phone_number: p,
                  name: u.name || ""
                });
              }
            });
          }
        }
      } catch (_) { }

      const allAccounts = Array.from(foundAccountsMap.values());
      const hasExistingAccount = allAccounts.length > 0 || bonusClaimed;
      const previousAccount = allAccounts[0] || (bonusRecord ? { phone_number: bonusRecord.phone_number, name: bonusRecord.user_name } : (sameNameAccounts[0] || null));

      return {
        hasExistingAccount: hasExistingAccount,
        accountsCount: allAccounts.length,
        previousAccount: previousAccount,
        allAccounts: allAccounts,
        sameNameAccounts: sameNameAccounts,
        bonusClaimed: bonusClaimed
      };
    } catch (e) {
      console.warn("checkDeviceExistingAccounts error:", e);
      return { hasExistingAccount: false, accountsCount: 0, previousAccount: null, allAccounts: [], sameNameAccounts: [], bonusClaimed: false };
    }
  },

  // 21.3.3 Get All Device Mappings for Admin Panel
  async getAllDeviceAccounts() {
    try {
      const res = await fetch(`${this.url}/device_accounts.json`);
      if (res.ok) return await res.json();
    } catch (_) { }
    return {};
  },

  // 21.4 Recharge Cards & Coupons Management (كروت الشحن وكوبونات الهدايا)
  async getRechargeCards() {
    try {
      let data = null;
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("recharge_cards", "list");
        if (aRes && aRes.ok && aRes.data) data = aRes.data;
      }
      if (!data) {
        const res = await fetch(`${this.url}/recharge_cards.json`);
        if (res.ok) data = await res.json();
      }
      if (data) {
        return (Array.isArray(data) ? data.filter(Boolean) : Object.values(data)).map(c => ({
          ...c,
          card_id: c.card_id || c.id || Date.now(),
          amount: parseFloat(c.amount || 0),
          status: c.status || (c.is_used ? "redeemed" : "available")
        }));
      }
    } catch (e) {
      console.warn("getRechargeCards error:", e);
    }
    return [];
  },

  async saveRechargeCardsBatch(cardsArray) {
    if (!cardsArray || cardsArray.length === 0) return true;
    try {
      const payload = {};
      cardsArray.forEach((c, idx) => {
        const cid = c.card_id || (Date.now() + idx);
        const cleanKey = String(c.code).replace(/[^a-zA-Z0-9_-]/g, "_").trim();
        payload[cleanKey || cid] = {
          ...c,
          card_id: cid,
          status: c.status || "available",
          created_at: c.created_at || new Date().toISOString()
        };
      });
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("recharge_cards", "save_batch", { items: payload });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/recharge_cards.json`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      return res.ok;
    } catch (e) {
      console.warn("saveRechargeCardsBatch error:", e);
      return false;
    }
  },

  async deleteRechargeCard(cardKey) {
    try {
      const cleanKey = String(cardKey).replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("recharge_cards", "delete", { key: cleanKey });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/recharge_cards/${cleanKey}.json`, { method: "DELETE" });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async getGiftCoupons() {
    try {
      let data = null;
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("gift_coupons", "list");
        if (aRes && aRes.ok && aRes.data) data = aRes.data;
      }
      if (!data) {
        const res = await fetch(`${this.url}/gift_coupons.json`);
        if (res.ok) data = await res.json();
      }
      if (data) {
        return (Array.isArray(data) ? data.filter(Boolean) : Object.values(data)).map(c => ({
          ...c,
          coupon_id: c.coupon_id || c.id || Date.now(),
          amount: parseFloat(c.amount || 0),
          used_count: parseInt(c.used_count || 0, 10),
          max_uses: parseInt(c.max_uses || 1, 10)
        }));
      }
    } catch (e) {
      console.warn("getGiftCoupons error:", e);
    }
    return [];
  },

  async saveGiftCoupon(coupon) {
    try {
      const cleanKey = String(coupon.code).replace(/[^a-zA-Z0-9_-]/g, "_").toUpperCase().trim();
      const item = {
        ...coupon,
        code: cleanKey,
        amount: parseFloat(coupon.amount || 0),
        used_count: parseInt(coupon.used_count || 0, 10),
        max_uses: parseInt(coupon.max_uses || 1, 10),
        status: coupon.status || "active",
        created_at: coupon.created_at || new Date().toISOString()
      };
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("gift_coupons", "save", { key: cleanKey, item });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/gift_coupons/${cleanKey}.json`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteGiftCoupon(couponKey) {
    try {
      const cleanKey = String(couponKey).replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.() && window.aljokerApi.getToken?.()) {
        const aRes = await window.aljokerApi.adminCardAction("gift_coupons", "delete", { key: cleanKey });
        return Boolean(aRes && aRes.ok);
      }
      const res = await fetch(`${this.url}/gift_coupons/${cleanKey}.json`, { method: "DELETE" });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async dispatchCardToUserOrder({ code, amount, type, userPhone, userName, note }) {
    try {
      const isCoupon = type === "coupon" || type === "gift_coupon";
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");

      // Look up user to ensure authoritative name and user_id are attached
      let matchedUserId = null;
      let matchedUserName = userName || "عميل الجوكر";
      try {
        const u = await this.getUser(cleanPhone);
        if (u) {
          if (u.user_id) matchedUserId = u.user_id;
          if (u.name && (!userName || userName === "عميل الجوكر")) matchedUserName = u.name;
        }
      } catch (_) { }

      const orderPayload = {
        order_id: Date.now(),
        user_phone: cleanPhone,
        user_id: matchedUserId,
        user_name: matchedUserName,
        product_name: isCoupon ? `🎁 كوبون هدية بقيمة ${parseFloat(amount).toFixed(2)} ج.م` : `💳 كارت شحن رصيد محفظة بقيمة ${parseFloat(amount).toFixed(2)} ج.م`,
        product_category: isCoupon ? "GiftCoupon" : "RechargeCard",
        product_price: parseFloat(amount),
        status: "مكتمل",
        delivered_code: code,
        card_code: code,
        notes: note || `تم إرسال كارت الشحن من إدارة المتجر لشحن الرصيد فوراً. الكود: ${code}`,
        is_read_by_admin: true,
        created_at: new Date().toISOString()
      };

      const orderResult = await this.createOrder(orderPayload);
      const actualOrderId = (typeof orderResult === "number" || typeof orderResult === "string") ? orderResult : orderPayload.order_id;

      if (!isCoupon) {
        const cleanKey = String(code).replace(/[^a-zA-Z0-9_-]/g, "_").trim();
        await fetch(`${this.url}/recharge_cards/${cleanKey}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "sent",
            assigned_to_phone: cleanPhone,
            assigned_to_name: matchedUserName,
            assigned_at: new Date().toISOString(),
            order_id: actualOrderId
          })
        });
      }
      return { success: true, orderId: actualOrderId };
    } catch (e) {
      console.warn("dispatchCardToUserOrder error:", e);
      return { success: false, error: e.message };
    }
  },

  async redeemCardOrCoupon(inputCode, userPhone, userName) {
    try {
      const rawCode = String(inputCode || "").trim().toUpperCase();
      if (!rawCode || rawCode.length < 4) {
        return { success: false, message: "يرجى إدخال كود صحيح" };
      }
      // Secure server-side redemption via Cloudflare Worker (keeps /recharge_cards & /gift_coupons locked!)
      if (typeof window !== "undefined" && window.aljokerApi?.isEnabled?.()) {
        const res = await window.aljokerApi.redeemCardV2(rawCode, userPhone, userName);
        if (res && typeof res.success === "boolean") {
          return res;
        }
        return { success: false, message: res?.error || res?.message || "تعذر الاتصال بالسيرفر، حاول مجدداً" };
      }
      const cleanKey = rawCode.replace(/[^a-zA-Z0-9_-]/g, "_");
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");

      // Check 1: Is it a Recharge Card?
      const resCard = await fetch(`${this.url}/recharge_cards/${cleanKey}.json`);
      if (resCard.ok) {
        const card = await resCard.json();
        if (card && card.code) {
          if (card.status === "redeemed" || card.is_used) {
            const dateStr = card.redeemed_at ? new Date(card.redeemed_at).toLocaleString('ar-EG') : 'سابقاً';
            return { success: false, message: `⚠️ هذا الكارت تم شحنه مسبقاً في ${dateStr}` };
          }
          if (card.assigned_to_phone) {
            const assignedClean = String(card.assigned_to_phone).replace(/\D/g, "");
            if (assignedClean && !arePhonesMatching(assignedClean, cleanPhone)) {
              return { success: false, message: `⚠️ هذا الكارت مخصص ومسجل لحساب رقم (${card.assigned_to_phone}) فقط` };
            }
          }

          const cardAmount = parseFloat(card.amount || 0);
          if (cardAmount <= 0) {
            return { success: false, message: "قيمة الكارت غير صالحة" };
          }

          // Mark card as redeemed
          await fetch(`${this.url}/recharge_cards/${cleanKey}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: "redeemed",
              is_used: true,
              redeemed_by_phone: cleanPhone,
              redeemed_by_name: userName || "",
              redeemed_at: new Date().toISOString()
            })
          });

          // Credit user wallet on authoritative database key
          const userObj = await this.getUser(cleanPhone);
          const targetKey = userObj?._dbKey || normalizeEgyptianPhone(cleanPhone) || cleanPhone;
          const currentBal = parseFloat((userObj?.wallet_balance !== undefined ? userObj.wallet_balance : userObj?.balance) || 0);
          const newBal = Math.round((currentBal + cardAmount) * 100) / 100;

          await fetch(`${this.url}/users/${targetKey}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              wallet_balance: newBal,
              balance: newBal
            })
          });

          return {
            success: true,
            type: "recharge_card",
            amount: cardAmount,
            newBalance: newBal,
            message: `🎉 تم شحن الكارت بنجاح! تمت إضافة ${cardAmount.toFixed(2)} ج.م لمحفظتك.`
          };
        }
      }

      // Check 2: Is it a Gift Coupon?
      const resCoupon = await fetch(`${this.url}/gift_coupons/${cleanKey}.json`);
      if (resCoupon.ok) {
        const coupon = await resCoupon.json();
        if (coupon && coupon.code) {
          if (coupon.status === "expired") {
            return { success: false, message: "⚠️ هذا الكوبون منتهي الصلاحية" };
          }
          const maxUses = parseInt(coupon.max_uses || 1, 10);
          const usedCount = parseInt(coupon.used_count || 0, 10);
          const usedBy = coupon.used_by || {};

          if (usedBy[cleanPhone]) {
            return { success: false, message: "⚠️ لقد قمت باستخدام هذا الكوبون مسبقاً بحسابك!" };
          }
          if (usedCount >= maxUses) {
            return { success: false, message: "⚠️ لقد وصل هذا الكوبون للحد الأقصى لعدد مرات الاستخدام" };
          }

          const couponAmount = parseFloat(coupon.amount || 0);
          if (couponAmount <= 0) {
            return { success: false, message: "قيمة الكوبون غير صالحة" };
          }

          usedBy[cleanPhone] = new Date().toISOString();
          const newUsedCount = usedCount + 1;
          const newStatus = (newUsedCount >= maxUses) ? "depleted" : "active";

          await fetch(`${this.url}/gift_coupons/${cleanKey}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              used_count: newUsedCount,
              status: newStatus,
              used_by: usedBy
            })
          });

          // Credit user wallet on authoritative database key
          const userObj = await this.getUser(cleanPhone);
          const targetKey = userObj?._dbKey || normalizeEgyptianPhone(cleanPhone) || cleanPhone;
          const currentBal = parseFloat((userObj?.wallet_balance !== undefined ? userObj.wallet_balance : userObj?.balance) || 0);
          const newBal = Math.round((currentBal + couponAmount) * 100) / 100;

          await fetch(`${this.url}/users/${targetKey}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              wallet_balance: newBal,
              balance: newBal
            })
          });

          return {
            success: true,
            type: "gift_coupon",
            amount: couponAmount,
            newBalance: newBal,
            message: `🎁 مبروك! تم تفعيل كوبون الهدية وإضافة ${couponAmount.toFixed(2)} ج.م لمحفظتك!`
          };
        }
      }

      return { success: false, message: "❌ كود الكارت أو الكوبون غير صحيح، يرجى التأكد من الحروف والأرقام" };
    } catch (e) {
      console.warn("redeemCardOrCoupon error:", e);
      return { success: false, message: "حدث خطأ أثناء فحص الكود، يرجى المحاولة لاحقاً" };
    }
  },

  // 22. Store Announcements & Promo Ads (شريط الأخبار وبوب اب الإعلان)
  async getStoreAnnouncements() {
    try {
      const res = await fetch(`${this.url}/store_announcements.json`);
      if (res.ok) {
        const data = await res.json();
        if (data) return data;
      }
    } catch (e) { }
    return null;
  },

  async updateStoreAnnouncements(data) {
    try {
      const res = await fetch(`${this.url}/store_announcements.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 23. Full APK Update Config (ملفات APK الأساسية - زي الريان)
  async getAppUpdateConfig() {
    try {
      const res = await fetch(`${this.url}/app_update.json?ts=${Date.now()}`);
      if (res.ok) return await res.json();
    } catch (e) { }
    return null;
  },

  async saveAppUpdateConfig(config) {
    try {
      const res = await fetch(`${this.url}/app_update.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 24. Tournaments & Gaming Competitions (دورات وبطولات الجوكر)
  async getNextTournamentId() {
    try {
      let lastId = 0;
      const res = await fetch(`${this.url}/counters/tournaments_last_id.json?ts=${Date.now()}`);
      if (res.ok) {
        const val = await res.json();
        if (typeof val === "number") lastId = val;
      }
      const existing = await this.getTournaments();
      if (Array.isArray(existing)) {
        for (const t of existing) {
          const tid = parseInt(t.id, 10);
          if (!isNaN(tid) && tid > lastId) lastId = tid;
        }
      }
      const nextId = lastId + 1;
      await fetch(`${this.url}/counters/tournaments_last_id.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextId)
      });
      return nextId;
    } catch (e) {
      return Date.now();
    }
  },

  async getTournaments() {
    try {
      const [tRes, pRes] = await Promise.all([
        fetch(`${this.url}/tournaments.json?ts=${Date.now()}`),
        fetch(`${this.url}/tournament_participants.json?ts=${Date.now()}`).catch(() => null)
      ]);
      if (tRes.ok) {
        const data = await tRes.json();
        if (!data) return [];
        let list = Array.isArray(data) ? data.filter(Boolean) : Object.values(data);

        let allParts = {};
        if (pRes && pRes.ok) {
          try {
            allParts = await pRes.json() || {};
          } catch (_) { }
        }

        list.forEach(t => {
          if (!t) return;
          const tid = t.id;
          const tPartsObj = allParts[tid] || (t.participants ? t.participants : {});
          if (Array.isArray(tPartsObj)) {
            t.participants = tPartsObj.filter(Boolean);
          } else if (tPartsObj && typeof tPartsObj === "object") {
            t.participants = Object.entries(tPartsObj).map(([k, v]) => ({ ...v, _key: k, id: v.id || k }));
          } else {
            t.participants = [];
          }
        });

        return list;
      }
    } catch (e) { }
    return [];
  },

  async saveTournament(tourney) {
    try {
      const tid = tourney.id || Date.now();
      const res = await fetch(`${this.url}/tournaments/${tid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tourney)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteTournament(tourneyId) {
    try {
      await fetch(`${this.url}/tournaments/${tourneyId}.json`, { method: "DELETE" });
      await fetch(`${this.url}/tournament_participants/${tourneyId}.json`, { method: "DELETE" });
      return true;
    } catch (e) {
      return false;
    }
  },

  async getTournamentParticipants(tourneyId) {
    try {
      const res = await fetch(`${this.url}/tournament_participants/${tourneyId}.json?ts=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        if (Array.isArray(data)) return data.filter(Boolean);
        return Object.entries(data).map(([k, v]) => ({ ...v, _key: k, id: v.id || k }));
      }
    } catch (e) { }
    return [];
  },

  async addTournamentParticipant(tourneyId, participant) {
    try {
      const pid = participant.id || `p_${Date.now()}`;
      participant.id = pid;
      participant.created_at = new Date().toISOString();
      const res = await fetch(`${this.url}/tournament_participants/${tourneyId}/${pid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(participant)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async broadcastTournamentRoom(tourneyId, roomData) {
    try {
      // 1. Update tournament room details
      await fetch(`${this.url}/tournaments/${tourneyId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room_id: roomData.room_id,
          room_password: roomData.room_password,
          room_notes: roomData.room_notes || ""
        })
      });

      // 2. Fetch all participants to create order notifications
      const participants = await this.getTournamentParticipants(tourneyId);
      for (const p of participants) {
        const orderId = `tourney_room_${tourneyId}_${p.user_id}_${Date.now()}`;
        const orderPayload = {
          order_id: orderId,
          user_id: p.user_id,
          phone_number: p.phone_number,
          player_id: p.pubg_id || "",
          product_name: `🎮 بيانات روم البطولة: ${roomData.tournament_title || 'بطولة الجوكر'}`,
          product_price: 0,
          product_category: "TournamentRoom",
          payment_method: "بطولة الجوكر الرسمية",
          room_id: roomData.room_id,
          room_password: roomData.room_password,
          room_notes: roomData.room_notes || "",
          delivered_code: `رقم الروم (ID): ${roomData.room_id} | كلمة السر (PASS): ${roomData.room_password}`,
          status: "مكتمل",
          created_at: new Date().toISOString()
        };
        await this.createOrder(orderPayload);
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  async updateTournamentFixtures(tourneyId, fixtures) {
    try {
      const res = await fetch(`${this.url}/tournaments/${tourneyId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fixtures })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateTournamentHallOfFame(tourneyId, hallOfFame) {
    try {
      const res = await fetch(`${this.url}/tournaments/${tourneyId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hall_of_fame: hallOfFame,
          status: "completed"
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateTournamentLinks(tourneyId, links) {
    try {
      const res = await fetch(`${this.url}/tournaments/${tourneyId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stream_url: links.stream_url || "",
          group_link: links.group_link || ""
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  // 25. 1v1 Match Challenges (مبارزات التحدي 1 ضد 1)
  async getChallenges() {
    try {
      const res = await fetch(`${this.url}/challenges.json?ts=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        if (Array.isArray(data)) return data.filter(Boolean);
        return Object.values(data);
      }
    } catch (e) { }
    return [];
  },

  async saveChallenge(challenge) {
    try {
      const cid = challenge.id || `c_${Date.now()}`;
      challenge.id = cid;
      challenge.created_at = challenge.created_at || new Date().toISOString();
      const res = await fetch(`${this.url}/challenges/${cid}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(challenge)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateChallenge(challengeId, patchData) {
    try {
      const res = await fetch(`${this.url}/challenges/${challengeId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchData)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async markUserAsChampion(phone, title) {
    try {
      const cleanPhone = String(phone).replace(/\D/g, "");
      const userRes = await fetch(`${this.url}/users/${cleanPhone}.json`);
      let user = null;
      if (userRes.ok) user = await userRes.json();

      const titles = (user && Array.isArray(user.champion_titles)) ? user.champion_titles : [];
      if (title && !titles.includes(title)) titles.push(title);

      await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_tournament_champion: true,
          champion_titles: titles
        })
      });
      return true;
    } catch (e) {
      return false;
    }
  },

  async updateUserProfile(phone, { name, profile_photo }) {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return false;
      const updates = { updated_at: new Date().toISOString() };
      if (name) {
        updates.name = name;
        updates.username = name;
      }
      if (profile_photo) {
        updates.profile_photo = profile_photo;
        updates.avatar = profile_photo;
      }
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async updateTournamentParticipantTeam(tourneyId, userId, newTeam, userPhone = "") {
    try {
      const parts = await this.getTournamentParticipants(tourneyId);
      const cleanPhone = String(userPhone || "").replace(/\D/g, "");
      const target = parts.find(p => {
        if (!p) return false;
        if (userId && String(p.user_id) === String(userId)) return true;
        if (cleanPhone) {
          const pPhone = String(p.phone_number || p.user_phone || "").replace(/\D/g, "");
          if (pPhone && (pPhone.endsWith(cleanPhone) || cleanPhone.endsWith(pPhone))) return true;
        }
        return false;
      });
      if (!target) {
        console.warn("[Firebase] Participant not found for update team:", { tourneyId, userId, userPhone });
        return false;
      }
      const partKey = target._key || target.id;
      const teamName = typeof newTeam === "object" ? (newTeam.name_ar || newTeam.name || newTeam.id) : newTeam;
      const teamId = typeof newTeam === "object" ? (newTeam.id || teamName) : teamName;
      const teamLogo = typeof newTeam === "object" ? (newTeam.logo || "") : "";

      const patchPayload = {
        chosen_teams: teamName,
        selected_team: teamId,
        selected_team_name: teamName,
        selected_team_logo: teamLogo,
        updated_at: new Date().toISOString()
      };

      await Promise.all([
        fetch(`${this.url}/tournament_participants/${tourneyId}/${partKey}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchPayload)
        }),
        fetch(`${this.url}/tournaments/${tourneyId}/participants/${partKey}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchPayload)
        }).catch(() => null)
      ]);
      return true;
    } catch (e) {
      console.error("[Firebase] Error updating participant team:", e);
      return false;
    }
  },

  async getStoreCommissionPercent() {
    try {
      const res = await fetch(`${this.url}/store_settings/commission_percent.json`);
      if (res.ok) {
        const val = await res.json();
        return (val !== null && !isNaN(parseFloat(val))) ? parseFloat(val) : 5;
      }
      return 5;
    } catch (e) {
      return 5;
    }
  },

  async saveStoreCommissionPercent(percent) {
    try {
      const p = parseFloat(percent) || 0;
      const res = await fetch(`${this.url}/store_settings/commission_percent.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p)
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async logStoreRevenue(record) {
    try {
      const res = await fetch(`${this.url}/store_revenues.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...record,
          created_at: new Date().toISOString()
        })
      });

      // Dispatch revenue telemetry to Admin Management Telegram Group
      try {
        if (typeof window.sendAdminManagementTelegramLog === "function") {
          window.sendAdminManagementTelegramLog(
            "ايرادات",
            "تحصيل إيراد / عمولة بيع جديدة! 💰",
            `تم تسجيل عمولة وإيراد جديد لمتجر وسيبر الجوكر بقيمة <b>${record.commission_amount || 0} ج.م</b> من سوق المعروضات.`,
            {
              "المعروض": record.title || `#${record.account_id}`,
              "سعر البيع": `${record.base_price || 0} ج.م`,
              "نسبة المتجر": `${record.commission_percent || 0}%`,
              "صافي العمولة المحصلة": `${record.commission_amount || 0} ج.م`,
              "المشتري": record.buyer_name || record.buyer_phone || "عميل"
            },
            "SUCCESS"
          );
        }
      } catch (_) {}

      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async getStoreRevenues() {
    try {
      const res = await fetch(`${this.url}/store_revenues.json`);
      if (res.ok) {
        const data = await res.json();
        if (!data) return [];
        return Object.keys(data).map(k => ({ _id: k, ...data[k] })).reverse();
      }
      return [];
    } catch (e) {
      return [];
    }
  },

  // ==================== 22. TERMS & CONDITIONS (الشروط والأحكام) ====================
  async getTermsAndConditions() {
    const defaultPoints = [
      "يُحظر تماماً إنشاء أكثر من حساب واحد لنفس المستخدم أو من نفس الجهاز للحصول على مكافآت أو هدايا متكررة، ويعتبر ذلك احتيالاً يؤدي لحظر الجهاز والحساب نهائياً عبر البصمة الرقمية.",
      "جميع المعاملات والشحنات تتم بأمان ومسجلة بسجلات موثقة في قاعدة البيانات، وأي محاولة تلاعب بإيصالات الدفع أو كروت الشحن تعرض صاحبها للمساءلة القانونية والحظر الفوري.",
      "يتحمل المشتري والبائع مسؤولية صحة البيانات المدخلة في سوق الحسابات، ويتعهد البائع بعدم استرجاع أي حساب بعد إتمام البيع، وتعمل الإدارة كوسيط وضامن للطرفين.",
      "كروت الشحن صالحة للاستخدام لمرة واحدة فقط ويتم شحن الرصيد فور إدخال الكود الصحيح، ولا يمكن استبدال الكارت بمبلغ نقدي خارج التطبيق.",
      "يحق لإدارة متجر وسيبر الجوكر توجيه تحذيرات رسمية أو حظر وتقييد أي حساب أو جهاز يخالف قواعد المجتمع أو يحاول إلحاق الضرر بالمتجر أو العملاء."
    ];
    try {
      const res = await fetch(`${this.url}/settings/terms_conditions.json`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object") {
          let points = [];
          if (Array.isArray(data.points)) {
            points = data.points.map(p => typeof p === "string" ? p.trim() : "").filter(Boolean);
          } else if (data.content || data.text) {
            const raw = data.content || data.text || "";
            points = raw.split("\n").map(l => l.replace(/^\d+[\.\-\)]\s*/, '').trim()).filter(Boolean);
          }
          if (!points.length) points = defaultPoints;
          const fullContent = points.map((p, idx) => `${idx + 1}. ${p}`).join("\n");
          return {
            title: data.title || "شروط وأحكام وسياسة استخدام متجر وسيبر الجوكر مطروح",
            points: points,
            content: fullContent,
            text: fullContent,
            updated_at: data.updated_at || new Date().toISOString()
          };
        }
      }
    } catch (_) { }
    const defaultContent = defaultPoints.map((p, idx) => `${idx + 1}. ${p}`).join("\n");
    return {
      title: "شروط وأحكام وسياسة استخدام متجر وسيبر الجوكر مطروح",
      points: defaultPoints,
      content: defaultContent,
      text: defaultContent,
      updated_at: new Date().toISOString()
    };
  },

  async saveTermsAndConditions(termsObj) {
    try {
      const defaultPoints = [
        "يُحظر تماماً إنشاء أكثر من حساب واحد لنفس المستخدم أو من نفس الجهاز للحصول على مكافآت أو هدايا متكررة، ويعتبر ذلك احتيالاً يؤدي لحظر الجهاز والحساب نهائياً عبر البصمة الرقمية.",
        "جميع المعاملات والشحنات تتم بأمان ومسجلة بسجلات موثقة في قاعدة البيانات، وأي محاولة تلاعب بإيصالات الدفع أو كروت الشحن تعرض صاحبها للمساءلة القانونية والحظر الفوري.",
        "يتحمل المشتري والبائع مسؤولية صحة البيانات المدخلة في سوق الحسابات، ويتعهد البائع بعدم استرجاع أي حساب بعد إتمام البيع، وتعمل الإدارة كوسيط وضامن للطرفين.",
        "كروت الشحن صالحة للاستخدام لمرة واحدة فقط ويتم شحن الرصيد فور إدخال الكود الصحيح، ولا يمكن استبدال الكارت بمبلغ نقدي خارج التطبيق.",
        "يحق لإدارة متجر وسيبر الجوكر توجيه تحذيرات رسمية أو حظر وتقييد أي حساب أو جهاز يخالف قواعد المجتمع أو يحاول إلحاق الضرر بالمتجر أو العملاء."
      ];
      let points = [];
      if (Array.isArray(termsObj.points)) {
        points = termsObj.points.map(p => typeof p === "string" ? p.trim() : "").filter(Boolean);
      } else if (termsObj.content || termsObj.text) {
        const raw = termsObj.content || termsObj.text || "";
        points = raw.split("\n").map(l => l.replace(/^\d+[\.\-\)]\s*/, '').trim()).filter(Boolean);
      }
      if (!points.length) points = defaultPoints;
      const fullContent = points.map((p, idx) => `${idx + 1}. ${p}`).join("\n");
      const payload = {
        title: termsObj.title || "شروط وأحكام وسياسة استخدام متجر وسيبر الجوكر مطروح",
        points: points,
        content: fullContent,
        text: fullContent,
        updated_at: new Date().toISOString()
      };
      const res = await fetch(`${this.url}/settings/terms_conditions.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  // ==================== 23. BANS & SUSPENSIONS (حظر المستخدمين والأجهزة) ====================
  async getBannedEntities() {
    try {
      const res = await fetch(`${this.url}/banned_entities.json`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object") {
          return Object.entries(data).map(([key, val]) => {
            const cleanKey = String(key || "").trim();
            const targetVal = val?.target_value || val?.target || cleanKey;
            const isDev = (val?.target_type === "device" || val?.type === "device" || cleanKey.startsWith("DEV") || cleanKey.startsWith("HW") || targetVal.startsWith("DEV") || targetVal.startsWith("HW"));
            const isPerm = val?.is_permanent === true || val?.duration_type === "permanent" || (!val?.expires_at);
            return {
              key: cleanKey,
              id: cleanKey,
              target: targetVal,
              target_value: targetVal,
              type: isDev ? "device" : "user",
              target_type: isDev ? "device" : "phone",
              reason: val?.reason || "مخالفة سياسة الاستخدام",
              strike: val?.strike || "تحذير 1",
              duration: val?.duration || (isPerm ? "دائم" : "مؤقت"),
              duration_type: isPerm ? "permanent" : "temporary",
              is_permanent: isPerm,
              expires_at: val?.expires_at || null,
              created_at: val?.created_at || val?.banned_at || new Date().toISOString(),
              banned_at: val?.banned_at || val?.created_at || new Date().toISOString(),
              ...(typeof val === "object" ? val : {})
            };
          }).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        }
      }
    } catch (_) { }
    return [];
  },

  async saveBan(targetKey, banData = {}) {
    try {
      const cleanKey = String(targetKey || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      if (!cleanKey) return false;

      const isDev = (banData.type === "device" || banData.target_type === "device" || cleanKey.startsWith("DEV") || cleanKey.startsWith("HW") || String(targetKey).startsWith("DEV") || String(targetKey).startsWith("HW"));
      const isPerm = (banData.is_permanent === true || banData.duration_type === "permanent" || banData.duration === "دائم");

      let expiresAt = null;
      if (!isPerm) {
        if (banData.expires_at && !isNaN(new Date(banData.expires_at).getTime())) {
          expiresAt = new Date(banData.expires_at).toISOString();
        } else {
          const hours = Number(banData.duration_hours) || (parseInt(banData.duration, 10)) || 24;
          expiresAt = new Date(Date.now() + (hours * 3600 * 1000)).toISOString();
        }
      }

      const nowIso = new Date().toISOString();
      const payload = {
        key: cleanKey,
        id: cleanKey,
        target: targetKey,
        target_value: targetKey,
        type: isDev ? "device" : "user",
        target_type: isDev ? "device" : "phone",
        reason: banData.reason || "مخالفة شروط وسياسة الاستخدام",
        strike: banData.strike || "تحذير 1",
        duration: banData.duration || (isPerm ? "دائم" : "مؤقت"),
        duration_type: isPerm ? "permanent" : "temporary",
        duration_hours: Number(banData.duration_hours) || 24,
        is_permanent: isPerm,
        expires_at: expiresAt,
        banned_at: banData.banned_at || banData.created_at || nowIso,
        created_at: banData.created_at || banData.banned_at || nowIso
      };

      const res = await fetch(`${this.url}/banned_entities/${cleanKey}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        this.recordDeviceStrike(cleanKey, payload).catch(() => { });
      }
      return res.ok;
    } catch (e) {
      console.error("saveBan error:", e);
      return false;
    }
  },

  // Get strike count & history for a device or phone
  async getDeviceStrikes(targetKey) {
    if (!targetKey) return { count: 0, history: [], nextStrike: "تحذير 1", recommendedHours: 1, isNextPermanent: false };
    try {
      const cleanKey = String(targetKey).replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const pureKey = cleanKey.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

      // 1. Fetch persistent strikes from /device_strikes
      let strikesData = null;
      try {
        const res = await fetch(`${this.url}/device_strikes/${cleanKey}.json`);
        if (res.ok) strikesData = await res.json();
      } catch (_) { }

      let count = strikesData?.strike_count || (Array.isArray(strikesData?.history) ? strikesData.history.length : 0);
      let history = strikesData?.history || [];

      // 2. Cross-check with active bans & history if count is 0
      if (count === 0) {
        try {
          const bans = await this.getBannedEntities();
          for (const b of bans) {
            const bKey = String(b.key || b.target || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
            if (bKey && (bKey === pureKey || pureKey.includes(bKey) || bKey.includes(pureKey))) {
              count = Math.max(count, 1);
              if (b.strike === "تحذير 2") count = Math.max(count, 2);
              if (b.strike === "تحذير 3" || b.strike === "حظر نهائي") count = Math.max(count, 3);
            }
          }
        } catch (_) { }
      }

      // Fetch base hours rule
      let baseHours = 1;
      try {
        const r = await this.getAutoBanRules();
        if (r && r.base_hours) baseHours = Number(r.base_hours);
      } catch (_) { }

      let nextStrike = "تحذير 1";
      let recommendedHours = baseHours;
      let isNextPermanent = false;

      if (count === 0) {
        nextStrike = "تحذير 1";
        recommendedHours = baseHours;
        isNextPermanent = false;
      } else if (count === 1) {
        nextStrike = "تحذير 2";
        recommendedHours = baseHours * 2;
        isNextPermanent = false;
      } else {
        nextStrike = "حظر نهائي";
        recommendedHours = 0;
        isNextPermanent = true;
      }

      return {
        count,
        history,
        nextStrike,
        recommendedHours,
        isNextPermanent
      };
    } catch (e) {
      console.warn("getDeviceStrikes error:", e);
      return { count: 0, history: [], nextStrike: "تحذير 1", recommendedHours: 1, isNextPermanent: false };
    }
  },

  // Record a strike persistently in /device_strikes & /bans_history
  async recordDeviceStrike(targetKey, banData) {
    if (!targetKey) return false;
    try {
      const cleanKey = String(targetKey).replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      const current = await this.getDeviceStrikes(cleanKey);
      const newCount = (current.count || 0) + 1;

      const strikeRecord = {
        strike_number: newCount,
        strike: banData.strike || `تحذير ${newCount}`,
        reason: banData.reason || "مخالفة سياسة الاستخدام",
        duration: banData.duration || "مؤقت",
        is_permanent: !!banData.is_permanent,
        timestamp: new Date().toISOString()
      };

      const history = Array.isArray(current.history) ? [...current.history, strikeRecord] : [strikeRecord];

      // Update /device_strikes
      await fetch(`${this.url}/device_strikes/${cleanKey}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: targetKey,
          clean_key: cleanKey,
          strike_count: newCount,
          last_strike: strikeRecord.strike,
          last_updated: new Date().toISOString(),
          history
        })
      });

      // Update /bans_history log (permanent log for admin audit)
      const logId = `${Date.now()}_${cleanKey}`;
      await fetch(`${this.url}/bans_history/${logId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...banData,
          key: cleanKey,
          strike_count: newCount,
          created_at: new Date().toISOString()
        })
      });

      return true;
    } catch (e) {
      console.warn("recordDeviceStrike error:", e);
      return false;
    }
  },

  // Get auto-ban rules from Cloud
  async getAutoBanRules() {
    try {
      const res = await fetch(`${this.url}/settings/auto_ban_rules.json`);
      if (res.ok) {
        const val = await res.json();
        if (val && typeof val === "object") {
          return {
            enabled: val.enabled !== false,
            base_hours: Number(val.base_hours) || 1,
            multiplier: Number(val.multiplier) || 2,
            reason: val.reason || "تكرار إنشاء حسابات على نفس الجهاز (مخالفة شروط الخدمة)"
          };
        }
      }
    } catch (_) { }
    return {
      enabled: true,
      base_hours: 1,
      multiplier: 2,
      reason: "تكرار إنشاء حسابات على نفس الجهاز (مخالفة شروط الخدمة)"
    };
  },

  // Save auto-ban rules to Cloud
  async saveAutoBanRules(rules) {
    try {
      const payload = {
        enabled: rules.enabled !== false,
        base_hours: Number(rules.base_hours) || 1,
        multiplier: Number(rules.multiplier) || 2,
        reason: rules.reason || "تكرار إنشاء حسابات على نفس الجهاز (مخالفة شروط الخدمة)",
        updated_at: new Date().toISOString()
      };
      const res = await fetch(`${this.url}/settings/auto_ban_rules.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  // Execute Automatic Escalating Ban for Multi-Account Creation on a Device
  async applyAutoMultiAccountBan(devId, hwHash, phone = "") {
    try {
      const rules = await this.getAutoBanRules();
      if (!rules.enabled) return { success: false, reason: "Rule disabled" };

      const targetKey = devId || hwHash || phone;
      if (!targetKey) return null;

      const strikeInfo = await this.getDeviceStrikes(targetKey);
      const nextStrikeNum = (strikeInfo.count || 0) + 1;

      let strikeName = "تحذير 1";
      let durationHours = Number(rules.base_hours) || 1;
      let isPermanent = false;
      let durationDesc = `${durationHours} ساعة`;

      if (nextStrikeNum === 1) {
        strikeName = "تحذير 1";
        durationHours = Number(rules.base_hours) || 1;
        isPermanent = false;
        durationDesc = `${durationHours} ساعة`;
      } else if (nextStrikeNum === 2) {
        strikeName = "تحذير 2";
        durationHours = (Number(rules.base_hours) || 1) * (Number(rules.multiplier) || 2);
        isPermanent = false;
        durationDesc = `${durationHours} ساعة (عقاب مضاعف)`;
      } else {
        strikeName = "حظر نهائي";
        durationHours = 0;
        isPermanent = true;
        durationDesc = "دائم (نهائي ❌)";
      }

      let expiresAt = null;
      if (!isPermanent) {
        expiresAt = new Date(Date.now() + (durationHours * 3600 * 1000)).toISOString();
      }

      const reasonDesc = `${rules.reason} - (${strikeName}: ${durationDesc})`;

      const banPayload = {
        target: targetKey,
        target_value: targetKey,
        type: "device",
        target_type: "device",
        reason: reasonDesc,
        strike: strikeName,
        duration: durationDesc,
        duration_type: isPermanent ? "permanent" : "temporary",
        duration_hours: durationHours,
        is_permanent: isPermanent,
        expires_at: expiresAt,
        created_at: new Date().toISOString()
      };

      // 1. Save active ban to /banned_entities
      await this.saveBan(targetKey, banPayload);

      // 2. Also record persistent strike & history
      await this.recordDeviceStrike(targetKey, banPayload);

      // 3. If hwHash exists and different, link ban
      if (hwHash && hwHash !== targetKey) {
        await this.saveBan(hwHash, { ...banPayload, target: hwHash, target_value: hwHash });
        await this.recordDeviceStrike(hwHash, banPayload);
      }

      // 4. If phone exists, also apply ban to phone
      if (phone) {
        const cleanPhone = String(phone).replace(/\D/g, "");
        if (cleanPhone) {
          await this.saveBan(cleanPhone, { ...banPayload, target: cleanPhone, target_value: cleanPhone, type: "user", target_type: "phone" });
          await this.recordDeviceStrike(cleanPhone, banPayload);
        }
      }

      return { success: true, ban: banPayload };
    } catch (e) {
      console.error("applyAutoMultiAccountBan error:", e);
      return null;
    }
  },

  async deleteBan(targetKey) {
    try {
      const cleanKey = String(targetKey || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      if (!cleanKey) return false;
      const res = await fetch(`${this.url}/banned_entities/${cleanKey}.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  async checkIfEntityBanned(phone = "", deviceId = "", hardwareHash = "") {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      const cleanDevId = String(deviceId || "").trim().toLowerCase();
      const cleanHwHash = String(hardwareHash || "").trim().toLowerCase();

      const bans = await this.getBannedEntities();
      if (!bans || bans.length === 0) return { isBanned: false, banRecord: null, ban: null };

      const now = Date.now();
      for (const ban of bans) {
        const k = String(ban.key || "").toLowerCase();
        const tVal = String(ban.target_value || ban.target || "").toLowerCase();

        // 1. Phone match: compare last 9 digits or full digits
        let matchPhone = false;
        if (cleanPhone && cleanPhone.length >= 8) {
          const kDigits = k.replace(/\D/g, "");
          const tDigits = tVal.replace(/\D/g, "");
          matchPhone = (kDigits && (cleanPhone.endsWith(kDigits) || kDigits.endsWith(cleanPhone))) ||
            (tDigits && (cleanPhone.endsWith(tDigits) || tDigits.endsWith(cleanPhone)));
        }

        // 2. Device ID match: compare with and without hyphens/underscores
        let matchDev = false;
        if (cleanDevId && cleanDevId.length >= 5) {
          const pureInputDev = cleanDevId.replace(/[^a-z0-9]/g, "");
          const pureKey = k.replace(/[^a-z0-9]/g, "");
          const pureTarget = tVal.replace(/[^a-z0-9]/g, "");

          matchDev = (k.includes(cleanDevId) || cleanDevId.includes(k) ||
            tVal.includes(cleanDevId) || cleanDevId.includes(tVal) ||
            (pureInputDev.length >= 5 && (pureKey.includes(pureInputDev) || pureInputDev.includes(pureKey) ||
              pureTarget.includes(pureInputDev) || pureInputDev.includes(pureTarget))));
        }

        // 3. Hardware Hash match
        let matchHw = false;
        if (cleanHwHash && cleanHwHash.length >= 5) {
          matchHw = (k.includes(cleanHwHash) || cleanHwHash.includes(k) ||
            tVal.includes(cleanHwHash) || cleanHwHash.includes(tVal));
        }

        if (matchPhone || matchDev || matchHw) {
          // Check if temporary ban has expired
          const isPerm = ban.is_permanent === true || ban.duration_type === "permanent" || !ban.expires_at;
          if (!isPerm && ban.expires_at) {
            const expTime = new Date(ban.expires_at).getTime();
            if (!isNaN(expTime) && now >= expTime) {
              // Expired! Clean up automatically
              this.deleteBan(ban.key).catch(() => { });
              continue;
            }
          }
          return { isBanned: true, banRecord: ban, ban: ban };
        }
      }
    } catch (_) { }
    return { isBanned: false, banRecord: null, ban: null };
  },

  // ==================== 24. PUSH NOTIFICATIONS (إرسال الإشعارات) ====================
  async getBroadcastNotifications() {
    try {
      const res = await fetch(`${this.url}/broadcast_notifications.json`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object") {
          return Object.entries(data).map(([id, notif]) => ({
            id: id,
            ...notif
          })).sort((a, b) => (new Date(b.created_at || 0)) - (new Date(a.created_at || 0)));
        }
      }
    } catch (_) { }
    return [];
  },

  async sendBroadcastNotification(notifData) {
    try {
      const id = notifData.id || Date.now();
      const target = notifData.target_view || notifData.target || "home";
      const itemId = notifData.item_id || notifData.account_id || null;
      const payload = {
        id: id,
        title: notifData.title || "تنبيه من متجر وسيبر الجوكر 👑",
        body: notifData.body || "",
        target: target,
        target_view: target,
        item_id: itemId,
        account_id: itemId,
        is_auto: !!notifData.is_auto,
        created_at: notifData.created_at || new Date().toISOString()
      };
      const res = await fetch(`${this.url}/broadcast_notifications/${id}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok ? payload : null;
    } catch (_) {
      return null;
    }
  },

  async deleteBroadcastNotification(id) {
    try {
      const res = await fetch(`${this.url}/broadcast_notifications/${id}.json`, {
        method: "DELETE"
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  // Save or update user FCM device token in Firebase
  async registerFcmDeviceToken(token, userPhone = null) {
    if (!token) return false;
    try {
      const sanitizedKey = String(token).replace(/[.#$\[\]\/]/g, "_");
      const cleanPhone = userPhone ? String(userPhone).replace(/\D/g, "") : null;
      const payload = {
        token: token,
        phone: cleanPhone,
        platform: "android",
        updated_at: new Date().toISOString()
      };
      
      // Save in /fcm_tokens/{key}.json
      await fetch(`${this.url}/fcm_tokens/${sanitizedKey}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      // If user phone is available, save directly under user profile as well
      if (cleanPhone) {
        await fetch(`${this.url}/users/${cleanPhone}/fcm_token.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(token)
        });
      }
      return true;
    } catch (err) {
      console.warn("registerFcmDeviceToken error:", err);
      return false;
    }
  },

  // Get all active FCM tokens for broadcasting
  async getAllFcmTokens() {
    try {
      const res = await fetch(`${this.url}/fcm_tokens.json`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object") {
          return Object.values(data).map(item => item && item.token).filter(Boolean);
        }
      }
    } catch (_) {}
    return [];
  },

  // ==================== 25. MARKETPLACE ACCOUNT DETAILS UPDATE ====================
  async updateMarketplaceAccountDetails(accountId, updateFields) {
    try {
      const res = await fetch(`${this.url}/marketplace/${accountId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...updateFields,
          updated_at: new Date().toISOString()
        })
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  // ==================== 26. DAILY SPIN & PRIZES ENGINE (عجلة الحظ اليومية والجوائز) ====================
  async getDailySpinConfig() {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const res = await fetch(`${this.url}/system_settings/daily_spin.json?ts=${Date.now()}`, {
        cache: "no-store",
        ...(controller ? { signal: controller.signal } : {})
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object" && data.prizes) {
          const prizes = Array.isArray(data.prizes)
            ? data.prizes.filter(Boolean)
            : Object.values(data.prizes).filter(Boolean);
          return { ...data, prizes, _source: "cloud" };
        }
        if (data === null) {
          // Database node is genuinely unconfigured yet: use app default config as fallback
          if (typeof window !== "undefined" && window.DEFAULT_SPIN_CONFIG) {
            return { ...JSON.parse(JSON.stringify(window.DEFAULT_SPIN_CONFIG)), _source: "default" };
          }
          return {
            enabled: true,
            daily_free_spins: 1,
            cooldown_hours: 24,
            extra_spin_cost_coins: 100,
            device_protection: "enabled",
            _source: "default",
            prizes: [
              { id: "p1", label: "20 جوكر كوينز", type: "coins", value: 20, weight: 30, color: "#a855f7", active: true },
              { id: "p2", label: "كارت واي فاي 1 ساعة", type: "wifi", value: "1H", weight: 15, color: "#06b6d4", active: true },
              { id: "p3", label: "50 جوكر كوينز", type: "coins", value: 50, weight: 15, color: "#8b5cf6", active: true },
              { id: "p4", label: "كارت كمبيوتر ساعتين", type: "cyber", value: "2H", weight: 10, color: "#3b82f6", active: true },
              { id: "p5", label: "كوبون رصيد 10 ج.م", type: "balance", value: 10, weight: 10, color: "#10b981", active: true },
              { id: "p6", label: "100 جوكر كوينز", type: "coins", value: 100, weight: 8, color: "#eab308", active: true },
              { id: "p7", label: "تذكرة سحب شدات", type: "ticket", value: "pubg_raffle", weight: 7, color: "#ec4899", active: true },
              { id: "p8", label: "حظ أوفر غداً", type: "empty", value: 0, weight: 5, color: "#64748b", active: true }
            ]
          };
        }
      }
    } catch (_) {
    } finally {
      if (timer) clearTimeout(timer);
    }

    return null;
  },

  async saveDailySpinConfig(config) {
    try {
      const { _source, ...cleanConfig } = config || {};
      const res = await fetch(`${this.url}/system_settings/daily_spin.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...cleanConfig,
          updated_at: new Date().toISOString()
        })
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  async getUserSpinCredits(phone) {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return 0;
      const res = await fetch(`${this.url}/users/${cleanPhone}/spin_credits.json?ts=${Date.now()}`, {
        cache: "no-store"
      });
      if (!res.ok) return 0;
      const val = await res.json();
      const num = parseInt(val, 10);
      return Number.isFinite(num) && num > 0 ? num : 0;
    } catch (_) {
      return 0;
    }
  },

  async adjustUserSpinCredits(phone, delta = 0) {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone || !delta) return 0;
      const current = await this.getUserSpinCredits(cleanPhone);
      const next = Math.max(0, current + parseInt(delta, 10));
      await fetch(`${this.url}/users/${cleanPhone}/spin_credits.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next)
      }).catch(() => { });
      return next;
    } catch (_) {
      return 0;
    }
  },

  async checkUserCanSpin(phone, deviceId, hardwareHash, cooldownHours = 24, checkDevice = true, requireCredits = true) {
    try {
      const now = Date.now();
      const cooldownMs = (parseFloat(cooldownHours) || 24) * 60 * 60 * 1000;
      const cleanPhone = String(phone || "").replace(/\D/g, "");

      // 0. Require earned spin credits from top-ups/purchases
      let credits = 0;
      if (requireCredits && cleanPhone) {
        credits = await this.getUserSpinCredits(cleanPhone);
        if (credits <= 0) {
          return {
            canSpin: false,
            can_spin: false,
            noCredits: true,
            no_credits: true,
            credits: 0,
            reason: "عجلة الحظ متاحة فقط عند شحن رصيدك! اشحن رصيدك الآن للحصول على لفة جديدة 🎁",
            remainingMs: 0,
            remaining_ms: 0
          };
        }
      }

      // 1. Check by Phone
      if (cleanPhone) {
        const resPhone = await fetch(`${this.url}/spin_claims/phones/${cleanPhone}.json?ts=${Date.now()}`, {
          cache: "no-store"
        });
        if (resPhone.ok) {
          const claim = await resPhone.json();
          if (claim && claim.timestamp) {
            const claimTime = new Date(claim.timestamp).getTime();
            if (now - claimTime < cooldownMs) {
              const diffMs = cooldownMs - (now - claimTime);
              return {
                canSpin: false,
                can_spin: false,
                reason: "لقد استهلكت لفتك المجانية اليوم، انتظر حتى يكتمل العد التنازلي!",
                remainingMs: diffMs,
                remaining_ms: diffMs,
                nextAvailableTime: new Date(claimTime + cooldownMs).toISOString()
              };
            }
          }
        }
      }

      // 2. Check by Device ID / Fingerprint (Anti-Cheat)
      const devKey = String(deviceId || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      if (checkDevice && devKey && devKey !== "DEV-FALLBACK" && devKey.length >= 6) {
        const resDev = await fetch(`${this.url}/spin_claims/devices/${devKey}.json?ts=${Date.now()}`, {
          cache: "no-store"
        });
        if (resDev.ok) {
          const devClaim = await resDev.json();
          if (devClaim && devClaim.timestamp) {
            const devClaimTime = new Date(devClaim.timestamp).getTime();
            if (now - devClaimTime < cooldownMs) {
              const diffMs = cooldownMs - (now - devClaimTime);
              return {
                canSpin: false,
                can_spin: false,
                reason: "تم استهلاك اللفة المجانية من هذا الجهاز بالفعل!",
                remainingMs: diffMs,
                remaining_ms: diffMs,
                nextAvailableTime: new Date(devClaimTime + cooldownMs).toISOString()
              };
            }
          }
        }
      }

      return { canSpin: true, can_spin: true, credits, remainingMs: 0, remaining_ms: 0 };
    } catch (_) {
      return { canSpin: !requireCredits, can_spin: !requireCredits, credits: 0, remainingMs: 0, remaining_ms: 0 };
    }
  },

  async recordDailySpinWin(phoneOrObj, name, deviceId, hardwareHash, prize) {
    try {
      let phone = phoneOrObj;
      let userName = name;
      let devId = deviceId;
      let pObj = prize;

      if (phoneOrObj && typeof phoneOrObj === "object") {
        phone = phoneOrObj.phone || phoneOrObj.user_phone;
        userName = phoneOrObj.name || phoneOrObj.user_name;
        devId = phoneOrObj.deviceId || phoneOrObj.device_id;
        pObj = {
          label: phoneOrObj.prize_label || phoneOrObj.label,
          type: phoneOrObj.prize_type || phoneOrObj.type,
          value: phoneOrObj.prize_val || phoneOrObj.prize_value || phoneOrObj.value,
          voucher_code: phoneOrObj.voucher_code || ""
        };
      }

      const nowIso = new Date().toISOString();
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      const voucherCode = (pObj?.type === "discount")
        ? (pObj?.voucher_code || ("SPIN-" + Math.random().toString(36).substring(2, 8).toUpperCase()))
        : (pObj?.voucher_code || "");
      const payload = {
        phone: cleanPhone,
        name: userName || "عميل الجوكر",
        prize_label: pObj?.label || "هدية",
        prize_type: pObj?.type || "coins",
        prize_value: pObj?.value || 0,
        ...(voucherCode ? { voucher_code: voucherCode } : {}),
        timestamp: nowIso
      };

      if (pObj?.type === "discount" && cleanPhone && voucherCode) {
        const pct = Math.max(0, Math.min(90, parseFloat(pObj?.value || 0)));
        await fetch(`${this.url}/user_discount_coupons/${cleanPhone}/${voucherCode}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: voucherCode,
            user_phone: cleanPhone,
            percent: pct,
            title: pObj?.label || `كوبون خصم ${pct}% (عجلة الحظ)`,
            source: "daily_spin",
            used: false,
            created_at: nowIso
          })
        }).catch(() => { });
      }

      // 1. Record Phone Claim
      if (cleanPhone) {
        await fetch(`${this.url}/spin_claims/phones/${cleanPhone}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }).catch(() => { });
      }

      // 2. Record Device Claim
      const devKey = String(devId || "").replace(/[^a-zA-Z0-9_-]/g, "_").trim();
      if (devKey && devKey !== "DEV-FALLBACK") {
        await fetch(`${this.url}/spin_claims/devices/${devKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }).catch(() => { });
      }

      // 3. Append to Spin Winners Log
      const winId = `win_${Date.now()}`;
      await fetch(`${this.url}/spin_winners/${winId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(() => { });

      // 4. Consume 1 spin credit when required
      const shouldConsume = (phoneOrObj && typeof phoneOrObj === "object")
        ? (phoneOrObj.consume_credit !== false && phoneOrObj.consumeCredit !== false)
        : false;
      if (shouldConsume && cleanPhone) {
        await this.adjustUserSpinCredits(cleanPhone, -1);
      }

      return true;
    } catch (_) {
      return false;
    }
  },

  async getSpinWinners(limit = 30) {
    try {
      const res = await fetch(`${this.url}/spin_winners.json?orderBy="$key"&limitToLast=${limit}`);
      if (res.ok) {
        const data = await res.json();
        if (data) {
          const list = Object.keys(data).map(k => ({ id: k, ...data[k] }));
          return list.reverse();
        }
      }
    } catch (_) { }
    return [];
  },

  async updateUserCoins(phone, coinsToAdd) {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return false;
      const userRes = await fetch(`${this.url}/users/${cleanPhone}.json`);
      if (userRes.ok) {
        const u = await userRes.json();
        if (u) {
          const curCoins = parseInt((u.coins !== undefined ? u.coins : u.points) || 0, 10);
          const newCoins = Math.max(0, curCoins + parseInt(coinsToAdd, 10));
          await fetch(`${this.url}/users/${cleanPhone}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ points: newCoins, coins: newCoins })
          });
          return newCoins;
        }
      }
    } catch (_) { }
    return null;
  },

  // ==================== COINS REWARD SHOP (متجر مكافآت الجوكر كوينز) ====================
  async getCoinsRewardsConfig() {
    try {
      const res = await fetch(`${this.url}/coins_rewards_config.json`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === "object") {
          let rawList = null;
          if (Array.isArray(data.rewards)) {
            rawList = data.rewards.filter(Boolean);
          } else if (data.rewards && typeof data.rewards === "object") {
            rawList = Object.entries(data.rewards)
              .map(([k, v]) => (v && typeof v === "object" ? { id: v.id || k, ...v } : null))
              .filter(Boolean);
          }

          if (rawList !== null) {
            data.rewards = rawList.map((r, idx) => ({
              ...r,
              id: r.id ? String(r.id) : `rew_${idx + 1}`
            }));
            return data;
          }
          if (data.updated_at !== undefined) {
            data.rewards = [];
            return data;
          }
        }
      }
    } catch (_) { }
    return {
      enabled: true,
      coins_per_egp: 0.1, // 1 coin per 10 EGP spent
      rewards: [
        { id: "rew_wifi_1h", title: "كارت واي فاي مجاني (ساعة)", type: "wifi", value: "1h", cost_coins: 100, icon: "fa-wifi", badge: "شائع", active: true },
        { id: "rew_wifi_3h", title: "كارت واي فاي مجاني (3 ساعات)", type: "wifi", value: "3h", cost_coins: 200, icon: "fa-wifi", badge: "قيمة عالية", active: true },
        { id: "rew_cyber_1h", title: "ساعة لعب في سيبر الجوكر", type: "cyber", value: "1_hour_cyber", cost_coins: 250, icon: "fa-gamepad", badge: "مميز", active: true },
        { id: "rew_discount_5", title: "كوبون خصم 5% على الشحن", type: "discount", value: 5, cost_coins: 150, icon: "fa-percent", badge: "توفير", active: true },
        { id: "rew_discount_10", title: "كوبون خصم 10% على الشحن", type: "discount", value: 10, cost_coins: 300, icon: "fa-tags", badge: "توفير كبير", active: true },
        { id: "rew_pubg_60uc", title: "شحن 60 شدة ببجي مجاناً", type: "uc", value: 60, cost_coins: 600, icon: "fa-bolt", badge: "هدية كبرى", active: true }
      ]
    };
  },

  async saveCoinsRewardsConfig(config) {
    try {
      const res = await fetch(`${this.url}/coins_rewards_config.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  },

  async redeemUserReward(phone, rewardId, rewardDetails, extraData = {}) {
    try {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return { success: false, reason: "رقم الهاتف غير صالح" };

      // Check user coins balance
      const userRes = await fetch(`${this.url}/users/${cleanPhone}.json`);
      if (!userRes.ok) return { success: false, reason: "تعذر التحقق من بيانات المستخدم" };
      const u = await userRes.json();
      if (!u) return { success: false, reason: "المستخدم غير موجود" };

      const curCoins = parseInt(u.points || u.coins || 0, 10);
      const cost = parseInt(rewardDetails.cost_coins || 0, 10);

      if (curCoins < cost) {
        return { success: false, reason: `رصيد نقاطك (${curCoins}) غير كافٍ، تحتاج إلى ${cost} نقطة` };
      }

      // 1. If WiFi or Cyber reward: DISPENSE DIRECTLY FROM STOCK FIRST
      let dispensedWiFi = null;
      if (rewardDetails.type === "wifi") {
        const explicitCardType = (rewardDetails.card_type || "").toUpperCase().trim();
        let wifiCriteria = explicitCardType || (rewardDetails.value || rewardDetails.title || "").toUpperCase().trim();
        if (!explicitCardType) {
          if (wifiCriteria.includes("30D") || wifiCriteria.includes("شهر") || wifiCriteria === "30") wifiCriteria = "30D";
          else if (wifiCriteria.includes("1D") || wifiCriteria.includes("يوم") || wifiCriteria.includes("24")) wifiCriteria = "1D";
          else if (wifiCriteria.includes("12H") || wifiCriteria === "12") wifiCriteria = "12H";
          else if (wifiCriteria.includes("7H") || wifiCriteria === "7") wifiCriteria = "7H";
          else if (wifiCriteria.includes("5H") || wifiCriteria === "5") wifiCriteria = "5H";
          else if (wifiCriteria.includes("3H") || wifiCriteria === "3") wifiCriteria = "3H";
          else if (wifiCriteria.includes("2H") || wifiCriteria === "2") wifiCriteria = "2H";
          else if (wifiCriteria.includes("1H") || wifiCriteria === "1" || wifiCriteria.includes("ساعة") || wifiCriteria.includes("ساعه")) wifiCriteria = "1H";
        }

        dispensedWiFi = await this.dispenseWiFiCard(cleanPhone, {
          card_type: wifiCriteria,
          product_code: rewardDetails.product_code || "",
          product_id: rewardDetails.product_id || "",
          product_name: rewardDetails.product_name || rewardDetails.title || ""
        });

        if (!dispensedWiFi) {
          return {
            success: false,
            reason: `عذراً! كروت الواي فاي لهذه الفئة (${wifiCriteria}) غير متوفرة حالياً في المخزن الآلي، لم يتم خصم أي كوينز من رصيدك. يرجى إبلاغ الإدارة لإعادة شحن المخزن.`
          };
        }
      }

      let dispensedCyber = null;
      if (rewardDetails.type === "cyber") {
        const explicitCardType = (rewardDetails.card_type || "").toUpperCase().trim();
        const raw = (explicitCardType || rewardDetails.value || rewardDetails.title || "").toUpperCase().trim();
        const isVip = raw.includes("VIP") || (rewardDetails.title || "").toUpperCase().includes("VIP") || String(rewardDetails.product_id) === "15" || String(rewardDetails.product_id) === "16" || String(rewardDetails.product_id) === "17";
        let cyberCriteria = explicitCardType;
        let baseDur = "1H";
        if (raw.includes("1D") || raw.includes("يوم") || raw.includes("24") || raw.includes("DAY")) baseDur = "1D";
        else if (raw.includes("5H") || raw.includes("5")) baseDur = "5H";
        else if (raw.includes("3H") || raw.includes("3")) baseDur = "3H";
        else if (raw.includes("2H") || raw.includes("2") || raw.includes("ساعتين")) baseDur = "2H";
        else baseDur = "1H";

        if (!cyberCriteria) cyberCriteria = isVip ? `${baseDur}-VIP` : baseDur;

        dispensedCyber = await this.dispenseCyberCard(cleanPhone, {
          card_type: cyberCriteria,
          product_id: rewardDetails.product_id || (isVip ? (baseDur === "1H" ? 15 : baseDur === "2H" ? 16 : 17) : (baseDur === "1H" ? 12 : baseDur === "2H" ? 13 : 14)),
          product_code: rewardDetails.product_code || `CYBER-${cyberCriteria}`,
          product_name: rewardDetails.product_name || rewardDetails.title || ""
        });

        if (!dispensedCyber) {
          return {
            success: false,
            reason: `عذراً! كروت ساعات اللعب لهذه الفئة (${cyberCriteria}) غير متوفرة حالياً في المخزن، لم يتم خصم أي كوينز من رصيدك. يرجى إبلاغ الإدارة لشحن المخزن.`
          };
        }
      }

      // 2. Deduct coins & optionally credit balance
      const newCoins = curCoins - cost;
      let newBal = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
      const patchData = { points: newCoins, coins: newCoins };

      if (rewardDetails.type === "balance") {
        const addAmount = parseFloat(rewardDetails.value) || 0;
        if (addAmount > 0) {
          newBal = Math.round((newBal + addAmount) * 100) / 100;
          patchData.balance = newBal;
          patchData.wallet_balance = newBal;
        }
      }

      await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchData)
      });

      // 3. Strictly NO fake generated codes for WiFi / Cyber rewards!
      if ((rewardDetails.type === "wifi" && !dispensedWiFi) || (rewardDetails.type === "cyber" && !dispensedCyber)) {
        return { success: false, message: "⚠️ نفذ مخزون هذه الفئة حالياً، لم يتم خصم أي كوينز. حاول لاحقاً!" };
      }
      const voucherCode = dispensedWiFi ? dispensedWiFi.card_code : (dispensedCyber ? dispensedCyber.card_code : ("REW-" + Math.random().toString(36).substring(2, 8).toUpperCase()));
      const redemptionEntry = {
        user_phone: cleanPhone,
        user_name: u.full_name || u.username || "عميل الجوكر",
        reward_id: rewardId,
        reward_title: rewardDetails.title,
        reward_type: rewardDetails.type,
        reward_value: rewardDetails.value,
        cost_coins: cost,
        player_id: extraData.player_id || (dispensedWiFi ? `كود الكارت: ${dispensedWiFi.card_code}` : (dispensedCyber ? `كود الكارت: ${dispensedCyber.card_code}` : "")),
        voucher_code: voucherCode,
        created_at: new Date().toISOString(),
        status: "completed"
      };

      // 4. Save redemption in log
      await fetch(`${this.url}/loyalty_redemptions.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(redemptionEntry)
      });

      if (rewardDetails.type === "discount") {
        const pct = Math.max(0, Math.min(90, parseFloat(rewardDetails.value || 0)));
        fetch(`${this.url}/user_discount_coupons/${cleanPhone}/${voucherCode}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: voucherCode,
            user_phone: cleanPhone,
            percent: pct,
            title: rewardDetails.title || `كوبون خصم ${pct}%`,
            source: "coins_reward",
            used: false,
            created_at: redemptionEntry.created_at
          })
        }).catch(() => { });
      }

        // 5. If WiFi: register an official completed order in /orders/ with the real card code
        let createdOrderId = Date.now();
        if (rewardDetails.type === "wifi" && dispensedWiFi) {
          const orderPayload = {
            order_id: createdOrderId,
            user_phone: cleanPhone,
            user_name: u.full_name || u.username || "عميل الجوكر",
            product_name: `كارت واي فاي [${dispensedWiFi.card_type}] (مكافأة جوكر كوينز)`,
            product_price: 0,
            unit_price: 0,
            quantity: 1,
            product_category: "WiFi",
            player_id: `كود الكارت: ${dispensedWiFi.card_code}`,
            delivered_code: dispensedWiFi.card_code,
            status: "مكتمل",
            order_type: "coins_reward",
            reward_id: rewardId,
            coins_spent: cost,
            voucher_code: dispensedWiFi.card_code,
            created_at: new Date().toISOString()
          };
          try {
            await fetch(`${this.url}/orders/${createdOrderId}.json`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(orderPayload)
            });
          } catch (_) { }
        } else if (rewardDetails.type === "cyber" && dispensedCyber) {
          const orderPayload = {
            order_id: createdOrderId,
            user_phone: cleanPhone,
            user_name: u.full_name || u.username || "عميل الجوكر",
            product_name: `كارت ساعات سيبر [${dispensedCyber.card_type}] (مكافأة جوكر كوينز)`,
            product_price: 0,
            unit_price: 0,
            quantity: 1,
            product_category: "Cyber Gaming",
            player_id: `كود الكارت: ${dispensedCyber.card_code}`,
            delivered_code: dispensedCyber.card_code,
            status: "مكتمل",
            order_type: "coins_reward",
            reward_id: rewardId,
            coins_spent: cost,
            voucher_code: dispensedCyber.card_code,
            created_at: new Date().toISOString()
          };
          try {
            await fetch(`${this.url}/orders/${createdOrderId}.json`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(orderPayload)
            });
          } catch (_) { }
        } else if (rewardDetails.type === "uc" || rewardDetails.type === "gift") {
          const orderPayload = {
            order_id: createdOrderId,
            user_phone: cleanPhone,
            user_name: u.full_name || u.username || "عميل الجوكر",
            product_id: rewardDetails.product_id || "",
            product_code: rewardDetails.product_code || "",
            product_name: rewardDetails.product_name || rewardDetails.title,
            product_price: 0,
            unit_price: 0,
            quantity: 1,
            product_category: rewardDetails.product_category || (rewardDetails.type === "uc" ? "شحن ألعاب" : "Reward Gift"),
            player_id: extraData.player_id || "",
            notes: `مكافأة استبدال جوكر كوينز (${cost} كوينز) - كود #${voucherCode}`,
            status: "pending",
            order_type: "coins_reward",
            reward_id: rewardId,
            coins_spent: cost,
            voucher_code: voucherCode,
            created_at: new Date().toISOString()
          };
          try {
            await fetch(`${this.url}/orders/${createdOrderId}.json`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(orderPayload)
            });
          } catch (_) { }
        }

        return {
          success: true,
          voucher_code: voucherCode,
          new_balance: newCoins,
          new_wallet_balance: (rewardDetails.type === "balance" ? newBal : undefined),
          order_id: createdOrderId,
          dispensed_wifi: dispensedWiFi,
          dispensed_cyber: dispensedCyber,
          redemption: redemptionEntry
        };
      } catch (e) {
        return { success: false, reason: e.message || "حدث خطأ أثناء الاستبدال" };
      }
    },

  async getCoinsRedemptions(limit = 30) {
      try {
        const res = await fetch(`${this.url}/loyalty_redemptions.json?orderBy="$key"&limitToLast=${limit}`);
        if (res.ok) {
          const data = await res.json();
          if (data) {
            const list = Object.keys(data).map(k => ({ id: k, ...data[k] }));
            return list.reverse();
          }
        }
      } catch (_) { }
      return [];
    },

  // ==================== FLASH AUCTIONS (قسم المزاد السريع على الحسابات) ====================
  async getActiveAuction() {
      try {
        const res = await fetch(`${this.url}/auctions/active.json`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.status === "active") {
            // Check if expired
            if (data.ends_at && new Date(data.ends_at).getTime() < Date.now()) {
              data.is_expired = true;
            }
            return data;
          }
        }
      } catch (_) { }
      return null;
    },

  async saveActiveAuction(auctionData) {
      try {
        const res = await fetch(`${this.url}/auctions/active.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(auctionData)
        });
        return res.ok;
      } catch (_) {
        return false;
      }
    },

  async placeAuctionBid(bidData) {
      try {
        const curRes = await fetch(`${this.url}/auctions/active.json`);
        if (!curRes.ok) return { success: false, reason: "لا يوجد مزاد نشط حالياً" };
        const cur = await curRes.json();
        if (!cur || cur.status !== "active") return { success: false, reason: "المزاد غير متاح حالياً" };

        if (cur.ends_at && new Date(cur.ends_at).getTime() < Date.now()) {
          return { success: false, reason: "انتهى وقت هذا المزاد" };
        }

        const bidAmount = parseFloat(bidData.bid_amount);
        const minStep = parseFloat(cur.min_step || 20);
        const currentHighest = parseFloat(cur.current_bid || cur.start_price || 0);

        if (bidAmount < currentHighest + minStep) {
          return { success: false, reason: `أقل مزايدة مسموحة هي ${currentHighest + minStep} ج.م` };
        }

        const bidEntry = {
          bidder_phone: bidData.bidder_phone,
          bidder_name: bidData.bidder_name,
          amount: bidAmount,
          time: new Date().toISOString()
        };

        const bids = Array.isArray(cur.bids) ? cur.bids : [];
        bids.push(bidEntry);

        const patch = {
          current_bid: bidAmount,
          highest_bidder_phone: bidData.bidder_phone,
          highest_bidder_name: bidData.bidder_name,
          bids_count: (cur.bids_count || 0) + 1,
          bids: bids.slice(-50),
          last_bid_at: new Date().toISOString()
        };

        await fetch(`${this.url}/auctions/active.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch)
        });

        return { success: true, new_bid: bidAmount };
      } catch (e) {
        return { success: false, reason: e.message || "فشلت المزايدة" };
      }
    },

  async endAuction(auctionId, winnerData = null) {
      try {
        const cur = await this.getActiveAuction();
        if (!cur) return false;

        const endedRecord = {
          ...cur,
          status: "ended",
          ended_at: new Date().toISOString(),
          winner: winnerData || {
            phone: cur.highest_bidder_phone || null,
            name: cur.highest_bidder_name || null,
            final_price: cur.current_bid || cur.start_price
          }
        };

        const recordKey = `auc_${auctionId || Date.now()}`;
        await fetch(`${this.url}/auctions/history/${recordKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(endedRecord)
        });

        // Reset active auction
        await fetch(`${this.url}/auctions/active.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "none", updated_at: new Date().toISOString() })
        });

        return true;
      } catch (_) {
        return false;
      }
    },

  async getAuctionHistory(limit = 20) {
      try {
        const res = await fetch(`${this.url}/auctions/history.json?orderBy="$key"&limitToLast=${limit}`);
        if (res.ok) {
          const data = await res.json();
          if (data) {
            const list = Object.keys(data).map(k => ({ id: k, ...data[k] }));
            return list.reverse();
          }
        }
      } catch (_) { }
      return [];
    },

    // 25. Withdrawals Management (سحب رصيد المحفظة إلى فودافون كاش)
    async getWithdrawals() {
      try {
        const res = await fetch(`${this.url}/withdrawals.json`);
        if (res.ok) {
          const data = await res.json();
          if (!data) return [];
          const arr = Array.isArray(data) ? data.filter(Boolean) : Object.values(data);
          return arr.sort((a, b) => (b.id || 0) - (a.id || 0));
        }
      } catch (_) {}
      return [];
    },

    async createWithdrawalRequest(reqData) {
      try {
        const nowMs = Date.now();
        const id = nowMs > (this._lastNotifId || 0) ? nowMs : (this._lastNotifId + 1);
        this._lastNotifId = id;
        const cleanPhone = String(reqData.user_phone || "").replace(/\D/g, "");
        const amount = parseFloat(reqData.amount || 0);

        const payload = {
          id: id,
          user_phone: cleanPhone,
          user_name: reqData.user_name || "عميل الجوكر",
          wallet_phone: String(reqData.wallet_phone || "").trim(),
          amount: amount,
          status: "قيد الانتظار",
          created_at: new Date().toISOString()
        };

        // 1. Freeze the requested amount in user profile
        const userRes = await fetch(`${this.url}/users/${cleanPhone}.json`);
        if (userRes.ok) {
          const u = await userRes.json();
          if (u) {
            const curFrozen = parseFloat(u.frozen_balance || 0);
            await fetch(`${this.url}/users/${cleanPhone}.json`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                frozen_balance: Math.round((curFrozen + amount) * 100) / 100
              })
            });
          }
        }

        // 2. Save withdrawal record
        const res = await fetch(`${this.url}/withdrawals/${id}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          try {
            if (typeof window.sendAdminManagementTelegramLog === "function") {
              window.sendAdminManagementTelegramLog(
                "معاملات",
                "طلب سحب رصيد فودافون كاش جديد 💸",
                `قام العميل بطلب سحب مبلغ مالي كاش وتم تجميد الرصيد تلقائياً قيد التحويل والمراجعة.`,
                {
                  "معرف الطلب": `#${id}`,
                  "العميل": payload.user_name,
                  "هاتف الحساب": payload.user_phone,
                  "محفظة كاش المستلمة": payload.wallet_phone,
                  "المبلغ": `${payload.amount} ج.م`,
                  "الحالة": "تم حجز وتجميد الرصيد"
                },
                "WARNING"
              );
            }
          } catch (_) {}
        }

        return res.ok ? payload : null;
      } catch (e) {
        console.error("createWithdrawalRequest error:", e);
        return null;
      }
    },

    async approveWithdrawal(withdrawalId) {
      try {
        const res = await fetch(`${this.url}/withdrawals/${withdrawalId}.json`);
        if (!res.ok) return false;
        const w = await res.json();
        if (!w || w.status !== "قيد الانتظار") return false;

        const cleanPhone = String(w.user_phone || "").replace(/\D/g, "");
        const amount = parseFloat(w.amount || 0);

        // Deduct permanently from balance & frozen_balance
        const userRes = await fetch(`${this.url}/users/${cleanPhone}.json`);
        if (userRes.ok) {
          const u = await userRes.json();
          if (u) {
            const curBal = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
            const curFrozen = parseFloat(u.frozen_balance || 0);
            const newBal = Math.max(0, Math.round((curBal - amount) * 100) / 100);
            const newFrozen = Math.max(0, Math.round((curFrozen - amount) * 100) / 100);
            await fetch(`${this.url}/users/${cleanPhone}.json`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                balance: newBal,
                wallet_balance: newBal,
                frozen_balance: newFrozen
              })
            });
          }
        }

        await fetch(`${this.url}/withdrawals/${withdrawalId}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "مكتمل",
            completed_at: new Date().toISOString()
          })
        });

        try {
          if (typeof window.sendAdminManagementTelegramLog === "function") {
            window.sendAdminManagementTelegramLog(
              "معاملات",
              "تأكيد تحويل سحب رصيد كاش ✅",
              `تم تأكيد تحويل المبلغ إلى محفظة فودافون كاش الخاصة بالعميل وخصمه نهائياً من رصيده.`,
              {
                "معرف الطلب": `#${withdrawalId}`,
                "العميل": w.user_name || cleanPhone,
                "المبلغ المحول": `${amount} ج.م`,
                "محفظة المستلم": w.wallet_phone || "—"
              },
              "SUCCESS"
            );
          }
        } catch (_) {}

        return true;
      } catch (e) {
        console.error("approveWithdrawal error:", e);
        return false;
      }
    },

    async rejectWithdrawal(withdrawalId) {
      try {
        const res = await fetch(`${this.url}/withdrawals/${withdrawalId}.json`);
        if (!res.ok) return false;
        const w = await res.json();
        if (!w || w.status !== "قيد الانتظار") return false;

        const cleanPhone = String(w.user_phone || "").replace(/\D/g, "");
        const amount = parseFloat(w.amount || 0);

        // Unfreeze amount (restore to available balance)
        const userRes = await fetch(`${this.url}/users/${cleanPhone}.json`);
        if (userRes.ok) {
          const u = await userRes.json();
          if (u) {
            const curFrozen = parseFloat(u.frozen_balance || 0);
            const newFrozen = Math.max(0, Math.round((curFrozen - amount) * 100) / 100);
            await fetch(`${this.url}/users/${cleanPhone}.json`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                frozen_balance: newFrozen
              })
            });
          }
        }

        await fetch(`${this.url}/withdrawals/${withdrawalId}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "ملغي",
            rejected_at: new Date().toISOString()
          })
        });

        try {
          if (typeof window.sendAdminManagementTelegramLog === "function") {
            window.sendAdminManagementTelegramLog(
              "معاملات",
              "رفض طلب سحب رصيد وإلغاء التجميد ❌",
              `تم رفض طلب سحب الرصيد وإعادة المبلغ بالكامل إلى محفظة العميل المتاحة.`,
              {
                "معرف الطلب": `#${withdrawalId}`,
                "العميل": w.user_name || cleanPhone,
                "المبلغ": `${amount} ج.م`
              },
              "INFO"
            );
          }
        } catch (_) {}

        return true;
      } catch (e) {
        console.error("rejectWithdrawal error:", e);
        return false;
      }
    },

    // 26. Assistant Role Management (مساعد الشحن والكاشير)
    async setUserAssistantRole(phone, isAssistant) {
      try {
        const cleanPhone = String(phone || "").replace(/\D/g, "");
        if (!cleanPhone) return false;
        await fetch(`${this.url}/users/${cleanPhone}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            is_assistant: !!isAssistant,
            role: isAssistant ? "assistant" : "customer",
            cashier_status: isAssistant ? "active" : "revoked"
          })
        });

        // Dedicated authoritative registry for cashiers
        if (isAssistant) {
          await fetch(`${this.url}/cashier_accounts/${cleanPhone}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              phone: cleanPhone,
              is_cashier: true,
              active: true,
              updated_at: new Date().toISOString()
            })
          }).catch(() => { });
        } else {
          await fetch(`${this.url}/cashier_accounts/${cleanPhone}.json`, {
            method: "DELETE"
          }).catch(() => { });
        }
        return true;
      } catch (_) {
        return false;
      }
    },

    async assistantRechargeUser(assistantPhone, assistantName, targetPhone, amount, note = "") {
      try {
        const cleanTarget = String(targetPhone || "").replace(/\D/g, "");
        const cleanAsst = String(assistantPhone || "").replace(/\D/g, "");
        const amt = parseFloat(amount || 0);
        if (!cleanTarget || amt <= 0) return { success: false, message: "بيانات الشحن غير صالحة" };

        const userRes = await fetch(`${this.url}/users/${cleanTarget}.json`);
        if (!userRes.ok) return { success: false, message: "تعذر الاتصال بالخادم" };
        const u = await userRes.json();
        if (!u) return { success: false, message: "رقم العميل غير موجود بالسيستم" };

        const curBal = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
        const newBal = Math.round((curBal + amt) * 100) / 100;

        await fetch(`${this.url}/users/${cleanTarget}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            balance: newBal,
            wallet_balance: newBal
          })
        });

        // Log recharge transaction
        const logId = Date.now();
        await fetch(`${this.url}/assistant_recharge_logs/${logId}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: logId,
            assistant_phone: cleanAsst,
            assistant_name: assistantName,
            client_phone: cleanTarget,
            client_name: u.name || u.full_name || "عميل الجوكر",
            amount: amt,
            previous_balance: curBal,
            new_balance: newBal,
            note: note,
            created_at: new Date().toISOString()
          })
        });

        // Dispatch alert to Admin Management Telegram Group
        try {
          if (typeof window.sendAdminManagementTelegramLog === "function") {
            window.sendAdminManagementTelegramLog(
              "معاملات",
              "شحن رصيد نقدي كاشير ⚡",
              `قام الكاشير <b>${assistantName}</b> بشحن رصيد نقدي للعميل <b>${u.name || cleanTarget}</b> بقيمة <b>${amt} ج.م</b> كاش بالسيبر.`,
              {
                "الكاشير": assistantName,
                "العميل": u.name || "عميل",
                "هاتف العميل": cleanTarget,
                "المبلغ المشحون": `${amt} ج.م`,
                "رصيد العميل الجديد": `${newBal} ج.م`,
                "الملاحظة": note || "كاشير"
              },
              "SUCCESS"
            );
          }
        } catch (_) {}

        return {
          success: true,
          client_name: u.name || u.full_name || "عميل الجوكر",
          new_balance: newBal
        };
      } catch (e) {
        return { success: false, message: e.message || "حدث خطأ أثناء الشحن" };
      }
    },

    // 27. Targeted User Notifications & Push Dispatch
    async sendUserNotification(userPhone, notifData) {
      try {
        const cleanPhone = String(userPhone || "").replace(/\D/g, "");
        if (!cleanPhone) return false;
        const nowMs = Date.now();
        const id = nowMs > (this._lastNotifId || 0) ? nowMs : (this._lastNotifId + 1);
        this._lastNotifId = id;
        const payload = {
          id: id,
          title: notifData.title || "إشعار جديد 🔔",
          message: notifData.message || "",
          target: notifData.target || "orders",
          item_id: notifData.item_id ? String(notifData.item_id) : "",
          type: notifData.type || "info",
          created_at: new Date().toISOString(),
          is_read: false
        };
        await fetch(`${this.url}/user_notifications/${cleanPhone}/${id}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        // Also trigger FCM push notification to this user's Android device via backend if online
        try {
          const apiBase = (typeof API_BASE !== "undefined" && API_BASE) ? API_BASE : "http://localhost:8000";
          const adminKey = (typeof state !== "undefined" && state.adminToken) || localStorage.getItem("joker_admin_token") || "joker_admin_2026";
          fetch(`${apiBase}/api/admin/send-push-notification`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-admin-key": adminKey },
            body: JSON.stringify({
              title: payload.title,
              body: payload.message,
              target_view: payload.target,
              item_id: payload.item_id || null,
              phone: cleanPhone
            })
          }).catch(() => {});
        } catch (_) {}

        return true;
      } catch (_) {
        return false;
      }
    },

    async markUserNotificationsRead(userPhone) {
      try {
        const cleanPhone = String(userPhone || "").replace(/\D/g, "");
        if (!cleanPhone) return false;
        const list = await this.getUserNotifications(cleanPhone);
        const unread = list.filter(n => n && n.id && !n.is_read);
        if (unread.length === 0) return true;
        const patches = {};
        unread.forEach(n => { patches[`${n.id}/is_read`] = true; });
        await fetch(`${this.url}/user_notifications/${cleanPhone}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patches)
        });
        return true;
      } catch (_) {
        return false;
      }
    },

    async getUserNotifications(userPhone) {
      try {
        const cleanPhone = String(userPhone || "").replace(/\D/g, "");
        if (!cleanPhone) return [];
        const res = await fetch(`${this.url}/user_notifications/${cleanPhone}.json`);
        if (res.ok) {
          const data = await res.json();
          if (!data) return [];
          return Object.values(data).filter(Boolean).sort((a, b) => (b.id || 0) - (a.id || 0));
        }
      } catch (_) {}
      return [];
    },

    // 28. Online Game Recharge Escrow System (تجميد المبلغ -> تأكيد وخصم أو إلغاء وفك التجميد)
    async createGameRechargeEscrowOrder(order) {
      try {
        const cleanPhone = String(order.user_phone || "").replace(/\D/g, "");
        const amount = Math.round(parseFloat(order.hold_amount || order.product_price || 0) * 100) / 100;
        if (!cleanPhone || isNaN(amount) || amount <= 0) {
          return { ok: false, error: "بيانات العميل أو قيمة الطلب غير صالحة" };
        }

        const userRes = await fetch(`${this.url}/users/${cleanPhone}.json?ts=${Date.now()}`);
        if (!userRes.ok) return { ok: false, error: "تعذر الوصول لحساب العميل بالخادم" };
        const u = await userRes.json();
        if (!u) return { ok: false, error: "لم يتم العثور على بيانات المحفظة" };

        const curBal = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
        const curOrderFrozen = parseFloat(u.order_frozen_balance || 0);
        if (curBal + 0.001 < amount) {
          return { ok: false, error: `رصيدك المتاح (${curBal.toFixed(2)} ج.م) غير كافٍ لتجميد ${amount.toFixed(2)} ج.م` };
        }

        const newBal = Math.max(0, Math.round((curBal - amount) * 100) / 100);
        const newOrderFrozen = Math.round((curOrderFrozen + amount) * 100) / 100;

        // 1. Move amount from available wallet_balance into order_frozen_balance
        const patchUserRes = await fetch(`${this.url}/users/${cleanPhone}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            wallet_balance: newBal,
            balance: newBal,
            order_frozen_balance: newOrderFrozen
          })
        });
        if (!patchUserRes.ok) return { ok: false, error: "فشل تجميد الرصيد بالمحفظة" };

        const oid = order.order_id || Date.now();
        const finalOrder = {
          ...order,
          order_id: oid,
          user_phone: cleanPhone,
          product_price: amount,
          unit_price: amount,
          hold_amount: amount,
          escrow_status: "frozen",
          status: "قيد التنفيذ",
          payment_method: "تجميد رصيد المحفظة (لحين التأكيد)",
          payment_proof: `تم تجميد ${amount.toFixed(2)} ج.م من المحفظة لحين تأكيد الإدارة شحن الحساب (المتاح الآن: ${newBal.toFixed(2)} ج.م)`,
          is_read_by_admin: false,
          skip_default_telegram: true,
          created_at: order.created_at || new Date().toISOString()
        };

        // 2. Save order cleanly
        const ordRes = await fetch(`${this.url}/orders/${oid}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(finalOrder)
        });
        if (!ordRes.ok) {
          // Rollback user freeze if order save failed
          await fetch(`${this.url}/users/${cleanPhone}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ wallet_balance: curBal, balance: curBal, order_frozen_balance: curOrderFrozen })
          }).catch(() => {});
          return { ok: false, error: "فشل حفظ الطلب بالسحابة، لم يتم المساس برصيدك" };
        }

        // 3. Notify Admin on Telegram (single clean alert)
        const gameLabel = order.game_label || order.product_category || "شحن ألعاب";
        try {
          if (typeof window.sendAdminManagementTelegramLog === "function") {
            window.sendAdminManagementTelegramLog(
              "معاملات",
              `🔒 طلب شحن ${gameLabel} وارد (تجميد رصيد) 🎮`,
              `طلب شحن جديد بقيمة <b>${amount.toFixed(2)} ج.م</b> مجمدة حالياً بالمحفظة بانتظار التنفيذ والتأكيد من لوحة الإدارة.`,
              {
                "رقم الطلب": `#${oid}`,
                "اللعبة": gameLabel,
                "الباقة": finalOrder.product_name,
                "آيدي اللاعب (Player ID)": finalOrder.player_id || "—",
                "المبلغ المجمد": `${amount.toFixed(2)} ج.م`,
                "رصيد العميل المتاح": `${newBal.toFixed(2)} ج.م`,
                "العميل": finalOrder.user_name || cleanPhone,
                "الهاتف": cleanPhone,
                "الحالة": "🔒 قيد التنفيذ (بانتظار تأكيد الإدارة)"
              },
              "WARNING"
            );
          }
        } catch (_) {}

        // 4. Notify User in-app inbox
        await this.sendUserNotification(cleanPhone, {
          title: `🔒 تم استلام طلبك وتجميد ${amount.toFixed(2)} ج.م`,
          message: `طلب #${oid}: ${finalOrder.product_name} (ID: ${finalOrder.player_id || '-'}) قيد المراجعة والشحن من الإدارة الآن.`,
          target: "orders",
          item_id: oid,
          type: "order_frozen"
        });

        return { ok: true, order: finalOrder, new_balance: newBal, new_order_frozen_balance: newOrderFrozen };
      } catch (e) {
        console.error("createGameRechargeEscrowOrder error:", e);
        return { ok: false, error: "حدث خطأ غير متوقع أثناء تجميد الرصيد" };
      }
    },

    async confirmGameRechargeEscrowOrder(orderId) {
      try {
        const res = await fetch(`${this.url}/orders/${orderId}.json?ts=${Date.now()}`);
        if (!res.ok) return { ok: false, error: "تعذر قراءة بيانات الطلب" };
        const ord = await res.json();
        if (!ord) return { ok: false, error: "الطلب غير موجود" };

        if (ord.escrow_status === "captured" || ord.status === "مكتمل") {
          return { ok: false, error: "هذا الطلب مؤكد ومكتمل بالفعل!" };
        }
        if (ord.escrow_status === "refunded" || ord.status === "ملغي" || ord.status === "مرفوض") {
          return { ok: false, error: "هذا الطلب ملغى بالفعل وتم استرداد رصيده!" };
        }

        const cleanPhone = String(ord.user_phone || "").replace(/\D/g, "");
        const amount = Math.round(parseFloat(ord.hold_amount || ord.product_price || ord.unit_price || 0) * 100) / 100;
        let newOrderFrozen = 0;
        let curBal = 0;

        // 1. Release hold from order_frozen_balance (amount was already carved out of wallet_balance when frozen!)
        if (cleanPhone && amount > 0) {
          const uRes = await fetch(`${this.url}/users/${cleanPhone}.json?ts=${Date.now()}`);
          if (uRes.ok) {
            const u = await uRes.json();
            if (u) {
              curBal = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
              const curOrderFrozen = parseFloat(u.order_frozen_balance || 0);
              if (ord.escrow_status === "frozen") {
                newOrderFrozen = Math.max(0, Math.round((curOrderFrozen - amount) * 100) / 100);
                await fetch(`${this.url}/users/${cleanPhone}.json`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ order_frozen_balance: newOrderFrozen })
                });
              } else {
                // Legacy pre-escrow pending order (balance wasn't frozen beforehand)
                newOrderFrozen = curOrderFrozen;
              }
            }
          }
        }

        // 2. Mark order completed & captured
        const nowIso = new Date().toISOString();
        await fetch(`${this.url}/orders/${orderId}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "مكتمل",
            escrow_status: "captured",
            is_read_by_admin: true,
            completed_at: nowIso
          })
        });

        // 3. Award Joker Coins
        let coinsEarned = 0;
        try {
          if (cleanPhone && amount > 0 && typeof this.updateUserCoins === "function") {
            const coinsRate = (typeof window !== "undefined" && window.currentCoinsRewardsConfig?.coins_per_egp) || 0.1;
            coinsEarned = Math.max(1, Math.floor(amount * coinsRate));
            await this.updateUserCoins(cleanPhone, coinsEarned);
          }
        } catch (_) {}

        // 4. Notify User immediately (In-App + Targeted Push)
        if (cleanPhone) {
          await this.sendUserNotification(cleanPhone, {
            title: `✅ تم شحن (${ord.product_name}) بنجاح! 🎉`,
            message: `مبروك! تم تأكيد شحن طلب #${orderId} على الآيدي (${ord.player_id || '-'}) وخصم ${amount.toFixed(2)} ج.م نهائياً${coinsEarned > 0 ? ` + ربح ${coinsEarned} كوينز 🪙` : ''}.`,
            target: "orders",
            item_id: orderId,
            type: "order_confirmed"
          });
        }

        // 5. Notify Admin Telegram Log
        try {
          if (typeof window.sendAdminManagementTelegramLog === "function") {
            window.sendAdminManagementTelegramLog(
              "معاملات",
              "✅ تم تأكيد شحن اللعبة وخصم المبلغ نهائياً 🎮",
              `تم تأكيد شحن طلب #${orderId} للعميل وخصم قيمة المبلغ المجمد نهائياً.`,
              {
                "رقم الطلب": `#${orderId}`,
                "الباقة": ord.product_name || "—",
                "آيدي اللاعب": ord.player_id || "—",
                "المبلغ المخصوم": `${amount.toFixed(2)} ج.م`,
                "العميل": ord.user_name || cleanPhone,
                "نقاط الكوينز المضافة": `${coinsEarned} كوينز`,
                "الحالة": "✅ مكتمل"
              },
              "SUCCESS"
            );
          }
        } catch (_) {}

        return { ok: true, order: { ...ord, status: "مكتمل", escrow_status: "captured", completed_at: nowIso }, coinsEarned, new_order_frozen_balance: newOrderFrozen };
      } catch (e) {
        console.error("confirmGameRechargeEscrowOrder error:", e);
        return { ok: false, error: "حدث خطأ أثناء تأكيد الطلب" };
      }
    },

    async cancelGameRechargeEscrowOrder(orderId, reason = "") {
      try {
        const res = await fetch(`${this.url}/orders/${orderId}.json?ts=${Date.now()}`);
        if (!res.ok) return { ok: false, error: "تعذر قراءة بيانات الطلب" };
        const ord = await res.json();
        if (!ord) return { ok: false, error: "الطلب غير موجود" };

        if (ord.escrow_status === "refunded" || ord.status === "ملغي" || ord.status === "مرفوض") {
          return { ok: false, error: "هذا الطلب ملغى بالفعل وتم إرجاع رصيده!" };
        }
        if (ord.escrow_status === "captured" || ord.status === "مكتمل") {
          return { ok: false, error: "لا يمكن إلغاء طلب مكتمل!" };
        }

        const cleanPhone = String(ord.user_phone || "").replace(/\D/g, "");
        const amount = Math.round(parseFloat(ord.hold_amount || ord.product_price || ord.unit_price || 0) * 100) / 100;
        let newBal = 0;
        let newOrderFrozen = 0;

        const shouldRefundToWallet = (
          ord.escrow_status === "frozen" ||
          (amount > 0 && String(ord.payment_method || "").includes("محفظة"))
        );

        // 1. Unfreeze & restore full amount back to available wallet_balance
        if (cleanPhone && shouldRefundToWallet && amount > 0) {
          const uRes = await fetch(`${this.url}/users/${cleanPhone}.json?ts=${Date.now()}`);
          if (uRes.ok) {
            const u = await uRes.json();
            if (u) {
              const curBal = parseFloat((u.wallet_balance !== undefined ? u.wallet_balance : u.balance) || 0);
              const curOrderFrozen = parseFloat(u.order_frozen_balance || 0);
              newBal = Math.round((curBal + amount) * 100) / 100;
              newOrderFrozen = (ord.escrow_status === "frozen")
                ? Math.max(0, Math.round((curOrderFrozen - amount) * 100) / 100)
                : curOrderFrozen;

              await fetch(`${this.url}/users/${cleanPhone}.json`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  wallet_balance: newBal,
                  balance: newBal,
                  order_frozen_balance: newOrderFrozen
                })
              });
            }
          }
        }

        const cleanReason = String(reason || "").trim() || "مشكلة مؤقتة في السيرفر أو تعذر الشحن";
        const nowIso = new Date().toISOString();

        // 2. Mark order cancelled & refunded
        await fetch(`${this.url}/orders/${orderId}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "ملغي",
            escrow_status: "refunded",
            cancel_reason: cleanReason,
            is_read_by_admin: true,
            cancelled_at: nowIso
          })
        });

        // 3. Notify User immediately (In-App + Targeted Push)
        if (cleanPhone) {
          await this.sendUserNotification(cleanPhone, {
            title: `🔄 تم إلغاء طلب #${orderId} وفك تجميد ${amount.toFixed(2)} ج.م`,
            message: `تم إلغاء شحن (${ord.product_name}) وإرجاع مبلغ ${amount.toFixed(2)} ج.م بالكامل لمحفظتك المتاحة${newBal ? ` (رصيدك الآن: ${newBal.toFixed(2)} ج.م)` : ''}. السبب: ${cleanReason}`,
            target: "orders",
            item_id: orderId,
            type: "order_cancelled"
          });
        }

        // 4. Notify Admin Telegram Log
        try {
          if (typeof window.sendAdminManagementTelegramLog === "function") {
            window.sendAdminManagementTelegramLog(
              "معاملات",
              "🔄 إلغاء طلب شحن وفك التجميد واسترداد الرصيد ❌",
              `تم إلغاء طلب #${orderId} وفك تجميد الرصيد وإعادته تلقائياً لمحفظة العميل.`,
              {
                "رقم الطلب": `#${orderId}`,
                "الباقة": ord.product_name || "—",
                "آيدي اللاعب": ord.player_id || "—",
                "المبلغ المسترد": `${amount.toFixed(2)} ج.م`,
                "سبب الإلغاء": cleanReason,
                "العميل": ord.user_name || cleanPhone,
                "رصيد العميل الحالي": `${newBal.toFixed(2)} ج.م`
              },
              "DANGER"
            );
          }
        } catch (_) {}

        return { ok: true, order: { ...ord, status: "ملغي", escrow_status: "refunded", cancel_reason: cleanReason, cancelled_at: nowIso }, new_balance: newBal, new_order_frozen_balance: newOrderFrozen };
      } catch (e) {
        console.error("cancelGameRechargeEscrowOrder error:", e);
        return { ok: false, error: "حدث خطأ أثناء إلغاء الطلب وإرجاع الرصيد" };
      }
    },

    // =========================================================================
    // 29. Referral / Share Rewards System (كوينز مشاركة التطبيق)
    // =========================================================================
    async getReferralConfig() {
      const defaults = {
        enabled: true,
        referrer_coins: 50,
        new_user_coins: 0,
        device_protection_enabled: true
      };
      try {
        const res = await fetch(`${this.url}/system_settings/referral_config.json`);
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data === "object") {
            return {
              enabled: data.enabled !== false,
              referrer_coins: Math.max(0, parseInt(data.referrer_coins !== undefined ? data.referrer_coins : defaults.referrer_coins, 10) || 0),
              new_user_coins: Math.max(0, parseInt(data.new_user_coins !== undefined ? data.new_user_coins : defaults.new_user_coins, 10) || 0),
              device_protection_enabled: data.device_protection_enabled !== false,
              updated_at: data.updated_at || null
            };
          }
        }
      } catch (_) { }
      return defaults;
    },

    async saveReferralConfig(config) {
      try {
        const payload = {
          enabled: config && config.enabled !== false,
          referrer_coins: Math.max(0, parseInt((config && config.referrer_coins) || 0, 10) || 0),
          new_user_coins: Math.max(0, parseInt((config && config.new_user_coins) || 0, 10) || 0),
          device_protection_enabled: config ? config.device_protection_enabled !== false : true,
          updated_at: new Date().toISOString()
        };
        const res = await fetch(`${this.url}/system_settings/referral_config.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        return res.ok ? payload : false;
      } catch (_) {
        return false;
      }
    },

    generateDeterministicReferralCode(phone) {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return "";
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let hash = 2166136261;
      const input = `JKR_REF_${cleanPhone}_2026`;
      for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      let out = "JKR";
      let val = (hash >>> 0);
      for (let i = 0; i < 6; i++) {
        out += chars[val % chars.length];
        val = Math.floor(val / chars.length) ^ ((cleanPhone.charCodeAt(i % cleanPhone.length) || 7) * 31) ^ (i * 131);
        val = (val >>> 0);
      }
      return out;
    },

    async ensureUserReferralCode(userOrPhone) {
      try {
        const isObj = userOrPhone && typeof userOrPhone === "object";
        const rawPhone = isObj
          ? (userOrPhone.phone_number || userOrPhone.phone || userOrPhone.mobile || "")
          : userOrPhone;
        const cleanPhone = String(rawPhone || "").replace(/\D/g, "");
        if (!cleanPhone) return "";

        let existingCode = isObj && userOrPhone.referral_code ? String(userOrPhone.referral_code).trim().toUpperCase() : "";
        if (!existingCode) {
          try {
            const uRes = await fetch(`${this.url}/users/${cleanPhone}/referral_code.json`);
            if (uRes.ok) {
              const cloudCode = await uRes.json();
              if (cloudCode && typeof cloudCode === "string") {
                existingCode = cloudCode.trim().toUpperCase();
              }
            }
          } catch (_) { }
        }

        if (existingCode) {
          try {
            const idxRes = await fetch(`${this.url}/referral_codes/${encodeURIComponent(existingCode)}.json`);
            const idxOwner = idxRes.ok ? await idxRes.json() : null;
            if (!idxOwner) {
              await fetch(`${this.url}/referral_codes/${encodeURIComponent(existingCode)}.json`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(cleanPhone)
              });
            }
          } catch (_) { }
          return existingCode;
        }

        let candidate = this.generateDeterministicReferralCode(cleanPhone);
        for (let attempt = 0; attempt < 5; attempt++) {
          const checkRes = await fetch(`${this.url}/referral_codes/${encodeURIComponent(candidate)}.json`);
          const owner = checkRes.ok ? await checkRes.json() : null;
          if (!owner || String(owner) === cleanPhone) break;
          candidate = `JKR${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
        }

        await Promise.all([
          fetch(`${this.url}/users/${cleanPhone}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ referral_code: candidate })
          }),
          fetch(`${this.url}/referral_codes/${encodeURIComponent(candidate)}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(cleanPhone)
          })
        ]);

        return candidate;
      } catch (_) {
        return "";
      }
    },

    async resolveReferrerByCode(code) {
      try {
        const cleanCode = String(code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
        if (!cleanCode) return null;

        // 1. Direct index lookup
        try {
          const idxRes = await fetch(`${this.url}/referral_codes/${encodeURIComponent(cleanCode)}.json`);
          if (idxRes.ok) {
            const ownerPhone = await idxRes.json();
            if (ownerPhone) {
              const cleanOwner = String(ownerPhone).replace(/\D/g, "");
              if (cleanOwner) {
                const uRes = await fetch(`${this.url}/users/${cleanOwner}.json`);
                if (uRes.ok) {
                  const uData = await uRes.json();
                  if (uData) return { phone: cleanOwner, user: uData };
                }
              }
            }
          }
        } catch (_) { }

        // 2. Fallback scan of /users.json in case referral_code was on user object before indexing
        const allRes = await fetch(`${this.url}/users.json`);
        if (allRes.ok) {
          const usersMap = await allRes.json();
          if (usersMap && typeof usersMap === "object") {
            for (const [phoneKey, u] of Object.entries(usersMap)) {
              if (!u || typeof u !== "object") continue;
              const uCode = String(u.referral_code || "").trim().toUpperCase();
              const cleanKey = String(u.phone_number || u.phone || phoneKey || "").replace(/\D/g, "");
              if (!cleanKey) continue;
              const matchesSaved = uCode && uCode === cleanCode;
              const matchesDeterministic = !uCode && this.generateDeterministicReferralCode(cleanKey) === cleanCode;
              if (matchesSaved || matchesDeterministic) {
                fetch(`${this.url}/referral_codes/${encodeURIComponent(cleanCode)}.json`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(cleanKey)
                }).catch(() => { });
                return { phone: cleanKey, user: u };
              }
            }
          }
        }
      } catch (_) { }
      return null;
    },

    async processNewUserReferral(newPhone, newUserName, referralCode, deviceId = "", hardwareHash = "") {
      try {
        const cleanNewPhone = String(newPhone || "").replace(/\D/g, "");
        const cleanCode = String(referralCode || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
        if (!cleanNewPhone || !cleanCode) return { awarded: false, reason: "missing_code" };

        const config = await this.getReferralConfig();
        if (!config || config.enabled === false) {
          return { awarded: false, reason: "disabled" };
        }

        const referrerCoins = Math.max(0, parseInt(config.referrer_coins || 0, 10) || 0);
        const newUserCoins = Math.max(0, parseInt(config.new_user_coins || 0, 10) || 0);
        if (referrerCoins <= 0 && newUserCoins <= 0) {
          return { awarded: false, reason: "zero_reward" };
        }

        const newUserRes = await fetch(`${this.url}/users/${cleanNewPhone}.json`);
        const newUser = newUserRes.ok ? await newUserRes.json() : null;
        if (!newUser) return { awarded: false, reason: "new_user_not_found" };
        if (newUser.referral_rewarded || newUser.referred_by) {
          return { awarded: false, reason: "already_referred" };
        }

        const ref = await this.resolveReferrerByCode(cleanCode);
        if (!ref || !ref.user) {
          return { awarded: false, reason: "invalid_code" };
        }
        if (ref.user.referral_banned || ref.user.is_banned) {
          return { awarded: false, reason: "referrer_banned" };
        }
        if (ref.phone === cleanNewPhone) {
          return { awarded: false, reason: "self_referral" };
        }

        // Anti-device farming protection
        if (config.device_protection_enabled !== false) {
          const cleanDev = String(deviceId || "").trim();
          const cleanHw = String(hardwareHash || "").trim();
          if (cleanDev && (ref.user.device_id === cleanDev || ref.user.last_device_id === cleanDev || ref.user.registered_device_id === cleanDev)) {
            return { awarded: false, reason: "same_device" };
          }
          if (cleanHw && (ref.user.device_fingerprint === cleanHw || ref.user.hardware_hash === cleanHw)) {
            return { awarded: false, reason: "same_device" };
          }
          const claimKeys = [];
          if (cleanDev) claimKeys.push(`dev_${cleanDev.replace(/[^a-zA-Z0-9_-]/g, "_")}`);
          if (cleanHw) claimKeys.push(`hw_${cleanHw.replace(/[^a-zA-Z0-9_-]/g, "_")}`);
          for (const key of claimKeys) {
            const cRes = await fetch(`${this.url}/referral_device_claims/${key}.json`);
            if (cRes.ok && (await cRes.json())) {
              return { awarded: false, reason: "device_already_claimed" };
            }
          }
          for (const key of claimKeys) {
            fetch(`${this.url}/referral_device_claims/${key}.json`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ phone: cleanNewPhone, code: cleanCode, at: new Date().toISOString() })
            }).catch(() => { });
          }
        }

        // Credit referrer
        const prevRefCoins = parseInt(ref.user.coins !== undefined ? ref.user.coins : (ref.user.points || 0), 10) || 0;
        const newRefCoins = prevRefCoins + referrerCoins;
        const prevRefCount = parseInt(ref.user.referral_count || 0, 10) || 0;
        const prevRefEarned = parseInt(ref.user.referral_coins_earned || 0, 10) || 0;

        await fetch(`${this.url}/users/${ref.phone}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            coins: newRefCoins,
            points: newRefCoins,
            referral_count: prevRefCount + 1,
            referral_coins_earned: prevRefEarned + referrerCoins
          })
        });

        // Mark new user and optionally credit welcome referral coins
        const prevNewCoins = parseInt(newUser.coins !== undefined ? newUser.coins : (newUser.points || 0), 10) || 0;
        const updatedNewCoins = prevNewCoins + newUserCoins;
        await fetch(`${this.url}/users/${cleanNewPhone}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            referred_by: ref.phone,
            referred_code: cleanCode,
            referral_rewarded: true,
            coins: updatedNewCoins,
            points: updatedNewCoins
          })
        });

        // Log referral transaction
        fetch(`${this.url}/referral_history.json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            referrer_phone: ref.phone,
            referrer_name: ref.user.name || ref.user.full_name || ref.phone,
            new_user_phone: cleanNewPhone,
            new_user_name: newUserName || newUser.name || newUser.full_name || cleanNewPhone,
            referral_code: cleanCode,
            referrer_coins: referrerCoins,
            new_user_coins: newUserCoins,
            status: "active",
            created_at: new Date().toISOString()
          })
        }).catch(() => { });

        // Notify referrer (in-app + push)
        const displayNewName = newUserName || newUser.name || newUser.full_name || cleanNewPhone;
        await this.sendUserNotification(ref.phone, {
          title: "🎉 مبروك! مكافأة دعوة صديق",
          message: `سجّل (${displayNewName}) حساباً جديداً باستخدام كود مشاركتك، وتم إضافة ${referrerCoins} جوكر كوينز لحسابك!`,
          target: "profile",
          type: "success"
        });

        if (typeof window !== "undefined" && typeof window.sendAdminManagementTelegramLog === "function") {
          window.sendAdminManagementTelegramLog(
            "المكافآت والولاء",
            "تسجيل مستخدم جديد بكود مشاركة",
            `دعوة جديدة بالكود ${cleanCode}`,
            {
              "الداعي": `${ref.user.name || ref.user.full_name || ref.phone} (${ref.phone})`,
              "المسجل الجديد": `${displayNewName} (${cleanNewPhone})`,
              "جائزة الداعي": `+${referrerCoins} كوينز`
            },
            "SUCCESS"
          );
        }

        return {
          awarded: true,
          referrer_phone: ref.phone,
          referrer_coins: referrerCoins,
          new_user_coins: newUserCoins,
          new_user_total_coins: updatedNewCoins
        };
      } catch (e) {
        console.error("processNewUserReferral error:", e);
        return { awarded: false, reason: "error" };
      }
    },

    // =========================================================================
    // 30. Low-Stock Alerts (<= 5 WiFi/Cyber Cards) + Admin Telegram Notification
    // =========================================================================
    getLowStockTiers(kind, cardsList = [], threshold = 5) {
      const grouped = {};
      (cardsList || []).forEach(c => {
        if (!c) return;
        const tier = String(c.card_type || c.product_code || "GENERAL").toUpperCase().trim() || "GENERAL";
        if (!grouped[tier]) grouped[tier] = { kind, tier, total: 0, available: 0 };
        grouped[tier].total += 1;
        if (!c.is_used) grouped[tier].available += 1;
      });
      return Object.values(grouped)
        .filter(item => item.available <= threshold)
        .sort((a, b) => a.available - b.available);
    },

    async checkLowCardStockAndNotify(kind, cardsList, notifyTelegram = false, threshold = 5) {
      try {
        const grouped = {};
        (cardsList || []).forEach(c => {
          if (!c) return;
          const tier = String(c.card_type || c.product_code || "GENERAL").toUpperCase().trim() || "GENERAL";
          if (!grouped[tier]) grouped[tier] = { kind, tier, total: 0, available: 0 };
          grouped[tier].total += 1;
          if (!c.is_used) grouped[tier].available += 1;
        });
        const lows = Object.values(grouped).filter(item => item.available <= threshold);

        if (!notifyTelegram) return lows;

        let prevAlerts = {};
        try {
          const res = await fetch(`${this.url}/system_settings/low_stock_alerts/${kind}.json`);
          if (res.ok) prevAlerts = (await res.json()) || {};
        } catch (_) { }

        const nowMs = Date.now();
        const kindLabel = kind === "cyber" ? "سيبر الجوكر" : "واي فاي";

        for (const item of Object.values(grouped)) {
          const safeKey = item.tier.replace(/[^a-zA-Z0-9_-]/g, "_");
          const prev = prevAlerts[safeKey] || null;
          if (item.available > threshold) {
            if (prev) {
              fetch(`${this.url}/system_settings/low_stock_alerts/${kind}/${safeKey}.json`, { method: "DELETE" }).catch(() => { });
            }
            continue;
          }
          const hitZero = item.available === 0 && (!prev || prev.count > 0);
          const firstLow = !prev;
          const cooldownExpired = prev && prev.last_at && (nowMs - new Date(prev.last_at).getTime() > 6 * 3600 * 1000);
          if (firstLow || hitZero || cooldownExpired) {
            await fetch(`${this.url}/system_settings/low_stock_alerts/${kind}/${safeKey}.json`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ count: item.available, last_at: new Date().toISOString() })
            }).catch(() => { });

            if (typeof window !== "undefined" && typeof window.sendAdminManagementTelegramLog === "function") {
              window.sendAdminManagementTelegramLog(
                "تنبيه المخزن الآلي",
                item.available === 0 ? `نفاد كروت ${kindLabel} [${item.tier}]` : `قرب نفاد كروت ${kindLabel} [${item.tier}]`,
                `المتبقي في المخزن: ${item.available} كارت فقط من أصل ${item.total}`,
                { "النوع": kindLabel, "الفئة": item.tier, "المتاح": String(item.available) },
                item.available === 0 ? "ALERT" : "WARN"
              );
            }
          }
        }
        return lows;
      } catch (_) {
        return [];
      }
    },

    // =========================================================================
    // 31. Referral History & Admin Abuse Control
    // =========================================================================
    async getReferralHistory(limit = 150) {
      try {
        const res = await fetch(`${this.url}/referral_history.json?orderBy="$key"&limitToLast=${limit}`);
        if (res.ok) {
          const data = await res.json();
          if (!data || typeof data !== "object") return [];
          return Object.entries(data)
            .map(([k, v]) => (v && typeof v === "object" ? { id: k, ...v } : null))
            .filter(Boolean)
            .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        }
      } catch (_) { }
      return [];
    },

    async adminToggleReferralBan(phone, banned, reason = "") {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return false;
      const res = await fetch(`${this.url}/users/${cleanPhone}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referral_banned: !!banned,
          referral_ban_reason: banned ? (reason || "محظور من مكافآت الدعوة") : "",
          referral_ban_at: banned ? new Date().toISOString() : null
        })
      });
      return res.ok;
    },

    async adminRevokeReferralEntry(historyKey) {
      if (!historyKey) return { success: false };
      try {
        const res = await fetch(`${this.url}/referral_history/${encodeURIComponent(historyKey)}.json`);
        if (!res.ok) return { success: false };
        const entry = await res.json();
        if (!entry || typeof entry !== "object") return { success: false };
        if (entry.status === "revoked") return { success: true, already_revoked: true };

        const refPhone = String(entry.referrer_phone || "").replace(/\D/g, "");
        const backCoins = Math.max(0, parseInt(entry.referrer_coins || 0, 10) || 0);
        if (refPhone && backCoins > 0) {
          const uRes = await fetch(`${this.url}/users/${refPhone}.json`);
          const refUser = uRes.ok ? await uRes.json() : null;
          if (refUser) {
            const curCoins = parseInt(refUser.coins !== undefined ? refUser.coins : (refUser.points || 0), 10) || 0;
            const nextCoins = Math.max(0, curCoins - backCoins);
            await fetch(`${this.url}/users/${refPhone}.json`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                coins: nextCoins,
                points: nextCoins,
                referral_count: Math.max(0, (parseInt(refUser.referral_count || 0, 10) || 0) - 1),
                referral_coins_earned: Math.max(0, (parseInt(refUser.referral_coins_earned || 0, 10) || 0) - backCoins)
              })
            });
          }
        }
        await fetch(`${this.url}/referral_history/${encodeURIComponent(historyKey)}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "revoked", revoked_at: new Date().toISOString() })
        });
        return { success: true, deducted_coins: backCoins };
      } catch (_) {
        return { success: false };
      }
    },

    // =========================================================================
    // 32. Real Discount Coupons System (كوبونات الخصم في الدفع والسلة)
    // =========================================================================
    async getUserDiscountCoupons(phone) {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!cleanPhone) return [];
      const couponsMap = {};

      try {
        const res = await fetch(`${this.url}/user_discount_coupons/${cleanPhone}.json`);
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data === "object") {
            Object.entries(data).forEach(([code, item]) => {
              if (item && typeof item === "object" && !item.used && parseFloat(item.percent || 0) > 0) {
                const c = String(item.code || code).toUpperCase().trim();
                couponsMap[c] = { ...item, code: c };
              }
            });
          }
        }
      } catch (_) { }

      // Legacy compatibility: check /loyalty_redemptions discount vouchers not yet migrated
      try {
        const lRes = await fetch(`${this.url}/loyalty_redemptions.json?orderBy="$key"&limitToLast=80`);
        if (lRes.ok) {
          const lData = await lRes.json();
          if (lData && typeof lData === "object") {
            for (const [k, item] of Object.entries(lData)) {
              if (!item || String(item.user_phone || "").replace(/\D/g, "") !== cleanPhone) continue;
              if (item.reward_type !== "discount" || item.coupon_used) continue;
              const c = String(item.voucher_code || "").toUpperCase().trim();
              const pct = parseFloat(item.reward_value || 0);
              if (c && pct > 0 && !couponsMap[c]) {
                couponsMap[c] = {
                  code: c,
                  percent: pct,
                  title: item.reward_title || `كوبون خصم ${pct}%`,
                  source: "loyalty_legacy",
                  legacy_key: k,
                  used: false,
                  created_at: item.created_at
                };
              }
            }
          }
        }
      } catch (_) { }

      return Object.values(couponsMap).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    },

    async validateDiscountCoupon(phone, code, orderAmount = 0) {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      const cleanCode = String(code || "").trim().toUpperCase();
      if (!cleanPhone || !cleanCode) return { valid: false, reason: "أدخل كود الخصم" };

      // 1. Check direct user coupon store
      try {
        const res = await fetch(`${this.url}/user_discount_coupons/${cleanPhone}/${encodeURIComponent(cleanCode)}.json`);
        if (res.ok) {
          const c = await res.json();
          if (c && typeof c === "object") {
            if (c.used) return { valid: false, reason: "تم استخدام هذا الكوبون مسبقاً" };
            const pct = Math.max(0, Math.min(90, parseFloat(c.percent || 0)));
            const discAmt = Math.round(((parseFloat(orderAmount || 0) * pct) / 100) * 100) / 100;
            return {
              valid: true,
              code: cleanCode,
              percent: pct,
              discount_amount: discAmt,
              final_amount: Math.max(0, Math.round((parseFloat(orderAmount || 0) - discAmt) * 100) / 100),
              title: c.title || `خصم ${pct}%`
            };
          }
        }
      } catch (_) { }

      // 2. Fallback check across user's legacy discount coupons + admin percentage coupons
      const list = await this.getUserDiscountCoupons(cleanPhone);
      const found = list.find(x => x.code === cleanCode);
      if (found) {
        const pct = Math.max(0, Math.min(90, parseFloat(found.percent || 0)));
        const discAmt = Math.round(((parseFloat(orderAmount || 0) * pct) / 100) * 100) / 100;
        return {
          valid: true,
          code: cleanCode,
          percent: pct,
          discount_amount: discAmt,
          final_amount: Math.max(0, Math.round((parseFloat(orderAmount || 0) - discAmt) * 100) / 100),
          title: found.title || `خصم ${pct}%`,
          legacy_key: found.legacy_key || ""
        };
      }
      return { valid: false, reason: "كود الخصم غير موجود أو لا ينطبق على حسابك" };
    },

    async consumeDiscountCoupon(phone, code, orderId = "") {
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      const cleanCode = String(code || "").trim().toUpperCase();
      if (!cleanPhone || !cleanCode) return false;
      const nowIso = new Date().toISOString();
      try {
        await fetch(`${this.url}/user_discount_coupons/${cleanPhone}/${encodeURIComponent(cleanCode)}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: cleanCode, user_phone: cleanPhone, used: true, used_at: nowIso, order_id: String(orderId || "") })
        });
        const list = await this.getUserDiscountCoupons(cleanPhone);
        const leg = list.find(x => x.code === cleanCode && x.legacy_key);
        if (leg && leg.legacy_key) {
          await fetch(`${this.url}/loyalty_redemptions/${leg.legacy_key}.json`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ coupon_used: true, used_at: nowIso, order_id: String(orderId || "") })
          }).catch(() => { });
        }
        return true;
      } catch (_) {
        return false;
      }
    },

    // =========================================================================
    // 33. Flash Deals with Countdown & Max Buyers (عروض الفلاش المؤقتة)
    // =========================================================================
    async getFlashDeals() {
      try {
        const res = await fetch(`${this.url}/flash_deals.json`);
        if (res.ok) {
          const data = await res.json();
          if (!data || typeof data !== "object") return [];
          return Object.entries(data)
            .map(([k, v]) => (v && typeof v === "object" ? { id: v.id || k, ...v } : null))
            .filter(Boolean)
            .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        }
      } catch (_) { }
      return [];
    },

    async saveFlashDeal(deal) {
      if (!deal || !deal.product_id) return false;
      const id = String(deal.id || `flash_${Date.now()}`);
      const payload = {
        id,
        product_id: deal.product_id,
        product_name: deal.product_name || "",
        product_category: deal.product_category || "",
        original_price: parseFloat(deal.original_price || 0) || 0,
        flash_price: parseFloat(deal.flash_price || 0) || 0,
        max_buyers: Math.max(1, parseInt(deal.max_buyers || 20, 10) || 20),
        bought_count: Math.max(0, parseInt(deal.bought_count || 0, 10) || 0),
        end_at: deal.end_at || new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
        active: deal.active !== false,
        created_at: deal.created_at || new Date().toISOString()
      };
      const res = await fetch(`${this.url}/flash_deals/${encodeURIComponent(id)}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok ? payload : false;
    },

    async deleteFlashDeal(dealId) {
      if (!dealId) return false;
      const res = await fetch(`${this.url}/flash_deals/${encodeURIComponent(dealId)}.json`, { method: "DELETE" });
      return res.ok;
    },

    async incrementFlashDealPurchase(dealId, qty = 1) {
      if (!dealId) return false;
      try {
        const res = await fetch(`${this.url}/flash_deals/${encodeURIComponent(dealId)}.json`);
        if (!res.ok) return false;
        const d = await res.json();
        if (!d) return false;
        const nextCount = (parseInt(d.bought_count || 0, 10) || 0) + Math.max(1, parseInt(qty || 1, 10));
        await fetch(`${this.url}/flash_deals/${encodeURIComponent(dealId)}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bought_count: nextCount })
        });
        return nextCount;
      } catch (_) {
        return false;
      }
    },

    // =========================================================================
    // 34. Marketplace In-App Deal Chat (شات صفقات سوق الحسابات بإشراف الإدارة)
    // =========================================================================
    async getDealChatMessages(dealId) {
      const safeId = String(dealId || "").replace(/[^a-zA-Z0-9_-]/g, "_");
      if (!safeId) return [];
      try {
        const res = await fetch(`${this.url}/deal_chats/${safeId}/messages.json?orderBy="$key"&limitToLast=80`);
        if (res.ok) {
          const data = await res.json();
          if (!data || typeof data !== "object") return [];
          return Object.entries(data)
            .map(([k, v]) => (v && typeof v === "object" ? { id: v.id || k, ...v } : null))
            .filter(Boolean)
            .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
        }
      } catch (_) { }
      return [];
    },

    async sendDealChatMessage(dealId, msgData) {
      const safeId = String(dealId || "").replace(/[^a-zA-Z0-9_-]/g, "_");
      if (!safeId || !msgData || !String(msgData.text || "").trim()) return false;
      const msgId = `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const payload = {
        id: msgId,
        deal_id: safeId,
        sender_phone: String(msgData.sender_phone || "").replace(/\D/g, ""),
        sender_name: String(msgData.sender_name || "مستخدم").slice(0, 80),
        role: msgData.role || "buyer",
        text: String(msgData.text || "").trim().slice(0, 1000),
        created_at: new Date().toISOString()
      };
      const res = await fetch(`${this.url}/deal_chats/${safeId}/messages/${msgId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok ? payload : false;
    },

    // =========================================================================
    // 35. Auto Wallet Top-Up via incoming_payments (شحن تلقائي بدون سكرين شوت)
    // =========================================================================
    _parseIncomingPaymentTimestamp(receivedAtStr) {
      const s = String(receivedAtStr || "").trim();
      if (!s) return null;

      // ISO with explicit timezone (Z or +HH:MM / -HH:MM)
      if (/[Zz]$|[+-]\d{2}:?\d{2}$/.test(s)) {
        const ms = Date.parse(s);
        return Number.isFinite(ms) ? ms / 1000 : null;
      }

      const monthMap = {
        january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
        july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
      };

      // Formats: YYYY-Month-DDTHH:MM:SS, YYYY-MM-DDTHH:MM:SS, YYYY-MM-DD HH:MM:SS, YYYY-Month-DD HH:MM:SS
      const m = s.match(/^(\d{4})-([A-Za-z]+|\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2}):(\d{2})$/);
      if (m) {
        const year = parseInt(m[1], 10);
        const monRaw = m[2].toLowerCase();
        const month = /^\d+$/.test(monRaw) ? parseInt(monRaw, 10) - 1 : monthMap[monRaw];
        const day = parseInt(m[3], 10);
        const hour = parseInt(m[4], 10);
        const min = parseInt(m[5], 10);
        const sec = parseInt(m[6], 10);
        if (month !== undefined && month >= 0 && month <= 11) {
          // Egypt local time (UTC+2) -> UTC epoch seconds
          const utcMs = Date.UTC(year, month, day, hour, min, sec);
          return (utcMs / 1000) - (2 * 3600);
        }
      }

      const fallbackMs = Date.parse(s);
      return Number.isFinite(fallbackMs) ? fallbackMs / 1000 : null;
    },

    _parseIncomingPaymentNumber(val) {
      if (typeof val === "number" && Number.isFinite(val)) return val;
      if (typeof val === "string") {
        const cleaned = val.replace(/,/g, "").trim();
        const m = cleaned.match(/-?\d+(?:\.\d+)?/);
        if (m) {
          const n = parseFloat(m[0]);
          return Number.isFinite(n) ? n : null;
        }
      }
      return null;
    },

    async acquireTopupAmountLock(amount, userPhone, userName = "", durationSec = 300) {
      const cleanAmt = parseInt(amount, 10);
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      if (!cleanAmt || cleanAmt <= 0 || !cleanPhone) {
        return { acquired: false, error: "invalid_params" };
      }
      const lockUrl = `${this.url}/topup_locks/${cleanAmt}.json`;
      try {
        const getRes = await fetch(lockUrl, { headers: { "X-Firebase-ETag": "true" } });
        const etag = getRes.headers.get("ETag") || "";
        const existing = getRes.ok ? await getRes.json() : null;
        const nowMs = Date.now();

        if (existing && typeof existing === "object" && existing.expires_at && existing.expires_at > nowMs) {
          const lockOwner = normalizeEgyptianPhone(existing.user_phone) || String(existing.user_phone || "");
          if (lockOwner && lockOwner !== cleanPhone) {
            const remainingSec = Math.max(1, Math.ceil((existing.expires_at - nowMs) / 1000));
            return { acquired: false, remainingSec };
          }
        }

        const expiresAt = nowMs + durationSec * 1000;
        const lockPayload = {
          amount: cleanAmt,
          user_phone: cleanPhone,
          user_name: String(userName || "").slice(0, 80),
          started_at: new Date(nowMs).toISOString(),
          expires_at: expiresAt
        };
        const headers = { "Content-Type": "application/json" };
        if (etag) headers["If-Match"] = etag;

        const putRes = await fetch(lockUrl, {
          method: "PUT",
          headers,
          body: JSON.stringify(lockPayload)
        });
        if (putRes.status === 412) {
          return { acquired: false, remainingSec: 10 };
        }
        if (putRes.ok) {
          return { acquired: true, expiresAt };
        }
      } catch (e) {
        console.warn("acquireTopupAmountLock error:", e);
      }
      return { acquired: true, expiresAt: Date.now() + durationSec * 1000 };
    },

    async releaseTopupAmountLock(amount, userPhone) {
      const cleanAmt = parseInt(amount, 10);
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      if (!cleanAmt || !cleanPhone) return;
      const lockUrl = `${this.url}/topup_locks/${cleanAmt}.json`;
      try {
        const getRes = await fetch(lockUrl, { headers: { "X-Firebase-ETag": "true" } });
        if (!getRes.ok) return;
        const etag = getRes.headers.get("ETag") || "";
        const existing = await getRes.json();
        if (!existing || typeof existing !== "object") return;
        const lockOwner = normalizeEgyptianPhone(existing.user_phone) || String(existing.user_phone || "");
        if (lockOwner === cleanPhone) {
          const headers = {};
          if (etag) headers["If-Match"] = etag;
          await fetch(lockUrl, { method: "DELETE", headers });
        }
      } catch (_) { }
    },

    async tryClaimIncomingPayment(targetAmount, userPhone, minTimestampSec) {
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      const amtNum = parseInt(targetAmount, 10);
      if (!amtNum || amtNum <= 0 || !cleanPhone) return null;

      try {
        // Secure server-side claim via Cloudflare Worker (keeps /incoming_payments completely locked!)
        const apiBase = (typeof window !== "undefined" && window.ALJOKER_API_URL)
          ? String(window.ALJOKER_API_URL).replace(/\/$/, "")
          : "https://aljoker-api.hr-mohamedv.workers.dev";
        const res = await fetch(`${apiBase}/api/payments/claim`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: amtNum,
            phone: cleanPhone,
            min_timestamp_sec: Number(minTimestampSec || 0)
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.matched) {
            return data.matched;
          }
        }
        return null;
      } catch (_) {
        return null;
      }
    },

    // Legacy placeholder kept for backward compat with internal callers
    async _legacyTryClaimIncomingPaymentUnused(targetAmount, userPhone, minTimestampSec) {
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      const amtNum = parseInt(targetAmount, 10);
      if (!amtNum || amtNum <= 0 || !cleanPhone) return null;

      try {
        const res = await fetch(`${this.url}/incoming_payments.json?ts=${Date.now()}`);
        if (!res.ok) return null;
        const allPayments = await res.json();
        if (!allPayments || typeof allPayments !== "object") return null;

        for (const [payKey, item] of Object.entries(allPayments)) {
          if (!item || typeof item !== "object") continue;
          if (Boolean(item.claimed)) continue;

          const recTs = this._parseIncomingPaymentTimestamp(item.received_at);
          if (recTs === null || recTs < (minTimestampSec - 60)) continue;

          const recAmount = this._parseIncomingPaymentNumber(item.amount);
          if (recAmount === null || Math.abs(recAmount - amtNum) > 0.001) continue;

          // Atomic claim using Firebase ETag
          const itemUrl = `${this.url}/incoming_payments/${encodeURIComponent(payKey)}.json`;
          const itemRes = await fetch(itemUrl, { headers: { "X-Firebase-ETag": "true" } });
          if (!itemRes.ok) continue;
          const etag = itemRes.headers.get("ETag") || "";
          const current = await itemRes.json();
          if (!current || typeof current !== "object" || Boolean(current.claimed)) continue;

          const curTs = this._parseIncomingPaymentTimestamp(current.received_at);
          if (curTs === null || curTs < (minTimestampSec - 60)) continue;

          const curAmt = this._parseIncomingPaymentNumber(current.amount);
          if (curAmt === null || Math.abs(curAmt - amtNum) > 0.001) continue;

          const updated = {
            ...current,
            claimed: true,
            claimed_at: new Date().toISOString(),
            claimed_by_account: cleanPhone,
            claimed_by_source: "aljoker_app"
          };

          const putHeaders = { "Content-Type": "application/json" };
          if (etag) putHeaders["If-Match"] = etag;

          const putRes = await fetch(itemUrl, {
            method: "PUT",
            headers: putHeaders,
            body: JSON.stringify(updated)
          });
          if (putRes.status === 412 || !putRes.ok) {
            continue;
          }

          const balAfter = this._parseIncomingPaymentNumber(current.balance_after);
          const sPhoneRaw = String(current.sender_phone || "").trim();
          const sPhone = normalizeEgyptianPhone(sPhoneRaw) || sPhoneRaw;
          const txRef = String(current.tx_ref || "").trim();

          return {
            payment_key: String(payKey),
            amount: Math.round(curAmt),
            sender_name: String(current.sender_name || "").trim(),
            sender_phone: sPhone,
            balance_after: balAfter,
            tx_ref: txRef,
            received_at: String(current.received_at || "").trim(),
            method: String(current.method || "sms").trim()
          };
        }
      } catch (e) {
        console.warn("tryClaimIncomingPayment error:", e);
      }
      return null;
    },

    async creditUserWalletBalance(userPhone, addAmount) {
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      const amt = parseFloat(addAmount || 0);
      if (!cleanPhone || !amt || amt <= 0) return null;

      const userObj = await this.getUser(cleanPhone);
      const targetKey = userObj?._dbKey || cleanPhone;
      const currentBal = parseFloat((userObj?.wallet_balance !== undefined ? userObj.wallet_balance : userObj?.balance) || 0);
      const newBalance = Math.round((currentBal + amt) * 100) / 100;

      const patchRes = await fetch(`${this.url}/users/${targetKey}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet_balance: newBalance,
          balance: newBalance
        })
      });
      if (!patchRes.ok) {
        throw new Error(`Failed to update wallet balance (${patchRes.status})`);
      }
      return { newBalance, userObj, targetKey };
    },

    async updateUserChannelStatus(userPhone, patchData = {}) {
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      if (!cleanPhone || !patchData || typeof patchData !== "object") return false;
      try {
        const userObj = await this.getUser(cleanPhone);
        const targetKey = userObj?._dbKey || cleanPhone;
        const res = await fetch(`${this.url}/users/${targetKey}.json`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchData)
        });
        return res.ok;
      } catch (_) {
        return false;
      }
    },

    // ==================== PAID PROGRAMS (external_catalog + auto_buy_queue) ====================
    async getExternalCatalogPrograms() {
      try {
        const res = await fetch(`${this.url}/external_catalog.json?ts=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return [];
        const raw = await res.json();
        if (!raw || typeof raw !== "object") return [];
        const list = [];
        for (const [key, item] of Object.entries(raw)) {
          if (!item || typeof item !== "object" || item.is_active === false) continue;
          const name = String(item.name || item.title || "").trim();
          const price = parseFloat(item.price || item.amount || 0);
          if (!name || !Number.isFinite(price) || price <= 0) continue;
          // NEVER expose source_price to the client UI
          list.push({
            program_key: String(item.program_key || key),
            name,
            description: String(item.description || item.desc || "").trim(),
            price: Math.round(price),
            updated_at: item.updated_at || ""
          });
        }
        list.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
        return list;
      } catch (err) {
        console.warn("getExternalCatalogPrograms error:", err);
        return [];
      }
    },

    async requestAndWaitLiveProgramPrice(programKey, productName, timeoutMs = 30000) {
      const key = String(programKey || "").trim();
      const name = String(productName || "").trim();
      if (!key || !name) return { verified: false, program: null };

      const reqId = `app_pr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const reqUrl = `${this.url}/price_refresh_queue/${reqId}.json`;
      let verified = false;
      try {
        await fetch(reqUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            req_id: reqId,
            program_key: key,
            source_node: "external_catalog",
            product_name: name,
            mode: "price",
            status: "pending",
            source: "aljoker_app",
            created_at: new Date().toISOString()
          })
        });

        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          await new Promise(r => setTimeout(r, 900));
          const pollRes = await fetch(`${reqUrl}?ts=${Date.now()}`, { cache: "no-store" });
          if (!pollRes.ok) continue;
          const cur = await pollRes.json();
          const st = String(cur?.status || "");
          if (st === "done") {
            verified = true;
            break;
          }
          if (st === "error") break;
        }
      } catch (err) {
        console.warn("requestAndWaitLiveProgramPrice error:", err);
      } finally {
        fetch(reqUrl, { method: "DELETE" }).catch(() => { });
      }

      try {
        const freshRes = await fetch(`${this.url}/external_catalog/${encodeURIComponent(key)}.json?ts=${Date.now()}`, { cache: "no-store" });
        if (freshRes.ok) {
          const fresh = await freshRes.json();
          if (fresh && typeof fresh === "object") {
            const p = parseFloat(fresh.price || 0);
            return {
              verified,
              program: {
                program_key: key,
                name: String(fresh.name || name).trim(),
                description: String(fresh.description || "").trim(),
                price: Number.isFinite(p) && p > 0 ? Math.round(p) : 0,
                is_active: fresh.is_active !== false
              }
            };
          }
        }
      } catch (_) { }
      return { verified, program: null };
    },

    async deductUserWalletAtomic(userPhone, amount) {
      const cleanPhone = normalizeEgyptianPhone(userPhone) || String(userPhone || "").replace(/\D/g, "");
      const price = parseFloat(amount || 0);
      if (!cleanPhone || !Number.isFinite(price) || price <= 0) {
        return { ok: false, balance: 0, error: "مبلغ غير صالح" };
      }
      const userObj = await this.getUser(cleanPhone);
      const targetKey = userObj?._dbKey || cleanPhone;
      const userUrl = `${this.url}/users/${targetKey}.json`;
      const balUrl = `${this.url}/users/${targetKey}/wallet_balance.json`;

      for (let attempt = 0; attempt < 3; attempt++) {
        const getRes = await fetch(userUrl, { cache: "no-store" });
        if (!getRes.ok) return { ok: false, balance: 0, error: "تعذر الوصول للرصيد" };
        const cur = await getRes.json();
        if (!cur || typeof cur !== "object") return { ok: false, balance: 0, error: "الحساب غير موجود" };
        const curBal = parseFloat((cur.wallet_balance !== undefined ? cur.wallet_balance : cur.balance) || 0);
        if (curBal < price) {
          return { ok: false, balance: curBal, error: "رصيد محفظتك غير كافٍ" };
        }

        // Firebase RTDB REST API supports If-Match ONLY with PUT (PATCH returns 400).
        const balGet = await fetch(balUrl, { headers: { "X-Firebase-ETag": "true" }, cache: "no-store" });
        const etag = balGet.headers.get("ETag");
        const newBal = Math.round((curBal - price) * 100) / 100;

        if (etag) {
          const putRes = await fetch(balUrl, {
            method: "PUT",
            headers: { "Content-Type": "application/json", "If-Match": etag },
            body: JSON.stringify(newBal)
          });
          if (putRes.status === 412) continue;
          if (!putRes.ok) return { ok: false, balance: curBal, error: `تعذر خصم الرصيد (${putRes.status})` };
          // Keep legacy 'balance' field synced
          await fetch(`${this.url}/users/${targetKey}/balance.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(newBal)
          }).catch(() => { });
          return { ok: true, balance: newBal, targetKey, userObj: cur };
        }

        const patchRes = await fetch(userUrl, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wallet_balance: newBal, balance: newBal })
        });
        if (!patchRes.ok) return { ok: false, balance: curBal, error: `تعذر خصم الرصيد (${patchRes.status})` };
        return { ok: true, balance: newBal, targetKey, userObj: cur };
      }
      return { ok: false, balance: 0, error: "تعارض في تحديث الرصيد، حاول مرة أخرى" };
    },

    async createExternalProgramOrder({ user, program }) {
      const cleanPhone = normalizeEgyptianPhone(user?.phone_number || "") || String(user?.phone_number || "");
      const price = Math.round(parseFloat(program?.price || 0));
      const orderId = Date.now();
      const queueId = `app_${orderId}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      const mainOrder = {
        order_id: orderId,
        created_at: nowIso,
        delivered_code: "",
        is_read_by_admin: true,
        notes: "طلب برنامج مدفوع عبر التطبيق (شراء تلقائي)",
        player_id: "",
        product_category: "Programs",
        product_code: String(program.program_key || ""),
        product_name: String(program.name || ""),
        product_price: price,
        price: price,
        quantity: 1,
        status: "قيد التنفيذ",
        user_id: user?.user_id || user?.id || 0,
        user_name: String(user?.name || "عميل الجوكر"),
        user_phone: cleanPhone
      };

      const queueOrder = {
        order_id: queueId,
        main_order_id: orderId,
        user_id: user?.user_id || user?.id || 0,
        tg_user_id: user?.tg_user_id || 0,
        acc_key: cleanPhone,
        user_name: String(user?.name || "عميل الجوكر"),
        user_phone: cleanPhone,
        program_key: String(program.program_key || ""),
        product_name: String(program.name || ""),
        quantity: 1,
        paid_price: price,
        status: "pending_external_buy",
        source: "aljoker_app",
        created_at: nowIso
      };

      await fetch(`${this.url}/orders/${orderId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mainOrder)
      });
      await fetch(`${this.url}/auto_buy_queue/${queueId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(queueOrder)
      });
      return { mainOrder, queueOrder };
    },

    // ==================== SOCIAL SMM SERVICES (social_catalog + social_orders_queue) ====================
    async getSocialServices() {
      try {
        const res = await fetch(`${this.url}/social_catalog.json?ts=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return [];
        const raw = await res.json();
        if (!raw || typeof raw !== "object") return [];
        const list = [];
        for (const [key, item] of Object.entries(raw)) {
          if (!item || typeof item !== "object" || item.is_active === false) continue;
          const rate = parseFloat(item.rate_per_1000 || item.price_per_1000 || 0);
          if (!Number.isFinite(rate) || rate <= 0) continue;
          list.push({
            id: String(item.service_id || key),
            platform: String(item.platform || "other").toLowerCase(),
            category: String(item.category || "").trim(),
            name: String(item.name || "").trim(),
            rate_per_1000: rate,
            min: parseInt(item.min || 100, 10) || 100,
            max: parseInt(item.max || 100000, 10) || 100000
          });
        }
        return list;
      } catch (err) {
        console.warn("getSocialServices error:", err);
        return [];
      }
    },

    async createSocialOrder({ user, service, targetUrl, quantity, totalPrice }) {
      const cleanPhone = normalizeEgyptianPhone(user?.phone_number || "") || String(user?.phone_number || "");
      const orderId = Date.now();
      const queueId = `smm_${orderId}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const priceVal = Math.round(parseFloat(totalPrice || 0) * 100) / 100;

      const mainOrder = {
        order_id: orderId,
        created_at: nowIso,
        delivered_code: "",
        is_read_by_admin: false,
        notes: `سوشيال ${service.platform} | الرابط: ${targetUrl} | الكمية: ${quantity}`,
        player_id: String(targetUrl || ""),
        product_category: "Social",
        product_code: String(service.id || ""),
        product_name: `${service.name} (${quantity})`,
        product_price: priceVal,
        price: priceVal,
        quantity: parseInt(quantity, 10) || 1,
        status: "قيد الانتظار",
        user_id: user?.user_id || user?.id || 0,
        user_name: String(user?.name || "عميل الجوكر"),
        user_phone: cleanPhone
      };

      const queueOrder = {
        order_id: queueId,
        main_order_id: orderId,
        user_id: user?.user_id || user?.id || 0,
        user_name: String(user?.name || "عميل الجوكر"),
        user_phone: cleanPhone,
        acc_key: cleanPhone,
        platform: String(service.platform || ""),
        service_id: String(service.id || ""),
        service_name: String(service.name || ""),
        link: String(targetUrl || ""),
        quantity: parseInt(quantity, 10) || 1,
        paid_price: priceVal,
        status: "pending_smm_buy",
        source: "aljoker_app",
        created_at: nowIso
      };

      await fetch(`${this.url}/orders/${orderId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mainOrder)
      });
      await fetch(`${this.url}/social_orders_queue/${queueId}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(queueOrder)
      });
      return { mainOrder, queueOrder };
    }
  };

  window.firebaseService = firebaseService;

