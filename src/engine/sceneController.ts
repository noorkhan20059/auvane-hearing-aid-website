import * as THREE from 'three';
import { AuvaneAudio, RoomMode } from './audio';
import { createBackdropSystem } from './backdrop';
import { CHOREO, LabelId, REST_POINTS } from './config';
import { buildDirectLights, buildStudioEnvironment } from './environment';
import { buildChargingCase } from './geometry/chargingCase';
import { buildHearingAid } from './geometry/hearingAid';
import { createAuvaneMaterials } from './materials';
import {
  SpringState,
  clamp,
  easeInOutCubic,
  easeInOutExpo,
  easeInOutSine,
  easeOutExpo,
  invLerp,
  lerp,
  smoothstep,
  stepCriticalSpring,
} from './math';

export interface ProjectedAnchor {
  x: number;
  y: number;
  visible: boolean;
}

export interface FrameSnapshot {
  p: number;
  bootTime: number;
  booted: boolean;
  restartActive: boolean;
  restartTime: number;
  isMobilePortrait: boolean;
  viewportW: number;
  viewportH: number;
  unitPx: number;
  centerX: number;
  centerY: number;
  anchors: Record<LabelId, ProjectedAnchor>;
  soundHintVisible: boolean;
  startAgainVisible: boolean;
  scrollFraction: number;
  cursorMode: 'default' | 'pointer';
}

export interface SceneCallbacks {
  onReady: () => void;
  onFrame: (snap: FrameSnapshot) => void;
  onSoundToggle?: (enabled: boolean) => void;
}

