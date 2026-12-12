(() => {
 const btn=document.getElementById('naver-import-open'), dialog=document.getElementById('naver-import-dialog');
 const list=document.getElementById('naver-import-list'), summary=document.getElementById('naver-import-summary');
 const search=document.getElementById('naver-import-search'); let rows=[], exportDate='';
 const dir={SS:'남향',NN:'북향',EE:'동향',WW:'서향',ES:'남동향',WS:'남서향',EN:'북동향',WN:'북서향'};
 const types={A01:'아파트',A02:'주상복합',A05:'연립',A06:'빌라',B01:'아파트 분양권',C02:'빌라',D02:'상가',E02:'공장'};
 const money=n=>Number.isFinite(n)&&n>=0?`${(n/10000).toLocaleString('ko-KR')}만원`:'';
 function convert(d){const a=d.address||{}, z=d.sizeInfo||{}, p=d.priceInfo||{}, deal={A1:'매매',B1:'전세',B2:'월세'}[d.tradeType]||'';return {id:String(d.articleNumber),name:d.articleName||'-',type:types[d.realEstateType]||'기타',address:d.publicAddress||[a.city,a.division,a.sector].filter(Boolean).join(' '),area:[z.exclusiveSpace>0&&`전용 ${z.exclusiveSpace}㎡`,z.supplySpace>0&&`공급 ${z.supplySpace}㎡`,z.landSpace>0&&`토지 ${z.landSpace}㎡`,z.floorSpace>0&&`연면적 ${z.floorSpace}㎡`].filter(Boolean).join(' / '),deal,price:deal==='매매'?money(p.dealPrice):deal==='전세'?money(p.warrantyPrice):deal==='월세'?`${money(p.warrantyPrice)} / 월 ${money(p.rentPrice)}`:'',source:'네이버',detail:d};}
 document.getElementById('naver-local-file').addEventListener('change',async e=>{try{const j=JSON.parse(await e.target.files[0].text());if(!Array.isArray(j.items))throw Error('상세 JSON 파일을 선택하세요.');rows=[...new Map(j.items.filter(d=>d.status==='EXPOSING'&&/^\d+$/.test(String(d.articleNumber))).map(d=>[String(d.articleNumber),convert(d)])).values()];exportDate='2026-11-30';render();}catch(err){summary.textContent=err.message;}});
 const drafts=()=>database.collection('naverDrafts');
 async function loadDrafts(){if(!isAdmin||!database)return;const snap=await drafts().get();rows=snap.docs.filter(doc=>doc.data().detail).map(doc=>convert(doc.data().detail));render();}
 document.getElementById('naver-save-all').onclick=async()=>{if(!isAdmin||!database||!rows.length)return;if(!confirm(`${rows.length}건을 관리자 전용 검수함에 저장할까요? 공개되지 않습니다.`))return;try{const batch=database.batch();for(const x of rows)batch.set(drafts().doc(x.id),{detail:x.detail},{merge:true});await batch.commit();summary.textContent=`${rows.length}건 비공개 저장 완료`; }catch(e){summary.textContent='저장 실패: '+e.message;}};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const typeOf=s=> /분양권/.test(s)?'presale':/아파트|주상복합|오피스텔/.test(s)?'apartment':/토지|임야/.test(s)?'land':/상가|점포/.test(s)?'commercial':/공장|창고/.test(s)?'warehouse':/주택|다세대|연립|빌라/.test(s)?'house':/지식산업센터/.test(s)?'warehouse':'other';
 const dealOf=s=>/월세/.test(s)?'monthly':/전세/.test(s)?'lease':'sale';
 const norm=s=>String(s||'').toLowerCase().replace(/\s|[()（）·,.-]|블럭|블록|주상복합/g,'');
 const numbers=s=>(String(s||'').match(/\d+(?:\.\d+)?/g)||[]);
 function compare(x){
  const current=Array.isArray(posts)?posts:[];
  const exact=current.filter(p=>String(p.sourceListingId|| (p.id.startsWith("naver-") ? p.id.slice(6) : ""))===x.id);
  const legacy=current.filter(p=>[...String(p.description||"").matchAll(/네이버\s*매물번호\s*:\s*(\d{1,20})(?!\d)/g)].some(m=>m[1]===x.id));
  if(exact.length===1)return {status:'등록됨 (번호 일치)',matched:exact};
  if(exact.length>1)return {status:'중복 의심 · 번호 충돌',matched:exact};
  if(legacy.length)return {status:'중복 의심 · 기존 번호 확인',matched:legacy};
  const similar=current.filter(p=>{
    const title=norm(p.title),name=norm(x.name==='-'?x.address:x.name);
    const sameName=name.length>=3&&title.includes(name);
    const sameType=p.propertyType===typeOf(x.type);
    const priceA=norm(p.price),priceB=norm(x.price);
    const samePrice=priceA&&priceB&&(priceA===priceB);
    const area=numbers(x.area).slice(-1)[0];
    const sameArea=area&&((p.description||'')+' '+(p.title||'')+' '+JSON.stringify(p.propertyTable||'')).includes(area);
    return sameType&&sameName&&(samePrice||sameArea);
  });
  return similar.length?{status:'중복 의심 · 확인 필요',matched:similar}:{status:'신규 후보 · 확인 필요',matched:[]};
 }
 function render(){const q=search.value.trim().toLowerCase();const shown=rows.filter(x=>(filter.value==='전체'||x.deal===filter.value)&&(x.name+' '+x.address+' '+x.id).toLowerCase().includes(q));
 const result=rows.map(compare),registered=result.filter(x=>x.status.startsWith('등록됨')).length,possible=result.filter(x=>x.status.startsWith('중복')).length;
 summary.textContent=`네이버 노출 ${rows.length}건 / 번호 일치 ${registered}건 / 중복 의심 ${possible}건 / 신규 후보 ${rows.length-registered-possible}건 · 신규 후보도 실제 중복 여부 및 광고 표시사항 확인 필요`;
 list.innerHTML=shown.map(x=>{const m=compare(x);return `<div style="padding:12px;border-bottom:1px solid #ddd;display:flex;justify-content:space-between;gap:12px;align-items:center"><div><strong>${esc(x.name==='-'?x.type:x.name)}</strong> <small>${esc(x.source)} / ${esc(x.id)}</small><div>${esc(x.address)} · ${esc(x.area)} · ${esc(x.deal)} ${esc(x.price)}</div><strong style="color:${m.matched.length?'#a65c00':'#226b4b'}">${esc(m.status)}</strong>${m.matched.length?`<div><small>홈페이지 후보: ${esc(m.matched.map(p=>p.title).join(' / '))}</small></div>`:''}</div><button type="button" data-edit="${esc(x.id)}">비공개 수정</button>${m.matched.length?'':`<button type="button" data-id="${esc(x.id)}">등록 양식에 입력</button>`}</div>`}).join('')||'일치하는 매물이 없습니다.';}
 btn.addEventListener('click',async()=>{if(btn.hidden)return;dialog.showModal();try{await loadDrafts();if(rows.length)return;const r=await fetch('naver-listings.json',{cache:'no-store'});if(!r.ok)throw Error('파일을 불러오지 못했습니다');const data=await r.json();rows=data.listings;exportDate=data.exportDate;render();if(!rows.length)summary.textContent="최신 naver_v2.json 파일을 위에서 선택하세요.";}catch(e){summary.textContent=e.message;}});
 document.getElementById('naver-import-close').onclick=()=>dialog.close();search.addEventListener('input',render);
 function preparePublic(x){if(!isAdmin||!x)return;const match=compare(x);if(match.status.startsWith('등록됨')){alert('이미 등록된 매물입니다. 기존 공개 매물을 수정하세요.');return;}if(match.matched.length&&!confirm('중복 의심 매물입니다. 기존 매물과 다른 매물임을 확인하셨습니까?'))return;
 const form=document.getElementById('post-form');document.getElementById('post-create').click();
 const set=(n,v)=>{const el=form.elements.namedItem(n);if(el)el.value=v;};
 set('title',(x.name==='-'?x.type:x.name)+' '+x.deal+' '+x.area);set('propertyType',typeOf(x.type));set('dealType',dealOf(x.deal));set('price',x.price);set('location',x.address);
 set('legalArea',x.area==='-'?'':x.area); if(typeOf(x.type)==='presale'){set('complexName',x.name);set('presaleUse','아파트 분양권');} form.elements.namedItem('propertyType').dispatchEvent(new Event('change')); const d=x.detail||{}, z=d.sizeInfo||{}, t=typeOf(x.type);
 const unit=[d.dongName&&`${d.dongName}동`,d.floor!=null&&d.floor!==''&&`${d.floor}층`].filter(Boolean).join(' ');
 set('location',[x.address,unit].filter(Boolean).join(' '));
 const vals=[['totalFloors',d.totalFloor],['currentFloor',d.floor],['roomCount',d.roomCount],['bathroomCount',d.bathRoomCount],['direction',dir[d.direction]],['directionBasis',d.directionStandard]];
 for(const [n,v] of vals){if(v!=null){set(n,v);set('nonres'+n[0].toUpperCase()+n.slice(1),v);}}
 const fee=d.managementFee;
 const feeText=typeof fee==='number'&&Number.isFinite(fee)&&fee>=0?((t==='presale'&&fee===0)?'입주 전으로 관리비 미정':(/최근\s*3개월\s*평균/.test(d.managementFeeDetails||'')?'월평균 ':'')+fee.toLocaleString('ko-KR')+'원'):typeof fee==='string'&&fee.trim()?fee.trim():(t==='presale'?'입주 전으로 관리비 미정':'');
 if(feeText)for(const n of ['managementFee','nonresManagementFee','presaleManagementFee'])set(n,feeText);
 for(const [key,names] of [['buildingUse',['buildingUse','nonresBuildingUse']],['approvalDate',['approvalDate','nonresApprovalDate']],['moveInDate',['moveInDate','nonresMoveInDate']],['parking',['parking','nonresParking','presaleParking']],['managementFeeDetails',['managementFeeDetails']]]){const v=d[key];if(typeof v==='string'&&v.trim())for(const n of names)set(n,v);}
 for(const name of ['moveInNegotiable','nonresMoveInNegotiable']){const field=form.elements.namedItem(name);if(field)field.checked=d.moveInNegotiable===true;}
 const confirmed=form.elements.namedItem('legalAdConfirmed');if(confirmed)confirmed.checked=false;
 set('unitInfo',unit);set('presaleTotalFloors',d.totalFloor??'');set('presaleRoomCount',d.roomCount??'');set('presaleBathroomCount',d.bathRoomCount??'');set('presaleDirection',dir[d.direction]||'');set('presaleDirectionBasis',d.directionStandard||'');
 if(z.landSpace>0)set('siteArea',`${z.landSpace}㎡`);if(z.floorSpace>0)set('buildingArea',`${z.floorSpace}㎡`);
 const safe=String(d.description||'').split(/\r?\n/).filter(line=>!/(?:\d\s*호(?:\s|$|[,.)])|(?:01[016789]|0\d{1,2})[- .]?\d{3,4}[- .]?\d{4}|비밀메모|소유자|임대인 연락처|매도인 연락처)/.test(line)).join('\n');
 form.dataset.sourceListingId=x.id;
 const draftFeature=String(d.listingFeature??d.articleFeatureDescription??'').trim();
 set('listingFeature',window.realtyshPrivacy.listingFeature(draftFeature));set('description',safe);set('privateMemo',String(d.privateMemo||''));
 dialog.close();alert('확보된 정보를 입력했습니다. 주소 지번, 건축물 용도, 사용승인일, 입주일, 주차, 관리비 등 빈 항목 및 상세설명 개인정보를 확인한 후 등록하세요.');
 }
 list.addEventListener('click',e=>{const b=e.target.closest('button[data-id]');if(b)preparePublic(rows.find(r=>r.id===b.dataset.id));});
 
 const toolbar=document.createElement('div');toolbar.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:12px 0';
 const filter=document.createElement('select');for(const v of ['전체','매매','전세','월세'])filter.add(new Option(v,v));toolbar.append(filter);
 const reload=document.createElement('button');reload.textContent='저장된 매물 새로고침';reload.type='button';toolbar.append(reload);search.before(toolbar);
 const edit=document.createElement('dialog');edit.style.cssText='width:min(600px,90vw);max-height:85vh;overflow:auto;padding:24px;border:1px solid #aaa;border-radius:12px';document.body.append(edit);
 let active=null;
 function openEdit(x){if(!isAdmin)return;active=x;const d=x.detail||{},p=d.priceInfo||{};edit.innerHTML='<h2>비공개 매물 수정</h2>'+[['articleName','매물명',d.articleName],['publicAddress','공개 소재지 (지번까지, 호수 제외)',x.address],['dealPrice','매매가 (원)',p.dealPrice],['warrantyPrice','보증금 (원)',p.warrantyPrice],['rentPrice','월세 (원)',p.rentPrice],['managementFee','관리비 (원 또는 문자)',d.managementFee??(typeOf(x.type)==='presale'?'입주 전으로 관리비 미정':'')],['buildingUse','건축물 용도 (대장 확인)',d.buildingUse],['approvalDate','사용승인일 (대장 확인)',d.approvalDate],['moveInDate','입주 가능일',d.moveInDate],['parking','주차대수',d.parking],['managementFeeDetails','관리비 포함·세부내역',d.managementFeeDetails],['listingFeature','매물특징 (한 줄)',d.listingFeature??d.articleFeatureDescription],['description','매물설명',d.description],['privateMemo','비밀메모',d.privateMemo]].map(([k,l,v])=>'<label style="display:block;margin:10px 0">'+l+(k==='listingFeature'?'<input type="text" maxlength="120" style="display:block;width:100%;box-sizing:border-box" data-field="listingFeature" value="'+esc(v??'')+'"></label>':'<textarea data-field="'+k+'" style="display:block;width:100%;box-sizing:border-box" rows="'+(k==='description'?5:1)+'">'+esc(v??'')+'</textarea></label>')).join('')+'<button type="button" data-action="save">비공개 저장</button> <button type="button" data-action="publish">공개 등록 양식 열기</button> <button type="button" data-action="delete">삭제</button> <button type="button" data-action="close">닫기</button><p data-message></p>';edit.showModal();}
 edit.addEventListener('click',async e=>{const a=e.target.dataset.action;if(!a)return;if(a==='close'){edit.close();return;}if(!isAdmin||!active)return;const msg=edit.querySelector('[data-message]');try{if(a==='delete'){if(!confirm('이 비공개 매물만 삭제할까요?'))return;await drafts().doc(active.id).delete();}else if(a==='save'||a==='publish'){const d={...active.detail,priceInfo:{...active.detail.priceInfo}};for(const el of edit.querySelectorAll('[data-field]')){const k=el.dataset.field,v=el.value.trim();if(k==='listingFeature'){if(v&&!window.realtyshPrivacy.listingFeature(v))throw Error('매물특징은 호수·연락처 없는 한 줄로 입력하세요.');d[k]=v;}else if(k==='managementFee'){if(v.length>120)throw Error('관리비는 120자 이내로 입력하세요.');if(/^\d+$/.test(v)&&!Number.isSafeInteger(Number(v)))throw Error('관리비 금액을 확인하세요.');d[k]=v===''?null:/^\d+$/.test(v)?Number(v):v;}else if(['dealPrice','warrantyPrice','rentPrice'].includes(k)){if(v!==''&&(!/^[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v))))throw Error('금액은 원 단위 숫자로 입력하세요.');d.priceInfo[k]=v===''?0:Number(v);}else d[k]=el.value;}if(a==='publish'&&!String(d.publicAddress||'').trim())throw Error('공개 소재지를 입력하세요.');await drafts().doc(active.id).set({detail:window.realtyshPrivacy.cleanData(d)},{merge:true});if(a==='publish'){const x=convert(d);await loadDrafts();edit.close();preparePublic(x);return;}}await loadDrafts();edit.close();}catch(err){msg.textContent=err.message;}});
 reload.onclick=async()=>{try{await loadDrafts();}catch(e){summary.textContent=e.message;}};filter.onchange=render;
 list.addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b){const x=rows.find(r=>r.id===b.dataset.edit);if(x)openEdit(x);}});

 const obs=new MutationObserver(()=>{const create=document.getElementById('post-create');btn.hidden=create.hidden;});obs.observe(document.getElementById('post-create'),{attributes:true,attributeFilter:['hidden']});
})();