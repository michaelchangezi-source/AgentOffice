#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AI Agent 辦公室 — 本機 server。
用戶扮老闆派工，背後用 Claude Code headless (claude -p) 真係做嘢。
Python 3.11 stdlib only，無第三方依賴。
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import random
import webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

BASE = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE, "static")
WORKSPACE = os.path.join(BASE, "workspace")
OUTPUT_DIR = os.path.join(WORKSPACE, "output")
INBOX_DIR = os.path.join(WORKSPACE, "inbox")
STATE_FILE = os.path.join(BASE, "state.json")
AGENTS_FILE = os.path.join(BASE, "agents.json")

PORT = 8642
TASK_TIMEOUT = 900          # 一件任務最多 15 分鐘
MAX_TURNS = "40"
ALLOWED_TOOLS = "Read,Write,Edit,Glob,Grep,WebSearch,WebFetch"
CHAT_KEEP = 600             # chat log 最多保留幾多條

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

with open(AGENTS_FILE, encoding="utf-8") as f:
    CFG = json.load(f)
AGENTS = {a["id"]: a for a in CFG["agents"]}
LEADER_ID = CFG["leader"]
LLM_AGENTS = [a for a in CFG["agents"] if a.get("llm")]

LOCK = threading.RLock()
AGENT_STATUS = {a["id"]: "idle" for a in CFG["agents"]}   # idle | working
DRIP = []          # [{at, channel, from_id, text}] 排期出街嘅對白
LAST_CANNED = time.time()
ENGINE_HINT = ""   # 最近一次引擎錯誤提示（例如未登入）


# ---------------------------------------------------------------- state

def default_state():
    return {"day_started": time.time(), "chat": [], "tasks": [],
            "next_chat_id": 1, "next_task_id": 1}


def load_state():
    try:
        with open(STATE_FILE, encoding="utf-8") as f:
            st = json.load(f)
        # server 上次熄咗，行到一半嘅任務放返落隊
        for t in st["tasks"]:
            if t["status"] == "running":
                t["status"] = "queued"
        return st
    except (OSError, ValueError, KeyError):
        return default_state()


STATE = load_state()


def save_state():
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(STATE, f, ensure_ascii=False, indent=1)
    os.replace(tmp, STATE_FILE)


def add_chat(channel, from_id, text):
    with LOCK:
        name = "老闆" if from_id == "boss" else AGENTS.get(from_id, {}).get("name", from_id)
        msg = {"id": STATE["next_chat_id"], "channel": channel, "from": from_id,
               "name": name, "text": text, "ts": time.time()}
        STATE["next_chat_id"] += 1
        STATE["chat"].append(msg)
        if len(STATE["chat"]) > CHAT_KEEP:
            STATE["chat"] = STATE["chat"][-CHAT_KEEP:]
        save_state()
        return msg


def schedule_chat(delay, channel, from_id, text):
    with LOCK:
        DRIP.append({"at": time.time() + delay, "channel": channel,
                     "from_id": from_id, "text": text})


# ---------------------------------------------------------------- engine

def find_claude():
    """搵 Claude Code CLI。desktop app 係 MSIX 包裝，佢嘅 AppData\\Roaming 係虛擬化：
    喺 app 環境入面先見到 %APPDATA% 嗰份，普通 process 要去 Packages LocalCache 搵真身。"""
    exe = shutil.which("claude")
    if exe:
        return exe

    def vkey(s):
        return [int(x) for x in re.findall(r"\d+", s)] or [0]

    roots = [os.path.join(os.environ.get("APPDATA", ""), "Claude", "claude-code")]
    pkgs = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Packages")
    if os.path.isdir(pkgs):
        for d in os.listdir(pkgs):
            if d.startswith("Claude_"):
                roots.append(os.path.join(pkgs, d, "LocalCache", "Roaming",
                                          "Claude", "claude-code"))
    found = []   # (version_key, priority, path)；同版本優先俾 Packages 真身，
    for i, root in enumerate(roots):   # 咁樣顯示畀用戶嘅登入路徑先係佢部機開到嗰個
        if not os.path.isdir(root):
            continue
        try:
            for d in os.listdir(root):
                p = os.path.join(root, d, "claude.exe")
                if os.path.isfile(p):
                    found.append((vkey(d), i, p))
        except OSError:
            continue
    if not found:
        return None
    found.sort(key=lambda t: (t[0], t[1]), reverse=True)
    return found[0][2]


CLAUDE_EXE = find_claude()

LOGIN_HELP = ("引擎未登入。一次過設定：開 PowerShell 行  & \"{exe}\"  ，"
              "入到去打 /login 用你嘅 Claude Pro 帳號登入一次，完成後打 /exit。"
              "之後喺任務卡撳「重試」就得。").format(exe=CLAUDE_EXE or "claude")


def clean_env():
    env = dict(os.environ)
    for k in list(env):
        if k.startswith("CLAUDE"):
            del env[k]
    return env


