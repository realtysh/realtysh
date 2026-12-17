// generate-seo.js
// 현진부동산 Firestore 매물 -> /posts/<문서ID>.html + sitemap.xml + rss.xml 자동 생성
// 실행: node generate-seo.js
const fs=require("fs"), path=require("path"), {createHash}=require("node:crypto");
const { withComputedPremium } = require("./listing-premium.js");
const {listingFeature,clean,displayPrice,publicListing}=require("./listing-privacy");
const ROOT=__dirname, POSTS_DIR=path.join(ROOT,"posts");
const PROJECT_ID="realtysh-51b01", SITE="https://realtysh.com";
const FIRESTORE_URL=`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/posts`;

function esc(v=""){return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}
function xml(v=""){return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}
function isoDate(v){const d=new Date(v||Date.now());return Number.isNaN(d.getTime())?new Date().toISOString().slice(0,10):d.toISOString().slice(0,10)}
function rfcDate(v){const d=new Date(v||Date.now());return Number.isNaN(d.getTime())?new Date().toUTCString():d.toUTCString()}
function fv(v){if(!v||typeof v!=="object")return ""; if("stringValue"in v)return v.stringValue;if("integerValue"in v)return Number(v.integerValue);if("doubleValue"in v)return v.doubleValue;if("booleanValue"in v)return v.booleanValue;if("timestampValue"in v)return v.timestampValue;if("nullValue"in v)return null;if("arrayValue"in v)return(v.arrayValue.values||[]).map(fv);if("mapValue"in v)return fields(v.mapValue.fields||{});return ""}
function fields(o={}){const r={};for(const[k,v]of Object.entries(o))r[k]=fv(v);return r}
const PROPERTY_TYPES={apartment:"아파트",house:"단독주택",commercial:"상가",warehouse:"공장/창고",presale:"분양권",land:"토지",other:"기타"};
const DEAL_TYPES={sale:"매매",lease:"전세",monthly:"월세"};
function rows(v){return Array.isArray(v)?v.map(r=>Array.isArray(r)?r:(r&&Array.isArray(r.cells)?r.cells:[])).filter(r=>r.length):[]}
function pairs(table){const out=[];for(const row of rows(table)){for(let i=0;i<row.length-1;i+=2){const k=String(row[i]??"").trim(),v=String(row[i+1]??"").trim();if(k&&v)out.push([k,v])}}return out}
function publicText(p){return [p.title,p.location,PROPERTY_TYPES[p.propertyType],DEAL_TYPES[p.dealType],p.price,listingFeature(p.listingFeature),p.description,...pairs(p.propertyTable).flat()].filter(v=>String(v??"").trim()).join(" ").replace(/\s+/g," ").trim()}
function desc(p){const text=publicText(p);return (text||"현진부동산 매물 상세정보입니다.").slice(0,300)}
function seoDescription(id,p){
 const compact=v=>String(v??"").replace(/\s+/g," ").trim();
 const safe=v=>{const t=compact(v), n=t.normalize("NFKC");return t && clean(n)===n && !/[0-9]\s*\uD638(?![\uC120\uC2E4\uB3D9])|[0-9]\s*\uD638\uC2E4|@|\uBE44\uBC00\s*\uBA54\uBAA8/u.test(n)?t:""};
 const parts=[];
 function add(v){const t=safe(v);if(t && !parts.join(" ").includes(t)) parts.push(t);}
 add(p.title); add(p.location); add(p.dealLabel||DEAL_TYPES[p.dealType]); add(p.price);
 add(listingFeature(p.listingFeature));
 const lines=String(p.description||"").split(/\r?\n/);
 const marked=lines.find(v=>/^\s*\u2462\s*/.test(v));
 for(const line of [...(marked?[marked.replace(/^\s*\u2462\s*[^:\n]*:\s*/,"")]:[]),...lines]){
  if(/^(?:[\d\u2460-\u2473\W]*$|.*(?:\uACF5\uC778\uC911\uAC1C\uC0AC\uC0AC\uBB34\uC18C|\uAC10\uC0AC\uD569\uB2C8\uB2E4|\uB300\uD45C\uC790|\uC5F0\uB77D\uCC98))/u.test(line.trim()))continue;
  add(line.replace(/^\s*[-•▪]+\s*/,""));
  if(parts.join(" ").length>=155)break;
 }
 const out=Array.from(parts.join(" ")).slice(0,160).join("").trim();
 return out||desc({});
}
function propertyTableHtml(p){const ps=pairs(p.propertyTable);if(!ps.length)return "";return ps.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}
function jsonLd(id,p,canonical){const image=[p.representativePhotoUrl,...(Array.isArray(p.photoUrls)?p.photoUrls:[]),p.imageUrl].filter(Boolean);return JSON.stringify({"@context":"https://schema.org","@type":"RealEstateListing",name:p.title||"시흥 부동산 매물",description:seoDescription(id,p),url:canonical,image,offers:{"@type":"Offer",priceSpecification:{"@type":"PriceSpecification",description:p.price||"가격 문의"}},address:p.location||"시흥시",additionalProperty:pairs(p.propertyTable).map(([name,value])=>({"@type":"PropertyValue",name,value}))}).replace(/</g,"\\u003c")}

