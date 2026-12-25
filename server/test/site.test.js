"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");

const temp = fs.mkdtempSync(path.join(__dirname, "fixture-"));
const config = path.join(temp,"config.json");
const database = path.join(temp,"club.db");
const credentials = { username:"fixture", password:randomBytes(20).toString("hex") };
let server, origin, cookie, db;

before(async () => {
  fs.writeFileSync(config,JSON.stringify({
    adminUser:credentials.username, adminPassHash:bcrypt.hashSync(credentials.password,5),
    sessionSecret:randomBytes(32).toString("hex")
  }));
  server = spawn(process.execPath, [path.join(__dirname,"../dev-server.js")], {
    env:{ ...process.env, PORT:"0", MERY_DB_PATH:database, MERY_CONFIG_PATH:config,
      MERY_SERVE_ROOT:path.resolve(__dirname,"../..") }, stdio:["ignore","pipe","inherit"]
  });
  const [message] = await Promise.race([
    once(server.stdout,"data"),
    once(server,"exit").then(() => { throw Error("Server failed to start"); })
  ]);
  origin = "http://" + message.toString().match(/127\.0\.0\.1:\d+/)[0];
  db = new DatabaseSync(database);
  const login = await request("/api/admin/login",credentials);
  assert.equal(login.status,200);
  cookie = login.headers.get("set-cookie").split(";")[0];
});

after(async () => {
  db?.close();
  if (server && server.exitCode === null) {
    const exited = once(server,"exit");
    server.kill();
    await exited;
  }
  fs.rmSync(temp,{recursive:true,force:true});
});

function request(route,body,session="",method=body===undefined?"GET":"POST",source=origin) {
  return fetch(origin+route,{method,headers:{"Content-Type":"application/json",Origin:source,Cookie:session},
    body:JSON.stringify(body)});
}
async function json(route,body,session=cookie,method) {
  const response = await request(route,body,session,method);
  assert.equal(response.status,200,route);
  return response.json();
}

test("local public pages and admin shell use the public folders only",async () => {
  for (const route of ["/","/comments","/club-admin/","/club-admin/admin.css","/assets/js/app.js"]) {
    const res = await request(route);
    assert.equal(res.status,200,route);
    assert.match(res.headers.get("content-security-policy"),/frame-ancestors 'none'/);
    await res.arrayBuffer();
  }
  for (const route of ["/package.json","/server/package.json","/README.md"]) {
    assert.equal((await request(route)).status,404);
  }
});

test("admin reads require a session and writes require the configured origin",async () => {
  for (const name of ["members","summary","reviews","menu-prices","settings","settings/audit"]) {
    const route = "/api/admin/"+name;
    assert.equal((await request(route)).status,401);
    const res = await request(route,undefined,cookie);
    assert.equal(res.status,200);
    assert.equal(res.headers.get("cache-control"),"no-store");
  }
  assert.equal((await request("/api/admin/settings",{},cookie,"POST","https://example.org")).status,403);
});

test("session cookies are scoped and expire, logout revokes the session",async () => {
  const signIn = async () => {
    const res = await request("/api/admin/login",credentials);
    const header = res.headers.get("set-cookie");
    assert.match(header,/HttpOnly/);
    assert.match(header,/SameSite=Strict/);
    assert.match(header,/Path=\/api\/admin/);
    return header.split(";")[0];
  };
  const old = await signIn();
  assert.equal((await json("/api/admin/session",undefined,old)).isAdmin,true);
  await json("/api/admin/logout",{},old);
  assert.equal((await json("/api/admin/session",undefined,old)).isAdmin,false);
  const expired = await signIn();
  const id = decodeURIComponent(expired.split("=")[1]).slice(2).split(".")[0];
  assert.equal(db.prepare("UPDATE admin_sessions SET expires=0 WHERE sid=?").run(id).changes,1);
  assert.equal((await json("/api/admin/session",undefined,expired)).isAdmin,false);
});

