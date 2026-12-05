# AI Agent 辦公室（Pixel Office）設計文件

日期：2026-07-06。狀態：用戶已批准方案 A（/goal 授權細節全權處理）。

## 目的

仿 Threads 原帖嘅 pixel AI agent 辦公室，但接真工作：用戶扮老闆喺公頻派工，
背後用 Claude Code headless（`claude -p`，行用戶現有 Claude Pro 訂閱）真係做嘢，
完成品釘上任務認領區等老闆批核。定位係「真工作前端」，任務量少少地，好玩行先。

## 約束

- 引擎只有 Claude Pro：無 API key、無其他 AI CLI。headless 一次得一件任務排隊做，慳 quota。
- 角色閒聊唔燒 LLM：罐頭對白池＋每次真任務順手生成嘅幾句戲，drip 出嚟。
- CLI 位置：`%APPDATA%\Claude\claude-code\<version>\claude.exe`，server 啟動時自動搵最新版本資料夾。
- 已知現況：desktop app 登入唔互通 CLI，headless 回報「Not logged in」。App 要優雅處理：
  任務卡顯示錯誤＋一次過登入指示（喺 terminal 行 CLI 登入）。

## 架構

三件嘢，全部喺 `C:\Users\staff\Documents\AgentOffice`：

1. `server.py`：Python 3.11 stdlib only（http.server ThreadingHTTPServer），無第三方依賴。
   - 靜態檔案 + JSON API：`GET /api/state`（前端每 1.5s poll）、`POST /api/chat`（老闆傾偈）、
     `POST /api/task`（派工）、`POST /api/task/approve`、`POST /api/task/reject`、`GET /output/...`（交付品）。
   - 任務 worker thread：queue 一次一件，subprocess 開 `claude.exe -p`，
     cwd = `workspace\`，`--allowedTools "Read,Write,Edit,Glob,Grep,WebSearch,WebFetch"`（無 Bash，降風險），
     `--output-format json`。persona ＋任務 prompt，要求交付品寫入 `workspace\output\`，
     回覆固定格式（SUMMARY ＋ BANTER 行），server 寬鬆 parse。
   - 閒聊 thread：每 2-4 分鐘由罐頭池抽一段兩人對話貼落公頻；真任務生成嘅 banter 逐句 drip。
   - state 持久化落 `state.json`（chat log、任務卡、Day 計數）。
2. `static/`：`index.html`＋`app.js`＋`style.css`。Canvas 程序化畫 pixel 辦公室
   （唔用外部素材，零授權問題）：房間（老闆房、創作部、學術研究部、內容行銷部、
   檔案部、生活助理部、茶水間、交誼廳）、桌椅電腦、盆栽、錢堆彩蛋。
   角色係代碼畫嘅 16-bit 小人，掛名牌，閒時喺自己部門漫步／去茶水間，
   工作中坐低打字＋「💻 工作中」泡泡。右欄：辦公室頻道（公頻＋逐角色分頻 tab）、
   任務認領區（卡片：標題、負責人、摘要、交付品 link、完成／退回掣）。
   頂欄：Day 計數＋時鐘＋排隊/執行中/待確認 counter。
   底欄輸入框，兩個掣：「傾偈」（罐頭回應，唔燒 quota）同「派工」（開卡真做）。
3. `agents.json`：角色配置（名、部門、人設、口頭禪、罐頭對白池、專長 routing 關鍵字）。

## 角色陣容（通用辦公室，似原帖）

- 老闆（用戶）：公頻發言身份。
- 組長阿祖：接放任務、派人，全罐頭邏輯（keyword routing），唔燒 LLM。
- 阿墨（創作部）：文書寫作。教授（學術研究部）：research，可用 WebSearch。
- 莎莎（內容行銷部）：文案標題。亞加（檔案部）：本機檔案/Excel 處理。
- 小幫（生活助理部）：生活雜務。

## 任務流程

派工 → 組長開卡（排隊）→ worker 執行（角色坐低工作）→ 完成卡釘上任務認領區（待確認）
→ 老闆「完成」歸檔或「退回」附意見重做（重做 prompt 帶埋原任務＋交付品＋老闆意見）。
附件：派工表單可俾一個檔案路徑，server copy 入 `workspace\inbox\` 先俾 agent 掂。

## 錯誤處理

- headless 未登入／出錯：卡變紅，錯誤訊息＋登入指示顯示喺卡同公頻。
- 任務 timeout（預設 15 分鐘）：kill subprocess，卡標失敗可重試。
- server 重啟：state.json 還原，行到一半嘅任務標返「排隊」。

## 測試

- 起 server 用 preview 工具驗證：地圖繪製、角色郁動、傾偈罐頭回應、派工開卡、counter 正確。
- headless 路徑：真派一件小任務，未登入時驗證友善錯誤卡。
- 唔寫自動化測試套件（單人玩具，人手驗收為主）。

## 唔做（YAGNI）

- 唔用 websocket（poll 夠用）、唔用外部 pixel 素材、唔做多用戶、唔做 agent 並行、
  唔做語音、唔接 Social Power pipeline（用戶揀咗通用辦公室）。
