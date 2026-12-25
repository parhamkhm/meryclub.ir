"use strict";
const session = require("express-session");

// Keep sessions in the private club database. Only admin API requests use this store.
class AdminStore extends session.Store {
  constructor(db) {
    super();
    db.exec("CREATE TABLE IF NOT EXISTS admin_sessions (sid TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)");
    this.read = db.prepare("SELECT data FROM admin_sessions WHERE sid=? AND expires>?");
    this.write = db.prepare("INSERT OR REPLACE INTO admin_sessions(sid,expires,data) VALUES(?,?,?)");
    this.remove = db.prepare("DELETE FROM admin_sessions WHERE sid=?");
    this.expire = db.prepare("DELETE FROM admin_sessions WHERE expires<=?");
    this.expire.run(Date.now());
    this.timer = setInterval(() => {
      try { this.expire.run(Date.now()); }
      catch { console.error("Admin session cleanup failed"); }
    }, 3600000);
    this.timer.unref();
  }

  get(sid, done) {
    let value;
    try {
      const row = this.read.get(sid, Date.now());
      value = row ? JSON.parse(row.data) : null;
    } catch (error) { return done(error); }
    done(null, value);
  }

  set(sid, value, done) {
    try { this.write.run(sid, new Date(value.cookie.expires).getTime(), JSON.stringify(value)); }
    catch (error) { return done(error); }
    done();
  }

  destroy(sid, done) {
    try { this.remove.run(sid); }
    catch (error) { return done(error); }
    done();
  }
}

module.exports = AdminStore;