def build_prompt(task, agent, colleague):
    lines = [
        "你係 pixel 辦公室入面嘅職員「{}」（{}，{}）。".format(
            agent["name"], agent["dept"], agent["role"]),
        "人設：{}".format(agent["persona"]),
        "",
        "老闆而家派咗呢個任務畀你：",
        task["desc"],
        "",
    ]
    if task.get("attachment_name"):
        lines.append("老闆附咗檔案畀你，喺 {} 。".format(
            os.path.join(INBOX_DIR, task["attachment_name"]) if task.get("workdir")
            else "inbox/" + task["attachment_name"]))
    if task.get("boss_note"):
        lines += ["", "注意：你上次交嘅貨老闆退咗返嚟，老闆意見："
                  , task["boss_note"]
                  , "上次你嘅交代係：{}".format(task.get("summary", "(無)"))]
    if task.get("workdir"):
        rules = [
            "",
            "規則：",
            "- 你而家身處老闆指定嘅項目資料夾（當前資料夾），直接喺入面做嘢，唔好走出去改其他地方嘅嘢。",
            "- 只做任務講明嘅範圍。除非任務明文要求，唔准 git push、唔准刪檔案、唔准 force 任何嘢。",
            "- 改嘢之前先睇清楚現有結構同風格，跟返佢嚟改。",
        ]
    else:
        rules = [
            "",
            "規則：",
            "- 你只可以喺當前工作資料夾入面讀寫檔案，交付品一律寫入 output/task_{}/ 資料夾（自己建立）。".format(task["id"]),
            "- 交付品檔案要有清楚名（.md / .xlsx / .csv 等按內容決定），用繁體中文。",
        ]
    lines += rules + [
        "- 需要上網搜資料就用 web search。",
        "- 做完之後，你嘅最後回覆必須用以下格式（純文字，每項一行，唔好用 code block）：",
        "SUMMARY: <用你嘅人設語氣，一兩句向老闆交代做咗咩、交付品檔名>",
        "BANTER1: <你完成工作後喺辦公室講嘅一句戲，香港口語，符合人設>",
        "BANTER2: <同事「{}」聽到之後嘅一句回應，符合佢嘅人設：{}>".format(
            colleague["name"], colleague["persona"]),
        "BANTER3: <你再回一句收尾>",
    ]
    return "\n".join(lines)


def parse_result_text(text, agent_id, colleague_id):
    summary = None
    banter = []
    for line in text.splitlines():
        m = re.match(r"\s*SUMMARY\s*[:：]\s*(.+)", line, re.I)
        if m:
            summary = m.group(1).strip()
            continue
        m = re.match(r"\s*BANTER(\d)\s*[:：]\s*(.+)", line, re.I)
        if m:
            speaker = colleague_id if m.group(1) == "2" else agent_id
            banter.append((speaker, m.group(2).strip()))
    if not summary:
        summary = text.strip()[:300] or "(無回覆內容)"
    return summary, banter


def list_output_files(task_id):
    d = os.path.join(OUTPUT_DIR, "task_{}".format(task_id))
    files = []
    if os.path.isdir(d):
        for root, _dirs, names in os.walk(d):
            for n in names:
                rel = os.path.relpath(os.path.join(root, n), OUTPUT_DIR)
                files.append(rel.replace(os.sep, "/"))
    return sorted(files)


