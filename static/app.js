/* AI Agent 辦公室 前端 */
"use strict";

const cv = document.getElementById("map");
const ctx = cv.getContext("2d");
const W = 720, H = 560; // 邏輯畫布座標系，實際 backing store 解像度由 fitCanvas() 按螢幕動態調高

function fitCanvas() {
  // 唔淨係跟devicePixelRatio，強制最少 2x supersample，先夠高清（字＋圓角唔再起格）
  const dpr = Math.max(window.devicePixelRatio || 1, 2);
  const rectW = cv.clientWidth || W;
  const scale = (rectW / W) * dpr;
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}
window.addEventListener("resize", fitCanvas);
fitCanvas();

/* ---------------- 房間佈局＋配色（warm cozy pixel office） ---------------- */
/* fa/fb: 地板兩色, wall: 牆身, trim: 部門主題勾邊色, grid: 地板格線 */
const PAL = {
  wood:   { fa: "#c49a6c", fb: "#ba8f60", wall: "#454b58", trim: "#f5c542", grid: "#ab8156" },
  woodR:  { fa: "#c49a6c", fb: "#ba8f60", wall: "#454b58", trim: "#e23636", grid: "#ab8156" },
  woodG:  { fa: "#c49a6c", fb: "#ba8f60", wall: "#454b58", trim: "#4caf50", grid: "#ab8156" },
  woodB:  { fa: "#c49a6c", fb: "#ba8f60", wall: "#454b58", trim: "#4a90d9", grid: "#ab8156" },
  woodO:  { fa: "#c49a6c", fb: "#ba8f60", wall: "#454b58", trim: "#e8842c", grid: "#ab8156" },
  bossP:  { fa: "#a9784e", fb: "#a07048", wall: "#333a4a", trim: "#7ee0ff", grid: "#946640" },
  tile:   { fa: "#d8cbb2", fb: "#cfc1a6", wall: "#454b58", trim: "#3aa88c", grid: "#c0b295" },
  carpet: { fa: "#b0563e", fb: "#a85038", wall: "#454b58", trim: "#f5c542", grid: "#9c4a34" }
};
const ROOMS = {
  boss:      { label: "神盾指揮室",        x: 8,   y: 30,  w: 224, h: 160, deco: "boss",   pal: PAL.bossP },
  finance:   { label: "財會檔案部 HULK",   x: 248, y: 30,  w: 224, h: 160, deco: "money",  pal: PAL.woodG },
  marketing: { label: "行銷部 SPIDEY×THOR",   x: 488, y: 30,  w: 224, h: 160, deco: "desk2",  pal: PAL.woodR },
  creative:  { label: "創作部 LOKI×WANDA",    x: 8,   y: 210, w: 224, h: 160, deco: "desk2",  pal: PAL.woodG },
  research:  { label: "研究部 STRANGE×WIDOW", x: 248, y: 210, w: 224, h: 160, deco: "books",  pal: PAL.woodO },
  assistant: { label: "助理部 ANT-MAN",    x: 488, y: 210, w: 224, h: 160, deco: "desk2",  pal: PAL.woodB },
  pantry:    { label: "茶水間",            x: 8,   y: 390, w: 224, h: 162, deco: "pantry", pal: PAL.tile },
  game:      { label: "工程部 STARK LAB",  x: 248, y: 390, w: 224, h: 162, deco: "game",   pal: PAL.woodR },
  lounge:    { label: "交誼廳",            x: 488, y: 390, w: 224, h: 162, deco: "sofa",   pal: PAL.carpet }
};
const WALL_H = 18;                       // 牆身厚度（房頂嗰條帶）
for (const r of Object.values(ROOMS)) {
  r.desk = { x: r.x + 54, y: r.y + WALL_H + 58 };
}

/* ---------------- 傢俬碰撞方塊：人／動物唔准橫跨枱、櫃、機 ---------------- */
/* 主枱只圍住枱面＋mon嗰嚿，前面留返張凳嘅位（desk.y+24）畀人坐，唔係就會困住自己張枱 */
const OBSTACLES = [];
for (const [id, r] of Object.entries(ROOMS)) {
  OBSTACLES.push({ x: r.desk.x - 4, y: r.desk.y - 20, w: 54, h: 36 });
  if (r.deco === "desk2" || r.deco === "books" || r.deco === "money") {
    const dx = r.x + r.w - 74, dy = r.y + WALL_H + 30;
    OBSTACLES.push({ x: dx - 4, y: dy - 20, w: 54, h: 36 });
  }
  if (r.deco === "books") {
    OBSTACLES.push({ x: r.x + r.w - 42, y: r.y + WALL_H + 4, w: 34, h: 56 });
  }
  if (r.deco === "pantry") {
    OBSTACLES.push({ x: r.x + 16, y: r.y + WALL_H + 6, w: 30, h: 50 });
    OBSTACLES.push({ x: r.x + 56, y: r.y + 112, w: 68, h: 24 });
  }
  if (r.deco === "game") {
    OBSTACLES.push({ x: r.x + 18, y: r.y + WALL_H + 4, w: 38, h: 54 });
    OBSTACLES.push({ x: r.x + 62, y: r.y + WALL_H + 8, w: 32, h: 46 });
  }
  if (r.deco === "sofa") {
    OBSTACLES.push({ x: r.x + 112, y: r.y + 86, w: 84, h: 38 });
    OBSTACLES.push({ x: r.x + 38, y: r.y + 116, w: 38, h: 18 });
  }
  // 老闆房淨係老闆自己入,佢張大班檯唔加做障礙物,唔係佢會困死自己
}
function inObstacle(x, y, pad) {
  pad = pad || 0;
  for (const o of OBSTACLES) {
    if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) return true;
  }
  return false;
}
/* 揀一個唔喺傢俬入面嘅隨機點，試幾次揀唔到就將就用 */
function pickFreePoint(genFn, tries) {
  for (let i = 0; i < (tries || 8); i++) {
    const p = genFn();
    if (!inObstacle(p.x, p.y, 3)) return p;
  }
  return genFn();
}
/* 撞到傢俬就推去最近嗰邊，沿邊平滑咁滑過去，唔用「試x再試y」個二選一（會逐幀跳嚟跳去，睇落震震下） */
function resolveObstacle(x, y, pad) {
  for (const o of OBSTACLES) {
    const left = o.x - pad, right = o.x + o.w + pad, top = o.y - pad, bottom = o.y + o.h + pad;
    if (x > left && x < right && y > top && y < bottom) {
      const dl = x - left, dr = right - x, dtop = y - top, db = bottom - y;
      const m = Math.min(dl, dr, dtop, db);
      if (m === dl) x = left;
      else if (m === dr) x = right;
      else if (m === dtop) y = top;
      else y = bottom;
    }
  }
  return { x, y };
}
function moveWithCollision(st, dx, dy) {
  const p = resolveObstacle(st.x + dx, st.y + dy, 2);
  st.x = p.x; st.y = p.y;
}

/* ---------------- 全域狀態 ---------------- */
let SNAP = null;
const anim = {};
const bubbles = {};
let activeTab = "public";
let showDone = false;
let lastChatId = 0;

/* ---------------- 工具 ---------------- */
function hhmm(ts) {
  const d = new Date(ts * 1000);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 2600);
}
async function api(path, body) {
  const opt = body ? { method: "POST", headers: { "Content-Type": "application/json" },
                       body: JSON.stringify(body) } : {};
  const res = await fetch(path, opt);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}
function esc(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ---------------- 輪詢 ---------------- */
async function poll() {
  try {
    const st = await api("/api/state");
    const first = !SNAP;
    SNAP = st;
    updateHeader(st);
    updateBoard(st);
    updateChat(st, first);
    updateBubbles(st);
    updateConvo(st);
  } catch (e) { /* server 未醒，下輪再試 */ }
  setTimeout(poll, 1500);
}

function updateHeader(st) {
  const d = new Date();
  const icon = (d.getHours() >= 19 || d.getHours() < 7) ? "🌙" : "☀️";
  document.getElementById("clock").textContent =
    icon + " Day " + st.day + " · " + String(d.getHours()).padStart(2, "0") +
    ":" + String(d.getMinutes()).padStart(2, "0");
  document.getElementById("cQ").textContent = st.counters.queued;
  document.getElementById("cR").textContent = st.counters.running;
  document.getElementById("cV").textContent = st.counters.review;
  const cl = document.getElementById("cL");
  cl.textContent = st.counters.live || 0;
  cl.parentElement.classList.toggle("on", (st.counters.live || 0) > 0);
  const badge = document.getElementById("engineBadge");
  if (!st.engine.found) {
    badge.textContent = "⚠ 引擎未搵到";
    badge.className = "bad";
  } else if (st.engine.hint) {
    badge.textContent = "⚠ 引擎未登入（睇任務卡指示）";
    badge.className = "bad";
  } else {
    badge.textContent = "● 引擎就緒";
    badge.className = "ok";
  }
}

/* ---------------- 任務板 ---------------- */
const STATUS_TXT = { queued: "排隊中", running: "執行中", review: "待確認", failed: "失敗", done: "完成" };

function updateBoard(st) {
  const wrap = document.getElementById("cards");
  const live = st.tasks.filter(t => t.status !== "done").reverse();
  const done = st.tasks.filter(t => t.status === "done").reverse();
  let html = "";
  if (!live.length && !done.length) {
    html = '<div class="empty">目前沒有任務卡 📌<br>喺下面用「派工」開卡，<br>agents 完成後會釘喺呢度等你批。</div>';
  }
  for (const t of live) html += cardHTML(t);
  if (showDone) for (const t of done) html += cardHTML(t);
  wrap.innerHTML = html;
  document.getElementById("doneBar").textContent =
    done.length ? ((showDone ? "▾ " : "▸ ") + "已完成 " + done.length + " 件") : "";
  wrap.querySelectorAll("button[data-act]").forEach(btn => {
    btn.onclick = () => taskAction(btn.dataset.act, Number(btn.dataset.id));
  });
}

function cardHTML(t) {
  const chip = '<span class="chip ' + t.status + '">' + STATUS_TXT[t.status] + "</span>";
  let inner = "";
  if (t.status === "failed") {
    inner = '<div class="err">' + esc(t.error || t.summary) + "</div>";
  } else if (t.summary) {
    inner = '<div class="sum">' + esc(t.summary) + "</div>";
  } else if (t.status === "running") {
    inner = '<div class="sum working">💻 ' + esc(t.agent_name) + ' 做緊嘢<span class="dots"></span></div>';
  } else {
    inner = '<div class="sum">⏳ 排隊等開工</div>';
  }
  let files = "";
  if (t.files && t.files.length) {
    files = '<div class="files">' + t.files.map(f =>
      '<a href="/output/' + encodeURI(f) + '" target="_blank">📄 ' +
      esc(f.split("/").pop()) + "</a>").join("") + "</div>";
  }
  let btns = "";
  if (t.status === "review") {
    btns = '<div class="btns"><button class="primary" data-act="approve" data-id="' + t.id +
      '">✓ 完成</button><button class="danger" data-act="reject" data-id="' + t.id +
      '">↩ 退回</button></div>';
  } else if (t.status === "failed") {
    btns = '<div class="btns"><button class="primary" data-act="retry" data-id="' + t.id +
      '">↻ 重試</button></div>';
  }
  return '<div class="card ' + t.status + '"><div class="t">' + esc(t.desc) + chip +
    '</div><div class="meta">負責人：' + esc(t.agent_name) +
    (t.attachment_name ? " · 📎" + esc(t.attachment_name) : "") +
    (t.workdir ? " · 📁" + esc(t.workdir.split(/[\\\/]/).pop()) : "") + "</div>" +
    inner + files + btns + "</div>";
}

async function taskAction(act, id) {
  try {
    if (act === "approve") await api("/api/task/approve", { id });
    else if (act === "retry") await api("/api/task/retry", { id });
    else if (act === "reject") {
      const note = prompt("退回意見（會話俾負責同事聽）：", "");
      if (note === null) return;
      await api("/api/task/reject", { id, note });
    }
    toast("已處理");
  } catch (e) { toast("出錯：" + e.message); }
}

/* ---------------- 頻道 ---------------- */
function buildTabs(st) {
  const tabs = document.getElementById("tabs");
  if (tabs.dataset.built) return;
  tabs.dataset.built = "1";
  let html = '<div class="tab active" data-ch="public">💬 公頻</div>' +
             '<div class="tab" data-ch="live">📡 直播</div>';
  for (const a of st.agents) {
    html += '<div class="tab" data-ch="' + a.id + '">' + esc(a.name) + "</div>";
  }
  tabs.innerHTML = html;
  tabs.querySelectorAll(".tab").forEach(el => {
    el.onclick = () => {
      activeTab = el.dataset.ch;
      tabs.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === el));
      lastChatId = -1;
      updateChat(SNAP, true);
    };
  });
}

