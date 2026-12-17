const postStatus = document.querySelector("#post-page-status");
const postDetail = document.querySelector("#post-detail");
const ownerActions = document.querySelector("#post-owner-actions");
const deleteButton = document.querySelector("#post-delete-button");
const commentsSection = document.querySelector("#comments-section");
const commentForm = document.querySelector("#comment-form");
const commentList = document.querySelector("#comment-list");
const commentsStatus = document.querySelector("#comments-status");
const commentFormStatus = document.querySelector("#comment-form-status");
const commentSubmit = document.querySelector("#comment-submit");
const privateComments = document.querySelector("#private-comments");
const privateCommentList = document.querySelector("#private-comment-list");
const privateCommentsStatus = document.querySelector("#private-comments-status");
const privateCommentsAdminLabel = document.querySelector("#private-comments-admin-label");
const queryPostId = new URLSearchParams(window.location.search).get("id");
const staticPostMatch = window.location.pathname.match(/^\/posts\/([^/]+)\.html$/i);
const postId = queryPostId || (staticPostMatch ? decodeURIComponent(staticPostMatch[1]) : null);
const isStaticSeoPage = Boolean(staticPostMatch);
let database = null;
let auth = null;
let pageActive = true;
let privateRequest = 0;
let publicComments = null;
let privateCommentUid = null;
let isAdmin = false;
let authUser = null;
let postExists = false;

const propertyTypes = {
  apartment: "아파트",
  house: "단독주택",
  commercial: "상가",
  warehouse: "공장/창고",
  presale: "분양권",
  other: "기타"
};

const dealTypes = {
  sale: "매매",
  lease: "전세",
  monthly: "월세"
};

function setPostStatus(message) {
  postStatus.textContent = message;
  postStatus.hidden = false;
  postDetail.hidden = true;
}

function safeImageUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function appendImage(container, url, title, className) {
  const safeUrl = safeImageUrl(url);
  if (!safeUrl) return;
  const image = document.createElement("img");
  image.src = safeUrl;
  image.alt = title;
  image.loading = "lazy";
  image.className = className;
  container.append(image);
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

function youtubeEmbedUrl(value) {
  try {
    const url = new URL(value);
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      const videoId = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.split("/").filter(Boolean).pop();
      return videoId && /^[\w-]{11}$/.test(videoId) ? `https://www.youtube-nocookie.com/embed/${videoId}` : "";
    }
    if (url.hostname === "youtu.be") {
      const videoId = url.pathname.split("/").filter(Boolean).pop();
      return videoId && /^[\w-]{11}$/.test(videoId) ? `https://www.youtube-nocookie.com/embed/${videoId}` : "";
    }
  } catch {
    return "";
  }
  return "";
}

function propertyPairs(value) {
  const out = [];
  normalizePropertyTable(value).forEach((row) => {
    for (let i = 0; i < row.length - 1; i += 2) {
      const name = String(row[i] || "").trim();
      const val = String(row[i + 1] || "").trim();
      if (name && val) out.push([name, val]);
    }
  });
  return out;
}

function seoText(post) {
  return [post.title, post.location, propertyTypes[post.propertyType], dealTypes[post.dealType], post.price, window.realtyshPrivacy.listingFeature(post.listingFeature), post.description, ...propertyPairs(post.propertyTable).flat()]
    .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function setMeta(selector, value, attribute = "content") {
  let el = document.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    const m = selector.match(/meta\[(name|property)="([^"]+)"\]/);
    if (m) el.setAttribute(m[1], m[2]);
    document.head.append(el);
  }
  el.setAttribute(attribute, value);
}

