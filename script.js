const searchForm = document.querySelector("#property-search");
const marketRegion = document.querySelector("#market-region");
const marketDong = document.querySelector("#market-dong");
const marketSort = document.querySelector("#market-sort");
const marketSearchHelp = document.querySelector("#market-search-help");
const marketPriceBounds = ["market-min-price", "market-max-price"].map((id) => document.getElementById(id));
const marketAreaBounds = ["market-min-area", "market-max-area"].map((id) => document.getElementById(id));
const marketNumber = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
const marketOrder = new Intl.Collator("ko");
let marketCriteria = { region: "", dong: "", deal: "all", price: ["", ""], area: ["", ""] };
const searchDeal = document.querySelector("#search-deal");
const filterButtons = [...document.querySelectorAll(".category-button[data-filter]")];
const featuredGrid = document.querySelector("#featured-grid");
const propertyGrid = document.querySelector("#property-grid");
const resultCount = document.querySelector("#result-count");
const homesTitle = document.querySelector("#homes-title");
const emptyState = document.querySelector("#empty-state");
const firebaseStatus = document.querySelector("#firebase-status");
const postDialog = document.querySelector("#post-dialog");
const adminDialog = document.querySelector("#admin-dialog");
const postForm = document.querySelector("#post-form");
const adminForm = document.querySelector("#admin-form");
const adminFormStatus = document.querySelector("#admin-form-status");
const postFormTitle = document.querySelector("#post-form-title");
const postFormStatus = document.querySelector("#post-form-status");
const savePostButton = document.querySelector("#save-post");
const photosInput = postForm.elements.namedItem("photos");
const existingPostMedia = document.querySelector("#existing-post-media");
const selectedPhotoNames = document.querySelector("#selected-photo-names");
const newPhotoPreview = document.querySelector("#new-photo-preview");
const brokerTablePreview = document.querySelector("#broker-table-preview");
const legalAdStatus = document.querySelector("#legal-ad-status");
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.querySelector("#main-nav");
const adminAccess = document.querySelector("#admin-access");
const postCreateButton = document.querySelector("#post-create");
const homeView = document.querySelector("#home-view");
const listingView = document.querySelector("#listing-view");
const officeCardSection = document.querySelector("#contact");

// Channel buttons are placed directly in index.html to preserve stable layout.

const adminTodayStats = document.querySelector("#admin-today-stats");
const adminTodayVisitors = document.querySelector("#admin-today-visitors");
const adminTodayComments = document.querySelector("#admin-today-comments");
const statsDialog = document.querySelector("#stats-dialog");
const statsDate = document.querySelector("#stats-date");
const statsPeriod = document.querySelector("#stats-period");
const statsDays = document.querySelector("#stats-days");
const statsStatus = document.querySelector("#stats-status");
const statsSummary = document.querySelector("#stats-summary");
const statsList = document.querySelector("#stats-list");
const statsVisits = document.querySelector("#stats-visits");
let statsSearches = document.querySelector("#stats-searches");
const postTypes = {
  all: "전체",
  apartment: "아파트",
  house: "빌라·주택",
  commercial: "상가",
  warehouse: "공장/창고",
  presale: "분양권",
  land: "토지",
  other: "기타"
};
const dealTypes = {
  sale: "매매",
  lease: "전세",
  monthly: "월세"
};
let database = null;
let auth = null;
let posts = [];
let listingRequest = null;
let listingsLoadedAt = -Infinity;
let listingRevision = 0;
let listingRetryAt = -Infinity;
const LISTING_CACHE_MS = 5 * 60 * 1000;
let isAdmin = false;
let selectedKind = "all";
const lotteSignatureHash = "#lotte-signature";
const lotteSignatureTitle = /시흥\s*롯데캐슬\s*시그니처\s*\(?[12]\s*(?:블럭|블록|BL)(?![a-z0-9])/i;
function isLotteSignaturePresale(post, propertyRows) {
  if (post.propertyType !== "presale") return false;
  const project = propertyRows.find(([label]) => /^(단지명|단지·사업명)$/.test(label))?.[1];
  return lotteSignatureTitle.test(String(project || "")) || lotteSignatureTitle.test(String(post.title || ""));
}
let editingPostId = null;
let requestedEditHandled = false;
let currentBrokerTable = [];
const defaultBrokerTable = [
  ["상호(명칭)", "현진공인중개사사무소"],
  ["소재지", "경기도 시흥시 신천로 100번길36(신천동 782)"],
  ["연락처", "010-3664-1861 / 031-313-1862"],
  ["등록번호", "41390-2024-00025"],
  ["대표자 성명", "정선진"]
];

function setFirebaseStatus(message, state) {
  firebaseStatus.textContent = message;
  firebaseStatus.dataset.state = state;
}

function setEmptyState(message) {
  emptyState.textContent = message;
  emptyState.hidden = false;
}

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function safeImageUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function createPostCard(post) {
  post = window.realtyshPrivacy.publicListing?.(post) ?? post;
  const card = document.createElement("article");
  card.className = "property-card";
  card.dataset.kind = post.propertyType;
  const propertyRows = normalizePropertyTable(post.propertyTable);
  card.dataset.marketPrice = listingPriceInManwon(post.price);
  card.dataset.marketArea = listingAreaInSquareMeters(post.propertyType, propertyRows);
  const geography = listingAddressParts(post.location);
  card.dataset.marketRegion = geography.region;
  card.dataset.marketDongs = JSON.stringify(geography.dong ? [geography.dong] : []);
  card.dataset.lotteSignature = String(isLotteSignaturePresale(post, propertyRows));
  card.dataset.mapAddress = String(post.location||'').replace(/\s*\[\uD638\uC218 \uBE44\uACF5\uAC1C\].*$/,'').replace(/\s*외\s*\d+\s*필지.*$/,'').replace(/\s+\d+동\s*\d+호.*$/,'').replace(/\s+\d+호.*$/,'').replace(/\s+\d+동(?:\s+\d+층)?\s*$/,'').replace(/\s+\d+층\s*$/,'').trim().replace(/^(?:경기도\s+)?시흥시\s+/,'경기도 시흥시 ');
  // Use one map group for the two address forms of the same 2BL development site.
  if (post.propertyType === "presale"
      && /롯데캐슬\s*시그니처\s*\(?2\s*(?:블럭|블록|BL)/i.test(post.title || "")
      && /^경기도 시흥시 은행동 288-1(?:번지)?(?:\s+일원)?$/.test(card.dataset.mapAddress)) {
    card.dataset.mapAddress = "경기도 시흥시 은행동 288-1번지";
  }
  card.dataset.mapListingId = post.id;
  if (post.propertyType === "apartment" || post.propertyType === "presale") {
    const complex = propertyRows.find(([label]) => /^(단지명|단지·사업명)$/.test(label))?.[1]
      || String(post.title || "").match(/시흥\s*롯데캐슬\s*시그니처\s*\(?[12]\s*(?:블럭|블록|BL)/i)?.[0];
    const building = propertyRows.find(([label]) => /^(동|동·층 정보|동·호\/층 정보)$/.test(label))?.[1]
      || post.title;
    card.dataset.mapComplex = String(complex || "").trim();
    card.dataset.mapBuilding = String(building || "").match(/(?<!\d)([1-9]\d{0,3})\s*동(?!\d)/)?.[1] || "";
  }
  card.dataset.deal = post.dealType;
  const feature = window.realtyshPrivacy.listingFeature(post.listingFeature);

  const detailLink = document.createElement("a");
  detailLink.className = "property-list-link";
  detailLink.href = `post.html?id=${encodeURIComponent(post.id)}`;
  detailLink.setAttribute("aria-label", `${post.title || "매물"} 상세 게시글 보기`);
  detailLink.addEventListener("click", (event) => openPostWithDailyView(event, post.id, detailLink.href));

  const thumbnail = document.createElement("span");
  thumbnail.className = "property-thumbnail";
  const imageUrl = [post.representativePhotoUrl, post.photoUrls?.[0], post.imageUrl]
    .map(safeImageUrl)
    .find(Boolean);
  if (imageUrl) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => {
      thumbnail.replaceChildren(createTextElement("span", "property-placeholder", "사진 준비중"));
    }, { once: true });
    thumbnail.append(image);
  } else {
    thumbnail.append(createTextElement("span", "property-placeholder", "사진 준비중"));
  }

  const details = document.createElement("div");
  details.className = "property-list-details";
  const meta = document.createElement("div");
  meta.className = "property-list-meta";
  meta.append(createTextElement("span", "property-type-label", postTypes[post.propertyType] || "매물"));
  meta.append(createTextElement("span", "", dealTypes[post.dealType] || "거래"));

  const title = document.createElement("h3");
  title.textContent = post.title || "제목 없는 매물";
  const price = createTextElement("p", "property-price", (window.realtyshPrivacy.displayPrice?.(post.price) ?? post.price));
  const location = createTextElement("p", "property-list-location", post.location || "위치 미입력");
  const views = createTextElement("p", "property-views", `조회 ${post.views || 0}`);
  details.append(meta, title, price);
  if (feature) details.append(createTextElement("p", "property-list-feature", feature));
  details.append(location, ...(isAdmin ? [views] : []));
  detailLink.append(thumbnail, details);
  card.append(detailLink);

  const actions = document.createElement("div");
  actions.className = "post-card-actions admin-only";
  actions.hidden = !isAdmin;
  const editButton = createTextElement("button", "post-edit-button", "수정");
  editButton.type = "button";
  editButton.addEventListener("click", () => openPostForm(post));
  const deleteButton = createTextElement("button", "post-delete-button", "삭제");
  deleteButton.type = "button";
  deleteButton.addEventListener("click", () => deletePost(post.id));
  const closeSale = createTextElement("button","post-edit-button","거래완료 보관");
  closeSale.type = "button";
  closeSale.addEventListener("click", () => setClosedListing(closeSale,post.id,post,false));
  actions.append(editButton, closeSale, deleteButton);
  card.append(actions);
  if (isAdmin && database && post.id) {
    const uid=auth.currentUser?.uid;
    const allowed=()=>isAdmin && auth.currentUser?.uid===uid && card.isConnected;
    const ref=database.collection("naverDrafts").doc("postMemo_"+post.id);
    const panel=document.createElement("div");
    panel.style.cssText="display:flex;align-items:center;gap:6px;padding:4px 8px;min-width:0";
    const memo=document.createElement("textarea");
    memo.rows=2;memo.placeholder="비밀메모: 동·호수 / 협의내용";
    memo.setAttribute("aria-label","관리자 전용 비밀메모");
    memo.style.cssText="flex:1;min-width:0;width:100%;font-size:13px;line-height:1.35;padding:4px;border:1px solid #b5c8bc;border-radius:4px;resize:vertical";
    memo.disabled=true;
    const save=createTextElement("button","post-edit-button","저장");
    save.type="button";save.disabled=true;
    const loadMemo=createTextElement("button","post-edit-button","비밀메모 보기");
    loadMemo.type="button";
    memo.hidden=true;save.hidden=true;
    panel.append(loadMemo,memo,save);card.append(panel);
    loadMemo.addEventListener("click",async()=>{
      if(!allowed()||loadMemo.disabled)return;
      loadMemo.disabled=true;
      try {
        const snap=await ref.get();
        if(!allowed())return;
        memo.value=String(snap.data()?.memo||"");
        memo.disabled=false;memo.hidden=false;save.hidden=false;loadMemo.hidden=true;
      } catch {
        if(allowed()){loadMemo.textContent="비밀메모 다시 읽기";loadMemo.disabled=false;}
      }
    });
    memo.addEventListener("input",()=>{save.disabled=false;save.textContent="저장";});
    save.addEventListener("click",async()=>{if(!allowed()||memo.disabled)return;save.disabled=true;memo.disabled=true;try{await ref.set({memo:window.realtyshPrivacy.clean(memo.value),postId:post.id},{merge:true});if(allowed())save.textContent="완료";}catch(e){if(allowed()){save.textContent="재시도";save.disabled=false;}}finally{if(allowed())memo.disabled=false;}});
  }

  return card;
}

let selectedMapGroup = null;
window.getMarketMapMode = () => selectedKind === "lotteSignature" ? "lotte" : "standard";
let selectedMapListings = null;
window.getMarketMapGroup = () => selectedMapGroup;
window.selectMarketMapGroup = (group) => {
  selectedMapGroup = group;
  selectedMapListings = group ? new Set(group.ids) : null;
  document.getElementById("map-clear").hidden = !group;
  updateListings();
};
function listingPriceInManwon(value) {
  // Compare sales prices, jeonse deposits, and monthly-rental deposits in 만원.
  const amount = String(value ?? "").normalize("NFKC").replace(/,/g, "")
    .replace(/^(?:매매|전세|월세)\s*/, "").trim().split(/(?:\/|\s+월(?:세)?\s*\d)/)[0].trim()
    .replace(/^보증금\s*/, "");
  const won = amount.match(/^([0-9]+(?:\.[0-9]+)?)\s*원$/);
  if (won) return String(Number(won[1]) / 10000);
  const match = amount.match(/^(?:([0-9]+(?:\.[0-9]+)?)\s*억\s*(?:원\s*)?)?(?:([0-9]+(?:\.[0-9]+)?)\s*(?:만\s*원?)?)?$/);
  if (!match || (!match[1] && !match[2])) return "";
  return String(Number(match[1] ?? 0) * 10000 + Number(match[2] ?? 0));
}

function listingAreaInSquareMeters(kind, rows) {
  const value = (label) => String(rows.find(([key]) => key.trim() === label)?.[1] ?? "").replace(/,/g, "");
  const areaText = kind === "land" ? value("토지면적") || value("면적") : value("면적") || value("건물면적");
  const match = areaText.match(/전용\s*(?:면적\s*)?[:：]?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m²|m2)/i)
    || areaText.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m²|m2)/i);
  return match?.[1] ?? "";
}

function listingAddressParts(address) {
  const parts = String(address ?? "").trim().match(/(?:^|\s)([가-힣]+(?:시|군|구))(?:\s+([가-힣0-9]+[동읍면]))?(?=\s|$)/);
  return { region: parts?.[1] ?? "", dong: parts?.[2] ?? "" };
}

function updateMarketOptions(control, initialLabel, options) {
  const current = control.value;
  control.replaceChildren(new Option(initialLabel, ""), ...options.map(([value, label]) => new Option(label, value)));
  if (options.some(([value]) => value === current)) control.value = current;
}

function refreshMarketDongOptions() {
  const options = new Set([...propertyGrid.children]
    .filter((card) => !marketRegion.value || card.dataset.marketRegion === marketRegion.value)
    .flatMap((card) => JSON.parse(card.dataset.marketDongs || "[]")));
  updateMarketOptions(marketDong, "전체 동", [...options].sort(marketOrder.compare).map((name) => [name, name]));
}

function refreshMarketRegions() {
  const labels = [...new Set([...propertyGrid.children].map((card) => card.dataset.marketRegion).filter(Boolean))].sort(marketOrder.compare);
  updateMarketOptions(marketRegion, labels.some((name) => name !== "시흥시") ? "전체 지역" : "시흥시 전체", labels.map((name) => [name, name]));
  refreshMarketDongOptions();
}

function enrichMarketLocations() {
  if (listingView.hidden || !window.lookupMarketSearchLocations) return;
  const cards = [...propertyGrid.children].filter((card) => card.dataset.mapAddress && !card.dataset.marketLocationChecked);
  if (!cards.length) return;
  cards.forEach((card) => { card.dataset.marketLocationChecked = "true"; });
  window.lookupMarketSearchLocations([...new Set(cards.map((card) => card.dataset.mapAddress))]).then((byAddress) => {
    let changed = false;
    cards.forEach((card) => {
      const hit = byAddress.get(card.dataset.mapAddress);
      if (!card.isConnected || !hit?.region || !hit.dongs?.length) return;
      const dongs=JSON.stringify(hit.dongs);
      if (card.dataset.marketRegion !== hit.region || card.dataset.marketDongs !== dongs) {
        card.dataset.marketRegion = hit.region;
        card.dataset.marketDongs = dongs;
        changed = true;
      }
    });
    if (changed) {
      refreshMarketRegions();
      if (marketCriteria.region || marketCriteria.dong) updateListings();
    }
  });
}