function updateChat(st, force) {
  buildTabs(st);
  const msgs = st.chat.filter(m => {
    if (activeTab === "public") return m.channel === "public";
    if (activeTab === "live") return m.channel === "live";
    return m.from === activeTab;
  });
  const newest = msgs.length ? msgs[msgs.length - 1].id : 0;
  if (!force && newest === lastChatId) return;
  lastChatId = newest;
  const box = document.getElementById("msgs");
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  if (!msgs.length && activeTab === "live") {
    box.innerHTML = '<div class="empty">📡 呢度直播你喺 Claude Code 嘅實況。<br>' +
      '你開住辦公室再喺 Claude Code 做嘢，<br>就會見到有同事幫你「盯場」實時報導。</div>';
  } else {
    box.innerHTML = msgs.map(m =>
      '<div class="msg' + (m.from === "boss" ? " boss" : "") +
      (m.channel === "live" ? " livemsg" : "") + '"><div class="who">' +
      (m.from === "boss" ? "👑 " : "") + esc(m.name) +
      '<span class="time">' + hhmm(m.ts) + "</span></div>" +
      '<div class="body">' + esc(m.text) + "</div></div>").join("");
  }
  if (nearBottom || force) box.scrollTop = box.scrollHeight;
}

function updateBubbles(st) {
  const now = Date.now() / 1000;
  for (const m of st.chat.slice(-12)) {
    if (m.from !== "boss" && m.channel === "public" && now - m.ts < 7) {
      bubbles[m.from] = { text: m.text, until: m.ts + 7 };
    }
  }
}

/* ---------------- 地圖繪畫 ---------------- */
function drawMap() {
  // 走廊：復仇者基地金屬甲板
  ctx.fillStyle = "#23262e";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#363b46";
  ctx.fillRect(4, 26, W - 8, H - 30);
  // 鋼板格＋鉚釘
  ctx.strokeStyle = "#2b2f38";
  ctx.lineWidth = 1;
  for (let gy = 26; gy < H; gy += 20) {
    ctx.beginPath(); ctx.moveTo(4, gy + .5); ctx.lineTo(W - 4, gy + .5); ctx.stroke();
  }
  for (let gx = 4; gx < W; gx += 40) {
    ctx.beginPath(); ctx.moveTo(gx + .5, 26); ctx.lineTo(gx + .5, H - 4); ctx.stroke();
  }
  ctx.fillStyle = "#4a505c";
  for (let gy = 30; gy < H - 6; gy += 20) {
    for (let gx = 8; gx < W - 6; gx += 40) ctx.fillRect(gx, gy, 2, 2);
  }
  // 邊緣黃黑警示帶（機庫 feel）
  const hazard = (hx, hy, hw2, hh2, horiz) => {
    ctx.save();
    ctx.beginPath(); ctx.rect(hx, hy, hw2, hh2); ctx.clip();
    ctx.fillStyle = "#d8a017";
    ctx.fillRect(hx, hy, hw2, hh2);
    ctx.fillStyle = "#23262e";
    if (horiz) { for (let i = -6; i < hw2 + 6; i += 8) { ctx.beginPath(); ctx.moveTo(hx + i, hy + hh2); ctx.lineTo(hx + i + 4, hy); ctx.lineTo(hx + i + 8, hy); ctx.lineTo(hx + i + 4, hy + hh2); ctx.fill(); } }
    else { for (let i = -6; i < hh2 + 6; i += 8) { ctx.beginPath(); ctx.moveTo(hx, hy + i); ctx.lineTo(hx + hw2, hy + i + 4); ctx.lineTo(hx + hw2, hy + i + 8); ctx.lineTo(hx, hy + i + 4); ctx.fill(); } }
    ctx.restore();
  };
  hazard(4, 26, W - 8, 4, true);
  hazard(4, H - 8, W - 8, 4, true);
  hazard(4, 30, 4, H - 38, false);
  hazard(W - 8, 30, 4, H - 38, false);
  // 走廊冷光池（arc-reactor 藍，緩慢呼吸）
  const t = Date.now() / 1000;
  const tiles = [[236, 96], [476, 168], [236, 288], [476, 384], [236, 480]];
  tiles.forEach((p, i) => {
    const a = 0.07 + 0.05 * (1 + Math.sin(t * 1.2 + i * 2)) / 2;
    ctx.fillStyle = "rgba(126,224,255," + a.toFixed(3) + ")";
    ctx.fillRect(p[0] - 4, p[1], 20, 26);
  });
  // 走廊中央 Avengers 徽章地標
  drawAvengersEmblem(360, 200, 9);
  drawAvengersEmblem(360, 380, 9);
  for (const [id, r] of Object.entries(ROOMS)) drawRoom(id, r);
  drawTitleStrip();
}

/* 圓形 A 徽章（地板／牆用） */
function drawAvengersEmblem(cx, cy, rad) {
  ctx.fillStyle = "#1b1e26";
  ctx.beginPath(); ctx.arc(cx, cy, rad + 2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#7ee0ff";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#e8ecf2";
  ctx.font = "bold " + Math.round(rad * 1.5) + "px 'Courier New'";
  ctx.fillText("A", cx - rad * 0.45, cy + rad * 0.55);
  // 箭尾（A 字右邊嗰劃）
  ctx.strokeStyle = "#e8ecf2";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx + rad * 0.5, cy - rad * 0.5);
  ctx.lineTo(cx + rad * 0.9, cy + rad * 0.15); ctx.stroke();
}

function drawTitleStrip() {
  // 日間天空＋城市天際線（Avengers Tower 喺入面）
  ctx.fillStyle = "#7fb8e8";
  ctx.fillRect(0, 0, W, 24);
  ctx.fillStyle = "#a8d0f0";
  ctx.fillRect(0, 0, W, 8);
  // 白雲慢慢飄
  const ct = (Date.now() / 300) % (W + 80);
  ctx.fillStyle = "rgba(255,255,255,.8)";
  [[ct - 40, 4], [(ct * 0.6 + 300) % (W + 80) - 40, 9], [(ct * 0.8 + 560) % (W + 80) - 40, 3]].forEach(c => {
    ctx.fillRect(c[0], c[1], 22, 4);
    ctx.fillRect(c[0] + 4, c[1] - 2, 12, 3);
  });
  // 天際線剪影
  ctx.fillStyle = "#4a6a8a";
  const bld = [[0, 14, 26, 10], [30, 10, 18, 14], [52, 16, 30, 8], [86, 8, 14, 16],
               [104, 13, 24, 11], [560, 12, 20, 12], [584, 7, 16, 17], [604, 15, 26, 9],
               [634, 10, 18, 14], [656, 14, 30, 10], [690, 9, 22, 15]];
  for (const b of bld) ctx.fillRect(b[0], b[1], b[2], b[3]);
  // Stark Tower（高塔＋金頂＋A字）
  ctx.fillStyle = "#3a5a7a";
  ctx.fillRect(662, 3, 12, 21);
  ctx.fillStyle = "#f5c542";
  ctx.fillRect(662, 3, 12, 2);
  ctx.fillStyle = "#e23636";
  ctx.font = "bold 9px 'Courier New'";
  ctx.fillText("A", 665, 13);
  // 標題（隔霧底板令文字讀得清）
  ctx.fillStyle = "rgba(30,40,60,.55)";
  ctx.fillRect(4, 3, 232, 18);
  ctx.fillStyle = "#ffdf6b";
  ctx.font = "bold 11px 'Courier New'";
  ctx.fillText("★ AVENGERS COMPOUND", 10, 16);
  ctx.fillStyle = "#ffb3b3";
  ctx.fillText("— 復仇者基地", 152, 16);
  // 頂條右邊：直播燈
  if (SNAP && SNAP.counters.live > 0) {
    const blink = Math.floor(Date.now() / 600) % 2 === 0;
    ctx.fillStyle = "rgba(30,40,60,.55)";
    ctx.fillRect(W - 92, 3, 66, 18);
    ctx.fillStyle = blink ? "#ff5252" : "#7a2525";
    ctx.beginPath();
    ctx.arc(W - 82, 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd0d0";
    ctx.fillText("ON AIR", W - 72, 16);
  }
}

function drawRoom(id, r) {
  const p = r.pal;
  // 地板：木紋橫板（茶水間就係方磚）
  if (r.deco === "pantry") {
    for (let gx = 0; gx * 16 < r.w; gx++) {
      for (let gy = 0; gy * 16 < r.h; gy++) {
        ctx.fillStyle = (gx + gy) % 2 === 0 ? p.fa : p.fb;
        ctx.fillRect(r.x + gx * 16, r.y + gy * 16,
                     Math.min(16, r.w - gx * 16), Math.min(16, r.h - gy * 16));
      }
    }
  } else {
    ctx.fillStyle = p.fa;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    for (let gy = 10; gy < r.h; gy += 10) {
      ctx.beginPath(); ctx.moveTo(r.x, r.y + gy + .5);
      ctx.lineTo(r.x + r.w, r.y + gy + .5); ctx.stroke();
    }
    // 木板接口（梅花間竹）
    for (let gy = 10; gy < r.h; gy += 10) {
      for (let gx = ((gy / 10) % 2) * 24; gx < r.w; gx += 48) {
        ctx.beginPath(); ctx.moveTo(r.x + gx + .5, r.y + gy);
        ctx.lineTo(r.x + gx + .5, r.y + Math.min(gy + 10, r.h)); ctx.stroke();
      }
    }
    // 地板光澤斜光
    ctx.fillStyle = "rgba(255,236,180,.07)";
    ctx.fillRect(r.x + r.w * 0.55, r.y, r.w * 0.28, r.h);
  }
  // 牆身（基地鋼板）＋部門主題色光管
  ctx.fillStyle = p.wall;
  ctx.fillRect(r.x, r.y, r.w, WALL_H);
  ctx.fillStyle = "#565d6c";
  ctx.fillRect(r.x, r.y, r.w, 2);
  // 鋼板直縫
  ctx.strokeStyle = "rgba(20,24,32,.4)";
  ctx.lineWidth = 1;
  for (let sx = 28; sx < r.w; sx += 56) {
    ctx.beginPath(); ctx.moveTo(r.x + sx + .5, r.y + 2);
    ctx.lineTo(r.x + sx + .5, r.y + WALL_H - 3); ctx.stroke();
  }
  // 部門色光管（發光）
  ctx.fillStyle = p.trim;
  ctx.fillRect(r.x, r.y + WALL_H - 3, r.w, 2);
  ctx.fillStyle = hexA(p.trim, 0.28);
  ctx.fillRect(r.x, r.y + WALL_H - 6, r.w, 3);
  // 牆上窗（見到藍天，右邊嗰忽）
  if (r.deco !== "boss") {
    const wx = r.x + r.w - 66;
    ctx.fillStyle = "#2b2f38";
    ctx.fillRect(wx - 2, r.y + 3, 46, 13);
    ctx.fillStyle = "#9fd0f0";
    ctx.fillRect(wx, r.y + 4, 20, 11);
    ctx.fillRect(wx + 23, r.y + 4, 20, 11);
    ctx.fillStyle = "rgba(255,255,255,.7)";
    ctx.fillRect(wx + 3, r.y + 6, 8, 2);
    ctx.fillRect(wx + 27, r.y + 8, 9, 2);
  }
  // 牆腳影
  ctx.fillStyle = "rgba(15,18,25,.3)";
  ctx.fillRect(r.x, r.y + WALL_H, r.w, 5);
  // 外框（深鋼描邊）
  ctx.strokeStyle = "#1b1e26";
  ctx.lineWidth = 3;
  ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3);
  // 門口（氣密門檻，發部門色光）
  ctx.fillStyle = "#363b46";
  ctx.fillRect(r.x + r.w / 2 - 16, r.y + r.h - 3, 32, 6);
  ctx.fillStyle = hexA(p.trim, 0.6);
  ctx.fillRect(r.x + r.w / 2 - 16, r.y + r.h - 2, 32, 2);
  drawDeco(id, r);
  // 名牌（基地金屬銘牌）
  const label = r.label;
  ctx.font = "bold 11px 'Microsoft JhengHei'";
  const tw = ctx.measureText(label).width + 14;
  ctx.fillStyle = "#1b1e26";
  ctx.fillRect(r.x + 8, r.y + 2, tw, 15);
  ctx.strokeStyle = hexA(p.trim, 0.85);
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 8.5, r.y + 2.5, tw - 1, 14);
  ctx.fillStyle = "#ffe9b0";
  ctx.fillText(label, r.x + 15, r.y + 14);
}

