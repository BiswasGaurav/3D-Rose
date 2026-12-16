import { PALETTES, FONT_STYLES } from './palettes.js';
import { LOVE_LANGUAGES } from './loveLanguages.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function mixHex(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

/**
 * Software 3D Canvas2D fallback renderer when WebGL2 is disabled or unavailable.
 * Projects the exact parametric 3D "I love you" rose, stem, leaves, thorns, and embers.
 */
export function startCanvas2DRoseFallback(canvas, initialState, audio, onHoverLanguage) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  // Build lightweight 3D point-phrase list for petals, sepals, stem, thorns, leaves
  const items = [];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  function evalPetal(pIdx, total, u, v, openAmt) {
    const p = pIdx / Math.max(1, total - 1);
    const theta = pIdx * GOLDEN_ANGLE;
    const h =
      p < 0.25
        ? 0.94 + 0.14 * (p / 0.25)
        : p < 0.72
        ? 1.08 + 0.1 * Math.sin(((p - 0.25) / 0.47) * Math.PI)
        : 1.08 - 0.1 * ((p - 0.72) / 0.28);
    const maxW = 0.28 + 0.86 * Math.pow(p, 0.72);
    const baseR = 0.012 + 0.24 * Math.pow(p, 1.38);
    const envV = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.58)), 0.78);
    const heartDip = 1.0 - 0.055 * p * Math.exp(-u * u * 10.0) * Math.pow(v, 3.0);
    const halfW = maxW * (0.14 + 0.86 * envV) * (0.58 + 0.42 * v);
    const budTilt = 0.04 + 0.2 * Math.pow(p, 1.15);
    const openTilt = p < 0.24 ? 0.06 + 0.82 * p : 0.26 + 1.2 * Math.pow((p - 0.24) / 0.76, 0.88);
    const tilt = budTilt + (openTilt - budTilt) * openAmt;
    const cupWave = Math.sin(Math.PI * Math.pow(v, 0.72)) - 0.18 * Math.pow(v, 3.0) * (1.0 - p * 0.6);
    const belly = cupWave * (1 - 0.65 * u * u) * (0.1 + (0.14 + 0.12 * p) * openAmt);
    const lipT = Math.max(0, (v - 0.64) / 0.36);
    const lipCurl = Math.pow(lipT, 2.1) * (0.03 + 0.34 * Math.pow(p, 0.95)) * openAmt * (0.55 + 0.45 * u * u);
    const s = v * h * heartDip;
    const rAxis = baseR + Math.sin(tilt) * s + belly + lipCurl;
    const y = 1.24 - 0.5 * Math.pow(p, 0.92) + Math.cos(tilt) * s - lipCurl * 0.34;
    const wrap = (1.5 - 0.76 * Math.pow(p, 0.7)) * (0.38 + 0.62 * envV);
    const arcHalf = Math.atan2(halfW, Math.max(0.16, rAxis)) * (0.74 + 0.36 * wrap);
    const angle = theta + u * arcHalf;
    return { x: rAxis * Math.sin(angle), y, z: rAxis * Math.cos(angle) };
  }

  function addItem(openPos, budPos, tangentOpen, partType, layerNorm, vOnPart, size, variant) {
    const rSeed = rand();
    const ang = rSeed * Math.PI * 2 + layerNorm * Math.PI * 3;
    const gR = 1.6 + rand() * 3.2;
    const gY = (rand() - 0.35) * 4.2 + (1 - partType * 0.2);
    const langIdx = (items.length * 37) % LOVE_LANGUAGES.length;
    items.push({
      openPos,
      budPos: budPos || openPos,
      tangentOpen: tangentOpen || { x: 1, y: 0, z: 0 },
      scatterPos: { x: Math.cos(ang) * gR, y: gY, z: Math.sin(ang) * gR },
      partType,
      layerNorm,
      vOnPart,
      size,
      variant,
      langIdx,
      rSeed,
    });
  }

  // Petals
  const TOTAL_PETALS = 34;
  for (let pIdx = 0; pIdx < TOTAL_PETALS; pIdx++) {
    const pNorm = pIdx / (TOTAL_PETALS - 1);
    const numRows = pIdx < 8 ? 6 : pIdx < 18 ? 7 : 8;
    for (let r = 0; r < numRows; r++) {
      const v = 0.2 + (0.73 * r) / (numRows - 1);
      const phrases = pNorm > 0.34 && v > 0.44 ? 2 : 1;
      for (let k = 0; k < phrases; k++) {
        const u = phrases === 1 ? 0 : k === 0 ? -0.46 : 0.46;
        const pL = evalPetal(pIdx, TOTAL_PETALS, u - 0.1, v, 1);
        const pR = evalPetal(pIdx, TOTAL_PETALS, u + 0.1, v, 1);
        addItem(
          evalPetal(pIdx, TOTAL_PETALS, u, v, 1),
          evalPetal(pIdx, TOTAL_PETALS, u, v, 0),
          { x: pR.x - pL.x, y: pR.y - pL.y, z: pR.z - pL.z },
          0,
          pNorm,
          r === numRows - 1 ? 1.0 : v,
          0.062 + 0.028 * pNorm,
          (pIdx + r + k) % 4
        );
      }
    }
  }

  // Sepals
  for (let sep = 0; sep < 5; sep++) {
    const a = (sep / 5) * Math.PI * 2 + 0.3;
    for (let r = 0; r < 5; r++) {
      const t = (r + 0.5) / 5;
      const rr = 0.14 + t * 0.44;
      const yy = 0.77 + Math.sin(t * Math.PI * 0.7) * 0.06 - t * 0.25;
      addItem(
        { x: rr * Math.sin(a), y: yy, z: rr * Math.cos(a) },
        null,
        { x: Math.cos(a), y: 0, z: -Math.sin(a) },
        1,
        t,
        0.5 + 0.5 * t,
        0.058,
        (sep + r) % 4
      );
    }
  }

  // Stem & Thorns (aligned along stem curve so stem stays sleek and shapely)
  for (let i = 0; i < 48; i++) {
    const t = i / 47;
    const y = 0.76 + (-2.42 - 0.76) * t;
    const cx = Math.sin(t * Math.PI * 1.15) * 0.16 - 0.06 * t;
    const cz = Math.cos(t * Math.PI * 0.85) * 0.06 - 0.06;
    const theta = t * Math.PI * 8.0;
    const sr = 0.05;
    addItem(
      { x: cx + Math.sin(theta) * sr, y, z: cz + Math.cos(theta) * sr },
      null,
      { x: 0.1, y: -1, z: 0 },
      2,
      t,
      0.7,
      0.048,
      i % 4
    );
  }

  // Leaves (3-leaflet compound branches framing the stem)
  [
    { t: 0.28, yaw: -0.22, scale: 1.05 },
    { t: 0.54, yaw: 2.92, scale: 1.12 },
    { t: 0.74, yaw: -0.58, scale: 0.85 },
  ].forEach((b, bIdx) => {
    const cy = 0.76 + (-2.42 - 0.76) * b.t;
    const cx = Math.sin(b.t * Math.PI * 1.15) * 0.16 - 0.06 * b.t;
    const cz = Math.cos(b.t * Math.PI * 0.85) * 0.06 - 0.06;
    const dx = Math.cos(b.yaw);
    const dz = Math.sin(b.yaw);
    const sx = -Math.sin(b.yaw);
    const sz = Math.cos(b.yaw);

    [
      { attach: 0.9, offYaw: 0.0, size: 0.62 * b.scale },
      { attach: 0.52, offYaw: 0.9, size: 0.44 * b.scale },
      { attach: 0.52, offYaw: -0.9, size: 0.44 * b.scale },
    ].forEach((lf, lIdx) => {
      const ax = cx + dx * 0.5 * b.scale * lf.attach;
      const ay = cy + 0.1 * lf.attach;
      const az = cz + dz * 0.5 * b.scale * lf.attach;
      const ldx = dx * Math.cos(lf.offYaw) + sx * Math.sin(lf.offYaw);
      const ldz = dz * Math.cos(lf.offYaw) + sz * Math.sin(lf.offYaw);
      const lsx = -ldz;
      const lsz = ldx;
      for (let r = 0; r < 6; r++) {
        const s = (r + 0.6) / 6.4;
        addItem(
          { x: ax + ldx * lf.size * s, y: ay + 0.06 * s - 0.08 * s * s, z: az + ldz * lf.size * s },
          null,
          { x: lsx, y: 0, z: lsz },
          4,
          s,
          0.4 + 0.6 * Math.sin(Math.PI * s),
          0.056,
          (bIdx + lIdx + r) % 4
        );
      }
    });
  });

  // Floating embers
  const embers = Array.from({ length: 80 }, (_, i) => ({
    angle: rand() * Math.PI * 2,
    radius: 1.0 + rand() * 3.8,
    yBase: -2.4 + rand() * 5.2,
    speed: 0.14 + rand() * 0.2,
    variant: i % 4,
    langIdx: (i * 29) % LOVE_LANGUAGES.length,
    scale: 0.65 + rand() * 0.55,
  }));

  // Camera orbit state
  let yaw = 0.08;
  let pitch = 0.32;
  let zoom = 5.9;
  let targetY = 0.05;
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let downX = 0;
  let downY = 0;
  let hoverX = -999;
  let hoverY = -999;
  let pulseAge = -1;

  canvas.addEventListener('pointerdown', (e) => {
    isDragging = true;
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    hoverX = e.clientX;
    hoverY = e.clientY;
    if (!isDragging) return;
    yaw -= (e.clientX - lastX) * 0.007;
    pitch = Math.max(-1.1, Math.min(1.45, pitch + (e.clientY - lastY) * 0.007));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  canvas.addEventListener('pointerleave', () => {
    hoverX = -999;
    hoverY = -999;
    if (onHoverLanguage) onHoverLanguage(null);
  });
  window.addEventListener('pointerup', (e) => {
    if (!isDragging) return;
    isDragging = false;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
      pulseAge = 0;
      audio.playChime(1.0);
    }
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom = Math.max(1.4, Math.min(11, zoom + e.deltaY * 0.004));
    },
    { passive: false }
  );

  // Camera preset hook
  function setPreset(name) {
    if (name === 'full') { yaw = 0.08; pitch = 0.32; zoom = 5.9; targetY = 0.05; }
    if (name === 'heart') { yaw = 0.05; pitch = 1.36; zoom = 3.5; targetY = 1.2; }
    if (name === 'profile') { yaw = 1.38; pitch = 0.14; zoom = 4.9; targetY = 0.05; }
    if (name === 'macro') { yaw = 0.65; pitch = 0.42; zoom = 2.1; targetY = 1.25; }
  }

  let lastTime = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now / 1000;

    if (pulseAge >= 0) {
      pulseAge += dt;
      if (pulseAge > 2.4) pulseAge = -1;
    }

    initialState.bloomCurrent += (initialState.bloomTarget - initialState.bloomCurrent) * Math.min(1, dt * 2.6);
    initialState.scatterCurrent += (initialState.scatterTarget - initialState.scatterCurrent) * Math.min(1, dt * 2.2);
    if (initialState.autoOrbit && !isDragging) {
      yaw += dt * 0.25;
    }

    const pal = PALETTES[initialState.paletteId] || PALETTES.crimson;
    const style = FONT_STYLES[initialState.fontId] || FONT_STYLES.serif;

    // Background radial glow
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.44, 0, width * 0.5, height * 0.44, Math.max(width, height) * 0.72);
    grad.addColorStop(0, pal.bgInner);
    grad.addColorStop(0.75, pal.bgOuter);
    grad.addColorStop(1, '#020102');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const focal = Math.min(width, height) * 1.15;

    const projected = [];
    const sc = initialState.scatterCurrent;
    const bl = initialState.bloomCurrent;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      let px = it.budPos.x + (it.openPos.x - it.budPos.x) * bl;
      let py = it.budPos.y + (it.openPos.y - it.budPos.y) * bl;
      let pz = it.budPos.z + (it.openPos.z - it.budPos.z) * bl;

      if (sc > 0.001) {
        const ang = sc * (1.2 + it.rSeed);
        const sx0 = it.scatterPos.x * Math.cos(ang) - it.scatterPos.z * Math.sin(ang);
        const sz0 = it.scatterPos.x * Math.sin(ang) + it.scatterPos.z * Math.cos(ang);
        px = px + (sx0 - px) * sc;
        py = py + (it.scatterPos.y - py) * sc;
        pz = pz + (sz0 - pz) * sc;
      }

      // Rotate around Y then X
      const rx = px * cy - pz * sy;
      const rz0 = px * sy + pz * cy;
      const dy = py - targetY;
      const ry = dy * cp - rz0 * sp;
      const rz = dy * sp + rz0 * cp + zoom;

      if (rz <= 0.25) continue;
      const scale = focal / rz;
      const sx2d = width * 0.5 + rx * scale;
      const sy2d = height * 0.5 - ry * scale;

      let color;
      if (it.partType === 0) {
        const innerFade = 0.35 + 0.65 * it.layerNorm;
        const c1 = mixHex(pal.petalCore, pal.petalMid, (0.15 + 0.85 * it.vOnPart) * innerFade);
        color = it.vOnPart > 0.88 ? mixHex(c1, pal.petalRim, 0.72) : c1;
        if (pulseAge >= 0) {
          const ring = Math.exp(-Math.pow((Math.hypot(px, py - 1.15, pz) - pulseAge * 2.5) * 2.4, 2));
          if (ring > 0.2) color = mixHex(color, pal.petalHighlight, Math.min(0.9, ring));
        }
      } else {
        color = mixHex(pal.stemDark, pal.stemLight, 0.35 + 0.5 * it.vOnPart);
      }

      const useGlobal = initialState.langMode !== 'english';
      const labelText = useGlobal ? LOVE_LANGUAGES[it.langIdx].text : style.variants[it.variant];
      const lenFit = labelText.length > 12 ? Math.max(0.58, 12 / labelText.length) : 1.0;

      // Project tangent direction onto screen plane for curved text flow
      const tx = it.tangentOpen.x * cy - it.tangentOpen.z * sy;
      const tz0 = it.tangentOpen.x * sy + it.tangentOpen.z * cy;
      const ty = it.tangentOpen.y * cp - tz0 * sp;
      let rotAngle = Math.atan2(-ty, tx);
      if (rotAngle > Math.PI * 0.5) rotAngle -= Math.PI;
      if (rotAngle < -Math.PI * 0.5) rotAngle += Math.PI;
      if (sc > 0.25) rotAngle *= 1 - Math.min(1, sc);

      projected.push({
        z: rz,
        x: sx2d,
        y: sy2d,
        angle: rotAngle,
        pxSize: Math.max(6.5, it.size * scale * lenFit),
        text: labelText,
        langIdx: useGlobal ? it.langIdx : 0,
        color,
        alpha: Math.min(1, 0.62 + 0.38 * it.vOnPart),
      });
    }

    // Add drifting embers
    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      const ang = e.angle + t * 0.08;
      const ex = Math.cos(ang) * e.radius;
      const ez = Math.sin(ang) * e.radius;
      const ey = ((e.yBase + t * e.speed + 2.6) % 5.4) - 2.6;
      const rx = ex * cy - ez * sy;
      const rz0 = ex * sy + ez * cy;
      const dy = ey - targetY;
      const ry = dy * cp - rz0 * sp;
      const rz = dy * sp + rz0 * cp + zoom;
      if (rz <= 0.4) continue;
      const scale = focal / rz;
      const useGlobal = initialState.langMode !== 'english';
      projected.push({
        z: rz,
        x: width * 0.5 + rx * scale,
        y: height * 0.5 - ry * scale,
        pxSize: Math.max(9, 0.08 * e.scale * scale),
        text: useGlobal ? LOVE_LANGUAGES[e.langIdx].text : style.variants[e.variant],
        langIdx: -1,
        color: pal.emberColor,
        alpha: 0.42,
      });
    }

    projected.sort((a, b) => b.z - a.z);

    let closestHoverLang = null;
    let closestDist = 34;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < projected.length; i++) {
      const p = projected[i];
      if (p.langIdx >= 0 && hoverX >= 0) {
        const d = Math.hypot(p.x - hoverX, p.y - hoverY);
        if (d < closestDist) {
          closestDist = d;
          closestHoverLang = p.langIdx;
        }
      }
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.font = style.fontSpec(Math.round(p.pxSize));
      if (p.angle) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillText(p.text, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(p.text, p.x, p.y);
      }
    }
    ctx.globalAlpha = 1;
    if (onHoverLanguage) {
      onHoverLanguage(closestHoverLang !== null ? LOVE_LANGUAGES[closestHoverLang] : null);
    }
  }

  requestAnimationFrame(frame);
  return { setPreset };
}
