import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { PALETTES, FONT_STYLES } from './palettes.js';
import { LOVE_LANGUAGES } from './loveLanguages.js';
import { createLoveTextAtlas, updateLoveTextAtlas } from './textAtlas.js';
import { buildTypographicRoseGeometry } from './roseGeometry.js';
import { createRoseMaterial } from './roseShader.js';
import { createFloatingWordsSystem } from './floatingWords.js';
import { RomanticAudioEngine } from './audioEngine.js';
import { startCanvas2DRoseFallback } from './canvas3dFallback.js';

const CAMERA_PRESETS = {
  full: { pos: new THREE.Vector3(0.25, 2.05, 6.2), target: new THREE.Vector3(0, 0.05, 0) },
  heart: { pos: new THREE.Vector3(0.05, 3.85, 0.72), target: new THREE.Vector3(0, 1.30, 0) },
  profile: { pos: new THREE.Vector3(5.6, 0.95, 1.25), target: new THREE.Vector3(0, 0.12, 0) },
  macro: { pos: new THREE.Vector3(1.15, 2.15, 1.5), target: new THREE.Vector3(0.12, 1.38, 0.1) },
};

// =========================================================================
// State & URL Hydration
// =========================================================================
const urlParams = new URLSearchParams(window.location.search);
const startPreset = CAMERA_PRESETS[urlParams.get('cam')] ? urlParams.get('cam') : 'full';

const state = {
  paletteId: 'crimson',
  fontId: 'serif',
  langMode: '200',
  bloomTarget: 1.0,
  bloomCurrent: 0.15,
  scatterTarget: 0.0,
  scatterCurrent: 0.0,
  autoOrbit: true,
  pureMode: false,
  dedication: { to: '', msg: '', from: '' },
};

function loadGiftFromHash() {
  try {
    if (!window.location.hash.startsWith('#gift=')) return;
    const encoded = window.location.hash.slice('#gift='.length);
    const json = decodeURIComponent(escape(atob(encoded)));
    const data = JSON.parse(json);
    if (data.palette && PALETTES[data.palette]) state.paletteId = data.palette;
    if (data.font && FONT_STYLES[data.font]) state.fontId = data.font;
    if (data.langMode === 'english' || data.langMode === '200') state.langMode = data.langMode;
    if (typeof data.bloom === 'number') state.bloomTarget = THREE.MathUtils.clamp(data.bloom, 0, 1);
    if (data.to || data.msg || data.from) {
      state.dedication = {
        to: String(data.to || '').slice(0, 48),
        msg: String(data.msg || '').slice(0, 220),
        from: String(data.from || '').slice(0, 48),
      };
    }
  } catch {
    // Ignore malformed hash
  }
}

loadGiftFromHash();
if (urlParams.get('palette') && PALETTES[urlParams.get('palette')]) {
  state.paletteId = urlParams.get('palette');
}
if (urlParams.get('font') && FONT_STYLES[urlParams.get('font')]) {
  state.fontId = urlParams.get('font');
}
if (urlParams.get('lang') === 'english' || urlParams.get('lang') === '200') {
  state.langMode = urlParams.get('lang');
}

const canvas = document.getElementById('rose-canvas');
const audio = new RomanticAudioEngine();

const whisperEl = document.getElementById('lang-whisper');
const whisperNameEl = document.getElementById('lang-whisper-name');
const whisperTextEl = document.getElementById('lang-whisper-text');
let lastWhisperKey = '';

function updateHoverWhisper(entry) {
  if (!entry || state.langMode === 'english') {
    if (lastWhisperKey !== '') {
      lastWhisperKey = '';
      whisperEl.classList.add('opacity-zero');
    }
    return;
  }
  const key = `${entry.lang}:${entry.text}`;
  if (key !== lastWhisperKey) {
    lastWhisperKey = key;
    whisperNameEl.textContent = entry.lang;
    whisperTextEl.textContent = entry.text;
  }
  whisperEl.classList.remove('opacity-zero');
}

// =========================================================================
// Safe WebGL Initialization with Automatic Fallback
// =========================================================================
function createSafeWebGLRenderer(targetCanvas) {
  const configs = [
    { canvas: targetCanvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true },
    { canvas: targetCanvas, antialias: true, alpha: true, preserveDrawingBuffer: true },
    { canvas: targetCanvas, antialias: false, preserveDrawingBuffer: true },
  ];
  for (const cfg of configs) {
    try {
      const r = new THREE.WebGLRenderer(cfg);
      if (r && r.getContext()) return r;
    } catch {
      // Try next configuration
    }
  }
  return null;
}

