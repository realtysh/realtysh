"use strict";
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const site='https://realtysh.com';
const base='https://firestore.googleapis.com/v1/projects/realtysh-51b01/databases/(default)/documents/neighborhoodNews';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const clean=v=>(v?.stringValue||'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').trim();
const link=n=>site+'/news-'+n.id+'.html';
async function readNews(){
 const rows=[];
 let token='';
 do{
  const url=new URL(base);
  url.searchParams.set('pageSize','100');
  for(const key of ['title','content','createdAt','updatedAt','published','isPublic','hidden','deleted','status','visibility','draft','isDeleted','isHidden']) url.searchParams.append('mask.fieldPaths',key);
  if(token)url.searchParams.set('pageToken',token);
  const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('Public news request failed: '+res.status);
  const data=await res.json();
  for(const doc of data.documents||[]){
   const id=doc.name.split('/').pop(), f=doc.fields||{};
   if(!/^[A-Za-z0-9_-]+$/.test(id)||!f.createdAt?.timestampValue)continue;
   if(['published','isPublic'].some(k=>f[k]&&f[k].booleanValue!==true)||
      ['hidden','deleted','draft','isDeleted','isHidden'].some(k=>f[k]?.booleanValue)||
      ['status','visibility'].some(k=>f[k]&&!['published','public','공개'].includes(clean(f[k]))))continue;
   const title=clean(f.title),body=clean(f.content);
   if(!title||!body)continue;
   const created=new Date(f.createdAt.timestampValue).toISOString();
   const updated=new Date(f.updatedAt?.timestampValue||doc.updateTime||created).toISOString();
   rows.push({id,title,body,created,updated});
  }
  token=data.nextPageToken;
 }while(token);
 return rows.sort((a,b)=>b.created.localeCompare(a.created)||a.id.localeCompare(b.id));
}
const digest=rows=>crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
function build(dir,rows){
 const read=file=>fs.readFileSync(path.join(dir,file),'utf8');
 const write=(file,s)=>fs.writeFileSync(path.join(dir,file),s);
 const template=read('news.html'), index=site+'/news.html';
 const loading='<p>소식을 불러오는 중입니다.</p>';
 if(!template.includes(loading))throw Error('News template has changed');
 const home=read('index.html');
 write('index.html',home.replace(/<button class="category-button neighborhood-button" id="open-neighborhood-news" type="button">([\s\S]*?)<\/button>/,'<a href="news.html" class="category-button neighborhood-button" id="open-neighborhood-news" style="text-decoration:none;color:inherit">$1</a>'));
 const list=rows.map(n=>'<a class="news-list-row" href="'+link(n)+'"><strong>'+esc(n.title)+'</strong><time>'+n.created.slice(0,10)+'</time><span>›</span></a>').join('');
 const feed='<link rel="alternate" type="application/rss+xml" title="시흥 우리동네 소식" href="'+site+'/news-rss.xml">';
 const canonical=url=>'<link rel="canonical" href="'+url+'">'+feed;
 write('news.html',template.replace('</head>',canonical(index)+'</head>').replace(loading,()=>list||'<p>등록된 우리동네 소식이 없습니다.</p>'));
 for(const n of rows){
  const title=esc(n.title+' | 현진부동산'), desc=esc(Array.from(n.body.replace(/\s+/g,' ')).slice(0,155).join('')),url=link(n);
  const schema={'@context':'https://schema.org','@type':'Article',headline:n.title,mainEntityOfPage:url,datePublished:n.created,dateModified:n.updated,author:{'@type':'Organization',name:'현진공인중개사사무소',url:site+'/'}};
  const meta='<title>'+title+'</title><meta name="description" content="'+desc+'">'+canonical(url)+
   '<meta property="og:type" content="article"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+desc+'"><meta property="og:url" content="'+url+'"><script type="application/ld+json">'+JSON.stringify(schema).replaceAll('<','\\u003c')+'</script>';
  const article='<a href="news.html">← 목록으로</a><article class="news-item"><h1 class="news-detail-title">'+esc(n.title)+'</h1><time>'+n.created.slice(0,10)+'</time><div class="news-content" style="white-space:pre-wrap">'+esc(n.body)+'</div></article>';
  write('news-'+n.id+'.html',template.replace(/<title>.*?<\/title><meta name="description"[^>]*>/,()=>meta).replace(loading,()=>article));
 }
 const map=read('sitemap.xml');
 if(!map.includes('</urlset>'))throw Error('Missing sitemap');
 write('sitemap.xml',map.replace('</urlset>','<url><loc>'+index+'</loc></url>\n'+rows.map(n=>'<url><loc>'+link(n)+'</loc><lastmod>'+n.updated+'</lastmod></url>').join('\n')+'\n</urlset>'));
 write('news-rss.xml','<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>시흥 우리동네 소식 | 현진부동산</title><link>'+index+'</link><description>시흥시 지역 소식</description>'+rows.slice(0,50).map(n=>'<item><title>'+esc(n.title)+'</title><link>'+link(n)+'</link><guid>'+link(n)+'</guid><pubDate>'+new Date(n.created).toUTCString()+'</pubDate><description>'+esc(Array.from(n.body).slice(0,320).join(''))+'</description></item>').join('')+'</channel></rss>');
 write('news-revision.txt',digest(rows));
 console.log('Public news pages:',rows.length);
}
async function check(){
 const rows=await readNews();
 const live=await fetch(site+'/news-revision.txt',{signal:AbortSignal.timeout(20000)});
 if(!live.ok&&live.status!==404)throw Error('News revision check failed: '+live.status);
 const changed=(await live.text()).trim()!==digest(rows);
 fs.appendFileSync(process.env.GITHUB_OUTPUT,'changed='+changed+'\n');
}
module.exports={build,readNews};
if(require.main===module)check().catch(e=>{console.error(e);process.exitCode=1});
