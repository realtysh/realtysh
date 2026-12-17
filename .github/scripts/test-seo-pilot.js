const fs=require("node:fs"), os=require("node:os"), path=require("node:path"), assert=require("node:assert/strict");
const {generate,html,seoDescription}=require("../../generate-seo.js");
const root=fs.mkdtempSync(path.join(os.tmpdir(),"realtysh-seo-test-"));
const id="hvp1bMuGFoQbUd7ldUyU";
const pilot={id,title:"Property",price:"50",location:"Test district",description:"Public full detail\n\u2462 location: easy truck access",listingFeature:"Large yard",privateMemo:"PRIVATE_SENTINEL",phone:"01099999999",_updateTime:"2026-12-16T00:00:00Z"};
const other={...pilot,id:"another-post"};
const read=f=>fs.readFileSync(path.join(root,f),"utf8");
try{
 generate([pilot,other],root,new Date("2026-12-16"));
 const keys=["sitemap.xml","rss.xml","posts/"+id+".html","posts/"+other.id+".html"];
 const before=keys.map(read);
 assert.match(before[2],/canonical-url" href="https:\/\/realtysh\.com\/posts\/hvp1bMuGFoQbUd7ldUyU\.html"/);
 assert.match(before[2],/Large yard/);
 assert.match(before[2],/Public full detail/);
 assert.match(before[2],/easy truck access/);
 assert.doesNotMatch(before[2],/PRIVATE_SENTINEL|01099999999|name="keywords"/);
 assert.doesNotMatch(before[3],/name="keywords"/);
 assert.match(before[3],/easy truck access/);
 assert.doesNotMatch(seoDescription(id,{...pilot,description:"\u2462 note: someone@example.com"}),/example.com/);
 const viewed={...pilot,views:100,_updateTime:"2026-12-17T00:00:00Z"};
 generate([other,viewed],root,new Date("2026-12-17"));
 assert.deepEqual(keys.map(read),before);
 generate([{...viewed,description:"Changed public detail"},other],root,new Date("2026-12-18"));
 assert.match(read(keys[2]),/Changed public detail/);
 assert.equal(read(keys[3]),before[3]);
 assert.match(read(keys[0]),/2026-12-18/);
 assert.throws(()=>generate([],root),/Invalid public listing snapshot/);
 assert.throws(()=>generate([{...pilot,id:"../invalid"}],root),/Invalid listing ID/);
 assert.match(html(id,{...pilot,listingFeature:""}),/id="post-detail-feature" hidden/);
 console.log("SEO rollout tests passed: stable canonical; full public content; no private fields; no churn on view-only changes.");
}finally{
 // Do not delete the test fixture directory outside the workspace on Windows.
}
