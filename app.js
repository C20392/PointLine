const REGION_META = [
  { id: "TW", name: "台灣", file: "./data/tw.json", summary: "台灣捷運路線區間模擬（第一版）" }
];

const FALLBACK_DATA = {
  TW: {
    region: "TW",
    name: "台灣",
    lines: [
      {
        id: "bl",
        name: "板南線",
        stations: [
          "頂埔", "永寧", "土城", "海山", "亞東醫院", "府中", "板橋", "新埔",
          "江子翠", "龍山寺", "西門", "台北車站", "善導寺", "忠孝新生", "忠孝復興",
          "忠孝敦化", "國父紀念館", "市政府", "永春", "後山埤", "昆陽", "南港", "南港展覽館"
        ]
      },
      {
        id: "r",
        name: "淡水信義線",
        stations: [
          "淡水", "紅樹林", "竹圍", "關渡", "忠義", "復興崗", "北投", "奇岩",
          "唭哩岸", "石牌", "明德", "芝山", "士林", "劍潭", "圓山", "民權西路",
          "雙連", "中山", "台北車站", "台大醫院", "中正紀念堂", "東門", "大安森林公園",
          "大安", "信義安和", "台北101/世貿", "象山"
        ]
      }
    ]
  }
};

const STORAGE_KEY = "pointline_tw_state_v1";

const state = {
  view: "home",
  regionId: "TW",
  lineId: "",
  filterText: "",
  origin: "",
  destination: "",
  regionCache: {},
  tripQueue: [],
  currentIdx: 0,
  timerId: null
};

const els = {
  menuBtn: document.getElementById("menuBtn"),
  navDrawer: document.getElementById("navDrawer"),
  viewHome: document.getElementById("viewHome"),
  viewSim: document.getElementById("viewSim"),
  viewExpand: document.getElementById("viewExpand"),
  regionGrid: document.getElementById("regionGrid"),
  simRegionTitle: document.getElementById("simRegionTitle"),
  backHomeBtn: document.getElementById("backHomeBtn"),
  regionSelect: document.getElementById("regionSelect"),
  lineSelect: document.getElementById("lineSelect"),
  stationFilter: document.getElementById("stationFilter"),
  originSelect: document.getElementById("originSelect"),
  destSelect: document.getElementById("destSelect"),
  loadTripBtn: document.getElementById("loadTripBtn"),
  toggleRunBtn: document.getElementById("toggleRunBtn"),
  stepBtn: document.getElementById("stepBtn"),
  resetBtn: document.getElementById("resetBtn"),
  statusText: document.getElementById("statusText"),
  progressText: document.getElementById("progressText"),
  trackViewport: document.getElementById("trackViewport"),
  logBox: document.getElementById("logBox")
};

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        regionId: state.regionId,
        lineId: state.lineId,
        origin: state.origin,
        destination: state.destination
      })
    );
  } catch (_) {}
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.regionId && REGION_META.some((r) => r.id === saved.regionId)) {
      state.regionId = saved.regionId;
    }
    if (saved.lineId) state.lineId = saved.lineId;
    if (saved.origin) state.origin = saved.origin;
    if (saved.destination) state.destination = saved.destination;
  } catch (_) {}
}

function appendLog(msg) {
  const time = new Date().toLocaleTimeString("zh-TW", { hour12: false });
  const line = document.createElement("div");
  line.textContent = `[${time}] ${msg}`;
  els.logBox.prepend(line);
}

function stopTimer() {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
  els.toggleRunBtn.textContent = "開始行車";
}

function switchView(view) {
  state.view = view;
  els.viewHome.classList.toggle("active", view === "home");
  els.viewSim.classList.toggle("active", view === "sim");
  els.viewExpand.classList.toggle("active", view === "expand");

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
}

async function fetchRegionData(regionId) {
  if (state.regionCache[regionId]) return state.regionCache[regionId];
  const meta = REGION_META.find((r) => r.id === regionId) || REGION_META[0];
  try {
    const res = await fetch(meta.file);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const json = await res.json();
    state.regionCache[regionId] = json;
    return json;
  } catch (_) {
    const fallback = FALLBACK_DATA[regionId] || FALLBACK_DATA.TW;
    state.regionCache[regionId] = fallback;
    return fallback;
  }
}

