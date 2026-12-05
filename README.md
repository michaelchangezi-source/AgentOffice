# AVENGERS 辦公室（Marvel Pixel HQ）

仿 Threads 嗰個 pixel AI agent 辦公室，Marvel 復仇者主題：你扮 Fury 局長派工，
成隊英雄（美國隊長／鐵甲奇俠／奇異博士／蜘蛛俠／變形俠醫／洛基／蟻俠）幫你做嘢。
背後用 Claude Code headless（行你嘅 Claude Pro 訂閱）真係做嘢，
完成品釘上「任務認領區」等你批。

## 點開

Double-click `start.bat`，或者：

```
python server.py --open
```

瀏覽器會開 http://127.0.0.1:8642/ （網址固定，救入書籤得）

想「撳書籤就入到、唔使自己開 server」：double-click `install_autostart.bat` 一次，
以後開機會自動喺背景起 server（隱藏視窗，唔會彈嘢）。
就算唔小心開多個 server，第二個會自動退出，唔會撞。

## 一次過設定（重要）

Claude desktop app 嘅登入唔會自動過畀 CLI。第一次用（每部機一次）：

**Double-click `login_engine.bat`**，跟畫面三步：
1. 打 `/login` 然後 Enter
2. 揀 Claude account 方式，去瀏覽器撳批准
3. 見到登入成功，打 `/exit`，返去辦公室喺失敗任務卡撳「重試」

（技術背景：desktop app 係 MSIX 包裝，claude.exe 真身喺
`%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\claude-code\<版本>\`，
login_engine.bat 同 server 都會自動搵最新版本，唔使自己揾路徑。）

## 直播模式（唔使設定，自動有）

開住辦公室，再喺 Claude Code（desktop app 或 CLI）做嘢，
辦公室會自動偵測（讀 `~\.claude\projects\` 嘅 session 紀錄，純睇 log 零成本）：

- 有同事會坐低「盯場」，頭頂金色泡泡實時報你個 session 做緊乜（讀檔／改檔／跑指令／上網查嘢）
- 「📡 直播」頻道 tab 有實況：你嘅指令、同事嘅報導、Claude 回覆嘅撮要
- 頂欄有直播 counter，地圖頂條會閃「ON AIR」
- 你部 Claude Code 收工（五分鐘冇動靜），同事就自動返回自己崗位

## 玩法

- 底欄輸入框：「傾偈」＝同 agents 吹水（罐頭回應，唔燒 quota）；
  「派工」＝開卡真做（先排隊，一次做一件，慳 Pro quota）。
- 派工可以俾一個附件檔案路徑，server 會 copy 入 `workspace\inbox\` 先俾 agent 用。
- Agent 做完，卡片會變「待確認」釘喺任務認領區：撳「完成」結案，
  或者「退回」附意見叫佢重做。交付品喺 `workspace\output\task_<id>\`，卡上有 link。
- 角色閒聊係罐頭＋每次真任務順手生成嘅幾句戲，唔會白燒你個 plan。

## 搬去另一部機

成個資料夾 copy 過去（或者用打包 zip 解壓）就得，唔使裝任何 Python 套件。
新機要有三樣嘢：

1. Python 3.8+（python.org 落，裝嗰陣剔「Add Python to PATH」）
2. Claude Code：desktop app 或者 CLI 都得，server 會自動搵
   （desktop app 真身喺 `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\claude-code\`，
   CLI 裝法見 https://claude.com/claude-code ）
3. 嗰部機用 CLI 打 `/login` 登入一次（方法同上面「一次過設定」，路徑睇 server 開機印嗰行）

第一次喺新機派工，如果任務卡出「permissions／not trusted」相關錯誤，
用嗰部機嘅 Claude Code 喺 `workspace\` 資料夾開一次 interactive session 接受 trust 就得。
`state.json` 係本機進度，搬機唔使帶。

## 工程部（網站維護／git）

鐵甲奇俠（Tony Stark）係全公司唯一有得跑指令（Bash）嘅同事，負責網站更新、改 code、git pull/push。
派工嗰陣喺「項目資料夾」填低個網站 repo 路徑，佢就會直接入去做嘢。
安全欄杆：prompt 規定除非任務明文要求，唔准 push、唔准刪嘢、唔准 force；
不過 Bash 始終係真刀真槍，派工描述寫清楚啲。
新機第一次用：repo 資料夾如遇 trust 錯誤，喺嗰度開一次 Claude Code 接受 trust。

## 研究資料庫（Obsidian 得，NotebookLM 唔得）

- Obsidian vault 係本機 markdown，奇異博士讀得晒：派工時「項目資料夾」填 vault 路徑，
  叫佢喺入面搜尋、整理、寫報告都得。
- NotebookLM 係 Google 網頁服務，鎖喺你個 Google 帳號入面，
  辦公室啲 agent 冇你個瀏覽器登入態，入唔到去。想俾佢哋用嘅資料，
  由 NotebookLM export 做檔案放入 vault 或者用附件餵入嚟。

## 注意

- 一般 agent 有 Read/Write/Edit/Glob/Grep/WebSearch/WebFetch 工具，冇 Bash（得阿威有）。
  佢主要喺 `workspace\` 度做嘢，但 Read 技術上讀到部機其他檔案：唔好派敏感嘢。
- 任務 timeout 15 分鐘；server 重啟後未做完嘅任務會自動排返隊。
- 改角色人設／對白：執 `agents.json`。改完 restart server。