function updateSeo(post) {
  if (isStaticSeoPage) return; // Keep canonical server-rendered metadata intact.
  const title = `${post.title || "시흥 부동산 매물"} | 현진부동산`;
  const text = seoText(post) || "현진부동산 매물 상세정보입니다.";
  const description = text.slice(0, 300);
  const canonical = `https://realtysh.com/posts/${encodeURIComponent(postId)}.html`;
  const image = [post.representativePhotoUrl, ...(Array.isArray(post.photoUrls) ? post.photoUrls : []), post.imageUrl].map(safeImageUrl).find(Boolean);
  document.title = title;
  setMeta('meta[name="description"]', description);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', description);
  setMeta('meta[property="og:type"]', "website");
  setMeta('meta[property="og:url"]', canonical);
  if (image) setMeta('meta[property="og:image"]', image);
  document.querySelector("#canonical-url").href = canonical;
  let jsonLd = document.querySelector("#property-jsonld");
  if (!jsonLd) { jsonLd = document.createElement("script"); jsonLd.type = "application/ld+json"; jsonLd.id = "property-jsonld"; document.head.append(jsonLd); }
  jsonLd.textContent = JSON.stringify({
    "@context": "https://schema.org", "@type": "RealEstateListing", name: post.title || "시흥 부동산 매물",
    description, url: canonical, image: image ? [image] : [], address: post.location || "시흥시",
    offers: { "@type": "Offer", priceSpecification: { "@type": "PriceSpecification", description: post.price || "가격 문의" } },
    additionalProperty: propertyPairs(post.propertyTable).map(([name, value]) => ({ "@type": "PropertyValue", name, value }))
  });
}

function formatPropertyTableValue(label, value) {
  const text = String(value ?? "").trim();
  if (!text) return text;

  if (label === "면적") {
  return text;
}

  if (label === "주차대수") {
    const match = text.replace(/,/g, "").match(/^(?:총\s*)?(\d+)\s*(?:대)?$/);
    if (match) return `총 ${Number(match[1]).toLocaleString("ko-KR")}대`;
  }

  if (label === "관리비") {
    const match = text.replace(/,/g, "").match(/^(\d+)\s*(?:원)?$/);
    if (match) return `${Number(match[1]).toLocaleString("ko-KR")}원`;
  }

  return text;
}