function initWebGLScene(renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.08, 60);
  camera.position.copy(CAMERA_PRESETS[startPreset].pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(CAMERA_PRESETS[startPreset].target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.minDistance = 0.7;
  controls.maxDistance = 12.0;
  controls.autoRotate = state.autoOrbit;
  controls.autoRotateSpeed = 0.55;
  controls.update();

  const initialPalette = PALETTES[state.paletteId];

  // Post-processing with safe fallback if MSAA / HalfFloat render target isn't supported
  let composer = null;
  let bloomPass = null;
  try {
    const rt = new THREE.WebGLRenderTarget(
      window.innerWidth * Math.min(window.devicePixelRatio || 1, 2),
      window.innerHeight * Math.min(window.devicePixelRatio || 1, 2),
      { type: THREE.HalfFloatType, samples: 4 }
    );
    composer = new EffectComposer(renderer, rt);
    const renderPass = new RenderPass(scene, camera);
    renderPass.clearAlpha = 0;
    composer.addPass(renderPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      initialPalette.bloomStrength,
      initialPalette.bloomRadius,
      initialPalette.bloomThreshold
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch {
    composer = null;
    bloomPass = null;
  }

  // Subtle radial studio backdrop rendered inside the WebGL scene
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: {
      uInner: { value: new THREE.Color(initialPalette.bgInner) },
      uOuter: { value: new THREE.Color(initialPalette.bgOuter) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInner;
      uniform vec3 uOuter;
      varying vec2 vUv;
      void main() {
        float d = distance(vUv, vec2(0.5, 0.56)) * 1.45;
        vec3 col = mix(uInner, uOuter, smoothstep(0.0, 1.0, d));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const backdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMat);
  backdropMesh.frustumCulled = false;
  backdropMesh.renderOrder = -100;
  scene.add(backdropMesh);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const atlas = createLoveTextAtlas(state.fontId, maxAniso, state.langMode);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => updateLoveTextAtlas(atlas, state.fontId, state.langMode));
  }

  const roseGeometry = buildTypographicRoseGeometry();
  const faceToLang = roseGeometry.userData.faceToLang;
  const roseMaterial = createRoseMaterial(atlas.textures, initialPalette);
  const roseMesh = new THREE.Mesh(roseGeometry, roseMaterial);
  roseMesh.frustumCulled = false;
  scene.add(roseMesh);

  const floatingWords = createFloatingWordsSystem(atlas.textures, initialPalette);
  scene.add(floatingWords.group);

  let camTween = null;
  function setPreset(presetName) {
    const preset = CAMERA_PRESETS[presetName];
    if (!preset) return;
    camTween = {
      startPos: camera.position.clone(),
      startTarget: controls.target.clone(),
      endPos: preset.pos.clone(),
      endTarget: preset.target.clone(),
      progress: 0,
    };
  }

  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2(-99, -99);
  let pointerDownPos = null;
  let pointerActive = 0;
  let pulseStartTime = -10;
  const clock = new THREE.Clock();

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    pointerActive = 1;
  });
  canvas.addEventListener('pointerleave', () => {
    pointerActive = 0;
    updateHoverWhisper(null);
  });
  canvas.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
    camTween = null;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pointerDownPos) return;
    const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    pointerDownPos = null;
    if (dist < 6) {
      const rect = canvas.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObject(roseMesh, false);
      const elapsed = clock.getElapsedTime();
      const origin = hits.length > 0 ? hits[0].point : new THREE.Vector3(0, 1.25, 0);
      roseMaterial.uniforms.uPulseOrigin.value.copy(origin);
      pulseStartTime = elapsed;
      floatingWords.spawnBurst(origin, elapsed, 16);
      audio.playChime(1.0);
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.setSize(w, h);
  });

  function renderFrame() {
    if (composer) {
      try {
        composer.render();
        return;
      } catch {
        composer = null;
      }
    }
    renderer.render(scene, camera);
  }

  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    state.bloomCurrent += (state.bloomTarget - state.bloomCurrent) * Math.min(1, delta * 2.6);
    state.scatterCurrent += (state.scatterTarget - state.scatterCurrent) * Math.min(1, delta * 2.2);

    roseMaterial.uniforms.uTime.value = elapsed;
    roseMaterial.uniforms.uBloom.value = state.bloomCurrent;
    roseMaterial.uniforms.uScatter.value = state.scatterCurrent;
    roseMaterial.uniforms.uPulseAge.value = pulseStartTime >= 0 ? elapsed - pulseStartTime : -1.0;

    if (pointerActive > 0.5 && state.scatterCurrent < 0.25) {
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObject(roseMesh, false);
      if (hits.length > 0) {
        roseMaterial.uniforms.uPointerPos.value.lerp(hits[0].point, 0.35);
        roseMaterial.uniforms.uPointerActive.value += (1.0 - roseMaterial.uniforms.uPointerActive.value) * 0.2;
        const langIdx = hits[0].faceIndex !== undefined ? faceToLang[hits[0].faceIndex] : undefined;
        updateHoverWhisper(langIdx !== undefined ? LOVE_LANGUAGES[langIdx] : null);
      } else {
        roseMaterial.uniforms.uPointerActive.value *= 0.9;
        updateHoverWhisper(null);
      }
    } else {
      roseMaterial.uniforms.uPointerActive.value *= 0.9;
      updateHoverWhisper(null);
    }

    if (camTween) {
      camTween.progress = Math.min(1, camTween.progress + delta * 1.45);
      const t = camTween.progress;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(camTween.startPos, camTween.endPos, ease);
      controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, ease);
      if (t >= 1) camTween = null;
    }

    controls.autoRotate = state.autoOrbit;
    controls.update();
    floatingWords.update(elapsed);
    renderFrame();
  }

  animate();

  return {
    setPreset,
    renderFrame,
    onPaletteChange(pal) {
      roseMaterial.uniforms.uPetalCore.value.set(pal.petalCore);
      roseMaterial.uniforms.uPetalMid.value.set(pal.petalMid);
      roseMaterial.uniforms.uPetalRim.value.set(pal.petalRim);
      roseMaterial.uniforms.uPetalHighlight.value.set(pal.petalHighlight);
      roseMaterial.uniforms.uStemDark.value.set(pal.stemDark);
      roseMaterial.uniforms.uStemLight.value.set(pal.stemLight);
      if (bloomPass) {
        bloomPass.strength = pal.bloomStrength;
        bloomPass.radius = pal.bloomRadius;
        bloomPass.threshold = pal.bloomThreshold;
      }
      backdropMat.uniforms.uInner.value.set(pal.bgInner);
      backdropMat.uniforms.uOuter.value.set(pal.bgOuter);
      floatingWords.setPalette(pal);
    },
    onFontChange(fontId, langMode) {
      updateLoveTextAtlas(atlas, fontId, langMode);
    },
    onLangModeChange(fontId, langMode) {
      updateLoveTextAtlas(atlas, fontId, langMode);
    },
  };
}