function sortMarketCards() {
  const [criterion, direction] = marketSort.value.split("-");
  const field = criterion === "area" ? "marketArea" : "marketPrice";
  const cards = [...propertyGrid.children];
  const compare = (value) => value === "" || !Number.isFinite(Number(value))
    ? (direction === "asc" ? Infinity : -Infinity) : Number(value);
  const sorted = [...cards].sort((a, b) => {
    const x = compare(a.dataset[field]), y = compare(b.dataset[field]);
    return (direction === "asc" ? x - y : y - x) || a.dataset.mapListingId.localeCompare(b.dataset.mapListingId);
  });
  if (sorted.some((card, i) => card !== cards[i])) propertyGrid.append(...sorted);
}

function updateListings() {
  const { region, dong, deal, price, area } = marketCriteria;
  const within = (value, [lo, hi]) => (!lo && !hi)
    || (value !== "" && (!lo || Number(value) >= Number(lo)) && (!hi || Number(value) <= Number(hi)));
  let visibleCount = 0;
  [...propertyGrid.children].forEach((card) => {
    const matchesDeal = deal === "all" || card.dataset.deal === deal;
    const matchesKind = selectedKind === "lotteSignature"
      ? card.dataset.lotteSignature === "true"
      : selectedKind === "all" || card.dataset.kind === selectedKind;
    const matchesMarket = (!region || card.dataset.marketRegion === region)
      && (!dong || JSON.parse(card.dataset.marketDongs || "[]").includes(dong)) && matchesDeal && matchesKind
      && within(card.dataset.marketPrice, price) && within(card.dataset.marketArea, area);
    card.dataset.mapEligible = String(matchesMarket);
    card.hidden = !(matchesMarket && (!selectedMapListings || selectedMapListings.has(card.dataset.mapListingId)));
    if (!card.hidden) visibleCount += 1;
  });
  sortMarketCards();
  window.refreshMarketMap?.();
  resultCount.textContent = String(visibleCount);
  const resultTotal = document.getElementById("result-total");
  if (resultTotal) resultTotal.textContent = String(propertyGrid.children.length);
  if (visibleCount > 0) {
    emptyState.hidden = true;
  } else {
    setEmptyState(posts.length ? "조건에 맞는 게시글이 없습니다." : "등록된 게시글이 없습니다. 첫 게시글을 등록해 보세요.");
  }
}

function showListings(kind = selectedKind) {
  void loadListings();
  selectedMapGroup = null; selectedMapListings = null;document.getElementById("map-clear").hidden=true;
  const wasLotte = selectedKind === "lotteSignature";
  selectedKind = kind;
  const isLotte = kind === "lotteSignature";
  document.getElementById("map-return-all").hidden = !isLotte;
  document.getElementById("map-clear").textContent = isLotte ? "1·2블럭 동 선택 해제" : "전체 매물 보기";
  if (wasLotte !== isLotte) {
    document.getElementById("map-road-wrap").hidden = true;
    document.getElementById("map-road").replaceChildren();
    window.marketInfo?.close();
  }
  if (wasLotte && kind === "all") resetMarketSearch();
  homeView.hidden = true;
  listingView.hidden = false;
  officeCardSection.hidden = true;
  filterButtons.forEach((button) => {
    const isActive = button.dataset.filter === selectedKind;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  enrichMarketLocations();
  homesTitle.textContent = selectedKind === "lotteSignature"
    ? "시흥 롯데캐슬 시그니처 1·2블럭 분양권 매물"
    : `${postTypes[selectedKind]} 매물`;
  updateListings();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showHome() {
  homeView.hidden = false;
  listingView.hidden = true;
  officeCardSection.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderFeaturedPosts() {
  if (!featuredGrid) return;
  const featured = posts.filter((post) => post.featured).sort((a, b) => Number(Boolean(b.featuredPinned)) - Number(Boolean(a.featuredPinned))).slice(0, 12);

  if (!featured.length) {
    featuredGrid.innerHTML = '<p class="featured-empty">관리자가 추천매물을 선택하면 여기에 표시됩니다.</p>';
    return;
  }

  // 시행령상 건축물 표시·광고 항목을 카드에서 확인하기 쉽게 압축 표시합니다.
  // 값은 등록된 propertyTable에서만 가져오며, 없는 값은 임의로 만들지 않습니다.
  const featuredLabelsByType = {
    apartment: ["면적", "건축물 용도", "총 층수", "해당 층", "사용승인일 등", "방향", "방 수", "욕실 수", "입주 가능일", "주차대수", "관리비"],
    house: ["면적", "건축물 용도", "총 층수", "해당 층", "사용승인일 등", "방향", "방 수", "욕실 수", "입주 가능일", "주차대수", "관리비"],
    commercial: ["면적", "건축물 용도", "총 층수", "해당 층", "사용승인일 등", "방향", "욕실 수", "입주 가능일", "주차대수", "관리비"],
    warehouse: ["면적", "건축물 용도", "총 층수", "해당 층", "사용승인일 등", "방향", "욕실 수", "입주 가능일", "주차대수", "관리비", "토지면적", "건물면적", "공장·창고 사양"],
    land: ["면적", "지목", "용도지역", "도로접면"],
    presale: ["면적", "분양 대상 종류", "단지·사업명", "입주 예정", "분양가", "프리미엄 P", "동·호/층 정보", "총 층수", "방향", "방 수", "욕실 수", "주차대수", "관리비"]
  };

  featuredGrid.replaceChildren(...featured.map((post) => {
    const card = document.createElement("article");
    card.className = "featured-card";
    if (post.featuredPinned) {
      card.classList.add("featured-card-pinned");
      const ribbon = createTextElement("div", "featured-pinned-label", "⭐ 현진부동산 강력추천");
      card.append(ribbon);
    }

    const link = document.createElement("a");
    link.className = "featured-card-link";
    link.href = `post.html?id=${encodeURIComponent(post.id)}`;
    link.setAttribute("aria-label", `${post.title || "추천매물"} 상세보기`);
    link.addEventListener("click", (event) => openPostWithDailyView(event, post.id, link.href));

    const photo = document.createElement("div");
    photo.className = "featured-card-photo";
    const imageUrl = [post.representativePhotoUrl, post.photoUrls?.[0], post.imageUrl].map(safeImageUrl).find(Boolean);
    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = post.title || "추천매물";
      image.loading = "lazy";
      image.addEventListener("error", () => {
        photo.replaceChildren(createTextElement("span", "property-placeholder", "사진 준비중"));
      }, { once: true });
      photo.append(image);
    } else {
      photo.append(createTextElement("span", "property-placeholder", "사진 준비중"));
    }

    const body = document.createElement("div");
    body.className = "featured-card-body";

    const meta = document.createElement("div");
    meta.className = "featured-card-meta";
    meta.append(
      createTextElement("span", "featured-type-badge", postTypes[post.propertyType] || "매물"),
      createTextElement("span", "featured-deal-badge", dealTypes[post.dealType] || "거래")
    );

    const title = createTextElement("h3", "featured-card-title", post.title || "제목 없는 매물");
    const price = createTextElement("p", "featured-card-price", (window.realtyshPrivacy.displayPrice?.(post.price) ?? post.price) || "가격 문의");

    const table = normalizePropertyTable(post.propertyTable);
    const valueByLabel = (label) => {
      const row = table.find((entry) => String(entry[0] || "").trim() === label);
      return String(row?.[1] || "").trim();
    };

    const legalInfo = document.createElement("div");
    legalInfo.className = "featured-legal-info";

    const legalSpecs = document.createElement("div");
    legalSpecs.className = "featured-card-specs";

    (featuredLabelsByType[post.propertyType] || ["면적"])
      .forEach((label) => {
        const value = valueByLabel(label);
        if (!value) return;
        const item = document.createElement("span");
        item.className = "featured-spec";
        item.append(
          createTextElement("small", "", label),
          document.createTextNode(value)
        );
        legalSpecs.append(item);
      });

    if (post.location) {
      const locationSpec = document.createElement("span");
      locationSpec.className = "featured-spec";
      locationSpec.append(
        createTextElement("small", "", "소재지"),
        document.createTextNode(post.location)
      );
      legalSpecs.append(locationSpec);
    }

    if (legalSpecs.childElementCount) legalInfo.append(legalSpecs);

    // 중개사무소 표시사항도 카드 하단에 작고 읽기 쉽게 함께 표시합니다.
    const brokerLine = createTextElement(
      "p",
      "featured-broker-line",
      "현진공인중개사사무소 · 경기도 시흥시 신천로 100번길 36(신천동 782) · 010-3664-1861 / 031-313-1862 · 등록번호 41390-2024-00025 · 대표 정선진"
    );

    body.append(meta, title, price);
    const feature = window.realtyshPrivacy.listingFeature(post.listingFeature);
    if (feature) body.append(createTextElement("p", "property-list-feature", feature));
    body.append(legalInfo, brokerLine);
    link.append(photo, body);
    card.append(link);
    const actions = document.createElement("div");
    actions.className = "hyunjin-card-actions";
    const call = document.createElement("a");
    call.href = "https://pf.kakao.com/_xbxdyan/chat";
    call.target = "_blank";
    call.rel = "noopener noreferrer";
    call.className = "hyunjin-card-call consult-chat";
    call.dataset.consultChat = "listing";
    call.textContent = "카카오톡 상담";
    const detail = document.createElement("a");
    detail.className = "hyunjin-card-detail";
    detail.href = link.href;
    detail.textContent = "상세보기 ›";
    detail.addEventListener("click", (event) => openPostWithDailyView(event, post.id, detail.href));
    actions.append(call, detail);
    card.append(actions);
    return card;
  }));
}
const postCards = new Map();
let postCardOwner = null;
function reconcilePostCards() {
  const owner = isAdmin ? auth.currentUser?.uid || null : null;
  if (owner !== postCardOwner) {
    propertyGrid.replaceChildren();
    postCards.clear();
    postCardOwner = owner;
  }
  const ids = new Set(posts.map(post => post.id));
  for (const [id, previous] of postCards) {
    if (!ids.has(id)) { previous.card.remove(); postCards.delete(id); }
  }
  for (const post of posts) {
    const previous = postCards.get(post.id);
    if (previous?.post === post) continue;
    const card = createPostCard(post);
    if (previous) previous.card.replaceWith(card);
    else propertyGrid.append(card);
    postCards.set(post.id, {post, card});
  }
}
function renderPosts() {
  reconcilePostCards();
  refreshMarketRegions();
  enrichMarketLocations();
  renderFeaturedPosts();
  updateListings();
  handleRequestedEdit();
}

function updateAdminControls() {
  adminAccess.textContent = isAdmin ? "관리자 로그아웃" : "관리자 로그인";
  postCreateButton.hidden = !isAdmin;
  closedListButton.hidden = !isAdmin;
  if (!isAdmin && closedDialog.open) closedDialog.close();
  if (inquiryManageButton) inquiryManageButton.hidden = !isAdmin;
  const newsCreateControl = document.querySelector("#news-create");
  if (newsCreateControl) newsCreateControl.hidden = !isAdmin;
  if (adminTodayStats) adminTodayStats.hidden = !isAdmin;
  if (isAdmin) { void loadListings(); void loadAdminTodayStats(); }
  renderPosts();
  if (typeof renderNeighborhoodNews === "function") renderNeighborhoodNews();
}

function getKoreaDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function getKoreaDayStart() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const value = Object.fromEntries(parts.filter(p => p.type !== "literal").map(p => [p.type, p.value]));
  // Korea is UTC+9; midnight KST is 15:00 UTC on the previous date.
  return new Date(Date.UTC(Number(value.year), Number(value.month) - 1, Number(value.day) - 1, 15, 0, 0));
}

async function openPostWithDailyView(event, postId, href) {
  if (isAdmin) return;
  // 조회수는 상세 페이지(post.js)에서 1회만 기록합니다.
  // 목록 클릭 시 미리 올리면 상세 페이지에서 다시 올라 2회 집계되므로 여기서는 이동만 합니다.
  event.preventDefault();
  window.location.href = href;
}

async function loadAdminTodayStats() {
  if (!database || !isAdmin || !adminTodayStats) return;

  adminTodayVisitors.textContent = "-";
  adminTodayComments.textContent = "-";

  const dateKey = getKoreaDateKey();
  const dayStart = firebase.firestore.Timestamp.fromDate(getKoreaDayStart());

  // 오늘 방문자 수: 방문 상세(visitorEvents)를 기준으로 집계
  try {
    const [visitsSnap, metrics] = await Promise.all([
      database.collection("visitorEvents").where("dateKey", "==", dateKey).get(),
      database.collection("visitMetrics").where("dateKey", "==", dateKey).get()
    ]);
    const summary = window.realtyshAnalytics?.summarize(metrics.docs.map(doc => doc.data()));
    adminTodayVisitors.textContent = summary?.browserVisits ? summary.browserVisits + "명"
      : summary?.confirmed ? summary.confirmed + "세션 (기존)"
      : visitsSnap.size ? visitsSnap.size + "건 (기존)" : "기록 없음";
  } catch (error) {
    console.warn("오늘 방문자 수를 불러오지 못했습니다.", error);
    adminTodayVisitors.textContent = "확인 실패";
  }

  // 오늘 댓글 수
  try {
    const commentsSnap = await database
      .collectionGroup("comments")
      .where("createdAt", ">=", dayStart)
      .get();

    adminTodayComments.textContent = String(commentsSnap.size || 0);
  } catch (error) {
    console.warn("오늘 댓글 수를 불러오지 못했습니다.", error);
    adminTodayComments.textContent = "확인 실패";
  }
}

function getKoreaDateRange(dateKey) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day - 1, 15, 0, 0));
  const end = new Date(start.getTime() + 86400000);
  return { start: firebase.firestore.Timestamp.fromDate(start), end: firebase.firestore.Timestamp.fromDate(end) };
}

function extractDailyPostViews(data = {}) {
  const candidates = [data.postViews, data.propertyViews, data.listingViews, data.viewsByPost, data.views];
  const map = candidates.find(value => value && typeof value === "object" && !Array.isArray(value));
  if (!map) return [];
  return Object.entries(map).map(([postId, value]) => ({ postId, views: Number(value) || 0 }))
    .filter(item => item.views > 0).sort((a, b) => b.views - a.views);
}

function ensureSearchStatsSection() {
  if (statsSearches) return statsSearches;
  const visits = document.querySelector("#stats-visits");
  if (!visits || !visits.parentElement) return null;
  const heading = document.createElement("h3");
  heading.className = "visit-detail-title";
  heading.textContent = "검색어 통계";
  const list = document.createElement("div");
  list.className = "stats-list";
  list.id = "stats-searches";
  const note = document.createElement("p");
  note.className = "stats-note";
  note.textContent = "홈페이지 검색창에서 실제로 검색을 실행한 단어를 날짜별로 집계합니다. 관리자 검색은 제외합니다.";
  visits.parentElement.insertBefore(heading, visits.previousElementSibling || visits);
  visits.parentElement.insertBefore(list, visits.previousElementSibling || visits);
  visits.parentElement.insertBefore(note, visits.previousElementSibling || visits);
  statsSearches = list;
  return list;
}

