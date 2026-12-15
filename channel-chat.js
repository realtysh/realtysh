/* KakaoTalk link only: no ChannelTalk bootstrap, API key, or message transfer. */
(function () {
  "use strict";

  const header = document.querySelector(".site-header");
  if (!header) return;

  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("consultation.css?v=kakao-20261215", document.currentScript.src);
  document.head.append(stylesheet);

  function entry(placement) {
    const link = document.createElement("a");
    link.href = "https://pf.kakao.com/_xbxdyan/chat";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "consult-chat";
    link.textContent = "카카오톡 상담";
    link.dataset.consultChat = placement;
    return link;
  }

  const detail = document.querySelector("#post-detail");
  if (!detail) {
    const top = entry("top");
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
  dock.append(phone, entry("bottom"));
  document.body.classList.add("has-consult-dock");
  document.body.append(dock);

  if (detail) {
    const actions = detail.querySelector("#post-detail-actions");
    const inquiry = detail.querySelector("#post-presale-inquiry");
    const item = entry("listing");
    if (actions) {
      actions.prepend(item);
      actions.hidden = false;
    } else {
      detail.querySelector("#post-detail-price")?.after(item);
    }
    window.realtyshConsult = {
      setListing() {
        // Other detail controls keep their existing visibility policy.
        if (actions) actions.hidden = item.hidden && inquiry?.hidden !== false;
      }
    };
  }
})();
