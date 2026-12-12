"use strict";
const fs = require("node:fs");
const { listingFeature } = require("../../listing-privacy");

// Read-only planner. Accept a public Firestore REST snapshot plus rows such as
// [{sourceListingId:"1234567890", listingFeature:"한 줄"}]. Never sends writes.
function planListingFeatures(documents, entries) {
  if (!Array.isArray(documents) || !documents.length || !Array.isArray(entries) || !entries.length) {
    throw new Error("전체 공개 매물 스냅샷과 이관 목록을 확인하세요.");
  }
  const seen = new Set(), targets = new Set(), mutations = [];
  for (const row of entries) {
    const id = row.sourceListingId;
    const value = typeof row.listingFeature === "string" ? row.listingFeature.trim() : null;
    if (typeof id !== "string" || !/^[0-9]{1,20}$/.test(id) || value === null || (value && !listingFeature(value)) || seen.has(id)) {
      throw new Error("중복 번호 또는 잘못된 매물특징: " + String(id || ""));
    }
    seen.add(id);
    const matches = documents.filter(doc => {
      const name = String(doc.name || "").split("/").pop();
      const effective = doc.fields?.sourceListingId?.stringValue || (name.startsWith("naver-") ? name.slice(6) : "");
      return effective === id;
    });
    if (matches.length !== 1) throw new Error("고유 공개 매물 확인 실패: " + id);
    const doc = matches[0];
    if (!doc.updateTime || targets.has(doc.name)) throw new Error("중복 문서 또는 갱신 기준 누락: " + id);
    targets.add(doc.name);
    if ((doc.fields?.listingFeature?.stringValue || "") === value) continue;
    mutations.push({
      update: { name: doc.name, fields: {listingFeature:{stringValue:value}} },
      updateMask: {fieldPaths:["listingFeature"]},
      currentDocument: {updateTime:doc.updateTime}
    });
  }
  return mutations;
}
module.exports = { planListingFeatures };
if (require.main === module) {
  const [snapshotPath, entriesPath] = process.argv.slice(2);
  if (!snapshotPath || !entriesPath) throw new Error("사용법: node .github/scripts/plan-listing-features.js <전체스냅샷.json> <입력.json>");
  const snap = JSON.parse(fs.readFileSync(snapshotPath,"utf8"));
  if (snap.nextPageToken) throw new Error("모든 페이지를 취합한 전체 스냅샷만 사용할 수 있습니다.");
  const rules = planListingFeatures(snap.documents, JSON.parse(fs.readFileSync(entriesPath,"utf8")));
  console.log(JSON.stringify({writeMode:false,count:rules.length,writes:rules}, null, 2));
}
