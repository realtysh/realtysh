"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {visitDetails,displayTime,attribution,summarize} = require("../visit-analytics");
const stamp = iso => ({toMillis:()=>Date.parse(iso)});
const e = (session,kind,ms,extra={}) => ({session,kind,ms,...extra});
test("restores legacy and current visits without inventing historical fields",()=>{
  const at=stamp("2026-12-14T15:00:07Z");
  const [latest,old,missing] = visitDetails([
    e("new","visit",0,{createdAt:at,source:"naver-paid",repeat:false,keyword:"시흥 아파트"}),
    e("new","interaction",20),e("new","detail",900,{postId:"sample-a"}),
    e("new","checkpoint",4900,{postId:"sample-a"}),e("new","end",5400,{postId:"sample-a"}),
    e("new","detail",6000,{postId:"sample-b"}),e("new","detail",7000,{postId:"sample-a"}),
    e("new","end",9500,{postId:"sample-a"}),e("new","kakao_listing",8000),
    e("orphan","detail",0),e("robot","visit",0,{createdAt:at}),e("robot","bot",10)
  ],[{createdAt:stamp("2026-12-14T14:59:59Z"),source:"네이버",landingPath:"/post.html?secret=private",device:"PC"}]);
  assert.equal(displayTime(latest.at),"2026-12-15 00:00:07");
  assert.equal(latest.type,"신규 방문");
  assert.equal(latest.keyword,"시흥 아파트");
  assert.equal(latest.kakao,1);
  assert.equal(latest.dwell,9500);
  assert.deepEqual(latest.viewed,[{id:"sample-a",views:2,ms:7000},{id:"sample-b",views:1,ms:null}]);
  assert.equal(old.path,"/post.html");
  assert.equal(old.dwell,null);
  assert.equal(old.source,"네이버 (유형 기록 없음)");
  assert.equal(missing.at,null);
  assert.equal(missing.anonymousDetails,1);
});
test("paid, organic, and absent referrer stay distinct and keywords are not inferred",()=>{
  assert.deepEqual(attribution("https://realtysh.com/?n_ad=test&n_query="+encodeURIComponent("시흥 아파트"),""),{source:"naver-paid",keyword:"시흥 아파트"});
  assert.deepEqual(attribution("https://realtysh.com/","https://search.naver.com/search.naver"),{source:"naver-organic",keyword:""});
  assert.deepEqual(attribution("https://realtysh.com/",""),{source:"direct",keyword:""});
  assert.deepEqual(attribution("https://realtysh.com/?n_query=01012345678",""),{source:"naver-unknown",keyword:""});
  assert.equal(attribution("https://realtysh.com/","https://search.naver.com/?query="+encodeURIComponent("시흥 토지")).keyword,"시흥 토지");
});
test("new Kakao events are not conflated with legacy chat clicks",()=>{
  const out=summarize([e("a","chat_top",10),e("a","kakao_top",11),e("a","kakao_listing",12),e("b","bot",3),e("b","kakao_bottom",8)]);
  assert.deepEqual([out.chat_top,out.kakao_top,out.kakao_bottom,out.kakao_listing],[1,1,0,1]);
});

test("ordinary page dwell events cannot hide visitor rows", () => {
  const rows = visitDetails([
    e("first","visit",0,{createdAt:stamp("2026-12-15T13:00:29Z"),repeat:false}),
    e("first","checkpoint",1200), e("first","end",2000),
    e("repeat","visit",0,{createdAt:stamp("2026-12-15T13:01:02Z"),repeat:true}),
    e("repeat","detail",10), e("repeat","end",900)
  ], [{createdAt:stamp("2026-12-15T12:11:43Z")}]);
  assert.deepEqual(rows.map(r=>[displayTime(r.at),r.type,r.dwell]),[
    ["2026-12-15 22:01:02","재방문",900],
    ["2026-12-15 22:00:29","신규 방문",2000],
    ["2026-12-15 21:11:43","분류 기록 없음",null]
  ]);
});