function renderPost(post) {
  post = window.realtyshPrivacy.publicListing?.(post) ?? post;
  if (!post) {
    postExists = false;
    setPostStatus("게시글을 찾을 수 없거나 삭제되었습니다.");
    return;
  }
  postExists = true;
  post = window.realtyshPremium?.withComputedPremium(post, postId) || post;
  updateSeo(post);
  const inquiry = document.querySelector("#post-presale-inquiry");
  const detailActions = document.querySelector("#post-detail-actions");
  if (inquiry) inquiry.hidden = post.propertyType !== "presale";
  if (detailActions) detailActions.hidden = inquiry?.hidden !== false;
  window.realtyshConsult?.setListing(post.title, dealTypes[post.dealType] || "거래", post.price, postId);
  const typeTag = document.createElement("span");
  typeTag.textContent = propertyTypes[post.propertyType] || "매물";
  const dealTag = document.createElement("span");
  dealTag.textContent = dealTypes[post.dealType] || "거래";
  document.querySelector("#post-detail-tags").replaceChildren(typeTag, dealTag);
  document.querySelector("#post-detail-title").textContent = post.title || "제목 없는 게시글";
  document.querySelector("#post-detail-location").textContent = post.location || "지역 미입력";
  const featureText = window.realtyshPrivacy.listingFeature(post.listingFeature);
  const feature = document.querySelector("#post-detail-feature");
  feature.textContent = featureText;
  feature.hidden = !featureText;
  const description = typeof post.description === "string" ? post.description : "";
  document.querySelector("#post-detail-description").textContent = description;
  document.querySelector("#post-description-section").hidden = !description.trim();
  document.querySelector("#post-detail-price").textContent = (window.realtyshPrivacy.displayPrice?.(post.price) ?? post.price) || "가격 문의";
  document.querySelector("#post-detail-views").textContent = isAdmin ? `조회 ${post.views || 0}` : "";  

  const propertyTable = normalizePropertyTable(post.propertyTable);
  const hasPropertyTable = propertyTable.some((row) => row.some((cell) => cell.trim() !== ""));
  const propertyTableSection = document.querySelector("#post-property-table-section");
  const propertyTableBody = document.querySelector("#post-property-table");
  propertyTableBody.replaceChildren();
  propertyTableSection.hidden = !hasPropertyTable;
  if (hasPropertyTable) {
    propertyTable.forEach((row) => {
      const tableRow = document.createElement("tr");
      row.forEach((value, index) => {
        const cell = document.createElement(index % 2 === 0 ? "th" : "td");
        const label = row[index - 1] || "";
        cell.textContent = index % 2 === 1 ? formatPropertyTableValue(label, value) : value;
        tableRow.append(cell);
      });
      propertyTableBody.append(tableRow);
    });
  }

  const brokerTable = normalizePropertyTable(post.brokerTable);
  const hasBrokerTable = brokerTable.some((row) => row.some((cell) => cell.trim() !== ""));
  const brokerTableSection = document.querySelector("#broker-table-section");
  const brokerTableBody = document.querySelector("#post-broker-table");
  brokerTableBody.replaceChildren();
  brokerTableSection.hidden = !hasBrokerTable;
  if (hasBrokerTable) {
    brokerTable.forEach((row) => {
      const tableRow = document.createElement("tr");
      row.forEach((value, index) => {
        const cell = document.createElement(index % 2 === 0 ? "th" : "td");
        cell.textContent = value;
        tableRow.append(cell);
      });
      brokerTableBody.append(tableRow);
    });
  }

  const infoImageUrl = post.infoImageUrl || (!hasPropertyTable ? post.imageUrl : "");
  const infoImageContainer = document.querySelector("#post-info-image-container");
  const infoImage = document.querySelector("#post-info-image");
  const safeInfoImageUrl = safeImageUrl(infoImageUrl);
  infoImageContainer.hidden = hasPropertyTable || !safeInfoImageUrl;
  if (safeInfoImageUrl) {
    infoImage.src = safeInfoImageUrl;
    infoImage.alt = `${post.title || "매물"} 매물정보표`;
  } else {
    infoImage.removeAttribute("src");
  }

  const photoGallery = document.querySelector("#post-photo-gallery");
  photoGallery.replaceChildren();
  const rawPhotos = Array.isArray(post.photoUrls) ? post.photoUrls : [];
  const representative = safeImageUrl(post.representativePhotoUrl);
  const photos = representative && rawPhotos.includes(post.representativePhotoUrl)
    ? [post.representativePhotoUrl, ...rawPhotos.filter((url) => url !== post.representativePhotoUrl)]
    : rawPhotos;
  photos.forEach((url, index) => appendImage(photoGallery, url, `${post.title || "매물"} 현장 사진 ${index + 1}`, "post-gallery-image"));
  if (!photos.length && post.imageUrl && post.imageUrl !== (post.infoImageUrl || (!hasPropertyTable ? post.imageUrl : ""))) {
    appendImage(photoGallery, post.imageUrl, `${post.title || "매물"} 사진`, "post-gallery-image");
  }

  const videoUrl = youtubeEmbedUrl(post.youtubeUrl);
  const videoSection = document.querySelector("#post-video-section");
  const video = document.querySelector("#post-video");
  videoSection.hidden = !videoUrl;
  if (videoUrl) video.src = videoUrl;
  else video.removeAttribute("src");

  ownerActions.hidden = !isAdmin;
  document.querySelector("#post-edit-link").href = `index.html?edit=${encodeURIComponent(postId)}#homes`;
  deleteButton.onclick = async () => {
    if (!isAdmin || !window.confirm("이 매물을 삭제할까요? 삭제한 매물은 복구할 수 없습니다.")) return;
    try {
      await database.collection("posts").doc(postId).delete();
      window.location.href = "index.html#homes";
    } catch (error) {
      console.error("게시글 삭제에 실패했습니다.", error);
      window.alert("게시글을 삭제하지 못했습니다. Firestore 규칙을 확인해 주세요.");
    }
  };

  postStatus.hidden = true;
  postDetail.hidden = false;
  commentsSection.hidden = false;
  connectPrivateComments();
}

