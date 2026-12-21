(function (root) {
  "use strict";

  // 學生接自己的程式時，只需改寫 onDetected。
  // originalText 是敏感原文；此範例只在瀏覽器內使用，不上傳或儲存。
  root.DlpIntegration = {
    async onDetected(detection) {
      // detection = {
      //   trigger: "paste" | "send",
      //   originalText: string,
      //   action: "mask" | "block",
      //   hits: [{ id, label, severity, start, end }],
      //   maskedText: string
      // }
      // 在這裡呼叫自己的 JS 函式，例如：
      // const answer = await myAnalyzer(detection.originalText);
      // return { message: answer.message };
      void detection;
      return { message: "自訂程式接點已觸發；可在 integration.js 改寫。" };
    }
  };
})(globalThis);