let statsRequest = 0;
let statsOwner = null;
const statsCache = new Map();
function cachedStats(owner, key, read) {
  if (statsOwner !== owner) {statsOwner = owner; statsCache.clear();}
  const now = performance.now(), hit = statsCache.get(key);
  if (hit && hit.expires > now) return hit.promise;
  if (statsCache.size >= 24) statsCache.delete(statsCache.keys().next().value);
  const promise = Promise.resolve().then(read);
  statsCache.set(key,{promise,expires:now + 60000});
  promise.then(values => {
    if (values.some(v => v === null || Array.isArray(v) && v.includes(null)) && statsCache.get(key)?.promise === promise) statsCache.delete(key);
  }, () => {if (statsCache.get(key)?.promise === promise) statsCache.delete(key);});
  return promise;
}
async function loadStatsForDate(dateKey) {
  if (!database || !isAdmin || !statsStatus || !statsSummary || !statsList) return;
  const request = ++statsRequest;
  const analytics = window.realtyshAnalytics;
  const mode = statsPeriod?.value || "day";
  if (!analytics?.visitDetails) { statsStatus.textContent = "통계 파일을 불러오지 못했습니다. 새로고침해 주세요."; return; }
  const days = analytics.periodDays(dateKey, mode, getKoreaDateKey());
  statsSummary.replaceChildren(); statsList.replaceChildren(); statsDays?.replaceChildren();
  if (statsVisits) statsVisits.replaceChildren(); if (statsSearches) statsSearches.replaceChildren();
  if (!days.length) { statsStatus.textContent = "오늘 또는 이전 날짜를 선택해 주세요."; return; }
  const first = days[0], last = days.at(-1);
  statsStatus.textContent = "통계를 불러오는 중입니다.";
  ensureSearchStatsSection();
  try {
    const metricRange = ref => mode === "day" ? ref.where("dateKey", "==", first)
      : ref.where("dateKey", ">=", first).where("dateKey", "<=", last);
    const start = getKoreaDateRange(first).start, end = getKoreaDateRange(last).end;
    const [statsDocs, commentsSnap, visitsSnap, searchesSnap, metricsSnap] = await cachedStats(auth.currentUser?.uid, [mode,first,last].join(":"), () => Promise.all([
      Promise.all(days.map(day => database.collection("dailyStats").doc(day).get().catch(() => null))),
      database.collectionGroup("comments").where("createdAt", ">=", start).where("createdAt", "<", end).get().catch(() => null),
      metricRange(database.collection("visitorEvents")).get().catch(() => null),
      metricRange(database.collection("searchEvents")).get().catch(() => null),
      metricRange(database.collection("visitMetrics")).get().catch(() => null)
    ]));
    if (request !== statsRequest || !isAdmin) return;
    const viewCounts = new Map(), events = (metricsSnap?.docs || []).map(doc => doc.data()), daysWithRecords = new Map();
    const legacyByDay = new Map();
    for (const doc of visitsSnap?.docs || []) {
      const day = doc.data().dateKey;
      legacyByDay.set(day, (legacyByDay.get(day) || 0)+1);
    }
    for (const event of events) {
      if (!daysWithRecords.has(event.dateKey)) daysWithRecords.set(event.dateKey, []);
      daysWithRecords.get(event.dateKey).push(event);
    }
    for (const [i,doc] of statsDocs.entries()) {
      if (!doc?.exists) continue;
      if (!legacyByDay.has(days[i]) && Number(doc.data().visitors) > 0) legacyByDay.set(days[i], Number(doc.data().visitors));
      for (const {postId,views} of extractDailyPostViews(doc.data())) {
        viewCounts.set(postId, (viewCounts.get(postId) || 0)+views);
      }
    }
    const dailyViews = [...viewCounts].map(([postId,views]) => ({postId,views})).sort((a,b) => b.views-a.views || a.postId.localeCompare(b.postId));
    const m = analytics.summarize(events);
    const count = (value, available, unit = "회") => available ? value.toLocaleString("ko-KR")+unit : "기록 없음";
    const clickCount = m.chat + m.chat_top + m.chat_bottom + m.chat_listing;
    const kakaoCount = m.kakao_top + m.kakao_bottom + m.kakao_listing;
    const kakaoMeasured = kakaoCount;
    const cards = [
      [mode === "day" ? "방문자 (브라우저 기준)" : "일별 방문자 합계 (브라우저 기준)", count(m.browserVisits,m.browserVisits,"명")],
      ["신규 방문자", count(m.newBrowsers,m.classified,"명")],
      ["재방문자", count(m.returningBrowsers,m.classified,"명")],
      ["재방문율", m.classified ? (100*m.returningBrowsers/m.classified).toFixed(1)+"%" : "기록 없음"],
      ["평균 체류시간", count(Math.round(m.engagedElapsed/(m.engagedMeasured || 1)/1000),m.engagedMeasured,"초")],
      ["전화 상담 버튼 클릭", count(m.phone,m.confirmed || m.phone)],
      ["카카오톡 상담 버튼 클릭", count(kakaoCount,kakaoMeasured)],
      ["이전 채팅 클릭 (서비스 미구분)", count(clickCount,clickCount)],
      ["매물 조회", count(dailyViews.reduce((sum,row)=>sum+row.views,0),dailyViews.length)],
      ["활동 확인 세션", count(m.confirmed,metricsSnap?.size)],
      ["기존 방문 기록", count([...legacyByDay.values()].reduce((sum,n)=>sum+n,0),legacyByDay.size,"건")],
      ["댓글", count(commentsSnap?.size || 0,commentsSnap,"개")]
    ];
    if (metricsSnap?.size) {
      cards.push(["자동접속 의심 (제외)", m.suspected + "회"], ["활동 미확인 (방문자에서 제외)", m.unconfirmed+"회"],
        ["지도 핀 클릭", m.pin+"회"], ["상세 열람", m.detail+"회"],
        ["카카오톡 상단 클릭", count(m.kakao_top,kakaoMeasured)], ["카카오톡 하단 클릭", count(m.kakao_bottom,kakaoMeasured)],
        ["카카오톡 매물에서 클릭", count(m.kakao_listing,kakaoMeasured)], ["채팅창 열림", m.messenger+"회"],
        ["새 채팅 생성", m.chat_created+"회"], ["네이버 유료 태그", (m.sources["naver-paid"] || 0)+"회"],
        ["네이버 일반검색 추정", (m.sources["naver-organic"] || 0)+"회"], ["네이버 기타·미분류",
          ((m.sources["naver-referral"] || 0)+(m.sources["naver-unknown"] || 0))+"회"]);
    }

    const compare = document.createElement("button");
    compare.type = "button";
    compare.textContent = "변경 전후 7일 상담 비교";
    const comparison = document.createElement("p");
    comparison.setAttribute("aria-live", "polite");
    compare.addEventListener("click", async () => {
      compare.disabled = true;
      comparison.textContent = "비교 통계를 불러오는 중입니다.";
      try {
        const launch = new Date("2026-12-11T00:00:00+09:00");
        const key = offset => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"})
          .format(new Date(launch.getTime() + offset * 86400000));
        const yesterday = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"})
          .format(new Date(Date.now() - 86400000));
        const read = async (from, to) => {
          const snapshot = await database.collection("visitMetrics")
            .where("dateKey", ">=", from).where("dateKey", "<=", to).get();
          const totals = window.realtyshAnalytics.summarize(snapshot.docs.map(doc => doc.data()));
          return totals.confirmed
            ? (100 * totals.consultationVisits / totals.confirmed).toFixed(1) + "% (" + totals.consultationVisits + "/" + totals.confirmed + "세션)"
            : "활동 확인 세션 없음";
        };
        const [before, after] = await cachedStats(auth.currentUser?.uid, "compare:"+yesterday, () => Promise.all([
          read(key(-7), key(-1)), yesterday >= key(1) ? read(key(1), yesterday < key(7) ? yesterday : key(7)) : "집계 대기"
        ]));
        comparison.textContent = "변경 전 " + before + " · 변경 후 " + after
          + (yesterday >= key(1) && yesterday < key(7) ? " (7일 집계 중)" : "")
          + ". 배포일 제외. 활동 확인 세션 중 전화 클릭 또는 채팅창 열림이 있었던 비율이며, 통계 도입 전 날짜의 기록은 없습니다.";
      } catch {
        comparison.textContent = "상담 비교 통계를 불러오지 못했습니다.";
      } finally {
        compare.disabled = false;
      }
    });
    statsSummary.append(compare, comparison);
    cards.forEach(([label,value]) => {

      const card=document.createElement("div"); card.className="stats-summary-card";
      const small=document.createElement("small"); small.textContent=label;
      const strong=document.createElement("strong"); strong.textContent=value;
      card.append(small,strong); statsSummary.append(card);
    });
    if (statsDays && mode !== "day") {
      const heading = document.createElement("h3");
      heading.textContent = "날짜별 방문";
      statsDays.append(heading);
      for (const day of days) {
        const daily = analytics.summarize(daysWithRecords.get(day) || []);
        const row = document.createElement("div");
        row.className = "stats-list-row";
        const label = document.createElement("strong"); label.textContent = day;
        const value = document.createElement("span");
        value.textContent = daily.browserVisits
          ? "방문자 " + daily.browserVisits + "명 · 재방문 " + (daily.classified ? daily.returningBrowsers+"명" : "미분류")
          : "새 방문자 집계 없음";
        const old = document.createElement("small");
        old.textContent = legacyByDay.has(day) ? "기존 기록 "+legacyByDay.get(day)+"건"
          : daily.confirmed ? "활동 세션 "+daily.confirmed+"회" : "";
        row.append(label,value,old); statsDays.append(row);
      }
    }
    if (!dailyViews.length) {
      const empty=document.createElement("p"); empty.className="stats-empty";
      empty.textContent="이 기간에 저장된 매물별 조회 기록이 없습니다."; statsList.append(empty);
    } else {
      dailyViews.forEach((item,index) => {
        const post=posts.find(entry=>entry.id===item.postId);
        const row=document.createElement("div"); row.className="stats-list-row";
        const rank=document.createElement("span"); rank.className="stats-rank"; rank.textContent=String(index+1);
        const title=document.createElement("strong"); title.textContent=post?.title || ("매물 " + item.postId);
        const count=document.createElement("b"); count.textContent=item.views + "회";
        row.append(rank,title,count); statsList.append(row);
      });
    }
    if (statsVisits && mode !== "day") {
      const detailNote = document.createElement("p"); detailNote.className = "stats-empty";
      detailNote.textContent = "개별 방문 상세는 일별 보기에서 확인할 수 있습니다."; statsVisits.append(detailNote);
    }
    if (statsVisits && mode === "day") {
      const rows = analytics.visitDetails(events, (visitsSnap?.docs || []).map(doc=>doc.data()));
      const titles = new Map(posts.map(post=>[post.id,post.title]));
      const appendText = (into, tag, value) => {
        const element = document.createElement(tag);
        element.textContent = value;
        into.append(element);
        return element;
      };
      if (!rows.length) appendText(statsVisits,"p",(!visitsSnap || !metricsSnap)
        ? "방문 상세를 일부 또는 전부 불러오지 못했습니다."
        : "이 날짜에 저장된 방문 상세 기록이 없습니다.").className = "stats-empty";
      let next = 0;
      const more = document.createElement("button");
      more.type = "button";
      const duration = ms => ms === null ? "기록 없음" : Math.round(ms/1000) + "초";
      function showNext() {
        for (const visit of rows.slice(next,next+50)) {
          const row = document.createElement("div");
          row.className = "stats-visit-entry";
          appendText(row,"strong",analytics.displayTime(visit.at));
          appendText(row,"span",visit.type + " · " + visit.source);
          if (visit.keyword) appendText(row,"span","확인된 유입 검색어: " + visit.keyword);
          if (visit.legacy) {
            const facts = [visit.device, visit.path, visit.referrer].filter(Boolean);
            appendText(row,"small",["이전 방문 기록 (중복 여부 미확인)",...facts].join(" · "));
          }
          else {
            appendText(row,"small","활성 탭 체류 " + duration(visit.dwell)
              + (visit.confirmed ? "" : " · 활동 미확인 (방문자 집계 제외)")
              + (visit.kakao ? " · 카카오톡 상담 클릭 " + visit.kakao + "회" : ""));
            if (visit.viewed.length) {
              const list = document.createElement("ul");
              for (const item of visit.viewed) appendText(list,"li",(titles.get(item.id) || "매물 "+item.id)
                + " · " + item.views + "회 · 매물 체류 " + duration(item.ms));
              row.append(list);
            }
            if (visit.anonymousDetails) appendText(row,"small","기존 상세 열람 " + visit.anonymousDetails + "회 (매물 식별 기록 없음)");
            if (!visit.viewed.length && !visit.anonymousDetails) appendText(row,"small","연결된 매물 열람 기록 없음");
          }
          statsVisits.insertBefore(row,more);
        }
        next += 50;
        more.hidden = next >= rows.length;
        more.textContent = "방문 기록 더 보기 (" + Math.max(rows.length-next,0) + "건 남음)";
      }
      if (rows.length) {
        statsVisits.append(more);
        more.addEventListener("click",showNext);
        showNext();
      }
    }
    if (statsSearches && !searchesSnap) statsSearches.textContent = "검색어 기록을 불러오지 못했습니다.";
    if (statsSearches && searchesSnap) {
      const grouped = new Map();
      (searchesSnap?.docs || []).forEach(doc => {
        const item = doc.data();
        const keyword = window.realtyshAnalytics?.safeKeyword(item.keyword);
        if (!keyword) return;
        const current = grouped.get(keyword) || { count: 0, latest: null };
        current.count += 1;
        const d = item.createdAt?.toDate ? item.createdAt.toDate() : null;
        if (d && (!current.latest || d > current.latest)) current.latest = d;
        grouped.set(keyword, current);
      });
      const rows = [...grouped.entries()].sort((a,b) => b[1].count-a[1].count || a[0].localeCompare(b[0], "ko"));
      if (!rows.length) {
        const empty=document.createElement("p"); empty.className="stats-empty";
        empty.textContent="이 기간에는 홈페이지 검색어 기록이 없습니다."; statsSearches.append(empty);
      } else {
        rows.forEach(([keyword, info], index) => {
          const row=document.createElement("div"); row.className="stats-list-row";
          const rank=document.createElement("span"); rank.className="stats-rank"; rank.textContent=String(index+1);
          const title=document.createElement("strong"); title.textContent=keyword;
          const count=document.createElement("b"); count.textContent=info.count + "회";
          const latest=document.createElement("small"); latest.className="search-latest";
          latest.textContent=info.latest ? "최근 " + analytics.displayTime(+info.latest) : "";
          row.append(rank,title,latest,count); statsSearches.append(row);
        });
      }
    }
    statsStatus.textContent = (first === last ? first : first + " ~ " + last) + " (한국시간)"
      + (m.classified && m.classified !== m.browserVisits ? " · 일부 방문 유형 미분류" : "")
      + (!visitsSnap || !metricsSnap || !searchesSnap || statsDocs.some(doc=>!doc) ? " · 일부 기록 조회 실패" : "");
  } catch (error) {
    if (request !== statsRequest || !isAdmin) return;
    console.error("날짜별 통계를 불러오지 못했습니다.", error);
    statsStatus.textContent="통계를 불러오지 못했습니다. Firestore 규칙을 확인해 주세요.";
  }
}

function openStatsDialog() {
  if (!isAdmin || !statsDialog || !statsDate) return;
  statsDate.max = getKoreaDateKey();
  statsDate.value = statsDate.value || statsDate.max;
  statsDialog.showModal(); loadStatsForDate(statsDate.value);
}

