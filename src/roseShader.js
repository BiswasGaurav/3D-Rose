import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aBudPos;
  attribute vec3 aScatterPos;
  attribute vec3 aBudNormal;
  attribute vec4 aMeta; // x: layerNorm, y: vOnPart, z: partType, w: randSeed
  attribute vec2 aEdge; // x: abs(u) across petal, y: isRimRow
  attribute vec3 aRibbonCenter;

  uniform float uTime;
  uniform float uBloom;
  uniform float uScatter;
  uniform vec3 uPointerPos;
  uniform float uPointerActive;
  uniform vec3 uPulseOrigin;
  uniform float uPulseAge;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec4 vMeta;
  varying vec2 vEdge;
  varying float vHoverGlow;
  varying float vPulseGlow;

  mat3 rotateAxis(vec3 axis, float angle) {
    axis = normalize(axis);
    float s = sin(angle);
    float c = cos(angle);
    float oc = 1.0 - c;
    return mat3(
      oc * axis.x * axis.x + c,           oc * axis.x * axis.y - axis.z * s, oc * axis.z * axis.x + axis.y * s,
      oc * axis.x * axis.y + axis.z * s,  oc * axis.y * axis.y + c,          oc * axis.y * axis.z - axis.x * s,
      oc * axis.z * axis.x - axis.y * s,  oc * axis.y * axis.z + axis.x * s, oc * axis.z * axis.z + c
    );
  }

  void main() {
    vUv = uv;
    vMeta = aMeta;
    vEdge = aEdge;

    float layerNorm = aMeta.x;
    float vOnPart = aMeta.y;
    float partType = aMeta.z;
    float rSeed = aMeta.w;

    // Staggered organic blooming: outer petals unfurl slightly ahead of inner bud core
    float localBloom = uBloom;
    if (partType < 0.5) {
      float delay = (1.0 - layerNorm) * 0.28;
      localBloom = smoothstep(delay, 1.0 - (1.0 - delay) * 0.08, uBloom);
    }

    vec3 basePos = mix(aBudPos, position, localBloom);
    vec3 baseNormal = normalize(mix(aBudNormal, normal, localBloom));

    // Gentle living breathing pulse (lub-dub cadence every ~3.4s)
    float beatPhase = mod(uTime * 0.55, 1.0);
    float beat = exp(-beatPhase * 6.5) * 0.65 + exp(-max(0.0, beatPhase - 0.16) * 8.0) * 0.45;
    if (partType < 0.5) {
      float breathScale = 1.0 + beat * 0.016 * (0.35 + 0.65 * layerNorm);
      basePos.xz *= breathScale;
      basePos.y += beat * 0.012 * vOnPart;
    }

    // Subtle organic breeze sway
    float swayHeight = clamp((basePos.y + 2.4) / 4.5, 0.0, 1.0);
    float breezeX = sin(uTime * 0.85 + basePos.y * 1.1 + rSeed * 0.5) * 0.032 * swayHeight * swayHeight;
    float breezeZ = cos(uTime * 0.68 + basePos.x * 1.3) * 0.024 * swayHeight * swayHeight;
    basePos.x += breezeX;
    basePos.z += breezeZ;

    // Interactive pointer hover ripple
    vHoverGlow = 0.0;
    if (uPointerActive > 0.01 && uScatter < 0.35) {
      float dPtr = distance(basePos, uPointerPos);
      float influence = smoothstep(0.62, 0.0, dPtr) * uPointerActive;
      basePos += baseNormal * influence * 0.065;
      vHoverGlow = influence;
    }

    // Heartbeat shockwave ring on click/tap
    vPulseGlow = 0.0;
    if (uPulseAge >= 0.0 && uPulseAge < 2.6) {
      float waveRadius = uPulseAge * 2.5;
      float dPulse = distance(basePos, uPulseOrigin);
      float ring = exp(-pow((dPulse - waveRadius) * 2.8, 2.0)) * (1.0 - uPulseAge / 2.6);
      basePos += baseNormal * ring * 0.045;
      vPulseGlow = ring;
    }

    // Whisper / Scatter vortex morphing (keeps each "I love you" phrase crisp & intact)
    if (uScatter > 0.001) {
      float scatterDelay = rSeed * 0.25;
      float tS = smoothstep(scatterDelay, 1.0, uScatter);
      float easeS = tS * tS * (3.0 - 2.0 * tS);

      // Rotate each ribbon cleanly around its own center
      vec3 localOffset = basePos - aRibbonCenter;
      vec3 rotAxis = vec3(
        sin(rSeed * 19.3),
        cos(rSeed * 31.7) + 0.5,
        sin(rSeed * 47.1)
      );
      float tumbleAngle = easeS * (2.5 + rSeed * 4.5) + uTime * 0.35 * easeS;
      mat3 rotM = rotateAxis(rotAxis, tumbleAngle);
      vec3 rotatedLocal = rotM * localOffset;
      baseNormal = normalize(rotM * baseNormal);

      // Swirl center around Y axis as it drifts into the galaxy
      vec3 targetPos = aScatterPos + rotatedLocal;
      float swirlAngle = easeS * (1.4 + rSeed * 1.2) + sin(uTime * 0.4 + rSeed * 6.28) * 0.12 * easeS;
      float cs = cos(swirlAngle);
      float sn = sin(swirlAngle);
      vec3 swirledTarget = vec3(
        targetPos.x * cs - targetPos.z * sn,
        targetPos.y + sin(uTime * 0.9 + rSeed * 12.0) * 0.09 * easeS,
        targetPos.x * sn + targetPos.z * cs
      );

      basePos = mix(basePos, swirledTarget, easeS);
    }

    vec4 worldPosition = modelMatrix * vec4(basePos, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * baseNormal);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas0;
  uniform sampler2D uAtlas1;
  uniform float uTime;
  uniform vec3 uPetalCore;
  uniform vec3 uPetalMid;
  uniform vec3 uPetalRim;
  uniform vec3 uPetalHighlight;
  uniform vec3 uStemDark;
  uniform vec3 uStemLight;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec4 vMeta;
  varying vec2 vEdge;
  varying float vHoverGlow;
  varying float vPulseGlow;

  void main() {
    float a0 = texture2D(uAtlas0, vUv).a;
    float a1 = texture2D(uAtlas1, vec2(vUv.x, vUv.y - 1.0)).a;
    float texAlpha = vUv.y < 1.0 ? a0 : a1;
    float fw = max(0.015, fwidth(texAlpha) * 0.72);
    float alpha = smoothstep(0.30 - fw, 0.30 + fw, texAlpha);

    if (alpha < 0.12) discard;

    float layerNorm = vMeta.x;
    float vOnPart = vMeta.y;
    float partType = vMeta.z;
    float rSeed = vMeta.w;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;

    float fresnel = pow(1.0 - max(0.0, dot(N, viewDir)), 2.2);

    // Soft studio key + fill lighting
    vec3 keyDir = normalize(vec3(0.55, 0.82, 0.65));
    vec3 rimDir = normalize(vec3(-0.6, 0.4, -0.75));
    float keyLight = max(0.0, dot(N, keyDir)) * 0.62 + 0.38;
    float backRim = pow(max(0.0, dot(N, rimDir)), 1.6) * 0.45;

    vec3 baseColor;
    float emissiveBoost = 0.0;

    if (partType < 0.5) {
      // PETALS: deep velvet shadows inside the cup -> luminous contour along curled rims & side edges
      float cupDepth = smoothstep(0.05, 0.94, vOnPart);
      float outerFactor = smoothstep(0.0, 1.0, layerNorm);
      float sideEdge = smoothstep(0.58, 0.94, vEdge.x);
      float tipMask = max(vEdge.y, smoothstep(0.86, 1.0, vOnPart));
      float contourMask = clamp(tipMask * 0.85 + sideEdge * 0.45, 0.0, 1.0);

      vec3 innerShade = mix(uPetalCore, uPetalMid, 0.16 + 0.74 * outerFactor);
      vec3 midShade = mix(innerShade, uPetalMid, cupDepth);
      vec3 rimShade = mix(midShade, uPetalRim, clamp(smoothstep(0.72, 1.0, vOnPart) + sideEdge * 0.35, 0.0, 1.0));

      // Strong inner-rose ambient occlusion so individual petals separate cleanly
      float innerAO = mix(0.28, 1.0, 0.22 + 0.78 * outerFactor) * mix(0.45, 1.0, cupDepth);
      baseColor = rimShade * innerAO * (0.62 + 0.44 * keyLight);

      // Crisp luminous rim light along curled upper lip & petal silhouette edges
      float rimEdge = contourMask * 0.65 + pow(fresnel, 1.6) * 0.3 + backRim * 0.2;
      baseColor = mix(baseColor, uPetalHighlight, clamp(rimEdge * 0.28, 0.0, 0.42));
      emissiveBoost = tipMask * 0.30 + sideEdge * 0.12 + fresnel * 0.14;
    } else if (partType < 1.5) {
      // SEPALS & CALYX
      baseColor = mix(uStemDark, uStemLight, 0.35 + 0.58 * vOnPart) * (0.68 + 0.42 * keyLight);
      baseColor = mix(baseColor, uPetalCore, smoothstep(0.75, 1.0, layerNorm) * 0.22);
      emissiveBoost = fresnel * 0.14;
    } else if (partType < 2.5) {
      // HELICAL STEM
      baseColor = mix(uStemDark, uStemLight, 0.3 + 0.65 * keyLight + fresnel * 0.3);
      emissiveBoost = 0.08 + fresnel * 0.12;
    } else if (partType < 3.5) {
      // THORNS (subtle crimson/rose-gold tip)
      baseColor = mix(uStemLight, uPetalMid, 0.48) * (0.72 + 0.38 * keyLight);
      emissiveBoost = 0.16 + fresnel * 0.16;
    } else {
      // LEAVES
      float veinGlow = smoothstep(0.25, 1.0, vOnPart);
      baseColor = mix(uStemDark, uStemLight, 0.28 + 0.68 * veinGlow) * (0.68 + 0.46 * keyLight);
      baseColor += uStemLight * fresnel * 0.26;
      emissiveBoost = 0.06 + fresnel * 0.18;
    }

    // Gentle living shimmer wave running slowly across phrases
    float shimmer = 0.5 + 0.5 * sin(uTime * 1.4 - vWorldPos.y * 2.2 + rSeed * 6.283);
    emissiveBoost += shimmer * 0.04;

    // Interactive cursor hover + heartbeat shockwave glow
    float interactiveGlow = vHoverGlow * 0.75 + vPulseGlow * 1.25;
    vec3 finalColor = baseColor * (1.0 + emissiveBoost) + uPetalHighlight * interactiveGlow * 0.75;

    // Keep text sharp while letting edges & pulse bloom softly
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export function createRoseMaterial(atlasTextures, palette) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas0: { value: atlasTextures[0] },
      uAtlas1: { value: atlasTextures[1] },
      uTime: { value: 0 },
      uBloom: { value: 1.0 },
      uScatter: { value: 0.0 },
      uPointerPos: { value: new THREE.Vector3() },
      uPointerActive: { value: 0.0 },
      uPulseOrigin: { value: new THREE.Vector3(0, 1.2, 0) },
      uPulseAge: { value: -1.0 },
      uPetalCore: { value: new THREE.Color(palette.petalCore) },
      uPetalMid: { value: new THREE.Color(palette.petalMid) },
      uPetalRim: { value: new THREE.Color(palette.petalRim) },
      uPetalHighlight: { value: new THREE.Color(palette.petalHighlight) },
      uStemDark: { value: new THREE.Color(palette.stemDark) },
      uStemLight: { value: new THREE.Color(palette.stemLight) },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    alphaTest: 0.15,
  });
}
