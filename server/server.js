const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const session = require("express-session");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const db = require("./db");

const CONFIG_PATH = process.env.MERY_CONFIG_PATH || path.join(__dirname, "config.json");
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));

const AdminStore = require("./admin-store");
const app = express();
const local = Boolean(process.env.MERY_SERVE_ROOT);
const cookieName = local ? "mery.dev." + (process.env.PORT || 3210) : "mery.admin";
const cookieOptions = {
  path: "/api/admin", httpOnly: true, secure: !local, sameSite: "strict"
};
if (typeof config.sessionSecret !== "string" || config.sessionSecret.length < 32 ||
    !config.adminUser || !/^\$2[aby]\$\d{2}\$.{53}$/.test(config.adminPassHash)) {
  throw new Error("Provide a valid admin configuration and a session secret of at least 32 characters.");
}
if (!local) app.set("trust proxy", "loopback");
app.use(helmet({
  contentSecurityPolicy: { directives: {
    "frame-ancestors": ["'none'"], "form-action": ["'self'"],
    ...(local ? {"upgrade-insecure-requests": null} : {})
  }},
  strictTransportSecurity: local ? false : {},
  frameguard: { action: "deny" }
}));
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "10kb" }));
app.use("/api/admin", session({
  name: cookieName,
  secret: config.sessionSecret,
  store: new AdminStore(db),
  resave: false,
  saveUninitialized: false,
  cookie: { ...cookieOptions, maxAge: 8 * 3600000 }
}));

// ---- helpers ---------------------------------------------------------

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  return res.status(401).json({ ok: false, error: "unauthenticated" });
}

// Defense-in-depth CSRF check for state-changing admin routes: same-origin only.
function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (origin !== req.protocol + "://" + req.get("host")) {
    return res.status(403).json({ ok: false, error: "cross-origin request rejected" });
  }
  next();
}

const IRAN_MOBILE = /^09\d{9}$/;

function normalizePhone(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/[\s-]/g, "").replace(/^(?:\+98|0098)9/, "09");
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function transaction(work) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function readMenuPriceOverrides() {
  return db.prepare("SELECT item_key, price_json FROM menu_price_overrides").all().flatMap((row) => {
    try {
      return [{ itemKey: row.item_key, price: JSON.parse(row.price_json) }];
    } catch (err) {
      return [];
    }
  });
}

function normalizeMenuPrice(value) {
  const isAmount = (amount) => Number.isInteger(amount) && amount >= 0 && amount <= 1000000;
  if (value === null || value === "variable") return value;
  if (isAmount(value)) return value;
  if (Array.isArray(value) && value.length === 2 && value.every(isAmount)) return value;
  return undefined;
}

// ---- public: join the club -------------------------------------------

const joinLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "rate_limited", error: "تعداد درخواست‌ها زیاد بوده، کمی بعد دوباره امتحان کنید." },
});

app.post("/api/club/join", joinLimiter, (req, res) => {
  const { name, phone, birthMonth, birthDay, website, formLoadedAt } = req.body || {};

  // honeypot: real users never fill this hidden field
  if (website) return res.status(400).json({ ok: false, code: "invalid_request", error: "درخواست نامعتبر است." });

  // too-fast submission is a strong bot signal
  const elapsed = Date.now() - Number(formLoadedAt || 0);
  if (!(Number.isSafeInteger(formLoadedAt) && formLoadedAt > 0) || elapsed < 1500) {
    return res.status(400).json({ ok: false, code: "invalid_request", error: "درخواست نامعتبر است." });
  }

  const cleanName = cleanText(name, 80);
  const cleanPhone = normalizePhone(phone);

  if (cleanName.length < 2) {
    return res.status(400).json({ ok: false, code: "invalid_name", error: "نام را کامل وارد کنید." });
  }
  if (!IRAN_MOBILE.test(cleanPhone)) {
    return res.status(400).json({ ok: false, code: "invalid_phone", error: "شماره موبایل معتبر نیست. مثال: 09123456789" });
  }

  let month = null, day = null;
  if (birthMonth != null || birthDay != null) {
    month = Number(birthMonth);
    day = Number(birthDay);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > (month <= 6 ? 31 : 30)) {
      return res.status(400).json({ ok: false, code: "invalid_birthday", error: "تاریخ تولد نامعتبر است." });
    }
  }

  const existing = db.prepare("SELECT id FROM members WHERE phone = ?").get(cleanPhone);
  if (existing) {
    return res.status(409).json({ ok: false, code: "duplicate_phone", error: "این شماره قبلاً عضو باشگاه شده است." });
  }

  const insertMember = db.prepare(
    "INSERT INTO members (name, phone, birth_month, birth_day) VALUES (?, ?, ?, ?)"
  );
  const descRow = db.prepare("SELECT value FROM loyalty_settings WHERE key = 'welcome_reward_description'").get();
  const daysRow = db.prepare("SELECT value FROM loyalty_settings WHERE key = 'welcome_reward_valid_days'").get();
  const description = descRow ? descRow.value : "هدیهٔ خوش‌آمدگویی";
  const validDays = daysRow ? parseInt(daysRow.value, 10) : 14;

  const expiresAt = new Date(Date.now() + validDays * 86400000).toISOString();
  const insertReward = db.prepare(
    "INSERT INTO rewards (member_id, type, description, expires_at) VALUES (?, 'welcome', ?, ?)"
  );
  transaction(() => {
    const memberInfo = insertMember.run(cleanName, cleanPhone, month, day);
    insertReward.run(memberInfo.lastInsertRowid, description, expiresAt);
  });

  return res.json({
    ok: true,
    reward: { description, expiresAt },
  });
});