interface GlideAnim {
  startP: number;
  targetP: number;
  startTime: number;
  duration: number;
  easing: (t: number) => number;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class AuvaneSceneController {
  private readonly mount: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  private readonly reducedMotion: boolean;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly blurScene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly stageGroup: THREE.Group;
  private readonly env: ReturnType<typeof buildStudioEnvironment>;
  private readonly materials: ReturnType<typeof createAuvaneMaterials>;
  private readonly caseRig: ReturnType<typeof buildChargingCase>;
  private readonly aidA: ReturnType<typeof buildHearingAid>;
  private readonly aidB: ReturnType<typeof buildHearingAid>;
  private readonly backdrop: ReturnType<typeof createBackdropSystem>;
  private readonly audio: AuvaneAudio;

  // Offscreen Gaussian blur pass for Aid B in Section 3 (soft focus)
  private blurRtA: THREE.WebGLRenderTarget;
  private blurRtB: THREE.WebGLRenderTarget;
  private readonly blurScenePass: THREE.Scene;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly blurCompScene: THREE.Scene;
  private readonly blurCompMat: THREE.ShaderMaterial;
  private readonly blurQuadGeo: THREE.PlaneGeometry;

  // Pre-allocated math helpers (zero GC inside render loop)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _q1 = new THREE.Quaternion();
  private readonly _q2 = new THREE.Quaternion();
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _pointerNdc = new THREE.Vector2(99, 99);

  // Viewport
  private width = 1440;
  private height = 900;
  private dpr = 1;
  private isMobilePortrait = false;
  private disposed = false;

  // Timing & scroll state
  private frameId = 0;
  private lastNow = 0;
  private elapsedTime = 0;
  private bootTime = 0;
  private ready = false;
  private booted = false;

  private scrollTarget = 0;
  private lastScrollTarget = 0;
  private scrollDirection = 1;
  private lastScrollInputTime = 0;
  private spring: SpringState = { value: 0, velocity: 0 };
  private glide: GlideAnim | null = null;
  private uiBlocked = false;

  // Start-again locked sequence
  private restartActive = false;
  private restartTime = 0;
  private readonly restartDuration = 3.05;

  // Interaction states
  private mouseX = 0;
  private mouseY = 0;
  private leanX = 0;
  private leanY = 0;
  private hoveredCaseAid: 'none' | 'A' | 'B' = 'none';
  private hoveredCaseBody = false;
  private hoveredCore = false;
  private hoverCoreAmount = 0;
  private aidALift = 0;
  private aidBLift = 0;
  private caseDip = 0;
  private touchTiltTargetX = 0;
  private touchTiltTargetY = 0;
  private touchTiltX = 0;
  private touchTiltY = 0;

  private burstStart = -10;
  private burstDuration = 1.25;
  private burstPeak = 0;

  private lastRaycastTime = 0;
  private cursorMode: 'default' | 'pointer' = 'default';
  private soundUsedOnce = false;

  // Snapshot buffer reused every frame
  private readonly snap: FrameSnapshot = {
    p: 0,
    bootTime: 0,
    booted: false,
    restartActive: false,
    restartTime: 0,
    isMobilePortrait: false,
    viewportW: 1440,
    viewportH: 900,
    unitPx: 1,
    centerX: 720,
    centerY: 450,
    anchors: {
      pearl: { x: 0, y: 0, visible: false },
      wire: { x: 0, y: 0, visible: false },
      volume: { x: 0, y: 0, visible: false },
      mode: { x: 0, y: 0, visible: false },
      link: { x: 0, y: 0, visible: false },
      core: { x: 0, y: 0, visible: false },
      chip: { x: 0, y: 0, visible: false },
    },
    soundHintVisible: true,
    startAgainVisible: false,
    scrollFraction: 0,
    cursorMode: 'default',
  };

  constructor(mount: HTMLElement, callbacks: SceneCallbacks) {
    this.mount = mount;
    this.callbacks = callbacks;
    this.reducedMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches ?? false;
    this.isSoftwareGl = detectSoftwareGl();

    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);

    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.dpr = this.isSoftwareGl
      ? 1.0
      : Math.min(window.devicePixelRatio || 1, 1.5);
    this.isMobilePortrait = this.width < this.height * 0.95;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.domElement.setAttribute(
      'aria-label',
      'Two pearl hearing aids and their charging case in 3D',
    );
    this.renderer.domElement.setAttribute('role', 'img');
    this.mount.appendChild(this.renderer.domElement);

    // Camera: 26° FOV, placed so exactly 10 world units fill screen height
    const fov = 26;
    const camZ = 5 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
    this.camera = new THREE.PerspectiveCamera(
      fov,
      this.width / this.height,
      0.5,
      100,
    );
    this.camera.position.set(0, 0, camZ);
    this.camera.lookAt(0, 0, 0);

    // Scenes & shared studio environment
    this.scene = new THREE.Scene();
    this.blurScene = new THREE.Scene();
    this.env = buildStudioEnvironment(this.renderer);
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.62;
    this.blurScene.environment = this.env.texture;
    this.blurScene.environmentIntensity = 0.62;

    buildDirectLights(this.scene);
    buildDirectLights(this.blurScene);

    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    // Materials & models
    this.materials = createAuvaneMaterials(
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    this.caseRig = buildChargingCase(this.materials);
    this.aidA = buildHearingAid(this.materials, true);
    this.aidB = buildHearingAid(this.materials, false);
    this.aidB.setMirrorX(true);

    this.stageGroup.add(this.caseRig.root);
    this.stageGroup.add(this.aidA.root);
    this.stageGroup.add(this.aidB.root);

    // Backdrop & foreground shaders
    this.backdrop = createBackdropSystem(this.width, this.height, this.dpr);

    // Soft-focus blur targets for Aid B (half-res for speed and creaminess)
    const bw = Math.max(2, Math.floor(this.width * this.dpr * 0.5));
    const bh = Math.max(2, Math.floor(this.height * this.dpr * 0.5));
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    };
    this.blurRtA = new THREE.WebGLRenderTarget(bw, bh, rtOpts);
    this.blurRtB = new THREE.WebGLRenderTarget(bw, bh, rtOpts);
    this.blurQuadGeo = new THREE.PlaneGeometry(2, 2);

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
        uRes: { value: new THREE.Vector2(bw, bh) },
        uRadius: { value: 6.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tInput;
        uniform vec2 uDir;
        uniform vec2 uRes;
        uniform float uRadius;
        varying vec2 vUv;

        void main() {
          vec2 stepUv = uDir * (uRadius / uRes);
          vec4 acc = texture2D(tInput, vUv) * 0.227027;
          acc += texture2D(tInput, vUv + stepUv * 1.3846) * 0.316216;
          acc += texture2D(tInput, vUv - stepUv * 1.3846) * 0.316216;
          acc += texture2D(tInput, vUv + stepUv * 3.2308) * 0.070270;
          acc += texture2D(tInput, vUv - stepUv * 3.2308) * 0.070270;
          gl_FragColor = acc;
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.blurScenePass = new THREE.Scene();
    this.blurScenePass.add(new THREE.Mesh(this.blurQuadGeo, this.blurMat));

    this.blurCompMat = new THREE.ShaderMaterial({
      uniforms: {
        tBlur: { value: this.blurRtA.texture },
        uDim: { value: 0.55 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tBlur;
        uniform float uDim;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tBlur, vUv);
          // Slightly lift contrast and dim to 55% while preserving transparent background
          gl_FragColor = vec4(c.rgb * uDim, c.a * 0.92);
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.blurCompScene = new THREE.Scene();
    this.blurCompScene.add(new THREE.Mesh(this.blurQuadGeo, this.blurCompMat));

    // Audio
    this.audio = new AuvaneAudio();

    // Bind events
    this.bindEvents();

    // Pre-warm every pose behind the solid loading screen so nothing hitches on scroll
    this.prewarmPoses();

    // Start loop
    this.ready = true;
    this.lastNow = performance.now();
    this.callbacks.onReady();

    if (this.reducedMotion) {
      this.booted = true;
      this.bootTime = 10;
    }

    this.tick();
  }

  private prewarmPoses(): void {
    const testPoses = [0, 0.14, 0.3, 0.45, 0.56, 0.7, 0.82, 0.94, 1.0];
    let maxFrameMs = 0;

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore
      }
    }

    // Draw every pose once behind the solid loader and time the heaviest ones
    for (const poseP of testPoses) {
      this.applyPose(poseP, 2.0, 0, 1.0, false, 0);
      const t0 = performance.now();
      this.renderFrame(poseP, poseP === 0.56 ? 0.6 : 0, 1.0, 0.5);
      const dt = performance.now() - t0;
      if (poseP >= 0.5 && dt > maxFrameMs) maxFrameMs = dt;
    }

    // Lower pixel ratio once if heaviest frame took > 11ms (never below 0.8)
    if (!this.isSoftwareGl && maxFrameMs > 11 && this.dpr > 0.85) {
      this.dpr = Math.max(0.8, this.dpr * 0.78);
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(this.width, this.height, false);
      this.backdrop.resize(this.width, this.height, this.dpr);
      this.resizeBlurTargets();
    }

    // Reset to opening state p = 0
    this.applyPose(0, 0, 0, this.reducedMotion ? 1 : 0, false, 0);
  }

  private resizeBlurTargets(): void {
    const bw = Math.max(2, Math.floor(this.width * this.dpr * 0.5));
    const bh = Math.max(2, Math.floor(this.height * this.dpr * 0.5));
    this.blurRtA.setSize(bw, bh);
    this.blurRtB.setSize(bw, bh);
    this.blurMat.uniforms.uRes.value.set(bw, bh);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('scroll', this.onScroll, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('click', this.onStageClick);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('wheel', this.onUserScrollIntent, { passive: true });
    window.addEventListener('touchstart', this.onUserScrollIntent, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onResize = (): void => {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.isMobilePortrait = this.width < this.height * 0.95;

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.backdrop.resize(this.width, this.height, this.dpr);
    this.resizeBlurTargets();
  };

  private getMaxScroll(): number {
    return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }

  private onScroll = (): void => {
    if (this.restartActive) {
      window.scrollTo(0, 0);
      return;
    }
    const maxS = this.getMaxScroll();
    const frac = clamp(window.scrollY / maxS, 0, 1);
    if (Math.abs(frac - this.lastScrollTarget) > 0.0002) {
      this.scrollDirection = frac >= this.lastScrollTarget ? 1 : -1;
      this.lastScrollTarget = frac;
      this.scrollTarget = frac;
      this.lastScrollInputTime = this.elapsedTime;
    }
  };

  private onUserScrollIntent = (): void => {
    // Immediate takeover from any automatic rest-point or menu glide
    if (this.glide) {
      this.glide = null;
    }
    this.lastScrollInputTime = this.elapsedTime;
  };

  private onPointerMove = (e: PointerEvent): void => {
    const nx = (e.clientX / this.width) * 2 - 1;
    const ny = -(e.clientY / this.height) * 2 + 1;
    this.mouseX = nx;
    this.mouseY = ny;
    this._pointerNdc.set(nx, ny);
  };

  private onVisibility = (): void => {
    this.audio.handleVisibilityChange(document.hidden);
    if (!document.hidden) {
      this.lastNow = performance.now();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.uiBlocked || this.restartActive) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
      if (tag === 'BUTTON' && e.key === ' ') return;
      e.preventDefault();
      this.stepRestPoint(1);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      this.stepRestPoint(-1);
    }
  };

  private onStageClick = (e: MouseEvent): void => {
    if (this.uiBlocked || this.restartActive) return;
    // Ignore clicks on UI buttons, panels, links
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, [role="dialog"], .auvane-scrollbar-track')) {
      return;
    }

    const p = this.spring.value;

    // Clicking the open case travels to section 2
    if (p < 0.14 && (this.hoveredCaseAid !== 'none' || this.hoveredCaseBody)) {
      this.navigateTo(0.3);
      return;
    }

    // Clicking the glowing core flares it and sends out a burst ring
    if (p > 0.72 && p < 0.9 && this.hoveredCore) {
      this.triggerBurst(1.15, 1.0);
      this.hoverCoreAmount = 1.6;
      return;
    }

    // Section 1: click on empty stage starts sound if not used once
    if (p < 0.1 && !this.soundUsedOnce) {
      this.toggleSound();
    }
  };

  public setUiBlocked(blocked: boolean): void {
    this.uiBlocked = blocked;
  }

  public setTouchHoverTilt(tilt: [number, number] | null): void {
    if (tilt) {
      this.touchTiltTargetX = tilt[0];
      this.touchTiltTargetY = tilt[1];
    } else {
      this.touchTiltTargetX = 0;
      this.touchTiltTargetY = 0;
    }
  }

  public toggleSound(): boolean {
    this.soundUsedOnce = true;
    const on = this.audio.toggle();
    this.callbacks.onSoundToggle?.(on);
    return on;
  }

  public setVolumeStep(step: number): void {
    this.audio.setVolumeStep(step);
  }

  public setRoomMode(mode: RoomMode): void {
    this.audio.setMode(mode);
  }

  public triggerBurst(duration = 1.15, strength = 0.85): void {
    this.burstStart = this.elapsedTime;
    this.burstDuration = duration;
    this.burstPeak = strength;
  }

  public navigateTo(targetP: number): void {
    const clamped = clamp(targetP, 0, 1);
    if (this.reducedMotion) {
      this.glide = null;
      this.scrollTarget = clamped;
      this.lastScrollTarget = clamped;
      this.spring.value = clamped;
      this.spring.velocity = 0;
      window.scrollTo(0, clamped * this.getMaxScroll());
      return;
    }
    const dist = Math.abs(clamped - this.spring.value);
    const duration = Math.min(3.0, 1.0 + 3.4 * dist);
    this.glide = {
      startP: this.spring.value,
      targetP: clamped,
      startTime: this.elapsedTime,
      duration,
      easing: easeInOutCubic,
    };
  }

  public stepRestPoint(dir: 1 | -1): void {
    const cur = this.glide ? this.glide.targetP : this.spring.value;
    let target = cur;
    if (dir === 1) {
      target = REST_POINTS.find((rp) => rp > cur + 0.025) ?? 1;
    } else {
      const prevs = REST_POINTS.filter((rp) => rp < cur - 0.025);
      target = prevs.length ? prevs[prevs.length - 1] : 0;
    }
    if (Math.abs(target - cur) < 0.005) return;
    if (this.reducedMotion) {
      this.navigateTo(target);
      return;
    }
    const dist = Math.abs(target - this.spring.value);
    const duration = Math.min(1.8, 0.75 + 5 * dist);
    this.glide = {
      startP: this.spring.value,
      targetP: target,
      startTime: this.elapsedTime,
      duration,
      easing: easeInOutSine,
    };
  }

  public scrollToFraction(frac: number): void {
    if (this.restartActive) return;
    this.glide = null;
    const c = clamp(frac, 0, 1);
    window.scrollTo(0, c * this.getMaxScroll());
    this.scrollTarget = c;
    this.lastScrollTarget = c;
    this.lastScrollInputTime = this.elapsedTime;
  }

  public startAgain(): void {
    if (this.restartActive) return;
    if (this.reducedMotion) {
      window.scrollTo(0, 0);
      this.glide = null;
      this.scrollTarget = 0;
      this.lastScrollTarget = 0;
      this.spring.value = 0;
      this.spring.velocity = 0;
      return;
    }
    this.glide = null;
    this.restartActive = true;
    this.restartTime = 0;
    document.body.style.overflow = 'hidden';
  }

  private checkRestPointSnap(): void {
    if (this.reducedMotion || this.glide || this.restartActive || this.uiBlocked) return;
    const idleFor = this.elapsedTime - this.lastScrollInputTime;
    if (idleFor < 0.14) return;

    const p = this.scrollTarget;
    if (p <= 0.002 || p >= 0.998) return;

    for (let i = 0; i < REST_POINTS.length - 1; i++) {
      const a = REST_POINTS[i];
      const b = REST_POINTS[i + 1];
      if (p > a + 0.004 && p < b - 0.004) {
        const span = b - a;
        const frac = (p - a) / span;
        let target: number;
        if (this.scrollDirection >= 0) {
          target = frac < 0.04 ? a : b;
        } else {
          target = 1 - frac < 0.04 ? b : a;
        }
        const dist = Math.abs(target - this.spring.value);
        if (dist < 0.003) return;
        this.glide = {
          startP: this.spring.value,
          targetP: target,
          startTime: this.elapsedTime,
          duration: Math.min(1.8, 0.75 + 5 * dist),
          easing: easeInOutSine,
        };
        return;
      }
    }
  }

  private updateRaycast(p: number): void {
    if (this.elapsedTime - this.lastRaycastTime < 0.045 || this.uiBlocked) return;
    this.lastRaycastTime = this.elapsedTime;

    this._raycaster.setFromCamera(this._pointerNdc, this.camera);
    let nextCursor: 'default' | 'pointer' = 'default';

    // Open case hover (section 1)
    if (p < 0.14 && !this.restartActive) {
      const prevAid = this.hoveredCaseAid;
      const hitsA = this._raycaster.intersectObject(this.aidA.hitProxy, false);
      const hitsB = this._raycaster.intersectObject(this.aidB.hitProxy, false);
      const hitsCase = this._raycaster.intersectObject(this.caseRig.hitProxy, false);

      if (hitsA.length > 0) {
        this.hoveredCaseAid = 'A';
        nextCursor = 'pointer';
      } else if (hitsB.length > 0) {
        this.hoveredCaseAid = 'B';
        nextCursor = 'pointer';
      } else {
        this.hoveredCaseAid = 'none';
      }

      this.hoveredCaseBody = hitsCase.length > 0;
      if (this.hoveredCaseBody) nextCursor = 'pointer';

      // Leaving an aid makes the case dip slightly and sends a bright ring outwards
      if (prevAid !== 'none' && this.hoveredCaseAid === 'none') {
        this.caseDip = 1.0;
        this.triggerBurst(1.15, 0.65);
      }
    } else {
      this.hoveredCaseAid = 'none';
      this.hoveredCaseBody = false;
    }

    // Core hover (section 4)
    if (p > 0.72 && p < 0.9 && this.aidA.coreMesh && !this.restartActive) {
      const hitsCore = this._raycaster.intersectObject(this.aidA.coreMesh, false);
      this.hoveredCore = hitsCore.length > 0;
      if (this.hoveredCore) nextCursor = 'pointer';
    } else {
      this.hoveredCore = false;
    }

    this.cursorMode = nextCursor;
  }

  /**
   * Computes and applies the complete 3D pose of Case, Aid A, and Aid B.
   * Returns blurFactor (0..1) for Aid B and ringSpread for opening rings.
   */
  private applyPose(
    p: number,
    time: number,
    dt: number,
    overrideLidOpen: number | null,
    isRestart: boolean,
    restartT: number,
  ): { blurFactor: number; ringSpread: number; centerYFrac: number; sceneFade: number } {
    const mobile = this.isMobilePortrait;
    const ch = mobile ? CHOREO.mobile : CHOREO.desktop;

    // Scene center shifts up by 1.2 world units on mobile portrait and scales to fit case
    const caseScaleFit = mobile ? Math.min(1, (this.width / this.height) * 1.18) : 1;
    const centerYWorld = mobile ? 1.2 : 0;
    const centerYFrac = 0.5 + centerYWorld / 10;

    // Cursor lean (up to .05 sideways, .035 up/down)
    const leanK = dt > 0 ? 1 - Math.exp(-5.5 * dt) : 1;
    this.leanX = lerp(this.leanX, this.mouseX * 0.05, leanK);
    this.leanY = lerp(this.leanY, -this.mouseY * 0.035, leanK);

    this.stageGroup.position.set(0, centerYWorld, 0);
    this.stageGroup.scale.setScalar(caseScaleFit);
    this.stageGroup.rotation.set(this.leanY, this.leanX, 0);

    // Smooth hover lifts & case dip
    const smoothK = dt > 0 ? 1 - Math.exp(-8 * dt) : 1;
    this.aidALift = lerp(this.aidALift, this.hoveredCaseAid === 'A' ? 0.34 : 0, smoothK);
    this.aidBLift = lerp(this.aidBLift, this.hoveredCaseAid === 'B' ? 0.34 : 0, smoothK);
    this.caseDip = lerp(this.caseDip, 0, dt > 0 ? 1 - Math.exp(-4.5 * dt) : 1);
    this.hoverCoreAmount = lerp(this.hoverCoreAmount, this.hoveredCore ? 1.0 : 0, smoothK);
    this.touchTiltX = lerp(this.touchTiltX, this.touchTiltTargetX, smoothK);
    this.touchTiltY = lerp(this.touchTiltY, this.touchTiltTargetY, smoothK);

    // Opening choreography (at p ≈ 0)
    let bootRiseOffset = 0;
    let bootLidOpen = 1;
    let ringSpread = 1;
    let sceneFade = 1;

    if (!this.reducedMotion && !isRestart && overrideLidOpen === null) {
      sceneFade = clamp(this.bootTime / 0.8, 0, 1);
      // .15s: closed case rises from below, settles in 1.25s (easeOutExpo)
      const riseT = clamp((this.bootTime - 0.15) / 1.25, 0, 1);
      bootRiseOffset = (1 - easeOutExpo(riseT)) * -8.5;
      // .75s: lid opens in 1.15s (easeInOutExpo)
      const lidT = clamp((this.bootTime - 0.75) / 1.15, 0, 1);
      bootLidOpen = easeInOutExpo(lidT);
      // Rings spread from center as lid opens
      ringSpread = lerp(0.28, 1.0, easeOutExpo(clamp((this.bootTime - 0.7) / 1.4, 0, 1)));
    } else if (overrideLidOpen !== null) {
      bootLidOpen = overrideLidOpen;
    }

    // Start-again choreography (3.05s locked sequence)
    if (isRestart) {
      // Pair glides from p=1 pose back to case cradles (0..1.1s)
      const backT = easeInOutCubic(clamp(restartT / 1.1, 0, 1));
      // Case builds itself out of glowing edges from .25 to 1.35s
      const buildT = clamp((restartT - 0.25) / 1.1, 0, 1);
      const edgeGlow =
        restartT < 0.25
          ? 0
          : restartT < 1.35
            ? Math.sin(buildT * Math.PI) * 0.95 + 0.25 * (1 - buildT)
            : Math.max(0, 1 - (restartT - 1.35) / 0.45) * 0.25;
      const lidOpen = easeInOutExpo(clamp((restartT - 1.45) / 1.05, 0, 1));

      this.caseRig.root.visible = restartT >= 0.2;
      this.caseRig.root.position.set(0, 0, 0);
      this.caseRig.root.rotation.set(0, 0, 0);
      this.caseRig.setLidOpen(lidOpen);
      this.caseRig.setBuildProgress(buildT, edgeGlow);

      // Move aids into cradle positions
      const caseWorldScale = 0.53;
      const cradleX = 1.3 * caseWorldScale;
      const cradleY = -0.16 * caseWorldScale;
      const cradleZ = 0.02 * caseWorldScale;
      const cradleScale = 0.475 * caseWorldScale;

      const endPairX = 1.18;
      this.aidA.root.position.set(
        lerp(-endPairX, -cradleX, backT),
        lerp(0, cradleY, backT),
        lerp(0, cradleZ, backT),
      );
      this.aidA.root.scale.setScalar(lerp(0.58, cradleScale, backT));
      this.aidA.root.rotation.set(lerp(0, -0.54, backT), 0, 0);
      this.aidA.setMirrorX(false);
      this.aidA.wireRig.updateMorph(1);
      this.aidA.wireRig.setOpacity(1);
      this.aidA.setPivotToCut(0);
      this.aidA.setOpen(0, time, 0);

      this.aidB.root.position.set(
        lerp(endPairX, cradleX, backT),
        lerp(0, cradleY, backT),
        lerp(0, cradleZ, backT),
      );
      this.aidB.root.scale.setScalar(lerp(0.58, cradleScale, backT));
      this.aidB.root.rotation.set(lerp(0, -0.54, backT), 0, 0);
      this.aidB.setMirrorX(true);
      this.aidB.wireRig.updateMorph(1);
      this.aidB.setOpen(0, time, 0);

      return { blurFactor: 0, ringSpread: 1, centerYFrac, sceneFade: 1 };
    }

    // Normal scroll choreography
    this.caseRig.setBuildProgress(1, 0);

    // Case idle float ±.035
    const caseFloat = Math.sin(time * 1.15) * 0.035 * (1 - clamp(p / 0.12, 0, 1));
    const caseBack = CHOREO.caseBack.sample(p);
    const caseDown = CHOREO.caseDown.sample(p);
    const caseRoll = CHOREO.caseRoll.sample(p);

    // Case backs away along its own opening direction (tilted -0.54 around X)
    // Normal of open face points along (0, sin(0.54), cos(0.54)) -> back is negative
    const sinTilt = Math.sin(0.54);
    const cosTilt = Math.cos(0.54);

    this.caseRig.root.visible = p <= 0.235;
    this.caseRig.root.position.set(
      0,
      bootRiseOffset + caseFloat - this.caseDip * 0.14 + caseDown - caseBack * sinTilt,
      -caseBack * cosTilt,
    );
    this.caseRig.root.rotation.set(this.caseDip * 0.05, 0, caseRoll);
    this.caseRig.setLidOpen(bootLidOpen);

    // Aid cradle starting pose (in stage coordinates)
    const caseWorldScale = 0.53;
    const baseCradleScale = 0.475 * caseWorldScale;
    const cradleX = 1.3 * caseWorldScale;
    const cradleY = -0.16 * caseWorldScale;
    const cradleZ = 0.02 * caseWorldScale;

    // Exit straight out of case along tilted normal (1.9 units)
    const exitEaseA = easeInOutSine(invLerp(0, 0.125, p));
    const exitEaseB = easeInOutSine(invLerp(0.008, 0.133, p));

    const outDistA = exitEaseA * 1.9 + this.aidALift * (1 - invLerp(0.05, 0.14, p));
    const outDistB = exitEaseB * 1.9 + this.aidBLift * (1 - invLerp(0.05, 0.14, p));

    const startAx = -cradleX;
    const startAy = cradleY + caseFloat + bootRiseOffset + outDistA * sinTilt;
    const startAz = cradleZ + outDistA * cosTilt;

    const startBx = cradleX;
    const startBy = cradleY + caseFloat + bootRiseOffset + outDistB * sinTilt;
    const startBz = cradleZ + outDistB * cosTilt;

    // Blend into free flight: A (.085..0.235), B (.095..0.245)
    const blendA = smoothstep(0.085, 0.235, p);
    const blendB = smoothstep(0.095, 0.245, p);

    // Wire morph: stored (1) -> worn (0) over 10%..80% of blend, back to stored at end .85..1
    const endStore = smoothstep(0.85, 1.0, p);
    const wireMorphA = clamp(1 - invLerp(0.1, 0.8, blendA) + endStore, 0, 1);
    const wireMorphB = clamp(1 - invLerp(0.1, 0.8, blendB) + endStore, 0, 1);

    // Common spin & orbit radius
    const spin = CHOREO.pairSpin.sample(p);
    const orbitR = ch.orbitR.sample(p);
    const faceOut = CHOREO.faceOut.sample(p);

    // Floating between sections 1 and 5 (±.05)
    const floatMask = smoothstep(0.08, 0.2, p) * (1 - smoothstep(0.9, 1.0, p));
    const floatA = Math.sin(time * 0.92) * 0.05 * floatMask;
    const floatB = Math.sin(time * 0.81 + 1.7) * 0.05 * floatMask;

    // At end (p -> 1), side by side inside ring
    const endPairHalf = mobile ? 0.92 : 1.18;
    const endBlend = smoothstep(0.86, 1.0, p);
    const effectiveOrbitX_A = lerp(-Math.cos(spin) * orbitR, -endPairHalf, endBlend);
    const effectiveOrbitZ_A = lerp(Math.sin(spin) * orbitR * 0.45, 0, endBlend);
    const effectiveOrbitX_B = lerp(Math.cos(spin) * orbitR, endPairHalf, endBlend);
    const effectiveOrbitZ_B = lerp(-Math.sin(spin) * orbitR * 0.45, 0, endBlend);

    // Free flight positions
    const freeAx = effectiveOrbitX_A + ch.aX.sample(p) * (1 - endBlend);
    const freeAy = ch.aY.sample(p) * (1 - endBlend) + floatA;
    const freeAz = effectiveOrbitZ_A;

    const freeBx = effectiveOrbitX_B + ch.bX.sample(p) * (1 - endBlend);
    const freeBy = ch.bY.sample(p) * (1 - endBlend) + floatB;
    const freeBz = effectiveOrbitZ_B + ch.bZ.sample(p) * (1 - endBlend);

    // Aid A transform
    this.aidA.root.position.set(
      lerp(startAx, freeAx, blendA),
      lerp(startAy, freeAy, blendA),
      lerp(startAz, freeAz, blendA),
    );
    const scaleA = lerp(baseCradleScale, ch.aScale.sample(p), blendA);
    this.aidA.root.scale.setScalar(scaleA);

    const rotYA =
      lerp(0, Math.PI, blendA) + // turns 180° during exit blend
      ch.aTurn.sample(p) +
      faceOut +
      this.touchTiltY;
    const rotXA = lerp(-0.54, 0, blendA) + this.touchTiltX;
    const rotZA = ch.aRoll.sample(p) * blendA;

    // Aid A rotation order gives smooth cinematic tumble in section 4
    this.aidA.root.rotation.order = 'YXZ';
    this.aidA.root.rotation.set(rotXA, rotYA, rotZA);
    this.aidA.setMirrorX(false);
    this.aidA.wireRig.updateMorph(wireMorphA);
    this.aidA.wireRig.setOpacity(CHOREO.wireAlpha.sample(p));
    this.aidA.setPivotToCut(CHOREO.pivotCut.sample(p));
    this.aidA.setOpen(CHOREO.openAmount.sample(p), time, this.hoverCoreAmount);

    // Billboard core halo towards camera
    if (this.aidA.coreHalo && this.aidA.coreHalo.parent) {
      this.aidA.coreHalo.parent.getWorldQuaternion(this._q1);
      this._q2.copy(this.camera.quaternion).premultiply(this._q1.invert());
      this.aidA.coreHalo.quaternion.copy(this._q2);
    }

    // Aid B transform
    this.aidB.root.position.set(
      lerp(startBx, freeBx, blendB),
      lerp(startBy, freeBy, blendB),
      lerp(startBz, freeBz, blendB),
    );
    const scaleB = lerp(baseCradleScale, ch.bScale.sample(p), blendB);
    this.aidB.root.scale.setScalar(scaleB);

    const rotYB =
      lerp(0, Math.PI, blendB) +
      ch.bTurn.sample(p) -
      faceOut;
    const rotXB = lerp(-0.54, 0, blendB);
    const rotZB = ch.bRoll.sample(p) * blendB;

    this.aidB.root.rotation.order = 'YXZ';
    this.aidB.root.rotation.set(rotXB, rotYB, rotZB);
    this.aidB.setMirrorX(true);
    this.aidB.wireRig.updateMorph(wireMorphB);

    // Soft focus blur factor for Aid B in Section 3
    const blurFactor = CHOREO.aidBBlur.sample(p);

    return { blurFactor, ringSpread, centerYFrac, sceneFade };
  }

  private renderFrame(
    p: number,
    blurFactor: number,
    ringSpread: number,
    centerYFrac: number,
    sceneFade = 1,
  ): void {
    // Compute burst ring progress
    let burstProgress = 0;
    let burstStrength = 0;
    if (this.restartActive) {
      if (this.restartTime >= 0.95) {
        burstProgress = clamp((this.restartTime - 0.95) / 1.45, 0, 1);
        burstStrength = 1.0;
      }
    } else if (this.elapsedTime >= this.burstStart && this.elapsedTime <= this.burstStart + this.burstDuration) {
      burstProgress = clamp((this.elapsedTime - this.burstStart) / this.burstDuration, 0, 1);
      burstStrength = this.burstPeak;
    }

    const audioLevel = this.audio.getLevel(0.016);
    this.backdrop.update({
      time: this.elapsedTime,
      p,
      audioLevel,
      ringOpenSpread: ringSpread,
      sceneFade,
      isMobilePortrait: this.isMobilePortrait,
      caseOffsetY: 0,
      centerYFrac,
      burstProgress,
      burstStrength,
    });

    // 1) Render backdrop (55% rings target + upscaled bg + grid + sweeping lines + dust + soft dots)
    this.backdrop.renderBg(this.renderer);

    // 2) Render 3D scene (with optional real Gaussian DOF blur pass for Aid B behind Aid A)
    if (blurFactor > 0.02 && !this.isSoftwareGl) {
      // Reparent Aid B temporarily into blurScene
      this.stageGroup.remove(this.aidB.root);
      const blurStage = this.blurScene.userData.stage as THREE.Group | undefined;
      let targetGroup = blurStage;
      if (!targetGroup) {
        targetGroup = new THREE.Group();
        this.blurScene.add(targetGroup);
        this.blurScene.userData.stage = targetGroup;
      }
      targetGroup.position.copy(this.stageGroup.position);
      targetGroup.scale.copy(this.stageGroup.scale);
      targetGroup.rotation.copy(this.stageGroup.rotation);
      targetGroup.add(this.aidB.root);

      const prevClear = this.renderer.getClearAlpha();
      this.renderer.setRenderTarget(this.blurRtA);
      this.renderer.setClearAlpha(0);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.blurScene, this.camera);

      // Horizontal + vertical Gaussian blur (~15px @ 900px height)
      const radiusPx = blurFactor * (this.height / 900) * 15 * 0.45;
      this.blurMat.uniforms.tInput.value = this.blurRtA.texture;
      this.blurMat.uniforms.uDir.value.set(1, 0);
      this.blurMat.uniforms.uRadius.value = radiusPx;
      this.renderer.setRenderTarget(this.blurRtB);
      this.renderer.clear(true, false, false);
      this.renderer.render(this.blurScenePass, this.backdrop.orthoCamera);

      this.blurMat.uniforms.tInput.value = this.blurRtB.texture;
      this.blurMat.uniforms.uDir.value.set(0, 1);
      this.renderer.setRenderTarget(this.blurRtA);
      this.renderer.clear(true, false, false);
      this.renderer.render(this.blurScenePass, this.backdrop.orthoCamera);

      this.renderer.setRenderTarget(null);
      this.renderer.setClearAlpha(prevClear);

      // Composite blurred Aid B behind Aid A
      this.blurCompMat.uniforms.tBlur.value = this.blurRtA.texture;
      this.blurCompMat.uniforms.uDim.value = lerp(1.0, 0.55, blurFactor);
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.blurCompScene, this.backdrop.orthoCamera);

      // Render crisp main scene (Aid A) over blurred Aid B
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);
      this.renderer.autoClear = true;

      // Return Aid B to stageGroup
      targetGroup.remove(this.aidB.root);
      this.stageGroup.add(this.aidB.root);
    } else {
      // Standard single-pass 3D render over backdrop
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);
      this.renderer.autoClear = true;
    }

    // 3) Render foreground scroll arc + burst ring + film grain
    this.backdrop.renderFg(this.renderer);
  }

