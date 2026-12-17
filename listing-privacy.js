(function () {
  "use strict";
  const office = new Set(["01036641861", "0313131862"]);
  const phone = /(?<!\d)(?:0(?:1[016789]|2|[3-6][1-5]|70|50[2-8])|\+82[\s.-]*(?:10|2|[3-6][1-5]|70))[\s().-]*\d{3,4}[\s.-]*\d{4}(?!\d)/g;
  function clean(text) {
    return String(text).replace(phone, match => {
      const digits = match.replace(/\D/g, "").replace(/^82/, "0");
      return office.has(digits) ? match : "[연락처 제거]";
    });
  }
  function cleanData(value) {
    if (typeof value === "string") return clean(value);
    if (Array.isArray(value)) return value.map(cleanData);
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key, typeof item === "number" && /phone|mobile|telNo|contactNumber|연락처|전화번호/i.test(key)
          && clean(item) !== String(item) ? null : cleanData(item)
      ]));
    }
    return value;
  }
  // New public feature text: never infer it from an existing description.
  function listingFeature(value) {
    const text = typeof value === "string" ? value.trim() : "";
    const normalized = text.normalize("NFKC");
    if (!text || text.length > 120 || /[\r\n\u0085\u2028\u2029]/.test(text) || clean(normalized) !== normalized
        || /[0-9]\s*호(?![선실동])|[0-9]\s*호실|비밀\s*메모|소유자\s*(?:번호|연락처)|(?:고객|임대인|매도인)\s*(?:번호|연락처)/i.test(normalized)) return "";
    return text;
  }
  // Format display only; do not infer a unit for unfamiliar text.
  function displayPrice(value) {
    if (typeof value !== "string") return value;
    const text=value.trim();
    const prefix=text.match(/^(?:매매|전세|월세|보증금)\s+/)?.[0] || "";
    const amount=text.slice(prefix.length);
    function parse(token,bare) {
      let m=token.match(/^(\d+(?:,\d{3})*)\s*만\s*원?$/);
      if (m || (bare && /^\d+(?:,\d{3})*$/.test(token))) return Number((m?.[1] || token).replace(/,/g,""));
      m=token.match(/^(\d+(?:\.\d{1,4})?)\s*억(?:\s*원)?(?:\s*(\d+(?:,\d{3})*)\s*(?:만\s*원?)?)?$/);
      return m ? Math.round(Number(m[1])*10000)+Number((m[2]||"0").replace(/,/g,"")) : null;
    }
    function render(n) {
      if (!Number.isSafeInteger(n)||n<0) return null;
      const high=Math.floor(n/10000), low=n%10000;
      return [high ? high.toLocaleString("ko-KR")+"억" : "", low || !high ? low.toLocaleString("ko-KR")+"만원" : ""].filter(Boolean).join(" ");
    }
    const fields=amount.split(/\s*\/\s*/);
    if (fields.length===2) {
      const values=fields.map(x=>render(parse(x,true)));
      return values.every(Boolean) ? prefix+values.join(" / ") : value;
    }
    const formatted=render(parse(amount,false));
    return formatted ? prefix+formatted : value;
  }
  function publicListing(post) {
    if (!post) return post;
    const row = {...post};
    for (const key of Object.keys(row)) {
      if (/private.?memo|secret.?memo|^memo$|^(?:unit|unitNo|unitNumber|roomNumber|hoisu)$|^호수$|^비밀메모$/i.test(key)) delete row[key];
    }
    const unit = /(?:제\s*)?\d{1,6}\s*호(?:실)?(?![선동기차점구])/gu;
    const publicText = value => clean(value.normalize("NFKC")).replace(unit,"[호수 비공개]").replace(/(?:비밀|내부)\s*메모\s*[:：][^\r\n]*/gi,"");
    for (const key of ["title","location","description","listingFeature"]) {
      if (typeof row[key] === "string") row[key] = publicText(row[key]);
    }
    if (Array.isArray(row.propertyTable)) row.propertyTable = row.propertyTable.map(item => {
      const cells=Array.isArray(item)?item:item?.cells;
      if (!Array.isArray(cells)) return item;
      const safe=[];
      for(let i=0;i<cells.length;i+=2) {
        if (/^(?:상세\s*호수|호수|동\s*[·ㆍ/]?\s*호수|비밀\s*메모|내부\s*메모)\s*[:：]?$/i.test(String(cells[i]||"").trim())) continue;
        safe.push(...cells.slice(i,i+2).map(x=>typeof x==="string"?publicText(x):x));
      }
      return Array.isArray(item)?safe:{cells:safe};
    });
    return row;
  }
  const api = {clean,cleanData,listingFeature,displayPrice,publicListing};
  if (typeof module === "object") module.exports = api;
  else window.realtyshPrivacy = api;
})();

