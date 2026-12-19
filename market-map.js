(() => {
  const get = (id) => document.getElementById(id);
  const isMobile = () => matchMedia("(max-width:760px)").matches;
  const initialLevel = 6;
  const initialCenter = () => new kakao.maps.LatLng(37.439, 126.786);
  const maximumLevel = 9;
  const addressCache = new Map();
  const buildingCache = new Map();
  let map, geocoder, places, timer, observer, lastSize;
  let markers = [], sequence = 0, renderedLevel, satellite = false, cadastral = false;
  let activeMode = "standard", standardViewport, needsLotteBounds = false;

  function addressKey(address) {
    return String(address || "").normalize("NFKC")
      .replace(/^경기(?:도)?\s*/, "").replace(/번지|일원/g, "").replace(/\s+/g, "");
  }

  function placeKey(name) {
    return String(name || "").normalize("NFKC").toLowerCase()
      .replace(/블럭|bl/g, "블록").replace(/아파트/g, "").replace(/[\s(),.·-]/g, "");
  }

  function cachedLookup(cache, key, run) {
    if (cache.has(key)) return cache.get(key);
    const result = new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(undefined), 4500);
      run((value) => {
        clearTimeout(timeout);
        resolve(value);
      });
    });
    cache.set(key, result);
    result.then((value) => {
      if (value === undefined) cache.delete(key);
    });
    return result;
  }

  function locate(address) {
    return cachedLookup(addressCache, address, (done) => {
      const query = address.replace(/\s*외\s*\d+\s*필지.*$/, "").trim();
      geocoder.addressSearch(query, (results, status) => {
        if (status !== kakao.maps.services.Status.OK) {
          done(status === kakao.maps.services.Status.ZERO_RESULT ? null : undefined);
          return;
        }
        const hit = results[0];
        if (!hit) return done(null);
        const district = hit.address || hit.road_address;
        const region = [district?.region_2depth_name, district?.region_3depth_name].filter(Boolean).join(" ")
          || query.match(/\S+시\s+\S+[동리읍면]/)?.[0] || "기타 지역";
        done({
          position: new kakao.maps.LatLng(Number(hit.y), Number(hit.x)),
          confirmed: new Set([hit.address?.address_name,hit.road_address?.address_name].filter(Boolean).map(addressKey)),
          addressKeys: new Set([address, hit.address?.address_name, hit.road_address?.address_name].filter(Boolean).map(addressKey)),
          region,
          searchRegion: hit.address?.region_2depth_name || hit.road_address?.region_2depth_name || "",
          searchDongs: [...new Set([hit.address?.region_3depth_h_name, hit.address?.region_3depth_name, hit.road_address?.region_3depth_name].filter(Boolean))],
          parcelKey: addressKey(hit.address?.address_name || hit.road_address?.address_name || address),
        });
      });
    });
  }

  function locateBuilding(group, number) {
    const key = group.key + ":" + number;
    return cachedLookup(buildingCache, key, (done) => {
      const query = group.complex + " " + number + "동";
      const addressKeys = new Set(group.addressKeys);
      // Kakao lists the 2BL buildings on the named complex's adjacent mapping parcel.
      if (placeKey(group.complex) === "시흥롯데캐슬시그니처2블록" && addressKeys.has("시흥시은행동288-1")) {
        addressKeys.add("시흥시은행동286-5");
      }
      places.keywordSearch(query, (results, status) => {
        if (status !== kakao.maps.services.Status.OK) {
          done(status === kakao.maps.services.Status.ZERO_RESULT ? null : undefined);
          return;
        }
        const hits = results.filter((hit) => {
          const lat = Number(hit.y);
          const lng = Number(hit.x);
          const meters = Math.hypot((lat - group.position.getLat()) * 111000, (lng - group.position.getLng()) * 88000);
          return placeKey(hit.place_name) === placeKey(query)
            && [hit.address_name, hit.road_address_name].some((address) => addressKeys.has(addressKey(address)))
            && meters >= 8 && meters <= 700;
        });
        const coordinates = new Map(hits.map((hit) => [hit.y + "," + hit.x, hit]));
        if (coordinates.size !== 1) return done(null);
        const hit = [...coordinates.values()][0];
        done(new kakao.maps.LatLng(Number(hit.y), Number(hit.x)));
      });
    });
  }

  function groupBy(items, keyFor) {
    const groups = new Map();
    for (const item of items) {
      const key = keyFor(item);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return groups;
  }

  async function inBatches(items, work) {
    const results = [];
    for (let index = 0; index < items.length; index += 6) {
      results.push(...await Promise.all(items.slice(index, index + 6).map(work)));
    }
    return results;
  }

  async function complexGroups(cards) {
    const groups = [...groupBy(cards, (card) => card.dataset.mapAddress)];
    const located = (await inBatches(groups, async ([address, members]) => {
      const point = await locate(address);
      return point ? members.map((card) => ({ card, address, ...point })) : [];
    })).flat();
    const sites = groupBy(located, (item) => item.parcelKey + ":" + placeKey(item.card.dataset.mapComplex));
    return [...sites].map(([key, items]) => {
      const first = items[0];
      const complex = first.card.dataset.mapComplex || "";
      return {
        ...first, key, complex, label: complex || first.address, kind: "단지·주소",
        cards: items.map((item) => item.card),
        addressKeys: new Set(items.flatMap((item) => [...item.addressKeys])),
      };
    });
  }

  function regionalGroups(groups) {
    return [...groupBy(groups, (group) => group.region)].map(([region, members]) => {
      const lat = members.reduce((sum, group) => sum + group.position.getLat(), 0) / members.length;
      const lng = members.reduce((sum, group) => sum + group.position.getLng(), 0) / members.length;
      return {
        key: "region:" + region,
        label: region,
        kind: "지역",
        cards: members.flatMap((group) => group.cards),
        position: new kakao.maps.LatLng(lat, lng),
      };
    });
  }

  async function detailedGroups(groups) {
    if (!places) return groups;
    const requests = [];
    for (const group of groups) {
      if (!group.complex) continue;
      const buildings = groupBy(group.cards.filter((card) => card.dataset.mapComplex), (card) => card.dataset.mapBuilding);
      for (const [number, cards] of buildings) {
        if (number) requests.push({ group, number, cards });
      }
    }
    const located = (await inBatches(requests, async (item) => {
      const position = await locateBuilding(item.group, item.number);
      return position ? { ...item, position } : null;
    })).filter(Boolean);
    const samePoint = groupBy(located, (item) => item.position.getLat().toFixed(5) + "," + item.position.getLng().toFixed(5));
    const buildings = [...samePoint.values()].filter((items) => items.length === 1).map(([item]) => ({
      key: "building:" + item.group.key + ":" + item.number,
      label: item.group.complex + " " + item.number + "동",
      kind: "동",
      number: item.number,
      cards: item.cards,
      position: item.position,
    }));
    const splitCards = new Set(buildings.flatMap((group) => group.cards));
    return groups.map((group) => ({
      ...group, cards: group.cards.filter((card) => !splitCards.has(card)),
    })).filter((group) => group.cards.length).concat(buildings);
  }

  function selectedRoadview() {
    const selected = window.getMarketMapGroup?.();
    const button = get("map-selected-road");
    button.hidden = !selected || selected.kind === "지역";
    if (button.hidden) return;
    button.onclick = () => {
      const panel = get("map-road");
      get("map-road-wrap").hidden = false;
      panel.replaceChildren();
      const roadview = new kakao.maps.Roadview(panel);
      new kakao.maps.RoadviewClient().getNearestPanoId(selected.position, 50, (id) => {
        if (id) roadview.setPanoId(id, selected.position);
        else panel.textContent = "주변 로드뷰 없음";
      });
    };
  }

  function markerOffsets(groups) {
    const projection = map.getProjection();
    const occupied = [];
    return groups.map((group) => {
      const origin = projection.pointFromCoords(group.position);
      const fits = (x, y) => occupied.every((point) => Math.hypot(x - point.x, y - point.y) >= 48);
      let x = 0, y = 0;
      for (let ring = 1; !fits(origin.x + x, origin.y + y); ring++) {
        const steps = ring * 8;
        for (let step = 0; step < steps; step++) {
          const angle = 2 * Math.PI * step / steps;
          x = Math.round(48 * ring * Math.cos(angle));
          y = Math.round(48 * ring * Math.sin(angle));
          if (fits(origin.x + x, origin.y + y)) break;
        }
      }
      occupied.push({ x: origin.x + x, y: origin.y + y });
      return { x, y };
    });
  }

  // A single static catalog serves the directory and the map. No Firestore reads here.
  const districts = ["신천동","은행동","대야동","미산동","포동","방산동","매화동","계수동"];
  const catalogKey = o => districts[o.i] + "|" + o.n;
  const simple = text => placeKey(text).replace(/^시흥/, "");
  const addresses = o => [o.addr,o.parcel].filter(Boolean).map(a=>addressKey("시흥시 "+a));
  let directory, guide, frame, infoOn = true, selectionNumber = 0;
  const catalog = () => directory ||= fetch("complexes-v2.json",{cache:"no-cache"}).then(r=>{
    if(!r.ok) throw Error("catalog");
    return r.json();
  }).catch(err=>{directory=null;throw err});
  function matchComplex(group, rows) {
    const local = rows.filter(o => group.region === "시흥시 " + districts[o.i]);
    const exact = local.filter(o=>addresses(o).some(a=>group.addressKeys.has(a)));
    if (exact.length === 1) return exact[0];
    const named = local.filter(o => [o.n,o.alias].some(n=>n && simple(n)===simple(group.complex)));
    if(named.length===1) return named[0];
  }
  const rightsCache=new Map();
  function rightsLine(o,data,line){
    const id=data.indexOf(o),part=id%10;
    if(!rightsCache.has(part))rightsCache.set(part,fetch("apt-history-"+part+".json",{cache:"no-cache"})
      .then(r=>r.json()).catch(()=>{rightsCache.delete(part);return null}));
    rightsCache.get(part).then(rows=>{
      const tx=rows?.[id]?.tr?.filter(z=>z[3]==="분양권"&&!/취소|해제/.test(z[5]||"")).sort((a,b)=>b[0].localeCompare(a[0]))[0];
      if(tx){line.textContent="분양권 "+tx[4].replace("만원","만");line.title=tx[0]+" · "+tx[1]+" · "+tx[2];}
    }).catch(()=>{});
  }
  function priceRanges(apt,data,cards){
    const amounts=new Map();
    for(const card of cards){
      const d=card.dataset,price=Number(d.marketPrice);
      if(!(price>0&&Number.isFinite(price))||!["sale","lease"].includes(d.deal))continue;
      if((apt.rights?"presale":"apartment")!==d.kind)continue;
      const address=addressKey(d.mapAddress);
      const group={region:"시흥시 "+districts[apt.i],complex:d.mapComplex,addressKeys:new Set([address])};
      if(!addresses(apt).includes(address)&&!address.startsWith(addressKey(group.region)))continue;
      if(matchComplex(group,data)!==apt)continue;
      const label=d.deal==="lease"?"전세":apt.rights?"분양권 매매":"매매";
      if(!amounts.has(label))amounts.set(label,[]);
      amounts.get(label).push(price);
    }
    return [...amounts].map(([label,values])=>[label,Math.min(...values),Math.max(...values),values.length]);
  }
  async function sendPrices(key){
    let ranges=null;
    try{
      const data=await catalog(),apt=data.find(o=>catalogKey(o)===key);
      if(!apt)return;
      if(typeof loadListings==="function")await loadListings();
      if(typeof listingsLoadedAt!=="undefined"&&Number.isFinite(listingsLoadedAt)){
        ranges=priceRanges(apt,data,document.querySelectorAll('#property-grid .property-card[data-map-complex]'));
      }
    }catch{}
    if(guide.open)frame.contentWindow.postMessage({type:"hyunjin-range",apt:key,ranges},location.origin);
  }
  function openGuide(o, trades=false) {
    const params=new URLSearchParams({v:"24"});
    if(o)params.set("apt",catalogKey(o));
    if(trades)params.set("trades","1");
    if(!o && activeMode==="lotte")params.set("lotte","1");
    const url="apartments.html?"+params;
    if (!window.HTMLDialogElement){location.href=url;return}
    if (!guide) {
      guide=document.createElement("dialog");
      guide.setAttribute("aria-label","우리동네 단지정보");
      guide.style.cssText="width:min(1140px,98vw);max-width:98vw;height:93dvh;max-height:96dvh;padding:0;border:0;border-radius:15px;background:#f4f7f7;margin:auto;box-shadow:0 12px 70px #1236";
      guide.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;background:#10493d;padding:7px 13px;color:white"><strong>현진부동산 · 단지정보</strong><button type="button" style="background:white;color:#153d34;padding:8px 13px;border:0;border-radius:7px;cursor:pointer">닫기 ×</button></div><div role="status" hidden style="padding:8px;background:#fff3cf;color:#332600"></div><iframe title="단지 시세와 실거래가" style="border:none;width:100%;display:block;flex:1;min-height:0"></iframe>';
      document.body.append(guide);
      frame=guide.querySelector("iframe");
      const chat=document.createElement("a");
      chat.href="https://pf.kakao.com/_xbxdyan/chat";chat.target="_blank";chat.rel="noopener";chat.textContent="카카오톡 상담";
      chat.style.cssText="color:#2a2210;background:#fee500;padding:7px;font-size:14px;border-radius:7px";
      guide.querySelector("button").before(chat);
      guide.querySelector("button").onclick=()=>guide.close();
      guide.onclose=()=>{guide.style.display="none";frame.src="about:blank";selectionNumber++};
      window.addEventListener("message",async e=>{
        if(e.source!==frame.contentWindow || e.origin!==location.origin || !guide.open)return;
        if(e.data?.type==="hyunjin-quotes")return sendPrices(e.data.apt);
        if(e.data?.type!=="hyunjin-listings")return;
        const token=++selectionNumber;
        const note=guide.querySelector('[role="status"]');
        note.hidden=false;note.textContent="공개 매물을 확인하고 있습니다.";
        try{
          const data=await catalog(), apt=data.find(x=>catalogKey(x)===e.data.apt);
          if(!apt)return;
          if(get("listing-view").hidden || activeMode==="lotte"){
            document.querySelector('a.all-listings-banner[href="#homes"]').click();
            if(typeof loadListings==="function")await loadListings();
          }
          if(!geocoder)throw Error("map");
          const cards=[...document.querySelectorAll('#property-grid .property-card[data-map-eligible="true"][data-map-complex]')].filter(c=>c.dataset.mapAddress);
          const groups=(await complexGroups(cards)).filter(g=>matchComplex(g,data)===apt);
          if(token!==selectionNumber || !guide.open)return;
          if(!groups.length){note.textContent=apt.n+" · 현재 검색 조건에서 위치가 확인된 매물이 없습니다. 조건을 풀거나 카카오톡으로 문의해 주세요.";return}
          guide.close();
          const position=groups[0].position;
          map.setLevel(4);map.setCenter(position);
          window.selectMarketMapGroup({key:groups[0].key,kind:"단지·주소",position,ids:groups.flatMap(g=>g.cards.map(c=>c.dataset.mapListingId))});
          get("property-grid").scrollIntoView({block:"start"});
        }catch{note.textContent="매물 위치를 확인할 수 없습니다. 전체 매물 목록을 이용해 주세요."}
      });
    }
    guide.querySelector('[role="status"]').hidden=true;
    guide.querySelector("strong").textContent=trades?"실거래가":"단지정보";
    frame.src=url;
    guide.showModal();guide.style.display="flex";guide.style.flexDirection="column";
  }

  let extraPins=[],layerToken=0,layerTimer,shownGroups=[],shownComplexes=[];
  const districtPoints=new Map();
  function clearLayer(){
    extraPins.forEach(pin=>pin.setMap(null));extraPins=[];
  }
  function scheduleLayer(){
    if(!get("complex-hint"))return;
    clearTimeout(layerTimer);
    const token=++layerToken;
    layerTimer=setTimeout(()=>drawLayer(token).catch(()=>{
      if(token===layerToken)get("complex-hint").textContent="단지정보를 불러오지 못했습니다. 기존 지도는 이용 가능합니다.";
    }),230);
  }
  async function drawLayer(token){
    const hint=get("complex-hint");
    clearLayer();
    if(!map || !infoOn || activeMode==="lotte" || map.getLevel()>5){
      hint.textContent=!infoOn?"기존 매물 지도":activeMode==="lotte"?"롯데캐슬 동별 매물":"지도를 확대하면 단지정보가 보입니다.";return;
    }
    const data=await catalog();
    if(token!==layerToken)return;
    const marked=new Set(),busy=[],projection=map.getProjection();
    const xy=p=>projection.containerPointFromCoords(p);
    for(const g of shownGroups)busy.push(xy(g.position));
    const add=(o,point,hasCards,count=0)=>{
      if(!map.getBounds().contain(point))return;
      const p=xy(point), y=p.y-(hasCards?57:0);
      if(!hasCards&&busy.some(q=>Math.abs(q.x-p.x)<88&&Math.abs(q.y-y)<46))return;
      if(busy.some(q=>q.label&&Math.abs(q.x-p.x)<139&&Math.abs(q.y-y)<63))return;
      busy.push({x:p.x,y,label:true});
      const label=document.createElement("button");
      label.type="button";label.title=o.n+" 단지정보";
      label.style.cssText="background:"+(hasCards?"#1459a6":"#f1f3f5")+";color:"+(hasCards?"white":"#35414c")+";border:1px solid "+(hasCards?"white":"#8995a0")+";padding:4px 7px;border-radius:8px;box-shadow:0 1px 4px #0003;font:bold 12px/1.35 sans-serif;cursor:pointer;width:135px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"+(hasCards?"transform:translateY(-57px)":"");
      label.setAttribute("aria-label",o.n+" 단지정보 · 검색 매물 "+count+"건");
      label.textContent=o.n.replace(/^시흥 롯데캐슬 시그니처 ([12])BL$/,"롯데캐슬 $1블록");
      if(hasCards){
        const badge=document.createElement("div");
        badge.textContent="매물 "+count+"건 · 단지정보";
        badge.style.cssText="font:600 11px/1.5 sans-serif;color:#fff3ae";
        label.append(badge);
      }
      if(!o.v || o.v==="-"){const line=document.createElement("div");line.textContent=o.rights?"분양권 거래 보기":"단지정보 보기";label.append(line);if(o.rights)rightsLine(o,data,line)}
      if(o.v&&o.v!=="-"){
        const sub=document.createElement("small");sub.style.cssText="display:block;font:12px/1.4 sans-serif;color:inherit";
        sub.textContent="실거래 "+o.v.split(" (")[0].replace("만원","만");sub.title="최근 매매 실거래 "+o.v;label.append(sub);
      }
      label.onclick=()=>openGuide(o);
      const pin=new kakao.maps.CustomOverlay({position:point,content:label,xAnchor:.5,yAnchor:.5,zIndex:2,clickable:true});
      pin.setMap(map);extraPins.push(pin);
    };
    for(const g of shownComplexes){
      if(!g.cards.some(c=>c.hasAttribute("data-map-complex")))continue;
      const o=matchComplex(g,data);
      if(!o||marked.has(o))continue;
      marked.add(o);add(o,g.position,true,shownComplexes.filter(x=>x.cards.some(c=>c.hasAttribute("data-map-complex"))&&matchComplex(x,data)===o).reduce((n,x)=>n+x.cards.length,0));
    }
    hint.textContent="단지명 · 실거래가와 KB시세 확인　숫자 핀 · 매물 보기";
    if(!geocoder.coord2RegionCode)return;
    const center=map.getCenter();
    const area=await new Promise(resolve=>geocoder.coord2RegionCode(center.getLng(),center.getLat(),list=>{
      resolve(list?.find(x=>x.region_type==="B"&&x.region_2depth_name==="시흥시")?.region_3depth_name);
    }));
    if(token!==layerToken||!area)return;
    const rows=data.filter(o=>districts[o.i]===area && o.addr && !marked.has(o));
    for(let i=0;i<rows.length&&token===layerToken;i+=3){
      await Promise.all(rows.slice(i,i+3).map(async o=>{
        const address="경기도 시흥시 "+o.addr.replace(/ 일원$/,"");
        if(!districtPoints.has(address))districtPoints.set(address,locate(address).then(hit=>{if(hit===undefined)districtPoints.delete(address);return hit}));
        const hit=await districtPoints.get(address);
        if(token===layerToken && hit?.region==="시흥시 "+area && addresses(o).some(a=>hit.confirmed.has(a)))add(o,hit.position,false);
      }));
    }
  }

  function overlay(group, offset) {
    const pin = document.createElement("button");
    pin.type = "button";
    pin.textContent = group.cards.length;
    pin.setAttribute("aria-label", group.label + " 매물 " + group.cards.length + "개");
    pin.dataset.mapGroupKind = group.kind;
    pin.style.cssText = "box-sizing:border-box;width:44px;height:44px;padding:0;border:2px solid white;border-radius:24px;background:#17664d;color:white;font:bold 19px sans-serif;box-shadow:0 2px 5px #0005;cursor:pointer";
    const anchor = document.createElement("div");
    anchor.style.cssText = "position:relative;width:44px;height:44px;pointer-events:none";
    pin.style.pointerEvents = "auto";
    if (activeMode === "lotte" && group.number) {
      const label = document.createElement("span");
      label.className = "lotte-map-pin-building";
      label.textContent = group.number + "동";
      const count = document.createElement("span");
      count.className = "lotte-map-pin-count";
      count.textContent = group.cards.length;
      pin.className = "lotte-map-pin";
      pin.replaceChildren(label, count);
    }
    let position = group.position;
    if (offset.x || offset.y) {
      const projection = map.getProjection();
      const origin = projection.pointFromCoords(position);
      // Move the overlay hit area along with the visible pin.
      position = projection.coordsFromPoint(new kakao.maps.Point(origin.x + offset.x, origin.y + offset.y));
    }
    anchor.append(pin);
    if (window.getMarketMapGroup?.()?.key === group.key) {
      pin.style.background = "white";
      pin.style.color = "#17664d";
      pin.setAttribute("aria-pressed", "true");
    } else pin.setAttribute("aria-pressed", "false");
    pin.onclick = () => {
      const current = window.getMarketMapGroup?.();
      const selection = current?.key === group.key ? null : {
        key: group.key, position: group.position, kind: group.kind,
        ids: group.cards.map((card) => card.dataset.mapListingId),
      };
      window.selectMarketMapGroup(selection);
      if (selection && isMobile()) {
        get("property-grid").querySelector(".property-card:not([hidden])")
          ?.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    };
    return new kakao.maps.CustomOverlay({ position, content: anchor, xAnchor: 0.5, yAnchor: 0.5, zIndex: 3, clickable: true });
  }

  function syncMapMode() {
    const desiredMode = window.getMarketMapMode?.() || "standard";
    if (desiredMode === activeMode) return;
    activeMode = desiredMode;
    get("complex-toggle").hidden=activeMode==="lotte";
    markers.forEach((marker) => marker.setMap(null));
    markers = [];
    if (activeMode === "lotte") {
      standardViewport = { center: map.getCenter(), level: map.getLevel() };
      needsLotteBounds = true;
    } else {
      needsLotteBounds = false;
      map.setLevel(standardViewport?.level ?? initialLevel);
      map.setCenter(standardViewport?.center ?? initialCenter());
    }
  }

  function fitLotteGroups(groups) {
    const bounds = new kakao.maps.LatLngBounds();
    groups.forEach((group) => bounds.extend(group.position));
    const margin = isMobile() ? 56 : 72;
    map.setBounds(bounds, margin, margin, margin, margin);
    if (map.getLevel() < 2) map.setLevel(2);
  }

  function refresh() {
    clearTimeout(timer);
    const token = ++sequence;
    timer = setTimeout(async () => {
      if (!map || !get("market-map").clientWidth || !get("market-map").clientHeight) return;
      syncMapMode();
      const presentation = activeMode;
      const eligible = [...document.querySelectorAll('#property-grid .property-card[data-map-eligible="true"]')];
      const cards = eligible.filter((card) => /(?:로|길|동|리)\s*\d/.test(card.dataset.mapAddress || ""));
      const complexes = await complexGroups(cards);
      if (token !== sequence) return;
      const level = map.getLevel();
      const groups = presentation === "lotte" ? await detailedGroups(complexes)
        : level >= 8 ? regionalGroups(complexes) : level <= 3 ? await detailedGroups(complexes) : complexes;
      if (token !== sequence || (window.getMarketMapMode?.() || "standard") !== presentation) return;
      if (presentation === "lotte" && needsLotteBounds && groups.length) {
        needsLotteBounds = false;
        fitLotteGroups(groups);
      } else if (presentation !== "lotte" && level !== map.getLevel()) return;
      const offsets = markerOffsets(groups);
      const nextMarkers = groups.map((group, index) => overlay(group, offsets[index]));
      nextMarkers.forEach((marker) => marker.setMap(map));
      markers.forEach((marker) => marker.setMap(null));
      markers = nextMarkers;
      renderedLevel = map.getLevel();
      get("market-map").dataset.mapLevel = renderedLevel;
      get("market-map").dataset.mapMode = presentation;
      const count = groups.reduce((sum, group) => sum + group.cards.length, 0);
      const grouping = presentation === "lotte" ? "롯데캐슬 1·2블럭 동별"
        : level >= 8 ? "지역별" : level <= 3 ? "동별·단지별" : "단지별";
      const unmapped = eligible.length - count;
      get("map-status").textContent = "지도 매물 " + count + "개 / 위치 " + groups.length + "곳 · " + grouping
        + (unmapped ? " · 지도에 표시할 위치 미확인 " + unmapped + "개" : "");
      shownGroups=groups;
      shownComplexes=complexes;
      scheduleLayer();
      selectedRoadview();
    }, 150);
  }
  window.refreshMarketMap = refresh;

  function resize() {
    const box = get("market-map");
    if (!box.clientWidth || !box.clientHeight) return;
    if (!map) {
      map = new kakao.maps.Map(box, { center: initialCenter(), level: initialLevel });
      map.setMaxLevel(maximumLevel);
      map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
      geocoder = new kakao.maps.services.Geocoder();
      window.lookupMarketSearchLocations = async (addresses) => new Map(await inBatches(addresses, async (address) => {
        const hit = await locate(address);
        return [address, { region: hit?.searchRegion, dongs: hit?.searchDongs }];
      }));
      window.dispatchEvent(new Event("market-search-locations-ready"));
      if (kakao.maps.services.Places) places = new kakao.maps.services.Places();
      kakao.maps.event.addListener(map, "idle", () => {
        if (map.getLevel() !== renderedLevel) refresh(); else scheduleLayer();
      });
    }
    const size = box.clientWidth + ":" + box.clientHeight;
    if (size !== lastSize) {
      const center = map.getCenter();
      lastSize = size;
      map.relayout();
      map.setCenter(center);
    }
    refresh();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const homeGuide=get("complex-guide"), toggle=get("complex-toggle");
    const targetKey=new URLSearchParams(location.search).get("complex");
    if(targetKey&&homeGuide&&window.HTMLDialogElement)catalog().then(rows=>{
      const target=rows.find(o=>catalogKey(o)===targetKey);
      if(target&&!guide?.open)openGuide(target);
    }).catch(()=>{});
    if(homeGuide && window.HTMLDialogElement)homeGuide.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();openGuide();
    };
    get("apt-list")?.addEventListener("click",()=>get("property-grid").scrollIntoView({block:"start"}));
    for(const id of ["apt-info","apt-prices"]){
      get(id)?.addEventListener("click",async()=>{
        let target;
        if(activeMode!=="lotte" && shownComplexes.length===1){
          try{target=matchComplex(shownComplexes[0],await catalog())}catch{}
        }
        openGuide(target,id==="apt-prices");
      });
    }
    if(toggle)toggle.onclick=()=>{
      infoOn=!infoOn;
      toggle.setAttribute("aria-pressed",String(infoOn));
      toggle.textContent=infoOn?"단지 핀 켜짐":"단지 핀 꺼짐";
      if(!infoOn)clearLayer();
      scheduleLayer();
    };
    get("map-road-close").onclick = () => {
      get("map-road-wrap").hidden = true;
      get("map-road").replaceChildren();
      if (map) resize();
    };
    get("map-clear").onclick = () => window.selectMarketMapGroup(null);
    get("map-toggle").onclick = () => {
      const on = document.querySelector(".market-layout").classList.toggle("map-mode");
      get("map-toggle").textContent = on ? "목록 보기" : "지도 보기";
      if (map) resize();
    };
    get("map-satellite").onclick = () => {
      if (!map) return;
      satellite = !satellite;
      map.setMapTypeId(satellite ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP);
    };
    get("map-cadastral").onclick = () => {
      if (!map) return;
      cadastral = !cadastral;
      map[cadastral ? "addOverlayMapTypeId" : "removeOverlayMapTypeId"](kakao.maps.MapTypeId.USE_DISTRICT);
    };
    const sdk = document.createElement("script");
    sdk.src = "https://dapi.kakao.com/v2/maps/sdk.js?appkey=991c07880ce0214b2105e2da25492304&libraries=services&autoload=false";
    sdk.onload = () => {
      if (!window.kakao?.maps) {
        get("map-status").textContent = "지도 인증 설정 확인 필요";
        return;
      }
      kakao.maps.load(() => {
        resize();
        new MutationObserver(() => { if (!get("listing-view").hidden) resize(); })
          .observe(get("listing-view"), { attributes: true, attributeFilter: ["hidden"] });
        if (window.ResizeObserver) {
          observer = new ResizeObserver(resize);
          observer.observe(get("market-map"));
        } else window.addEventListener("resize", resize);
      });
    };
    sdk.onerror = () => { get("map-status").textContent = "지도를 불러오지 못했습니다. 목록은 이용 가능합니다."; };
    document.head.append(sdk);
  });
})();
