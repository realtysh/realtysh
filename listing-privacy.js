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
  const api = {clean,cleanData};
  if (typeof module === "object") module.exports = api;
  else window.realtyshPrivacy = api;
})();