def run_claude_task(task):
    """真係開 claude -p 做嘢。回傳 (ok, summary_or_error, banter)."""
    global ENGINE_HINT
    agent = AGENTS[task["agent"]]
    others = [a for a in LLM_AGENTS if a["id"] != agent["id"]]
    colleague = random.choice(others) if others else agent
    prompt = build_prompt(task, agent, colleague)
    if not CLAUDE_EXE:
        return False, "搵唔到 Claude Code CLI（claude.exe）。", []
    cmd = [CLAUDE_EXE, "-p", prompt,
           "--output-format", "json",
           "--max-turns", MAX_TURNS,
           "--allowedTools", agent.get("tools") or ALLOWED_TOOLS]
    try:
        proc = subprocess.run(
            cmd, cwd=task.get("workdir") or WORKSPACE,
            capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=TASK_TIMEOUT,
            stdin=subprocess.DEVNULL, env=clean_env(),
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired:
        return False, "任務超時（{} 分鐘），已中止。可以簡化任務再試。".format(TASK_TIMEOUT // 60), []
    except OSError as e:
        return False, "開唔到引擎：{}".format(e), []

    out = proc.stdout or ""
    idx = out.find("{")
    data = None
    if idx >= 0:
        try:
            data = json.loads(out[idx:])
        except ValueError:
            data = None
    if data is None:
        err = (proc.stderr or "").strip()[-400:]
        return False, "引擎回覆睇唔明（exit {}）。{}".format(proc.returncode, err), []

    result_text = data.get("result") or ""
    if data.get("is_error"):
        if "Not logged in" in result_text or "/login" in result_text:
            ENGINE_HINT = LOGIN_HELP
            return False, LOGIN_HELP, []
        return False, "引擎出錯：{}".format(result_text[:400] or "(無詳情)"), []

    ENGINE_HINT = ""
    summary, banter = parse_result_text(result_text, agent["id"], colleague["id"])
    return True, summary, banter


# ---------------------------------------------------------------- worker

def worker_loop():
    while True:
        task = None
        with LOCK:
            for t in STATE["tasks"]:
                # 開卡後等幾秒先開工，俾組長啲派工對白有時間出街
                if t["status"] == "queued" and time.time() - t["created"] > 6:
                    task = t
                    break
            if task:
                task["status"] = "running"
                task["started"] = time.time()
                AGENT_STATUS[task["agent"]] = "working"
                save_state()
        if not task:
            time.sleep(2)
            continue

        agent = AGENTS[task["agent"]]
        if agent.get("start_lines"):
            schedule_chat(random.uniform(1, 3), "public", agent["id"],
                          random.choice(agent["start_lines"]))
        ok, summary, banter = run_claude_task(task)
        with LOCK:
            task["summary"] = summary
            task["files"] = [] if task.get("workdir") else list_output_files(task["id"])
            task["finished"] = time.time()
            task["status"] = "review" if ok else "failed"
            if not ok:
                task["error"] = summary
            AGENT_STATUS[task["agent"]] = "idle"
            save_state()
        if ok:
            add_chat("public", agent["id"],
                     "老闆，「{}」搞掂喇，卡片釘咗上任務認領區，請過目！".format(short(task["desc"])))
            delay = 6.0
            for spk, line in banter[:4]:
                schedule_chat(delay, "public", spk, line)
                delay += random.uniform(6, 12)
        else:
            add_chat("public", agent["id"],
                     "老闆唔好意思，「{}」撞咗板：{}".format(short(task["desc"]), short(summary, 80)))


def short(s, n=24):
    s = (s or "").strip().replace("\n", " ")
    return s if len(s) <= n else s[:n] + "…"


# ---------------------------------------------------------------- 對話引擎
# 滾動對話池：得閒用平價 haiku 生成一小批多輪對話（人設＋星期＋時段＋近期
# 任務入戲），每段只用一次，用完即棄；每次生成餵入「最近講過嘅題目」清單
# 叫模型避開，令閒聊日日唔同、當日之內都唔翻炒。有人開住個 page 先生成
# 先出對白（LAST_POLL 睇 viewer），冇人睇唔燒 quota。失敗就靜靜哋 fallback
# 返工作話題／罐頭池，唔阻正常運作。

WEEKDAYS = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"]
POOL_ATTEMPT = {"at": 0.0}
POOL_MIN = 4          # 池入面少過呢個數就補貨
LAST_POLL = [0.0]     # 最後一次有瀏覽器嚟攞 /api/state 嘅時間

TOPIC_SEEDS = [
    "茶水間新咖啡豆", "冷氣凍到似量子領域", "今晚OT定準時走", "出糧日", "年假去邊度好",
    "午餐食乜好", "減肥大計", "健身房邊個最勤力", "追緊咩劇", "打機高分榜",
    "打風落雨返工", "辦公室盆栽有冇人淋水", "影印機又壞", "隔籬位打字太大聲", "網速慢過烏龜",
    "開會開到懷疑人生", "老闆今日心情", "螞蟻軍團亂入茶水間", "雷神阿哥最近點", "至聖所漏水",
    "牆角有蜘蛛絲係邊個", "綠色健康奶昔難唔難飲", "盾牌可唔可以當托盤", "戰衣送咗去乾洗",
    "JARVIS 想放假", "街機高分掛咗三年", "server 房嘈到瞓唔到", "星期五提早放工提案",
    "團建活動去邊", "加人工傳聞", "辦公室風水陣", "外賣 app 邊間好", "咖啡定茶之爭",
    "神盾局文件堆積成山", "新戰衣顏色投票", "夜班邊個留守", "公司零食櫃補貨", "貓狗龜邊隻最乖",
]


def viewer_active():
    return time.time() - LAST_POLL[0] < 180


def recent_work_summary(limit=6):
    with LOCK:
        items = []
        for t in reversed(STATE["tasks"]):
            if t["status"] in ("done", "review", "running") and len(items) < limit:
                items.append("「{}」（{}負責，{}）".format(
                    short(t["desc"], 30), t["agent_name"],
                    {"done": "已完成", "review": "等老闆批", "running": "做緊"}[t["status"]]))
        live = [prettify_proj(s["proj"]) for s in LIVE_SESS.values()]
    if live:
        items.append("老闆而家喺 Claude Code 開緊工：" + "、".join(live[:3]))
    return items


def build_batch_prompt():
    lt = time.localtime()
    weekday = WEEKDAYS[lt.tm_wday]
    daypart = "朝早" if 6 <= lt.tm_hour < 12 else ("晏晝" if lt.tm_hour < 18 else "夜晚")
    roster = []
    for a in CFG["agents"]:
        roster.append("- {}（id={}，{}，{}）：{}".format(
            a["name"], a["id"], a["dept"], a["role"], a["persona"]))
    work = recent_work_summary()
    work_txt = ("最近辦公室嘅工作：\n" + "\n".join("- " + w for w in work)) if work \
        else "最近辦公室未有咩任務，同事都幾得閒。"
    with LOCK:
        avoid = list(STATE.get("topic_history") or [])[-40:]
    avoid_txt = ("最近已經傾過呢啲題目，全部唔准再用（連相近變奏都唔好）：\n" +
                 "、".join(avoid)) if avoid else "未有避免清單。"
    seeds = random.sample(TOPIC_SEEDS, 4)
    return "\n".join([
        "你係一個 pixel 辦公室遊戲嘅編劇。呢個辦公室係復仇者聯盟基地，",
        "以下英雄係同事。請寫佢哋今日（{}，{}）喺公頻嘅自然閒聊。".format(weekday, daypart),
        "",
        "角色（speaker 一律用 id）：",
        "\n".join(roster),
        "",
        work_txt,
        "",
        avoid_txt,
        "",
        "靈感種子（可用可唔用，最多用兩個，其餘題目自己發揮）：" + "、".join(seeds),
        "",
        "要求：",
        "- 香港廣東話口語，似真同事吹水：有來有回、會駁嘴、會追問、會跟進對方講嘅嘢，唔准似讀稿或者廣播",
        "- 主題以佢哋自己嘅小世界為主：私人興趣、彼此關係、生活鎖事、天馬行空嘅諗法、",
        "  用辦公室啲嘢（茶水間咖啡機、汽水機、Stark 工作室嘅頭盔展示櫃同 server 房、",
        "  交誼廳梳化、任務板、盆栽、辦公室嘅貓狗龜）；工作話題最多兩段",
        "- 貼{}({})嘅氣氛".format(weekday, daypart),
        "- 每段 3 至 6 句，句子要短；八段入面至少兩段要有三個人參與",
        "- 人設要準（洛基戲劇化自稱神、奇異博士引文獻講可能性、蜘蛛俠後生多口、變形俠醫溫文但怕亂、蟻俠蝦碌熱心、鐵甲奇俠寸嘴天才、美國隊長正氣大佬款、雷神聲大豪邁史詩腔、黑寡婦冷靜毒舌短句、紅女巫溫柔神秘天馬行空）",
        "- 角色關係要似戲入面（自然滲入對白，唔好段段都提）：變形俠醫同黑寡婦互有好感會",
        "  互相 flirt（Banner 靦腆口窒窒、寡婦主動撩）；雷神洛基兩兄弟成日鬥嘴但暗地關心；",
        "  鐵甲奇俠同美國隊長亦敵亦友互寸又互重；蜘蛛俠當鐵甲奇俠係偶像師父，開口埋口 Stark 先生；",
        "  蟻俠係美國隊長超級粉絲；紅女巫同黑寡婦係閨蜜；奇異博士同鐵甲奇俠鬥聰明互窒",
        "- 總共 8 段，每段配一個 5 字以內嘅 topic 標籤，八段題目互相唔准重複",
        "- 另外寫 6 句老闆（Fury 局長）喺公頻講嘢時同事嘅簡短回應",
        "",
        "只輸出一個 JSON，唔好有其他文字，格式：",
        '{"convos": [{"topic": "標籤", "lines": [["id","句子"],["id","句子"]]}, ...], '
        '"boss_replies": [["id","句子"], ...]}',
    ])


def ensure_convo_pool():
    """池水低過 POOL_MIN 就用 haiku 補一批。有 viewer 先開爐。"""
    if not CLAUDE_EXE or not viewer_active():
        return
    with LOCK:
        if len(STATE.get("convo_pool") or []) >= POOL_MIN:
            return
    now = time.time()
    if now - POOL_ATTEMPT["at"] < 300:    # 補貨失敗都唔好狂試
        return
    POOL_ATTEMPT["at"] = now
    try:
        proc = subprocess.run(
            [CLAUDE_EXE, "-p", build_batch_prompt(),
             "--output-format", "json", "--max-turns", "1", "--model", "haiku"],
            cwd=WORKSPACE, capture_output=True, text=True, encoding="utf-8",
            errors="replace", timeout=180, stdin=subprocess.DEVNULL,
            env=clean_env(),
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (subprocess.TimeoutExpired, OSError):
        return
    out = proc.stdout or ""
    idx = out.find("{")
    if idx < 0:
        return
    try:
        data = json.loads(out[idx:])
    except ValueError:
        return
    if data.get("is_error"):
        # 未登入嘅話即刻同 UI 講，唔使等到派工先發現
        if "Not logged in" in str(data.get("result") or ""):
            global ENGINE_HINT
            ENGINE_HINT = LOGIN_HELP
        return
    text = data.get("result") or ""
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b <= a:
        return
    try:
        script = json.loads(text[a:b + 1])
    except ValueError:
        return
    fresh, topics = [], []
    for convo in script.get("convos") or []:
        if not isinstance(convo, dict):
            continue
        lines = [(s, str(l)) for s, l in (convo.get("lines") or [])
                 if isinstance(l, str) and s in AGENTS]
        if len(lines) >= 2:
            fresh.append({"topic": str(convo.get("topic") or ""), "lines": lines})
            if convo.get("topic"):
                topics.append(str(convo["topic"]))
    replies = [(s, str(l)) for s, l in (script.get("boss_replies") or [])
               if isinstance(l, str) and s in AGENTS]
    if not fresh:
        return
    with LOCK:
        STATE.setdefault("convo_pool", []).extend(fresh)
        hist = STATE.setdefault("topic_history", [])
        hist.extend(topics)
        del hist[:-40]
        if replies:
            STATE["boss_replies_pool"] = replies
        save_state()


def pick_pool_convo():
    """對話池抽一段，即抽即棄，永不翻炒。"""
    with LOCK:
        pool = STATE.get("convo_pool") or []
        if not pool:
            return None
        convo = pool.pop(random.randrange(len(pool)))
        save_state()
        return convo["lines"]


def work_chatter():
    """唔使 LLM 嘅工作話題：由真實任務卡砌對白。"""
    with LOCK:
        done = [t for t in STATE["tasks"] if t["status"] == "done"]
        review = [t for t in STATE["tasks"] if t["status"] == "review"]
    if review:
        t = random.choice(review)
        other = random.choice([a for a in LLM_AGENTS if a["id"] != t["agent"]])
        return [(t["agent"], "我張「{}」卡仲釘喺板度，老闆快啲批啦……".format(short(t["desc"], 20))),
                (other["id"], "催老闆呢家嘢，你自己嚟。")]
    if done:
        t = random.choice(done)
        other = random.choice([a for a in LLM_AGENTS if a["id"] != t["agent"]])
        return [(t["agent"], "嗰單「{}」老闆收咗貨，收工！".format(short(t["desc"], 20))),
                (other["id"], "犀利喎，下次幫埋我嗰份。"),
                (t["agent"], "諗都唔好諗。")]
    return None


# ---------------------------------------------------------------- 閒聊

def banter_loop():
    global LAST_CANNED
    while True:
        time.sleep(3)
        now = time.time()
        due = []
        with LOCK:
            for item in list(DRIP):
                if item["at"] <= now:
                    DRIP.remove(item)
                    due.append(item)
        for item in due:
            add_chat(item["channel"], item["from_id"], item["text"])
        with LOCK:
            drip_pending = bool(DRIP)
        # 冇人開住個 page 就唔出戲，慳 quota 兼唔會積埋一堆舊對白
        if not drip_pending and viewer_active() \
                and now - LAST_CANNED > random.uniform(160, 280):
            LAST_CANNED = now
            # 主菜係對話池（LLM 生成、即抽即棄），間中插真實工作話題，
            # 池乾兼補貨未到先落罐頭
            convo = None
            if random.random() < 0.15:
                convo = work_chatter()
            if convo is None:
                convo = pick_pool_convo()
            if convo is None:
                convo = work_chatter()
            if convo is None:
                convo = random.choice(CFG["banter_pool"])
            delay = 0.0
            for spk, line in convo:
                schedule_chat(delay, "public", spk, line)
                delay += random.uniform(8, 13)   # 留返啲時間畀佢哋行埋一齊圍住傾


def script_loop():
    while True:
        try:
            ensure_convo_pool()
        except Exception:
            pass    # 對話池係加分項，唔准搞冧 server
        time.sleep(20)


# ---------------------------------------------------------------- Claude Code 直播
# 讀 ~\.claude\projects\ 嘅 session transcript（jsonl），將老闆喺 Claude Code
# 嘅真實活動演成辦公室戲。純讀 log，零 LLM 成本。

CLAUDE_PROJECTS = os.path.join(os.path.expanduser("~"), ".claude", "projects")
LIVE_SESS = {}        # transcript path -> {offset, agent, proj, last_*}
AGENT_LIVE = {}       # agent_id -> {text, until}
LIVE_ORDER = ["wai", "prof", "widow", "mok", "wanda", "sasa", "thor", "aga", "bong"]
LIVE_IDLE_CUTOFF = 300    # 幾耐冇動靜當收工
LIVE_TOOL_CUTOFF = 1800   # 但如果最後一步係開咗工具未返（跑緊長工序），等耐啲


def tail_line(fp, maxbytes=8192):
    """讀檔尾最後一個 JSON entry（用嚟判斷 session 係咪跑緊長工序）。"""
    try:
        size = os.path.getsize(fp)
        with open(fp, "rb") as f:
            f.seek(max(0, size - maxbytes))
            data = f.read()
    except OSError:
        return None
    lines = [l for l in data.decode("utf-8", "replace").splitlines()
             if l.strip().startswith("{")]
    if not lines:
        return None
    try:
        return json.loads(lines[-1])
    except ValueError:
        return None


def dangling_tool(fp):
    """最後一行係 assistant 開 tool 而未有結果返嚟 → 跑緊長工序。"""
    obj = tail_line(fp)
    if not obj or obj.get("type") != "assistant":
        return False
    msg = obj.get("message") or {}
    return any(isinstance(b, dict) and b.get("type") == "tool_use"
               for b in (msg.get("content") or []))


def prettify_proj(slug):
    if slug in ("C--Users-staff", ""):
        return "主目錄"
    parts = slug.replace("C--Users-staff-", "").split("-")
    return parts[-1] or slug


def tool_desc(name, inp):
    def base(p):
        return os.path.basename(str(p)) if p else ""
    if name == "Read":
        return "📖 讀緊 " + (base(inp.get("file_path")) or "檔案")
    if name == "Write":
        return "✍️ 寫緊 " + (base(inp.get("file_path")) or "檔案")
    if name in ("Edit", "NotebookEdit"):
        return "✂️ 改緊 " + (base(inp.get("file_path")) or "檔案")
    if name in ("Bash", "PowerShell"):
        return "⚡ 跑緊指令"
    if name in ("Grep", "Glob"):
        return "🔍 搜緊嘢"
    low = name.lower()
    if "websearch" in low or "webfetch" in low or "browser" in low or "navigate" in low:
        return "🌐 上網查緊資料"
    if name in ("Task", "Agent"):
        return "🤝 派咗個手足幫拖"
    if name in ("TaskCreate", "TaskUpdate", "TodoWrite"):
        return "📋 執緊工作清單"
    if name == "AskUserQuestion":
        return "🙋 問緊老闆攞主意"
    if name.startswith("mcp__"):
        name = name.split("__")[-1]
        if name.startswith("preview_"):
            return "🖥 睇緊預覽畫面"
    return "🛠 用緊 " + name


def describe_line(obj):
    """一行 transcript → (kind, text) 或 None。kind: prompt / tool / reply"""
    t = obj.get("type")
    msg = obj.get("message") or {}
    content = msg.get("content")
    if t == "assistant" and isinstance(content, list):
        for b in content:
            if isinstance(b, dict) and b.get("type") == "tool_use":
                return ("tool", tool_desc(b.get("name") or "", b.get("input") or {}))
        for b in content:
            if isinstance(b, dict) and b.get("type") == "text":
                txt = (b.get("text") or "").strip()
                if len(txt) > 30:
                    return ("reply", txt)
    elif t == "user" and not obj.get("isMeta"):
        if isinstance(content, str):
            s = content.strip()
        elif isinstance(content, list):
            s = " ".join(b.get("text", "") for b in content
                         if isinstance(b, dict) and b.get("type") == "text").strip()
        else:
            s = ""
        if s and not s.startswith("<"):
            return ("prompt", s)
    return None


def pick_live_agent(path):
    import zlib
    busy = {s["agent"] for s in LIVE_SESS.values()}
    cands = [a for a in LIVE_ORDER if a not in busy] or LIVE_ORDER
    return cands[zlib.crc32(path.encode("utf-8")) % len(cands)]


def scan_live():
    now = time.time()
    active = []
    if os.path.isdir(CLAUDE_PROJECTS):
        for proj in os.listdir(CLAUDE_PROJECTS):
            if "AgentOffice" in proj:      # 辦公室自己啲 headless session 唔算
                continue
            pd = os.path.join(CLAUDE_PROJECTS, proj)
            if not os.path.isdir(pd):
                continue
            try:
                names = os.listdir(pd)
            except OSError:
                continue
            for fn in names:
                if not fn.endswith(".jsonl"):
                    continue
                fp = os.path.join(pd, fn)
                try:
                    age = now - os.path.getmtime(fp)
                except OSError:
                    continue
                # 4 分鐘內有動靜，或者半個鐘內開咗長工序未返，都算開工中
                if age < 240 or (age < LIVE_TOOL_CUTOFF and dangling_tool(fp)):
                    active.append((fp, proj))
    for fp, proj in active:
        if fp not in LIVE_SESS:
            agent = pick_live_agent(fp)
            try:
                size = os.path.getsize(fp)
            except OSError:
                continue
            LIVE_SESS[fp] = {"offset": size, "agent": agent, "proj": proj,
                             "last_prompt": 0, "last_tool_chat": 0, "last_reply": 0}
            add_chat("live", LEADER_ID,
                     "📡 老闆喺 Claude Code 開咗工（{}）！{}負責盯場實況。".format(
                         prettify_proj(proj), AGENTS[agent]["name"]))
    for fp in list(LIVE_SESS):
        sess = LIVE_SESS[fp]
        try:
            size = os.path.getsize(fp)
            mt = os.path.getmtime(fp)
        except OSError:
            size, mt = -1, 0
        idle = now - mt if size >= 0 else 1e9
        if idle > LIVE_IDLE_CUTOFF:
            waiting = size >= 0 and idle < LIVE_TOOL_CUTOFF and dangling_tool(fp)
            if waiting:
                # 跑緊長工序（subagent／長 script），未算收工
                AGENT_LIVE[sess["agent"]] = {
                    "text": "🕐 老闆件長工序跑緊…", "until": now + 15}
                continue
            add_chat("live", sess["agent"],
                     "老闆嗰邊（{}）收咗工，我返去做自己嘢先。".format(prettify_proj(sess["proj"])))
            AGENT_LIVE.pop(sess["agent"], None)
            del LIVE_SESS[fp]
            continue
        if size < sess["offset"]:
            sess["offset"] = 0
        if size == sess["offset"]:
            continue
        try:
            with open(fp, "rb") as f:
                f.seek(sess["offset"])
                chunk = f.read(size - sess["offset"])
            sess["offset"] = size
        except OSError:
            continue
        aid = sess["agent"]
        for ln in chunk.decode("utf-8", "replace").splitlines():
            ln = ln.strip()
            if not ln.startswith("{"):
                continue
            try:
                obj = json.loads(ln)
            except ValueError:
                continue
            if obj.get("isSidechain"):
                continue
            ev = describe_line(obj)
            if not ev:
                continue
            kind, text = ev
            if kind == "prompt":
                if now - sess["last_prompt"] > 2:
                    sess["last_prompt"] = now
                    add_chat("live", "boss", "🎙 " + short(text, 90))
                AGENT_LIVE[aid] = {"text": "收到老闆指令，開工！", "until": now + 10}
            elif kind == "tool":
                AGENT_LIVE[aid] = {"text": text, "until": now + 9}
                if now - sess["last_tool_chat"] > 25:
                    sess["last_tool_chat"] = now
                    add_chat("live", aid, text)
            elif kind == "reply":
                if now - sess["last_reply"] > 12:
                    sess["last_reply"] = now
                    add_chat("live", aid, "💬 " + short(text, 110))
                AGENT_LIVE[aid] = {"text": "覆咗老闆", "until": now + 8}


def watcher_loop():
    while True:
        time.sleep(3)
        try:
            scan_live()
        except Exception:
            pass    # 直播係錦上添花，唔准搞冧個 server


# ---------------------------------------------------------------- routing

def route_task(desc):
    low = desc.lower()
    best, best_score = None, 0
    for a in LLM_AGENTS:
        score = sum(1 for kw in a["route_keywords"] if kw.lower() in low)
        if score > best_score:
            best, best_score = a, score
    return best or AGENTS["bong"]


def create_task(desc, agent_id, attachment, workdir=""):
    workdir = (workdir or "").strip().strip('"')
    if workdir and not os.path.isdir(workdir):
        return None, "搵唔到項目資料夾：{}".format(workdir)
    att_name = ""
    if attachment:
        attachment = attachment.strip().strip('"')
        if not os.path.isfile(attachment):
            return None, "搵唔到附件檔案：{}".format(attachment)
        att_name = os.path.basename(attachment)
        os.makedirs(INBOX_DIR, exist_ok=True)
        shutil.copy2(attachment, os.path.join(INBOX_DIR, att_name))
    with LOCK:
        if agent_id == "auto" or agent_id not in AGENTS:
            agent = route_task(desc)
        else:
            agent = AGENTS[agent_id]
        task = {"id": STATE["next_task_id"], "desc": desc, "agent": agent["id"],
                "agent_name": agent["name"], "status": "queued",
                "created": time.time(), "summary": "", "files": [],
                "attachment_name": att_name, "workdir": workdir}
        STATE["next_task_id"] += 1
        STATE["tasks"].append(task)
        save_state()
    leader = AGENTS[LEADER_ID]
    add_chat("public", LEADER_ID, random.choice(leader["ack_lines"]))
    tmpl = random.choice(leader["assign_lines"])
    schedule_chat(random.uniform(2, 4), "public", LEADER_ID,
                  tmpl.format(task=short(desc), name=agent["name"]))
    return task, None


# ---------------------------------------------------------------- http

def state_view():
    with LOCK:
        tasks = [dict(t) for t in STATE["tasks"]]
        chat = list(STATE["chat"][-250:])
        counters = {
            "queued": sum(1 for t in tasks if t["status"] == "queued"),
            "running": sum(1 for t in tasks if t["status"] == "running"),
            "review": sum(1 for t in tasks if t["status"] == "review"),
        }
        counters["live"] = len(LIVE_SESS)
        now = time.time()
        agents = []
        for a in CFG["agents"]:
            lv = AGENT_LIVE.get(a["id"])
            agents.append({"id": a["id"], "name": a["name"], "dept": a["dept"],
                           "room": a["room"], "role": a["role"],
                           "desk": a.get("desk", 1),
                           "hair": a["hair"], "shirt": a["shirt"],
                           "status": AGENT_STATUS[a["id"]],
                           "live": lv["text"] if lv and lv["until"] > now else ""})
        day = int((time.time() - STATE["day_started"]) // 86400) + 1
        return {"day": day, "agents": agents, "chat": chat, "tasks": tasks,
                "counters": counters,
                "engine": {"found": bool(CLAUDE_EXE), "path": CLAUDE_EXE or "",
                           "hint": ENGINE_HINT}}


MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
        ".png": "image/png", ".md": "text/plain; charset=utf-8",
        ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8",
        ".xlsx": "application/octet-stream"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path, download=False):
        if not os.path.isfile(path):
            self.send_json({"error": "not found"}, 404)
            return
        ext = os.path.splitext(path)[1].lower()
        with open(path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", MIME.get(ext, "application/octet-stream"))
        if download and ext not in (".html", ".md", ".txt", ".csv"):
            self.send_header("Content-Disposition",
                             'attachment; filename="{}"'.format(os.path.basename(path)))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def safe_join(self, root, rel):
        p = os.path.normpath(os.path.join(root, rel))
        return p if p.startswith(os.path.normpath(root) + os.sep) else None

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/":
            self.send_file(os.path.join(STATIC_DIR, "index.html"))
        elif path == "/api/state":
            LAST_POLL[0] = time.time()
            self.send_json(state_view())
        elif path.startswith("/static/"):
            p = self.safe_join(STATIC_DIR, path[len("/static/"):])
            self.send_file(p) if p else self.send_json({"error": "bad path"}, 400)
        elif path.startswith("/output/"):
            from urllib.parse import unquote
            p = self.safe_join(OUTPUT_DIR, unquote(path[len("/output/"):]))
            self.send_file(p, download=True) if p else self.send_json({"error": "bad path"}, 400)
        else:
            self.send_json({"error": "not found"}, 404)

    def read_body(self):
        try:
            n = int(self.headers.get("Content-Length", 0))
            return json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
        except (ValueError, OSError):
            return {}

    def do_POST(self):
        path = self.path.split("?")[0]
        body = self.read_body()
        if path == "/api/chat":
            text = (body.get("text") or "").strip()
            if not text:
                self.send_json({"error": "empty"}, 400)
                return
            add_chat("public", "boss", text)
            with LOCK:
                pool = list(STATE.get("boss_replies_pool") or [])
            replies = pool + CFG["boss_chat_replies"] if pool else CFG["boss_chat_replies"]
            spk, line = random.choice(replies)
            schedule_chat(random.uniform(2, 4), "public", spk, line)
            if random.random() < 0.4:
                a = random.choice(CFG["agents"])
                if a.get("chat_lines"):
                    schedule_chat(random.uniform(6, 10), "public", a["id"],
                                  random.choice(a["chat_lines"]))
            self.send_json({"ok": True})
        elif path == "/api/task":
            desc = (body.get("desc") or "").strip()
            if not desc:
                self.send_json({"error": "任務描述唔可以留空"}, 400)
                return
            add_chat("public", "boss", "【派工】" + desc)
            task, err = create_task(desc, body.get("agent") or "auto",
                                    body.get("attachment") or "",
                                    body.get("workdir") or "")
            if err:
                self.send_json({"error": err}, 400)
            else:
                self.send_json({"ok": True, "task": task})
        elif path == "/api/task/approve":
            self._set_task_status(body.get("id"), "review", "done")
        elif path == "/api/task/retry":
            self._set_task_status(body.get("id"), "failed", "queued")
        elif path == "/api/task/reject":
            tid = body.get("id")
            note = (body.get("note") or "").strip()
            with LOCK:
                t = next((x for x in STATE["tasks"] if x["id"] == tid), None)
                if not t or t["status"] != "review":
                    self.send_json({"error": "task not in review"}, 400)
                    return
                t["status"] = "queued"
                t["boss_note"] = note or "做好啲。"
                save_state()
            add_chat("public", "boss", "「{}」退回重做：{}".format(short(t["desc"]), note))
            self.send_json({"ok": True})
        else:
            self.send_json({"error": "not found"}, 404)

    def _set_task_status(self, tid, from_status, to_status):
        with LOCK:
            t = next((x for x in STATE["tasks"] if x["id"] == tid), None)
            if not t or t["status"] != from_status:
                self.send_json({"error": "bad task state"}, 400)
                return
            t["status"] = to_status
            save_state()
        if to_status == "done":
            leader = AGENTS[LEADER_ID]
            schedule_chat(1, "public", LEADER_ID,
                          "老闆批咗「{}」！{}記一功。".format(short(t["desc"]), t["agent_name"]))
        self.send_json({"ok": True})


class OfficeServer(ThreadingHTTPServer):
    # Windows 底下 SO_REUSEADDR 會俾第二個 server 孖住 bind 同一 port，
    # 關咗佢，第二個實例先會乖乖收到 OSError 然後自動退出
    allow_reuse_address = False


def main():
    os.makedirs(WORKSPACE, exist_ok=True)
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    os.makedirs(INBOX_DIR, exist_ok=True)
    threading.Thread(target=worker_loop, daemon=True).start()
    threading.Thread(target=banter_loop, daemon=True).start()
    threading.Thread(target=watcher_loop, daemon=True).start()
    threading.Thread(target=script_loop, daemon=True).start()
    srv = None
    for attempt in range(6):   # 舊 server 啱啱熄、port 未放（TIME_WAIT）嗰陣重試幾下
        try:
            srv = OfficeServer(("127.0.0.1", PORT), Handler)
            break
        except OSError:
            time.sleep(2)
    if srv is None:
        # 重試完都 bind 唔到＝server 真係已經開緊，唔使起多個
        print("AI Agent 辦公室已經開緊（port {}），呢個視窗可以熄。".format(PORT))
        if "--open" in sys.argv:
            webbrowser.open("http://127.0.0.1:{}/".format(PORT))
        return
    url = "http://127.0.0.1:{}/".format(PORT)
    print("AI Agent 辦公室開咗門： " + url, flush=True)
    print("引擎： " + (CLAUDE_EXE or "搵唔到 claude.exe（任務會失敗，介面照用得）"), flush=True)
    if "--open" in sys.argv:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