// Initialize WebGL if available, else Canvas2D 3D projection fallback
const webglRenderer = createSafeWebGLRenderer(canvas);
const engine = webglRenderer
  ? initWebGLScene(webglRenderer)
  : startCanvas2DRoseFallback(canvas, state, audio, updateHoverWhisper);

// =========================================================================
// Theme & Font Updaters
// =========================================================================
function applyPalette(paletteId) {
  const pal = PALETTES[paletteId];
  if (!pal) return;
  state.paletteId = paletteId;

  document.documentElement.style.setProperty('--bg-inner', pal.bgInner);
  document.documentElement.style.setProperty('--bg-outer', pal.bgOuter);
  document.documentElement.style.setProperty('--accent', pal.petalRim);
  document.documentElement.style.setProperty('--accent-soft', `${pal.petalMid}44`);

  if (engine.onPaletteChange) engine.onPaletteChange(pal);

  document.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.palette === paletteId);
  });
}

function applyFont(fontId) {
  if (!FONT_STYLES[fontId]) return;
  state.fontId = fontId;
  if (engine.onFontChange) engine.onFontChange(fontId, state.langMode);

  document.querySelectorAll('.font-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.font === fontId);
  });
}

const brandKicker = document.getElementById('brand-kicker');
const btnLangMode = document.getElementById('btn-lang-mode');

