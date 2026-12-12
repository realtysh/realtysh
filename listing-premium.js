/* Optional verified premium on Lotte presale detail pages only. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.realtyshPremium = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";
  const group = "(?:\\d{1,3}(?:,\\d{3})+|\\d+)";
  const moneyDigits = new RegExp("^(" + group + ")(억(?:(" + group + ")만원|원)?|만원|원)$");
  const int = v => Number(String(v || "0").replace(/,/g,""));
  const positive = v => Number.isSafeInteger(v) && v > 0;
  const labelKey = v => String(v ?? "").trim().replace(/\s+/g,"").toLowerCase();
  const baseLabels = new Set(["분양가","공급가"]);
  const optionLabels = new Set(["옵션총액","옵션총액(확장비포함)"]);
  const premiumLabels = new Set(["프리미엄","프리미엄p","프리미엄(p)"]);

  function parseWon(raw, mode) {
    let v = String(raw ?? "").replace(/\s+/g, "");
    if (mode === "sale") v = v.replace(/^매매/, "");
    let sign = 1;
    if (mode === "premium") {
      if (v === "무피") return 0;
      if (/^(?:마피|[-−])/.test(v)) sign = -1;
      v = v.replace(/^(?:마피|[-−+])/, "");
    }
    const m = v.match(moneyDigits);
    if (!m) return null;
    const amount = int(m[1]) * (m[2].startsWith("억") ? 100000000 : m[2] === "만원" ? 10000 : 1) + int(m[3]) * 10000;
    return Number.isSafeInteger(amount) ? (amount ? sign * amount : 0) : null;
  }

  function cells(row) { return Array.isArray(row) ? row : Array.isArray(row?.cells) ? row.cells : []; }
  function values(table, include) {
    return table.flatMap(row => {
      const a = cells(row), out = [];
      for (let i = 0; i + 1 < a.length; i += 2)
        if (include.has(labelKey(a[i])) && String(a[i + 1] ?? "").trim()) out.push(a[i + 1]);
      return out;
    });
  }

  function calculate(post, listingId) {
    const c = post?.premiumCalculation;
    if (!c || c.version !== 1 || post.propertyType !== "presale" || post.dealType !== "sale" ||
      !/롯데\s*캐슬\s*시그니처/.test(String(post.title || "")) ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(listingId || "") || c.listingId !== listingId ||
      !positive(c.baselineSalePriceWon) || !positive(c.basePriceWon) || !Number.isSafeInteger(c.baselinePremiumWon) ||
      !Array.isArray(c.includedOptionAmountsWon) || c.includedOptionAmountsWon.length > 30 ||
      !c.includedOptionAmountsWon.every(positive)) return null;
    if (c.includedOptionAmountsWon.length ? c.noIncludedOptionsConfirmed !== false : c.noIncludedOptionsConfirmed !== true) return null;

    const live = parseWon(post.price,"sale");
    const opt = c.includedOptionAmountsWon.reduce((a,b)=>a+b,0);
    const costs = c.basePriceWon + opt;
    if (!positive(live) || !positive(costs) || c.baselineSalePriceWon - costs !== c.baselinePremiumWon) return null;
    const amount = live - costs;
    const table = Array.isArray(post.propertyTable) ? post.propertyTable : [];
    if (values(table, baseLabels).some(v=>parseWon(v,"base") !== c.basePriceWon) ||
        values(table, optionLabels).some(v=>parseWon(v,"option") !== opt) ||
        values(table, premiumLabels).some(v=>{const parsed=parseWon(v,"premium");return parsed !== c.baselinePremiumWon && parsed !== amount;})) return null;
    return amount;
  }

  function display(amount) {
    const magnitude = Math.abs(amount), sign = amount < 0 ? "-" : amount > 0 ? "+" : "";
    return sign + (magnitude % 10000 === 0 ? (magnitude / 10000).toLocaleString("ko-KR") + "만원" : magnitude.toLocaleString("ko-KR") + "원");
  }

  function withComputedPremium(post, listingId) {
    const amount = calculate(post, listingId);
    if (amount === null) return post;
    let added = false;
    const table = (Array.isArray(post.propertyTable) ? post.propertyTable : []).map(row => {
      const a = cells(row);
      const out = [];
      for (let i = 0; i < a.length; i += 2) {
        if (!premiumLabels.has(labelKey(a[i]))) out.push(...a.slice(i,i+2));
        else if (!added) { out.push("프리미엄 P", display(amount)); added = true; }
      }
      return Array.isArray(row) ? out : { ...row, cells:out };
    }).filter(row=>cells(row).length);
    if (!added) table.push(["프리미엄 P",display(amount)]);
    return { ...post, propertyTable:table };
  }

  return Object.freeze({ parseWon, calculate, withComputedPremium });
});