/* hex 色轉半透明 rgba */
const _hexCache = {};
function hexA(hex, a) {
  let rgb = _hexCache[hex];
  if (!rgb) {
    rgb = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16),
           parseInt(hex.slice(5, 7), 16)];
    _hexCache[hex] = rgb;
  }
  return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + a + ")";
}

function drawDesk(x, y, working, live, trim) {
  trim = trim || "#f5c542";
  // 枱影
  ctx.fillStyle = "rgba(60,35,15,.3)";
  ctx.fillRect(x - 2, y + 18, 50, 4);
  // 枱腳（實木）
  ctx.fillStyle = "#5a3d24";
  ctx.fillRect(x + 2, y + 14, 5, 7);
  ctx.fillRect(x + 39, y + 14, 5, 7);
  // 枱面（暖木＋高光邊）
  ctx.fillStyle = "#8a5a32";
  ctx.fillRect(x, y, 46, 16);
  ctx.fillStyle = "#a06c3c";
  ctx.fillRect(x, y, 46, 4);
  ctx.fillStyle = "#6e4626";
  ctx.fillRect(x, y + 14, 46, 2);
  // 孖 mon（米色機殼、螢幕綠字，似附圖嗰啲復古終端）
  ctx.fillStyle = "#e8dcc0";
  ctx.fillRect(x + 5, y - 16, 18, 15);
  ctx.fillRect(x + 23, y - 16, 18, 15);
  ctx.fillStyle = "#1c2a22";
  ctx.fillRect(x + 7, y - 14, 14, 11);
  ctx.fillRect(x + 25, y - 14, 14, 11);
  const on1 = working ? (live ? "#ffd76a" : "#5fe08a") : "#24382c";
  const on2 = working ? (live ? "#e8b84c" : "#4ac878") : "#24382c";
  if (working) {
    // 螢幕著咗：code 行一行行捽落嚟
    ctx.fillStyle = on1;
    const t = Math.floor(Date.now() / 280) % 4;
    for (let i = 0; i < 4; i++) {
      const wl = 4 + ((i * 5 + t * 3) % 9);
      ctx.fillRect(x + 8, y - 13 + i * 3, wl, 1.5);
    }
    ctx.fillStyle = on2;
    for (let i = 0; i < 4; i++) {
      const wl = 4 + ((i * 7 + t * 2) % 9);
      ctx.fillRect(x + 26, y - 13 + i * 3, wl, 1.5);
    }
    // 螢幕光暈
    ctx.fillStyle = live ? "rgba(255,215,106,.16)" : "rgba(95,224,138,.13)";
    ctx.fillRect(x + 1, y - 19, 44, 23);
  } else {
    ctx.fillStyle = "#325040";
    ctx.fillRect(x + 8, y - 12, 6, 1.5);
    ctx.fillRect(x + 26, y - 12, 6, 1.5);
  }
  ctx.fillStyle = "#5a3d24";
  ctx.fillRect(x + 12, y - 2, 4, 3);
  ctx.fillRect(x + 30, y - 2, 4, 3);
  // 鍵盤
  ctx.fillStyle = "#d8ccb0";
  ctx.fillRect(x + 15, y + 6, 14, 5);
  ctx.fillStyle = "#b0a488";
  ctx.fillRect(x + 16, y + 9, 12, 1);
  // 文件＋咖啡杯
  ctx.fillStyle = "#fdf6e0";
  ctx.fillRect(x + 34, y + 5, 8, 6);
  ctx.fillStyle = "#c8bc9c";
  ctx.fillRect(x + 34, y + 7, 8, 1);
  ctx.fillStyle = "#c0392b";
  ctx.fillRect(x + 4, y + 6, 5, 5);
  ctx.fillStyle = "#8a2a1e";
  ctx.fillRect(x + 5, y + 7, 3, 1);
}

function drawPlant(x, y) {
  ctx.fillStyle = "rgba(0,0,0,.2)";
  ctx.fillRect(x - 1, y + 15, 13, 3);
  ctx.fillStyle = "#8a4a26";
  ctx.fillRect(x, y + 8, 11, 8);
  ctx.fillStyle = "#a35c30";
  ctx.fillRect(x, y + 8, 11, 2);
  ctx.fillStyle = "#2e8b46";
  ctx.fillRect(x + 1, y, 9, 9);
  ctx.fillStyle = "#3fae58";
  ctx.fillRect(x + 3, y - 4, 5, 7);
  ctx.fillStyle = "#57c470";
  ctx.fillRect(x + 4, y - 6, 3, 4);
}

/* 每間房兩個枱位（desk 1 主枱／desk 2 副枱），分開計邊張枱開緊工 */
function deskPos(r, deskNo) {
  if (deskNo === 2) return { x: r.x + r.w - 74, y: r.y + WALL_H + 30 };
  return { x: r.desk.x, y: r.desk.y };
}

function busyInRoom(id) {
  const b = { w1: false, l1: false, w2: false, l2: false };
  if (!SNAP) return b;
  for (const a of SNAP.agents) {
    if (a.room !== id) continue;
    const two = a.desk === 2;
    if (a.status === "working") { if (two) b.w2 = true; else b.w1 = true; }
    else if (a.live) { if (two) b.l2 = true; else b.l1 = true; }
  }
  return b;
}

