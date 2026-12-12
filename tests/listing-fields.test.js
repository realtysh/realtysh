"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { listingFeature } = require("../listing-privacy");
const { planListingFeatures } = require("../.github/scripts/plan-listing-features");
const { html, publicText } = require("../generate-seo");
const dog = { title:"검증용 매물", description:"기존 첫째 줄\n기존 둘째 줄", price:"9,000만원",propertyType:"house", listingFeature:"별도 한 줄 특징" };
test("public feature rejects private info and multiline; description stays separate", () => {
  assert.equal(listingFeature("  한 줄 특징   "), "한 줄 특징");
  for (const bad of ["12호", "１２호", "주소 102호실", "둘\n줄", "임대인 연락처", "010-1234-5678", "비밀 메모", "가".repeat(121)]) assert.equal(listingFeature(bad),"");
  assert.equal(listingFeature("1호선 이용"), "1호선 이용");
  const page=html("sample",dog);
  assert.match(page,/post-detail-price[^>]*>[^<]*<\/p><p class="post-detail-feature"[^>]*>별도 한 줄 특징<\/p>/);
  assert.ok(page.indexOf('id="post-property-table-section"')<page.indexOf('id="post-description-section"'));
  assert.match(page,/기존 첫째 줄\n기존 둘째 줄/);
  assert.ok(publicText(dog).indexOf("별도 한 줄 특징")<publicText(dog).indexOf("기존 첫째 줄"));
  assert.match(html("sample",{...dog,listingFeature:"",description:" "}),/id="post-detail-feature" hidden/);
  assert.match(html("sample",{...dog,listingFeature:"",description:" "}),/id="post-description-section" hidden/);
  assert.doesNotMatch(html("sample",{...dog,listingFeature:"<\/script><b>test<\/b>"}),/<\/script><b>test<\/b>/i);
});
test("bulk preview is fail-closed and updates only a separate feature",()=> {
  const doc={name:"projects/demo/databases/(default)/documents/posts/naver-0123", updateTime:"2026-12-12T00:00:00Z", fields:{sourceListingId:{stringValue:"0042"},description:{stringValue:dog.description}}};
  const row={sourceListingId:"0042",listingFeature:"한 줄"};
  const original=JSON.stringify(doc);const result=planListingFeatures([doc],[row]);
  assert.deepEqual(result[0].updateMask.fieldPaths,["listingFeature"]);
  assert.deepEqual(result[0].currentDocument,{updateTime:doc.updateTime});
  assert.equal(JSON.stringify(doc),original);
  assert.throws(()=>planListingFeatures([doc],[row,row]));
  assert.throws(()=>planListingFeatures([doc,{...doc,name:doc.name+"2"}],[row]));
  assert.throws(()=>planListingFeatures([doc],[{...row,sourceListingId:"0123"}]));
  assert.throws(()=>planListingFeatures([doc],[{...row,listingFeature:"102호"}]));
});
test("fixed and context detail controls remain type scoped in generated markup",()=>{
 const residential=html("sample",dog),presale=html("presale",{...dog,propertyType:"presale"});
 assert.ok(!residential.includes("이 매물 전화 상담하기"));
  assert.match(residential,/id="post-presale-inquiry"[^>]* hidden>/);
 assert.ok(presale.includes("분양권·매물 접수"));
});