// ---- public: menu price overrides ---------------------------------------

app.get("/api/menu-prices", (req, res) => {
  res.json({ ok: true, overrides: readMenuPriceOverrides() });
});

// ---- public: reviews & suggestions ------------------------------------

const REVIEW_NAME_MAXLEN = 60;
const REVIEW_BODY_MAXLEN = 600;
const REVIEW_TAG_MAXLEN = 60;
const TOP8_TTL_MS = 12 * 60 * 60 * 1000; // recompute cadence, not live

const reviewVerifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "rate_limited", error: "تعداد درخواست‌ها زیاد بوده، کمی بعد دوباره امتحان کنید." },
});

// Only ever returns ok:true/false — never the member's name. Returning a
// name here would let anyone enumerate real customers by guessing numbers.
app.post("/api/reviews/verify-phone", reviewVerifyLimiter, (req, res) => {
  const cleanPhone = normalizePhone((req.body || {}).phone);
  if (!IRAN_MOBILE.test(cleanPhone)) {
    return res.status(400).json({ ok: false, code: "invalid_phone", error: "شماره موبایل معتبر نیست. مثال: 09123456789" });
  }
  const member = db.prepare("SELECT id FROM members WHERE phone = ?").get(cleanPhone);
  if (!member) {
    return res.status(404).json({ ok: false, code: "not_member", error: "این شماره عضو باشگاه مشتریان نیست." });
  }
  return res.json({ ok: true });
});

const reviewSubmitLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "rate_limited", error: "تعداد درخواست‌ها زیاد بوده، کمی بعد دوباره امتحان کنید." },
});

app.post("/api/reviews", reviewSubmitLimiter, (req, res) => {
  const { phone, displayName, body, itemTag, website, formLoadedAt } = req.body || {};

  // honeypot: real users never fill this hidden field
  if (website) return res.status(400).json({ ok: false, code: "invalid_request", error: "درخواست نامعتبر است." });

  // too-fast submission is a strong bot signal
  const elapsed = Date.now() - Number(formLoadedAt || 0);
  if (!(Number.isSafeInteger(formLoadedAt) && formLoadedAt > 0) || elapsed < 1500) {
    return res.status(400).json({ ok: false, code: "invalid_request", error: "درخواست نامعتبر است." });
  }

  const cleanPhone = normalizePhone(phone);
  if (!IRAN_MOBILE.test(cleanPhone)) {
    return res.status(400).json({ ok: false, code: "invalid_phone", error: "شماره موبایل معتبر نیست. مثال: 09123456789" });
  }

  const member = db.prepare("SELECT id FROM members WHERE phone = ?").get(cleanPhone);
  if (!member) {
    return res.status(403).json({ ok: false, code: "not_member", error: "فقط اعضای باشگاه مشتریان می‌توانند نظر ثبت کنند." });
  }

  const cleanName = cleanText(displayName, REVIEW_NAME_MAXLEN);
  const cleanBody = cleanText(body, REVIEW_BODY_MAXLEN);
  const cleanTag = cleanText(itemTag, REVIEW_TAG_MAXLEN) || null;

  if (cleanName.length < 2) {
    return res.status(400).json({ ok: false, code: "invalid_name", error: "نام نمایشی را کامل وارد کنید." });
  }
  if (cleanBody.length < 10) {
    return res.status(400).json({ ok: false, code: "invalid_body", error: "متن نظر خیلی کوتاه است." });
  }

  db.prepare(
    "INSERT INTO reviews (phone, display_name, body, item_tag) VALUES (?, ?, ?, ?)"
  ).run(cleanPhone, cleanName, cleanBody, cleanTag);

  return res.json({ ok: true });
});