function syncAdminSharedFilesLink(raw) {
  document.getElementById("admin-shared-files")?.remove();
  if (!isAdmin || !adminAccess || typeof raw !== "string") return;
  let url;
  try { url = new URL(raw); } catch { return; }
  if (url.username || url.password || url.search || url.hash) return;
  const isFileShare = url.origin === "https://gofile.me" &&
    /^\/[A-Za-z0-9]{3,24}\/[A-Za-z0-9_-]{5,48}$/.test(url.pathname);
  const isQuickConnect = raw.trim() === raw &&
    /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.quickconnect\.to\/?$/i.test(raw) &&
    url.protocol === "https:" && !url.port && url.pathname === "/";
  if (!isFileShare && !isQuickConnect) return;
  const link = document.createElement("a");
  link.id = "admin-shared-files";
  link.className = "nav-text-button";
  link.textContent = "현진부동산 공유자료";
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  adminAccess.before(link);
}

function connectAdminAuth() {
  auth.onAuthStateChanged(async (user) => {
    if (statsOwner !== user?.uid) { statsCache.clear(); statsOwner = user?.uid; ++statsRequest; if (statsDialog?.open) statsDialog.close(); }
    isAdmin = false;
    syncAdminSharedFilesLink(null);
    if (user && !user.isAnonymous) {
      try {
        const adminSnapshot = await database.collection("admins").doc(user.uid).get();
        if (auth.currentUser?.uid !== user.uid) return;
        if (adminSnapshot.exists) {
          isAdmin = true;
          if (!adminSnapshot.metadata.fromCache) syncAdminSharedFilesLink(adminSnapshot.get("nasShareUrl"));
        } else {
          await auth.signOut();
          adminFormStatus.textContent = "관리자 권한이 확인되지 않는 계정입니다.";
          adminDialog.showModal();
        }
      } catch (error) {
        console.error("관리자 권한 확인에 실패했습니다.", error);
        adminFormStatus.textContent = "관리자 권한을 확인하지 못했습니다. Firestore 규칙을 확인해 주세요.";
      }
    }
    updateAdminControls();
    window.realtyshAnalytics?.start(database, () => !isAdmin);
  });
}

function setConnectionError(error) {
  console.warn("Firebase 게시판 연결에 실패했습니다.", error);
  const message = error.code === "permission-denied"
    ? "게시글 읽기 규칙을 확인해 주세요."
    : "Firebase 연결을 확인해 주세요.";
  setFirebaseStatus(message, "local");
}

function openPostForm(post = null) {
  if (!database || !isAdmin) {
    postFormStatus.textContent = isAdmin ? "Firebase 게시판 연결을 확인해 주세요." : "관리자 로그인 후 매물을 등록할 수 있습니다.";
    postDialog.showModal();
    return;
  }

  editingPostId = post?.id || null;
  delete postForm.dataset.sourceListingId;
  postForm.reset();
  const memo=postForm.elements.namedItem("privateMemo");const memoStatus=document.getElementById("private-memo-status");document.getElementById("private-memo-box").hidden=false;memo.disabled=!!post;memoStatus.textContent=post?"비밀메모 불러오는 중":"관리자 전용 저장";if(post){const id=post.id;database.collection("naverDrafts").doc("postMemo_"+id).get().then(snap=>{if(isAdmin&&editingPostId===id){memo.value=snap.data()?.memo||"";memo.disabled=false;memoStatus.textContent="관리자 전용 저장";}}).catch(()=>{if(editingPostId===id)memoStatus.textContent="비밀메모 조회 실패 — 다시 열어주세요";});}
  // 신규 등록 시 현재 보고 있는 매물 카테고리를 기본값으로 지정합니다.
  // 기존 매물 수정 시에는 저장된 매물 종류가 우선합니다.
  if (!post && selectedKind !== "all" && Object.hasOwn(postTypes, selectedKind)) {
    const propertyTypeField = postForm.elements.namedItem("propertyType");
    if (propertyTypeField) propertyTypeField.value = selectedKind;
  }
  postFormStatus.textContent = "";
  legalAdStatus.textContent = "";
  currentBrokerTable = post ? normalizePropertyTable(post.brokerTable) : normalizePropertyTable(defaultBrokerTable);
  renderBrokerTablePreview();
  postFormTitle.textContent = editingPostId ? "게시글 수정" : "매물 게시글 등록";
  setLegalFieldVisibility();
  savePostButton.textContent = editingPostId ? "수정 저장" : "게시글 등록";
  existingPostMedia.replaceChildren();
  existingPostMedia.hidden = true;
  selectedPhotoNames.textContent = "선택한 사진이 없습니다.";
  newPhotoPreview.replaceChildren();
  newPhotoPreview.hidden = true;

  if (post) {
    Object.entries(post).forEach(([key, value]) => {
      const field = postForm.elements.namedItem(key);
      if (field && typeof value === "string") field.value = value;
      if ((key === "featured" || key === "featuredPinned") && field) field.checked = Boolean(value);
    });
    fillLegalFieldsFromTable(post.propertyTable);
    setLegalFieldVisibility();
      const existingPhotos = Array.isArray(post.photoUrls) ? post.photoUrls : [];
    if (existingPhotos.length) {
      existingPostMedia.hidden = false;
      const currentRepresentative = post.representativePhotoUrl || existingPhotos[0] || "";
      existingPhotos.forEach((url, index) => {
        const card = document.createElement("div");
        card.className = "existing-photo-option";
        const image = document.createElement("img");
        image.src = safeImageUrl(url);
        image.alt = `기존 현장 사진 ${index + 1}`;
        const representativeLabel = document.createElement("label");
        representativeLabel.className = "photo-choice";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "representativePhoto";
        radio.value = `existing:${url}`;
        radio.checked = url === currentRepresentative;
        representativeLabel.append(radio, document.createTextNode("대표사진"));
        const removeLabel = document.createElement("label");
        removeLabel.className = "photo-choice photo-remove-choice";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.name = "removePhoto";
        checkbox.value = url;
        removeLabel.append(checkbox, document.createTextNode("삭제"));
        card.append(image, representativeLabel, removeLabel);
        existingPostMedia.append(card);
      });
    }
  }

  postDialog.showModal();
}

async function deletePost(postId) {
  if (!database || !isAdmin) return;
  if (!window.confirm("이 게시글을 삭제할까요? 삭제한 게시글은 복구할 수 없습니다.")) return;

  try {
    const batch=database.batch();batch.delete(database.collection("posts").doc(postId));batch.delete(database.collection("naverDrafts").doc("postMemo_"+postId));await batch.commit();
    ++listingRevision;
    posts = posts.filter(item => item.id !== postId);
    renderPosts();
    setFirebaseStatus("게시글을 삭제했습니다.", "connected");
  } catch (error) {
    setConnectionError(error);
    window.alert("게시글을 삭제하지 못했습니다. Firestore 연결과 규칙을 확인해 주세요.");
  }
}

function clearRequestedEditUrl() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("edit")) return;
  url.searchParams.delete("edit");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}
postDialog.addEventListener("close", clearRequestedEditUrl);
function handleRequestedEdit() {
  const requestedPostId = new URLSearchParams(window.location.search).get("edit");
  if (!requestedPostId || requestedEditHandled) return;

  const post = posts.find((entry) => entry.id === requestedPostId);
  if (!post || !isAdmin) return;
  requestedEditHandled = true;
  clearRequestedEditUrl();
  openPostForm(post);
}

async function waitForSearchDatabase(timeoutMs = 8000) {
  const started = Date.now();
  while (!database && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return database;
}

async function recordSearchKeyword(keyword) {
  const clean = window.realtyshAnalytics?.safeKeyword(keyword);
  if (!clean) return false;

  // Firebase 초기화가 늦는 휴대폰에서도 검색 기록이 빠지지 않도록 기다립니다.
  const db = await waitForSearchDatabase();
  if (!db) {
    console.warn("검색어 통계: Firestore 초기화 대기시간 초과");
    return false;
  }

  // 10초 이내 완전히 같은 검색어의 연속 중복만 막습니다.
  const dedupeKey = "hyunjin-last-search";
  const now = Date.now();
  try {
    const previous = JSON.parse(sessionStorage.getItem(dedupeKey) || "null");
    if (previous && previous.keyword === clean && now - Number(previous.time || 0) < 10000) return true;
  } catch {}

  const payload = {
    dateKey: getKoreaDateKey(),
    keyword: clean,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  // 일시적인 네트워크/초기화 지연까지 고려해 최대 3회 저장을 시도합니다.
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await db.collection("searchEvents").add(payload);
      try { sessionStorage.setItem(dedupeKey, JSON.stringify({ keyword: clean, time: now })); } catch {}

      return true;
    } catch (error) {
      lastError = error;
      console.warn(`검색어 통계 저장 실패 (${attempt}/3)`, error);
      await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
    }
  }
  console.error("검색어 통계 최종 저장 실패", lastError);
  return false;
}

const priceChoices = [0, 500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000, 120000, 150000, 200000, 300000, 500000, 1000000];
const areaChoices = [0, 20, 30, 40, 50, 60, 66, 75, 85, 99, 110, 132, 165, 200, 250, 330, 500, 660, 990, 1320, 1650, 3300, 10000];
const priceLabel = (price) => price < 10000 ? `${marketNumber.format(price)}만원`
  : `${Math.floor(price / 10000)}억${price % 10000 ? ` ${marketNumber.format(price % 10000)}만원` : "원"}`;
for (const control of marketPriceBounds) updateMarketOptions(control, "제한 없음", priceChoices.map((value) => [String(value), priceLabel(value)]));
for (const control of marketAreaBounds) updateMarketOptions(control, "제한 없음", areaChoices.map((value) => [String(value), `${marketNumber.format(value)}㎡ / ${marketNumber.format(value / 3.305785)}평`]));
marketRegion.addEventListener("change", () => {
  marketDong.value = "";
  refreshMarketDongOptions();
});
marketSort.addEventListener("change", sortMarketCards);
window.addEventListener("market-search-locations-ready", enrichMarketLocations);

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const price = marketPriceBounds.map((control) => control.value);
  const area = marketAreaBounds.map((control) => control.value);
  const reversed = ([min, max]) => min && max && Number(min) > Number(max);
  const invalid = reversed(price) ? marketPriceBounds : reversed(area) ? marketAreaBounds : null;
  marketSearchHelp.hidden = !invalid;
  if (invalid) {
    marketSearchHelp.textContent = `최대 ${invalid === marketPriceBounds ? "가격" : "면적"}은 최소값 이상으로 선택해 주세요.`;
    invalid[1].focus();
    return;
  }
  marketCriteria = { region: marketRegion.value, dong: marketDong.value, deal: searchDeal.value, price, area };
  selectedMapGroup = null;
  selectedMapListings = null;
  document.getElementById("map-clear").hidden = true;
  window.marketInfo?.close();
  updateListings();
  const searchLabel = [marketCriteria.region, marketCriteria.dong, dealTypes[marketCriteria.deal]].filter(Boolean).join(" ");
  if (searchLabel) void recordSearchKeyword(searchLabel);
});

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    showListings(button.dataset.filter);
    if (window.location.hash !== "#homes") window.history.pushState(null, "", "#homes");
  });
});

document.querySelectorAll('a[href="#homes"]').forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    showListings("all");
    if (window.location.hash !== "#homes") window.history.pushState(null, "", "#homes");
  });
});

document.querySelectorAll('a[href="#top"], a[href="#contact"]').forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    showHome();
    if (window.location.hash !== link.hash) window.history.pushState(null, "", link.hash);
    if (link.hash === "#contact") officeCardSection.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

function resetMarketSearch() {
  searchForm.reset();
  marketCriteria = { region: "", dong: "", deal: "all", price: ["", ""], area: ["", ""] };
  marketSort.value = "price-desc";
  marketSearchHelp.hidden = true;
  refreshMarketDongOptions();
}
function openLotteSignature() {
  resetMarketSearch();
  window.marketInfo?.close();
  showListings("lotteSignature");
}

document.querySelector(".lotte-listings-banner")?.addEventListener("click", (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== lotteSignatureHash) history.pushState(null, "", lotteSignatureHash);
  openLotteSignature();
  homesTitle.setAttribute("tabindex", "-1");
  homesTitle.focus({ preventScroll: true });
});

function restoreMarketRoute() {
  if (location.hash === lotteSignatureHash) openLotteSignature();
  else if (location.hash === "#homes") showListings("all");
  else {
    showHome();
    if (window.location.hash === "#contact") officeCardSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

document.getElementById("map-return-all").addEventListener("click", () => {
  showListings("all");
  if (location.hash !== "#homes") history.pushState(null, "", "#homes");
  homesTitle.setAttribute("tabindex", "-1");
  homesTitle.focus({ preventScroll: true });
});
window.addEventListener("popstate", restoreMarketRoute);
if (location.hash === lotteSignatureHash || location.hash === "#homes") restoreMarketRoute();

adminTodayStats?.addEventListener("click", openStatsDialog);
document.querySelector("#close-stats-dialog")?.addEventListener("click", () => statsDialog?.close());
statsDate?.addEventListener("change", () => { if (statsDate.value) loadStatsForDate(statsDate.value); });
statsPeriod?.addEventListener("change", () => { if (statsDate?.value) loadStatsForDate(statsDate.value); });

postCreateButton.addEventListener("click", () => openPostForm());

adminAccess.addEventListener("click", async () => {
  mainNav.classList.remove("is-open");
  menuToggle.setAttribute("aria-expanded", "false");
  if (isAdmin) {
    try {
      await auth.signOut();
      adminFormStatus.textContent = "";
    } catch (error) {
      console.error("관리자 로그아웃에 실패했습니다.", error);
      setFirebaseStatus("관리자 로그아웃에 실패했습니다.", "local");
    }
    return;
  }
  adminForm.reset();
  adminFormStatus.textContent = "";
  adminDialog.showModal();
});

document.querySelector("#close-admin-dialog").addEventListener("click", () => adminDialog.close());
document.querySelector("#cancel-admin-login").addEventListener("click", () => adminDialog.close());

adminForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!auth) {
    adminFormStatus.textContent = "Firebase 설정을 완료해야 관리자 로그인을 사용할 수 있습니다.";
    return;
  }
  const submitButton = document.querySelector("#admin-login-submit");
  const formData = new FormData(adminForm);
  submitButton.disabled = true;
  adminFormStatus.textContent = "로그인 중입니다.";
  try {
    const credential = await auth.signInWithEmailAndPassword(formData.get("email").trim(), formData.get("password"));
    const adminSnapshot = await database.collection("admins").doc(credential.user.uid).get();
    if (!adminSnapshot.exists) {
      await auth.signOut();
      adminFormStatus.textContent = "관리자 권한이 없는 계정입니다.";
      return;
    }
    adminDialog.close();
    adminForm.reset();
  } catch (error) {
    console.error("관리자 로그인에 실패했습니다.", error);
    adminFormStatus.textContent = error.code === "auth/invalid-credential"
      ? "이메일 또는 비밀번호를 확인해 주세요."
      : "로그인에 실패했습니다. Firebase Authentication 설정을 확인해 주세요.";
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#close-post-form").addEventListener("click", () => postDialog.close());
document.querySelector("#cancel-post-form").addEventListener("click", () => postDialog.close());

photosInput.addEventListener("change", () => {
  const files = [...photosInput.files];
  selectedPhotoNames.textContent = files.length
    ? `${files.length}장 선택됨: ${files.map((file) => file.name).join(", ")}`
    : "선택한 사진이 없습니다.";
});

function validateImageFiles(files, maxCount = Infinity) {
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (files.length > maxCount) return `사진은 최대 ${maxCount}장까지 업로드할 수 있습니다.`;
  if (files.some((file) => !allowedTypes.includes(file.type))) return "JPG, PNG 또는 WEBP 이미지 파일만 업로드할 수 있습니다.";
  if (files.some((file) => file.size > 10 * 1024 * 1024)) return "이미지 파일은 각각 10MB 이하로 선택해 주세요.";
  return "";
}

function normalizePropertyTable(value) {
  if (!Array.isArray(value)) return [];
  const rows = value
    .map((row) => Array.isArray(row) ? row : row?.cells)
    .filter(Array.isArray)
    .map((row) => row.map((cell) => (cell == null ? "" : String(cell))));
  const columnCount = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) => Array.from({ length: columnCount }, (_, index) => row[index] || ""));
}

