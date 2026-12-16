import * as THREE from 'three';
import { getLanguageCellUV } from './textAtlas.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.399963 rad (137.508 deg)

/**
 * Evaluates a point on a parametric 3D rose petal surface.
 * u in [-1, 1] (left to right), v in [0, 1] (base to tip).
 * openAmount in [0, 1] (0 = tight bud, 1 = lush full bloom).
 */
function evaluatePetalPoint(petalIdx, totalPetals, u, v, openAmount) {
  const p = petalIdx / Math.max(1, totalPetals - 1); // 0 = inner core, 1 = outer guard
  const theta = petalIdx * GOLDEN_ANGLE;

  // Classic hybrid-tea rose proportions:
  // Inner spiral petals stand tall & slender; mid petals cup deeply; outer guard petals step down & flare
  const height =
    p < 0.25
      ? 0.94 + 0.14 * (p / 0.25)
      : p < 0.72
      ? 1.08 + 0.10 * Math.sin(((p - 0.25) / 0.47) * Math.PI)
      : 1.08 - 0.10 * ((p - 0.72) / 0.28);

  const maxWidth = 0.28 + 0.86 * Math.pow(p, 0.72);
  const baseRadius = 0.012 + 0.24 * Math.pow(p, 1.38);

  // Obovate rounded rose petal profile with subtle heart dip at tip for outer petals
  const envV = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.58)), 0.78);
  const heartDip = 1.0 - 0.055 * p * Math.exp(-u * u * 10.0) * Math.pow(v, 3.0);
  const halfWidth = maxWidth * (0.14 + 0.86 * envV) * (0.58 + 0.42 * v);

  // Tilt angle from vertical axis (+Y): tight upright cone in center -> wide flared outer guard petals
  const budTilt = 0.04 + 0.20 * Math.pow(p, 1.15);
  const openTilt =
    p < 0.24
      ? 0.06 + 0.82 * p
      : 0.26 + 1.20 * Math.pow((p - 0.24) / 0.76, 0.88);
  const tilt = THREE.MathUtils.lerp(budTilt, openTilt, openAmount);

  // Cup curvature around the vertical petal centerline
  const budWrap = (1.72 - 0.55 * p) * (0.45 + 0.55 * envV);
  const openWrap = (1.50 - 0.76 * Math.pow(p, 0.7)) * (0.38 + 0.62 * envV);
  const wrap = THREE.MathUtils.lerp(budWrap, openWrap, openAmount);

  // Radial cupping belly: bows outward mid-petal and hugs inward slightly before the curled rim
  const cupWave = Math.sin(Math.PI * Math.pow(v, 0.72)) - 0.18 * Math.pow(v, 3.0) * (1.0 - p * 0.6);
  const belly =
    cupWave *
    (1.0 - 0.65 * u * u) *
    THREE.MathUtils.lerp(0.10, 0.24 + 0.12 * p, openAmount);

  // Signature S-curve reflexed petal lip curl at the top rim (v > 0.64)
  const lipT = Math.max(0, (v - 0.64) / 0.36);
  const lipCurl =
    Math.pow(lipT, 2.1) *
    (0.03 + 0.34 * Math.pow(p, 0.95)) *
    openAmount *
    (0.55 + 0.45 * u * u);

  // Gentle organic asymmetry per petal
  const asymWave =
    Math.sin(petalIdx * 2.17 + u * 2.2) * 0.014 * v * (0.25 + 0.75 * p);

  // Tiered yBase so inner spiral core forms a proud rounded dome above outer flared petals
  const s = v * height * heartDip;
  const rAxis = baseRadius + Math.sin(tilt) * s + belly + lipCurl;
  const yBase = 1.24 - 0.50 * Math.pow(p, 0.92);
  const y = yBase + Math.cos(tilt) * s - lipCurl * 0.34 + asymWave;

  // Angular sweep around center
  const arcHalfAngle = Math.atan2(halfWidth, Math.max(0.16, rAxis)) * (0.74 + 0.36 * wrap);
  const angle = theta + u * arcHalfAngle;

  // Slight inward curl at lateral edges in bud state for overlapping spiral feel
  const spiralTwist = (1.0 - openAmount) * 0.22 * (1.0 - p * 0.5) * u;
  const rFinal = rAxis * (1.0 - 0.05 * u * u * (1.0 - openAmount)) + spiralTwist * 0.04;

  const x = rFinal * Math.sin(angle);
  const z = rFinal * Math.cos(angle);

  return new THREE.Vector3(x, y, z);
}