// Recomputed from the full approved pool at most every 12h (not live) so a
// review outside the current top 8 still has a fair shot at entering it —
// reactions given from /comments (prompt 2) count toward this ranking too.
function computeTop8() {
  const rows = db.prepare(
    "SELECT id FROM reviews WHERE status = 'approved' ORDER BY reaction_count DESC, created_at DESC, id DESC LIMIT 8"
  ).all();
  const ids = rows.map((r) => r.id);
  const computedAt = Date.now();
  db.prepare(
    `INSERT INTO homepage_top8 (id, review_ids, computed_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET review_ids = excluded.review_ids, computed_at = excluded.computed_at`
  ).run(JSON.stringify(ids), computedAt);
  return ids;
}

function getTop8Ids() {
  const cached = db.prepare("SELECT review_ids, computed_at FROM homepage_top8 WHERE id = 1").get();
  if (!cached || Date.now() - cached.computed_at > TOP8_TTL_MS) return computeTop8();
  return JSON.parse(cached.review_ids);
}

// Approving, rejecting, or deleting a review changes the approved pool, so the
// cached top-8 (otherwise stale for up to TOP8_TTL_MS) needs to reflect it on
// the next homepage load rather than waiting out the full cache window.
function invalidateTop8Cache() {
  db.prepare("DELETE FROM homepage_top8 WHERE id = 1").run();
}

app.get("/api/reviews/top8", (req, res) => {
  const ids = getTop8Ids();
  if (ids.length === 0) return res.json({ ok: true, reviews: [] });

  const placeholders = ids.map(() => "?").join(",");
  const rows = db.prepare(
    `SELECT id, display_name, body, item_tag, reaction_count, created_at FROM reviews WHERE status = 'approved' AND id IN (${placeholders})`
  ).all(...ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
  res.json({ ok: true, reviews: ordered });
});

// Keep legacy clients working, while the comments page requests bounded pages.
app.get("/api/reviews", (req, res) => {
  const total = db.prepare("SELECT count(*) AS total FROM reviews WHERE status='approved'").get().total;
  const paging = pageInfo(req.query, total);
  const rows = db.prepare(
    "SELECT id, display_name, body, item_tag, reaction_count, created_at FROM reviews WHERE status = 'approved' ORDER BY reaction_count DESC, created_at DESC, id DESC LIMIT ? OFFSET ?"
  ).all(paging.limit,paging.offset);
  res.json({ ok:true, ...paging, reviews:rows });
});

const reactionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "rate_limited", error: "تعداد درخواست‌ها زیاد بوده، کمی بعد دوباره امتحان کنید." },
});

// Shared counter: a reaction given from the homepage or from /comments
// (prompt 2) hits this same endpoint and the same review row. `fingerprint`
// is a client-generated localStorage id, not real authentication — good
// enough to stop casual repeat-clicking on a café site, not a security boundary.
app.post("/api/reviews/:id/react", reactionLimiter, (req, res) => {
  const id = Number(req.params.id);
  const fingerprint = cleanText(req.body?.fingerprint, 100);

  if (!Number.isInteger(id) || id <= 0 || fingerprint.length < 8) {
    return res.status(400).json({ ok: false, code: "invalid_request", error: "درخواست نامعتبر است." });
  }

  const review = db.prepare("SELECT id, reaction_count FROM reviews WHERE id = ? AND status = 'approved'").get(id);
  if (!review) return res.status(404).json({ ok: false, code: "not_found", error: "نظر یافت نشد." });

  const result = transaction(() => {
    const inserted = db.prepare(
      "INSERT INTO reactions (review_id, fingerprint) VALUES (?, ?) ON CONFLICT(review_id, fingerprint) DO NOTHING"
    ).run(id, fingerprint);
    if (inserted.changes) {
      db.prepare("UPDATE reviews SET reaction_count = reaction_count + 1 WHERE id = ?").run(id);
    }
    const updated = db.prepare("SELECT reaction_count FROM reviews WHERE id = ?").get(id);
    return { alreadyReacted: !inserted.changes, reactionCount: updated.reaction_count };
  });
  res.json({ ok: true, ...result });
});