function serializePropertyTable(table) {
  return table.map((cells) => ({ cells }));
}

function parsePastedPropertyTable(value) {
  let text = value.replace(/\r\n?/g, "\n");
  if (text.endsWith("\n")) text = text.slice(0, -1);
  if (!text) return [];

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (inQuotes && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (inQuotes) {
        inQuotes = false;
      } else if (cell.length === 0) {
        inQuotes = true;
      } else {
        cell += character;
      }
    } else if (character === "\t" && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if (character === "\n" && !inQuotes) {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  row.push(cell);
  rows.push(row);

  const columnCount = Math.max(0, ...rows.map((entry) => entry.length));
  return rows.map((entry) => Array.from({ length: columnCount }, (_, index) => entry[index] || ""));
}

function validatePropertyTable(table) {
  if (table.length > 100) return "매물정보표는 최대 100행까지 입력할 수 있습니다.";
  if ((table[0]?.length || 0) > 20) return "매물정보표는 최대 20열까지 입력할 수 있습니다.";
  const characterCount = table.reduce((total, row) => total + row.reduce((sum, cell) => sum + cell.length, 0), 0);
  if (table.some((row) => row.some((cell) => cell.length > 500)) || characterCount > 20000) {
    return "표 셀은 각각 500자, 전체 20,000자 이내로 입력해 주세요.";
  }
  return "";
}

function renderBrokerTablePreview() {
  brokerTablePreview.replaceChildren();
  currentBrokerTable.forEach((row, rowIndex) => {
    const tableRow = document.createElement("tr");
    row.forEach((value, columnIndex) => {
      const cell = document.createElement(columnIndex % 2 === 0 ? "th" : "td");
      cell.textContent = value;
      cell.contentEditable = "true";
      cell.spellcheck = false;
      cell.dataset.row = String(rowIndex);
      cell.dataset.column = String(columnIndex);
      cell.setAttribute("aria-label", `${rowIndex + 1}행 ${columnIndex + 1}열`);
      tableRow.append(cell);
    });
    brokerTablePreview.append(tableRow);
  });
}

brokerTablePreview.addEventListener("input", (event) => {
  const cell = event.target.closest("[data-row][data-column]");
  if (!cell) return;
  currentBrokerTable[Number(cell.dataset.row)][Number(cell.dataset.column)] = cell.textContent;
});

const legalManagedLabels = new Set(["입주일 협의","준공인가일","현황 출입","건축물대장 표제부",
  "면적","건축물 용도","총 층수","해당 층","사용승인일 등","방 수","욕실 수","입주 가능일","주차대수","관리비","방향",
  "관리비 세부내역","지목","용도지역","도로접면","토지면적","건물면적","공장·창고 사양",
  "분양 대상 종류","단지·사업명","입주 예정","분양가","프리미엄 P","동·호/층 정보"
]);

const legalTypeConfig = {
  apartment: { group:"residential", note:"아파트: 주거용 건축물 광고 필수사항을 빠짐없이 입력합니다. 방향은 거실 또는 안방 기준을 함께 표시합니다." },
  house: { group:"residential", note:"주택: 주거용 건축물 광고 필수사항을 빠짐없이 입력합니다. 대장상 용도와 면적을 확인해 주세요." },
  commercial: { group:"nonres", note:"상가: 비주거용 건축물 기준으로 입력합니다. 방향은 주된 출입구 기준으로 표시합니다." },
  warehouse: { group:"warehouse", note:"공장·창고: 비주거용 건축물 필수사항에 더해 토지·건물면적, 층고·전력 등 실무정보를 함께 관리합니다." },
  land: { group:"land", note:"토지: 토지 광고에 맞춰 면적·지목을 확인하고, 용도지역·도로접면은 실무 확인정보로 관리합니다." },
  presale: { group:"presale", note:"분양권: 완성된 기존 건축물과 동일한 항목을 억지로 요구하지 않고, 권리의 대상·면적·가격·사업명·입주예정 등 분양권 정보 중심으로 확인합니다." },
  other: { group:"nonres", note:"기타 건축물: 실제 중개대상물의 법적 종류를 먼저 확인한 뒤 해당 표시사항을 입력해 주세요." }
};

function setLegalFieldVisibility() {
  const type = postForm.elements.namedItem("propertyType").value;
  const group = (legalTypeConfig[type] || legalTypeConfig.other).group;
  document.querySelectorAll(".legal-residential,.legal-nonres,.legal-warehouse,.legal-land,.legal-presale").forEach(el => { el.hidden = true; });
  if(group === "residential") document.querySelectorAll(".legal-residential").forEach(el => { el.hidden=false; });
  if(group === "nonres") document.querySelectorAll(".legal-nonres").forEach(el => { el.hidden=false; });
  if(group === "warehouse") document.querySelectorAll(".legal-nonres,.legal-warehouse").forEach(el => { el.hidden=false; });
  if(group === "land") document.querySelectorAll(".legal-land").forEach(el => { el.hidden=false; });
  if(group === "presale") document.querySelectorAll(".legal-presale").forEach(el => { el.hidden=false; });
  const note=document.querySelector("#legal-ad-type-note"); if(note) note.textContent=(legalTypeConfig[type]||legalTypeConfig.other).note;
}

function tableValue(table, label) {
  for (const row of normalizePropertyTable(table)) {
    for (let i = 0; i < row.length - 1; i += 2) if (row[i].trim() === label) return row[i + 1].trim();
  }
  return "";
}

function fillLegalFieldsFromTable(table) {
  const mapping={legalArea:"면적",landCategory:"지목",zoning:"용도지역",roadAccess:"도로접면",siteArea:"토지면적",buildingArea:"건물면적",factorySpecs:"공장·창고 사양",presaleUse:"분양 대상 종류",complexName:"단지·사업명",expectedMoveIn:"입주 예정",salePrice:"분양가",premium:"프리미엄 P",unitInfo:"동·호/층 정보",presaleTotalFloors:"총 층수",presaleRoomCount:"방 수",presaleBathroomCount:"욕실 수",presaleParking:"주차대수",presaleManagementFee:"관리비"};
  Object.entries(mapping).forEach(([name,label])=>{const f=postForm.elements.namedItem(name);if(f)f.value=tableValue(table,label);});
  const residential={buildingUse:"건축물 용도",totalFloors:"총 층수",currentFloor:"해당 층",approvalDate:"사용승인일 등",roomCount:"방 수",bathroomCount:"욕실 수",moveInDate:"입주 가능일",parking:"주차대수",managementFee:"관리비",managementFeeDetails:"관리비 세부내역"};
  const nonres={nonresBuildingUse:"건축물 용도",nonresTotalFloors:"총 층수",nonresCurrentFloor:"해당 층",nonresActualAccess:"현황 출입",nonresCoverFloorNote:"건축물대장 표제부",nonresApprovalDate:"사용승인일 등",nonresRoomCount:"방 수",nonresBathroomCount:"욕실 수",nonresMoveInDate:"입주 가능일",nonresParking:"주차대수",nonresManagementFee:"관리비"};
  [residential,nonres].forEach(m=>Object.entries(m).forEach(([name,label])=>{const f=postForm.elements.namedItem(name);if(f)f.value=tableValue(table,label);}));
  const eungyeFirstLease = isEungyeFirstLease(new FormData(postForm));
  const constructionApproval = tableValue(table,"준공인가일");
  const approvalField = postForm.elements.namedItem("approvalDate");
  if(eungyeFirstLease && approvalField && !approvalField.value && /^\d{4}-\d{2}-\d{2}$/.test(constructionApproval)) approvalField.value = `준공인가일 ${constructionApproval}`;
  for (const [dateField, flagField] of [["moveInDate","moveInNegotiable"],["nonresMoveInDate","nonresMoveInNegotiable"]]) {
    const dateInput=postForm.elements.namedItem(dateField), flag=postForm.elements.namedItem(flagField);
    const moveText=tableValue(table,"입주 가능일");
    const move=eungyeFirstLease && dateField==="moveInDate" && moveText===EUNGYE_MOVE_TEXT ? { value: EUNGYE_MOVE_TEXT, negotiable: true } : parseListingMoveIn(moveText);
    if(dateInput && move) dateInput.value=move.value;
    if(flag) flag.checked=move?.negotiable===true || tableValue(table,"입주일 협의")==="가능";
  }
  const directionText=tableValue(table,"방향"); const dm=directionText.match(/^(동향|서향|남향|북향|북동향|남동향|남서향|북서향)(?:\s*\((.+)\))?$/);
  ["direction","nonresDirection","presaleDirection"].forEach(n=>{const f=postForm.elements.namedItem(n);if(f)f.value=dm?.[1]||"";});
  ["directionBasis","nonresDirectionBasis","presaleDirectionBasis"].forEach(n=>{const f=postForm.elements.namedItem(n);if(f)f.value=dm?.[2]||"";});
}

function stripLegalRows(table) { return normalizePropertyTable(table).filter(row => !legalManagedLabels.has((row[0]||"").trim())); }
function requiredValue(fd,name,label){ if(!String(fd.get(name)||"").trim() || /^(미확인|확인 필요|확인필요|미정|문의|정보 없음|-)$/ .test(String(fd.get(name)||"").trim())) return `${label}을(를) 입력해 주세요.`; return ""; }
function validateSquareMeters(value,label="면적") {
  const text=String(value||"").trim();
  if(!text) return `${label}을(를) 입력해 주세요.`;
  if(!/[0-9]/.test(text) || !/(㎡|m²|m2)/i.test(text)) return `${label}은(는) 숫자와 제곱미터(㎡) 단위를 함께 입력해 주세요. 예: 전용 75.9㎡`;
  return "";
}

function normalizeSqmValue(value) {
  const text=String(value||"").trim();
  if(!text) return "";
  return /(㎡|m²|m2)/i.test(text) ? text : `${text}㎡`;
}

function parseListingMoveIn(value) {
  const text = String(value ?? "").trim();
  const suffix = /\s*\(?협의\s*(?:가능)?\)?$/;
  const date = text.replace(suffix, "").replace(/\s+이후$/, "").trim();
  const negotiable = suffix.test(text);
  if (/^즉시\s*입주(?:\s*가능)?$/.test(date)) return { value: "즉시입주", negotiable };
  const match = date.match(/^(\d{4})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})\s*(?:일)?$/);
  if (match) {
    const [, year, month, day] = match.map(Number);
    const dayValue = new Date(Date.UTC(year, month - 1, day));
    if (year >= 1800 && dayValue.getUTCFullYear() === year && dayValue.getUTCMonth() === month - 1 && dayValue.getUTCDate() === day)
      return { value: dayValue.toISOString().slice(0, 10), negotiable };
  }
  if (negotiable && /^(?:18|19|20|21)\d{2}년\s*(?:0?[1-9]|1[0-2])월\s*(?:초순|중순|하순)$/.test(date))
    return { value: date, negotiable };
  return null;
}

const EUNGYE_MOVE_TEXT = "첫 입주, 일정 협의";
function isEungyeFirstLease(fd) {
  const read = key => String(fd.get(key) || "").trim();
  return read("propertyType")==="apartment" && read("dealType")==="lease"
    && /은계\s*에피트/.test(`${read("title")} ${read("location")}`)
    && /(?:은행동\s*699(?![\d-])|시흥대로\s*1074번길\s*16(?![\d-]))/.test(read("location"));
}

const JETTY_ACCESS_TEXT = "현황상 1층(지상에서 바로 출입)";

function validateJettyFloorEvidence(fd) {
  const read = key => String(fd.get(key) || "").trim();
  const compact = key => read(key).replace(/\s+/g, "");
  const access = read("nonresActualAccess"), cover = read("nonresCoverFloorNote");
  const place = read("location");
  const jetty = read("propertyType") === "commercial"
    && /(?:제티|\bT)\s*동/i.test(`${read("title")} ${place}`)
    && /(?:대야동\s*693(?![\d-])|수인로\s*3312번길\s*16(?![\d-]))/.test(place);
  if (!jetty) return access || cover ? "현황 출입과 표제부 예외는 해당 제티동 상가에만 입력할 수 있습니다." : "";
  if (!access && !cover && !/^지하\s*3\s*층/.test(read("nonresCurrentFloor"))) return "";
  if (!/^지하3층(?:\(전유부\))?$/.test(compact("nonresCurrentFloor")))
    return "제티동 상가의 해당 층은 전유부 기준 지하 3층으로 입력해 주세요.";
  if (!/^지상6층(?:\(제티동\))?$/.test(compact("nonresTotalFloors")))
    return "제티동 상가의 지상 층수는 지상 6층으로 입력해 주세요.";
  if (compact("nonresActualAccess") !== JETTY_ACCESS_TEXT.replace(/\s+/g, "") || !/^지하2층표기\(전유부(?:의해당층)?지하3층과별도\)$/.test(compact("nonresCoverFloorNote")))
    return "제티동 상가의 현황 출입과 표제부 지하 층수를 각각 확인해 주세요.";
  return "";
}