function drawDeco(id, r) {
  const busy = busyInRoom(id);
  const trim = r.pal.trim;
  drawDesk(r.desk.x, r.desk.y, busy.w1 || busy.l1, !busy.w1 && busy.l1, trim);
  drawPlant(r.x + r.w - 22, r.y + r.h - 30);
  if (r.deco === "desk2" || r.deco === "books" || r.deco === "money") {
    const d2 = deskPos(r, 2);
    drawDesk(d2.x, d2.y, busy.w2 || busy.l2, !busy.w2 && busy.l2, trim);
  }
  const t = Date.now() / 600;
  if (r.deco === "boss") {
    // 神盾局圓形地氈（深藍＋銀鷹星）
    ctx.fillStyle = "#1e2a4a";
    ctx.fillRect(r.x + 118, r.y + 86, 92, 48);
    ctx.fillStyle = "#2a3a5e";
    ctx.fillRect(r.x + 123, r.y + 91, 82, 38);
    ctx.fillStyle = "#c8d0e0";
    ctx.fillRect(r.x + 160, r.y + 100, 8, 20);
    ctx.fillRect(r.x + 154, r.y + 106, 20, 8);
    // 發光獎座（無限手套擺設）
    const g = 0.5 + 0.5 * Math.sin(t * 1.5);
    ctx.fillStyle = "rgba(245,197,66," + (0.15 + 0.12 * g) + ")";
    ctx.fillRect(r.x + 184, r.y + 36, 18, 20);
    ctx.fillStyle = "#f5c542";
    ctx.fillRect(r.x + 189, r.y + 40, 8, 9);
    for (let i = 0; i < 4; i++) ctx.fillRect(r.x + 189 + i * 2, r.y + 37, 1, 3);
    ctx.fillStyle = "#c79a1e";
    ctx.fillRect(r.x + 188, r.y + 50, 10, 3);
    // 牆上神盾局徽（圓形鷹徽）
    ctx.fillStyle = "#2a3a5e";
    ctx.beginPath(); ctx.arc(r.x + 150, r.y + 9, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c8d0e0";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(r.x + 150, r.y + 9, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#c8d0e0";
    ctx.fillRect(r.x + 149, r.y + 6, 2, 6);
    // 任務地圖大屏（世界地圖＋任務燈閃爍）
    const sx = r.x + 104, sy = r.y + 22;
    ctx.fillStyle = "#0c1420";
    ctx.fillRect(sx, sy, 72, 26);
    ctx.strokeStyle = "#7ee0ff";
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - .5, sy - .5, 73, 27);
    // 大陸剪影
    ctx.fillStyle = "#1e4a3a";
    ctx.fillRect(sx + 6, sy + 5, 14, 9);
    ctx.fillRect(sx + 10, sy + 14, 8, 7);
    ctx.fillRect(sx + 26, sy + 4, 12, 7);
    ctx.fillRect(sx + 30, sy + 11, 16, 9);
    ctx.fillRect(sx + 52, sy + 15, 12, 6);
    ctx.fillRect(sx + 48, sy + 5, 9, 6);
    // 任務燈（紅金交替閃）
    const bl = Math.floor(Date.now() / 500);
    [[14, 8], [34, 14], [56, 9], [22, 18], [60, 18]].forEach((p2, i) => {
      ctx.fillStyle = (bl + i) % 3 === 0 ? "#ff5252" : ((bl + i) % 3 === 1 ? "#f5c542" : "#3a4a5a");
      ctx.fillRect(sx + p2[0], sy + p2[1], 2, 2);
    });
    // 掃描線橫掃
    const scx = (Date.now() / 40) % 72;
    ctx.fillStyle = "rgba(126,224,255,.25)";
    ctx.fillRect(sx + scx, sy + 1, 1.5, 24);
  }
  if (id === "marketing") {
    // 角落蜘蛛網（右上）
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1;
    const wx = r.x + r.w, wy = r.y + WALL_H;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(wx, wy, i * 7, Math.PI * 0.5, Math.PI);
      ctx.stroke();
    }
    for (const ang of [Math.PI * 0.55, Math.PI * 0.72, Math.PI * 0.9]) {
      ctx.beginPath(); ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(ang) * 22, wy + Math.sin(ang) * 22); ctx.stroke();
    }
    // VIRAL 霓虹招牌（掛喺房內牆腳下面，唔同名牌打交）
    const flick = Math.floor(Date.now() / 1300) % 9 === 0 ? 0.3 : 1;
    ctx.fillStyle = "rgba(40,20,20," + (0.85 * flick) + ")";
    ctx.fillRect(r.x + 14, r.y + WALL_H + 8, 44, 14);
    ctx.font = "bold 10px 'Courier New'";
    ctx.fillStyle = "rgba(255,90,90," + (0.95 * flick) + ")";
    ctx.fillText("VIRAL", r.x + 20, r.y + WALL_H + 19);
  }
  if (r.deco === "money") {
    // 檔案箱＋金幣（Banner 博士管數）
    for (let i = 0; i < 4; i++) {
      const mx = r.x + 122 + i * 15, my = r.y + 106 - (i % 2) * 7;
      ctx.fillStyle = "rgba(60,35,15,.18)";
      ctx.fillRect(mx, my + 8, 13, 2);
      ctx.fillStyle = "#d4b31f";
      ctx.fillRect(mx, my, 13, 9);
      ctx.fillStyle = "#f5d94a";
      ctx.fillRect(mx + 1, my + 1, 11, 3);
      ctx.fillStyle = "#8a7414";
      ctx.fillRect(mx + 5, my + 4, 3, 3);
    }
    // 牆上「HULK SMASH? NO. FILE.」標語牌
    ctx.fillStyle = "#3d6b35";
    ctx.fillRect(r.x + 122, r.y + 4, 58, 12);
    ctx.fillStyle = "#d8f0c8";
    ctx.font = "bold 8px 'Courier New'";
    ctx.fillText("DON'T SMASH", r.x + 126, r.y + 13);
  }
  if (r.deco === "books") {
    // 至聖所書櫃（保持碰撞座標）
    ctx.fillStyle = "#5a3a1c";
    ctx.fillRect(r.x + r.w - 40, r.y + WALL_H + 6, 30, 52);
    ctx.fillStyle = "#6e4826";
    ctx.fillRect(r.x + r.w - 40, r.y + WALL_H + 6, 30, 3);
    const cols = ["#c0392b", "#2980b9", "#27ae60", "#f39c12", "#8e44ad"];
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = cols[i];
      ctx.fillRect(r.x + r.w - 36, r.y + WALL_H + 9 + i * 9, 22, 7);
      ctx.fillStyle = "rgba(255,255,255,.25)";
      ctx.fillRect(r.x + r.w - 36, r.y + WALL_H + 9 + i * 9, 22, 1);
    }
    // 牆上魔法陣（橙色火花圈，緩緩轉）
    const mx = r.x + 140, my = r.y + 9;
    ctx.strokeStyle = "rgba(255,150,50," + (0.6 + 0.3 * Math.sin(t * 2)) + ")";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.stroke();
    const ra = t * 1.4;
    for (let i = 0; i < 3; i++) {
      const a = ra + i * Math.PI * 2 / 3;
      ctx.fillStyle = "#ffb347";
      ctx.fillRect(mx + Math.cos(a) * 6 - 1, my + Math.sin(a) * 6 - 1, 2, 2);
    }
  }
  if (r.deco === "pantry") {
    // 汽水機（Stark 特調）
    ctx.fillStyle = "#b03030";
    ctx.fillRect(r.x + 18, r.y + WALL_H + 8, 26, 46);
    ctx.fillStyle = "#f5c542";
    ctx.fillRect(r.x + 18, r.y + WALL_H + 8, 26, 3);
    ctx.fillRect(r.x + 18, r.y + WALL_H + 51, 26, 2);
    ctx.fillStyle = "#f0ece0";
    ctx.fillRect(r.x + 22, r.y + WALL_H + 16, 18, 14);
    ctx.fillStyle = "#3ec6e0";
    ctx.fillRect(r.x + 23, r.y + WALL_H + 17, 5, 12);
    ctx.fillStyle = "#f5c542";
    ctx.fillRect(r.x + 30, r.y + WALL_H + 17, 5, 12);
    ctx.fillStyle = "#4a3320";
    ctx.fillRect(r.x + 22, r.y + WALL_H + 34, 18, 8);
    // 吧檯＋咖啡＋蒸氣
    ctx.fillStyle = "#8a5a2c";
    ctx.fillRect(r.x + 58, r.y + 116, 64, 16);
    ctx.fillStyle = "#9c6a38";
    ctx.fillRect(r.x + 58, r.y + 116, 64, 4);
    ctx.fillStyle = "#f0ece0";
    ctx.fillRect(r.x + 70, r.y + 110, 9, 7);
    ctx.fillStyle = "#6b4226";
    ctx.fillRect(r.x + 71, r.y + 111, 7, 2);
    ctx.fillStyle = "rgba(255,255,255," + (0.4 + 0.2 * Math.sin(t * 2)) + ")";
    ctx.fillRect(r.x + 72 + Math.sin(t * 3) * 2, r.y + 102, 2, 5);
    ctx.fillRect(r.x + 76 + Math.cos(t * 2.4) * 2, r.y + 99, 2, 5);
    // COFFEE & CODE 木牌（似附圖）
    ctx.fillStyle = "#4a3320";
    ctx.fillRect(r.x + 120, r.y + 3, 66, 13);
    ctx.fillStyle = "#ffe9b0";
    ctx.font = "bold 8px 'Courier New'";
    ctx.fillText("COFFEE+CODE", r.x + 124, r.y + 13);
  }
  if (r.deco === "game") {
    // Stark 工作室：server rack（LED 閃燈，紅金主題）
    ctx.fillStyle = "#2a2320";
    ctx.fillRect(r.x + 20, r.y + WALL_H + 6, 34, 50);
    ctx.strokeStyle = "#4a3f38";
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 20.5, r.y + WALL_H + 6.5, 33, 49);
    for (let row = 0; row < 6; row++) {
      const ry = r.y + WALL_H + 11 + row * 8;
      ctx.fillStyle = "#3a322c";
      ctx.fillRect(r.x + 23, ry, 28, 6);
      for (let led = 0; led < 4; led++) {
        const on = (Math.floor(Date.now() / 350) + row * 3 + led * 7) % 5 !== 0;
        const col = led === 3 ? "#ff5252" : (led % 2 ? "#f5c542" : "#7ee0ff");
        ctx.fillStyle = on ? col : "#4a4038";
        ctx.fillRect(r.x + 26 + led * 5, ry + 2, 2, 2);
      }
    }
    // Mark 系列頭盔展示櫃（原街機位，保持碰撞座標）
    const ax = r.x + 64;
    ctx.fillStyle = "#3a322c";
    ctx.fillRect(ax, r.y + WALL_H + 10, 28, 42);
    ctx.fillStyle = "rgba(126,224,255,.18)";
    ctx.fillRect(ax + 3, r.y + WALL_H + 13, 22, 24);
    // 迷你 Iron Man 頭盔
    ctx.fillStyle = "#c62828";
    ctx.fillRect(ax + 9, r.y + WALL_H + 17, 10, 11);
    ctx.fillStyle = "#f0b429";
    ctx.fillRect(ax + 11, r.y + WALL_H + 20, 6, 7);
    ctx.fillStyle = "#7ee0ff";
    ctx.fillRect(ax + 11, r.y + WALL_H + 22, 2, 1);
    ctx.fillRect(ax + 15, r.y + WALL_H + 22, 2, 1);
    ctx.fillStyle = "#2a2320";
    ctx.fillRect(ax + 4, r.y + WALL_H + 33, 20, 6);
    const g2 = 0.4 + 0.3 * Math.sin(t * 2.2);
    ctx.fillStyle = "rgba(126,224,255," + g2 + ")";
    ctx.fillRect(ax + 8, r.y + WALL_H + 42, 4, 4);
    ctx.fillRect(ax + 16, r.y + WALL_H + 42, 4, 4);
    // 掛牆 code 螢幕（JARVIS 藍）
    ctx.fillStyle = "#101820";
    ctx.fillRect(r.x + 130, r.y + WALL_H + 8, 50, 26);
    ctx.strokeStyle = "#f5c542";
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 129.5, r.y + WALL_H + 7.5, 51, 27);
    ctx.fillStyle = "#7ee0ff";
    for (let ln = 0; ln < 4; ln++) {
      const wl = 12 + ((ln * 17 + Math.floor(Date.now() / 800)) % 26);
      ctx.fillRect(r.x + 134, r.y + WALL_H + 12 + ln * 5, wl, 2);
    }
  }
  if (r.deco === "sofa") {
    // 梳化＋茶几＋掛鐘＋Avengers A 圓氈
    ctx.fillStyle = "#8a2a20";
    ctx.beginPath(); ctx.arc(r.x + 70, r.y + 80, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#f5c542";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(r.x + 70, r.y + 80, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#f5c542";
    ctx.font = "bold 16px 'Courier New'";
    ctx.fillText("A", r.x + 65, r.y + 86);
    ctx.fillStyle = "rgba(60,35,15,.2)";
    ctx.fillRect(r.x + 116, r.y + 118, 78, 4);
    ctx.fillStyle = "#c77f2e";
    ctx.fillRect(r.x + 114, r.y + 96, 80, 24);
    ctx.fillStyle = "#d98f3d";
    ctx.fillRect(r.x + 114, r.y + 88, 80, 12);
    ctx.fillStyle = "#a5671f";
    ctx.fillRect(r.x + 114, r.y + 96, 6, 24);
    ctx.fillRect(r.x + 188, r.y + 96, 6, 24);
    // 梳化咕𠱸（紅藍）
    ctx.fillStyle = "#b03030";
    ctx.fillRect(r.x + 124, r.y + 92, 12, 9);
    ctx.fillStyle = "#3a5f9a";
    ctx.fillRect(r.x + 168, r.y + 92, 12, 9);
    ctx.fillStyle = "#6b4a2c";
    ctx.fillRect(r.x + 40, r.y + 118, 34, 14);
    // 掛鐘（行針）
    const cx = r.x + 150, cy2 = r.y + 8 + WALL_H / 2;
    ctx.fillStyle = "#f5eeda";
    ctx.beginPath(); ctx.arc(cx, cy2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#4a3320";
    ctx.lineWidth = 1;
    const d = new Date();
    const mm = d.getMinutes() / 60 * Math.PI * 2 - Math.PI / 2;
    const hh = (d.getHours() % 12 + d.getMinutes() / 60) / 12 * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath(); ctx.moveTo(cx, cy2); ctx.lineTo(cx + Math.cos(mm) * 5, cy2 + Math.sin(mm) * 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy2); ctx.lineTo(cx + Math.cos(hh) * 3.5, cy2 + Math.sin(hh) * 3.5); ctx.stroke();
  }
}

/* ---------------- 小人（Marvel 英雄 pixel 版，按 agent id 出造型） ---------------- */
const HERO_STYLE = {
  boss: { pants: "#1b1d24", glove: "#24262e" },  /* Fury 局長 */
  zou:  { pants: "#27408b", glove: "#8a2a20" },  /* 美國隊長 */
  mok:  { pants: "#1e3a28", glove: "#c9a227" },  /* 洛基 */
  prof: { pants: "#2b3a52", glove: "#3a5a7a" },  /* 奇異博士 */
  sasa: { pants: "#2b4fa0", glove: "#c62828" },  /* 蜘蛛俠 */
  aga:  { pants: "#6a3d9a", glove: "#43a047" },  /* 變形俠醫 */
  wai:  { pants: "#8e1a20", glove: "#f0b429" },  /* 鐵甲奇俠 */
  bong: { pants: "#26262e", glove: "#26262e" },  /* 蟻俠 */
  thor: { pants: "#2e3138", glove: "#2e3138" },  /* 雷神 */
  widow:{ pants: "#1a1a20", glove: "#23232b" },  /* 黑寡婦 */
  wanda:{ pants: "#3a2430", glove: "#8e2438" }   /* 紅女巫 */
};

function drawPerson(x, y, hero, frame, name, opt) {
  opt = opt || {};
  const hs = HERO_STYLE[hero];
  x = Math.round(x); y = Math.round(y);
  const bob = (!opt.sit && frame) ? Math.round(Math.sin(frame * 1.1)) : 0;
  y += bob;
  const now = Date.now();
  const wide = hero === "aga";           // Hulk 闊膊
  const hw = wide ? 7 : 5;
  const pants = hs ? hs.pants : "#2c2c3a";
  // 影
  ctx.fillStyle = "rgba(60,35,15,.32)";
  ctx.fillRect(x - hw - 1, y + 18 - bob, hw * 2 + 2, 3);
  // 輪廓（成個人偏移描一次深色）
  ctx.fillStyle = "rgba(35,25,18,.5)";
  ctx.fillRect(x - hw - 1, y - 11, hw * 2 + 2, 30);
  // 披風（奇異博士暗紅／雷神鮮紅，畫喺身後，下擺微微飄）
  if (hero === "prof" || hero === "thor") {
    const fl = Math.round(Math.sin(now / 400)) ;
    ctx.fillStyle = hero === "thor" ? "#b3202a" : "#8e1c1c";
    ctx.fillRect(x - 7, y + 1, 14, 12);
    ctx.fillRect(x - 7 - fl, y + 12, 4, 3);
    ctx.fillRect(x + 3 + fl, y + 12, 4, 3);
    ctx.fillStyle = hero === "thor" ? "#d84040" : "#b03030";
    ctx.fillRect(x - 7, y + 1, 14, 2);
  }
  // 美國隊長圓盾（孭喺左邊；擲緊盾嗰陣唔孭）
  if (hero === "zou" && !opt.noShield) {
    const sx = x - 9, sy = y + 7;
    ctx.fillStyle = "#c0392b";
    ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f0ece0";
    ctx.beginPath(); ctx.arc(sx, sy, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c0392b";
    ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2f5bb7";
    ctx.beginPath(); ctx.arc(sx, sy, 1, 0, Math.PI * 2); ctx.fill();
  }
  // 腳
  if (opt.sit) {
    ctx.fillStyle = pants;
    ctx.fillRect(x - 4, y + 12, 8, 4);
  } else {
    ctx.fillStyle = pants;
    const lw = wide ? 4 : 3;
    ctx.fillRect(x - 4 - (wide ? 1 : 0), y + 12 - (frame % 2 ? 1 : 0), lw, 6 + (frame % 2 ? 1 : 0));
    ctx.fillRect(x + 1, y + 12 - (frame % 2 ? 0 : 1), lw, 6 + (frame % 2 ? 0 : 1));
  }
  /* --------- 身＋頭：逐個英雄畫 --------- */
  const blink = Math.floor(now / 130) % 40 === 0;
  const eyes = (col) => {
    if (blink) return;
    ctx.fillStyle = col || "#222";
    ctx.fillRect(x - 2, y - 4, 1, 2);
    ctx.fillRect(x + 2, y - 4, 1, 2);
  };
  if (hero === "wai") {
    /* 鐵甲奇俠：紅甲金面 arc reactor */
    ctx.fillStyle = "#c62828";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#f0b429";
    ctx.fillRect(x - 5, y + 2, 3, 3);
    ctx.fillRect(x + 2, y + 2, 3, 3);
    ctx.fillRect(x - 5, y + 11, 10, 2);
    const pulse = 0.6 + 0.4 * Math.sin(now / 350);
    ctx.fillStyle = "rgba(126,224,255," + (0.25 * pulse) + ")";
    ctx.fillRect(x - 3, y + 2, 6, 6);
    ctx.fillStyle = "#7ee0ff";
    ctx.fillRect(x - 1, y + 4, 2, 2);
    /* 頭盔 */
    ctx.fillStyle = "#c62828";
    ctx.fillRect(x - 5, y - 10, 10, 12);
    ctx.fillStyle = "#f0b429";
    ctx.fillRect(x - 3, y - 8, 6, 9);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - 3, y - 5, 2, 2);
    ctx.fillRect(x + 1, y - 5, 2, 2);
  } else if (hero === "zou") {
    /* 美國隊長：藍衫白星紅白間 */
    ctx.fillStyle = "#2f5bb7";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#f0ece0";
    ctx.fillRect(x - 1, y + 3, 2, 4);
    ctx.fillRect(x - 2, y + 4, 4, 2);
    ctx.fillRect(x - 5, y + 9, 10, 2);
    ctx.fillStyle = "#c0392b";
    ctx.fillRect(x - 5, y + 11, 10, 2);
    /* 頭：藍頭套白A，下半面露肉 */
    ctx.fillStyle = "#f1c27d";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#2f5bb7";
    ctx.fillRect(x - 5, y - 10, 10, 5);
    ctx.fillRect(x - 5, y - 8, 2, 4);
    ctx.fillRect(x + 3, y - 8, 2, 4);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - 1, y - 9, 2, 3);
    eyes();
  } else if (hero === "prof") {
    /* 奇異博士：藍袍金腰帶＋阿戈摩托之眼 */
    ctx.fillStyle = "#3a5a7a";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#c9a227";
    ctx.fillRect(x - 5, y + 9, 10, 2);
    const gp = 0.5 + 0.5 * Math.sin(now / 500);
    ctx.fillStyle = "rgba(88,224,122," + (0.3 * gp) + ")";
    ctx.fillRect(x - 3, y + 3, 6, 6);
    ctx.fillStyle = "#58e07a";
    ctx.fillRect(x - 1, y + 5, 2, 2);
    /* 頭：黑髮白鬢＋山羊鬚 */
    ctx.fillStyle = "#f1c27d";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#2b2b33";
    ctx.fillRect(x - 5, y - 10, 10, 4);
    ctx.fillRect(x - 5, y - 8, 2, 3);
    ctx.fillRect(x + 3, y - 8, 2, 3);
    ctx.fillStyle = "#cfcfcf";
    ctx.fillRect(x - 5, y - 8, 2, 1);
    ctx.fillRect(x + 3, y - 8, 2, 1);
    ctx.fillStyle = "#2b2b33";
    ctx.fillRect(x - 1, y, 2, 2);
    eyes();
  } else if (hero === "sasa") {
    /* 蜘蛛俠：紅藍戰衣＋大白眼 */
    ctx.fillStyle = "#c62828";
    ctx.fillRect(x - 5, y + 2, 10, 6);
    ctx.fillStyle = "#2b4fa0";
    ctx.fillRect(x - 5, y + 8, 10, 5);
    ctx.fillStyle = "#8e1616";
    ctx.fillRect(x - 5, y + 4, 10, 1);
    ctx.fillRect(x - 1, y + 2, 1, 6);
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(x - 1, y + 3, 2, 2);
    /* 全罩紅面具 */
    ctx.fillStyle = "#c62828";
    ctx.fillRect(x - 5, y - 10, 10, 12);
    ctx.fillStyle = "#8e1616";
    ctx.fillRect(x - 1, y - 10, 1, 12);
    ctx.fillRect(x - 5, y - 6, 10, 1);
    ctx.fillStyle = "#2a0f0f";
    ctx.fillRect(x - 4, y - 7, 4, 5);
    ctx.fillRect(x + 1, y - 7, 4, 5);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - 3, y - 6, 2, 3);
    ctx.fillRect(x + 2, y - 6, 2, 3);
  } else if (hero === "aga") {
    /* 變形俠醫：綠皮大隻紫褲 */
    ctx.fillStyle = "#43a047";
    ctx.fillRect(x - 7, y + 1, 14, 12);
    ctx.fillStyle = "#338038";
    ctx.fillRect(x + 4, y + 1, 3, 12);
    ctx.fillRect(x - 3, y + 5, 6, 1);
    /* 頭：黑綠髮怒眉 */
    ctx.fillStyle = "#43a047";
    ctx.fillRect(x - 5, y - 9, 10, 11);
    ctx.fillStyle = "#1b5e20";
    ctx.fillRect(x - 5, y - 11, 10, 4);
    ctx.fillStyle = opt.rage ? "#d43a3a" : "#1b5e20";
    ctx.fillRect(x - 4, y - 6, 8, 1);
    if (!blink) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - 3, y - 5, 2, 2);
      ctx.fillRect(x + 1, y - 5, 2, 2);
      ctx.fillStyle = "#222";
      ctx.fillRect(x - 2, y - 4, 1, 1);
      ctx.fillRect(x + 2, y - 4, 1, 1);
    }
    ctx.fillStyle = "#2e6e33";
    ctx.fillRect(x - 2, y, 4, 1);
  } else if (hero === "mok") {
    /* 洛基：綠袍金飾金角盔 */
    ctx.fillStyle = "#2e7d46";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#c9a227";
    ctx.fillRect(x - 5, y + 2, 2, 11);
    ctx.fillRect(x + 3, y + 2, 2, 11);
    ctx.fillStyle = "#1e5a32";
    ctx.fillRect(x - 1, y + 2, 2, 11);
    /* 頭：蒼白面黑長髮＋金角 */
    ctx.fillStyle = "#ead9c2";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#16161c";
    ctx.fillRect(x - 5, y - 10, 10, 4);
    ctx.fillRect(x - 5, y - 7, 2, 7);
    ctx.fillRect(x + 3, y - 7, 2, 7);
    ctx.fillStyle = "#c9a227";
    ctx.fillRect(x - 5, y - 11, 10, 2);
    ctx.fillRect(x - 6, y - 15, 2, 5);
    ctx.fillRect(x + 4, y - 15, 2, 5);
    ctx.fillRect(x - 7, y - 16, 2, 2);
    ctx.fillRect(x + 5, y - 16, 2, 2);
    eyes("#1d4a2c");
  } else if (hero === "bong") {
    /* 蟻俠：紅黑戰衣銀頭盔紅鏡 */
    ctx.fillStyle = "#b23a48";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#26262e";
    ctx.fillRect(x - 1, y + 2, 2, 11);
    ctx.fillStyle = "#b8bcc8";
    ctx.fillRect(x - 5, y + 9, 10, 1);
    /* 頭盔＋觸鬚 */
    ctx.fillStyle = "#b8bcc8";
    ctx.fillRect(x - 5, y - 10, 10, 12);
    ctx.fillStyle = "#8a8f9c";
    ctx.fillRect(x - 5, y - 10, 10, 2);
    ctx.fillRect(x - 5, y - 3, 10, 2);
    ctx.fillStyle = "#ff5252";
    ctx.fillRect(x - 3, y - 6, 2, 2);
    ctx.fillRect(x + 1, y - 6, 2, 2);
    ctx.fillStyle = "#b8bcc8";
    ctx.fillRect(x - 5, y - 13, 1, 3);
    ctx.fillRect(x + 4, y - 13, 1, 3);
  } else if (hero === "boss") {
    /* Fury 局長：黑長褸眼罩 */
    ctx.fillStyle = "#24262e";
    ctx.fillRect(x - 6, y + 2, 12, 13);
    ctx.fillStyle = "#3a3d48";
    ctx.fillRect(x - 6, y + 2, 2, 4);
    ctx.fillRect(x + 4, y + 2, 2, 4);
    ctx.fillStyle = "#4a4e5a";
    ctx.fillRect(x - 2, y + 2, 4, 5);
    /* 頭：光頭啡皮膚＋眼罩 */
    ctx.fillStyle = "#8a5a3b";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#6e4527";
    ctx.fillRect(x + 3, y - 8, 2, 10);
    ctx.fillStyle = "#111";
    ctx.fillRect(x - 5, y - 5, 10, 1);
    ctx.fillRect(x - 3, y - 6, 3, 3);
    if (!blink) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(x + 1, y - 5, 2, 2);
      ctx.fillStyle = "#222";
      ctx.fillRect(x + 2, y - 4, 1, 1);
    }
  } else if (hero === "thor") {
    /* 雷神：銀甲紅披風金髮鬚，側掛 Mjolnir */
    ctx.fillStyle = "#9aa2b0";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#6a707c";
    ctx.fillRect(x - 4, y + 3, 2, 2);
    ctx.fillRect(x + 2, y + 3, 2, 2);
    ctx.fillRect(x - 4, y + 6, 2, 2);
    ctx.fillRect(x + 2, y + 6, 2, 2);
    ctx.fillStyle = "#2e3138";
    ctx.fillRect(x - 5, y + 10, 10, 2);
    /* Mjolnir（左手邊） */
    ctx.fillStyle = "#6a707c";
    ctx.fillRect(x - 11, y + 7, 5, 3);
    ctx.fillStyle = "#5a4a32";
    ctx.fillRect(x - 9, y + 10, 1, 5);
    /* 頭：金髮短鬚藍眼 */
    ctx.fillStyle = "#f1c27d";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#e8c95a";
    ctx.fillRect(x - 5, y - 10, 10, 4);
    ctx.fillRect(x - 5, y - 8, 2, 4);
    ctx.fillRect(x + 3, y - 8, 2, 4);
    ctx.fillStyle = "#d4b74e";
    ctx.fillRect(x - 3, y, 6, 2);
    eyes("#3a6ab0");
  } else if (hero === "widow") {
    /* 黑寡婦：黑戰衣銀腰帶紅沙漏，紅色 bob 頭 */
    ctx.fillStyle = "#23232b";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#b8bcc8";
    ctx.fillRect(x - 5, y + 9, 10, 1);
    ctx.fillStyle = "#d43a3a";
    ctx.fillRect(x - 1, y + 8, 2, 3);
    /* 頭：紅髮 bob */
    ctx.fillStyle = "#f1c27d";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#c0392b";
    ctx.fillRect(x - 5, y - 10, 10, 4);
    ctx.fillRect(x - 5, y - 7, 2, 7);
    ctx.fillRect(x + 3, y - 7, 2, 7);
    ctx.fillStyle = "#d8542e";
    ctx.fillRect(x - 5, y - 10, 10, 1);
    eyes();
  } else if (hero === "wanda") {
    /* 紅女巫：深紅外袍啡長髮，手有混沌紅光 */
    ctx.fillStyle = "#8e2438";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#6a1a2a";
    ctx.fillRect(x - 2, y + 2, 4, 11);
    const wp = 0.5 + 0.5 * Math.sin(now / 450);
    ctx.fillStyle = "rgba(255,60,90," + (0.18 + 0.2 * wp) + ")";
    ctx.fillRect(x - 9, y + 4, 4, 7);
    ctx.fillRect(x + 5, y + 4, 4, 7);
    /* 頭：啡長髮＋暗紅頭飾 */
    ctx.fillStyle = "#f1c27d";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = "#5a3a26";
    ctx.fillRect(x - 5, y - 10, 10, 4);
    ctx.fillRect(x - 5, y - 7, 2, 8);
    ctx.fillRect(x + 3, y - 7, 2, 8);
    ctx.fillStyle = "#e05570";
    ctx.fillRect(x - 2, y - 10, 4, 1);
    eyes();
  } else {
    /* 後備：通用小人（未識嘅 id 用返 hair/shirt） */
    ctx.fillStyle = opt.shirt || "#5b6ee1";
    ctx.fillRect(x - 5, y + 2, 10, 11);
    ctx.fillStyle = "#f1c27d";
    ctx.fillRect(x - 5, y - 8, 10, 10);
    ctx.fillStyle = opt.hair || "#3b2f2f";
    ctx.fillRect(x - 5, y - 10, 10, 5);
    ctx.fillRect(x - 5, y - 8, 2, 5);
    ctx.fillRect(x + 3, y - 8, 2, 5);
    eyes();
  }
  // 身側光影（統一補一層立體感）
  ctx.fillStyle = "rgba(0,0,0,.15)";
  ctx.fillRect(x + hw - 2, y + 2, 2, 11);
  ctx.fillStyle = "rgba(255,255,255,.12)";
  ctx.fillRect(x - hw, y + 2, 2, 11);
  // 手（打緊字就向前伸；Hulk 手粗啲）
  ctx.fillStyle = hero === "aga" ? "#43a047" : (hs ? hs.glove : "#f1c27d");
  const aw = wide ? 3 : 2;
  if (opt.typing) {
    const ty = Math.floor(now / 200) % 2;
    ctx.fillRect(x - hw - 1, y + 6 + ty, 3, 4);
    ctx.fillRect(x + hw - 2, y + 6 + (1 - ty), 3, 4);
  } else {
    ctx.fillRect(x - hw - 2, y + 4, aw, 6 + (wide ? 2 : 0));
    ctx.fillRect(x + hw, y + 4, aw, 6 + (wide ? 2 : 0));
  }
  // 名牌
  ctx.font = "bold 10px 'Microsoft JhengHei'";
  const tw = ctx.measureText(name).width + 8;
  ctx.fillStyle = "rgba(35,22,10,.85)";
  ctx.fillRect(x - tw / 2, y - 30, tw, 13);
  ctx.strokeStyle = opt.boss ? "#7fd1ff" : "rgba(245,197,66,.6)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - tw / 2 + .5, y - 29.5, tw - 1, 12);
  ctx.fillStyle = opt.boss ? "#7fd1ff" : "#ffe9b0";
  ctx.fillText(name, x - tw / 2 + 4, y - 20);
}

