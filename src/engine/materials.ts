import * as THREE from 'three';

export interface AuvaneMaterials {
  pearl: THREE.MeshPhysicalMaterial;
  pearlCase: THREE.MeshPhysicalMaterial;
  pearlLid: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshStandardMaterial;
  metalCase: THREE.MeshStandardMaterial;
  silicone: THREE.MeshStandardMaterial;
  siliconeFade: THREE.MeshStandardMaterial;
  tray: THREE.MeshStandardMaterial;
  lidLining: THREE.MeshPhysicalMaterial;
  capLining: THREE.MeshStandardMaterial;
  darkWell: THREE.MeshStandardMaterial;
  copperDisc: THREE.MeshStandardMaterial;
  darkGroove: THREE.MeshStandardMaterial;
  goldChip: THREE.MeshStandardMaterial;
  darkPin: THREE.MeshStandardMaterial;
  statusLight: THREE.MeshStandardMaterial;
  touchDot: THREE.MeshStandardMaterial;
  coreMarble: THREE.ShaderMaterial;
  coreHalo: THREE.ShaderMaterial;
  caseEdgeGlow: THREE.LineBasicMaterial;
  caseRevealUniform: { value: number };
  dispose: () => void;
}

/**
 * Subtle brushed-metal linear roughness / bump CanvasTexture.
 */
function createBrushedCopperTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#a98c79';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  for (let r = 2; r < size * 0.55; r += 1.4) {
    const shade = 152 + Math.floor(Math.sin(r * 0.85) * 14 + ((r * 13) % 11) - 5);
    ctx.strokeStyle = `rgba(${shade}, ${Math.floor(shade * 0.83)}, ${Math.floor(shade * 0.71)}, 0.45)`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Patches a physical/standard material with a vertical light-build reveal
 * used during the "Start again" reconstruction animation.
 */
function patchBuildReveal(
  mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  revealUniform: { value: number },
  edgeColorHex: string,
): void {
  const edgeCol = new THREE.Color(edgeColorHex);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = revealUniform;
    shader.uniforms.uEdgeColor = { value: edgeCol };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vLocalBuildPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vLocalBuildPos = position;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uReveal;
         uniform vec3 uEdgeColor;
         varying vec3 vLocalBuildPos;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uReveal < 0.999) {
           float normY = clamp((vLocalBuildPos.y + 2.9) / 5.8, 0.0, 1.0);
           float cutoff = uReveal * 1.18;
           if (normY > cutoff) discard;
           float band = smoothstep(cutoff - 0.14, cutoff, normY);
           gl_FragColor.rgb += uEdgeColor * band * 2.2 * (1.0 - smoothstep(0.9, 1.0, uReveal));
         }
         #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `auvane-build-reveal-${edgeColorHex}`;
}

