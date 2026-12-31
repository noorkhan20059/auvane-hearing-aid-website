import * as THREE from 'three';
import { clamp } from './math';

export interface RingBurst {
  active: boolean;
  startTime: number;
  duration: number;
  maxRadius: number;
  strength: number;
}

export interface BackdropSystem {
  bgScene: THREE.Scene;
  fgScene: THREE.Scene;
  orthoCamera: THREE.OrthographicCamera;
  ringsTarget: THREE.WebGLRenderTarget;
  ringsScene: THREE.Scene;
  resize: (width: number, height: number, dpr: number) => void;
  update: (params: {
    time: number;
    p: number;
    audioLevel: number;
    ringOpenSpread: number;
    sceneFade: number;
    isMobilePortrait: boolean;
    caseOffsetY: number;
    centerYFrac: number;
    burstProgress: number; // 0 = off, >0..1 expanding
    burstStrength: number;
  }) => void;
  renderBg: (renderer: THREE.WebGLRenderer) => void;
  renderFg: (renderer: THREE.WebGLRenderer) => void;
  dispose: () => void;
}

export function createBackdropSystem(
  width: number,
  height: number,
  dpr: number,
): BackdropSystem {
  const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // Sound rings rendered at 55% resolution into a dedicated RT and upscaled
  const rtW = Math.max(2, Math.floor(width * dpr * 0.55));
  const rtH = Math.max(2, Math.floor(height * dpr * 0.55));
  const ringsTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const quadGeo = new THREE.PlaneGeometry(2, 2);

  // 1) Low-res Sound Rings shader (rendered to ringsTarget)
  const ringsMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAspect: { value: width / Math.max(1, height) },
      uAlpha: { value: 1 },
      uAudio: { value: 0 },
      uSpread: { value: 1 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAspect;
      uniform float uAlpha;
      uniform float uAudio;
      uniform float uSpread;
      uniform vec2 uCenter;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 d = vUv - uCenter;
        d.x *= uAspect;
        float r0 = length(d);

        // Slow noise wobble of .035
        float wob = (noise(d * 3.8 + vec2(uTime * 0.14, -uTime * 0.11)) - 0.5) * 0.07;
        float r = max(0.0, r0 + wob) / max(0.15, uSpread);

        // Wave: sin(25r - .7 * time), shaped into soft blurred ridges
        float w = sin(25.0 * r - 0.7 * uTime);
        float ridge = pow(0.5 + 0.5 * w, 2.35);

        float fadeIn = smoothstep(0.13, 0.34, r0);
        float fadeOut = 1.0 - smoothstep(0.62, 1.22, r0);
        // Dark pool behind the case
        float pool = smoothstep(0.08, 0.28, r0);

        // Brighter at left and right than top and bottom
        vec2 dir = r0 > 1e-4 ? d / r0 : vec2(1.0, 0.0);
        float horizBias = 0.42 + 0.78 * (dir.x * dir.x);

        float energy = ridge * fadeIn * fadeOut * pool * horizBias * uAlpha;
        float boost = 1.0 + uAudio * 0.95;

        vec3 baseBrown = vec3(0.079, 0.056, 0.052);
        // Vignette slightly darker toward edges
        float vig = 1.0 - smoothstep(0.45, 1.45, r0 * 0.95);
        vec3 bg = baseBrown * (0.68 + 0.36 * vig);

        vec3 ringCol = vec3(0.28, 0.19, 0.15) * energy * boost;
        gl_FragColor = vec4(bg + ringCol, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  const ringsScene = new THREE.Scene();
  ringsScene.add(new THREE.Mesh(quadGeo, ringsMat));

  // 2) Main background scene: upscaled rings + triangle grid + sweeping light lines + dust + soft dots
  const bgScene = new THREE.Scene();

  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      tRings: { value: ringsTarget.texture },
      uTime: { value: 0 },
      uAspect: { value: width / Math.max(1, height) },
      uGridAlpha: { value: 0 },
      uFade: { value: 1 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tRings;
      uniform float uTime;
      uniform float uAspect;
      uniform float uGridAlpha;
      uniform float uFade;
      uniform vec2 uCenter;
      varying vec2 vUv;

      float triGrid(vec2 p) {
        // 3-direction very faint copper lines
        float d1 = abs(fract(p.y + 0.5) - 0.5);
        float d2 = abs(fract((p.x * 0.8660254 + p.y * 0.5) + 0.5) - 0.5);
        float d3 = abs(fract((-p.x * 0.8660254 + p.y * 0.5) + 0.5) - 0.5);
        float m = min(min(d1, d2), d3);
        return 1.0 - smoothstep(0.0, 0.022, m);
      }

      void main() {
        vec3 col = texture2D(tRings, vUv).rgb;

        // Triangle grid fading in between p .09 and .18
        if (uGridAlpha > 0.002) {
          vec2 uv = (vUv - 0.5);
          uv.x *= uAspect;
          // Slight perspective warp
          float persp = 1.0 / (1.0 + uv.y * 0.22);
          vec2 gp = uv * persp;
          // Turned slightly
          float ca = cos(0.24), sa = sin(0.24);
          gp = mat2(ca, -sa, sa, ca) * gp;
          // ~4.6 cells per screen height, drifting slowly
          gp = gp * 4.6 + vec2(uTime * 0.03, uTime * 0.022);
          float g = triGrid(gp);
          float edgeMask = 1.0 - smoothstep(0.25, 1.15, length(uv));
          vec3 copper = vec3(0.42, 0.26, 0.19);
          col += copper * g * 0.085 * uGridAlpha * (0.4 + 0.6 * edgeMask);
        }

        // Four bundles of six thin copper lines sweeping every 9s, staggered
        vec2 p = vUv - vec2(0.5);
        p.x *= uAspect;
        for (int b = 0; b < 4; b++) {
          float fb = float(b);
          float phase = fract((uTime + fb * 2.25) / 9.0);
          float sweepX = mix(-uAspect * 0.95, uAspect * 0.95, phase);
          float env = sin(phase * 3.14159265);
          env = env * env;
          float angle = -0.32 + fb * 0.19;
          vec2 dir = vec2(cos(angle), sin(angle));
          float curveY = p.x * dir.y + sin(p.x * 1.4 + fb) * 0.09;
          float distBundle = (p.x - sweepX) * 0.72 + (p.y - curveY) * 0.48;
          for (int i = 0; i < 6; i++) {
            float fi = float(i) - 2.5;
            float dLine = abs(distBundle - fi * 0.017);
            float line = 1.0 - smoothstep(0.0, 0.0026, dLine);
            float yMask = 1.0 - smoothstep(0.18, 0.75, abs(p.y - (fb - 1.5) * 0.18));
            col += vec3(0.95, 0.68, 0.52) * line * env * yMask * 0.036;
          }
        }

        gl_FragColor = vec4(col * uFade, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  bgScene.add(new THREE.Mesh(quadGeo, bgMat));

  // 3) Dust: 2,400 fine twinkling points gathered on the rings, mostly left/right
  const DUST_COUNT = 2400;
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustMeta = new Float32Array(DUST_COUNT * 3); // seed, radius, angle

  for (let i = 0; i < DUST_COUNT; i++) {
    // Concentrate horizontally (left & right wings)
    let angle = Math.random() * Math.PI * 2;
    if (Math.random() < 0.72) {
      const side = Math.random() < 0.5 ? 0 : Math.PI;
      angle = side + (Math.random() - 0.5) * 1.45;
    }
    const ringIdx = Math.floor(Math.random() * 6);
    const radius = 0.16 + ringIdx * 0.125 + (Math.random() - 0.5) * 0.065;
    dustPos[i * 3] = Math.cos(angle) * radius;
    dustPos[i * 3 + 1] = Math.sin(angle) * radius;
    dustPos[i * 3 + 2] = 0;

    dustMeta[i * 3] = Math.random() * 100;
    dustMeta[i * 3 + 1] = 0.5 + Math.random() * 1.3;
    dustMeta[i * 3 + 2] = radius;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aMeta', new THREE.BufferAttribute(dustMeta, 3));

  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAspect: { value: width / Math.max(1, height) },
      uDpr: { value: dpr },
      uAlpha: { value: 1 },
      uAudio: { value: 0 },
      uSpread: { value: 1 },
      uCenter: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      uniform float uTime;
      uniform float uAspect;
      uniform float uDpr;
      uniform float uSpread;
      uniform vec2 uCenter;
      varying float vTwinkle;
      varying float vFade;

      void main() {
        float seed = aMeta.x;
        float sizeMul = aMeta.y;
        float rad = aMeta.z;

        vec2 p = position.xy * uSpread;
        // Subtle ring-follow drift
        float ang = seed * 0.1 + uTime * 0.015 * (mod(seed, 2.0) > 1.0 ? 1.0 : -1.0);
        vec2 drift = vec2(cos(ang), sin(ang)) * 0.012;
        vec2 screenP = p + drift;
        screenP.x /= max(0.3, uAspect);
        screenP = screenP * 2.0 + uCenter;

        float tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 1.8 + seed * 3.7), 2.0);
        vTwinkle = tw;
        vFade = smoothstep(0.14, 0.30, rad) * (1.0 - smoothstep(0.68, 1.02, rad));

        gl_Position = vec4(screenP, 0.0, 1.0);
        gl_PointSize = (1.6 + sizeMul * 1.55) * uDpr;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform float uAudio;
      varying float vTwinkle;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        float a = soft * vTwinkle * vFade * uAlpha * (0.34 + uAudio * 0.45);
        vec3 col = vec3(1.0, 0.8, 0.68);
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  bgScene.add(dustPoints);

  // 4) Large soft drifting dots (60 points shown after section 1)
  const SOFT_COUNT = 60;
  const softPos = new Float32Array(SOFT_COUNT * 3);
  const softMeta = new Float32Array(SOFT_COUNT * 3); // speed, size, phase
  for (let i = 0; i < SOFT_COUNT; i++) {
    softPos[i * 3] = (Math.random() - 0.5) * 2.2;
    softPos[i * 3 + 1] = Math.random() * 2.2 - 1.1;
    softPos[i * 3 + 2] = 0;
    softMeta[i * 3] = 0.018 + Math.random() * 0.032;
    softMeta[i * 3 + 1] = 10 + Math.random() * 24;
    softMeta[i * 3 + 2] = Math.random() * Math.PI * 2;
  }
  const softGeo = new THREE.BufferGeometry();
  softGeo.setAttribute('position', new THREE.BufferAttribute(softPos, 3));
  softGeo.setAttribute('aMeta', new THREE.BufferAttribute(softMeta, 3));

  const softMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDpr: { value: dpr },
      uAlpha: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      uniform float uTime;
      uniform float uDpr;
      varying float vPhase;
      void main() {
        float spd = aMeta.x;
        float sz = aMeta.y;
        float ph = aMeta.z;
        float y = mod(position.y + 1.15 + uTime * spd, 2.3) - 1.15;
        float x = position.x + sin(uTime * 0.25 + ph) * 0.06;
        vPhase = 0.65 + 0.35 * sin(uTime * 0.6 + ph);
        gl_Position = vec4(x, y, 0.0, 1.0);
        gl_PointSize = sz * uDpr;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying float vPhase;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float soft = exp(-d * d * 3.8);
        float a = soft * vPhase * uAlpha * 0.065;
        gl_FragColor = vec4(vec3(1.0, 0.84, 0.72) * a, a);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const softPoints = new THREE.Points(softGeo, softMat);
  softPoints.frustumCulled = false;
  bgScene.add(softPoints);

  // 5) Foreground scene: scroll arc + burst ring + film grain (±1.7%)
  const fgScene = new THREE.Scene();

  const fgMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uP: { value: 0 },
      uAspect: { value: width / Math.max(1, height) },
      uRes: { value: new THREE.Vector2(width * dpr, height * dpr) },
      uDpr: { value: dpr },
      uArcAlpha: { value: 0 },
      uArcRadius: { value: 0.36 },
      uBurstProgress: { value: 0 },
      uBurstStrength: { value: 0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uP;
      uniform float uAspect;
      uniform vec2 uRes;
      uniform float uDpr;
      uniform float uArcAlpha;
      uniform float uArcRadius;
      uniform float uBurstProgress;
      uniform float uBurstStrength;
      uniform vec2 uCenter;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec2 uv = vUv - uCenter;
        uv.x *= uAspect;
        float r = length(uv);
        vec3 col = vec3(0.0);
        float alpha = 0.0;

        // Scroll arc: starts at 12 o'clock and grows clockwise (.965 * p)
        if (uArcAlpha > 0.002 && uP > 0.005) {
          float ang = atan(uv.x, uv.y); // 0 at 12 o'clock, clockwise positive
          if (ang < 0.0) ang += 6.2831853;
          float frac = ang / 6.2831853;
          float targetLen = clamp(uP * 0.965, 0.001, 0.965);

          float pxUnit = 1.0 / max(1.0, uRes.y / uDpr);
          float distRing = abs(r - uArcRadius);
          float coreLine = 1.0 - smoothstep(0.55 * pxUnit, 1.85 * pxUnit, distRing);
          float glowLine = exp(-distRing * distRing / (0.00018));

          if (frac <= targetLen) {
            // Soft tail fading from 0 at start to 1 at tip
            float tail = smoothstep(0.0, max(0.04, targetLen), frac);
            float lineA = (coreLine * 0.88 + glowLine * 0.22) * tail * uArcAlpha;
            col += vec3(1.0, 0.86, 0.76) * lineA;
            alpha += lineA;
          }

          // Bright dot at the tip
          float tipAng = targetLen * 6.2831853;
          vec2 tipPos = vec2(sin(tipAng), cos(tipAng)) * uArcRadius;
          float dTip = length(uv - tipPos);
          float dotCore = 1.0 - smoothstep(0.0015, 0.0055, dTip);
          float dotGlow = exp(-dTip * dTip * 5200.0);
          float tipA = (dotCore * 0.95 + dotGlow * 0.55) * uArcAlpha;
          col += vec3(1.0, 0.91, 0.84) * tipA;
          alpha += tipA;
        }

        // Expanding copper-white burst ring (case leave, core click, Start Again)
        if (uBurstProgress > 0.001 && uBurstProgress < 1.0 && uBurstStrength > 0.001) {
          float bR = mix(0.06, max(1.15, uAspect * 1.15), uBurstProgress);
          float dB = abs(r - bR);
          float bCore = 1.0 - smoothstep(0.0015, 0.012, dB);
          float bGlow = exp(-dB * dB * 900.0);
          float bFade = (1.0 - uBurstProgress) * (1.0 - smoothstep(0.0, 0.06, 0.0)) * uBurstStrength;
          float bA = (bCore * 0.85 + bGlow * 0.35) * bFade;
          col += vec3(1.0, 0.88, 0.78) * bA;
          alpha += bA;
        }

        // Film grain (~±1.7%)
        float grain = (hash(vUv * uRes + fract(uTime * 17.31) * 100.0) - 0.5) * 0.034;
        col += vec3(grain);
        float outA = clamp(alpha + abs(grain) * 0.85, 0.0, 1.0);
        gl_FragColor = vec4(col, outA);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  fgScene.add(new THREE.Mesh(quadGeo, fgMat));

  const resize = (w: number, h: number, newDpr: number) => {
    const aspect = w / Math.max(1, h);
    ringsTarget.setSize(
      Math.max(2, Math.floor(w * newDpr * 0.55)),
      Math.max(2, Math.floor(h * newDpr * 0.55)),
    );
    ringsMat.uniforms.uAspect.value = aspect;
    bgMat.uniforms.uAspect.value = aspect;
    dustMat.uniforms.uAspect.value = aspect;
    dustMat.uniforms.uDpr.value = newDpr;
    softMat.uniforms.uDpr.value = newDpr;
    fgMat.uniforms.uAspect.value = aspect;
    fgMat.uniforms.uRes.value.set(w * newDpr, h * newDpr);
    fgMat.uniforms.uDpr.value = newDpr;
  };

  const update: BackdropSystem['update'] = ({
    time,
    p,
    audioLevel,
    ringOpenSpread,
    sceneFade,
    isMobilePortrait,
    centerYFrac,
    burstProgress,
    burstStrength,
  }) => {
    // Sound rings belong to section 1 only, fade out p .08 to .17
    const ringsAlpha = (1 - clamp((p - 0.08) / 0.09, 0, 1)) * sceneFade;
    ringsMat.uniforms.uTime.value = time;
    ringsMat.uniforms.uAlpha.value = ringsAlpha;
    ringsMat.uniforms.uAudio.value = audioLevel;
    ringsMat.uniforms.uSpread.value = Math.max(0.18, ringOpenSpread);
    ringsMat.uniforms.uCenter.value.set(0.5, centerYFrac);

    // Triangle grid fades in p .09 to .18
    const gridAlpha = clamp((p - 0.09) / 0.09, 0, 1);
    bgMat.uniforms.uTime.value = time;
    bgMat.uniforms.uGridAlpha.value = gridAlpha;
    bgMat.uniforms.uFade.value = sceneFade;
    bgMat.uniforms.uCenter.value.set(0.5, centerYFrac);

    dustMat.uniforms.uTime.value = time;
    dustMat.uniforms.uAlpha.value = ringsAlpha;
    dustMat.uniforms.uAudio.value = audioLevel;
    dustMat.uniforms.uSpread.value = Math.max(0.18, ringOpenSpread);
    dustMat.uniforms.uCenter.value.set(0, (centerYFrac - 0.5) * 2);

    // Large soft dots appear after section 1
    softMat.uniforms.uTime.value = time;
    softMat.uniforms.uAlpha.value = clamp((p - 0.14) / 0.12, 0, 1) * sceneFade;

    // Scroll arc fades in p .10 to .16
    const arcAlpha = clamp((p - 0.1) / 0.06, 0, 1) * sceneFade;
    const aspect = fgMat.uniforms.uAspect.value as number;
    const arcRadius = isMobilePortrait
      ? Math.min(0.3, 0.43 * aspect)
      : 0.36;

    fgMat.uniforms.uTime.value = time;
    fgMat.uniforms.uP.value = p;
    fgMat.uniforms.uArcAlpha.value = arcAlpha;
    fgMat.uniforms.uArcRadius.value = arcRadius;
    fgMat.uniforms.uBurstProgress.value = burstProgress;
    fgMat.uniforms.uBurstStrength.value = burstStrength;
    fgMat.uniforms.uCenter.value.set(0.5, centerYFrac);
  };

  const renderBg = (renderer: THREE.WebGLRenderer) => {
    renderer.setRenderTarget(ringsTarget);
    renderer.render(ringsScene, orthoCamera);
    renderer.setRenderTarget(null);
    renderer.render(bgScene, orthoCamera);
  };

  const renderFg = (renderer: THREE.WebGLRenderer) => {
    renderer.autoClear = false;
    renderer.render(fgScene, orthoCamera);
    renderer.autoClear = true;
  };

  const dispose = () => {
    ringsTarget.dispose();
    quadGeo.dispose();
    ringsMat.dispose();
    bgMat.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    softGeo.dispose();
    softMat.dispose();
    fgMat.dispose();
  };

  return {
    bgScene,
    fgScene,
    orthoCamera,
    ringsTarget,
    ringsScene,
    resize,
    update,
    renderBg,
    renderFg,
    dispose,
  };
}