function validateLegalAd(fd) {
  const type=fd.get("propertyType"), group=(legalTypeConfig[type]||legalTypeConfig.other).group;

  // 기존 공장·창고 매물은 별도 '면적' 칸이 비어 있어도
  // 토지면적/건물면적이 있으면 그것을 법정 면적 정보로 인정한다.
  if(group==="warehouse" && !(fd.get("legalArea")||"").trim()) {
    const site=normalizeSqmValue(fd.get("siteArea"));
    const building=normalizeSqmValue(fd.get("buildingArea"));
    if(site || building) fd.set("legalArea", [site&&`토지 ${site}`, building&&`건물 ${building}`].filter(Boolean).join(" / "));
  }
  // 토지는 토지면적이 있으면 별도 면적 칸을 다시 입력하지 않아도 된다.
  if(group==="land" && !(fd.get("legalArea")||"").trim()) {
    const site=normalizeSqmValue(fd.get("siteArea"));
    if(site) fd.set("legalArea", site);
  }

  let err=validateSquareMeters(fd.get("legalArea"),"면적"); if(err)return err;
  if(!fd.get("legalAdConfirmed")) return "표시·광고 내용 확인란에 체크해 주세요.";
  const price=(fd.get("price")||"").trim(); if(/문의|협의|부터|이상|이하|~|∼/.test(price)) return "가격은 '문의/협의/범위'가 아닌 현재 거래예정 단일가격으로 입력해 주세요.";
  if(group==="land") return requiredValue(fd,"landCategory","지목");
  if(group==="warehouse") {
    for (const [name,label] of [["siteArea","토지면적"],["buildingArea","건물면적"]]) {
      const v=normalizeSqmValue(fd.get(name));
      if(v){ fd.set(name,v); err=validateSquareMeters(v,label); if(err)return err; }
    }
  }
  if(group==="presale") { for(const x of [["presaleUse","분양 대상 종류"],["complexName","단지·사업명"],["expectedMoveIn","입주 예정"]]){err=requiredValue(fd,...x);if(err)return err;} return ""; }
  const prefix=group==="residential"?"":"nonres";
  const names=group==="residential"?
    [["buildingUse","건축물 용도"],["totalFloors","총 층수"],["currentFloor","해당 층"],["approvalDate","사용승인일 등"],["roomCount","방 수"],["bathroomCount","욕실 수"],["moveInDate","입주 가능일"],["parking","주차대수"],["managementFee","관리비"],["direction","방향"],["directionBasis","방향 기준"]]:
    [["nonresBuildingUse","건축물 용도"],["nonresTotalFloors","총 층수"],["nonresCurrentFloor","해당 층"],["nonresApprovalDate","사용승인일 등"],["nonresBathroomCount","욕실 수"],["nonresMoveInDate","입주 가능일"],["nonresParking","주차대수"],["nonresDirection","방향"],["nonresDirectionBasis","방향 기준"]];
  for(const x of names){err=requiredValue(fd,...x);if(err)return err;}
  const read = n => String(fd.get(n)||"").trim();
  const use = read(group==="residential"?"buildingUse":"nonresBuildingUse");
  if(type==="apartment" && /단독주택|다가구|다세대|연립주택/.test(use)) return "아파트와 건축물 용도가 일치하지 않습니다.";
  if(type==="house" && /아파트/.test(use)) return "아파트는 매물 종류에서 아파트를 선택해 주세요.";
  if(group==="nonres" && /공동주택|단독주택|다세대주택|연립주택|다가구주택/.test(use)) return "주거용 매물 종류와 건축물 용도를 확인해 주세요.";
  err=validateJettyFloorEvidence(fd); if(err)return err;
  const floorNumber = v => /^\d+\s*층?$/.test(v) ? parseInt(v,10) : null;
  const total = floorNumber(read(group==="residential"?"totalFloors":"nonresTotalFloors"));
  const current = floorNumber(read(group==="residential"?"currentFloor":"nonresCurrentFloor"));
  if(total!==null && current!==null && (total<1 || current>total || current<1)) return "총 층수와 해당 층을 확인해 주세요.";
  const area=read("legalArea");
  const exclusive=area.match(/전용\s*([\d,.]+)/), supply=area.match(/공급\s*([\d,.]+)/);
  if(exclusive && supply && Number(exclusive[1].replace(/,/g,""))>Number(supply[1].replace(/,/g,""))) return "전용면적이 공급면적보다 큽니다.";
  const moveField=group==="residential"?"moveInDate":"nonresMoveInDate";
  const moveFlag=group==="residential"?"moveInNegotiable":"nonresMoveInNegotiable";
  const firstEungyeMove=isEungyeFirstLease(fd) && read(moveField)===EUNGYE_MOVE_TEXT;
  const move=firstEungyeMove ? { value: EUNGYE_MOVE_TEXT, negotiable: true } : parseListingMoveIn(read(moveField));
  if(!move) return "입주 가능일은 즉시입주 또는 실제 날짜로 입력해 주세요.";
  fd.set(moveField, move.value);
  if(move.negotiable) fd.set(moveFlag, "on");
  if(group==="residential"){
    const fee=read("managementFee");
    const feeDetails=read("managementFeeDetails");
    if(fee==="입주 전으로 미확정"){
      if(!isEungyeFirstLease(fd) || !/입주\s*전/.test(feeDetails) || !/미\s*(?:확정|정|부과)/.test(feeDetails))
        return "은계 에피트 첫 입주 전 관리비 미확정 사유를 확인해 주세요.";
    }else if(fee==="확인 불가"){
      if(!/신축|첫\s*입주/.test(feeDetails) || !/확인\s*(?:불가|어려)|미\s*(?:정|부과)/.test(feeDetails))
        return "신축 관리비를 확인할 수 없는 실제 사유를 입력해 주세요.";
    }else if(!/^(없음|0\s*원)$/.test(fee) && !/월|정액/.test(fee)){
      return "관리비는 월 기준 금액으로 입력해 주세요.";
    }
  }
  if(group==="residential" && !String(fd.get("managementFeeDetails")||"").trim() && !/^(없음|0\s*원)$/.test(String(fd.get("managementFee")||"").trim())) return "관리비 포함 항목 및 세부내역을 확인해 입력해 주세요.";
  return "";
}

function buildLegalRows(fd) {
  const type=fd.get("propertyType"), group=(legalTypeConfig[type]||legalTypeConfig.other).group, rows=[["면적",(fd.get("legalArea")||"").trim()]];
  if(group==="land") rows.push(["지목",fd.get("landCategory")||""],["용도지역",fd.get("zoning")||""],["도로접면",fd.get("roadAccess")||""]);
  else if(group==="presale") rows.push(["분양 대상 종류",fd.get("presaleUse")||""],["단지·사업명",fd.get("complexName")||""],["입주 예정",fd.get("expectedMoveIn")||""],["분양가",fd.get("salePrice")||""],["프리미엄 P",fd.get("premium")||""],["동·호/층 정보",fd.get("unitInfo")||""],["총 층수",fd.get("presaleTotalFloors")||""],["방향",(fd.get("presaleDirection")||"") ? `${fd.get("presaleDirection")} (${fd.get("presaleDirectionBasis")||"기준 미입력"})` : ""],["방 수",fd.get("presaleRoomCount")||""],["욕실 수",fd.get("presaleBathroomCount")||""],["주차대수",fd.get("presaleParking")||""],["관리비",fd.get("presaleManagementFee")||""]);
  else {
    const pre=group==="residential"?"":"nonres"; const get=n=>fd.get(pre+n)||"";
    const constructionApproval=isEungyeFirstLease(fd) && /^준공인가일 (\d{4}-\d{2}-\d{2})$/.exec(get("approvalDate"));
    rows.push(["건축물 용도",get(group==="residential"?"buildingUse":"BuildingUse")],["총 층수",get(group==="residential"?"totalFloors":"TotalFloors")],["해당 층",get(group==="residential"?"currentFloor":"CurrentFloor")],constructionApproval ? ["준공인가일",constructionApproval[1]] : ["사용승인일 등",get(group==="residential"?"approvalDate":"ApprovalDate")],["방 수",get(group==="residential"?"roomCount":"RoomCount")],["욕실 수",get(group==="residential"?"bathroomCount":"BathroomCount")],["입주 가능일",get(group==="residential"?"moveInDate":"MoveInDate")],["주차대수",get(group==="residential"?"parking":"Parking")],["관리비",get(group==="residential"?"managementFee":"ManagementFee")],...(group==="residential" && (fd.get("managementFeeDetails")||"").trim() ? [["관리비 세부내역",fd.get("managementFeeDetails")]] : []),["방향",`${get(group==="residential"?"direction":"Direction")} (${get(group==="residential"?"directionBasis":"DirectionBasis")})`]);
    if(fd.get(group==="residential"?"moveInNegotiable":"nonresMoveInNegotiable")) rows.push(["입주일 협의","가능"]);
    if(group==="warehouse") { const sa=fd.get("siteArea")||"", ba=fd.get("buildingArea")||""; rows.push(["토지면적",sa],["건물면적",ba],["공장·창고 사양",fd.get("factorySpecs")||""]); }
  }
  if(type==="commercial" && fd.get("nonresActualAccess") && fd.get("nonresCoverFloorNote"))
    rows.push(["현황 출입",fd.get("nonresActualAccess")],["건축물대장 표제부",fd.get("nonresCoverFloorNote")]);
  return rows.filter(r=>String(r[1]).trim());
}

postForm.elements.namedItem("propertyType").addEventListener("change", setLegalFieldVisibility);

// Mark only new listing photos, before they leave the administrator's browser.
function drawListingWatermark(ctx, width, height) {
  const label = "현진공인중개사사무소";
  ctx.save();
  ctx.font = '700 100px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif';
  const scale = Math.min(0.46 * width / ctx.measureText(label).width, height * 0.078 / 100);
  ctx.translate(width / 2, height * 0.59);
  ctx.scale(scale, scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(40,40,40,0.62)";
  ctx.shadowBlur = Math.max(1, scale * 5);
  ctx.shadowOffsetY = Math.max(1, scale * 3);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "rgba(60,60,60,0.25)";
  ctx.strokeText(label, 0, 0);
  ctx.fillStyle = "rgba(255,255,255,0.30)";
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

async function markNewListingPhoto(file) {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const ratio = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    drawListingWatermark(ctx, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.91));
    if (!blob || !blob.size || blob.size > 10 * 1024 * 1024) throw new Error("size");
    return new File([blob], "listing.jpg", { type: "image/jpeg" });
  } catch {
    const error = new Error(file.name + ": 워터마크를 넣지 못해 사진 등록을 중단했습니다. JPG 사진으로 다시 시도해 주세요.");
    error.name = "CloudinaryUploadError";
    throw error;
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

async function uploadImage(file) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", "realtysh_upload");

  const createUploadError = (message) => {
    const error = new Error(`${file.name}: ${message}`);
    error.name = "CloudinaryUploadError";
    return error;
  };

  let response;
  try {
    response = await fetch("https://api.cloudinary.com/v1_1/lcrmc4u0/image/upload", {
      method: "POST",
      body: formData
    });
  } catch {
    throw createUploadError("Cloudinary에 연결하지 못했습니다. 네트워크를 확인해 주세요.");
  }

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw createUploadError(result?.error?.message || `Cloudinary 업로드 실패 (${response.status})`);
  }
  if (typeof result?.secure_url !== "string" || !result.secure_url.startsWith("https://res.cloudinary.com/")) {
    throw createUploadError("Cloudinary에서 유효한 보안 이미지 주소를 받지 못했습니다.");
  }
  return result.secure_url;
}

postForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!database || !isAdmin) {
    postFormStatus.textContent = !isAdmin
      ? "관리자 로그인 후 매물을 등록할 수 있습니다."
      : "Firestore 연결을 확인해 주세요.";
    return;
  }

  if(postForm.elements.namedItem("privateMemo").disabled){postFormStatus.textContent="비밀메모 조회가 완료되지 않았습니다.";return;}
  const formData = new FormData(postForm);
  const rawFeature = String(formData.get("listingFeature") || "").trim();
  const listingFeature = window.realtyshPrivacy.listingFeature(rawFeature);
  if (rawFeature && !listingFeature) {
    postFormStatus.textContent = "매물특징은 한 줄, 120자 이내로 입력하고 호수·개인 연락처·비밀메모는 제외해 주세요.";
    postForm.elements.namedItem("listingFeature").focus();
    return;
  }
  const sourceListingId = postForm.dataset.sourceListingId || "";
  if (sourceListingId && (!/^[0-9]{1,20}$/.test(sourceListingId)
      || posts.some(p => p.id !== editingPostId && (String(p.sourceListingId || "") === sourceListingId || p.id === "naver-" + sourceListingId)))) {
    postFormStatus.textContent = "네이버 매물번호가 잘못되었거나 기존 게시글에 사용 중입니다.";
    return;
  }
  const invalidLegalAd = validateLegalAd(formData);
  legalAdStatus.textContent = invalidLegalAd;
  if (invalidLegalAd) return;
  const photoFiles = [...photosInput.files];
  const representativeChoice = formData.get("representativePhoto") || "";
  const currentPost = editingPostId ? posts.find((post) => post.id === editingPostId) : null;
  const removedPhotos = new Set(formData.getAll("removePhoto"));
  const currentPhotoUrls = Array.isArray(currentPost?.photoUrls) ? currentPost.photoUrls : [];
  const keptPhotoCount = currentPhotoUrls.filter((url) => !removedPhotos.has(url)).length;
  const invalidPhotos = validateImageFiles(photoFiles, Math.max(0, 20 - keptPhotoCount));
  if (invalidPhotos) {
    postFormStatus.textContent = invalidPhotos;
    return;
  }
  const youtubeUrl = formData.get("youtubeUrl").trim();
  if (youtubeUrl) {
    try {
      const url = new URL(youtubeUrl);
      if (!["youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"].includes(url.hostname)) throw new Error("Invalid YouTube URL");
    } catch {
      postFormStatus.textContent = "올바른 YouTube 영상 URL을 입력해 주세요.";
      return;
    }
  }
  const wantsFeatured = formData.get("featured") === "on";
  const wantsPinned = wantsFeatured && formData.get("featuredPinned") === "on";
  if (wantsFeatured) {
    const otherFeaturedCount = posts.filter((post) => post.featured && post.id !== editingPostId).length;
    if (otherFeaturedCount >= 12) {
      postFormStatus.textContent = "추천매물은 최대 12개입니다. 기존 추천매물의 체크를 먼저 해제해 주세요.";
      alert("추천매물 12개를 초과했습니다. 기존 추천매물의 체크를 먼저 해제해 주세요.");
      return;
    }
  }
  const postData = {
    title: formData.get("title").trim(),
    propertyType: formData.get("propertyType"),
    dealType: formData.get("dealType"),
    price: formData.get("price").trim(),
    location: formData.get("location").trim(),
    description: String(formData.get("description") || ""),
    listingFeature,
    ...(sourceListingId ? { sourceListingId } : {}),
    youtubeUrl,
    photoUrls: currentPhotoUrls,
    propertyTable: serializePropertyTable(buildLegalRows(formData)),
    brokerTable: serializePropertyTable(normalizePropertyTable(currentBrokerTable)),
    featured: wantsFeatured,
    featuredPinned: wantsPinned
  };
  postData.photoUrls = postData.photoUrls.filter((url) => !removedPhotos.has(url));

  if (editingPostId && postForm.elements.namedItem("privateMemo")?.disabled) {
    postFormStatus.textContent = "비밀메모 확인을 마친 뒤 저장해 주세요.";
    return;
  }
  savePostButton.disabled = true;
  postFormStatus.textContent = "저장 중입니다.";

  try {
    const postReference = editingPostId
      ? database.collection("posts").doc(editingPostId)
      : database.collection("posts").doc();
    const uploadedUrls = [];
    for (const file of photoFiles) {
      postFormStatus.textContent = `사진 업로드 중입니다... (${file.name})`;
      const uploadedUrl = await uploadImage(await markNewListingPhoto(file));
      uploadedUrls.push(uploadedUrl);
      postData.photoUrls.push(uploadedUrl);
    }
    let representativePhotoUrl = "";
    if (representativeChoice.startsWith("existing:")) representativePhotoUrl = representativeChoice.slice(9);
    if (representativeChoice.startsWith("new:")) representativePhotoUrl = uploadedUrls[Number(representativeChoice.slice(4))] || "";
    if (!postData.photoUrls.includes(representativePhotoUrl)) representativePhotoUrl = postData.photoUrls[0] || "";
    postData.representativePhotoUrl = representativePhotoUrl;
    postData.imageUrl = representativePhotoUrl || (currentPhotoUrls.length ? "" : currentPost?.imageUrl || "");
    const timestamp = firebase.firestore.FieldValue.serverTimestamp();
    Object.assign(postData, window.realtyshPrivacy.cleanData(postData));
    const memoRef=database.collection("naverDrafts").doc("postMemo_"+postReference.id);
    const memoData={memo:window.realtyshPrivacy.clean(formData.get("privateMemo")||""),postId:postReference.id};
    if (wantsPinned) {
      const batch = database.batch();
      batch.set(memoRef,memoData,{merge:true});
      posts.filter((item) => item.featuredPinned && item.id !== postReference.id).forEach((item) => {
        batch.update(database.collection("posts").doc(item.id), { featuredPinned: false });
      });
      if (editingPostId) {
        batch.update(postReference, { ...postData, updatedAt: timestamp });
      } else {
        batch.set(postReference, { ...postData, createdAt: timestamp, updatedAt: timestamp });
      }
      await batch.commit();
      setFirebaseStatus(editingPostId ? "게시글을 수정했습니다." : "게시글을 등록했습니다.", "connected");
    } else if (editingPostId) {
      const batch=database.batch();batch.update(postReference,{...postData,updatedAt:timestamp});batch.set(memoRef,memoData,{merge:true});await batch.commit();
      setFirebaseStatus("게시글을 수정했습니다.", "connected");
    } else {
      const batch=database.batch();batch.set(postReference,{...postData,createdAt:timestamp,updatedAt:timestamp});batch.set(memoRef,memoData,{merge:true});await batch.commit();
      setFirebaseStatus("게시글을 등록했습니다.", "connected");
    }
    ++listingRevision;
    const touch = firebase.firestore.Timestamp.now();
    const saved = {...currentPost,...postData,id:postReference.id,createdAt:currentPost?.createdAt || touch,updatedAt:touch};
    const others = posts.filter(item => item.id !== saved.id).map(item => wantsPinned && item.featuredPinned ? {...item,featuredPinned:false}:item);
    posts = editingPostId ? posts.map(item => item.id === saved.id ? saved : wantsPinned && item.featuredPinned ? {...item,featuredPinned:false} : item) : [saved,...others];
    postDialog.close();
    clearRequestedEditUrl();
    renderPosts();
    postForm.reset();
    legalAdStatus.textContent = "";
    editingPostId = null;
  } catch (error) {
    if (error.name === "CloudinaryUploadError") {
      console.error("Cloudinary 현장 사진 업로드에 실패했습니다.", error);
      postFormStatus.textContent = `이미지 업로드에 실패했습니다. Firestore에는 저장하지 않았습니다. ${error.message}`;
    } else {
      console.error("Firestore 게시글 저장에 실패했습니다.", {
        code: error.code || "unknown",
        message: error.message || "상세 오류 메시지가 없습니다.",
        error
      });
      setConnectionError(error);
      const errorCode = typeof error.code === "string" ? ` (${error.code})` : "";
      const errorMessage = typeof error.message === "string" ? error.message : "상세 오류 메시지가 없습니다.";
      postFormStatus.textContent = `저장에 실패했습니다${errorCode}: ${errorMessage}`;
    }
  } finally {
    savePostButton.disabled = false;
  }
});