function drawBubble(x, y, text, live) {
  const max = 16;
  const t = text.length > max ? text.slice(0, max) + "…" : text;
  ctx.font = "10px 'Microsoft JhengHei'";
  const tw = ctx.measureText(t).width + 12;
  const bx = Math.min(Math.max(x - tw / 2, 4), W - tw - 4);
  const by = y - 46;
  ctx.fillStyle = live ? "#1c2244" : "#fffbe8";
  ctx.fillRect(bx, by, tw, 16);
  ctx.strokeStyle = live ? "#f5c542" : "#3a3323";
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + .5, by + .5, tw - 1, 15);
  ctx.fillStyle = live ? "#1c2244" : "#fffbe8";
  ctx.beginPath();
  ctx.moveTo(x - 3, by + 16); ctx.lineTo(x + 3, by + 16); ctx.lineTo(x, by + 21);
  ctx.fill();
  ctx.fillStyle = live ? "#ffd76a" : "#33301f";
  ctx.fillText(t, bx + 6, by + 12);
}

/* ---------------- Fury 局長周圍走 check 場 ---------------- */
const BOSS_LINES = ["做緊咩呀，英雄？", "進度如何？", "唔錯，繼續。", "記得交嘢俾我睇。",
                     "我隻眼一直睇住你哋。", "幾好幾好，keep it up。",
                     "Avengers 唔會 hea 做㗎。", "地球嘅命運就靠呢份 report。"];