function applyLangMode(langMode) {
  state.langMode = langMode === 'english' ? 'english' : '200';
  if (engine.onLangModeChange) engine.onLangModeChange(state.fontId, state.langMode);
  const is200 = state.langMode === '200';
  btnLangMode.classList.toggle('active', is200);
  btnLangMode.querySelector('span').textContent = is200 ? '200 Languages' : 'English Only';
  brandKicker.innerHTML = is200
    ? 'Sculpted from &ldquo;I love you&rdquo; in 200 languages'
    : 'Sculpted exclusively from &ldquo;I love you&rdquo;';
  if (!is200) updateHoverWhisper(null);
}

// =========================================================================
// UI Wiring
// =========================================================================
const bloomSlider = document.getElementById('bloom-slider');
const bloomLabel = document.querySelector('.bloom-label');
const btnScatter = document.getElementById('btn-scatter');
const btnOrbit = document.getElementById('btn-orbit');
const btnAudio = document.getElementById('btn-audio');
const btnPure = document.getElementById('btn-pure');
const btnRestore = document.getElementById('btn-restore-ui');
const btnSnap = document.getElementById('btn-snap');
const btnNote = document.getElementById('btn-note');

const swatchRow = document.getElementById('palette-swatches');
Object.values(PALETTES).forEach((pal) => {
  const btn = document.createElement('button');
  btn.className = 'swatch-btn';
  btn.dataset.palette = pal.id;
  btn.title = pal.name;
  btn.style.background = `radial-gradient(circle at 35% 35%, ${pal.swatch[2]}, ${pal.swatch[1]} 58%, ${pal.swatch[0]})`;
  btn.addEventListener('click', () => applyPalette(pal.id));
  swatchRow.appendChild(btn);
});

const fontRow = document.getElementById('font-pills');
Object.values(FONT_STYLES).forEach((f) => {
  const btn = document.createElement('button');
  btn.className = 'font-btn';
  btn.dataset.font = f.id;
  btn.textContent = f.shortName || f.name;
  btn.title = f.name;
  btn.addEventListener('click', () => applyFont(f.id));
  fontRow.appendChild(btn);
});

applyPalette(state.paletteId);
applyFont(state.fontId);
applyLangMode(state.langMode);

btnLangMode.addEventListener('click', () => {
  applyLangMode(state.langMode === '200' ? 'english' : '200');
});

bloomSlider.value = state.bloomTarget;
function updateBloomLabel(val) {
  if (val < 0.2) bloomLabel.textContent = 'Tight Bud';
  else if (val < 0.55) bloomLabel.textContent = 'Opening';
  else if (val < 0.88) bloomLabel.textContent = 'Blooming';
  else bloomLabel.textContent = 'Full Bloom';
}
updateBloomLabel(state.bloomTarget);

bloomSlider.addEventListener('input', (e) => {
  state.bloomTarget = parseFloat(e.target.value);
  updateBloomLabel(state.bloomTarget);
});

btnScatter.addEventListener('click', () => {
  const scattering = state.scatterTarget < 0.5;
  state.scatterTarget = scattering ? 1.0 : 0.0;
  btnScatter.classList.toggle('active', scattering);
  btnScatter.querySelector('span:last-child').textContent = scattering ? 'Reform Rose' : 'Whisper Swirl';
  audio.playScatterChord();
});

btnOrbit.addEventListener('click', () => {
  state.autoOrbit = !state.autoOrbit;
  btnOrbit.classList.toggle('active', state.autoOrbit);
});

btnAudio.addEventListener('click', () => {
  const active = audio.toggle();
  btnAudio.classList.toggle('active', active);
});

document.querySelectorAll('.pill-btn[data-cam]').forEach((btn) => {
  btn.classList.toggle('active', btn.dataset.cam === startPreset);
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pill-btn[data-cam]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (engine.setPreset) engine.setPreset(btn.dataset.cam);
  });
});

function setPureMode(enabled) {
  state.pureMode = enabled;
  document.body.classList.toggle('pure-mode', enabled);
  btnRestore.classList.toggle('hidden', !enabled);
}

btnPure.addEventListener('click', () => setPureMode(true));
btnRestore.addEventListener('click', () => setPureMode(false));

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'h' || e.key === 'H') {
    setPureMode(!state.pureMode);
  } else if (e.key === ' ') {
    e.preventDefault();
    btnScatter.click();
  }
});

