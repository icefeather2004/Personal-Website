(function () {
  "use strict";

  // =========================================================================
  // 1. 常量与传感器定义
  //    从左到右：Bit7 (0x80) -> Bit0 (0x01)
  // =========================================================================
  const SPACING = 52; // 传感器中心间距（SVG 坐标系）
  const STAGE_CENTER_X = 480;
  const CAR_Y = 208;
  const WEIGHTS = ["-15", "-4", "-2", "0", "0", "+2", "+4", "+15"];
  const SENSOR_MULT = [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5];

  // 状态表：根据归一化偏移 offset = -dx / SPACING 精确匹配
  function getSensorState(offset) {
    if (Math.abs(offset) <= 0.35) {
      return { hex: 0x18, err: 0, text: "居中直行", tone: "green" };
    }
    if (offset >= -0.85 && offset < -0.35) {
      return { hex: 0x10, err: 0, text: "居中直行", tone: "green" };
    }
    if (offset > 0.35 && offset <= 0.85) {
      return { hex: 0x08, err: 0, text: "居中直行", tone: "green" };
    }
    if (offset >= -2.0 && offset < -0.85) {
      return { hex: 0x20, err: -2, text: "黑线微微偏左 · ← 微调左转", tone: "blue" };
    }
    if (offset >= -3.0 && offset < -2.0) {
      return { hex: 0x40, err: -4, text: "黑线偏左 · ← 左转", tone: "blue" };
    }
    if (offset < -3.0) {
      return { hex: 0x80, err: -15, text: "黑线严重偏左 · ← 左转", tone: "blue" };
    }
    if (offset > 0.85 && offset <= 2.0) {
      return { hex: 0x04, err: 2, text: "黑线微微偏右 · 微调右转 →", tone: "orange" };
    }
    if (offset > 2.0 && offset <= 3.0) {
      return { hex: 0x02, err: 4, text: "黑线偏右 · 右转 →", tone: "orange" };
    }
    return { hex: 0x01, err: 15, text: "黑线严重偏右 · 右转 →", tone: "orange" };
  }

  // 配色方案
  const TONES = {
    green: {
      color: "#10b981",
      textDark: "#047857",
      bg: "rgba(16, 185, 129, 0.12)",
      border: "rgba(16, 185, 129, 0.30)",
      stroke: "#6ee7b7",
      filter: "url(#glowGreen)"
    },
    blue: {
      color: "#2563eb",
      textDark: "#1d4ed8",
      bg: "rgba(37, 99, 235, 0.11)",
      border: "rgba(37, 99, 235, 0.28)",
      stroke: "#93c5fd",
      filter: "url(#glowBlue)"
    },
    orange: {
      color: "#ea580c",
      textDark: "#c2410c",
      bg: "rgba(234, 88, 12, 0.11)",
      border: "rgba(234, 88, 12, 0.28)",
      stroke: "#fdba74",
      filter: "url(#glowOrange)"
    }
  };

  // DOM 元素引用
  const stageWrap = document.getElementById("stageWrap");
  const stageSvg = document.getElementById("stageSvg");
  const carGroup = document.getElementById("carGroup");
  const sensorArray = document.getElementById("sensorArray");
  const errorValueEl = document.getElementById("errorValue");
  const statusPillEl = document.getElementById("statusPill");
  const hexTextEl = document.getElementById("hexText");
  const descTextEl = document.getElementById("descText");
  const rulerDotEl = document.getElementById("rulerDot");
  const rulerTicks = document.querySelectorAll(".ruler-tick");
  const playPauseBtn = document.getElementById("playPauseBtn");
  const playPauseIcon = document.getElementById("playPauseIcon");
  const playPauseText = document.getElementById("playPauseText");
  const posSlider = document.getElementById("posSlider");
  const centerBtn = document.getElementById("centerBtn");
  const laneDashL = document.getElementById("laneDashL");
  const laneDashR = document.getElementById("laneDashR");

  // =========================================================================
  // 2. 初始化 8 路传感器圆灯 SVG
  // =========================================================================
  const sensorNodes = [];
  for (let i = 0; i < 8; i++) {
    const bit = 7 - i;
    const cx = SENSOR_MULT[i] * SPACING;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");

    // 传感器正上方的固定误差权重标注
    const weightText = document.createElementNS("http://www.w3.org/2000/svg", "text");
    weightText.setAttribute("x", String(cx));
    weightText.setAttribute("y", "-122");
    weightText.setAttribute("text-anchor", "middle");
    weightText.setAttribute("font-size", "13");
    weightText.setAttribute("font-weight", "600");
    weightText.setAttribute("fill", "#64748b");
    weightText.setAttribute("class", "sensor-weight mono");
    weightText.textContent = WEIGHTS[i];

    // 圆形 LED 指示灯
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", String(cx));
    circle.setAttribute("cy", "-82");
    circle.setAttribute("r", "15");
    circle.setAttribute("fill", "#e2e8f0");
    circle.setAttribute("stroke", "#94a3b8");
    circle.setAttribute("stroke-width", "2");
    circle.setAttribute("class", "sensor-circle");

    // 圆灯中心 0 / 1 字符
    const bitText = document.createElementNS("http://www.w3.org/2000/svg", "text");
    bitText.setAttribute("x", String(cx));
    bitText.setAttribute("y", "-77");
    bitText.setAttribute("text-anchor", "middle");
    bitText.setAttribute("font-size", "14");
    bitText.setAttribute("font-weight", "800");
    bitText.setAttribute("fill", "#475569");
    bitText.setAttribute("class", "sensor-bit-text mono");
    bitText.textContent = "0";

    g.appendChild(weightText);
    g.appendChild(circle);
    g.appendChild(bitText);
    sensorArray.appendChild(g);

    sensorNodes.push({ bit, weightText, circle, bitText });
  }

  // =========================================================================
  // 3. 渲染更新函数（以归一化 offset 驱动整个舞台）
  // =========================================================================
  let currentOffset = 0;

  function render(offset, syncSlider = true) {
    currentOffset = Math.max(-3.5, Math.min(3.5, offset));
    const carDx = -currentOffset * SPACING;

    // 平移小车
    carGroup.setAttribute("transform", `translate(${STAGE_CENTER_X + carDx}, ${CAR_Y})`);

    // 计算当前传感器状态
    const state = getSensorState(currentOffset);
    const tone = TONES[state.tone];

    // 更新 8 路圆灯与权重文字
    for (const node of sensorNodes) {
      const isOn = ((state.hex >> node.bit) & 1) === 1;
      node.bitText.textContent = isOn ? "1" : "0";
      if (isOn) {
        node.circle.setAttribute("fill", tone.color);
        node.circle.setAttribute("stroke", tone.stroke);
        node.circle.setAttribute("filter", tone.filter);
        node.bitText.setAttribute("fill", "#ffffff");
        node.weightText.setAttribute("fill", tone.color);
        node.weightText.setAttribute("font-size", "16");
        node.weightText.setAttribute("font-weight", "800");
      } else {
        node.circle.setAttribute("fill", "#e2e8f0");
        node.circle.setAttribute("stroke", "#94a3b8");
        node.circle.removeAttribute("filter");
        node.bitText.setAttribute("fill", "#475569");
        node.weightText.setAttribute("fill", "#64748b");
        node.weightText.setAttribute("font-size", "13");
        node.weightText.setAttribute("font-weight", "600");
      }
    }

    // 更新超大误差数字与胶囊状态标签
    const formattedErr = state.err > 0 ? `+${state.err}` : `${state.err}`;
    errorValueEl.textContent = formattedErr;
    errorValueEl.style.color = tone.color;

    const hexStr = "0x" + state.hex.toString(16).toUpperCase().padStart(2, "0");
    const binStr = state.hex.toString(2).padStart(8, "0");
    hexTextEl.textContent = `${hexStr} (${binStr})`;
    descTextEl.textContent = state.text;

    statusPillEl.style.background = tone.bg;
    statusPillEl.style.borderColor = tone.border;
    statusPillEl.style.color = tone.textDark;

    // 更新底部刻度标尺圆点与高亮数字
    const pct = ((currentOffset + 3.5) / 7) * 100;
    rulerDotEl.style.left = `${Math.max(2, Math.min(98, pct))}%`;
    rulerDotEl.style.backgroundColor = tone.color;

    rulerTicks.forEach((tick) => {
      const tickErr = Number(tick.dataset.err);
      tick.classList.toggle("active", tickErr === state.err);
    });

    // 同步底部滑块
    if (syncSlider) {
      posSlider.value = currentOffset.toFixed(2);
    }
  }

  // =========================================================================
  // 4. 自动演示动画序列
  // =========================================================================
  const KEYFRAMES = [
    { target: 0.0, moveMs: 700, holdMs: 850 },
    { target: -0.6, moveMs: 650, holdMs: 700 },
    { target: -1.45, moveMs: 800, holdMs: 850 },
    { target: -2.5, moveMs: 800, holdMs: 850 },
    { target: -3.38, moveMs: 800, holdMs: 950 },
    { target: 0.0, moveMs: 1200, holdMs: 850 },
    { target: 0.6, moveMs: 650, holdMs: 700 },
    { target: 1.45, moveMs: 800, holdMs: 850 },
    { target: 2.5, moveMs: 800, holdMs: 850 },
    { target: 3.38, moveMs: 800, holdMs: 950 },
    { target: 0.0, moveMs: 1200, holdMs: 850 }
  ];

  let isPlaying = true;
  let kfIndex = 0;
  let phase = "hold";
  let phaseStart = performance.now();
  let startOffset = 0;

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function setPlaying(next) {
    isPlaying = next;
    playPauseIcon.textContent = isPlaying ? "⏸" : "▶";
    playPauseText.textContent = isPlaying ? "暂停" : "播放";
    laneDashL.classList.toggle("paused", !isPlaying);
    laneDashR.classList.toggle("paused", !isPlaying);
    if (isPlaying) {
      startOffset = currentOffset;
      phase = "move";
      phaseStart = performance.now();
    }
  }

  function tick(now) {
    if (isPlaying) {
      const kf = KEYFRAMES[kfIndex];
      const elapsed = now - phaseStart;

      if (phase === "move") {
        const p = Math.min(1, elapsed / kf.moveMs);
        const eased = easeInOutCubic(p);
        render(startOffset + (kf.target - startOffset) * eased);
        if (p >= 1) {
          phase = "hold";
          phaseStart = now;
        }
      } else if (elapsed >= kf.holdMs) {
        kfIndex = (kfIndex + 1) % KEYFRAMES.length;
        startOffset = currentOffset;
        phase = "move";
        phaseStart = now;
      }
    }
    requestAnimationFrame(tick);
  }

  // =========================================================================
  // 5. 交互事件：按钮、滑块、直接左右拖动小车
  // =========================================================================
  playPauseBtn.addEventListener("click", () => setPlaying(!isPlaying));

  centerBtn.addEventListener("click", () => {
    setPlaying(false);
    render(0);
  });

  posSlider.addEventListener("input", (e) => {
    setPlaying(false);
    render(parseFloat(e.target.value), false);
  });

  let dragging = false;
  let dragStartClientX = 0;
  let dragStartOffset = 0;

  function beginDrag(clientX) {
    dragging = true;
    setPlaying(false);
    dragStartClientX = clientX;
    dragStartOffset = currentOffset;
  }

  function onDrag(clientX) {
    if (!dragging) return;
    const rect = stageSvg.getBoundingClientRect();
    const svgUnitsPerPx = 960 / rect.width;
    const dxSvg = (clientX - dragStartClientX) * svgUnitsPerPx;
    render(dragStartOffset - dxSvg / SPACING);
  }

  function endDrag() {
    dragging = false;
  }

  stageWrap.addEventListener("mousedown", (e) => beginDrag(e.clientX));
  window.addEventListener("mousemove", (e) => onDrag(e.clientX));
  window.addEventListener("mouseup", endDrag);

  stageWrap.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches[0]) beginDrag(e.touches[0].clientX);
    },
    { passive: true }
  );
  window.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches[0]) onDrag(e.touches[0].clientX);
    },
    { passive: true }
  );
  window.addEventListener("touchend", endDrag);

  render(0);
  requestAnimationFrame(tick);
})();
