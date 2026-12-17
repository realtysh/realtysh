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
        if (map.getLevel() !== renderedLevel) refresh();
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