test("club signup, Persian phone lookup, duplicate handling and single redemption",async () => {
  const join = {name:"عضو تست",phone:"۰۹۱۲۳۴۵۶۷۸۹",formLoadedAt:Date.now()-4000};
  assert.equal((await request("/api/club/join",{...join,name:[]})).status,400);
  const created = await json("/api/club/join",join,"");
  assert.ok(created.reward.expiresAt);
  assert.equal((await request("/api/club/join",{...join,phone:"+989123456789"})).status,409);
  const members = await json("/api/admin/members?page=1&q="+encodeURIComponent("۰۹۱۲"));
  assert.equal(members.total,1);
  const id = members.members[0].rewards[0].id;
  const redeem = "/api/admin/rewards/"+id+"/redeem";
  await json(redeem,{});
  assert.equal((await request(redeem,{},cookie)).status,409);
  assert.equal((await json("/api/admin/summary")).used,1);
});

test("moderation controls public visibility, private fields stay private and repeat likes count once",async () => {
  const phone="09000000001";
  db.prepare("INSERT INTO members(name,phone) VALUES(?,?)").run("Test",phone);
  const verify = await json("/api/reviews/verify-phone",{phone},"");
  assert.deepEqual(verify,{ok:true});
  await json("/api/reviews",{phone,displayName:"Test",body:"A sample review.",formLoadedAt:Date.now()-3000},"");
  assert.equal((await json("/api/reviews",undefined,"")).reviews.length,0);
  const id = (await json("/api/admin/reviews")).reviews[0].id;
  const base="/api/admin/reviews/"+id;
  await json(base+"/approve",{});
  for (const endpoint of ["/api/reviews","/api/reviews/top8"]) {
    const [review] = (await json(endpoint,undefined,"")).reviews;
    assert.equal(review.id,id);
    assert.equal(review.phone,undefined);
  }
  for (let i=0;i<2;i++) {
    const reaction = await json("/api/reviews/"+id+"/react",{fingerprint:"test-browser"},"");
    assert.equal(reaction.reactionCount,1);
  }
  await json(base+"/reject",{});
  assert.equal((await json("/api/reviews/top8",undefined,"")).reviews.length,0);
  await json(base+"/delete",{});
  assert.equal(db.prepare("SELECT count(*) n FROM reactions").get().n,0);
});

test("invalid or conflicting prices cancel the entire batch",async () => {
  const path="/api/admin/menu-prices";
  const first={itemKey:"warm-coffee:latte",price:300,previous:"default"};
  const second={itemKey:"warm-coffee:mocha",price:[300,320],previous:"default"};
  await json(path,{changes:[first]});
  for (const [price,expected] of [[-1,400],[320,409]]) {
    assert.equal((await request(path,{changes:[second,{...first,price}]},cookie)).status,expected);
    assert.deepEqual((await json("/api/menu-prices",undefined,"")).overrides,[{itemKey:first.itemKey,price:300}]);
  }
  await json(path,{changes:[{...first,previous:300,price:null},second]});
  assert.equal((await json("/api/menu-prices",undefined,"")).overrides.length,2);
  await json(path+"/"+encodeURIComponent(first.itemKey),{previous:null},cookie,"DELETE");
});

test("reward settings are validated and audited",async () => {
  const route="/api/admin/settings";
  assert.equal((await request(route,{description:"New",validDays:0},cookie)).status,400);
  await json(route,{description:"New",validDays:10});
  assert.equal((await json(route+"/audit")).audit.length,2);
});

test("older approved reviews remain accessible and ties have stable ordering",async () => {
  const add = db.prepare("INSERT INTO reviews(phone,display_name,body,status) VALUES('09000000002','Test',?,'approved')");
  db.exec("BEGIN");
  for (let i=0;i<501;i++) add.run("Fixture "+i);
  db.exec("COMMIT");
  const first = await json("/api/reviews?page=1",undefined,"");
  const last = await json("/api/reviews?page=26",undefined,"");
  assert.equal(first.reviews.length,20);
  assert.equal(last.pages,26);
  assert.equal(last.reviews[0].body,"Fixture 0");
});

test("admin pagination includes older members and supports reward filters",async () => {
  const insert = db.prepare("INSERT INTO members(name,phone) VALUES('Fixture',?)");
  db.exec("BEGIN");
  for (let i=0;i<501;i++) insert.run("fixture-"+i);
  db.exec("COMMIT");
  const last = await json("/api/admin/members?page=26");
  assert.ok(last.members.length > 0);
  assert.ok(last.total >= 501);
  assert.ok((await json("/api/admin/members?page=1&reward=used")).members.every(m => m.rewards[0].redeemed_at));
});
