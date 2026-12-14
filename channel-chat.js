/* 현진부동산 채널톡: 공개 Plugin Key만 사용, Access Secret 사용 금지 */
(function(){
  var w=window;
  if(w.ChannelIO)return;
  var ch=function(){ch.c(arguments);};
  ch.q=[];ch.c=function(args){ch.q.push(args);};
  w.ChannelIO=ch;
  function load(){if(document.getElementById('hyunjin-channel-sdk'))return;
    var s=document.createElement('script');s.id='hyunjin-channel-sdk';s.async=true;
    s.src='https://cdn.channel.io/plugin/ch-plugin-web.js';
    document.head.appendChild(s);
  }
  if(document.readyState==='complete')load();else w.addEventListener('load',load,{once:true});
  w.realtyshChannelStatus = "loading";
  ch('boot',{'hideChannelButtonOnBoot':true,'pluginKey':'e87d2abb-a5aa-4546-aec0-9cd34c417709'}, function(error){
    w.realtyshChannelStatus = error ? "unavailable" : "ready";
    if(!error)w.ChannelIO("hidePopup");
    w.dispatchEvent(new Event("realtysh:channel-status"));
  });
})();


(function () {
  "use strict";
  const header = document.querySelector(".site-header");
  if (!header || !window.ChannelIO) return;
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("consultation.css?v=20261212-detail", document.currentScript.src);
  document.head.append(stylesheet);

  const questions = [
    "아직 거래 가능한 매물인가요?",
    "가격 협의가 가능한가요?",
    "방문 상담을 예약하고 싶어요.",
    "다른 추천 매물도 보고 싶어요."
  ];
  function button(text, className, action) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = className;
    item.textContent = text;
    item.addEventListener("click", action);
    return item;
  }
  const dialog = document.createElement("dialog");
  dialog.className = "consult-dialog";
  dialog.setAttribute("aria-label", "간편 채팅 문의");
  const label = document.createElement("h2");
  label.textContent = "어떤 상담이 필요하세요?";
  dialog.append(label);
  let listing = "";

  let context = "";
  let pendingDraft;
  let openTimer;
  const fallback = document.createElement("div");
  fallback.hidden = true;
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const copyText = document.createElement("textarea");
  copyText.readOnly = true;
  copyText.rows = 6;
  copyText.setAttribute("aria-label", "문의 초안");
  const call = document.createElement("a");
  call.href = "tel:01036641861";
  call.textContent = "전화 상담으로 연결";
  fallback.append(status, copyText, call);
  function showFallback(draft) {
    pendingDraft = undefined;
    clearTimeout(openTimer);
    status.textContent = "채팅 연결이 지연되거나 일시적으로 이용할 수 없습니다.";
    copyText.value = draft;
    copyText.hidden = !draft;
    fallback.hidden = false;
    if (!dialog.open) dialog.showModal();
  }
  function sendDraft(draft) {
    pendingDraft = undefined;
    window.ChannelIO("openChat", undefined, draft || undefined);
  }
  window.addEventListener("realtysh:channel-status", () => {
    if (pendingDraft === undefined) return;
    if (window.realtyshChannelStatus === "ready") sendDraft(pendingDraft);
    else showFallback(pendingDraft);
  });

  function openChat(question) {
    const draft = [context, question].filter(Boolean).join("\n\n");

    clearTimeout(openTimer);
    if (window.realtyshChannelStatus === "unavailable") {
      showFallback(draft);
      return;
    }
    dialog.close();
    openTimer = setTimeout(() => {
      if (!document.body.classList.contains("consult-messenger-open")) showFallback(draft);
    }, 6000);
    if (window.realtyshChannelStatus === "loading") pendingDraft = draft;
    else sendDraft(draft);

  }
  for (const question of questions) dialog.append(button(question, "consult-question", () => openChat(question)));
  dialog.append(fallback, button("직접 입력", "consult-question", () => openChat("")),
    button("닫기", "consult-close", () => dialog.close()));
  function entry(text, placement) {
    const item = button(text, "consult-chat", () => {
      fallback.hidden = true;
      context = placement === "listing" ? listing : "";
      dialog.showModal();
    });
    item.dataset.consultChat = placement;
    item.setAttribute("aria-haspopup", "dialog");
    return item;
  }
  const detail = document.querySelector("#post-detail");
  if (!detail) {
    const top = entry("채팅 상담 · 바로 문의", "top");
    top.classList.add("consult-top");
    const cadastral = document.querySelector(".map-switch #map-cadastral");
    if (cadastral) {
      top.classList.add("consult-map-top");
      const control = document.querySelector(".map-switch #map-sort-control") || cadastral;
      control.after(top);
    } else {
      header.append(top);
    }
  }
  const dock = document.createElement("div");
  dock.className = "consult-dock";
  const phone = document.createElement("a");
  phone.href = "tel:01036641861";
  phone.textContent = "전화 상담";
  dock.append(phone, entry("채팅 상담", "bottom"));
  document.body.classList.add("has-consult-dock");
  document.body.append(dock, dialog);

  if (detail) {
    const actions = detail.querySelector("#post-detail-actions");
    const inquiry = detail.querySelector("#post-presale-inquiry");
    const item = entry("이 매물 채팅 문의", "listing");
    item.hidden = true;
    if (actions) actions.prepend(item);
    else detail.querySelector("#post-detail-price")?.after(item);
    window.realtyshConsult = {
      setListing(title, deal, price, id) {
        const safeTitle = String(title || "").replace(/\d+\s*호(?!선)/g, "").replace(/\s+/g, " ").trim();
        const unsafe = /(?:\+?82[\s.-]*|0)1[016789][\s.-]*\d{3,4}[\s.-]*\d{4}|(?:^|\s)(?:소유자|집주인|연락처|전화번호|호수)|\d{3,4}[\s.-]+\d{4}/;
        const safePrice = /^[\d\s,.억천백만원보증금월세매전\/]+$/.test(price || "") ? price : "상담 시 확인";
        const safeId = /^[\w-]{1,64}$/.test(id || "") ? id : "";
        listing = safeId ? [
          "매물명 " + (safeTitle && !unsafe.test(safeTitle) ? safeTitle.slice(0, 120) : "홈페이지 매물"),
          "거래형태 " + deal,
          "가격 " + safePrice,
          "공개 관리번호 " + safeId
        ].join("\n") : "";
        item.hidden = !listing;
        if (actions) actions.hidden = item.hidden && inquiry?.hidden !== false;
      }
    };
  }
  window.ChannelIO("onShowMessenger", () => {
    if (document.body.classList.contains("consult-messenger-open")) return;
    clearTimeout(openTimer);
    if (dialog.open) dialog.close();
    document.body.classList.add("consult-messenger-open");
    window.realtyshAnalytics?.messenger();
  });
  window.ChannelIO("onChatCreated", () => window.realtyshAnalytics?.chatCreated());
  window.ChannelIO("onHideMessenger", () => document.body.classList.remove("consult-messenger-open"));
})();
