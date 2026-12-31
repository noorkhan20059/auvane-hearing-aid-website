import * as THREE from 'three';
import { AuvaneMaterials } from '../materials';
import { clamp, superellipsePoint } from '../math';

const CASE_HW = 3.86;
const CASE_HH = 2.72;
const CASE_EXP = 2.75;
const BOWL_DEPTH = 2.1;
const LID_DEPTH = 1.25;
const LID_OPEN_ANGLE = 1.52; // 87 degrees

function makeSuperellipseShape(hw: number, hh: number, exp: number, segs = 72): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const [x, y] = superellipsePoint(th, hw, hh, exp);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return shape;
}

function makeSuperellipsePath(hw: number, hh: number, exp: number, segs = 72): THREE.Path {
  const path = new THREE.Path();
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const [x, y] = superellipsePoint(th, hw, hh, exp);
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  return path;
}

/**
 * Generates a smooth rounded bowl or domed lid by shrinking superellipse rings along Z.
 */
function buildDomedShell(
  hw: number,
  hh: number,
  exp: number,
  depth: number,
  direction: -1 | 1, // -1 bowl (goes backward), +1 lid (goes forward/out)
  rings = 16,
  segs = 72,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    // Superellipse profile in Z for a plush pebble curve
    const angle = v * (Math.PI / 2);
    const scale = Math.pow(Math.cos(angle), 0.72);
    const z = direction * Math.pow(Math.sin(angle), 0.85) * depth;

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const th = u * Math.PI * 2;
      const [px, py] = superellipsePoint(th, hw * Math.max(0.008, scale), hh * Math.max(0.008, scale), exp);
      pos.push(px, py, z);
      uv.push(u, v);
    }
  }

  const rc = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * rc + s;
      const b = a + 1;
      const c = (r + 1) * rc + s;
      const d = c + 1;
      if (direction === 1) {
        idx.push(a, b, c, b, d, c);
      } else {
        idx.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates the matte interior tray with two soft oval cradles 0.95 deep at ±1.86.
 */
function buildTrayWithCradles(hw: number, hh: number, exp: number): THREE.BufferGeometry {
  const segX = 56;
  const segY = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const ty = (iy / segY) * 2 - 1;
    for (let ix = 0; ix <= segX; ix++) {
      const tx = (ix / segX) * 2 - 1;
      // Map square grid smoothly onto superellipse disc
      const mag = Math.hypot(tx, ty);
      let x = 0;
      let y = 0;
      if (mag > 1e-6) {
        const ang = Math.atan2(ty, tx);
        const [bx, by] = superellipsePoint(ang, hw, hh, exp);
        const radial = Math.min(1, mag);
        x = bx * radial;
        y = by * radial;
      }

      // Two oval cradles centred at x = ±1.86, depth = 0.95
      const dlx = (x + 1.86) / 1.18;
      const dly = y / 1.72;
      const dLeft = dlx * dlx + dly * dly;

      const drx = (x - 1.86) / 1.18;
      const dry = y / 1.72;
      const dRight = drx * drx + dry * dry;

      let z = -0.04;
      if (dLeft < 1) {
        z -= Math.pow(1 - dLeft, 0.78) * 0.95;
      } else if (dRight < 1) {
        z -= Math.pow(1 - dRight, 0.78) * 0.95;
      }

      pos.push(x, y, z);
      uv.push(ix / segX, iy / segY);
    }
  }

  const rc = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * rc + ix;
      const b = a + 1;
      const c = (iy + 1) * rc + ix;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Generates an extruded superellipse rim/lip frame.
 */
function buildRimFrame(
  outerHW: number,
  outerHH: number,
  innerHW: number,
  innerHH: number,
  exp: number,
  depth: number,
): THREE.BufferGeometry {
  const shape = makeSuperellipseShape(outerHW, outerHH, exp, 72);
  shape.holes.push(makeSuperellipsePath(innerHW, innerHH, exp, 72));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

export interface ChargingCaseAssembly {
  root: THREE.Group;
  tiltGroup: THREE.Group;
  lidPivot: THREE.Group;
  slotLeft: THREE.Group;
  slotRight: THREE.Group;
  hitProxy: THREE.Mesh;
  edgeOverlay: THREE.LineSegments;
  setLidOpen: (t: number) => void;
  setBuildProgress: (reveal: number, edgeGlow: number) => void;
  dispose: () => void;
}

export function buildChargingCase(materials: AuvaneMaterials): ChargingCaseAssembly {
  const disposables: THREE.BufferGeometry[] = [];
  const root = new THREE.Group();
  const tiltGroup = new THREE.Group();
  root.add(tiltGroup);

  // On stage the case is scaled to .53 and tilted by -.54 rad (31° towards viewer)
  tiltGroup.scale.setScalar(0.53);
  tiltGroup.rotation.x = -0.54;

  // Bowl shell (pearl, depth 2.1)
  const bowlGeo = buildDomedShell(CASE_HW, CASE_HH, CASE_EXP, BOWL_DEPTH, -1, 18, 72);
  disposables.push(bowlGeo);
  const bowlMesh = new THREE.Mesh(bowlGeo, materials.pearlCase);
  tiltGroup.add(bowlMesh);

  // Champagne metal rim
  const rimGeo = buildRimFrame(CASE_HW + 0.02, CASE_HH + 0.02, CASE_HW - 0.24, CASE_HH - 0.24, CASE_EXP, 0.16);
  disposables.push(rimGeo);
  const rimMesh = new THREE.Mesh(rimGeo, materials.metalCase);
  rimMesh.position.z = 0.02;
  tiltGroup.add(rimMesh);

  // Glossy inner lip
  const innerLipGeo = buildRimFrame(CASE_HW - 0.18, CASE_HH - 0.18, CASE_HW - 0.38, CASE_HH - 0.38, CASE_EXP, 0.12);
  disposables.push(innerLipGeo);
  const innerLipMesh = new THREE.Mesh(innerLipGeo, materials.lidLining);
  innerLipMesh.position.z = -0.02;
  tiltGroup.add(innerLipMesh);

  // Matte tray (#9f9691) with two oval cradles .95 deep at ±1.86
  const trayGeo = buildTrayWithCradles(CASE_HW - 0.28, CASE_HH - 0.28, CASE_EXP);
  disposables.push(trayGeo);
  const trayMesh = new THREE.Mesh(trayGeo, materials.tray);
  tiltGroup.add(trayMesh);

  // Front warm white status indicator light
  const ledGeo = new THREE.SphereGeometry(0.11, 16, 12);
  disposables.push(ledGeo);
  const ledMesh = new THREE.Mesh(ledGeo, materials.statusLight);
  ledMesh.scale.set(1.3, 0.65, 0.55);
  ledMesh.position.set(0, -CASE_HH + 0.05, -0.35);
  tiltGroup.add(ledMesh);

  // Three-part hinge at top edge (y = +CASE_HH)
  const hingeOffsets = [-1.45, 0, 1.45];
  const hingeBarGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.72, 18);
  hingeBarGeo.rotateZ(Math.PI / 2);
  disposables.push(hingeBarGeo);
  for (const hx of hingeOffsets) {
    const hMesh = new THREE.Mesh(hingeBarGeo, materials.metalCase);
    hMesh.position.set(hx, CASE_HH + 0.02, 0.04);
    tiltGroup.add(hMesh);
  }

  // Lid pivot at the top edge
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, CASE_HH, 0.06);
  tiltGroup.add(lidPivot);

  const lidOffset = new THREE.Group();
  lidOffset.position.set(0, -CASE_HH, 0);
  lidPivot.add(lidOffset);

  // Domed lid (depth 1.25)
  const lidGeo = buildDomedShell(CASE_HW, CASE_HH, CASE_EXP, LID_DEPTH, 1, 16, 72);
  disposables.push(lidGeo);
  const lidMesh = new THREE.Mesh(lidGeo, materials.pearlLid);
  lidOffset.add(lidMesh);

  // Lid champagne metal rim
  const lidRimGeo = buildRimFrame(CASE_HW + 0.01, CASE_HH + 0.01, CASE_HW - 0.22, CASE_HH - 0.22, CASE_EXP, 0.12);
  disposables.push(lidRimGeo);
  const lidRimMesh = new THREE.Mesh(lidRimGeo, materials.metalCase);
  lidRimMesh.position.z = 0.02;
  lidOffset.add(lidRimMesh);

  // Glossy lid interior lining (#d8d0ca), concave inside the domed lid facing viewer when open
  const liningGeo = buildDomedShell(CASE_HW - 0.24, CASE_HH - 0.24, CASE_EXP, 0.92, 1, 12, 56);
  // Flip triangle winding so normals face inward (-Z when closed, toward viewer when lid swings open)
  const lIdx = liningGeo.getIndex();
  if (lIdx) {
    const arr = lIdx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    lIdx.needsUpdate = true;
  }
  liningGeo.computeVertexNormals();
  disposables.push(liningGeo);
  const liningMesh = new THREE.Mesh(liningGeo, materials.lidLining);
  liningMesh.position.z = 0.02;
  lidOffset.add(liningMesh);

  // Aid cradle slots (in case coordinates BEFORE case scale)
  // scale .475, at x ±1.3, y -.16, z .02
  const slotLeft = new THREE.Group();
  slotLeft.position.set(-1.3, -0.16, 0.02);
  tiltGroup.add(slotLeft);

  const slotRight = new THREE.Group();
  slotRight.position.set(1.3, -0.16, 0.02);
  tiltGroup.add(slotRight);

  // Glowing copper edge overlay for the "Start again" light reconstruction
  const edgesBowl = new THREE.EdgesGeometry(bowlGeo, 14);
  const edgesLid = new THREE.EdgesGeometry(lidGeo, 16);
  const edgesRim = new THREE.EdgesGeometry(rimGeo, 18);
  disposables.push(edgesBowl, edgesLid, edgesRim);

  const edgeOverlay = new THREE.LineSegments(edgesBowl, materials.caseEdgeGlow);
  tiltGroup.add(edgeOverlay);

  const edgeRimLines = new THREE.LineSegments(edgesRim, materials.caseEdgeGlow);
  edgeRimLines.position.z = 0.02;
  tiltGroup.add(edgeRimLines);

  const edgeLidLines = new THREE.LineSegments(edgesLid, materials.caseEdgeGlow);
  lidOffset.add(edgeLidLines);

  // Simplified raycast proxy for case hover/click
  const proxyGeo = new THREE.BoxGeometry(CASE_HW * 2.05, CASE_HH * 2.05, 3.0);
  disposables.push(proxyGeo);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
  hitProxy.position.set(0, 0, -0.4);
  tiltGroup.add(hitProxy);

  const setLidOpen = (t: number) => {
    const k = clamp(t, 0, 1);
    // Negative X rotation swings top-hinged lid UP and BACK away from viewer
    lidPivot.rotation.x = -k * LID_OPEN_ANGLE;
  };

  const setBuildProgress = (reveal: number, edgeGlow: number) => {
    materials.caseRevealUniform.value = clamp(reveal, 0, 1);
    materials.caseEdgeGlow.opacity = clamp(edgeGlow, 0, 1);
    edgeOverlay.visible = edgeGlow > 0.01;
    edgeRimLines.visible = edgeGlow > 0.01;
    edgeLidLines.visible = edgeGlow > 0.01;
  };

  setLidOpen(0);
  setBuildProgress(1, 0);

  return {
    root,
    tiltGroup,
    lidPivot,
    slotLeft,
    slotRight,
    hitProxy,
    edgeOverlay,
    setLidOpen,
    setBuildProgress,
    dispose: () => {
      disposables.forEach((g) => g.dispose());
      proxyMat.dispose();
    },
  };
}
