(function () {
  "use strict";
  const propertyWords = /현진|부동산|공인중개사|시흥|신천|대야|은행|매화|방산|롯데캐슬|시그니처|센트럴|푸르지오|호반|에피트|아파트|분양권|다세대|빌라|상가|공장|창고|토지|매물|매매|전세|월세|임대|직거래|급매|시세|역세권|역|동/g;
  const sessionGap = 30 * 60 * 1000;
  const dateKey = time => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"}).format(new Date(time));

  function safeKeyword(value) {
    const phrase = String(value ?? "").normalize("NFC").trim().replace(/\s+/g," ");
    if (!phrase || phrase.length > 40 || phrase.replace(propertyWords, "").trim()) return "";
    return phrase;
  }

  function attribution(url, referrer) {
    const query = new URL(url).searchParams;
    let host = "";
    try { host = new URL(referrer).hostname; } catch {}
    const naverSearch = /^(?:[^.]+\.)*search\.naver\.com$/i.test(host);
    const naver = /^(?:[^.]+\.)*naver\.com$/i.test(host);
    const medium = query.get("utm_medium") || "";
    const paid = query.has("n_ad") || query.has("n_ad_group") || query.has("n_media") || query.has("n_campaign_type")
      || (/^naver$/i.test(query.get("utm_source") || "") && /^(cpc|ppc|paidsearch)$/i.test(medium))
      || /(?:^|\|)tr=sa(?:\||$)/.test(query.get("NaPm") || "");
    let term = query.get("n_query") || "";
    if (/%[A-Fa-f0-9]{2}/.test(term)) {
      try { term = decodeURIComponent(term); } catch { term = ""; }
    }
    return {
      source: paid ? "naver-paid" : query.has("n_query") ? "naver-unknown" : naverSearch ? "naver-organic" :
        naver ? "naver-referral" : referrer && new URL(url).hostname !== host ? "other" : "direct",
      keyword: safeKeyword(term)
    };
  }

  // Versioned session IDs remain compatible with the existing Firestore rule.
  // The random daily prefix deduplicates browser visits within one KST day, not across days.
  const dailyPrefix = /^a77e([0-9a-f]{4}-[0-9a-f]{4}-0[0-9a-f]{3}-[0-9a-f]{4})-/;
  function browserDay(day, storage, uuid) {
    try {
      const last = JSON.parse(storage.getItem("realtysh-browser-day-v3"));
      if (last?.day === day && /^[a-f0-9-]{19}$/.test(last.token) && typeof last.repeat === "boolean") return last;
      const legacy = storage.getItem("realtysh-seen-day");
      const repeat = Boolean(last?.day && last.day < day) || (/^\d{4}-\d{2}-\d{2}$/.test(legacy || "") && legacy <= day);
      const token = uuid().slice(4, 23).replace(/^(.{10})./, (_, head) => head + "0");
      const next = { day, token, repeat };
      storage.setItem("realtysh-browser-day-v3", JSON.stringify(next));
      return next;
    } catch { return null; }
  }
  function periodDays(key, mode, today) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key > today) return [];
    const selected = new Date(key + "T00:00:00Z");
    if (!Number.isFinite(+selected) || selected.toISOString().slice(0,10) !== key) return [];
    const start = new Date(selected), end = new Date(selected);
    if (mode === "week") {
      start.setUTCDate(start.getUTCDate() - (start.getUTCDay()+6)%7);
      end.setTime(+start + 6*86400000);
    } else if (mode === "month") {
      start.setUTCDate(1);
      end.setUTCMonth(end.getUTCMonth()+1,0);
    }
    const days = [];
    for (let t=+start; t<=+end; t+=86400000) {
      const d = new Date(t).toISOString().slice(0,10);
      if (d <= today) days.push(d);
    }
    return days;
  }

  function summarize(events) {
    const visits = new Map();
    for (const e of events) {
      if (!e?.session) continue;
      const visit = visits.get(e.session) || {ms:0, contact:{pin:0, detail:0, phone:0, chat:0, messenger:0, chat_top:0, chat_bottom:0, chat_listing:0, chat_created:0}};
      visit.ms = Math.max(visit.ms,e.ms || 0);
      visit.bot ||= e.kind === "bot";
      visit.confirmed ||= e.kind === "interaction";
      visit.ended ||= e.kind === "end";
      if (e.kind === "visit" || e.kind === "bot") visit.entry = e;
      if (Object.hasOwn(visit.contact,e.kind)) visit.contact[e.kind]++;
      visits.set(e.session,visit);
    }
    const result = {confirmed:0, unique:0, repeat:0, suspected:0, unconfirmed:0, short:0, measured:0, elapsed:0,
      pin:0, detail:0, phone:0, chat:0, messenger:0, chat_top:0, chat_bottom:0, chat_listing:0, chat_created:0, consultationVisits:0, sources:{}, keywords:{}};
    const classified = new Map();
    result.engagedMeasured = 0; result.engagedElapsed = 0;
    for (const [session,visit] of visits) {
      if (visit.bot) { result.suspected++; continue; }
      if (visit.confirmed) {
        result.confirmed++;
        if (visit.contact.phone || visit.contact.messenger) result.consultationVisits++;
        if (visit.entry) result[visit.entry.repeat ? "repeat" : "unique"]++;
        if (visit.ended || visit.ms > 0) { result.engagedMeasured++; result.engagedElapsed += visit.ms; }
        const token = dailyPrefix.exec(session)?.[1];
        if (token && visit.entry?.dateKey && typeof visit.entry.repeat === "boolean") {
          const key = visit.entry.dateKey + "/" + token;
          const previous = classified.get(key);
          classified.set(key, previous === undefined || previous === visit.entry.repeat ? visit.entry.repeat : null);
        }
      } else result.unconfirmed++;
      if (visit.ended) {
        result.measured++;
        result.elapsed += visit.ms;
        if (visit.ms <= 5000) result.short++;
      }
      for (const [key,count] of Object.entries(visit.contact)) result[key] += count;
      if (visit.entry?.source) {
        const source = visit.entry.source;
        result.sources[source] = (result.sources[source] || 0)+1;
        if (visit.entry.keyword) {
          const term = visit.entry.keyword;
          result.keywords[term] = (result.keywords[term] || 0)+1;
        }
      }
    }
    result.newBrowsers = [...classified.values()].filter(v => v === false).length;
    result.returningBrowsers = [...classified.values()].filter(v => v === true).length;
    result.classified = result.newBrowsers + result.returningBrowsers;
    result.browserVisits = classified.size;
    return result;
  }

  function suspected() {
    return navigator.webdriver || /bot|crawler|spider|slurp|preview|kakaotalk-scrap|yeti/i.test(navigator.userAgent);
  }
  let active;
  function start(db, enabled) {
    if (active || !enabled() || !globalThis.crypto?.randomUUID || suspected()) return;
    const now = Date.now();
    const day = dateKey(now);
    const sessionKey = "realtysh-analytics-session";
    let prior = null;
    try {
      prior = JSON.parse(sessionStorage.getItem(sessionKey));
      localStorage.removeItem("hyunjin-anon-visitor-id");
    } catch {}
    if (prior?.day !== day || now-prior.last >= sessionGap) prior = null;
    let browser;
    try { browser = browserDay(day, localStorage, () => crypto.randomUUID()); } catch {}
    const randomId = crypto.randomUUID();
    const id = prior?.id || (browser ? "a77e" + browser.token + "-" + randomId.slice(24) : randomId);
    const baseMs = prior?.ms || 0;
    let foregroundMs = 0;
    let visibleSince = document.hidden ? null : performance.now();
    let confirmed = Boolean(prior?.confirmed);
    const elapsed = () => Math.min(86400000, Math.round(baseMs+foregroundMs+
      (visibleSince === null ? 0 : performance.now()-visibleSince)));
    function remember() {
      try { sessionStorage.setItem(sessionKey,JSON.stringify({id,day,ms:elapsed(),last:Date.now(),confirmed})); } catch {}
    }
    function send(kind, extra = {}) {
      if (!enabled()) return;
      const projectId = window.REALTYSH_FIREBASE_CONFIG?.projectId;
      if (kind === "end" && projectId && /^[a-z0-9-]+$/.test(projectId)) {
        const root = `projects/${projectId}/databases/(default)/documents`;
        const write = {update:{name:`${root}/visitMetrics/${crypto.randomUUID()}`,fields:{
          dateKey:{stringValue:day},session:{stringValue:id},kind:{stringValue:kind},
          ms:{integerValue:String(elapsed())}
        }},currentDocument:{exists:false},updateTransforms:[{fieldPath:"createdAt",setToServerValue:"REQUEST_TIME"}]};
        fetch(`https://firestore.googleapis.com/v1/${root}:commit`,{method:"POST",
          headers:{"Content-Type":"application/json"},body:JSON.stringify({writes:[write]}),keepalive:true}).catch(() => {});
        return;
      }
      const payload = {dateKey:day,session:id,kind,ms:elapsed(),...extra,createdAt:firebase.firestore.FieldValue.serverTimestamp()};
      db.collection("visitMetrics").add(payload).catch(() => {});
    }
    let repeat = false;
    if (!prior) {
      try {
        repeat = localStorage.getItem("realtysh-seen-day") === day;
        localStorage.setItem("realtysh-seen-day",day);
      } catch {}
    }
    if (browser) repeat = browser.repeat;
    active = {send};
    if (!prior) send("visit",{...attribution(location.href,document.referrer),repeat});
    remember();

    function interact(event) {
      if (!event.isTrusted || confirmed || !enabled()) return;
      confirmed = true;
      send("interaction");
      remember();
    }
    document.addEventListener("pointerdown",interact,true);
    document.addEventListener("keydown",interact,true);
    document.addEventListener("click",event => {
      if (!event.isTrusted) return;
      interact(event);
      if (event.target.closest?.('a[href^="tel:"]')) send("phone");
      const placement = event.target.closest?.("[data-consult-chat]")?.dataset.consultChat;
      if (["top", "bottom", "listing"].includes(placement)) send("chat_" + placement);
      if (event.target.closest?.("[data-map-group-kind]")) send("pin");
      if (!placement && event.target.closest?.(".hyunjin-card-call")) send("chat");
    },true);
    document.addEventListener("visibilitychange",() => {
      if (document.hidden && visibleSince !== null) {
        foregroundMs += performance.now()-visibleSince;
        visibleSince = null;
        remember();
        send("end");
      } else if (!document.hidden && visibleSince === null) {
        visibleSince = performance.now();
      }
    });
    window.addEventListener("pagehide",() => {
      remember();
      if (!document.hidden) send("end");
    });
    window.setInterval(() => {
      if (!document.hidden) { remember(); send("checkpoint"); }
    },30000);

  }
  const api = {chatCreated:() => active?.send("chat_created"),messenger:() => active?.send("messenger"),safeKeyword,attribution,summarize,periodDays,browserDay,start,suspected,detail:() => active?.send("detail")};
  if (typeof module === "object") module.exports = api;
  else window.realtyshAnalytics = api;
})();