function evaluatePetalNormal(petalIdx, totalPetals, u, v, openAmount) {
  const eps = 0.015;
  const p0 = evaluatePetalPoint(petalIdx, totalPetals, u, v, openAmount);
  const pu = evaluatePetalPoint(petalIdx, totalPetals, Math.min(1, u + eps), v, openAmount);
  const pv = evaluatePetalPoint(petalIdx, totalPetals, u, Math.min(1, v + eps), openAmount);
  const du = pu.sub(p0);
  const dv = pv.sub(p0);
  // Cross product pointing outward from petal outer surface
  return new THREE.Vector3().crossVectors(dv, du).normalize();
}

/**
 * Evaluates a point along the S-curved stem spline. t in [0, 1] from top (receptacle) to bottom.
 */
function evaluateStemCenter(t) {
  const y = THREE.MathUtils.lerp(0.76, -2.42, t);
  const x = Math.sin(t * Math.PI * 1.15) * 0.16 - 0.06 * t;
  const z = Math.cos(t * Math.PI * 0.85) * 0.06 - 0.06;
  return new THREE.Vector3(x, y, z);
}

function evaluateStemFrame(t) {
  const dt = 0.004;
  const p0 = evaluateStemCenter(Math.max(0, t - dt));
  const p1 = evaluateStemCenter(Math.min(1, t + dt));
  const tangent = p1.sub(p0).normalize(); // points downward
  const upRef = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(upRef, tangent).normalize();
  const forward = new THREE.Vector3().crossVectors(tangent, right).normalize();
  return { center: evaluateStemCenter(t), tangent, right, forward };
}

/**
 * Builds the complete 3D rose BufferGeometry composed exclusively of curved "I love you" ribbons.
 * Part types encoded in aMeta.x:
 *   0.0 = Petal
 *   1.0 = Sepal / Receptacle
 *   2.0 = Stem
 *   3.0 = Thorn
 *   4.0 = Leaf
 */