function renderRegionCards() {
  els.regionGrid.innerHTML = REGION_META.map(
    (r) => `
      <article class="card">
        <h3>${r.name}（${r.id}）</h3>
        <p>${r.summary}</p>
        <button class="btn-primary" type="button" data-open-region="${r.id}">進入${r.name}面板</button>
      </article>
    `
  ).join("");

  els.regionGrid.querySelectorAll("[data-open-region]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.regionId = btn.dataset.openRegion;
      stopTimer();
      clearTrip();
      await populateRegionAndLines();
      switchView("sim");
      saveState();
    });
  });
}

function getCurrentLine(regionData) {
  if (!regionData || !regionData.lines.length) return null;
  return regionData.lines.find((l) => l.id === state.lineId) || regionData.lines[0];
}

function populateStationSelects(stations) {
  const kw = state.filterText.trim().toLowerCase();
  const filtered = kw ? stations.filter((s) => s.toLowerCase().includes(kw)) : stations;
  const list = filtered.length ? filtered : stations;

  els.originSelect.innerHTML = list.map((s) => `<option value="${s}">${s}</option>`).join("");
  state.origin = list.includes(state.origin) ? state.origin : (list[0] || "");
  els.originSelect.value = state.origin;

  const destCandidates = stations.filter((s) => s !== state.origin);
  const filteredDest = kw
    ? destCandidates.filter((s) => s.toLowerCase().includes(kw))
    : destCandidates;
  const destList = filteredDest.length ? filteredDest : destCandidates;

  els.destSelect.innerHTML = destList.map((s) => `<option value="${s}">${s}</option>`).join("");
  state.destination = destList.includes(state.destination)
    ? state.destination
    : (destList[0] || "");
  els.destSelect.value = state.destination;
}

async function populateRegionAndLines() {
  const regionData = await fetchRegionData(state.regionId);
  els.simRegionTitle.textContent = `${regionData.name}（${regionData.region}）模擬面板`;

  els.regionSelect.innerHTML = REGION_META.map(
    (r) => `<option value="${r.id}" ${r.id === state.regionId ? "selected" : ""}>${r.name} (${r.id})</option>`
  ).join("");

  els.lineSelect.innerHTML = regionData.lines
    .map((l) => `<option value="${l.id}">${l.name}</option>`)
    .join("");

  const currentLine = getCurrentLine(regionData);
  if (currentLine) {
    state.lineId = currentLine.id;
    els.lineSelect.value = currentLine.id;
    populateStationSelects(currentLine.stations);
  }
}

function sliceStations(stations, origin, destination) {
  const sIdx = stations.indexOf(origin);
  const eIdx = stations.indexOf(destination);
  if (sIdx === -1 || eIdx === -1 || sIdx === eIdx) return [];
  return sIdx < eIdx
    ? stations.slice(sIdx, eIdx + 1)
    : stations.slice(eIdx, sIdx + 1).reverse();
}

function clearTrip() {
  state.tripQueue = [];
  state.currentIdx = 0;
  els.toggleRunBtn.disabled = true;
  els.stepBtn.disabled = true;
  els.progressText.textContent = "0 / 0";
  els.statusText.textContent = "請先選擇起點與終點";
  els.trackViewport.innerHTML = `<div class="empty-hint">尚未載入區間。</div>`;
}

