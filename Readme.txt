ChatGPT 送出前攔截：Chrome Extension 課堂示範版

用途
依「08_企業AI資料外洩即時攔截系統_AI核心與MVP方案」製作的簡化原型。
只在 https://chatgpt.com/ 運作；不需要 API 金鑰或本機伺服器。

安裝與展示
1. 在 Chrome 開啟 chrome://extensions，啟用「開發人員模式」。
2. 按「載入未封裝項目」，選擇 dlp-text-extension 資料夾。
3. 開啟或重新整理 https://chatgpt.com/。
4. 在 ChatGPT 輸入 demo@example.com，輸入框附近會顯示「送出前提醒」。
5. 按 Enter 或傳送按鈕，頁面會跳出攔截視窗，顯示命中的格式和遮蔽版。
6. 按「改用遮蔽文字」只會替換輸入框內容，不會自動送出。

技術流程
manifest.json 指定只在 chatgpt.com 依序載入 detector.js、integration.js 與 content.js。
content.js 監聽輸入、貼上和送出，呼叫 detector.js 檢查文字。
detector.js 使用 Regex 與檢查碼辨識常見敏感格式。
攔截視窗由 content.js 直接建立在 ChatGPT 頁面上，不需要 popup.html。

接上自己的程式
請打開 integration.js，改寫 DlpIntegration.onDetected(detection)。
當貼上或送出被本機規則攔下時，content.js 會呼叫它。此回呼不會改變攔截結果，
也不會自動把訊息送給 ChatGPT。

detection.trigger      觸發來源：paste（貼上）或 send（送出）
detection.originalText 被檢查的原文：貼上時是該段貼上文字，送出時是整個輸入框
detection.action       mask（個資）或 block（高風險）
detection.hits         命中的規則、類型與原文位置
detection.maskedText   遮蔽後文字

onDetected 可以呼叫自己的 JavaScript 函式，並回傳 { message: "分析結果" }。
message 會顯示在攔截視窗中。預設範例只顯示「接點已觸發」，沒有上傳原文。

若自己的程式是本機 Python／FastAPI 服務，後續架構是：
content.js → chrome.runtime.sendMessage → 擴充功能 service worker → 固定的 localhost API。
此時才需要在 manifest.json 增加 background.service_worker 及 localhost 的
host_permissions，並在 service worker 驗證請求和回應。本示範尚未啟用網路連線。

可辨識格式
Email、台灣手機、通過檢查碼的台灣身分證字號、通過 Luhn 檢查的卡號，
以及部分常見 API 金鑰與明示密碼格式。超過 20,000 字會要求分段檢查。

限制
本版只檢查瀏覽器輸入框的文字，不會解密 HTTPS，也沒有後端、AI 模型或圖片 OCR。
未命中規則不代表內容安全。網站介面改版、其他網站或 App、直接發送網路請求，
都可能繞過此課堂原型。它不是企業級 DLP。

課堂展示請使用示範文字，不要輸入真實個資或金鑰。
