(function () {
  const STORAGE_KEY = "portfolio-mode";
  const FUN_VALUE = "fun";
  const PRO_VALUE = "pro";

  const body = document.body;
  const toggle = document.getElementById("mode-toggle");

  function isFunMode() {
    return body.classList.contains("fun-mode");
  }

  function resetAllProjectCards() {
    document.querySelectorAll(".project-card").forEach(function (card) {
      card.style.removeProperty("transform");
      card.style.removeProperty("--tilt-transform-dur");
    });
  }

  /** PS2-style floating transparent towers (2D canvas, fake 3D). */
  function createPs2CanvasController() {
    const canvas = document.getElementById("ps2-canvas");
    if (!canvas) {
      return null;
    }

    const ctx = canvas.getContext("2d");
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    const flagImg = new Image();
    flagImg.src = "assets/cuba-flag.png";

    const usaFlagImg = new Image();
    usaFlagImg.src = "assets/usa-flag.png";

    let rafId = null;
    let lastTime = 0;
    const f = 420;
    const towerCount = 11;

    const corners = [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ];

    const faceIndices = [
      [3, 2, 1, 0],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [3, 7, 6, 2],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
    ];

    const edgePairs = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];

    const towers = [];
    let cubaFlag = null;
    let usaFlag = null;
    let usaFlagDelayTimeoutId = null;

    function drawTriangleImage(ctx, img, p0, p1, p2, t0, t1, t2) {
      const W = img.naturalWidth || img.width;
      const H = img.naturalHeight || img.height;
      const s0x = t0.x * W;
      const s0y = t0.y * H;
      const s1x = t1.x * W;
      const s1y = t1.y * H;
      const s2x = t2.x * W;
      const s2y = t2.y * H;
      const s10x = s1x - s0x;
      const s10y = s1y - s0y;
      const s20x = s2x - s0x;
      const s20y = s2y - s0y;
      const det = s10x * s20y - s20x * s10y;
      if (Math.abs(det) < 1e-10) {
        return;
      }
      const dpx1 = p1.x - p0.x;
      const dpy1 = p1.y - p0.y;
      const dpx2 = p2.x - p0.x;
      const dpy2 = p2.y - p0.y;
      const a = (dpx1 * s20y - dpx2 * s10y) / det;
      const c = (dpx2 * s10x - dpx1 * s20x) / det;
      const e = p0.x - a * s0x - c * s0y;
      const b = (dpy1 * s20y - dpy2 * s10y) / det;
      const d = (dpy2 * s10x - dpy1 * s20x) / det;
      const f = p0.y - b * s0x - d * s0y;
      ctx.save();
      ctx.transform(a, b, c, d, e, f);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }

    function drawImageQuad(ctx, img, p0, p1, p2, p3) {
      drawTriangleImage(
        ctx,
        img,
        p0,
        p1,
        p2,
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 }
      );
      drawTriangleImage(
        ctx,
        img,
        p0,
        p2,
        p3,
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 }
      );
    }

    function drawProjectedEdges(projected) {
      ctx.strokeStyle = "rgba(140, 215, 255, 0.42)";
      ctx.lineWidth = 1;
      ctx.shadowColor = "rgba(0, 180, 255, 0.35)";
      ctx.shadowBlur = 6;
      for (let ei = 0; ei < edgePairs.length; ei++) {
        const a = projected[edgePairs[ei][0]];
        const b = projected[edgePairs[ei][1]];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }

    function mulMatVec(m, x, y, z) {
      return {
        x: m[0] * x + m[1] * y + m[2] * z,
        y: m[3] * x + m[4] * y + m[5] * z,
        z: m[6] * x + m[7] * y + m[8] * z,
      };
    }

    function rotYMatrix(a) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      return [c, 0, s, 0, 1, 0, -s, 0, c];
    }

    function rotXMatrix(a) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      return [1, 0, 0, 0, c, -s, 0, s, c];
    }

    function multiply3(a, b) {
      return [
        a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
        a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
        a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
        a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
        a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
        a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
        a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
        a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
        a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
      ];
    }

    function project(wx, wy, wz, cx, cy) {
      const z = Math.max(80, wz);
      return {
        x: cx + (wx / z) * f,
        y: cy - (wy / z) * f,
        z: wz,
      };
    }

    function randomTower() {
      const w = 40 + Math.random() * 90;
      const h = 70 + Math.random() * 220;
      const d = 35 + Math.random() * 75;
      return {
        cx: (Math.random() - 0.5) * 780,
        cy: -620 - Math.random() * 420,
        cz: 260 + Math.random() * 480,
        w: w,
        h: h,
        d: d,
        rotY: Math.random() * Math.PI * 2,
        rotX: (Math.random() - 0.5) * 0.4,
        vy: 0.55 + Math.random() * 0.85,
        vrY: (Math.random() - 0.5) * 0.001,
        vrX: (Math.random() - 0.5) * 0.0005,
      };
    }

    /** Same motion as towers; thin box with 2:1 face for flag textures. */
    function randomLargeFlag() {
      const t = randomTower();
      const w = 105 + Math.random() * 75;
      return Object.assign({}, t, {
        w: w,
        h: w * 0.5,
        d: 3,
        cy: -220 - Math.random() * 340,
      });
    }

    function clearUsaFlagSchedule() {
      if (usaFlagDelayTimeoutId !== null) {
        clearTimeout(usaFlagDelayTimeoutId);
        usaFlagDelayTimeoutId = null;
      }
    }

    function scheduleUsaFlagSpawn() {
      clearUsaFlagSchedule();
      usaFlag = null;
      usaFlagDelayTimeoutId = setTimeout(function () {
        usaFlagDelayTimeoutId = null;
        if (!body.classList.contains("fun-mode")) {
          return;
        }
        usaFlag = randomLargeFlag();
        if (prefersReducedMotion.matches) {
          drawStaticFrame();
        }
      }, 5000);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function initTowers() {
      towers.length = 0;
      for (let i = 0; i < towerCount; i++) {
        towers.push(randomTower());
      }
      cubaFlag = randomLargeFlag();
    }

    function drawTexturedFlagTower(t, cx, cy, dt, img, randomSpawn) {
      t.rotY += t.vrY * dt;
      t.rotX += t.vrX * dt;
      t.cy += t.vy * (dt / 16);

      if (t.cy > 520) {
        Object.assign(t, randomSpawn());
      }

      const hw = t.w * 0.5;
      const hh = t.h * 0.5;
      const hd = t.d * 0.5;
      const ry = rotYMatrix(t.rotY);
      const rx = rotXMatrix(t.rotX);
      const r = multiply3(ry, rx);

      const world = [];
      for (let i = 0; i < 8; i++) {
        const c = corners[i];
        const lx = c[0] * hw;
        const ly = c[1] * hh;
        const lz = c[2] * hd;
        const p = mulMatVec(r, lx, ly, lz);
        world.push({
          x: p.x + t.cx,
          y: p.y + t.cy,
          z: p.z + t.cz,
        });
      }

      const projected = world.map(function (v) {
        return project(v.x, v.y, v.z, cx, cy);
      });

      if (img.complete && img.naturalWidth > 0) {
        const p0 = projected[7];
        const p1 = projected[6];
        const p2 = projected[5];
        const p3 = projected[4];
        ctx.save();
        ctx.globalAlpha = 0.98;
        drawImageQuad(ctx, img, p0, p1, p2, p3);
        ctx.restore();
      }

      drawProjectedEdges(projected);
    }

    function drawTower(t, cx, cy, dt) {
      t.rotY += t.vrY * dt;
      t.rotX += t.vrX * dt;
      t.cy += t.vy * (dt / 16);

      if (t.cy > 520) {
        Object.assign(t, randomTower());
      }

      const hw = t.w * 0.5;
      const hh = t.h * 0.5;
      const hd = t.d * 0.5;
      const ry = rotYMatrix(t.rotY);
      const rx = rotXMatrix(t.rotX);
      const r = multiply3(ry, rx);

      const world = [];
      for (let i = 0; i < 8; i++) {
        const c = corners[i];
        const lx = c[0] * hw;
        const ly = c[1] * hh;
        const lz = c[2] * hd;
        const p = mulMatVec(r, lx, ly, lz);
        world.push({
          x: p.x + t.cx,
          y: p.y + t.cy,
          z: p.z + t.cz,
        });
      }

      const projected = world.map(function (v) {
        return project(v.x, v.y, v.z, cx, cy);
      });

      const faces = faceIndices.map(function (indices) {
        let az = 0;
        for (let k = 0; k < 4; k++) {
          az += world[indices[k]].z;
        }
        return { indices: indices, az: az / 4 };
      });
      faces.sort(function (a, b) {
        return b.az - a.az;
      });

      for (let fi = 0; fi < faces.length; fi++) {
        const ind = faces[fi].indices;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const p = projected[ind[k]];
          if (k === 0) {
            ctx.moveTo(p.x, p.y);
          } else {
            ctx.lineTo(p.x, p.y);
          }
        }
        ctx.closePath();
        ctx.fillStyle = "rgba(100, 200, 255, 0.08)";
        ctx.fill();
      }

      drawProjectedEdges(projected);
    }

    function drawStaticFrame() {
      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.52;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (cubaFlag) {
        drawTexturedFlagTower(cubaFlag, cx, cy, 0, flagImg, randomLargeFlag);
      }
      if (usaFlag) {
        drawTexturedFlagTower(usaFlag, cx, cy, 0, usaFlagImg, randomLargeFlag);
      }
      for (let i = 0; i < towers.length; i++) {
        drawTower(towers[i], cx, cy, 0);
      }
    }

    function frame(now) {
      if (!body.classList.contains("fun-mode")) {
        stop();
        return;
      }

      if (prefersReducedMotion.matches) {
        rafId = null;
        return;
      }

      const dt = lastTime ? Math.min(48, now - lastTime) : 16;
      lastTime = now;

      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.52;

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      if (cubaFlag) {
        drawTexturedFlagTower(cubaFlag, cx, cy, dt, flagImg, randomLargeFlag);
      }
      if (usaFlag) {
        drawTexturedFlagTower(usaFlag, cx, cy, dt, usaFlagImg, randomLargeFlag);
      }
      for (let i = 0; i < towers.length; i++) {
        drawTower(towers[i], cx, cy, dt);
      }

      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (!body.classList.contains("fun-mode")) {
        return;
      }
      resize();
      initTowers();
      scheduleUsaFlagSpawn();
      lastTime = 0;
      if (prefersReducedMotion.matches) {
        drawStaticFrame();
        return;
      }
      if (rafId !== null) {
        return;
      }
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      clearUsaFlagSchedule();
      usaFlag = null;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    window.addEventListener("resize", function () {
      if (!body.classList.contains("fun-mode")) {
        return;
      }
      resize();
      if (prefersReducedMotion.matches) {
        drawStaticFrame();
      }
    });

    return { start: start, stop: stop };
  }

  const ps2 = createPs2CanvasController();

  /** Sporadic opacity flicker on PS2 memory-card indicator (fun mode only). */
  var setMemoryCardFlickerActive = function () {};
  (function initPs2MemoryCardFlicker() {
    const el = document.getElementById("ps2-memory-card");
    if (!el) {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );
    let timeoutId = null;

    function clearFlicker() {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      el.style.removeProperty("opacity");
    }

    function scheduleNextFlicker() {
      if (!body.classList.contains("fun-mode")) {
        clearFlicker();
        return;
      }

      if (reducedMotion.matches) {
        el.style.opacity = "1";
        timeoutId = null;
        return;
      }

      const opacity = 0.3 + Math.random() * 0.7;
      el.style.opacity = String(opacity);

      const delay = 120 + Math.random() * 520;
      timeoutId = window.setTimeout(function () {
        timeoutId = null;
        scheduleNextFlicker();
      }, delay);
    }

    setMemoryCardFlickerActive = function (fun) {
      clearFlicker();
      if (fun) {
        scheduleNextFlicker();
      }
    };
  })();

  function applyMode(fun) {
    if (fun) {
      body.classList.add("fun-mode");
    } else {
      body.classList.remove("fun-mode");
      body.classList.remove("konami-active");
      resetAllProjectCards();
    }
    if (toggle) {
      toggle.setAttribute("aria-pressed", fun ? "true" : "false");
    }
    if (ps2) {
      if (fun) {
        ps2.start();
      } else {
        ps2.stop();
      }
    }
    setMemoryCardFlickerActive(fun);
    try {
      localStorage.setItem(STORAGE_KEY, fun ? FUN_VALUE : PRO_VALUE);
    } catch (_) {
      /* ignore quota / private mode */
    }
  }

  function loadSavedMode() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === FUN_VALUE) {
        applyMode(true);
        return;
      }
    } catch (_) {
      /* ignore */
    }
    applyMode(false);
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      const wasFun = isFunMode();
      applyMode(!wasFun);
    });
  }

  loadSavedMode();

  /* Konami code: PS2 case spin (fun mode only) */
  (function initKonamiCode() {
    var sequence = [
      "ArrowUp",
      "ArrowUp",
      "ArrowDown",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowLeft",
      "ArrowRight",
      "b",
      "a",
    ];
    var progress = 0;

    function flashScreen() {
      body.classList.add("konami-flash");
      window.setTimeout(function () {
        body.classList.remove("konami-flash");
      }, 400);
    }

    function clearCardTransformsForKonami() {
      document.querySelectorAll(".project-card").forEach(function (card) {
        card.style.removeProperty("transform");
        card.style.removeProperty("--tilt-transform-dur");
      });
    }

    function keyMatchesExpected(expected, e) {
      if (
        expected === "ArrowUp" ||
        expected === "ArrowDown" ||
        expected === "ArrowLeft" ||
        expected === "ArrowRight"
      ) {
        return e.code === expected;
      }
      var k = e.key;
      return (
        typeof k === "string" &&
        k.length === 1 &&
        k.toLowerCase() === expected
      );
    }

    document.addEventListener("keydown", function (e) {
      if (e.repeat) {
        return;
      }

      var expected = sequence[progress];
      if (keyMatchesExpected(expected, e)) {
        progress += 1;
        if (progress < sequence.length) {
          return;
        }
        progress = 0;

        if (!document.body.classList.contains("fun-mode")) {
          return;
        }

        body.classList.toggle("konami-active");
        clearCardTransformsForKonami();
        console.log("CHEAT ACTIVATED");
        flashScreen();
        return;
      }

      progress = 0;
      if (keyMatchesExpected(sequence[0], e)) {
        progress = 1;
      }
    });
  })();

  /* Fun mode only: 3D tilt on project cards */
  (function initProjectCardTilt() {
    const cards = document.querySelectorAll(".project-card");
    const maxTiltDeg = 12;

    cards.forEach(function (card) {
      card.addEventListener("mousemove", function (e) {
        if (!body.classList.contains("fun-mode")) {
          card.style.removeProperty("transform");
          card.style.removeProperty("--tilt-transform-dur");
          return;
        }

        if (body.classList.contains("konami-active")) {
          return;
        }

        card.style.setProperty("--tilt-transform-dur", "0.1s");

        const rect = card.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const nx = (e.clientX - cx) / (rect.width / 2);
        const ny = (e.clientY - cy) / (rect.height / 2);
        const clampedNx = Math.max(-1, Math.min(1, nx));
        const clampedNy = Math.max(-1, Math.min(1, ny));
        const rotateY = clampedNx * maxTiltDeg;
        const rotateX = -clampedNy * maxTiltDeg;

        card.style.transform =
          "rotateX(" + rotateX + "deg) rotateY(" + rotateY + "deg)";
      });

      card.addEventListener("mouseleave", function () {
        if (!body.classList.contains("fun-mode")) {
          card.style.removeProperty("transform");
          card.style.removeProperty("--tilt-transform-dur");
          return;
        }

        if (body.classList.contains("konami-active")) {
          return;
        }

        card.style.setProperty("--tilt-transform-dur", "0.45s");
        card.style.transform = "rotateX(0deg) rotateY(0deg)";
      });
    });
  })();
})();