function html(id,p){
 p=withComputedPremium(publicListing(p),id);
 const title=esc(p.title||"시흥 부동산 매물"), price=esc(displayPrice(p.price)||"가격 문의"), location=esc(p.location||"시흥시"), description=esc(seoDescription(id,p));
 const canonical=`${SITE}/posts/${encodeURIComponent(id)}.html`;
 const tableHtml=propertyTableHtml(p), hasTable=Boolean(tableHtml);
 const typeName=esc(PROPERTY_TYPES[p.propertyType]||"매물"), dealName=esc(DEAL_TYPES[p.dealType]||"거래");
 const image=[p.representativePhotoUrl,...(Array.isArray(p.photoUrls)?p.photoUrls:[]),p.imageUrl].find(Boolean);
 return `<!doctype html>
<html lang="ko">
<head>
<base href="/">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f7f8f4">
<meta name="description" content="${description}">
<title>${title} | 현진부동산</title>
<meta property="og:title" content="${title} | 현진부동산">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonical}">
${image?`<meta property="og:image" content="${esc(image)}">`:""}
<script type="application/ld+json" id="property-jsonld">${jsonLd(id,p,canonical)}</script>
<link rel="canonical" id="canonical-url" href="${canonical}">
<link rel="alternate" type="application/rss+xml" title="현진부동산 최신 매물 RSS" href="${SITE}/rss.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Gowun+Batang:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="styles.css?v=listing-fields-1">
<link rel="stylesheet" href="posts.css?v=listing-fields-1">
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js" defer></script>
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js" defer></script>
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js" defer></script>
<script src="firebase-config.js?v=__BUILD_ID__" defer></script>
<script src="../visit-analytics.js?v=4" defer></script>
<script src="../channel-chat.js?v=kakao-20261215" defer></script>
<script src="../listing-privacy.js?v=3" defer></script>
<script src="../listing-premium.js?v=1" defer></script>
<script src="../post.js?v=listing-premium-1&amp;visit=4" defer></script>
</head>
<body>
<a class="skip-link" href="#main">본문으로 건너뛰기</a>
<header class="site-header"><a class="wordmark" href="index.html" aria-label="현진부동산 홈"><span class="wordmark-icon" aria-hidden="true">현</span><span>현진부동산</span></a><nav class="main-nav" aria-label="주요 메뉴"><a href="index.html#homes">매물 목록</a><a href="index.html#contact">상담 문의</a></nav></header>
<main class="post-page" id="main"><div class="post-page-shell">
<a class="post-back-link" href="index.html#homes">← 게시글 목록으로</a>
<p class="post-page-status" id="post-page-status" role="status" aria-live="polite" hidden>게시글을 불러오는 중입니다.</p>
<article class="post-detail" id="post-detail">
<div class="post-detail-heading"><div class="detail-tags" id="post-detail-tags"><span>${typeName}</span><span>${dealName}</span></div><h1 id="post-detail-title">${title}</h1><p class="post-detail-price" id="post-detail-price">${price}</p><p class="post-detail-feature" id="post-detail-feature"${listingFeature(p.listingFeature)?"":" hidden"}>${esc(listingFeature(p.listingFeature))}</p><div class="hyunjin-detail-actions post-detail-actions" id="post-detail-actions"${p.propertyType==="presale"?"":" hidden"}><a class="hyunjin-action-sell" id="post-presale-inquiry" href="index.html#inquiry"${p.propertyType==="presale"?"":" hidden"}>▤ 분양권·매물 접수</a></div><p class="post-detail-location" id="post-detail-location">${location}</p><p class="post-detail-views" id="post-detail-views"></p><div class="post-owner-actions admin-only" id="post-owner-actions" hidden><a class="post-edit-link" id="post-edit-link" href="index.html">수정</a><button class="post-delete-button" id="post-delete-button" type="button">삭제</button></div></div>
<section class="post-property-table-section" id="post-property-table-section" aria-labelledby="post-property-table-title"${hasTable?"":" hidden"}><p class="eyebrow">PROPERTY DETAILS</p><h2 id="post-property-table-title">매물 주요정보</h2><div class="property-table-scroll"><table class="property-info-table"><tbody id="post-property-table">${tableHtml}</tbody></table></div></section>
<section class="post-description" id="post-description-section"${String(p.description||"").trim()?"":" hidden"}><h2>매물설명</h2><p id="post-detail-description">${esc(p.description||"")}</p></section>
<section class="post-property-table-section broker-table-section" id="broker-table-section" aria-labelledby="broker-table-title" hidden><p class="eyebrow">BROKER DETAILS</p><h2 id="broker-table-title">중개사무소 정보</h2><div class="property-table-scroll"><table class="property-info-table"><tbody id="post-broker-table"></tbody></table></div></section>
<figure class="post-info-image" id="post-info-image-container" hidden><img id="post-info-image" alt="매물정보표 이미지" loading="lazy"></figure>
<div class="post-photo-gallery" id="post-photo-gallery"></div>
<section class="post-video-section" id="post-video-section" hidden><p class="eyebrow">VIDEO TOUR</p><h2>영상으로 둘러보기</h2><div class="post-video-frame"><iframe id="post-video" title="매물 소개 영상" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div></section>
</article>
<section class="comments-section" id="comments-section" aria-labelledby="comments-title" hidden><div class="comments-heading"><p class="eyebrow">YOUR THOUGHTS</p><h2 id="comments-title">문의 및 댓글</h2><p>일반 댓글은 공개되며, 비밀댓글은 관리자만 확인할 수 있습니다.</p></div><form class="comment-form" id="comment-form"><label class="post-field"><span>댓글</span><textarea name="message" required maxlength="1000" rows="4" placeholder="매물에 대해 궁금한 점을 남겨주세요."></textarea></label><label class="comment-secret-toggle"><input name="isSecret" type="checkbox"><span>비밀댓글 (관리자만 확인)</span></label><p class="comment-form-status" id="comment-form-status" role="status" aria-live="polite"></p><button class="form-submit" id="comment-submit" type="submit">댓글 등록</button></form><p class="comments-status" id="comments-status" role="status" aria-live="polite">댓글을 불러오는 중입니다.</p><ol class="comment-list" id="comment-list"></ol><div class="private-comments" id="private-comments" hidden><h3>비밀댓글 <span class="admin-only" id="private-comments-admin-label" hidden>(관리자 전용)</span></h3><p class="private-comments-status" id="private-comments-status" role="status" aria-live="polite"></p><ol class="private-comment-list" id="private-comment-list"></ol></div></section>
</div></main>
<footer class="site-footer"><a class="wordmark footer-wordmark" href="index.html"><span class="wordmark-icon" aria-hidden="true">현</span><span>현진부동산</span></a><p>매물 정보와 이미지는 현진 공인중개사사무소가 제공합니다.</p><span class="copyright">© 2026 현진 공인중개사사무소</span></footer>
</body></html>`;
}
const FIRESTORE_ROOT=FIRESTORE_URL.slice(0,-"/posts".length);
const STATE_FILE="seo-build.json";
const hash=s=>createHash("sha256").update(s).digest("hex");
async function requestJson(url, options, fetchFn=fetch){
 const response=await fetchFn(url,{...options,signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error("Firestore SEO request failed: HTTP "+response.status);
 return response.json();
}
async function listingProbe(fetchFn=fetch){
 const from=[{collectionId:"posts"}];
 const run=(action,body)=>requestJson(FIRESTORE_ROOT+":"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)},fetchFn);
 const rows=await run("runAggregationQuery",{structuredAggregationQuery:{structuredQuery:{from},aggregations:[{alias:"total",count:{}}]}});
 const aggregate=rows.find(r=>r.result?.aggregateFields?.total?.integerValue!=null);
 const count=Number(aggregate?.result.aggregateFields.total.integerValue), readTime=aggregate?.readTime;
 if(!Number.isSafeInteger(count)||count<1||!readTime) throw new Error("Invalid Firestore listing count or read time");
 const latest=await run("runQuery",{readTime,structuredQuery:{from,select:{fields:[{fieldPath:"updatedAt"}]},orderBy:[{field:{fieldPath:"updatedAt"},direction:"DESCENDING"}],limit:1}});
 const doc=latest.find(r=>r.document)?.document;
 return {count,readTime,latest:doc?.fields?.updatedAt?.timestampValue||"",latestId:doc?.name?.split("/").pop()||""};
}
async function allPosts(readTime,fetchFn=fetch){
 const posts=[], tokens=new Set(); let token="";
 do {
  const url=new URL(FIRESTORE_URL); url.searchParams.set("pageSize","300");
  if(readTime)url.searchParams.set("readTime",readTime);
  if(token)url.searchParams.set("pageToken",token);
  const data=await requestJson(url,{},fetchFn);
  for(const doc of data.documents||[]){const p=fields(doc.fields||{});posts.push({...p,id:doc.name.split("/").pop(),_createTime:doc.createTime||"",_updateTime:p.updatedAt||doc.createTime||""});}
  token=data.nextPageToken||"";
  if(token&&tokens.has(token))throw Error("Repeated Firestore pagination token"); if(token)tokens.add(token);
 }while(token);
 return posts;
}
async function refreshSeo(root, {fetchFn=fetch,force=false,version,now=new Date()}={}){
 const probe=await listingProbe(fetchFn);
 const revision=hash(JSON.stringify([version,probe.count,probe.latest,probe.latestId]));
 const statePath=path.join(root,STATE_FILE);
 let previous=""; try{previous=JSON.parse(fs.readFileSync(statePath,"utf8")).revision;}catch(e){if(e.code!=="ENOENT")throw e;}
 if(!force&&previous===revision)return {changed:false,count:probe.count};
 const posts=await allPosts(probe.readTime,fetchFn);
 if(posts.length!==probe.count)throw Error("Incomplete Firestore listing snapshot");
 if(!previous&&process.env.GITHUB_ACTIONS==="true"){
  const current=fs.readFileSync(path.join(root,"sitemap.xml"),"utf8");
  const published=[...current.matchAll(/<loc>https:\/\/realtysh\.com\/posts\/([A-Za-z0-9_-]+)\.html<\/loc>/g)].map(x=>x[1]).sort();
  if(JSON.stringify(published)!==JSON.stringify(posts.map(p=>p.id).sort()))throw Error("Initial SEO rollout does not match the existing public listing IDs");
 }
 const built=generate(posts,root,now);
 const names=["sitemap.xml","rss.xml",...built.map(p=>path.join("posts",p.id+".html"))];
 const digest=hash(names.map(f=>hash(fs.readFileSync(path.join(root,f),"utf8").replace(/\r\n/g,"\n"))).join("\n"));
 writeIfChanged(statePath,JSON.stringify({revision,digest})+"\n");
 return {changed:true,count:posts.length};
}
function sitemap(posts){const items=[`  <url><loc>${SITE}/</loc></url>`,...posts.map(p=>`  <url><loc>${SITE}/posts/${encodeURIComponent(p.id)}.html</loc><lastmod>${isoDate(p._seoDate||p._updateTime)}</lastmod></url>`)];return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join("\n")}\n</urlset>\n`}
function rss(posts){const latest=[...posts].sort((a,b)=>new Date(b._seoDate||b._updateTime||0)-new Date(a._seoDate||a._updateTime||0)||a.id.localeCompare(b.id)).slice(0,50);const items=latest.map(p=>{const link=`${SITE}/posts/${encodeURIComponent(p.id)}.html`;return `  <item>\n    <title>${xml(p.title||"시흥 부동산 매물")}</title>\n    <link>${xml(link)}</link>\n    <guid isPermaLink="true">${xml(link)}</guid>\n    <pubDate>${rfcDate(p._seoDate||p._updateTime||p._createTime)}</pubDate>\n    <description>${xml(seoDescription(p.id,p))}</description>\n  </item>`}).join("\n");return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n<channel>\n  <title>현진부동산 최신 매물</title>\n  <link>${SITE}/</link>\n  <description>시흥 공장·창고·상가·토지·아파트·분양권 최신 매물 정보</description>\n  <language>ko</language>\n${items}\n</channel>\n</rss>\n`}
// Fail closed before touching generated files if a partial snapshot would shrink the public site.
function assertListingSnapshot(posts, previousSitemap) {
 const ids = new Set(posts.map(p => p.id));
 if (!posts.length || ids.size !== posts.length || ids.has("")) throw new Error("Invalid public listing snapshot");
 const previous = (previousSitemap.match(/<loc>https:\/\/realtysh\.com\/posts\//g) || []).length;
 if (previous >= 20 && posts.length < previous * 0.75) {
  throw new Error(`Hosting stopped: public listing count dropped from ${previous} to ${posts.length}; verify the Firestore snapshot first.`);
 }
}
function writeIfChanged(file, text){
 if(fs.existsSync(file) && fs.readFileSync(file,"utf8").replace(/\r\n/g,"\n")===text) return false;
 fs.writeFileSync(file,text,"utf8");
 return true;
}
function generate(posts,root=ROOT,now=new Date()){
 const siteFile=path.join(root,"sitemap.xml"), out=path.join(root,"posts");
 const prev=fs.existsSync(siteFile)?fs.readFileSync(siteFile,"utf8"):"";
 assertListingSnapshot(posts,prev);
 const prior=new Map([...prev.matchAll(/<loc>https:\/\/realtysh\.com\/posts\/([^<]+)\.html<\/loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)].map(m=>[m[1],m[2]]));
 const files=posts.map(raw=>{
  const p=publicListing(raw);
  if(!/^[A-Za-z0-9_-]+$/.test(p.id)) throw new Error("Invalid listing ID");
  const file=p.id+".html";
  return {p,file,rendered:html(p.id,p)};
 }).sort((a,b)=>a.file.localeCompare(b.file));
 fs.mkdirSync(out,{recursive:true});
 const keep=new Set(files.map(x=>x.file));
 const dated=files.map(({p,file,rendered})=>{
  const changed=writeIfChanged(path.join(out,file),rendered);
  const old=prior.get(p.id);
  return {...p,_seoDate:changed?(old?isoDate(now):isoDate(p._updateTime||now)):old||isoDate(p._createTime||p._updateTime||now)};
 });
 for(const f of fs.readdirSync(out)) if(f.endsWith(".html")&&!keep.has(f)) fs.unlinkSync(path.join(out,f));
 writeIfChanged(siteFile,sitemap(dated));
 writeIfChanged(path.join(root,"rss.xml"),rss(dated));
 return dated;
}
async function main(){
 if(process.argv.includes("--predeploy") && process.env.GITHUB_ACTIONS==="true" && process.env.REALTYSH_SEO_PREBUILT==="1") return;
 const version=hash([__filename,path.join(ROOT,"listing-premium.js"),path.join(ROOT,"listing-privacy.js")].map(f=>fs.readFileSync(f,"utf8").replace(/\r\n/g,"\n")).join("\n"));
 const result=await refreshSeo(ROOT,{version,force:process.argv.includes("--force")});
 console.log(result.changed?"SEO snapshot verified: "+result.count+" public listings.":"Listing revision unchanged: skipped listing scan and generation.");
}
module.exports = { html, publicText, sitemap, rss, assertListingSnapshot, generate, seoDescription, refreshSeo };
if (require.main === module) main().catch(e=>{console.error("\nSEO 자동 생성 실패:");console.error(e.message||e);process.exitCode=1});
