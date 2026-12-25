(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const fa = n => Number(n).toLocaleString("fa-IR");
  const date = (s, time = false) => {
    const value = s && s.includes(" ") ? s.replace(" ", "T") + "Z" : s;
    return new Date(value).toLocaleDateString("fa-IR", {
      timeZone:"Asia/Tehran", year:"numeric", month:"short", day:"numeric",
      ...(time ? {hour:"2-digit",minute:"2-digit"} : {})
    });
  };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const icons = {
    grid:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    people:"M15 21v-2a6 6 0 0 0-12 0v2 M9 3a4 4 0 1 0 .01 0 M16 4a4 4 0 0 1 0 7 M17 14q5 1 5 7",
    chat:"M3 4h18v13H9l-6 4z M8 9h8 M8 13h5",
    cup:"M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z M17 9h2a3 3 0 0 1 0 6h-2 M7 3v2 M12 3v2",
    gift:"M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8Q3 8 6 4Q9 1 12 8Q15 1 18 4Q21 8 12 8",
    refresh:"M20 6v5h-5 M20 11a8 8 0 1 0-1 6",
    exit:"M10 3H4v18h6 M9 12h12l-5-5 M21 12l-5 5",
    external:"M11 4H4v16h16v-7 M14 3h7v7 M21 3 11 13",
    check:"M12 2a10 10 0 1 0 .01 0 M7 12l3 3 7-7"
  };
  all("[data-icon]").forEach(el => el.insertAdjacentHTML("afterbegin",
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="'+icons[el.dataset.icon]+'"/></svg>'));

  let timeout, view = "home", days = [], settingsDirty = false;
  const drafts = new Set();
  function notice(text, error = false) {
    clearTimeout(timeout);
    $("notice").textContent = text;
    $("notice").classList.toggle("error",error);
    $("notice").hidden = false;
    timeout = setTimeout(() => $("notice").hidden = true, error ? 6500 : 3000);
  }
  function ask(question,detail,action) {
    $("question").textContent = question;
    $("detail").textContent = detail;
    $("accept").textContent = action;
    const dialog = $("confirm");
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise(resolve => dialog.onclose = () => resolve(dialog.returnValue === "yes"));
  }
  async function api(path, method = "GET", payload) {
    let response, data;
    try {
      response = await fetch("/api/admin/"+path, {
        method, cache:"no-store", headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload)
      });
      data = await response.json();
    } catch { throw Error("ارتباط با سرور برقرار نشد. دوباره تلاش کنید."); }
    if (response.status === 401 && path !== "login") {
      $("dash").hidden = true;
      $("login").hidden = false;
      $("confirm").close();
      throw Error("نشست پایان یافت. دوباره وارد شوید.");
    }
    if (!response.ok || !data.ok) throw Error(data.error || "درخواست انجام نشد.");
    return data;
  }
  async function run(task,button) {
    if (button) button.disabled = true;
    try { await task(); } catch(e) { notice(e.message,true); }
    finally { if (button) button.disabled = false; }
  }
  function enter() {
    $("login").hidden = true;
    $("dash").hidden = false;
    $("date").textContent = date(new Date().toISOString());
    const requested = location.hash.slice(1);
    navigate(all("[data-view]").some(b => b.dataset.view === requested) ? requested : "home");
  }
  $("loginForm").onsubmit = e => {
    e.preventDefault();
    run(async () => {
      await api("login","POST",{username:$("username").value,password:$("password").value});
      $("password").value = "";
      drafts.clear(); settingsDirty = false;
      location.reload();
    },e.submitter);
  };
  const dirty = () => drafts.size || settingsDirty;
  window.addEventListener("beforeunload",e => {
    if (dirty()) { e.preventDefault(); e.returnValue = ""; }
  });
  async function discard() {
    return !dirty() || await ask("تغییرات ذخیره نشده‌اند","با ادامه، ویرایش‌های ذخیره‌نشده از دست می‌روند.","ادامه");
  }
  $("logout").onclick = () => run(async () => {
    if (!(await discard())) return;
    await api("logout","POST");
    drafts.clear(); settingsDirty = false;
    location.reload();
  },$("logout"));
  $("refresh").onclick = async () => {
    if (await discard()) { drafts.clear(); settingsDirty = false; location.reload(); }
  };
  function navigate(next) {
    view = next;
    history.replaceState(null,"","#"+next);
    all("[data-view]").forEach(b => {
      const current = b.dataset.view === next;
      b.classList.toggle("active", current);
      $(b.dataset.view).hidden = !current;
      if (current) {
        $("title").textContent = b.childNodes[1].textContent.trim();
        b.setAttribute("aria-current","page");
      } else b.removeAttribute("aria-current");
    });
    window.scrollTo(0,0);
    run(summary);
    if (view === "home") { run(settings); run(latest); }
    if (view === "members") run(() => members(1));
    if (view === "reviews") run(() => reviews(1));
    if (view === "prices" && !$("pricesList").children.length) run(loadPrices);
    if (view === "settings") { run(settings); run(audit); }
  }
  all("[data-view],[data-go]").forEach(b => b.onclick = () => {
    if (b.dataset.go === "members") {
      $("filter").value = b.dataset.filter || "";
      $("searchBox").value = "";
      $("order").value = "new";
    }
    if (b.dataset.go === "reviews") { $("status").value = "pending"; $("reviewSearch").value = ""; }
    navigate(b.dataset.view || b.dataset.go);
  });

  async function summary() {
    const s = await api("summary");
    $("totalMembers").textContent = fa(s.members);
    for (const id of ["active","used"]) $(id).textContent = fa(s[id]);
    $("pending").textContent = $("waiting").textContent = fa(s.pending);
    $("pending").hidden = !s.pending;
    days = s.days;
    chart();
  }
  function chart() {
    const data = days.slice(-Number($("range").value));
    const max = Math.max(1,...data.map(d => d.total));
    $("chartSummary").textContent = fa(data.reduce((sum,d) => sum+d.total,0))+" عضو در این بازه";
    $("chart").classList.toggle("dense",data.length > 7);
    $("chart").replaceChildren();
    data.forEach((d,i) => {
      const bar = document.createElement("div");
      bar.className = "bar";
      bar.style.height = (d.total / max * 84)+"%";
      bar.title = date(d.day)+"، "+fa(d.total)+" عضو";
      bar.setAttribute("role","img");
      bar.setAttribute("aria-label",bar.title);
      const label = new Date(d.day).toLocaleDateString("fa-IR",{timeZone:"Asia/Tehran",month:"numeric",day:"numeric"});
      bar.innerHTML = "<b>"+fa(d.total)+"</b><small>"+(i % Math.ceil(data.length/7) ? "" : label)+"</small>";
      $("chart").append(bar);
    });
  }
  $("range").onchange = chart;
  function pager(id,data,load) {
    const el = $(id);
    el.innerHTML = '<button>قبلی</button><span>'+fa(data.total)+' مورد · صفحه '+fa(data.page)+' از '+fa(data.pages)+'</span><button>بعدی</button>';
    [el.firstChild,el.lastChild].forEach((b,i) => {
      b.disabled = i ? data.page >= data.pages : data.page <= 1;
      b.onclick = () => run(async () => { await load(data.page+(i?1:-1)); window.scrollTo(0,0); });
    });
  }
  function filters(ids,load) {
    let timer;
    ids.forEach(id => $(id).oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => run(() => load(1)),200);
    });
  }
  function memberTable(id,rows) {
    const el = $(id);
    if (!rows.length) { el.innerHTML = "<p>عضوی پیدا نشد.</p>"; return; }
    el.innerHTML = "<table><thead><tr><th>نام عضو</th><th>موبایل</th><th>تاریخ عضویت</th><th>وضعیت جایزه</th><th>عملیات</th></tr></thead><tbody>"+
      rows.map((m,i) => {
        const r = m.rewards[0];
        const live = r && !r.redeemed_at && new Date(r.expires_at) >= new Date();
        const badge = !r ? "—" : r.redeemed_at ? '<span class="badge">استفاده‌شده</span>' :
          live ? '<span class="badge live">فعال</span>' : '<span class="badge expired">منقضی</span>';
        return '<tr><td>'+esc(m.name)+'</td><td dir="ltr">'+esc(m.phone)+'</td><td>'+date(m.created_at)+'</td><td>'+badge+
          (live ? '<small>'+esc(r.description)+' · تا '+date(r.expires_at)+'</small>' : '')+
          '</td><td>'+(live ? '<button data-redeem="'+i+'">ثبت استفاده</button>' : '')+'</td></tr>';
      }).join("")+"</tbody></table>";
    el.querySelectorAll("[data-redeem]").forEach(b => b.onclick = () => run(async () => {
      const m = rows[b.dataset.redeem], r = m.rewards[0];
      if (!await ask("ثبت استفاده از جایزه؟",m.name+" · "+m.phone+" — "+r.description,"ثبت استفاده")) return;
      await api("rewards/"+r.id+"/redeem","POST");
      notice("استفاده از جایزه ثبت شد.");
      await Promise.all([summary(),latest(),members(memberPage)]);
    },b));
  }
  let memberPage = 1, memberRequest = 0, reviewRequest = 0;
  async function latest() {
    memberTable("latest",(await api("members?page=1")).members.slice(0,5));
  }
  async function members(page) {
    const request = ++memberRequest;
    const data = await api("members?"+new URLSearchParams({page,q:$("searchBox").value,reward:$("filter").value,order:$("order").value}));
    if (request !== memberRequest) return;
    memberPage = data.page;
    memberTable("memberRows",data.members);
    pager("memberPager",data,members);
  }
  filters(["searchBox","filter","order"],members);
  async function reviews(page) {
    const request = ++reviewRequest;
    const status = $("status").value;
    const data = await api("reviews?"+new URLSearchParams({page,status,q:$("reviewSearch").value}));
    if (request !== reviewRequest) return;
    const list = $("reviewRows");
    list.innerHTML = data.reviews.map((r,i) =>
      '<div class="review"><div class="row"><strong>'+esc(r.display_name)+'</strong><span dir="ltr">'+esc(r.phone)+'</span><small>'+date(r.created_at,true)+' · ♥ '+fa(r.reaction_count)+'</small></div>'+
      '<small>'+esc(r.item_tag)+'</small><p dir="auto">'+esc(r.body)+'</p><div class="actions" data-index="'+i+'">'+
      (status !== "approved" ? '<button class="primary" data-op="approve">تأیید و انتشار</button>' : '')+
      (status !== "rejected" ? '<button data-op="reject">رد نظر</button>' : '')+
      '<button class="danger" data-op="delete">حذف</button></div></div>'
    ).join("") || "<p>نظری برای نمایش نیست.</p>";
    list.querySelectorAll("[data-op]").forEach(b => b.onclick = () => run(async () => {
      const r = data.reviews[b.parentElement.dataset.index];
      if (b.dataset.op === "delete" && !await ask("حذف دائمی نظر؟",r.display_name+" — "+r.body,"حذف")) return;
      await api("reviews/"+r.id+"/"+b.dataset.op,"POST");
      notice("تغییر ثبت شد.");
      await Promise.all([reviews(data.page),summary()]);
    },b));
    pager("reviewPager",data,reviews);
  }
  filters(["status","reviewSearch"],reviews);

  async function settings() {
    const data = await api("settings");
    const values = Object.fromEntries(data.settings.map(s => [s.key,s.value]));
    const text = values.welcome_reward_description, days = values.welcome_reward_valid_days;
    $("rewardText").textContent = text;
    $("validity").textContent = fa(days)+" روز اعتبار از زمان عضویت";
    if (!settingsDirty) { $("rewardDesc").value = text; $("rewardDays").value = days; }
  }
  async function audit() {
    const data = await api("settings/audit");
    $("audit").innerHTML = data.audit.map(a => '<div><small>'+date(a.changed_at,true)+'</small><br>'+
      (a.key === "welcome_reward_description" ? "شرح جایزه" : "روزهای اعتبار")+" از «"+esc(a.old_value)+"» به «"+esc(a.new_value)+"» تغییر کرد.</div>"
    ).join("") || "<p>هنوز تغییری ثبت نشده است.</p>";
  }
  $("settingsForm").oninput = () => settingsDirty = true;
  $("settingsForm").onsubmit = e => {
    e.preventDefault();
    run(async () => {
      const description = $("rewardDesc").value, validDays = Number($("rewardDays").value);
      await api("settings","POST",{description,validDays});
      settingsDirty = description !== $("rewardDesc").value || validDays !== Number($("rewardDays").value);
      notice("جایزه برای اعضای جدید ذخیره شد.");
      await Promise.all([settings(),audit()]);
    },e.submitter);
  };
  // ---- menu prices ----
  function menuItemKey(categoryId, item) {
    var slug = String(item.en || "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return categoryId + ":" + slug;
  }

  function priceMode(price) {
    if (price === null) return "soon";
    if (price === "variable") return "variable";
    return Array.isArray(price) ? "two" : "single";
  }

  function priceLabel(mode) {
    return { single: "یک قیمت", two: "دو قیمت", soon: "به‌زودی", variable: "وابسته به سفارش" }[mode];
  }

  function createPriceField(label, className) {
    var wrap = document.createElement("div");
    wrap.className = "price-field " + className;
    var fieldLabel = document.createElement("label");
    fieldLabel.textContent = label;
    var input = document.createElement("input");
    input.type = "text";
    input.setAttribute("aria-label",label);
    input.min = "0";
    input.max = "1000000";
    input.step = "1";
    input.inputMode = "numeric";
    wrap.appendChild(fieldLabel);
    wrap.appendChild(input);
    return wrap;
  }

  function syncPriceFields(row) {
    var mode = row.querySelector("[data-price-mode]").value;
    var primary = row.querySelector(".price-primary");
    var secondary = row.querySelector(".price-secondary");
    primary.classList.toggle("hidden", mode === "soon" || mode === "variable");
    secondary.classList.toggle("hidden", mode !== "two");
  }

  function showPriceMessage(row, ok, message) {
    var msg = row.querySelector(".price-msg");
    msg.className = "price-msg " + (ok ? "success" : "error");
    msg.textContent = message;
  }

  function readPrice(row) {
    var mode = row.querySelector("[data-price-mode]").value;
    if (mode === "soon") return { price: null };
    if (mode === "variable") return { price: "variable" };

    var first = amount(row.querySelector(".price-primary input").value);
    var second = amount(row.querySelector(".price-secondary input").value);
    if (!Number.isInteger(first) || first < 0 || first > 1000000) return { error: "قیمت اول را به‌صورت عدد صحیح وارد کنید." };
    if (mode === "two") {
      if (!Number.isInteger(second) || second < 0 || second > 1000000) return { error: "قیمت دوم را به‌صورت عدد صحیح وارد کنید." };
      return { price: [first, second] };
    }
    return { price: first };
  }

  function createPriceRow(category, item, override) {
    var key = menuItemKey(category.id, item);
    var price = override === undefined ? item.price : override;
    var mode = priceMode(price);
    var row = document.createElement("div");
    row.className = "price-row";

    var name = document.createElement("div");
    name.className = "price-name";
    name.textContent = item.fa;
    if (item.img) {
      var photo = document.createElement("img");
      photo.src = "/assets/img/menu/" + item.img + ".webp";
      photo.alt = "";
      photo.width = photo.height = 44;
      photo.loading = "lazy";
      name.prepend(photo);
    }
    var englishName = document.createElement("small");
    englishName.dir = "ltr";
    englishName.textContent = item.en;
    name.appendChild(englishName);

    var modeField = document.createElement("div");
    modeField.className = "price-field";
    var modeLabel = document.createElement("label");
    modeLabel.textContent = "وضعیت";
    var select = document.createElement("select");
    select.setAttribute("data-price-mode", "");
    select.setAttribute("aria-label","وضعیت قیمت "+item.fa);
    ["single", "two", "soon", "variable"].forEach(function (value) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = priceLabel(value);
      option.selected = value === mode;
      select.appendChild(option);
    });
    modeField.appendChild(modeLabel);
    modeField.appendChild(select);

    var firstField = createPriceField("قیمت اول", "price-primary");
    var secondField = createPriceField("قیمت دوم", "price-secondary");
    firstField.querySelector("input").value = Array.isArray(price) ? price[0] : (typeof price === "number" ? price : "");
    secondField.querySelector("input").value = Array.isArray(price) ? price[1] : "";

    var save = document.createElement("button");
    save.type = "button";
    save.className = "btn-primary";
    save.textContent = "ذخیره";
    var reset = document.createElement("button");
    reset.type = "button";
    reset.className = "btn-outline";
    reset.textContent = "بازگردانی";
    reset.disabled = override === undefined;

    var message = document.createElement("p");
    message.className = "price-msg hidden";
    row.appendChild(name);
    row.appendChild(modeField);
    row.appendChild(firstField);
    row.appendChild(secondField);
    row.appendChild(save);
    row.appendChild(reset);
    row.appendChild(message);
    syncPriceFields(row);

    row.dataset.category = category.id;
    row.dataset.search = normalize(item.fa+" "+item.en);
    row.classList.toggle("custom",override !== undefined);
    save.disabled = true;
    const inputs = row.querySelectorAll("input");
    inputs.forEach(input => input.setAttribute("aria-label",input.getAttribute("aria-label")+" "+item.fa));
    function update() {
      syncPriceFields(row);
      const result = readPrice(row);
      const changed = !!result.error || JSON.stringify(result.price) !== JSON.stringify(price);
      if (changed) drafts.add(row); else drafts.delete(row);
      row.classList.toggle("dirty",changed);
      save.disabled = !changed;
      message.className = "price-msg hidden";
      if (changed && result.error) showPriceMessage(row,false,result.error);
      else if (changed && typeof result.price === "number") {
        showPriceMessage(row,true,fa(result.price*1000)+" تومان");
      }
      updateTotal();
    }
    row.oninput = update;
    row.change = () => ({
      itemKey:key, price:readPrice(row).price,
      previous:row.classList.contains("custom") ? price : "default"
    });
    row.saved = function (restore, nextPrice) {
      price = restore ? item.price : nextPrice;
      row.classList.toggle("custom",!restore);
      select.value = priceMode(price);
      inputs[0].value = Array.isArray(price) ? price[0] : typeof price === "number" ? price : "";
      inputs[1].value = Array.isArray(price) ? price[1] : "";
      reset.disabled = restore;
      update();
      showPriceMessage(row,true,restore ? "قیمت پایه بازگردانده شد." : "قیمت ذخیره شد.");
    };
    save.onclick = () => commitRows([row]);
    reset.onclick = async () => {
      if (await ask("بازگردانی قیمت پایه؟",item.fa+" — قیمت سفارشی این محصول حذف می‌شود.","بازگردانی")) {
        await commitRows([row],true);
      }
    };
    return row;
  }

  let saving = false;
  function normalize(value) {
    return value.toLowerCase().replace(/ك/g,"ک").replace(/ي/g,"ی").replace(/[\s‌-]/g,"");
  }
  function amount(value) {
    const n = value.trim().replace(/[۰-۹٠-٩]/g,d => String(d.charCodeAt(0) & 15));
    return /^[0-9]+$/.test(n) ? Number(n) : NaN;
  }
  function updateTotal() {
    $("saveAll").disabled = saving || !drafts.size;
    $("saveAll").textContent = saving ? "در حال ذخیره…" : "ذخیره تغییرات"+(drafts.size ? " ("+fa(drafts.size)+")" : "");
  }
  async function commitRows(rows,restore = false) {
    if (saving) return;
    if (!restore && rows.some(row => readPrice(row).error)) {
      notice("ابتدا قیمت‌های نامعتبر را اصلاح کنید.",true);
      return;
    }
    saving = true;
    $("pricesList").inert = true;
    updateTotal();
    const changes = rows.map(row => row.change());
    try {
      if (restore) {
        await api("menu-prices/"+encodeURIComponent(changes[0].itemKey),"DELETE",{previous:changes[0].previous});
      } else {
        await api("menu-prices","POST",{changes});
      }
      rows.forEach((row,i) => row.saved(restore, changes[i].price));
      filterPrices();
      notice(fa(rows.length)+" تغییر ثبت شد.");
    } catch (e) {
      notice(e.message,true);
    } finally { saving = false; $("pricesList").inert = false; updateTotal(); }
  }
  $("saveAll").onclick = async () => {
    const rows = Array.from(drafts);
    if (await ask("ذخیره همه تغییرات؟",fa(rows.length)+" محصول، شامل موارد خارج از فیلتر فعلی، در سایت تغییر می‌کند.","ذخیره همه")) {
      await commitRows(rows);
    }
  };
  function filterPrices() {
    const q = normalize($("priceSearch").value), cat = $("category").value, filter = $("priceFilter").value;
    let count = 0;
    all(".price-row").forEach(row => {
      row.hidden = !row.dataset.search.includes(q) || (cat && cat !== row.dataset.category) || (filter && !row.classList.contains(filter));
      if (!row.hidden) count++;
    });
    all(".price-category").forEach(h => h.hidden = !h.parentElement.querySelector(".price-row:not([hidden])"));
    $("noPrices").hidden = count !== 0;
  }
  ["priceSearch","category","priceFilter"].forEach(id => $(id).oninput = filterPrices);
  async function loadPrices() {
    const data = await api("menu-prices");
    if ($("pricesList").children.length) return;
    const overrides = new Map(data.overrides.map(o => [o.itemKey,o.price]));
    MERY_MENU.forEach(category => {
      $("category").add(new Option(category.name.fa,category.id));
      const group = document.createElement("div");
      const heading = document.createElement("h3");
      heading.className = "price-category";
      heading.textContent = category.name.fa;
      group.append(heading);
      category.items.forEach(item => group.append(createPriceRow(category,item,overrides.get(menuItemKey(category.id,item)))));
      $("pricesList").append(group);
    });
    filterPrices();
  }

  // A restored tab must re-check the session before displaying customer data.
  window.addEventListener("pageshow",event => {
    if (event.persisted) { $("dash").hidden = true; location.reload(); }
  });
  document.addEventListener("visibilitychange",() => {
    if (document.hidden || $("dash").hidden) return;
    run(async () => {
      const session = await api("session");
      if (!session.isAdmin) {
        $("dash").hidden = true;
        $("login").hidden = false;
        $("confirm").close();
      }
    });
  });
  api("session").then(s => {
    if (s.isAdmin) enter();
    else $("login").hidden = false;
  }).catch(e => { $("login").hidden = false; notice(e.message,true); });
})();