function ensureBossAnim() {
  if (!anim.boss) {
    const r = ROOMS.boss;
    anim.boss = { x: r.x + 160, y: r.y + 96, tx: r.x + 160, ty: r.y + 96,
                  frame: 0, state: "desk", timer: Date.now() / 1000 + 8 + Math.random() * 12, line: "" };
  }
  return anim.boss;
}
function stepBoss(dt) {
  const st = ensureBossAnim();
  const now = Date.now() / 1000;
  if (st.state === "desk" && now > st.timer) {
    const ids = Object.keys(ROOMS).filter(id => id !== "boss");
    const target = ids[Math.floor(Math.random() * ids.length)];
    const r = ROOMS[target];
    const p = pickFreePoint(() => ({
      x: r.x + 40 + Math.random() * (r.w - 80),
      y: r.y + WALL_H + 30 + Math.random() * (r.h - WALL_H - 50)
    }));
    st.tx = p.x; st.ty = p.y;
    st.state = "toRoom";
  } else if (st.state === "checking" && now > st.timer) {
    const r = ROOMS.boss;
    st.tx = r.x + 160; st.ty = r.y + 96;
    st.state = "toDesk";
    st.line = "";
  }
  const dx = st.tx - st.x, dy = st.ty - st.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 1.5 && (st.state === "toRoom" || st.state === "toDesk")) {
    moveWithCollision(st, dx / dist * 38 * dt, dy / dist * 38 * dt);
    st.frame = Math.floor(Date.now() / 170);
  } else {
    st.frame = 0;
    if (st.state === "toRoom") {
      st.state = "checking";
      st.line = BOSS_LINES[Math.floor(Math.random() * BOSS_LINES.length)];
      st.timer = now + 4 + Math.random() * 4;
    } else if (st.state === "toDesk") {
      st.state = "desk";
      st.timer = now + 10 + Math.random() * 14;
    }
  }
  return st;
}

/* ---------------- 寵物：貓、狗、龜周圍隨意行 ---------------- */
const ANIMALS = [
  { id: "cat", kind: "cat", speed: 42 },
  { id: "dog", kind: "dog", speed: 56 },
  { id: "turtle", kind: "turtle", speed: 15 }
];
const animalAnim = {};
function ensureAnimalAnim(a) {
  if (!animalAnim[a.id]) {
    const x = 60 + Math.random() * (W - 120), y = 60 + Math.random() * (H - 100);
    animalAnim[a.id] = { x, y, tx: x, ty: y, next: 0, frame: 0, dir: 1 };
  }
  return animalAnim[a.id];
}
function stepAnimal(a, dt) {
  const st = ensureAnimalAnim(a);
  const now = Date.now() / 1000;
  if (now > st.next) {
    st.next = now + 2 + Math.random() * 5;
    const p = pickFreePoint(() => ({
      x: 20 + Math.random() * (W - 40),
      y: 34 + Math.random() * (H - 48)
    }));
    st.tx = p.x; st.ty = p.y;
  }
  const dx = st.tx - st.x, dy = st.ty - st.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 1.5) {
    if (Math.abs(dx) > 1) st.dir = dx < 0 ? -1 : 1; // 面向真正行緊嘅方向，唔好倒後行
    moveWithCollision(st, dx / dist * a.speed * dt, dy / dist * a.speed * dt);
    st.frame += dt * (a.kind === "turtle" ? 3 : 8);
  } else {
    st.frame = 0;
  }
  return st;
}
function drawAnimal(kind, x, y, frame, dir) {
  x = Math.round(x); y = Math.round(y);
  const bob = Math.round(Math.sin(frame * 1.3));
  ctx.save();
  ctx.translate(x, y);
  if (dir < 0) ctx.scale(-1, 1); // 向左行就鏡射，唔好成隻倒後行
  ctx.fillStyle = "rgba(0,0,0,.25)";
  ctx.fillRect(-5, 7, 10, 2);
  if (kind === "cat") {
    ctx.fillStyle = "#e8935f";
    ctx.fillRect(-5, -2 + bob, 10, 7);
    ctx.fillStyle = "#f7c9a3";
    ctx.fillRect(-2, 1 + bob, 5, 3);
    ctx.fillStyle = "#e8935f";
    ctx.fillRect(3, -4 + bob, 4, 3);
    ctx.fillRect(3, -6 + bob, 2, 2);
    ctx.fillRect(6, -6 + bob, 2, 2);
    ctx.fillStyle = "#222";
    ctx.fillRect(4, -3 + bob, 1, 1);
    ctx.fillRect(6, -3 + bob, 1, 1);
    const tailWag = Math.sin(frame * 0.8) * 2;
    ctx.fillStyle = "#e8935f";
    ctx.fillRect(-8, -4 + bob + tailWag, 3, 2);
  } else if (kind === "dog") {
    ctx.fillStyle = "#c9915a";
    ctx.fillRect(-5, -2 + bob, 11, 7);
    ctx.fillStyle = "#e0b385";
    ctx.fillRect(-2, 1 + bob, 5, 3);
    ctx.fillStyle = "#c9915a";
    ctx.fillRect(4, -4 + bob, 5, 4);
    ctx.fillStyle = "#7a5230";
    ctx.fillRect(3, -4 + bob, 2, 4);
    ctx.fillStyle = "#222";
    ctx.fillRect(6, -3 + bob, 1, 1);
    ctx.fillRect(8, -3 + bob, 1, 1);
    const tailWag = Math.sin(frame * 1.5) * 2;
    ctx.fillStyle = "#c9915a";
    ctx.fillRect(-8, -3 + bob + tailWag, 3, 2);
  } else {
    ctx.fillStyle = "#3f8f52";
    ctx.fillRect(-5, -1, 10, 6);
    ctx.fillStyle = "#59b06c";
    ctx.fillRect(-3, -1, 6, 2);
    ctx.fillStyle = "#7fc98f";
    ctx.fillRect(-3, 0, 2, 2);
    ctx.fillRect(1, 0, 2, 2);
    ctx.fillStyle = "#4f9d63";
    ctx.fillRect(4, 1, 3, 3);
    ctx.fillStyle = "#222";
    ctx.fillRect(6, 2, 1, 1);
    ctx.fillStyle = "#4f9d63";
    ctx.fillRect(-5, 4, 2, 2);
    ctx.fillRect(2, 4, 2, 2);
  }
  ctx.restore();
}