function renderSegmentWindow() {
  const queue = state.tripQueue;
  if (!queue.length) return;

  const idx = state.currentIdx;
  const visible = [];
  for (let i = idx; i <= Math.min(idx + 1, queue.length - 1); i++) {
    visible.push({ name: queue[i], index: i, isCurrent: i === idx, isNext: i === idx + 1 });
  }

  els.trackViewport.innerHTML = "";
  visible.forEach((item) => {
    const node = document.createElement("div");
    node.className = `station-node ${item.isCurrent ? "current" : ""} ${item.isNext ? "next" : ""}`;
    const role = item.isCurrent ? "目前站" : "下一站";
    node.innerHTML = `<div style="font-size:0.78rem;color:var(--muted);">${role}</div><div>${item.name}</div>`;
    els.trackViewport.appendChild(node);
  });

  els.progressText.textContent = `${idx + 1} / ${queue.length}`;

  if (idx >= queue.length - 1) {
    stopTimer();
    els.toggleRunBtn.disabled = true;
    els.stepBtn.disabled = true;
    els.statusText.textContent = `已抵達終點：${queue[idx]}`;
  } else {
    els.statusText.textContent = `${queue[idx]} → ${queue[idx + 1]}`;
  }
}

function stepForward() {
  if (!state.tripQueue.length) return;
  if (state.currentIdx < state.tripQueue.length - 1) {
    const departed = state.tripQueue[state.currentIdx];
    state.currentIdx += 1;
    appendLog(`已清理舊站資料：${departed}；駛入 ${state.tripQueue[state.currentIdx]}`);
    renderSegmentWindow();
  }
}

async function initEvents() {
  els.menuBtn.addEventListener("click", () => {
    els.navDrawer.classList.toggle("open");
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  els.backHomeBtn.addEventListener("click", () => {
    stopTimer();
    switchView("home");
  });

  els.regionSelect.addEventListener("change", async (e) => {
    stopTimer();
    clearTrip();
    state.regionId = e.target.value;
    await populateRegionAndLines();
    saveState();
  });

  els.lineSelect.addEventListener("change", async (e) => {
    stopTimer();
    clearTrip();
    state.lineId = e.target.value;
    state.origin = "";
    state.destination = "";
    const regionData = await fetchRegionData(state.regionId);
    const line = getCurrentLine(regionData);
    if (line) populateStationSelects(line.stations);
    saveState();
  });

  els.stationFilter.addEventListener("input", async (e) => {
    state.filterText = e.target.value;
    const regionData = await fetchRegionData(state.regionId);
    const line = getCurrentLine(regionData);
    if (line) populateStationSelects(line.stations);
  });

  els.originSelect.addEventListener("change", async (e) => {
    state.origin = e.target.value;
    const regionData = await fetchRegionData(state.regionId);
    const line = getCurrentLine(regionData);
    if (line) populateStationSelects(line.stations);
    saveState();
  });

  els.destSelect.addEventListener("change", (e) => {
    state.destination = e.target.value;
    saveState();
  });

  els.loadTripBtn.addEventListener("click", async () => {
    stopTimer();
    const regionData = await fetchRegionData(state.regionId);
    const line = getCurrentLine(regionData);
    if (!line) return;

    const queue = sliceStations(line.stations, state.origin, state.destination);
    if (queue.length < 2) {
      els.statusText.textContent = "請選擇不同的起點與終點";
      return;
    }

    state.tripQueue = queue;
    state.currentIdx = 0;
    els.toggleRunBtn.disabled = false;
    els.stepBtn.disabled = false;
    appendLog(`已建立區間（${line.name}）：${queue.join(" → ")}`);
    renderSegmentWindow();
    saveState();
  });

  els.toggleRunBtn.addEventListener("click", () => {
    if (state.timerId) {
      stopTimer();
      appendLog("已暫停行車");
      return;
    }
    els.toggleRunBtn.textContent = "暫停行車";
    appendLog("開始自動行車");
    state.timerId = setInterval(() => {
      if (state.currentIdx < state.tripQueue.length - 1) {
        stepForward();
      } else {
        stopTimer();
      }
    }, 1800);
  });

  els.stepBtn.addEventListener("click", () => {
    stopTimer();
    stepForward();
  });

  els.resetBtn.addEventListener("click", () => {
    stopTimer();
    clearTrip();
    appendLog("已重設模擬面板");
  });
}

(async function boot() {
  loadSavedState();
  renderRegionCards();
  await initEvents();
  await populateRegionAndLines();
})();
