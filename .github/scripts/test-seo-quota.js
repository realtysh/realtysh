const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),assert=require("node:assert/strict");
const {refreshSeo}=require("../../generate-seo.js");
const root=fs.mkdtempSync(path.join(os.tmpdir(),"realtysh-seo-quota-"));
let stamp="2026-12-16T00:00:00Z", content="Public original description", views=1, count=2, fail=0, incomplete=false;
const calls=[];
const name=id=>"projects/fake/databases/(default)/documents/posts/"+id;
const response=(value,status=200)=>({ok:status===200,status,json:async()=>value});
const read=f=>fs.readFileSync(path.join(root,f),"utf8");
async function fetchFn(url,options){
 url=String(url);
 calls.push(url);
 if(fail)return response({},fail);
 const time="2026-12-17T00:00:00.123456Z";
 if(url.endsWith(":runAggregationQuery"))return response([{result:{aggregateFields:{total:{integerValue:String(count)}}},readTime:time}]);
 if(url.endsWith(":runQuery")){
  const body=JSON.parse(options.body);
  assert.equal(body.readTime,time);
  assert.deepEqual(body.structuredQuery.select,{fields:[{fieldPath:"updatedAt"}]});
  assert.equal(body.structuredQuery.limit,1);
  return response([{document:{name:name("present"),fields:{updatedAt:{timestampValue:stamp}}},readTime:time}]);
 }
 assert.equal(new URL(url).searchParams.get("readTime"),time);
 const existing=[{name:name("present"),createTime:"2026-12-15T00:00:00Z",updateTime:"2026-12-17T00:00:00Z",fields:{title:{stringValue:"Public listing"},description:{stringValue:content},views:{integerValue:String(views)},updatedAt:{timestampValue:stamp}}}];
 if(count===2&&!incomplete)existing.push({name:name("second"),fields:{title:{stringValue:"Second"},description:{stringValue:"Other stored description"}},createTime:"2026-12-15T00:00:00Z"});
 return response({documents:existing});
}
const run=()=>refreshSeo(root,{fetchFn,version:"v1",now:new Date("2026-12-17T00:00:00Z")});
(async()=>{
 assert.deepEqual(await run(),{changed:true,count:2}); assert.equal(calls.length,3);
 const before=read("seo-build.json"), page=read("posts/present.html");
 views=2000; calls.length=0;
 assert.deepEqual(await run(),{changed:false,count:2}); assert.equal(calls.length,2);
 assert.equal(read("seo-build.json"),before);assert.equal(read("posts/present.html"),page);
 stamp="2026-12-16T01:00:00Z";
 await run(); const privateOnly=JSON.parse(read("seo-build.json"));
 assert.equal(privateOnly.digest,JSON.parse(before).digest);
 assert.notEqual(privateOnly.revision,JSON.parse(before).revision);
 assert.equal(read("posts/present.html"),page);
 content="New public wording";stamp="2026-12-16T02:00:00Z";
 await run(); assert.match(read("posts/present.html"),/New public wording/);
 assert.notEqual(JSON.parse(read("seo-build.json")).digest,privateOnly.digest);
 const second=read("posts/second.html");
 fail=429;
 await assert.rejects(run(),/HTTP 429/);
 assert.equal(read("posts/second.html"),second);fail=0;
 stamp="2026-12-16T03:00:00Z";incomplete=true;
 await assert.rejects(run(),/Incomplete Firestore listing snapshot/);
 assert.equal(read("posts/second.html"),second);incomplete=false;
 count=1;
 await run();assert.ok(!fs.existsSync(path.join(root,"posts/second.html")));
 console.log("Verified update, count-only deletion, no read-through for counters, stable output on non-public edits, fail closed on 429 or incomplete data.");
})().catch(e=>{console.error(e); process.exitCode=1});