/* ---------------- 自主小世界：得閒用 office 嘅嘢＋圍埋傾偈 ---------------- */
const ACTIVITIES = [
  { emoji: "☕", sit: false, spot: () => ({ x: ROOMS.pantry.x + 90, y: ROOMS.pantry.y + 106 }),
    lines: ["呢啲咖啡……有家嘅味道。", "再嚟一杯就返去開工。", "邊個校過部咖啡機？正咗喎。"] },
  { emoji: "🥤", sit: false, spot: () => ({ x: ROOMS.pantry.x + 58, y: ROOMS.pantry.y + 62 }),
    lines: ["嘟——又售罄？！", "汽水機係基地嘅靈魂。", "呢罐留畀夜班嗰位。"] },
  { emoji: "🛋️", sit: true, spot: () => ({ x: ROOMS.lounge.x + 150, y: ROOMS.lounge.y + 128 }),
    lines: ["唞五分鐘先……", "張梳化係全基地最偉大嘅發明。", "唔好同局長講我喺度。"] },
  { emoji: "🕹️", sit: false, spot: () => ({ x: ROOMS.game.x + 78, y: ROOMS.game.y + 82 }),
    lines: ["個頭盔……頭先係咪眨咗眼？", "Stark 嘅玩具真係多。", "高分榜遲早有我個名。"] },
  { emoji: "🌱", sit: false, spot: () => {
      const ids = Object.keys(ROOMS).filter(i => i !== "boss");
      const r = ROOMS[ids[Math.floor(Math.random() * ids.length)]];
      return { x: r.x + r.w - 32, y: r.y + r.h - 24 };
    },
    lines: ["飲啖水啦，快高長大。", "呢盆嘢好似大咗喎。", "植物係最好嘅同事，唔駁嘴。"] },
  { emoji: "🌤️", sit: false, spot: () => {
      const ids = Object.keys(ROOMS).filter(i => ROOMS[i].deco !== "boss");
      const r = ROOMS[ids[Math.floor(Math.random() * ids.length)]];
      return { x: r.x + r.w - 44, y: r.y + WALL_H + 28 };
    },
    lines: ["出面天氣幾好喎。", "諗緊啲嘢，唔好搞我住。", "望下天，唞返啖氣。"] },
  { emoji: "🐾", sit: false, spot: () => {
      const k = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
      const ast = animalAnim[k.id];
      return ast ? { x: ast.x + 6, y: ast.y + 6 } : null;
    },
    lines: ["咩名呀你？乖～", "辦公室有寵物真係救命。", "隻龜行得慢，但係好治癒。"] }
];

/* ---------------- Signature 招式：每個英雄有自己嘅絕活 ---------------- */
function randRoomPoint() {
  const ids = Object.keys(ROOMS).filter(i => i !== "boss");
  const r = ROOMS[ids[Math.floor(Math.random() * ids.length)]];
  return { x: r.x + 24 + Math.random() * (r.w - 48),
           y: r.y + WALL_H + 26 + Math.random() * (r.h - WALL_H - 50) };
}

function roomAt(x, y) {
  for (const r of Object.values(ROOMS)) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
  }
  return null;
}

const SIG_LINES = {
  rage: ["凍靜……凍靜……啊啊啊！！", "邊個掂過我張枱？！", "HULK 唔係嬲，HULK 係超嬲！！"],
  mini: ["咪踩到我呀！！", "從量子領域問候大家。", "細，但係好使好用！"],
  fly:  ["飛下醒下腦。", "JARVIS，巡樓模式。", "上面睇落你哋好似薯仔。"]
};

function startSig(a, st, now) {
  const id = a.id;
  if (id === "wai") {
    const p = pickFreePoint(() => ({ x: 40 + Math.random() * (W - 80),
                                     y: 46 + Math.random() * (H - 80) }));
    st.sig = { kind: "fly", until: now + 5.5, speed: 115, said: false };
    st.tx = p.x; st.ty = p.y;
  } else if (id === "zou") {
    st.sig = { kind: "shield", until: now + 1.8, t0: now, ang: Math.random() * Math.PI * 2 };
  } else if (id === "aga") {
    st.sig = { kind: "rage", until: now + 3.2, said: false };
  } else if (id === "mok" || id === "prof") {
    const p = pickFreePoint(randRoomPoint);
    st.sig = { kind: id === "mok" ? "tp" : "portal", until: now + 1.5, t0: now,
               from: { x: st.x, y: st.y } };
    st.x = p.x; st.y = p.y; st.tx = p.x; st.ty = p.y;
  } else if (id === "sasa") {
    st.sig = { kind: "web", until: now + 2.6, t0: now };
  } else if (id === "thor") {
    st.sig = { kind: "bolt", until: now + 1.2, t0: now };
  } else if (id === "widow") {
    const ang = Math.random() * Math.PI * 2;
    const p = pickFreePoint(() => ({ x: st.x + Math.cos(ang) * 60,
                                     y: st.y + Math.sin(ang) * 45 }), 4);
    st.sig = { kind: "dash", until: now + 1.0, speed: 150 };
    st.tx = Math.min(Math.max(p.x, 20), W - 20);
    st.ty = Math.min(Math.max(p.y, 40), H - 24);
  } else if (id === "bong") {
    st.sig = { kind: "mini", until: now + 3.2, said: false };
  } else if (id === "wanda") {
    st.sig = { kind: "float", until: now + 3.4, t0: now };
  } else {
    return false;
  }
  st.activity = null;
  st.next = st.sig.until + 1.5;
  return true;
}

/* signature 特效層（畫喺人物之後） */
function drawSigFx(a, st, sig, nowS) {
  const now = Date.now();
  if (sig.kind === "fly") {
    // 腳底 repulsor 藍焰
    const fy = st.y + 15;
    ctx.fillStyle = "rgba(126,224,255," + (0.6 + 0.3 * Math.sin(now / 60)) + ")";
    ctx.fillRect(st.x - 4, fy, 2, 4 + (now % 120 > 60 ? 2 : 0));
    ctx.fillRect(st.x + 2, fy, 2, 4 + (now % 120 > 60 ? 0 : 2));
    ctx.fillStyle = "rgba(255,190,90,.5)";
    ctx.fillRect(st.x - 3, fy + 4, 1, 3);
    ctx.fillRect(st.x + 3, fy + 4, 1, 3);
  } else if (sig.kind === "shield") {
    // 盾牌飛出去再返嚟
    const p = Math.min(1, (nowS - sig.t0) / 1.8);
    const d = (p < 0.5 ? p * 2 : (1 - p) * 2) * 55;
    const sx = st.x + Math.cos(sig.ang) * d;
    const sy = st.y - 2 + Math.sin(sig.ang) * d * 0.55;
    ctx.fillStyle = "#c0392b";
    ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f0ece0";
    ctx.beginPath(); ctx.arc(sx, sy, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c0392b";
    ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2f5bb7";
    ctx.beginPath(); ctx.arc(sx, sy, 1, 0, Math.PI * 2); ctx.fill();
  } else if (sig.kind === "rage") {
    ctx.font = "11px sans-serif";
    ctx.fillText("💢", st.x + 10, st.y - 24);
  } else if (sig.kind === "tp" || sig.kind === "portal") {
    const p = Math.min(1, (nowS - sig.t0) / 1.5);
    const col = sig.kind === "tp" ? "88,224,122" : "255,179,71";
    for (const pt of [sig.from, { x: st.x, y: st.y }]) {
      if (sig.kind === "portal") {
        ctx.strokeStyle = "rgba(" + col + "," + (1 - p) + ")";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pt.x, pt.y + 2, 13, 0, Math.PI * 2); ctx.stroke();
      }
      for (let i = 0; i < 6; i++) {
        const ang = i * 1.05 + nowS * 4;
        const rr = 6 + 8 * (1 - p);
        ctx.fillStyle = "rgba(" + col + "," + (0.8 * (1 - p)) + ")";
        ctx.fillRect(pt.x + Math.cos(ang) * rr, pt.y + Math.sin(ang) * rr * 0.7, 2, 2);
      }
    }
  } else if (sig.kind === "web") {
    // 蜘蛛絲吊上天花
    const r = roomAt(st.x, st.y);
    const ay = r ? r.y + WALL_H : 30;
    const lift = Math.max(0, Math.sin((nowS - sig.t0) / 2.6 * Math.PI)) * 13;
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(st.x + 10, ay);
    ctx.lineTo(st.x + 4, st.y - lift - 6);
    ctx.stroke();
  } else if (sig.kind === "bolt") {
    const p = (nowS - sig.t0) / 1.2;
    if (p < 0.6) {
      ctx.strokeStyle = "rgba(255,235,130," + (1 - p) + ")";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(st.x + 8, st.y - 46);
      ctx.lineTo(st.x + 1, st.y - 34);
      ctx.lineTo(st.x + 7, st.y - 28);
      ctx.lineTo(st.x - 8, st.y - 12);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,230," + (0.35 * (1 - p)) + ")";
      ctx.beginPath(); ctx.arc(st.x, st.y - 2, 16, 0, Math.PI * 2); ctx.fill();
    }
  } else if (sig.kind === "dash") {
    // 疾走殘影
    const dx = st.tx - st.x, dy = st.ty - st.y;
    const dd = Math.hypot(dx, dy) || 1;
    for (let i = 1; i <= 3; i++) {
      ctx.fillStyle = "rgba(35,35,43," + (0.28 - i * 0.07) + ")";
      ctx.fillRect(st.x - dx / dd * i * 7 - 4, st.y - dy / dd * i * 7 - 8, 8, 22);
    }
  } else if (sig.kind === "float") {
    const p = 0.5 + 0.5 * Math.sin(nowS * 3);
    ctx.fillStyle = "rgba(255,60,90," + (0.10 + 0.10 * p) + ")";
    ctx.beginPath(); ctx.arc(st.x, st.y + 2, 14, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const ang = nowS * 2.5 + i * 2.1;
      ctx.fillStyle = "rgba(255,90,120,.7)";
      ctx.fillRect(st.x + Math.cos(ang) * 13, st.y + 2 + Math.sin(ang) * 8, 2, 2);
    }
  }
  // 招式對白（每次最多一句，solo 現場戲）
  if (sig.said === false && SIG_LINES[sig.kind]) {
    sig.said = true;
    if (Math.random() < 0.6) {
      const pool = SIG_LINES[sig.kind];
      bubbles[a.id] = { text: pool[Math.floor(Math.random() * pool.length)],
                        until: nowS + 5, solo: true };
    }
  }
}

/* 蟻俠縮細版 */
function drawMiniAnt(x, y, name) {
  x = Math.round(x); y = Math.round(y);
  ctx.fillStyle = "rgba(60,35,15,.3)";
  ctx.fillRect(x - 3, y + 16, 6, 2);
  ctx.fillStyle = "#b23a48";
  ctx.fillRect(x - 2, y + 10, 4, 5);
  ctx.fillStyle = "#b8bcc8";
  ctx.fillRect(x - 2, y + 7, 4, 3);
  ctx.fillRect(x - 3, y + 5, 1, 2);
  ctx.fillRect(x + 2, y + 5, 1, 2);
  ctx.font = "bold 10px 'Microsoft JhengHei'";
  const tw = ctx.measureText(name).width + 8;
  ctx.fillStyle = "rgba(35,22,10,.85)";
  ctx.fillRect(x - tw / 2, y - 10, tw, 13);
  ctx.fillStyle = "#ffe9b0";
  ctx.fillText(name, x - tw / 2 + 4, y);
}

/* 公頻最近嘅對話：邊班人講緊嘢，就叫佢哋圍埋一齊 */
const CONVO = { ids: new Set(), order: [], anchor: null, until: 0 };

function updateConvo(stt) {
  const now = Date.now() / 1000;
  const msgs = stt.chat.filter(m => m.channel === "public" && m.from !== "boss");
  const last = msgs[msgs.length - 1];
  if (!last || now - last.ts > 30) { CONVO.until = 0; return; }
  const order = [];
  let ts = last.ts;
  for (let i = msgs.length - 1; i >= 0 && ts - msgs[i].ts < 25; i--) {
    if (!order.includes(msgs[i].from)) order.push(msgs[i].from);
    ts = msgs[i].ts;
  }
  if (order.length < 2) { CONVO.until = 0; return; }
  CONVO.order = order.reverse();
  CONVO.ids = new Set(CONVO.order);
  CONVO.anchor = CONVO.order[0];
  CONVO.until = now + 14;
}

