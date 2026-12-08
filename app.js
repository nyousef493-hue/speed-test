const startBtn = document.getElementById("startTestBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const speedValueEl = document.getElementById("speedValue");
const statusTextEl = document.getElementById("statusText");
const progressBarEl = document.getElementById("progressBar");
const pingValueEl = document.getElementById("pingValue");
const jitterValueEl = document.getElementById("jitterValue");
const bytesValueEl = document.getElementById("bytesValue");
const historyListEl = document.getElementById("historyList");

const STORAGE_KEY = "realSpeedTestHistoryV1";
let historyItems = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

function saveHistory(entry) {
  historyItems.unshift(entry);
  historyItems = historyItems.slice(0, 12);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(historyItems));
  renderHistory();
}

function renderHistory() {
  if (!historyItems.length) {
    historyListEl.innerHTML = `<p class="empty-msg">لا توجد قياسات محفوظة بعد — ابدأ أول قياس الآن.</p>`;
    return;
  }
  historyListEl.innerHTML = historyItems
    .map(
      (item) => `
      <div class="history-item">
        <div>
          <strong>${item.speedMbps} Mbps</strong>
          <small>${item.dateLabel}</small>
        </div>
        <div style="text-align: left;">
          <span>Ping: ${item.pingMs} ms</span>
          <small>حجم: ${item.totalMb} MB</small>
        </div>
      </div>
    `
    )
    .join("");
}

function setProgress(pct) {
  progressBarEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}

// قياس Ping و Jitter الفعلي بطلبات صغيرة مع منع الكاش
async function measureLatency(samples = 6) {
  const times = [];
  for (let i = 0; i < samples; i++) {
    const url = `https://speed.cloudflare.com/__down?bytes=1000&nocache=${Date.now()}_${i}_${Math.random()}`;
    const t0 = performance.now();
    const res = await fetch(url, { cache: "no-store" });
    await res.arrayBuffer();
    const t1 = performance.now();
    times.push(t1 - t0);
  }

  const avgPing = times.reduce((a, b) => a + b, 0) / times.length;
  let diffSum = 0;
  for (let i = 1; i < times.length; i++) {
    diffSum += Math.abs(times[i] - times[i - 1]);
  }
  const jitter = times.length > 1 ? diffSum / (times.length - 1) : 0;

  return {
    pingMs: Math.round(avgPing),
    jitterMs: Math.round(jitter)
  };
}

// قياس سرعة التحميل الفعلية بتنزيل كتل بيانات حقيقية وحساب Mbps
async function measureDownloadSpeed() {
  const chunks = [
    2_000_000,  // 2 MB
    5_000_000,  // 5 MB
    10_000_000, // 10 MB
    15_000_000  // 15 MB
  ];

  let totalBytes = 0;
  let totalSeconds = 0;
  let latestMbps = 0;

  for (let i = 0; i < chunks.length; i++) {
    const bytesToFetch = chunks[i];
    const url = `https://speed.cloudflare.com/__down?bytes=${bytesToFetch}&nocache=${Date.now()}_${i}_${Math.random()}`;

    const startTime = performance.now();
    const response = await fetch(url, { cache: "no-store" });
    const reader = response.body.getReader();

    let receivedInChunk = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      receivedInChunk += value.length;
      totalBytes += value.length;

      const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
      const instantMbps = (receivedInChunk * 8) / (elapsedSec * 1_000_000);
      speedValueEl.textContent = instantMbps.toFixed(1);
      bytesValueEl.textContent = `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    const chunkSeconds = Math.max(0.05, (performance.now() - startTime) / 1000);
    totalSeconds += chunkSeconds;
    latestMbps = (receivedInChunk * 8) / (chunkSeconds * 1_000_000);
    speedValueEl.textContent = latestMbps.toFixed(1);
    setProgress(30 + ((i + 1) / chunks.length) * 70);
  }

  const overallMbps = (totalBytes * 8) / (Math.max(0.1, totalSeconds) * 1_000_000);
  const finalSpeed = Number(overallMbps.toFixed(1));
  speedValueEl.textContent = finalSpeed.toFixed(1);

  return {
    speedMbps: finalSpeed,
    totalMb: (totalBytes / (1024 * 1024)).toFixed(1)
  };
}

async function runFullSpeedTest() {
  startBtn.disabled = true;
  speedValueEl.textContent = "0.0";
  pingValueEl.textContent = "-- ms";
  jitterValueEl.textContent = "-- ms";
  bytesValueEl.textContent = "0 MB";
  setProgress(5);

  try {
    statusTextEl.textContent = "جاري قياس زمن الاستجابة (Ping & Jitter)...";
    const latency = await measureLatency(6);
    pingValueEl.textContent = `${latency.pingMs} ms`;
    jitterValueEl.textContent = `${latency.jitterMs} ms`;
    setProgress(30);

    statusTextEl.textContent = "جاري قياس سرعة التحميل الفعلية...";
    const dl = await measureDownloadSpeed();

    setProgress(100);
    statusTextEl.textContent = `اكتمل القياس! سرعتك الفعلية تقريباً ${dl.speedMbps} Mbps`;

    saveHistory({
      speedMbps: dl.speedMbps.toFixed(1),
      pingMs: latency.pingMs,
      totalMb: dl.totalMb,
      dateLabel: new Date().toLocaleString("ar-EG")
    });
  } catch (err) {
    statusTextEl.textContent = "تعذر إتمام القياس — تأكد من الاتصال بالإنترنت أو جرّب مرة أخرى.";
  } finally {
    startBtn.disabled = false;
  }
}

clearHistoryBtn.addEventListener("click", () => {
  historyItems = [];
  localStorage.removeItem(STORAGE_KEY);
  renderHistory();
});

startBtn.addEventListener("click", runFullSpeedTest);
renderHistory();