  private projectAnchor(obj: THREE.Object3D | undefined, out: ProjectedAnchor): void {
    if (!obj) {
      out.visible = false;
      return;
    }
    obj.getWorldPosition(this._v1);
    this._v1.project(this.camera);
    out.x = (this._v1.x * 0.5 + 0.5) * this.width;
    out.y = (-this._v1.y * 0.5 + 0.5) * this.height;
    out.visible = this._v1.z >= -1 && this._v1.z <= 1;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) / 1000));
    this.lastNow = now;
    this.elapsedTime += dt;

    if (this.ready && !this.reducedMotion) {
      this.bootTime += dt;
      if (!this.booted && this.bootTime >= 0.05) {
        this.booted = true;
      }
    }

    // Start-again locked sequence
    if (this.restartActive) {
      this.restartTime += dt;
      if (this.restartTime >= this.restartDuration) {
        this.restartActive = false;
        this.restartTime = 0;
        document.body.style.overflow = '';
        window.scrollTo(0, 0);
        this.scrollTarget = 0;
        this.lastScrollTarget = 0;
        this.spring.value = 0;
        this.spring.velocity = 0;
      }
    } else {
      // Advance glide or scroll spring
      if (this.glide) {
        const gt = clamp(
          (this.elapsedTime - this.glide.startTime) / Math.max(0.05, this.glide.duration),
          0,
          1,
        );
        const eased = this.glide.easing(gt);
        const targetNow = lerp(this.glide.startP, this.glide.targetP, eased);
        stepCriticalSpring(this.spring, targetNow, 26, dt);
        window.scrollTo(0, this.spring.value * this.getMaxScroll());
        this.scrollTarget = this.spring.value;
        this.lastScrollTarget = this.spring.value;
        if (gt >= 1 && Math.abs(this.spring.value - this.glide.targetP) < 0.0015) {
          this.spring.value = this.glide.targetP;
          this.spring.velocity = 0;
          this.glide = null;
        }
      } else {
        this.checkRestPointSnap();
        stepCriticalSpring(this.spring, this.scrollTarget, 11.5, dt);
      }
    }

    const p = this.restartActive ? 0 : clamp(this.spring.value, 0, 1);

    this.updateRaycast(p);

    const { blurFactor, ringSpread, centerYFrac, sceneFade } = this.applyPose(
      p,
      this.elapsedTime,
      dt,
      this.reducedMotion ? 1 : null,
      this.restartActive,
      this.restartTime,
    );

    this.renderFrame(p, blurFactor, ringSpread, centerYFrac, sceneFade);

    // Update projected 2D anchor positions
    this.stageGroup.updateMatrixWorld(true);
    this.projectAnchor(this.aidA.anchors.pearl, this.snap.anchors.pearl);
    this.projectAnchor(this.aidA.anchors.wire, this.snap.anchors.wire);
    this.projectAnchor(this.aidA.anchors.volume, this.snap.anchors.volume);
    this.projectAnchor(this.aidA.anchors.mode, this.snap.anchors.mode);
    this.projectAnchor(this.aidA.anchors.link, this.snap.anchors.link);
    this.projectAnchor(this.aidA.anchors.core, this.snap.anchors.core);
    this.projectAnchor(this.aidA.anchors.chip, this.snap.anchors.chip);

    // Project scene center for labels
    this._v2.set(0, this.isMobilePortrait ? 1.2 : 0, 0).project(this.camera);
    const centerX = (this._v2.x * 0.5 + 0.5) * this.width;
    const centerY = (-this._v2.y * 0.5 + 0.5) * this.height;
    const unitPx = this.isMobilePortrait
      ? Math.min(this.width / 390, this.height / 844)
      : Math.min(this.width / 1440, this.height / 900);

    this.snap.p = p;
    this.snap.bootTime = this.bootTime;
    this.snap.booted = this.booted;
    this.snap.restartActive = this.restartActive;
    this.snap.restartTime = this.restartTime;
    this.snap.isMobilePortrait = this.isMobilePortrait;
    this.snap.viewportW = this.width;
    this.snap.viewportH = this.height;
    this.snap.unitPx = unitPx;
    this.snap.centerX = centerX;
    this.snap.centerY = centerY;
    this.snap.soundHintVisible = p < 0.08 && !this.soundUsedOnce && !this.restartActive && this.bootTime > 1.2;
    this.snap.startAgainVisible = p >= 0.975 && !this.restartActive;
    this.snap.scrollFraction = p;
    this.snap.cursorMode = this.cursorMode;

    this.renderer.domElement.style.cursor = this.cursorMode;
    this.callbacks.onFrame(this.snap);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    document.body.style.overflow = '';

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('click', this.onStageClick);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('wheel', this.onUserScrollIntent);
    window.removeEventListener('touchstart', this.onUserScrollIntent);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.audio.dispose();
    this.backdrop.dispose();
    this.aidA.dispose();
    this.aidB.dispose();
    this.caseRig.dispose();
    this.materials.dispose();
    this.env.dispose();
    this.blurRtA.dispose();
    this.blurRtB.dispose();
    this.blurQuadGeo.dispose();
    this.blurMat.dispose();
    this.blurCompMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }
}