// ---- admin: auth -------------------------------------------------------

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "تلاش بیش‌ازحد. کمی بعد دوباره امتحان کنید." },
});

app.post("/api/admin/login", requireSameOrigin, loginLimiter, (req, res, next) => {
  const { username, password } = req.body || {};
  const candidate = typeof password === "string" ? password : "";
  bcrypt.compare(candidate, config.adminPassHash, (err, matches) => {
    if (err) return next(err);
    if (!matches || !candidate || username !== config.adminUser) {
      return res.status(401).json({ ok:false, error:"نام کاربری یا رمز عبور اشتباه است." });
    }
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.isAdmin = true;
      req.session.save(err => err ? next(err) : res.json({ ok:true }));
    });
  });
});

app.post("/api/admin/logout", requireSameOrigin, (req, res, next) => {
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie(cookieName, cookieOptions);
    res.json({ ok:true });
  });
});

app.get("/api/admin/session", (req, res) => {
  res.json({ ok: true, isAdmin: !!(req.session && req.session.isAdmin) });
});

// ---- admin: members ------------------------------------------------------

// Use the café's local calendar day for reporting. SQLite timestamps are UTC.
app.get("/api/admin/summary", requireAdmin, (req, res) => {
  const members = db.prepare("SELECT count(*) AS total FROM members").get().total;
  const rewards = db.prepare(`
    SELECT count(*) FILTER (WHERE redeemed_at IS NOT NULL) AS used,
           count(*) FILTER (WHERE redeemed_at IS NULL AND julianday(expires_at) >= julianday('now')) AS active
    FROM rewards`).get();
  const pending = db.prepare("SELECT count(*) AS total FROM reviews WHERE status='pending'").get().total;
  const days = db.prepare(`
    WITH RECURSIVE calendar(day) AS (
      SELECT date('now','+210 minutes','-29 days')
      UNION ALL SELECT date(day,'+1 day') FROM calendar WHERE day < date('now','+210 minutes')
    ), joins AS (
      SELECT date(created_at,'+210 minutes') AS day, count(*) AS total
      FROM members WHERE created_at >= datetime('now','-31 days') GROUP BY 1
    )
    SELECT day, coalesce(total,0) AS total FROM calendar LEFT JOIN joins USING(day) ORDER BY day
  `).all();
  res.json({ ok:true, members, pending, ...rewards, days });
});

function pageInfo(query, total) {
  const limit = query.page ? 20 : 500;
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(pages, Math.max(1, parseInt(query.page, 10) || 1));
  return { page, pages, total, limit, offset: (page - 1) * limit };
}

function searchTerm(q) {
  return String(q || "").slice(0, 100).trim().replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/ك/g, "ک").replace(/ي/g, "ی").replace(/[\s‌-]/g, "").toLowerCase();
}

app.get("/api/admin/members", requireAdmin, (req, res) => {
  const q = searchTerm(req.query.q);
  const from = ` FROM members m LEFT JOIN rewards r ON r.id=(
    SELECT id FROM rewards WHERE member_id=m.id ORDER BY id DESC LIMIT 1
  ) WHERE (instr(replace(replace(replace(replace(replace(lower(m.name),' ',''),'‌',''),'-',''),'ك','ک'),'ي','ی'),?) OR instr(m.phone,?))`;
  const filters = {
    active: " AND r.redeemed_at IS NULL AND julianday(r.expires_at)>=julianday('now')",
    expired: " AND r.redeemed_at IS NULL AND julianday(r.expires_at)<julianday('now')",
    used: " AND r.redeemed_at IS NOT NULL"
  };
  const filter = Object.hasOwn(filters, req.query.reward) ? filters[req.query.reward] : "";
  const total = db.prepare("SELECT count(*) AS total" + from + filter).get(q,q).total;
  const paging = pageInfo(req.query, total);
  const order = req.query.order === "old" ? " ASC" : " DESC";
  const members = db.prepare("SELECT m.*" + from + filter + " ORDER BY m.id" + order + " LIMIT ? OFFSET ?")
    .all(q,q,paging.limit,paging.offset);
  const rewards = db.prepare("SELECT * FROM rewards WHERE member_id = ? ORDER BY id DESC");
  res.json({ ok:true, ...paging, members:members.map(m => ({ ...m, rewards:rewards.all(m.id) })) });
});

