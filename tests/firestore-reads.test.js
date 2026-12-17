
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const src = f => fs.readFileSync(path.join(root, f),"utf8").replace(/\r\n/g,"\n");
const between = (body, a, b) => body.slice(body.indexOf(a),body.indexOf(b,body.indexOf(a)+1));
test("first customer landing fetches no listings; map shares one 131-doc read and no background reads", async () => {
  const main=src("script.js");
  const list=Array.from({length:131}, (_,i)=>({id:"test-"+i,data:()=>({title:"Fixture "+i})}));
  let now=0, reads=0, renders=0, finish, reject, errors=0;
  const box=vm.createContext({
    database:{collection(name){assert.equal(name,"posts");return {orderBy(){return {get(){reads++;return new Promise((ok,no)=>{finish=ok;reject=no})}}}}}},
    window:{realtyshPrivacy:require("../listing-privacy")},isAdmin:false,performance:{now:()=>now},renderPosts:()=>renders++,setFirebaseStatus:()=>{},setConnectionError:()=>errors++
  });
  vm.runInContext(between(main,"let posts = [];","let isAdmin = false;")+between(main,"function loadListings() {","async function connectFirebase"),box);
  assert.equal(reads,0);
  assert.match(main,/if \(!listingView.hidden \|\| featuredGrid \|\| new URLSearchParams/);
  assert.doesNotMatch(src("index.html"),/id="featured-grid"/);
  const first=box.loadListings(), duplicate=box.loadListings();
  assert.equal(first,duplicate);
  finish({docs:list}); await first;
  assert.equal(reads,1); assert.equal(renders,1);
  assert.equal(vm.runInContext("posts.length",box),131);
  now=4*60*1000;await box.loadListings();assert.equal(reads,1);
  now=60*60*1000;await Promise.resolve();assert.equal(reads,1);
  const retry=box.loadListings();assert.equal(reads,2);
  reject({code:"resource-exhausted"});await retry;
  await box.loadListings();assert.equal(reads,2);assert.equal(errors,1);
  assert.equal(vm.runInContext("posts.length",box),131);
  now+=61000;
  const next=box.loadListings();assert.equal(reads,3);
  vm.runInContext("++listingRevision; posts=posts.slice(1)",box);
  finish({docs:list});await next;
  assert.equal(vm.runInContext("posts.length",box),130,"late old response must not overwrite a local admin edit");
});
test("stats cache deduplicates concurrent same-period reads, expires, drops partial responses and isolates user", async () => {
  let now=0, count=0;
  const box=vm.createContext({performance:{now:()=>now}});
  vm.runInContext(between(src("script.js"),"let statsRequest","async function loadStatsForDate"),box);
  const read=()=>[++count], key="month:2026-12";
  assert.equal(box.cachedStats("admin1",key,read),box.cachedStats("admin1",key,read));
  await box.cachedStats("admin1",key,read);
  assert.equal(count,1);
  await box.cachedStats("admin2",key,read);
  assert.equal(count,2);
  now+=61000; await box.cachedStats("admin2",key,()=>[null]);
  await box.cachedStats("admin2",key,read);
  assert.equal(count,3);
});
test("no permanent Firestore listeners remain; private memo needs a click and failed read cannot erase it", () => {
  for(const n of ["script.js","post.js","news.js","notice.js","visit-analytics.js","market-map.js","naver-import.js"])
    assert.doesNotMatch(src(n),/\.onSnapshot\s*\(/,n);
  const main=src("script.js"), detail=src("post.js");
  assert.match(main,/loadMemo.addEventListener\("click",async\(\)=>\{[\s\S]{0,230}const snap=await ref.get\(\)/);
  assert.match(main,/editingPostId && postForm.elements.namedItem\("privateMemo"\)\?\.disabled/);
  assert.match(detail,/doc\(postId\)\.get\(\)\.then/);
  assert.match(detail,/if \(snapshot.exists\) void loadComments\(\)/);
  assert.match(detail,/function loadComments\(\)[\s\S]{0,190}\.get\(\)/);
  assert.doesNotMatch(between(detail,"    auth.onAuthStateChanged","    database.collection(\"posts\").doc(postId).get()"),/loadComments\(\)/);
});

test("only the edited card is recreated and auth changes discard private card DOM", () => {
  const main=src("script.js"); let creates=0; const children=[];
  const grid={append:card=>children.push(card),replaceChildren:()=>{children.length=0}};
  const box=vm.createContext({propertyGrid:grid,posts:Array.from({length:131},(_,i)=>({id:"fixture-"+i})),isAdmin:true,auth:{currentUser:{uid:"test-admin"}},createPostCard(){creates++;const card={replaceWith(next){children.splice(children.indexOf(card),1,next)},remove(){children.splice(children.indexOf(card),1)}};return card;}});
  vm.runInContext(between(main,"const postCards =","function renderPosts"),box);
  box.reconcilePostCards(); assert.equal(children.length,131); assert.equal(creates,131);
  const old=children[1];vm.runInContext("posts[0]={...posts[0],price:123}",box);box.reconcilePostCards();
  assert.equal(creates,132);assert.equal(children[1],old);
  box.isAdmin=false;box.reconcilePostCards();assert.equal(creates,263);assert.equal(children.length,131);assert.notEqual(children[1],old);
});
test("presentation price and redaction preserve source and remove private units", () => {
  const {displayPrice,publicListing}=require("../listing-privacy");
  assert.equal(displayPrice("49,500\uB9CC\uC6D0"),"4\uC5B5 9,500\uB9CC\uC6D0");
  assert.equal(displayPrice("500/80"),"500\uB9CC\uC6D0 / 80\uB9CC\uC6D0");
  assert.equal(displayPrice("unknown range"),"unknown range");
  const original={location:"101\uB3D9 410\uD638",privateMemo:"SECRET",propertyTable:[["\uD638\uC218","410","\uCE35","4"]]};
  const safe=publicListing(original);assert.doesNotMatch(JSON.stringify(safe),/410|SECRET/);
  assert.match(safe.location,/101/);assert.equal(original.privateMemo,"SECRET");
});
test("road address lookup retains both returned dong names without splitting listing identity", () => {
  const map=src("market-map.js"),main=src("script.js");
  assert.match(map,/searchDongs: \[\.\.\.new Set\(\[hit\.address\?\.region_3depth_h_name, hit\.address\?\.region_3depth_name, hit\.road_address\?\.region_3depth_name\]/);
  assert.match(main,/\.marketDongs \|\| "\[\]"\)\.includes\(dong\)/);
});