export function createAuvaneMaterials(maxAnisotropy: number): AuvaneMaterials {
  const caseRevealUniform = { value: 1 };
  const brushedTex = createBrushedCopperTexture();
  brushedTex.anisotropy = Math.min(maxAnisotropy, 8);

  // Pearl ceramic: roughness .36, clearcoat .55, clearcoatRoughness .22, env .8
  const pearl = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d5d1cf'),
    metalness: 0.0,
    roughness: 0.36,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.8,
  });

  const pearlCase = pearl.clone();
  patchBuildReveal(pearlCase, caseRevealUniform, '#ffd9c2');

  const pearlLid = pearl.clone();
  patchBuildReveal(pearlLid, caseRevealUniform, '#ffd9c2');

  // Champagne metal: metalness 1, roughness .27, env 1.25
  const metal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e3c8b4'),
    metalness: 1.0,
    roughness: 0.27,
    envMapIntensity: 1.25,
  });

  const metalCase = metal.clone();
  patchBuildReveal(metalCase, caseRevealUniform, '#ffd9c2');

  // Silicone: roughness .3, solid, no clearcoat, transparent only so it can fade
  const silicone = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#dcd4ce'),
    metalness: 0.0,
    roughness: 0.3,
    envMapIntensity: 0.65,
  });

  const siliconeFade = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#dcd4ce'),
    metalness: 0.0,
    roughness: 0.3,
    envMapIntensity: 0.65,
    transparent: true,
    opacity: 1.0,
  });

  // Case tray: matte #9f9691, roughness .5
  const tray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9f9691'),
    metalness: 0.0,
    roughness: 0.5,
    envMapIntensity: 0.5,
  });
  patchBuildReveal(tray, caseRevealUniform, '#ffc49a');

  // Case lid glossy lining #d8d0ca
  const lidLining = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d8d0ca'),
    metalness: 0.0,
    roughness: 0.22,
    clearcoat: 0.65,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.72,
  });
  patchBuildReveal(lidLining, caseRevealUniform, '#ffc49a');

  // Grey-brown cap lining inside cut
  const capLining = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#665c57'),
    metalness: 0.0,
    roughness: 0.55,
    envMapIntensity: 0.45,
  });

  // Dark well inside cut body
  const darkWell = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1c1513'),
    metalness: 0.1,
    roughness: 0.75,
    envMapIntensity: 0.2,
  });

  // Brushed copper disc stack (#a98c79)
  const copperDisc = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a98c79'),
    map: brushedTex,
    metalness: 0.92,
    roughness: 0.34,
    envMapIntensity: 1.15,
  });

  // Dark grooves (#2f2622)
  const darkGroove = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2f2622'),
    metalness: 0.45,
    roughness: 0.52,
    envMapIntensity: 0.5,
  });

  // Rounded gold chip plate (#c99a4e)
  const goldChip = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c99a4e'),
    metalness: 0.95,
    roughness: 0.28,
    envMapIntensity: 1.35,
  });

  const darkPin = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#231d1a'),
    metalness: 0.6,
    roughness: 0.45,
    envMapIntensity: 0.4,
  });

  const statusLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff2e6'),
    emissive: new THREE.Color('#ffdcc2'),
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0,
  });

  const touchDot = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff4ea'),
    emissive: new THREE.Color('#ffd8bc'),
    emissiveIntensity: 1.65,
    roughness: 0.22,
    metalness: 0,
  });

  // Animated marble glowing core lens shader
  const coreMarble = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGlow: { value: 0 },
      uHover: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      uniform float uHover;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = (vUv - 0.5) * 4.2;
        float t = uTime * 0.22;
        // Domain-warped marble noise drifting slowly
        vec2 q = vec2(fbm(p + vec2(t, -t * 0.6)), fbm(p + vec2(5.2, 1.3) - t * 0.5));
        float n = fbm(p + 2.4 * q + vec2(t * 0.4, 2.0));
        float vein = abs(sin((p.x + p.y * 0.7 + n * 3.8) * 3.2));
        float veinMask = smoothstep(0.0, 0.26, vein);

        vec3 cream = vec3(1.0, 0.955, 0.9);
        vec3 copper = vec3(0.88, 0.64, 0.49);
        vec3 col = mix(copper * 0.92, cream, veinMask);

        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(1.0 - max(0.0, dot(viewDir, normalize(vNormal))), 2.2);
        col += vec3(1.0, 0.84, 0.72) * fresnel * 0.35;

        float intensity = 0.55 + uGlow * 1.45 + uHover * 0.75;
        gl_FragColor = vec4(col * intensity, 1.0);
      }
    `,
    toneMapped: false,
  });

  // Soft additive halo behind the glowing core (3 units wide, #ffc49a)
  const coreHalo = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uHover: { value: 0 },
      uColor: { value: new THREE.Color('#ffc49a') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uHover;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * 2.0);
        float g = exp(-d * d * 3.4) * smoothstep(1.0, 0.05, d);
        float a = g * uOpacity * (0.58 + uHover * 0.35);
        gl_FragColor = vec4(uColor * a * 1.25, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const caseEdgeGlow = new THREE.LineBasicMaterial({
    color: new THREE.Color('#ffcba6'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const allMaterials: THREE.Material[] = [
    pearl,
    pearlCase,
    pearlLid,
    metal,
    metalCase,
    silicone,
    siliconeFade,
    tray,
    lidLining,
    capLining,
    darkWell,
    copperDisc,
    darkGroove,
    goldChip,
    darkPin,
    statusLight,
    touchDot,
    coreMarble,
    coreHalo,
    caseEdgeGlow,
  ];

  return {
    pearl,
    pearlCase,
    pearlLid,
    metal,
    metalCase,
    silicone,
    siliconeFade,
    tray,
    lidLining,
    capLining,
    darkWell,
    copperDisc,
    darkGroove,
    goldChip,
    darkPin,
    statusLight,
    touchDot,
    coreMarble,
    coreHalo,
    caseEdgeGlow,
    caseRevealUniform,
    dispose: () => {
      brushedTex.dispose();
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