app.post("/api/admin/rewards/:id/redeem", requireAdmin, requireSameOrigin, (req, res) => {
  const id = Number(req.params.id);
  const reward = db.prepare("SELECT * FROM rewards WHERE id = ?").get(id);
  if (!reward) return res.status(404).json({ ok: false, error: "یافت نشد." });
  if (reward.redeemed_at) return res.status(409).json({ ok: false, error: "قبلاً استفاده شده است." });
  if (new Date(reward.expires_at) < new Date()) {
    return res.status(409).json({ ok: false, error: "منقضی شده است." });
  }
  db.prepare("UPDATE rewards SET redeemed_at = datetime('now') WHERE id = ? AND redeemed_at IS NULL").run(id);
  res.json({ ok: true });
});

// ---- admin: loyalty settings ---------------------------------------------

app.get("/api/admin/settings", requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT key, value, updated_at FROM loyalty_settings").all();
  res.json({ ok: true, settings: rows });
});

app.post("/api/admin/settings", requireAdmin, requireSameOrigin, (req, res) => {
  const { description, validDays } = req.body || {};
  const cleanDesc = cleanText(description, 200);
  const cleanDays = Number(validDays);

  if (cleanDesc.length < 2) {
    return res.status(400).json({ ok: false, error: "توضیح جایزه را وارد کنید." });
  }
  if (!Number.isInteger(cleanDays) || cleanDays < 1 || cleanDays > 365) {
    return res.status(400).json({ ok: false, error: "مدت اعتبار باید بین ۱ تا ۳۶۵ روز باشد." });
  }

  const updates = [
    ["welcome_reward_description", cleanDesc],
    ["welcome_reward_valid_days", String(cleanDays)],
  ];

  const getStmt = db.prepare("SELECT value FROM loyalty_settings WHERE key = ?");
  const updateStmt = db.prepare("UPDATE loyalty_settings SET value = ?, updated_at = datetime('now') WHERE key = ?");
  const auditStmt = db.prepare(
    "INSERT INTO settings_audit (key, old_value, new_value) VALUES (?, ?, ?)"
  );

  db.exec("BEGIN");
  try {
    for (const [key, value] of updates) {
      const current = getStmt.get(key);
      if (!current || current.value !== value) {
        auditStmt.run(key, current ? current.value : null, value);
        updateStmt.run(value, key);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  res.json({ ok: true });
});

// ---- admin: settings audit log -------------------------------------------

app.get("/api/admin/settings/audit", requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT * FROM settings_audit ORDER BY id DESC LIMIT 100").all();
  res.json({ ok: true, audit: rows });
});

// ---- admin: menu prices --------------------------------------------------

app.get("/api/admin/menu-prices", requireAdmin, (req, res) => {
  res.json({ ok: true, overrides: readMenuPriceOverrides() });
});

const savePrice = db.prepare(
  `INSERT INTO menu_price_overrides (item_key, price_json, updated_at) VALUES (?, ?, datetime('now'))
   ON CONFLICT(item_key) DO UPDATE SET price_json = excluded.price_json, updated_at = excluded.updated_at`
);
const currentPrice = db.prepare("SELECT price_json FROM menu_price_overrides WHERE item_key=?");

app.post("/api/admin/menu-prices", requireAdmin, requireSameOrigin, (req, res) => {
  // Support the previous single-item editor as well as an atomic batch.
  const entries = Array.isArray(req.body?.changes) ? req.body.changes : [req.body];
  const keys = new Set();
  for (const entry of entries) {
    if (typeof entry?.itemKey !== "string" || !/^[a-z0-9][a-z0-9:-]{0,199}$/.test(entry.itemKey)
        || keys.has(entry.itemKey) || normalizeMenuPrice(entry.price) === undefined) {
      return res.status(400).json({ ok:false, error:"نام یا قیمت محصول نامعتبر است." });
    }
    keys.add(entry.itemKey);
  }
  if (!entries.length) return res.status(400).json({ok:false, error:"محصولی انتخاب نشده است."});
  const saved = transaction(() => {
    for (const entry of entries) {
      if (!Object.hasOwn(entry, "previous")) continue;
      const actual = currentPrice.get(entry.itemKey)?.price_json;
      const expected = entry.previous === "default" ? undefined : JSON.stringify(entry.previous);
      if (actual !== expected) return false;
    }
    for (const entry of entries) savePrice.run(entry.itemKey, JSON.stringify(entry.price));
    return true;
  });
  if (!saved) return res.status(409).json({ok:false, error:"قیمت‌ها تغییر کرده‌اند. صفحه را به‌روز کنید."});
  res.json({ ok:true });
});

app.delete("/api/admin/menu-prices/:itemKey", requireAdmin, requireSameOrigin, (req, res) => {
  const itemKey = String(req.params.itemKey || "").trim();
  if (!/^[a-z0-9][a-z0-9:-]{0,199}$/.test(itemKey)) {
    return res.status(400).json({ ok: false, error: "آیتم منو نامعتبر است." });
  }
  if (Object.hasOwn(req.body || {}, "previous")) {
    const deleted = db.prepare("DELETE FROM menu_price_overrides WHERE item_key = ? AND price_json = ?")
      .run(itemKey, JSON.stringify(req.body.previous));
    if (!deleted.changes) return res.status(409).json({ok:false, error:"قیمت تغییر کرده است. صفحه را به‌روز کنید."});
  } else {
    db.prepare("DELETE FROM menu_price_overrides WHERE item_key = ?").run(itemKey);
  }
  res.json({ ok: true });
});

// ---- admin: reviews -------------------------------------------------------

app.get("/api/admin/reviews", requireAdmin, (req, res) => {
  const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
  const q = searchTerm(req.query.q);
  const from = ` FROM reviews WHERE status=? AND instr(
    replace(replace(replace(replace(replace(lower(display_name || phone || body || coalesce(item_tag,'')),' ',''),'‌',''),'-',''),'ك','ک'),'ي','ی'),?)`;
  const paging = pageInfo(req.query, db.prepare("SELECT count(*) AS total" + from).get(status,q).total);
  const reviews = db.prepare("SELECT *" + from + " ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?")
    .all(status,q,paging.limit,paging.offset);
  res.json({ ok:true, ...paging, reviews });
});

app.post("/api/admin/reviews/:id/approve", requireAdmin, requireSameOrigin, (req, res) => {
  const id = Number(req.params.id);
  const review = db.prepare("SELECT id FROM reviews WHERE id = ?").get(id);
  if (!review) return res.status(404).json({ ok: false, error: "یافت نشد." });
  db.prepare("UPDATE reviews SET status = 'approved', approved_at = datetime('now') WHERE id = ?").run(id);
  invalidateTop8Cache();
  res.json({ ok: true });
});

app.post("/api/admin/reviews/:id/reject", requireAdmin, requireSameOrigin, (req, res) => {
  const id = Number(req.params.id);
  const review = db.prepare("SELECT id FROM reviews WHERE id = ?").get(id);
  if (!review) return res.status(404).json({ ok: false, error: "یافت نشد." });
  db.prepare("UPDATE reviews SET status = 'rejected' WHERE id = ?").run(id);
  invalidateTop8Cache();
  res.json({ ok: true });
});

app.post("/api/admin/reviews/:id/delete", requireAdmin, requireSameOrigin, (req, res) => {
  const id = Number(req.params.id);
  const review = db.prepare("SELECT id FROM reviews WHERE id = ?").get(id);
  if (!review) return res.status(404).json({ ok: false, error: "یافت نشد." });
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM reactions WHERE review_id = ?").run(id);
    db.prepare("DELETE FROM reviews WHERE id = ?").run(id);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  invalidateTop8Cache();
  res.json({ ok: true });
});

// ---- static admin page ---------------------------------------------------

app.use("/club-admin", express.static(path.join(__dirname, "public")));

// Local dev only: serve the main static site from the same origin so the
// club signup form's relative /api/ calls work without a separate proxy.
// Production never sets this — nginx serves the static site there instead.
if (process.env.MERY_SERVE_ROOT) {
  const root = path.resolve(process.env.MERY_SERVE_ROOT);
  app.use("/assets", express.static(path.join(root, "assets"), { index:false }));
  app.get(["/", "/index.html"], (req, res) => res.sendFile(path.join(root, "index.html")));
  app.get(["/comments", "/comments/index.html"], (req, res) => res.sendFile(path.join(root, "comments/index.html")));
}

app.use("/api", (req, res) => res.status(404).json({ ok:false, code:"not_found" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error("Server error", err.code || err.name);
  res.status(status).json({ ok:false, code: status === 500 ? "server_error" : "invalid_request",
    error: status === 500 ? "خطای سرور. دوباره تلاش کنید." : "درخواست نامعتبر است." });
});

const PORT = Number(process.env.PORT || 3210);
const listener = app.listen(PORT, "127.0.0.1", () => {
  console.log("meryclub-api listening on 127.0.0.1:" + listener.address().port);
});
