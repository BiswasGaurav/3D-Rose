import * as THREE from 'three';
import { FONT_STYLES } from './palettes.js';
import { LOVE_LANGUAGES } from './loveLanguages.js';

const ATLAS_SIZE = 2048;
const COLS = 4;
const ROWS = 25;
const CELLS_PER_ATLAS = COLS * ROWS; // 100 languages per atlas -> 200 across 2 atlases
const CELL_W = ATLAS_SIZE / COLS; // 512 px
const CELL_H = ATLAS_SIZE / ROWS; // 81.92 px

export function createLoveTextAtlas(styleId = 'serif', maxAnisotropy = 8, langMode = '200') {
  const atlases = [0, 1].map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_SIZE;
    canvas.height = ATLAS_SIZE;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    return { canvas, ctx, texture };
  });

  const obj = { atlases, textures: atlases.map((a) => a.texture) };
  updateLoveTextAtlas(obj, styleId, langMode);
  return obj;
}

export function updateLoveTextAtlas(atlasObj, styleId = 'serif', langMode = '200') {
  const style = FONT_STYLES[styleId] || FONT_STYLES.serif;
  atlasObj.atlases.forEach((a, atlasIdx) => {
    drawAtlasGrid(a.ctx, style, atlasIdx, langMode);
    a.texture.needsUpdate = true;
  });
}

function drawAtlasGrid(ctx, style, atlasIdx, langMode) {
  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  for (let localIdx = 0; localIdx < CELLS_PER_ATLAS; localIdx++) {
    const langIdx = atlasIdx * CELLS_PER_ATLAS + localIdx;
    const col = localIdx % COLS;
    const row = Math.floor(localIdx / COLS);

    const phrase =
      langMode === 'english'
        ? style.variants[langIdx % style.variants.length]
        : LOVE_LANGUAGES[langIdx % LOVE_LANGUAGES.length].text;

    const centerX = col * CELL_W + CELL_W * 0.5;
    const centerY = row * CELL_H + CELL_H * 0.52;
    const maxW = CELL_W * 0.84;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Only apply letterSpacing to pure Latin/ASCII strings so complex scripts keep ligatures intact
    if ('letterSpacing' in ctx) {
      const isAscii = /^[\x20-\x7E]+$/.test(phrase);
      ctx.letterSpacing = isAscii && style.letterSpacing ? style.letterSpacing : '0px';
    }

    let fontSize = 44;
    ctx.font = style.fontSpec(fontSize);
    let measured = ctx.measureText(phrase).width;
    while (measured > maxW && fontSize > 18) {
      fontSize -= 2;
      ctx.font = style.fontSpec(fontSize);
      measured = ctx.measureText(phrase).width;
    }

    // Gentle stroke reinforcement keeps fine script/serif strokes sharp at distance
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.2, fontSize * 0.025);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.strokeText(phrase, centerX, centerY);

    ctx.fillStyle = '#ffffff';
    ctx.fillText(phrase, centerX, centerY);
    ctx.restore();
  }
}

/**
 * Returns UV bounds for a given language index (0..199).
 * vMin/vMax are offset by +1.0 for atlas 1 so the shader selects uAtlas1 cleanly.
 */
export function getLanguageCellUV(langIdx) {
  const safeIdx = ((langIdx % 200) + 200) % 200;
  const atlasIdx = Math.floor(safeIdx / CELLS_PER_ATLAS);
  const localIdx = safeIdx % CELLS_PER_ATLAS;
  const col = localIdx % COLS;
  const row = Math.floor(localIdx / COLS);

  const uPad = 0.012;
  const vPad = 0.0045;
  const uMin = col / COLS + uPad;
  const uMax = (col + 1) / COLS - uPad;

  // CanvasTexture flipY=true -> row 0 is top (v near 1.0)
  const vMax = 1.0 - row / ROWS - vPad + atlasIdx;
  const vMin = 1.0 - (row + 1) / ROWS + vPad + atlasIdx;

  return { uMin, uMax, vMin, vMax };
}