function formatDate(timestamp) {
  const date = timestamp?.toDate?.();
  return date ? date.toLocaleString("ko-KR") : "방금 등록";
}

function createCommentItem(documentSnapshot, isPrivate) {
  const comment = documentSnapshot.data();
  const item = document.createElement("li");
  item.className = "comment-item";
  const heading = document.createElement("div");
  heading.className = "comment-meta";
  const author = document.createElement("strong");
  author.textContent = comment.author || comment.name || comment.nickname || "익명";
  const date = document.createElement("time");
  date.textContent = formatDate(comment.createdAt);
  heading.append(author, date);
  const message = document.createElement("p");
  message.textContent = comment.message || "";
  item.append(heading, message);

  if (isAdmin) {
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "comment-delete-button";
    removeButton.textContent = "댓글 삭제";
    removeButton.addEventListener("click", async () => {
      if (!window.confirm("이 댓글을 삭제할까요?")) return;
      const collection = isPrivate ? "privateComments" : "comments";
      try {
        await database.collection("posts").doc(postId).collection(collection).doc(documentSnapshot.id).delete();
        if (isPrivate) void connectPrivateComments(true);
        else void loadComments();
      } catch (error) {
        console.error("댓글 삭제에 실패했습니다.", error);
        window.alert("댓글을 삭제하지 못했습니다. Firestore 규칙을 확인해 주세요.");
      }
    });
    item.append(removeButton);
  }
  return item;
}

function renderComments(snapshot) {
  publicComments = snapshot;
  const comments = snapshot.docs;
  commentList.replaceChildren(...comments.map((document) => createCommentItem(document, false)));
  commentsStatus.hidden = comments.length > 0;
  commentsStatus.textContent = comments.length ? "" : "아직 등록된 댓글이 없습니다.";
}

function renderPrivateComments(snapshot) {
  const comments = snapshot.docs;
  privateCommentList.replaceChildren(...comments.map((document) => createCommentItem(document, true)));
  privateComments.hidden = comments.length === 0 && !isAdmin;
  privateCommentsStatus.textContent = comments.length ? "" : "확인할 비밀댓글이 없습니다.";
}

function loadComments() {
  return database.collection("posts").doc(postId).collection("comments").orderBy("createdAt", "desc").get()
    .then(snapshot => {if (pageActive) renderComments(snapshot);}, error => {
      if (!pageActive) return;
      console.error("댓글 조회 실패",error);
      commentsStatus.textContent = "댓글을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
      commentsStatus.hidden = false;
    });
}
function connectPrivateComments(refresh = false) {
  const uid = auth.currentUser?.uid;
  if (!pageActive || !postExists || !isAdmin || !uid || (!refresh && privateCommentUid === uid)) return;
  privateCommentUid = uid;
  const req = ++privateRequest;
  const current = () => pageActive && req === privateRequest && isAdmin && auth.currentUser?.uid === uid;
  const comments = database.collection("posts").doc(postId).collection("privateComments");
  privateCommentsAdminLabel.hidden = false;
  return comments.orderBy("createdAt", "desc").get().then(snapshot => {
    if (current()) renderPrivateComments(snapshot);
  }, error => {
    if (!current()) return;
    privateCommentUid = null;
    console.error("비밀댓글 조회 실패",error);
    privateCommentsStatus.textContent = "비밀댓글을 불러오지 못했습니다.";
    privateComments.hidden = false;
  });
}

commentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!database || !postExists) {
    commentFormStatus.textContent = "댓글을 등록할 수 없습니다. 잠시 후 다시 시도해 주세요.";
    return;
  }
  const formData = new FormData(commentForm);
  const message = String(formData.get("message") || "").trim();
  const isSecret = formData.get("isSecret") === "on";
  if (!message) {
    commentFormStatus.textContent = "댓글 내용을 입력해 주세요.";
    return;
  }

  commentSubmit.disabled = true;
  commentFormStatus.textContent = "댓글 등록 중입니다.";
  try {
    const comment = {
      message,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    const collection = isSecret ? "privateComments" : "comments";
    await database.collection("posts").doc(postId).collection(collection).add(comment);
    if (isSecret) void connectPrivateComments(true);
    else void loadComments();
    commentForm.reset();
    commentFormStatus.textContent = isSecret
      ? "비밀댓글을 등록했습니다. 관리자만 내용을 확인할 수 있습니다."
      : "댓글을 등록했습니다.";
  } catch (error) {
    console.error("댓글 등록에 실패했습니다.", {
      code: error.code || "unknown",
      message: error.message || "상세 오류 메시지가 없습니다.",
      collection: `posts/${postId}/${isSecret ? "privateComments" : "comments"}`,
      error
    });
    const code = error.code || "unknown";
    const message = error.message || "상세 오류 메시지가 없습니다.";
    commentFormStatus.textContent = `댓글 등록에 실패했습니다 (${code}): ${message}`;
  } finally {
    commentSubmit.disabled = false;
  }
});


function getKoreaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

let viewAuthReady = false;
let listingLoaded = false;
let viewRecorded = false;
function recordLoadedPostView() {
  if (!pageActive || !viewAuthReady || !listingLoaded || viewRecorded || isAdmin || window.realtyshAnalytics?.suspected()) return;
  viewRecorded = true;
  window.realtyshAnalytics?.detail(postId);
  const batch = database.batch();
  const increment = firebase.firestore.FieldValue.increment(1);
  batch.update(database.collection("posts").doc(postId),{views:increment});
  batch.set(database.collection("dailyStats").doc(getKoreaDateKey()),{postViews:{[postId]:increment}},{merge:true});
  batch.commit().catch(error => console.error("매물 조회수 저장 실패",error));
}

function connectPostPage() {
  if (!postId) {
    setPostStatus("게시글 주소가 올바르지 않습니다.");
    return;
  }
  const config = window.REALTYSH_FIREBASE_CONFIG;
  if (!config || typeof firebase === "undefined") {
    setPostStatus("Firebase 설정이 없어 게시글을 불러올 수 없습니다.");
    return;
  }
  try {
    if (firebase.apps.length === 0) firebase.initializeApp(config);
    database = firebase.firestore();
    auth = firebase.auth();
    auth.onAuthStateChanged(async (user) => {
      if (!pageActive) return;
      if (authUser?.uid !== user?.uid) {
        ++privateRequest;
        privateCommentUid = null;
        privateCommentList.replaceChildren();
        privateComments.hidden = true;
      }
      authUser = user;
      isAdmin = false;
      if (user && !user.isAnonymous) {
        try {
          const adminSnapshot = await database.collection("admins").doc(user.uid).get();
          if (!pageActive || auth.currentUser?.uid !== user.uid) return;
          isAdmin = adminSnapshot.exists;
        } catch (error) {
          console.error("관리자 권한 확인에 실패했습니다.", error);
        }
      }
      ownerActions.hidden = !isAdmin;
      if (publicComments) renderComments(publicComments);
      if (!isAdmin) privateComments.hidden = true;
      connectPrivateComments();
      viewAuthReady = true;
      window.realtyshAnalytics?.start(database, () => !isAdmin);
      recordLoadedPostView();
    });
    database.collection("posts").doc(postId).get().then((snapshot) => {
      if (!pageActive) return;
      renderPost(snapshot.exists ? snapshot.data() : null);
      listingLoaded = snapshot.exists;
      if (snapshot.exists) void loadComments();
      recordLoadedPostView();
    }, (error) => {
      console.error("게시글 조회에 실패했습니다.", error);
      setPostStatus(error.code === "permission-denied"
        ? "게시글 읽기 권한이 없습니다. Firestore 규칙을 확인해 주세요."
        : "게시글을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    });
  } catch (error) {
    console.error("Firebase 초기화에 실패했습니다.", error);
    setPostStatus("Firebase 연결을 확인해 주세요.");
  }
}

window.addEventListener("pagehide", event => {
  if (!event.persisted) { pageActive = false; ++privateRequest; }
});
connectPostPage();
