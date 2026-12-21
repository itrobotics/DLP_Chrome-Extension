(function (root) {
  "use strict";

  const MAX_CHARS = 20000;

  const ID_LETTERS = {
    A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17,
    I: 34, J: 18, K: 19, L: 20, M: 21, N: 22, O: 35, P: 23,
    Q: 24, R: 25, S: 26, T: 27, U: 28, V: 29, W: 32, X: 30,
    Y: 31, Z: 33
  };

  const RULES = [
    {
      id: "api-key",
      label: "API／存取金鑰",
      severity: "block",
      pattern: /(?<![A-Za-z0-9_])(?:sk-(?:proj-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})(?![A-Za-z0-9_])/g
    },
    {
      id: "password",
      label: "明示密碼",
      severity: "block",
      pattern: /(?:密碼|password|passwd)\s*[:=：]\s*\S{6,}/gi
    },
    {
      id: "credit-card",
      label: "信用卡號",
      severity: "block",
      pattern: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
      validate: (value) => isLuhnValid(value.replace(/[ -]/g, ""))
    },
    {
      id: "tw-id",
      label: "台灣身分證字號",
      severity: "mask",
      pattern: /(?<![A-Za-z0-9])[A-Z][12]\d{8}(?![A-Za-z0-9])/gi,
      validate: isTaiwanIdValid
    },
    {
      id: "mobile",
      label: "台灣手機號碼",
      severity: "mask",
      pattern: /(?<!\d)09\d{2}[- ]?\d{3}[- ]?\d{3}(?!\d)/g
    },
    {
      id: "email",
      label: "Email",
      severity: "mask",
      pattern: /(?<![A-Za-z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}(?![A-Za-z0-9.-])/gi
    }
  ];

  function isLuhnValid(digits) {
    if (!/^\d{13,19}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
    let sum = 0;
    let doubleNext = false;
    for (let index = digits.length - 1; index >= 0; index -= 1) {
      let digit = Number(digits[index]);
      if (doubleNext) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      doubleNext = !doubleNext;
    }
    return sum % 10 === 0;
  }

  function isTaiwanIdValid(value) {
    const id = value.toUpperCase();
    if (!/^[A-Z][12]\d{8}$/.test(id)) return false;
    const letter = ID_LETTERS[id[0]];
    if (letter === undefined) return false;
    const digits = `${letter}${id.slice(1)}`;
    const weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
    return digits.split("").reduce((sum, digit, index) => sum + Number(digit) * weights[index], 0) % 10 === 0;
  }

  function mergedRanges(hits) {
    const ranges = [];
    for (const hit of hits) {
      const last = ranges[ranges.length - 1];
      if (last && hit.start < last.end) {
        last.end = Math.max(last.end, hit.end);
        if (hit.severity === "block") last.severity = "block";
      } else {
        ranges.push({ start: hit.start, end: hit.end, severity: hit.severity });
      }
    }
    return ranges;
  }

  function maskText(text, hits) {
    const ranges = mergedRanges(hits);
    let output = "";
    let cursor = 0;
    for (const range of ranges) {
      output += text.slice(cursor, range.start);
      output += range.severity === "block" ? "[已移除敏感憑證／卡號]" : "[已遮蔽個資]";
      cursor = range.end;
    }
    return output + text.slice(cursor);
  }

  function scanText(input) {
    const text = String(input ?? "");
    if (text.length > MAX_CHARS) {
      return { action: "review", hits: [], maskedText: "", reason: `超過 ${MAX_CHARS} 字，請分段檢查。` };
    }

    const hits = [];
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0;
      for (const match of text.matchAll(rule.pattern)) {
        if (rule.validate && !rule.validate(match[0])) continue;
        hits.push({
          id: rule.id,
          label: rule.label,
          severity: rule.severity,
          start: match.index,
          end: match.index + match[0].length
        });
      }
    }
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    const action = hits.some((hit) => hit.severity === "block")
      ? "block"
      : hits.length ? "mask" : "allow";
    return { action, hits, maskedText: maskText(text, hits), reason: "" };
  }

  const api = { MAX_CHARS, scanText, isTaiwanIdValid, isLuhnValid };
  root.DlpDetector = api;
})(globalThis);