// Snapshot PNG Capture
btnSnap.addEventListener('click', () => {
  if (engine.renderFrame) engine.renderFrame();
  const pal = PALETTES[state.paletteId];

  const outCanvas = document.createElement('canvas');
  outCanvas.width = canvas.width;
  outCanvas.height = canvas.height;
  const ctx = outCanvas.getContext('2d');

  const cx = outCanvas.width * 0.5;
  const cy = outCanvas.height * 0.44;
  const rad = Math.max(outCanvas.width, outCanvas.height) * 0.72;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
  grad.addColorStop(0, pal.bgInner);
  grad.addColorStop(0.75, pal.bgOuter);
  grad.addColorStop(1, '#020102');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  ctx.drawImage(canvas, 0, 0);

  if (state.dedication.msg || state.dedication.to) {
    const pad = Math.round(outCanvas.width * 0.038);
    ctx.save();
    ctx.fillStyle = 'rgba(248, 238, 242, 0.88)';
    const fontPx = Math.max(22, Math.round(outCanvas.width * 0.02));
    ctx.font = `italic 500 ${fontPx}px "Cormorant Garamond", Georgia, serif`;
    const lines = [];
    if (state.dedication.to) lines.push(`For ${state.dedication.to}`);
    if (state.dedication.msg) lines.push(`"${state.dedication.msg}"`);
    if (state.dedication.from) lines.push(`— ${state.dedication.from}`);
    lines.forEach((line, idx) => {
      ctx.fillText(line, pad, outCanvas.height - pad - (lines.length - 1 - idx) * (fontPx * 1.35));
    });
    ctx.restore();
  }

  const link = document.createElement('a');
  link.download = `i-love-you-rose-${state.paletteId}.png`;
  link.href = outCanvas.toDataURL('image/png');
  link.click();
});

// =========================================================================
// Dedication Modal & Keepsake Card
// =========================================================================
const noteModal = document.getElementById('note-modal');
const modalClose = document.getElementById('modal-close');
const noteForm = document.getElementById('note-form');
const inputTo = document.getElementById('input-to');
const inputMsg = document.getElementById('input-msg');
const inputFrom = document.getElementById('input-from');
const btnCopyGift = document.getElementById('btn-copy-gift');
const copyStatus = document.getElementById('copy-status');

const keepsakeCard = document.getElementById('keepsake-card');
const keepsakeTo = document.getElementById('keepsake-to');
const keepsakeMsg = document.getElementById('keepsake-msg');
const keepsakeFrom = document.getElementById('keepsake-from');
const keepsakeClose = document.getElementById('keepsake-close');

function renderKeepsakeCard() {
  const { to, msg, from } = state.dedication;
  if (!to && !msg && !from) {
    keepsakeCard.classList.add('hidden');
    return;
  }
  keepsakeTo.textContent = to ? `For ${to}` : '';
  keepsakeMsg.textContent = msg || '';
  keepsakeFrom.textContent = from ? `— ${from}` : '';
  keepsakeCard.classList.remove('hidden');
}
renderKeepsakeCard();

btnNote.addEventListener('click', () => {
  inputTo.value = state.dedication.to;
  inputMsg.value = state.dedication.msg;
  inputFrom.value = state.dedication.from;
  copyStatus.textContent = '';
  noteModal.classList.remove('hidden');
});

modalClose.addEventListener('click', () => noteModal.classList.add('hidden'));
noteModal.addEventListener('click', (e) => {
  if (e.target === noteModal) noteModal.classList.add('hidden');
});
keepsakeClose.addEventListener('click', () => keepsakeCard.classList.add('hidden'));

noteForm.addEventListener('submit', (e) => {
  e.preventDefault();
  state.dedication = {
    to: inputTo.value.trim(),
    msg: inputMsg.value.trim(),
    from: inputFrom.value.trim(),
  };
  renderKeepsakeCard();
  noteModal.classList.add('hidden');
});

btnCopyGift.addEventListener('click', async () => {
  state.dedication = {
    to: inputTo.value.trim(),
    msg: inputMsg.value.trim(),
    from: inputFrom.value.trim(),
  };
  const payload = {
    ...state.dedication,
    palette: state.paletteId,
    font: state.fontId,
    langMode: state.langMode,
    bloom: Number(state.bloomTarget.toFixed(2)),
  };
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const giftUrl = `${window.location.origin}${window.location.pathname}#gift=${encoded}`;
  window.history.replaceState(null, '', `#gift=${encoded}`);
  renderKeepsakeCard();

  try {
    await navigator.clipboard.writeText(giftUrl);
    copyStatus.textContent = 'Gift link copied to clipboard.';
  } catch {
    copyStatus.textContent = 'Gift URL updated in your address bar.';
  }
});