postForm.addEventListener("invalid", (event) => {
  const field = event.target;
  if (!(field instanceof HTMLElement)) return;
  postFormStatus.textContent = "필수 입력항목을 확인해 주세요. 입력이 필요한 칸으로 이동했습니다.";
  setTimeout(() => field.focus(), 0);
}, true);

menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "메뉴 열기" : "메뉴 닫기");
  mainNav.classList.toggle("is-open", !isOpen);
});

mainNav.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "메뉴 열기");
    mainNav.classList.remove("is-open");
  });
});

// Only the map/list (or an authorized admin) needs listing documents.
function loadListings() {
  if (!database) return Promise.resolve();
  if (listingRequest) return listingRequest;
  if (performance.now() < listingRetryAt) return Promise.resolve();
  if (performance.now() - listingsLoadedAt < LISTING_CACHE_MS) return Promise.resolve();
  const revision = listingRevision;
  listingRequest = database.collection("posts").orderBy("createdAt", "desc").get().then(snapshot => {
    if (revision !== listingRevision) return;
    posts = snapshot.docs.map(doc => {
      const value={id:doc.id,...doc.data()};
      return isAdmin ? value : window.realtyshPrivacy.publicListing(value);
    });
    listingsLoadedAt = performance.now();
    renderPosts();
    setFirebaseStatus("공개 게시판 연결됨", "connected");
  }).catch(error => {
    listingRetryAt = performance.now() + (error?.code === "resource-exhausted" ? 60000 : 5000);
    setConnectionError(error);
  }).finally(() => { listingRequest = null; });
  return listingRequest;
}

async function connectFirebase() {
  const config = window.REALTYSH_FIREBASE_CONFIG;
  if (!config || typeof firebase === "undefined") {
    setFirebaseStatus("Firebase 설정 필요 · 게시판 사용 불가", "local");
    setEmptyState("Firebase 설정을 완료하면 게시글이 표시됩니다.");
    return;
  }

  setFirebaseStatus("게시글을 불러오는 중", "loading");
  try {
    if (firebase.apps.length === 0) firebase.initializeApp(config);
    database = firebase.firestore();
    auth = firebase.auth();
    connectAdminAuth();
    if (!listingView.hidden || featuredGrid || new URLSearchParams(location.search).has("edit")) void loadListings();
    else setFirebaseStatus("매물 검색 준비 완료", "connected");
  } catch (error) {
    setConnectionError(error);
  }
}

// Customer listing intake: customer-owned records + admin management
const inquiryDialog = document.querySelector("#inquiry-dialog");
const inquiryForm = document.querySelector("#inquiry-form");
const inquiryStatus = document.querySelector("#inquiry-status");
const inquirySuccess = document.querySelector("#inquiry-success");
const inquiryManageButton = document.querySelector("#inquiry-manage");
const inquiryListDialog = document.querySelector("#inquiry-list-dialog");
const inquiryList = document.querySelector("#inquiry-list");
const inquiryListStatus = document.querySelector("#inquiry-list-status");
const myInquiryDialog = document.querySelector("#my-inquiry-dialog");
const myInquiryList = document.querySelector("#my-inquiry-list");
const myInquiryStatus = document.querySelector("#my-inquiry-status");
const myInquiryUnlock = document.querySelector("#my-inquiry-unlock");
let unlockedPinHash = "";

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function ensureCustomerAuth() {
  if (!auth) throw new Error("인증 연결 전입니다.");
  if (auth.currentUser) return auth.currentUser;
  const result = await auth.signInAnonymously();
  return result.user;
}
function openInquiryForm() {
  inquiryForm.hidden = false; inquirySuccess.hidden = true; inquiryForm.reset(); inquiryStatus.textContent = ""; inquiryDialog.showModal();
}
document.querySelector("#open-inquiry")?.addEventListener("click", openInquiryForm);
document.querySelector("#market-inquiry")?.addEventListener("click", openInquiryForm);
document.querySelector('a[href="#inquiry"]')?.addEventListener("click", (event) => {
  event.preventDefault(); mainNav.classList.remove("is-open"); menuToggle.setAttribute("aria-expanded", "false"); openInquiryForm();
});
document.querySelector("#close-inquiry")?.addEventListener("click", () => inquiryDialog.close());
document.querySelector("#cancel-inquiry")?.addEventListener("click", () => inquiryDialog.close());
document.querySelector("#close-inquiry-list")?.addEventListener("click", () => inquiryListDialog.close());
document.querySelector("#close-my-inquiry")?.addEventListener("click", () => myInquiryDialog.close());
document.querySelector("#open-my-inquiries")?.addEventListener("click", () => {
  inquiryDialog.close(); myInquiryList.replaceChildren(); myInquiryStatus.textContent = ""; myInquiryUnlock.reset(); myInquiryDialog.showModal();
});
document.querySelector("#open-my-inquiries-nav")?.addEventListener("click", () => {
  mainNav.classList.remove("is-open");
  menuToggle.setAttribute("aria-expanded", "false");
  myInquiryList.replaceChildren();
  myInquiryStatus.textContent = "";
  myInquiryUnlock.reset();
  myInquiryDialog.showModal();
});

inquiryForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!database) { inquiryStatus.textContent = "잠시 후 다시 시도해 주세요."; return; }
  const button = document.querySelector("#submit-inquiry"); const fd = new FormData(inquiryForm);
  const pin = String(fd.get("pin") || "");
  if (!/^\d{4}$/.test(pin)) { inquiryStatus.textContent = "확인 비밀번호는 숫자 4자리로 입력해 주세요."; return; }
  button.disabled = true; inquiryStatus.textContent = "접수 중입니다.";
  try {
    const user = await ensureCustomerAuth(); const pinHash = await sha256(pin);
    await database.collection("listingInquiries").add({
      ownerUid: user.uid, pinHash, name: fd.get("name").trim(), phone: fd.get("phone").trim(), propertyType: fd.get("propertyType"),
      address: fd.get("address").trim(), area: fd.get("area").trim(), price: fd.get("price").trim(), notes: fd.get("notes").trim(),
      status: "new", createdAt: firebase.firestore.FieldValue.serverTimestamp(), updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    inquiryForm.reset();
    inquiryStatus.textContent = "";
    inquiryForm.hidden = true;
    inquirySuccess.hidden = false;
  } catch (error) {
    console.error("매물 접수 실패", error);
    inquiryStatus.textContent = error?.code === "auth/operation-not-allowed" ? "Firebase에서 익명 로그인을 먼저 활성화해야 합니다." : "접수하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  } finally { button.disabled = false; }
});


document.querySelector("#confirm-inquiry-success")?.addEventListener("click", () => {
  inquirySuccess.hidden = true;
  inquiryForm.hidden = false;
  inquiryDialog.close();
});

const statusLabels = { new:"신규", consulting:"상담중", listed:"매물등록", hold:"보류", completed:"완료" };
const activeInquiriesButton = document.querySelector("#active-inquiries-button");
const completedInquiriesButton = document.querySelector("#completed-inquiries-button");
let inquiryListMode = "active";
function buildInquiryRows(data) {
  const grid = document.createElement("div"); grid.className = "inquiry-item-grid";
  [["종류",postTypes[data.propertyType]||data.propertyType],["면적",data.area],["가격",data.price],["주소",data.address,"wide"],["기타",data.notes,"wide"],["상태",statusLabels[data.status]||"신규"]].forEach(([label,value,cls])=>{
    const p=document.createElement("p"); if(cls)p.className=cls; const b=document.createElement("strong"); b.textContent=`${label}: `; p.append(b,document.createTextNode(value||"-")); grid.append(p);
  }); return grid;
}
async function loadInquiryList(mode = "active") {
  if (!database || !isAdmin) return;
  inquiryListMode = mode;
  activeInquiriesButton?.classList.toggle("is-active", mode === "active");
  completedInquiriesButton?.classList.toggle("is-active", mode === "completed");
  inquiryList.replaceChildren();
  inquiryListStatus.textContent = mode === "completed" ? "완료 내역을 불러오는 중입니다." : "진행중 접수를 불러오는 중입니다.";
  try {
    const snapshot = await database.collection("listingInquiries").orderBy("createdAt", "desc").limit(200).get();
    const docs = snapshot.docs.filter((doc) => mode === "completed" ? doc.data().status === "completed" : doc.data().status !== "completed");
    inquiryListStatus.textContent = docs.length ? (mode === "completed" ? `완료 ${docs.length}건 · 필요할 때만 완전 삭제하세요.` : `진행중 ${docs.length}건`) : (mode === "completed" ? "완료 처리된 접수가 없습니다." : "현재 진행중인 접수가 없습니다.");
    docs.forEach((doc) => {
      const data=doc.data(), item=document.createElement("article"); item.className="inquiry-item";
      const head=document.createElement("div"); head.className="inquiry-item-head"; const title=document.createElement("h3"); title.textContent=`${data.name||""} · ${data.phone||""}`;
      const time=document.createElement("time"); time.textContent=data.createdAt?.toDate?data.createdAt.toDate().toLocaleString("ko-KR"):"접수 직후"; head.append(title,time);
      const grid=buildInquiryRows(data);
      const actions=document.createElement("div"); actions.className="inquiry-admin-actions";
      if (mode === "active") {
        const select=document.createElement("select"); select.className="inquiry-status-select";
        Object.entries(statusLabels).forEach(([value,label])=>{const o=document.createElement("option");o.value=value;o.textContent=label;o.selected=(data.status||"new")===value;select.append(o)});
        select.addEventListener("change", async()=>{
          const next=select.value;
          if(next === "completed" && !confirm("이 접수를 완료 처리할까요? 완료하면 진행중 목록에서 사라지고 ‘완료 내역 보기’에 보관됩니다.")){select.value=data.status||"new";return;}
          select.disabled=true;
          try{await doc.ref.update({status:next,updatedAt:firebase.firestore.FieldValue.serverTimestamp()}); await loadInquiryList("active");}
          catch(e){console.error(e);alert("상태를 변경하지 못했습니다.");select.value=data.status||"new";}
          finally{select.disabled=false;}
        });
        actions.append(select);
      } else {
        const restore=document.createElement("button"); restore.type="button"; restore.className="customer-check-button"; restore.textContent="진행중으로 복원";
        restore.addEventListener("click", async()=>{try{await doc.ref.update({status:"consulting",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});await loadInquiryList("completed");}catch(e){console.error(e);alert("복원하지 못했습니다.");}});
        const del=document.createElement("button"); del.type="button"; del.className="inquiry-delete-button"; del.textContent="완전 삭제";
        del.addEventListener("click", async()=>{if(!confirm("정말 완전히 삭제할까요? 삭제한 접수는 복구할 수 없습니다."))return;try{await doc.ref.delete();await loadInquiryList("completed");}catch(e){console.error(e);alert("삭제하지 못했습니다.");}});
        actions.append(restore,del);
      }
      item.append(head,grid,actions); inquiryList.append(item);
    });
  } catch (error) { console.error(error); inquiryListStatus.textContent = "접수 내역을 불러오지 못했습니다."; }
}
async function openInquiryList() {
  if (!database || !isAdmin) return;
  inquiryListDialog.showModal();
  await loadInquiryList("active");
}

inquiryManageButton?.addEventListener("click", openInquiryList);
activeInquiriesButton?.addEventListener("click", () => loadInquiryList("active"));
completedInquiriesButton?.addEventListener("click", () => loadInquiryList("completed"));

myInquiryUnlock?.addEventListener("submit", async (event) => {
  event.preventDefault(); myInquiryList.replaceChildren(); myInquiryStatus.textContent="확인 중입니다.";
  const pin=String(new FormData(myInquiryUnlock).get("pin")||""); if(!/^\d{4}$/.test(pin)){myInquiryStatus.textContent="숫자 4자리를 입력해 주세요.";return;}
  try {
    const user=await ensureCustomerAuth(); unlockedPinHash=await sha256(pin);
    const snapshot=await database.collection("listingInquiries").where("ownerUid","==",user.uid).get();
    const docs=snapshot.docs.filter((d)=>d.data().pinHash===unlockedPinHash).sort((a,b)=>(b.data().createdAt?.seconds||0)-(a.data().createdAt?.seconds||0));
    myInquiryStatus.textContent=docs.length?`내 접수 ${docs.length}건` : "일치하는 접수 내역이 없습니다. 접수한 기기와 비밀번호를 확인해 주세요.";
    docs.forEach(renderMyInquiry);
  } catch(error){console.error(error);myInquiryStatus.textContent=error?.code==="auth/operation-not-allowed"?"Firebase에서 익명 로그인을 먼저 활성화해야 합니다.":"접수 내역을 확인하지 못했습니다.";}
});
function renderMyInquiry(doc) {
  const data=doc.data(), item=document.createElement("article"); item.className="inquiry-item";
  const head=document.createElement("div"); head.className="inquiry-item-head"; const title=document.createElement("h3"); title.textContent=`${postTypes[data.propertyType]||"매물"} · ${statusLabels[data.status]||"신규"}`;
  const time=document.createElement("time");time.textContent=data.createdAt?.toDate?data.createdAt.toDate().toLocaleString("ko-KR"):"접수 직후";head.append(title,time);
  const form=document.createElement("form"); form.className="inquiry-edit-grid";
  const fields=[["name","성명",data.name],["phone","전화번호",data.phone],["area","면적",data.area],["price","희망 가격",data.price],["address","매물 주소",data.address,"wide"],["notes","기타 사항",data.notes,"wide","textarea"]];
  fields.forEach(([name,label,value,cls,type])=>{const wrap=document.createElement("label");wrap.className=`post-field ${cls||""}`;const span=document.createElement("span");span.textContent=label;const input=document.createElement(type==="textarea"?"textarea":"input");input.name=name;input.value=value||"";if(type==="textarea")input.rows=4;wrap.append(span,input);form.append(wrap);});
  const actions=document.createElement("div");actions.className="inquiry-edit-actions wide";const save=document.createElement("button");save.className="form-submit";save.type="submit";save.textContent="수정 저장";actions.append(save);form.append(actions);
  form.addEventListener("submit",async(e)=>{e.preventDefault();save.disabled=true;const fd=new FormData(form);try{await doc.ref.update({name:fd.get("name").trim(),phone:fd.get("phone").trim(),area:fd.get("area").trim(),price:fd.get("price").trim(),address:fd.get("address").trim(),notes:fd.get("notes").trim(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});save.textContent="저장 완료";setTimeout(()=>save.textContent="수정 저장",1200);}catch(err){console.error(err);alert("수정하지 못했습니다.");}finally{save.disabled=false;}});
  item.append(head,form);myInquiryList.append(item);
}




// Neighborhood news: list -> detail -> admin editor. Legacy plain text remains supported.
const neighborhoodDialog=document.querySelector('#neighborhood-dialog');
const openNeighborhoodButton=document.querySelector('#open-neighborhood-news');
const closeNeighborhoodButton=document.querySelector('#close-neighborhood');
const newsCreateButton=document.querySelector('#news-create');
const newsForm=document.querySelector('#news-form');
const cancelNewsButton=document.querySelector('#cancel-news');
const newsList=document.querySelector('#news-list');
const newsStatus=document.querySelector('#news-status');
const newsEditor=document.querySelector('#news-rich-editor');
const newsEditId=document.querySelector('#news-edit-id');
const newsSaveButton=document.querySelector('#news-save-button');
let neighborhoodNews=[];
let selectedNewsId=null;
let newsCommentUnsubscribe=null;
const newsCollection=()=>database.collection('neighborhoodNews');
const newsDate=v=>{try{return v?.toDate?.().toLocaleDateString('ko-KR')||''}catch{return ''}};
const newsNode=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el};
function safeNewsHtml(html){
  const doc=new DOMParser().parseFromString('<div>'+html+'</div>','text/html');
  const allowed=new Set(['DIV','P','BR','B','STRONG','I','EM','U','UL','OL','LI','FONT','SPAN','A','IMG','H2','H3','BLOCKQUOTE']);
  const clean=(node)=>{
    for(const child of [...node.childNodes]){
      if(child.nodeType===8){child.remove();continue}
      if(child.nodeType!==1)continue;
      if(!allowed.has(child.tagName)){child.replaceWith(...child.childNodes);continue}
      for(const a of [...child.attributes])child.removeAttribute(a.name);
      // Attributes are rebuilt only from validated values below.
      if(child.tagName==='A'){
        const raw=node===null?'':null; // no-op, links restored in separate pass below
      }
      clean(child);
    }
  };
  // Preserve only known safe href/src/formatting values from original elements.
  function sanitize(parent){
    for(const child of [...parent.childNodes]){
      if(child.nodeType===8){child.remove();continue}
      if(child.nodeType!==1)continue;
      if(!allowed.has(child.tagName)){sanitize(child);child.replaceWith(...child.childNodes);continue}
      const href=child.getAttribute('href')||'';const src=child.getAttribute('src')||'';
      const size=child.getAttribute('size');const color=child.getAttribute('color');
      const align=child.style.textAlign;const fontSize=child.style.fontSize;
      for(const a of [...child.attributes])child.removeAttribute(a.name);
      if(child.tagName==='A'&&/^https?:\/\//i.test(href)){child.setAttribute('href',href);child.setAttribute('target','_blank');child.setAttribute('rel','noopener noreferrer')}
      if(child.tagName==='IMG'&&(/^(https?:\/\/)/i.test(src)||/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(src))){child.setAttribute('src',src);child.setAttribute('alt','게시글 사진');child.setAttribute('loading','lazy')}
      else if(child.tagName==='IMG'){child.remove();continue}
      if(child.tagName==='FONT'){
        if(['1','2','3','4','5','6','7'].includes(size))child.setAttribute('size',size);
        if(/^#[0-9a-f]{6}$/i.test(color||''))child.setAttribute('color',color);
      }
      if(['center','left','right'].includes(align))child.style.textAlign=align;
      if(/^(12|14|16|18|20|24|28|32)px$/.test(fontSize))child.style.fontSize=fontSize;
      sanitize(child);
    }
  }
  sanitize(doc.body);return doc.body.firstElementChild?.innerHTML||'';
}
function resetNewsEditor(){newsForm.reset();newsEditor.innerHTML='';newsEditId.value='';newsSaveButton.textContent='등록';newsStatus.textContent='';newsForm.hidden=true}
function showNewsEditor(item){newsForm.hidden=false;newsEditId.value=item?.id||'';newsForm.elements.title.value=item?.title||'';newsEditor.innerHTML=item?.html? safeNewsHtml(item.html):'';if(item&&!item.html)newsEditor.textContent=item.content||'';newsSaveButton.textContent=item?'수정 저장':'등록';newsStatus.textContent='';newsForm.scrollIntoView({block:'nearest'});newsForm.elements.title.focus()}
openNeighborhoodButton?.addEventListener('click',()=>{window.location.href='news.html'});
closeNeighborhoodButton?.addEventListener('click',()=>neighborhoodDialog?.close());
newsCreateButton?.addEventListener('click',()=>showNewsEditor(null));
cancelNewsButton?.addEventListener('click',()=>resetNewsEditor());
document.querySelectorAll('[data-news-cmd]').forEach(b=>b.addEventListener('click',()=>{newsEditor.focus();document.execCommand(b.dataset.newsCmd,false,null)}));
document.querySelector('#news-font-size')?.addEventListener('change',e=>{newsEditor.focus();document.execCommand('fontSize',false,e.target.value)});
document.querySelector('#news-font-color')?.addEventListener('input',e=>{newsEditor.focus();document.execCommand('foreColor',false,e.target.value)});
document.querySelector('#news-insert-link')?.addEventListener('click',()=>{const url=prompt('링크 주소를 입력하세요 (https://...)');if(!url)return;if(!/^https?:\/\//i.test(url)){alert('https:// 로 시작하는 주소를 입력해 주세요.');return}newsEditor.focus();document.execCommand('createLink',false,url)});
document.querySelector('#news-insert-image')?.addEventListener('click',()=>document.querySelector('#news-image-file')?.click());
document.querySelector('#news-image-file')?.addEventListener('change',async e=>{
 const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/'))return;
 try{const img=new Image();const url=URL.createObjectURL(file);await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
 const scale=Math.min(1,1100/img.width);const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);
 let data=canvas.toDataURL('image/jpeg',0.65);if(data.length>450000){alert('사진 용량이 큽니다. 더 작은 사진을 선택해 주세요.');return}
 newsEditor.focus();document.execCommand('insertHTML',false,`<p><img src="${data}" alt="게시글 사진"></p>`);
 }catch(err){console.error(err);alert('사진을 넣지 못했습니다.')}finally{e.target.value=''}
});
function renderNeighborhoodNews(){
 if(!newsList)return;
 if(newsCommentUnsubscribe){newsCommentUnsubscribe();newsCommentUnsubscribe=null}
 newsList.replaceChildren();
 if(selectedNewsId){const item=neighborhoodNews.find(n=>n.id===selectedNewsId);if(!item){selectedNewsId=null;return renderNeighborhoodNews()}
  const back=newsNode('button','news-back','← 목록으로');back.type='button';back.addEventListener('click',()=>{selectedNewsId=null;resetNewsEditor();renderNeighborhoodNews();neighborhoodDialog?.scrollTo({top:0,behavior:'instant'})});newsList.append(back);
  const article=newsNode('article','news-item');article.append(newsNode('h3','news-detail-title',item.title),newsNode('time','',newsDate(item.createdAt)));
  const body=newsNode('div','news-content');if(item.html)body.innerHTML=safeNewsHtml(item.html);else {body.textContent=item.content||'';body.style.whiteSpace='pre-wrap'}article.append(body);
  if(isAdmin){const actions=newsNode('div','news-detail-actions');const edit=newsNode('button','','수정');edit.type='button';edit.addEventListener('click',()=>showNewsEditor(item));const del=newsNode('button','news-delete','삭제');del.type='button';del.addEventListener('click',async()=>{if(!confirm('이 소식을 삭제할까요?'))return;try{await newsCollection().doc(item.id).delete();selectedNewsId=null;resetNewsEditor()}catch(err){console.error(err);alert('삭제하지 못했습니다.')}});actions.append(edit,del);article.append(actions)}
  const comments=newsNode('section','news-comments');comments.append(newsNode('strong','','댓글'));const commentList=newsNode('div','news-comment-list','댓글을 불러오는 중입니다.');comments.append(commentList);
  newsCollectionComments(item.id).orderBy('createdAt','asc').get().then(snap=>{commentList.replaceChildren(...snap.docs.map(d=>newsNode('p','',d.data().message)));if(!snap.size)commentList.textContent='첫 댓글을 남겨보세요.'},()=>{commentList.textContent='댓글을 불러오지 못했습니다.'});
  const form=newsNode('form','news-comment-form');const input=document.createElement('input');input.required=true;input.maxLength=500;input.placeholder='댓글을 입력하세요';const submit=newsNode('button','','댓글 등록');submit.type='submit';form.append(input,submit);form.addEventListener('submit',async e=>{e.preventDefault();const message=input.value.trim();if(!message)return;submit.disabled=true;try{await newsCollection().doc(item.id).collection('comments').add({message,createdAt:firebase.firestore.FieldValue.serverTimestamp()});input.value=''}catch(err){console.error(err);alert('댓글을 등록하지 못했습니다.')}finally{submit.disabled=false}});comments.append(form);article.append(comments);newsList.append(article);return;
 }
 if(!neighborhoodNews.length){newsList.append(newsNode('p','news-empty','등록된 우리동네 소식이 없습니다.'));return}
 for(const item of neighborhoodNews){const button=newsNode('button','news-list-row');button.type='button';const title=newsNode('strong','',item.title);const date=newsNode('time','',newsDate(item.createdAt));const arrow=newsNode('span','','›');button.append(title,date,arrow);button.addEventListener('click',()=>{selectedNewsId=item.id;resetNewsEditor();renderNeighborhoodNews();neighborhoodDialog?.scrollTo({top:0,behavior:'instant'})});newsList.append(button)}
}
function newsCollectionComments(id){return newsCollection().doc(id).collection('comments')}
function connectNeighborhoodNews(){if(!database)return;newsCollection().orderBy('createdAt','desc').get().then(snap=>{neighborhoodNews=snap.docs.map(d=>({id:d.id,...d.data()}));renderNeighborhoodNews()},err=>{console.error(err);newsList.textContent='우리동네 소식을 불러오지 못했습니다.'})}
newsForm?.addEventListener('submit',async e=>{e.preventDefault();if(!database||!isAdmin)return;const title=newsForm.elements.title.value.trim();const html=safeNewsHtml(newsEditor.innerHTML);const content=newsEditor.innerText.trim();if(!title||!content){newsStatus.textContent='제목과 내용을 입력해 주세요.';return}if(new Blob([html]).size>850000){newsStatus.textContent='사진 용량이 너무 큽니다. 사진 수를 줄여 주세요.';return}
 newsSaveButton.disabled=true;newsStatus.textContent='저장 중입니다.';
 try{const now=firebase.firestore.FieldValue.serverTimestamp();if(newsEditId.value){await newsCollection().doc(newsEditId.value).update({title,content,html,updatedAt:now})}else{await newsCollection().add({title,content,html,createdAt:now,updatedAt:now})}resetNewsEditor();newsStatus.textContent='';}catch(err){console.error(err);newsStatus.textContent='저장하지 못했습니다. 관리자 권한과 저장 용량을 확인해 주세요.'}finally{newsSaveButton.disabled=false}
});

// Keep the post ID, private memo, media and comment paths intact across a reversible move.
async function moveClosedListing(postId, restore, expected, uid) {
  const live = database.collection("posts").doc(postId);
  const saved = database.collection("naverDrafts").doc("closedPost_" + postId);
  return database.runTransaction(async tx => {
    const current = await tx.get(live);
    const archive = await tx.get(saved);
    if (!isAdmin || !uid || auth.currentUser?.uid !== uid) throw Error("관리자 로그인 상태를 다시 확인하세요.");
    if (restore ? current.exists || !archive.exists : !current.exists || archive.exists)
      throw Error("공개 상태가 바뀌었습니다. 새로고침 후 확인하세요.");
    const data = restore ? archive.data().savedPost : current.data();
    if (!data || (restore && archive.data().closedListingId !== postId) ||
        ["title","price","dealType","location","propertyType"].some(key => expected[key] !== data[key]) ||
        !data.updatedAt?.isEqual?.(expected.updatedAt))
      throw Error("매물 내용이 변경되었거나 확인되지 않습니다. 새로고침 후 확인하세요.");
    if (restore) {
      tx.set(live, data);
      tx.delete(saved);
    } else {
      tx.set(saved, {closedListingId:postId, savedPost:data, closedAt:firebase.firestore.FieldValue.serverTimestamp()});
      tx.delete(live);
    }
    return data;
  });
}

async function setClosedListing(button, id, data, restore) {
  if (!database || !isAdmin || button.disabled) return;
  const uid = auth.currentUser?.uid;
  const question = restore ? "다시 거래 가능한 매물임을 확인하고 공개하시겠습니까?" :
    "국토부 실거래와 해당 매물의 거래완료를 모두 확인하셨습니까? 같은 층의 다른 세대일 수 있습니다. 확인한 매물만 비공개 보관하세요.";
  if (!window.confirm(data.title + " · " + data.price + "\n" + question)) return;
  button.disabled = true;
  try {
    const result = await moveClosedListing(id, restore, data, uid);
    ++listingRevision;
    posts = posts.filter(p => p.id !== id);
    if (restore) posts.unshift({...result,id});
    if (closedDialog.open) closedDialog.close();
    renderPosts();
    setFirebaseStatus(restore ? "매물을 다시 공개했습니다." : "거래완료 매물을 비공개 보관했습니다.", "connected");
  } catch (error) {
    window.alert("처리 상태를 확인하세요. " + error.message);
  } finally { button.disabled = false; }
}

const closedDialog = document.createElement("dialog");
closedDialog.style.cssText = "max-width:min(92vw,640px);max-height:80vh;overflow:auto;border:1px solid #bccdc7;border-radius:12px";
document.body.append(closedDialog);
const closedListButton = createTextElement("button","post-edit-button admin-only","거래완료 보관함");
closedListButton.type = "button";
closedListButton.hidden = true;
postCreateButton.before(closedListButton);
closedDialog.addEventListener("close",()=>closedDialog.replaceChildren());
closedListButton.addEventListener("click", async () => {
  if (!isAdmin || !database || closedDialog.open) return;
  const uid = auth.currentUser?.uid;
  const close = createTextElement("button","post-edit-button","닫기");
  close.type = "button";
  close.onclick = () => closedDialog.close();
  const status = createTextElement("p","","보관 매물 조회 중");
  closedDialog.replaceChildren(close,status);
  closedDialog.showModal();
  try {
    const snap = await database.collection("naverDrafts").orderBy("closedAt","desc").get();
    if (!isAdmin || auth.currentUser?.uid !== uid || !status.isConnected) return;
    let count = 0;
    for (const doc of snap.docs) {
      const {closedListingId:id,savedPost:data} = doc.data();
      if (!data || !id || doc.id !== "closedPost_"+id) continue;
      const row = createTextElement("p","",data.title+" · "+data.price+" ");
      const restore = createTextElement("button","post-edit-button","다시 공개");
      restore.type = "button";
      restore.onclick = () => setClosedListing(restore,id,data,true);
      row.append(restore);
      closedDialog.append(row);
      count++;
    }
    status.textContent = "거래완료 비공개 보관 " + count + "건";
  } catch { status.textContent = "보관함을 불러오지 못했습니다."; }
});

// Initialize Firebase after all bindings have been declared.
connectFirebase();
