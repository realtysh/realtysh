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
  const api = {clean,cleanData,listingFeature};
  if (typeof module === "object") module.exports = api;
  else window.realtyshPrivacy = api;
})();