function inConvo(id) {
  return CONVO.until > Date.now() / 1000 && CONVO.ids.has(id);
}

function ensureAnim(a) {
  if (!anim[a.id]) {
    const r = ROOMS[a.room] || ROOMS.lounge;
    anim[a.id] = { x: r.x + r.w / 2, y: r.y + r.h / 2, tx: r.x + r.w / 2,
                   ty: r.y + r.h / 2, next: 0, frame: 0, wanderRoom: a.room };
  }
  return anim[a.id];
}

function stepAgent(a, dt) {
  const st = ensureAnim(a);
  const now = Date.now() / 1000;
  const rawAtDesk = a.status === "working" || !!a.live;
  // 直播 bubble 喺工具事件之間會短暫熄咗，加返寬限期先唔會做緊嘢都彈起身周圍走
  if (rawAtDesk) st.deskUntil = now + 6;
  const atDesk = rawAtDesk || (st.deskUntil && now < st.deskUntil);
  if (atDesk) {
    st.activity = null;
    st.sig = null;
    const r = ROOMS[a.room];
    const d = deskPos(r, a.desk === 2 ? 2 : 1);
    st.tx = d.x + 23; st.ty = d.y + 24;
    st.wanderRoom = a.room;
  } else if (st.sig && now < st.sig.until) {
    // signature 招式進行中：fly／dash 繼續衝，其他企定演嘢
    if (st.sig.kind !== "fly" && st.sig.kind !== "dash") {
      st.tx = st.x; st.ty = st.y;
    }
  } else if (inConvo(a.id)) {
    // 講緊嘢：行埋去圍住第一個開口嗰位傾
    st.activity = null;
    st.sig = null;
    if (a.id === CONVO.anchor) {
      st.tx = st.x; st.ty = st.y;
    } else {
      const an = anim[CONVO.anchor];
      if (an) {
        const i = Math.max(0, CONVO.order.indexOf(a.id));
        const ang = i * 2.4 + 0.7;
        st.tx = an.x + Math.cos(ang) * 20;
        st.ty = an.y + Math.sin(ang) * 15;
      }
    }
  } else if (st.activity && now < st.activity.until) {
    // 做緊自己嘢（斟咖啡／瞓梳化／摸貓……），企定喺 spot
  } else if (now > st.next) {
    st.activity = null;
    st.sig = null;
    st.next = now + 3 + Math.random() * 6;
    const roll = Math.random();
    if (roll < 0.09 && startSig(a, st, now)) {
      // signature 開波，target／時長喺 startSig 入面set咗
    } else if (roll < 0.34) {
      // 自主小世界：搵樣嘢做
      const act = ACTIVITIES[Math.floor(Math.random() * ACTIVITIES.length)];
      const p0 = act.spot();
      if (p0) {
        const p = pickFreePoint(() => ({
          x: p0.x + (Math.random() * 10 - 5), y: p0.y + (Math.random() * 8 - 4)
        }), 4);
        st.activity = { emoji: act.emoji, sit: !!act.sit,
                        until: now + 12 + Math.random() * 10,
                        line: act.lines[Math.floor(Math.random() * act.lines.length)],
                        said: false };
        st.next = st.activity.until;
        st.tx = p.x; st.ty = p.y;
      }
    }
    if (!st.activity && !st.sig) {
      if (roll < 0.44) {
        st.wanderRoom = Math.random() < 0.5 ? "pantry" : "lounge";
      } else if (roll < 0.6) {
        // 隔籬部門串門，等成間office都活躍返
        const ids = Object.keys(ROOMS).filter(id => id !== "boss" && id !== a.room);
        st.wanderRoom = ids[Math.floor(Math.random() * ids.length)];
      } else if (roll < 0.85) {
        st.wanderRoom = a.room;
      }
      const r = ROOMS[st.wanderRoom];
      const p = pickFreePoint(() => ({
        x: r.x + 24 + Math.random() * (r.w - 48),
        y: r.y + WALL_H + 26 + Math.random() * (r.h - WALL_H - 50)
      }));
      st.tx = p.x; st.ty = p.y;
    }
  }
  const dx = st.tx - st.x, dy = st.ty - st.y;
  const dist = Math.hypot(dx, dy);
  const sigOn = st.sig && now < st.sig.until;
  const spd = sigOn && st.sig.speed ? st.sig.speed : 34;
  if (dist > 1.5) {
    if (sigOn && st.sig.kind === "fly") {
      // 飛行：直線越過障礙物
      st.x += dx / dist * spd * dt;
      st.y += dy / dist * spd * dt;
    } else {
      moveWithCollision(st, dx / dist * spd * dt, dy / dist * spd * dt);
    }
    st.frame = Math.floor(Date.now() / 170);
    st.arrived = false;
  } else {
    st.frame = 0;
    st.arrived = true;
    // 飛完着陸：如果落咗喺傢俬上面，推返出去
    if (sigOn && st.sig.kind === "fly") {
      const p = resolveObstacle(st.x, st.y, 3);
      st.x = p.x; st.y = p.y;
      st.sig.until = Math.min(st.sig.until, now + 0.3);
    }
  }
  return st;
}

let lastT = Date.now();
function frame() {
  const now = Date.now();
  const dt = Math.min((now - lastT) / 1000, .1);
  lastT = now;
  drawMap();
  if (SNAP) {
    const bst = stepBoss(dt);
    const bossAtDesk = bst.state === "desk";
    drawPerson(bst.x, bst.y, "boss", bst.frame, "Fury局長",
               { boss: true, sit: bossAtDesk, typing: false });
    if (bst.state === "checking" && bst.line) {
      drawBubble(bst.x, bst.y, bst.line, false);
    }
    for (const a of ANIMALS) {
      const ast = stepAnimal(a, dt);
      drawAnimal(a.kind, ast.x, ast.y, ast.frame, ast.dir);
    }
    const sorted = [...SNAP.agents].map(a => ({ a, st: stepAgent(a, dt) }))
      .sort((p, q) => p.st.y - q.st.y);
    // 傾偈要有人喺附近先似樣，唔好自言自語：起晒所有人（連老闆）而家嘅位置，等下面做鄰近判斷
    const positions = sorted.map(p => ({ id: p.a.id, x: p.st.x, y: p.st.y }));
    positions.push({ id: "boss", x: bst.x, y: bst.y });
    const CHAT_RANGE = 90;
    const nearAnyone = (id, x, y) => positions.some(p =>
      p.id !== id && Math.hypot(p.x - x, p.y - y) < CHAT_RANGE);
    for (const { a, st } of sorted) {
      // 一定要真係行返到自己張枱先算「開工」，未返到位淨係行緊路，唔好一齊show住個icon
      const atDesk = (a.status === "working" || a.live) && st.arrived;
      const nowS = now / 1000;
      const act = (!atDesk && st.activity && nowS < st.activity.until && st.arrived)
        ? st.activity : null;
      const sig = (!atDesk && st.sig && nowS < st.sig.until) ? st.sig : null;
      let lift = 0, jx = 0;
      if (sig) {
        if (sig.kind === "fly") lift = 9 + Math.sin(now / 180) * 2;
        else if (sig.kind === "float") lift = 6 + Math.sin(now / 300) * 2;
        else if (sig.kind === "web") lift = Math.max(0, Math.sin((nowS - sig.t0) / 2.6 * Math.PI)) * 13;
        else if (sig.kind === "rage") jx = (now % 90 < 45) ? -1 : 1;
      }
      if (sig && sig.kind === "mini") {
        drawMiniAnt(st.x, st.y, a.name);
      } else {
        drawPerson(st.x + jx, st.y - lift, a.id, st.frame, a.name,
                   { sit: atDesk || (act && act.sit), typing: atDesk,
                     hair: a.hair, shirt: a.shirt,
                     noShield: sig && sig.kind === "shield",
                     rage: sig && sig.kind === "rage" });
      }
      if (sig) drawSigFx(a, st, sig, nowS);
      if (atDesk) {
        ctx.font = "11px sans-serif";
        ctx.fillText(a.status === "working" ? "💻" : "📡", st.x + 11, st.y - 24);
      } else if (act) {
        ctx.font = "11px sans-serif";
        ctx.fillText(act.emoji, st.x + 11, st.y - 24);
        // 做嘢做到一半自言自語一句（唔入公頻，純現場戲；每次活動最多一句）
        if (!act.said) {
          act.said = true;
          if (Math.random() < 0.7) {
            bubbles[a.id] = { text: act.line, until: nowS + 6, solo: true };
          }
        }
      }
      const b = bubbles[a.id];
      if (a.live && st.arrived) {
        drawBubble(st.x, st.y, a.live, true);
      } else if (b && nowS < b.until &&
                 (b.solo || inConvo(a.id) || nearAnyone(a.id, st.x, st.y))) {
        drawBubble(st.x, st.y, b.text, false);
      }
    }
    // 基地浮塵（暖金＋arc-reactor 藍粒子）
    const tt = now / 1000;
    for (let i = 0; i < 12; i++) {
      const px = (i * 173 + tt * (4 + i % 5)) % W;
      const py = 30 + ((i * 97 + tt * (2 + i % 3)) % (H - 40));
      ctx.fillStyle = i % 3 === 0 ? "rgba(126,224,255,.22)" :
                      (i % 3 === 1 ? "rgba(255,230,160,.25)" : "rgba(255,255,255,.16)");
      ctx.fillRect(px, py, 2, 2);
    }
    // 夜晚濾鏡（收工時間先微微變暗）＋暖色 vignette
    const h = new Date().getHours();
    if (h >= 19 || h < 7) {
      ctx.fillStyle = "rgba(30,20,60,.16)";
      ctx.fillRect(0, 0, W, H);
    }
    const g = ctx.createRadialGradient(W / 2, H / 2, H * .55, W / 2, H / 2, H * 1.1);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(50,28,8,.32)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  requestAnimationFrame(frame);
}

/* ---------------- 輸入 ---------------- */
function bindUI() {
  const input = document.getElementById("chatInput");
  const send = async () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    try { await api("/api/chat", { text }); } catch (e) { toast(e.message); }
  };
  document.getElementById("btnChat").onclick = send;
  input.addEventListener("keydown", e => { if (e.key === "Enter") send(); });

  const mask = document.getElementById("modalMask");
  document.getElementById("btnTask").onclick = () => {
    fillAgentSelect();
    document.getElementById("modalErr").textContent = "";
    mask.classList.add("show");
    document.getElementById("taskDesc").focus();
  };
  document.getElementById("btnCancel").onclick = () => mask.classList.remove("show");
  mask.addEventListener("click", e => { if (e.target === mask) mask.classList.remove("show"); });

  document.getElementById("btnSubmit").onclick = async () => {
    const desc = document.getElementById("taskDesc").value.trim();
    const agent = document.getElementById("taskAgent").value;
    const attachment = document.getElementById("taskFile").value.trim();
    const workdir = document.getElementById("taskDir").value.trim();
    const err = document.getElementById("modalErr");
    if (!desc) { err.textContent = "任務描述唔可以留空"; return; }
    try {
      await api("/api/task", { desc, agent, attachment, workdir });
      document.getElementById("taskDesc").value = "";
      document.getElementById("taskFile").value = "";
      document.getElementById("taskDir").value = "";
      mask.classList.remove("show");
      toast("已開卡，組長安排緊 📋");
    } catch (e) { err.textContent = e.message; }
  };

  document.getElementById("doneBar").onclick = () => {
    showDone = !showDone;
    if (SNAP) updateBoard(SNAP);
  };
}

function fillAgentSelect() {
  const sel = document.getElementById("taskAgent");
  if (sel.dataset.built || !SNAP) return;
  sel.dataset.built = "1";
  let html = '<option value="auto">🎲 組長話事（自動分配）</option>';
  for (const a of SNAP.agents) {
    if (a.id === "zou") continue;
    html += '<option value="' + a.id + '">' + a.name + "（" + a.role + "）</option>";
  }
  sel.innerHTML = html;
}

bindUI();
poll();
requestAnimationFrame(frame);
