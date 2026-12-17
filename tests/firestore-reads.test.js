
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
    performance:{now:()=>now},renderPosts:()=>renders++,setFirebaseStatus:()=>{},setConnectionError:()=>errors++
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
