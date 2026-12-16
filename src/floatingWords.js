import * as THREE from 'three';
import { getLanguageCellUV } from './textAtlas.js';

const AMBIENT_COUNT = 150;
const BURST_COUNT = 48;

export function createFloatingWordsSystem(atlasTextures, palette) {
  const group = new THREE.Group();

  // Base plane geometry for each tiny floating "I love you" phrase
  const baseGeo = new THREE.PlaneGeometry(0.38, 0.095);

  // =========================================================================
  // Ambient drifting embers across 200 languages
  // =========================================================================
  const ambientGeo = new THREE.InstancedBufferGeometry();
  ambientGeo.index = baseGeo.index;
  ambientGeo.attributes.position = baseGeo.attributes.position;
  ambientGeo.attributes.uv = baseGeo.attributes.uv;
  ambientGeo.instanceCount = AMBIENT_COUNT;

  const seeds = new Float32Array(AMBIENT_COUNT * 4);
  const uvRects = new Float32Array(AMBIENT_COUNT * 4);

  for (let i = 0; i < AMBIENT_COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.75 + Math.pow(Math.random(), 0.75) * 4.4;
    const yBase = -2.4 + Math.random() * 5.6;
    const speed = 0.12 + Math.random() * 0.22;

    seeds[i * 4 + 0] = angle;
    seeds[i * 4 + 1] = radius;
    seeds[i * 4 + 2] = yBase;
    seeds[i * 4 + 3] = speed;

    const { uMin, uMax, vMin, vMax } = getLanguageCellUV((i * 29) % 200);
    uvRects[i * 4 + 0] = uMin;
    uvRects[i * 4 + 1] = uMax;
    uvRects[i * 4 + 2] = vMin;
    uvRects[i * 4 + 3] = vMax;
  }

  ambientGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  ambientGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvRects, 4));

  const ambientMat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas0: { value: atlasTextures[0] },
      uAtlas1: { value: atlasTextures[1] },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(palette.emberColor) },
      uHighlight: { value: new THREE.Color(palette.petalHighlight) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;   // angle, radius, yBase, speed
      attribute vec4 aUvRect; // uMin, uMax, vMin, vMax
      uniform float uTime;

      varying vec2 vUv;
      varying float vAlpha;
      varying float vMix;

      void main() {
        float angle = aSeed.x + uTime * (0.045 + aSeed.w * 0.08);
        float radius = aSeed.y + sin(uTime * 0.5 + aSeed.x * 3.0) * 0.18;
        float y = mod(aSeed.z + uTime * aSeed.w + 2.6, 5.8) - 2.6;

        float fadeY = smoothstep(-2.6, -1.5, y) * smoothstep(3.2, 1.9, y);
        float twinkle = 0.45 + 0.55 * sin(uTime * 1.6 + aSeed.x * 7.0);
        vAlpha = fadeY * twinkle * 0.54;
        vMix = 0.5 + 0.5 * sin(aSeed.x * 5.0 + uTime);

        vec3 center = vec3(cos(angle) * radius, y, sin(angle) * radius);

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float tilt = sin(uTime * 0.7 + aSeed.x * 4.0) * 0.25;
        vec3 right = camRight * cos(tilt) + camUp * sin(tilt);
        vec3 up = -camRight * sin(tilt) + camUp * cos(tilt);

        float scale = 0.52 + 0.62 * fract(aSeed.x * 1.618);
        vec3 worldPos = center + right * (position.x * scale) + up * (position.y * scale);

        vUv = vec2(
          mix(aUvRect.x, aUvRect.y, uv.x),
          mix(aUvRect.z, aUvRect.w, uv.y)
        );

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas0;
      uniform sampler2D uAtlas1;
      uniform vec3 uColor;
      uniform vec3 uHighlight;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vMix;

      void main() {
        float a0 = texture2D(uAtlas0, vUv).a;
        float a1 = texture2D(uAtlas1, vec2(vUv.x, vUv.y - 1.0)).a;
        float texA = vUv.y < 1.0 ? a0 : a1;
        float a = texA * vAlpha;
        if (a < 0.015) discard;
        vec3 col = mix(uColor, uHighlight, vMix * 0.45);
        gl_FragColor = vec4(col * 1.15, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const ambientMesh = new THREE.Mesh(ambientGeo, ambientMat);
  ambientMesh.frustumCulled = false;
  group.add(ambientMesh);

  // =========================================================================
  // Interactive click-burst multilingual whispers
  // =========================================================================
  const burstGeo = new THREE.InstancedBufferGeometry();
  burstGeo.index = baseGeo.index;
  burstGeo.attributes.position = baseGeo.attributes.position;
  burstGeo.attributes.uv = baseGeo.attributes.uv;
  burstGeo.instanceCount = BURST_COUNT;

  const burstOrigins = new Float32Array(BURST_COUNT * 4);
  const burstVelocities = new Float32Array(BURST_COUNT * 4);
  const burstUvRects = new Float32Array(BURST_COUNT * 4);

  for (let i = 0; i < BURST_COUNT; i++) {
    burstOrigins[i * 4 + 3] = -999.0;
    const { uMin, uMax, vMin, vMax } = getLanguageCellUV((i * 41) % 200);
    burstUvRects[i * 4 + 0] = uMin;
    burstUvRects[i * 4 + 1] = uMax;
    burstUvRects[i * 4 + 2] = vMin;
    burstUvRects[i * 4 + 3] = vMax;
  }

  const originAttr = new THREE.InstancedBufferAttribute(burstOrigins, 4);
  const velAttr = new THREE.InstancedBufferAttribute(burstVelocities, 4);
  burstGeo.setAttribute('aOrigin', originAttr);
  burstGeo.setAttribute('aVel', velAttr);
  burstGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(burstUvRects, 4));

  const burstMat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas0: { value: atlasTextures[0] },
      uAtlas1: { value: atlasTextures[1] },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(palette.petalHighlight) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aOrigin;
      attribute vec4 aVel;
      attribute vec4 aUvRect;
      uniform float uTime;

      varying vec2 vUv;
      varying float vAlpha;

      void main() {
        float age = uTime - aOrigin.w;
        if (age < 0.0 || age > 2.8) {
          vAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float life = age / 2.8;
        vAlpha = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.45, 1.0, life));

        vec3 center = aOrigin.xyz + aVel.xyz * age + vec3(0.0, 0.18 * age * age, 0.0);
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float tilt = (aVel.x + aVel.z) * age * 0.6;
        vec3 right = camRight * cos(tilt) + camUp * sin(tilt);
        vec3 up = -camRight * sin(tilt) + camUp * cos(tilt);

        float scale = aVel.w * (0.7 + 0.5 * life);
        vec3 worldPos = center + right * (position.x * scale) + up * (position.y * scale);

        vUv = vec2(
          mix(aUvRect.x, aUvRect.y, uv.x),
          mix(aUvRect.z, aUvRect.w, uv.y)
        );
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas0;
      uniform sampler2D uAtlas1;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.001) discard;
        float a0 = texture2D(uAtlas0, vUv).a;
        float a1 = texture2D(uAtlas1, vec2(vUv.x, vUv.y - 1.0)).a;
        float texA = vUv.y < 1.0 ? a0 : a1;
        float a = texA * vAlpha;
        if (a < 0.015) discard;
        gl_FragColor = vec4(uColor * 1.35, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const burstMesh = new THREE.Mesh(burstGeo, burstMat);
  burstMesh.frustumCulled = false;
  group.add(burstMesh);

  let nextBurstIdx = 0;

  function spawnBurst(worldPoint, currentTime, count = 14) {
    for (let i = 0; i < count; i++) {
      const idx = nextBurstIdx;
      nextBurstIdx = (nextBurstIdx + 1) % BURST_COUNT;

      const theta = Math.random() * Math.PI * 2;
      const speed = 0.25 + Math.random() * 0.55;

      burstOrigins[idx * 4 + 0] = worldPoint.x + (Math.random() - 0.5) * 0.14;
      burstOrigins[idx * 4 + 1] = worldPoint.y + (Math.random() - 0.5) * 0.14;
      burstOrigins[idx * 4 + 2] = worldPoint.z + (Math.random() - 0.5) * 0.14;
      burstOrigins[idx * 4 + 3] = currentTime + i * 0.015;

      burstVelocities[idx * 4 + 0] = Math.cos(theta) * speed;
      burstVelocities[idx * 4 + 1] = 0.22 + Math.random() * 0.48;
      burstVelocities[idx * 4 + 2] = Math.sin(theta) * speed;
      burstVelocities[idx * 4 + 3] = 0.72 + Math.random() * 0.55;
    }
    originAttr.needsUpdate = true;
    velAttr.needsUpdate = true;
  }

  function update(time) {
    ambientMat.uniforms.uTime.value = time;
    burstMat.uniforms.uTime.value = time;
  }

  function setPalette(newPalette) {
    ambientMat.uniforms.uColor.value.set(newPalette.emberColor);
    ambientMat.uniforms.uHighlight.value.set(newPalette.petalHighlight);
    burstMat.uniforms.uColor.value.set(newPalette.petalHighlight);
  }

  return { group, spawnBurst, update, setPalette };
}