export function buildTypographicRoseGeometry() {
  const positions = [];
  const budPositions = [];
  const scatterPositions = [];
  const normals = [];
  const budNormals = [];
  const uvs = [];
  const colors = []; // (layerNorm, vOnPart, partType, randomSeed)
  const edges = []; // (uEdgeNorm, isRimRow)
  const ribbonCenters = []; // (cx, cy, cz) for clean per-phrase tumbling in scatter mode
  const indices = [];
  const faceToLang = [];

  let vertexCount = 0;
  let ribbonCount = 0;

  // Pseudo-random deterministic generator so rose layout is reproducible & balanced
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  /**
   * Appends one curved ribbon mapped to one of the 200 languages in the atlas.
   * samplerOpen(s, h) -> { pos, normal } where s in [0, 1] along text width, h in [-0.5, 0.5] text height
   */
  function addCurvedRibbon({
    segments = 5,
    samplerOpen,
    samplerBud,
    layerNorm,
    vOnPart,
    partType,
    isRim = 0,
    uRange = [-1, 1],
    scatterRadiusScale = 1.0,
  }) {
    const rSeed = rand();
    // Stride 37 (coprime to 200) ensures every single one of the 200 languages appears cleanly across adjacent petals
    const langIdx = (ribbonCount * 37) % 200;
    ribbonCount++;
    const { uMin, uMax, vMin, vMax } = getLanguageCellUV(langIdx);

    // Compute ribbon center in open space for scatter rotation & origin
    const centerSample = samplerOpen(0.5, 0.0);
    const cPos = centerSample.pos;

    // Deterministic swirling galaxy target for "Whisper / Scatter" mode
    const galaxyAngle = rSeed * Math.PI * 2 + layerNorm * Math.PI * 3.0;
    const galaxyR = (1.6 + rand() * 3.4) * scatterRadiusScale;
    const galaxyY = (rand() - 0.35) * 4.4 + (1.0 - partType * 0.22);
    const scatterOffset = new THREE.Vector3(
      Math.cos(galaxyAngle) * galaxyR - cPos.x,
      galaxyY - cPos.y,
      Math.sin(galaxyAngle) * galaxyR - cPos.z
    );

    const startVertex = vertexCount;

    for (let seg = 0; seg <= segments; seg++) {
      const s = seg / segments;
      const uTex = THREE.MathUtils.lerp(uMin, uMax, s);

      for (let row = 0; row <= 1; row++) {
        const h = row === 0 ? -0.5 : 0.5;
        const vTex = row === 0 ? vMin : vMax;

        const openS = samplerOpen(s, h);
        const budS = samplerBud ? samplerBud(s, h) : openS;

        positions.push(openS.pos.x, openS.pos.y, openS.pos.z);
        budPositions.push(budS.pos.x, budS.pos.y, budS.pos.z);
        scatterPositions.push(
          openS.pos.x + scatterOffset.x,
          openS.pos.y + scatterOffset.y,
          openS.pos.z + scatterOffset.z
        );

        normals.push(openS.normal.x, openS.normal.y, openS.normal.z);
        budNormals.push(budS.normal.x, budS.normal.y, budS.normal.z);

        uvs.push(uTex, vTex);
        colors.push(layerNorm, vOnPart, partType, rSeed);
        const uPetal = THREE.MathUtils.lerp(uRange[0], uRange[1], s);
        edges.push(Math.abs(uPetal), isRim);
        ribbonCenters.push(cPos.x, cPos.y, cPos.z);

        vertexCount++;
      }
    }

    for (let seg = 0; seg < segments; seg++) {
      const i0 = startVertex + seg * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      indices.push(i0, i2, i1);
      indices.push(i1, i2, i3);
      faceToLang.push(langIdx, langIdx);
    }
  }

  // =========================================================================
  // 1. ROSE PETALS (34 phyllotactic petals sculpted entirely from "I love you")
  // =========================================================================
  const TOTAL_PETALS = 34;

  for (let pIdx = 0; pIdx < TOTAL_PETALS; pIdx++) {
    const pNorm = pIdx / (TOTAL_PETALS - 1);
    const numRows = pIdx < 8 ? 6 : pIdx < 18 ? 7 : 8;

    for (let r = 0; r < numRows; r++) {
      const vStart = pIdx < 8 ? 0.12 : 0.20;
      const vCenter = THREE.MathUtils.lerp(vStart, 0.94, r / (numRows - 1));
      const isRimRow = r === numRows - 1;

      // Sleeker rim row with more segments so curved petal arches are silky smooth
      const vSpan = isRimRow ? 0.070 : 0.088 + 0.01 * (1.0 - pNorm * 0.25);

      // Wider rows split cleanly into 2 "I love you" phrases side by side so words stay big & legible
      let phrasesInRow = 1;
      if (pNorm > 0.34 && vCenter > 0.44) phrasesInRow = 2;

      const uEdge = 0.92;
      const gap = phrasesInRow > 1 ? 0.065 : 0.0;
      const totalSpan = uEdge * 2 - gap * (phrasesInRow - 1);
      const phraseUWidth = totalSpan / phrasesInRow;

      for (let k = 0; k < phrasesInRow; k++) {
        const uStart = -uEdge + k * (phraseUWidth + gap);
        const uEnd = uStart + phraseUWidth;

        // Slight normal micro-offset for rim row so it catches crisp highlight
        const normalLift = isRimRow ? 0.004 : 0.001 * (r % 2);
        const variantIdx = (pIdx + r + k) % 4;

        addCurvedRibbon({
          segments: isRimRow ? 8 : phrasesInRow === 1 ? 6 : 5,
          layerNorm: pNorm,
          vOnPart: isRimRow ? 1.0 : vCenter,
          partType: 0.0,
          isRim: isRimRow ? 1.0 : 0.0,
          uRange: [uStart, uEnd],
          variantIdx,
          samplerOpen: (s, h) => {
            const u = THREE.MathUtils.lerp(uStart, uEnd, s);
            const v = THREE.MathUtils.clamp(vCenter + h * vSpan, 0.05, 0.99);
            const pos = evaluatePetalPoint(pIdx, TOTAL_PETALS, u, v, 1.0);
            const normal = evaluatePetalNormal(pIdx, TOTAL_PETALS, u, v, 1.0);
            pos.addScaledVector(normal, normalLift);
            return { pos, normal };
          },
          samplerBud: (s, h) => {
            const u = THREE.MathUtils.lerp(uStart, uEnd, s);
            const v = THREE.MathUtils.clamp(vCenter + h * vSpan, 0.05, 0.99);
            const pos = evaluatePetalPoint(pIdx, TOTAL_PETALS, u, v, 0.0);
            const normal = evaluatePetalNormal(pIdx, TOTAL_PETALS, u, v, 0.0);
            pos.addScaledVector(normal, normalLift);
            return { pos, normal };
          },
        });
      }
    }
  }

  // =========================================================================
  // 2. CALYX RECEPTACLE & 5 REFLEXED SEPALS
  // =========================================================================
  // Receptacle bowl under the bloom made of 3 horizontal rings of "I love you"
  for (let ring = 0; ring < 3; ring++) {
    const tRing = ring / 2;
    const yC = THREE.MathUtils.lerp(0.73, 0.62, tRing);
    const rC = THREE.MathUtils.lerp(0.21, 0.10, tRing);
    const count = ring === 0 ? 5 : 4;

    for (let i = 0; i < count; i++) {
      const a0 = (i / count) * Math.PI * 2 + ring * 0.4;
      const a1 = a0 + (Math.PI * 2) / count * 0.88;
      addCurvedRibbon({
        segments: 4,
        layerNorm: 0.25 + tRing * 0.4,
        vOnPart: 1.0 - tRing * 0.4,
        partType: 1.0,
        variantIdx: (ring + i) % 4,
        samplerOpen: (s, h) => {
          const a = THREE.MathUtils.lerp(a0, a1, s);
          const y = yC + h * 0.055;
          const r = rC + (h < 0 ? -0.012 : 0.012);
          const pos = new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a));
          const normal = new THREE.Vector3(Math.sin(a), -0.35, Math.cos(a)).normalize();
          return { pos, normal };
        },
      });
    }
  }

  // 5 graceful curved sepals cradling the base of the petals
  for (let sep = 0; sep < 5; sep++) {
    const baseAngle = (sep / 5) * Math.PI * 2 + 0.3;
    const sepalRows = 5;

    for (let r = 0; r < sepalRows; r++) {
      const t = (r + 0.5) / sepalRows; // 0 = base, 1 = pointed tip
      const width = 0.17 * (1.0 - Math.pow(t, 1.25)) + 0.04;
      const archR = 0.14 + t * 0.46;
      const archY = 0.72 + Math.sin(t * Math.PI * 0.7) * 0.05 - t * 0.25;

      addCurvedRibbon({
        segments: 4,
        layerNorm: t,
        vOnPart: 0.4 + 0.6 * t,
        partType: 1.0,
        variantIdx: (sep + r) % 4,
        samplerOpen: (s, h) => {
          const u = (s - 0.5) * 2.0;
          const span = width * 0.5;
          const radial = new THREE.Vector3(Math.sin(baseAngle), 0, Math.cos(baseAngle));
          const tangent = new THREE.Vector3(Math.cos(baseAngle), 0, -Math.sin(baseAngle));
          const pos = new THREE.Vector3(
            radial.x * (archR + h * 0.04) + tangent.x * (u * span),
            archY + h * 0.045 - u * u * 0.02,
            radial.z * (archR + h * 0.04) + tangent.z * (u * span)
          );
          const normal = new THREE.Vector3(radial.x, 0.55 - t * 0.7, radial.z).normalize();
          return { pos, normal };
        },
      });
    }
  }

  // =========================================================================
  // 3. HELICAL STEM WOVEN FROM "I love you"
  // =========================================================================
  const stemStrands = 4;
  const stemPhrasesPerStrand = 26;

  for (let strand = 0; strand < stemStrands; strand++) {
    const strandPhase = (strand / stemStrands) * Math.PI * 2;
    for (let segIdx = 0; segIdx < stemPhrasesPerStrand; segIdx++) {
      const t0 = segIdx / stemPhrasesPerStrand;
      const t1 = (segIdx + 0.9) / stemPhrasesPerStrand;

      addCurvedRibbon({
        segments: 4,
        layerNorm: (t0 + t1) * 0.5,
        vOnPart: 0.6 + 0.4 * ((segIdx % 3) / 2),
        partType: 2.0,
        variantIdx: (strand + segIdx) % 4,
        samplerOpen: (s, h) => {
          const t = THREE.MathUtils.lerp(t0, t1, s);
          const { center, right, forward } = evaluateStemFrame(t);
          const stemR = 0.058 + 0.015 * Math.sin(t * Math.PI) + 0.025 * Math.exp(-t * 14.0);
          const theta = strandPhase + t * Math.PI * 5.2;
          const radial = new THREE.Vector3()
            .addScaledVector(right, Math.sin(theta))
            .addScaledVector(forward, Math.cos(theta))
            .normalize();
          const along = new THREE.Vector3()
            .addScaledVector(right, Math.cos(theta))
            .addScaledVector(forward, -Math.sin(theta))
            .normalize();

          const pos = center
            .clone()
            .addScaledVector(radial, stemR)
            .addScaledVector(along, h * 0.036);
          return { pos, normal: radial };
        },
      });
    }
  }

  // =========================================================================
  // 4. SCULPTED THORNS MADE OF "I love you"
  // =========================================================================
  const thornSpecs = [
    { t: 0.18, angle: 0.8 },
    { t: 0.34, angle: 3.1 },
    { t: 0.50, angle: 5.2 },
    { t: 0.66, angle: 1.7 },
    { t: 0.82, angle: 4.1 },
  ];

  thornSpecs.forEach((thorn, idx) => {
    const { center, tangent, right, forward } = evaluateStemFrame(thorn.t);
    const outDir = new THREE.Vector3()
      .addScaledVector(right, Math.sin(thorn.angle))
      .addScaledVector(forward, Math.cos(thorn.angle))
      .normalize();
    // Curve slightly downward like a real rose thorn
    const tipDir = outDir.clone().addScaledVector(tangent, 0.38).normalize();
    const sideDir = new THREE.Vector3().crossVectors(tangent, outDir).normalize();

    for (let layer = 0; layer < 2; layer++) {
      const sign = layer === 0 ? 1 : -1;
      addCurvedRibbon({
        segments: 3,
        layerNorm: 0.85,
        vOnPart: 0.85,
        partType: 3.0,
        variantIdx: (idx + layer) % 4,
        samplerOpen: (s, h) => {
          const base = center.clone().addScaledVector(outDir, 0.055);
          const pos = base
            .addScaledVector(tipDir, s * 0.15)
            .addScaledVector(tangent, (1.0 - s) * h * 0.032 - s * s * 0.025)
            .addScaledVector(sideDir, sign * (1.0 - s) * 0.022);
          return { pos, normal: sideDir.clone().multiplyScalar(sign) };
        },
      });
    }
  });

  // =========================================================================
  // 5. COMPOUND SERRATED ROSE LEAVES MADE OF "I love you"
  // =========================================================================
  const leafBranches = [
    { t: 0.28, yaw: -0.22, pitch: 0.22, scale: 1.05 },
    { t: 0.54, yaw: 2.92, pitch: 0.20, scale: 1.12 },
    { t: 0.74, yaw: -0.58, pitch: 0.16, scale: 0.85 },
  ];

  leafBranches.forEach((branch, bIdx) => {
    const { center, right, forward } = evaluateStemFrame(branch.t);
    const branchDir = new THREE.Vector3(
      Math.cos(branch.yaw),
      branch.pitch,
      Math.sin(branch.yaw)
    ).normalize();
    const branchSide = new THREE.Vector3(
      -Math.sin(branch.yaw),
      0,
      Math.cos(branch.yaw)
    ).normalize();
    const branchUp = new THREE.Vector3().crossVectors(branchSide, branchDir).normalize();

    const origin = center.clone().addScaledVector(
      new THREE.Vector3(branchDir.x, 0, branchDir.z).normalize(),
      0.065
    );

    // Petiole (leaf stalk) formed by 4 chained "I love you" phrases
    for (let k = 0; k < 4; k++) {
      const p0 = k / 4;
      const p1 = (k + 0.92) / 4;
      addCurvedRibbon({
        segments: 3,
        layerNorm: 0.2 + p0 * 0.4,
        vOnPart: 0.5,
        partType: 4.0,
        variantIdx: (bIdx + k) % 4,
        samplerOpen: (s, h) => {
          const t = THREE.MathUtils.lerp(p0, p1, s);
          const len = 0.52 * branch.scale * t;
          const droop = -0.09 * t * t;
          const pos = origin
            .clone()
            .addScaledVector(branchDir, len)
            .addScaledVector(branchUp, droop + h * 0.025)
            .addScaledVector(branchSide, h * 0.015);
          return { pos, normal: branchUp };
        },
      });
    }

    // 3 leaflets per branch: terminal leaflet + 2 lateral leaflets
    const leaflets = [
      { attachT: 1.0, yawOffset: 0.0, size: 0.58 * branch.scale, roll: 0.0 },
      { attachT: 0.55, yawOffset: 1.05, size: 0.42 * branch.scale, roll: 0.2 },
      { attachT: 0.55, yawOffset: -1.05, size: 0.42 * branch.scale, roll: -0.2 },
    ];

    leaflets.forEach((lf, lIdx) => {
      const attachPoint = origin
        .clone()
        .addScaledVector(branchDir, 0.52 * branch.scale * lf.attachT)
        .addScaledVector(branchUp, -0.09 * lf.attachT * lf.attachT);

      const lfDir = branchDir
        .clone()
        .multiplyScalar(Math.cos(lf.yawOffset))
        .addScaledVector(branchSide, Math.sin(lf.yawOffset))
        .addScaledVector(branchUp, -0.08)
        .normalize();
      const lfSide = new THREE.Vector3().crossVectors(branchUp, lfDir).normalize();
      const lfUp = new THREE.Vector3().crossVectors(lfDir, lfSide).normalize();

      // 8 rows of curved "I love you" forming the pointed rose leaflet blade
      const bladeRows = 8;
      for (let r = 0; r < bladeRows; r++) {
        const vT = (r + 0.6) / (bladeRows + 0.4); // along leaflet length
        const bladeHalfW =
          lf.size * 0.42 * Math.sin(Math.PI * Math.pow(vT, 0.65)) * (1.0 - 0.15 * vT);
        const spanPhrases = bladeHalfW > 0.14 ? 2 : 1;

        for (let sp = 0; sp < spanPhrases; sp++) {
          const u0 = spanPhrases === 1 ? -0.92 : sp === 0 ? -0.95 : 0.05;
          const u1 = spanPhrases === 1 ? 0.92 : sp === 0 ? -0.05 : 0.95;

          addCurvedRibbon({
            segments: 3,
            layerNorm: vT,
            vOnPart: 0.35 + 0.65 * Math.sin(Math.PI * vT),
            partType: 4.0,
            variantIdx: (bIdx + lIdx + r + sp) % 4,
            samplerOpen: (s, h) => {
              const u = THREE.MathUtils.lerp(u0, u1, s);
              const along = vT * lf.size + h * 0.042 + Math.abs(u) * 0.03 * lf.size;
              const across = u * bladeHalfW;
              // Gentle V-fold along midrib + natural downward tip droop
              const vFold = Math.abs(u) * 0.045 * lf.size - 0.09 * vT * vT * lf.size;
              const pos = attachPoint
                .clone()
                .addScaledVector(lfDir, along)
                .addScaledVector(lfSide, across)
                .addScaledVector(lfUp, vFold + lf.roll * u * 0.04);
              return { pos, normal: lfUp };
            },
          });
        }
      }
    });
  });

  // Assemble BufferGeometry
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aBudPos', new THREE.Float32BufferAttribute(budPositions, 3));
  geometry.setAttribute('aScatterPos', new THREE.Float32BufferAttribute(scatterPositions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aBudNormal', new THREE.Float32BufferAttribute(budNormals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aMeta', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 2));
  geometry.setAttribute('aRibbonCenter', new THREE.Float32BufferAttribute(ribbonCenters, 3));
  geometry.setIndex(indices);
  geometry.userData.faceToLang = new Uint8Array(faceToLang);
  geometry.computeBoundingSphere();

  return geometry;
}
