import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AuvaneMaterials } from '../materials';
import { MonotoneSpline, clamp, lerp, superellipsePoint } from '../math';

// Body centreline control points (2D XY)
const BODY_PTS = [
  new THREE.Vector3(0.74, 1.62, 0),
  new THREE.Vector3(0.36, 1.12, 0),
  new THREE.Vector3(0.06, 0.46, 0),
  new THREE.Vector3(-0.1, -0.3, 0),
  new THREE.Vector3(-0.09, -1.2, 0),
];

const BODY_HALF_W = new MonotoneSpline([
  { p: 0, v: 0.35 },
  { p: 0.25, v: 0.505 },
  { p: 0.5, v: 0.6 },
  { p: 0.75, v: 0.625 },
  { p: 1.0, v: 0.59 },
]);

const BODY_HALF_D = new MonotoneSpline([
  { p: 0, v: 0.34 },
  { p: 0.25, v: 0.455 },
  { p: 0.5, v: 0.51 },
  { p: 0.75, v: 0.53 },
  { p: 1.0, v: 0.51 },
]);

const WIRE_WORN_PTS = [
  new THREE.Vector3(0.74, 1.62, 0),
  new THREE.Vector3(0.9, 1.93, 0),
  new THREE.Vector3(1.08, 2.1, 0),
  new THREE.Vector3(1.33, 2.1, 0),
  new THREE.Vector3(1.62, 1.84, 0),
  new THREE.Vector3(1.9, 1.3, 0),
  new THREE.Vector3(2.02, 0.7, 0),
  new THREE.Vector3(2.04, 0.12, 0),
];

const WIRE_STORED_PTS = [
  new THREE.Vector3(0.74, 1.62, 0),
  new THREE.Vector3(0.87, 1.88, 0),
  new THREE.Vector3(1.0, 1.98, 0),
  new THREE.Vector3(1.13, 1.91, 0),
  new THREE.Vector3(1.26, 1.56, 0),
  new THREE.Vector3(1.32, 1.12, 0),
  new THREE.Vector3(1.33, 0.66, 0),
  new THREE.Vector3(1.33, 0.16, 0),
];

const SUPER_EXP = 2.35;
const CUT_T = 0.83;
const WIRE_RADIUS = 0.052;
const WIRE_SEGMENTS = 64;
const WIRE_RADIAL = 14;

/**
 * Normalizes a geometry for mergeGeometries (non-indexed, position+normal+uv).
 */
function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only position, normal, uv
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normed = geos.map(normalizeForMerge);
  const merged = mergeGeometries(normed, false);
  normed.forEach((g) => g.dispose());
  if (!merged) throw new Error('Failed to merge geometries');
  return merged;
}

interface CurveFrame {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  inPlane: THREE.Vector3; // in XY perpendicular to tangent, pointing right/outward
  zAxis: THREE.Vector3;   // (0, 0, 1)
}

function getBodyFrame(curve: THREE.CatmullRomCurve3, t: number): CurveFrame {
  const pos = curve.getPointAt(clamp(t, 0, 1));
  const tangent = curve.getTangentAt(clamp(t, 0, 1)).normalize();
  const zAxis = new THREE.Vector3(0, 0, 1);
  // Since curve runs from top to bottom (-Y), tangent x z points outward left/right cleanly
  const inPlane = new THREE.Vector3().crossVectors(zAxis, tangent).normalize();
  // Ensure consistent +X-ish orientation across the whole curve
  if (inPlane.x < 0) inPlane.negate();
  return { pos, tangent, inPlane, zAxis };
}

/**
 * Generates a swept superellipse half-shell or full tube along a segment [t0, t1]
 * of the body curve, optionally adding a rounded end cap at t0 or t1.
 *
 * mode:
 * - 'front': z >= +bandHalfZ * d
 * - 'back': z <= -bandHalfZ * d
 * - 'band': |z| <= bandHalfZ * d, inset slightly with a rounded champagne profile
 */
function buildBodySegment(
  curve: THREE.CatmullRomCurve3,
  t0: number,
  t1: number,
  mode: 'front' | 'back' | 'band',
  options: {
    steps?: number;
    ringSegs?: number;
    capStart?: boolean;
    capEnd?: boolean;
    flatStart?: boolean;
    flatEnd?: boolean;
  } = {},
): THREE.BufferGeometry {
  const steps = options.steps ?? 28;
  const ringSegs = options.ringSegs ?? 24;
  const bandFrac = 0.24; // band runs from -.24 to +.24 of depth

  // Build list of stations (t, scaleFactor, offsetAlongTangent)
  interface Station {
    t: number;
    scale: number;
    capShift: number;
  }
  const stations: Station[] = [];

  if (options.capStart) {
    const capSteps = 7;
    const f0 = getBodyFrame(curve, t0);
    const capLen = Math.min(BODY_HALF_W.sample(t0), BODY_HALF_D.sample(t0)) * 0.72;
    for (let i = capSteps; i >= 1; i--) {
      const a = (i / capSteps) * (Math.PI / 2);
      stations.push({
        t: t0,
        scale: Math.max(0.02, Math.cos(a)),
        capShift: -Math.sin(a) * capLen,
      });
    }
    void f0;
  }

  for (let i = 0; i <= steps; i++) {
    stations.push({
      t: lerp(t0, t1, i / steps),
      scale: 1,
      capShift: 0,
    });
  }

  if (options.capEnd) {
    const capSteps = 7;
    const capLen = Math.min(BODY_HALF_W.sample(t1), BODY_HALF_D.sample(t1)) * 0.72;
    for (let i = 1; i <= capSteps; i++) {
      const a = (i / capSteps) * (Math.PI / 2);
      stations.push({
        t: t1,
        scale: Math.max(0.02, Math.cos(a)),
        capShift: Math.sin(a) * capLen,
      });
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Angle ranges for superellipse cross-section
  // x = hw * sgn(cos) * |cos|^(2/exp), z = hd * sgn(sin) * |sin|^(2/exp)
  const sinBand = Math.pow(bandFrac, SUPER_EXP / 2);
  const aBand = Math.asin(clamp(sinBand, 0.01, 0.99));

  const ringCount = ringSegs + 1;

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const frame = getBodyFrame(curve, st.t);
    const hw = BODY_HALF_W.sample(st.t) * st.scale;
    const hd = BODY_HALF_D.sample(st.t) * st.scale;
    const center = frame.pos
      .clone()
      .addScaledVector(frame.tangent, st.capShift);

    const vCoord = s / Math.max(1, stations.length - 1);

    for (let j = 0; j < ringCount; j++) {
      const u = j / ringSegs;
      let px = 0;
      let pz = 0;

      if (mode === 'front') {
        // Upper arc from aBand to PI - aBand (z >= bandEdge)
        // Close back across the seam plane so the half-shell is solid if viewed from cut
        const theta = lerp(aBand, Math.PI - aBand, u);
        [px, pz] = superellipsePoint(theta, hw, hd, SUPER_EXP);
      } else if (mode === 'back') {
        // Lower arc from PI + aBand to 2PI - aBand (z <= -bandEdge)
        const theta = lerp(Math.PI + aBand, Math.PI * 2 - aBand, u);
        [px, pz] = superellipsePoint(theta, hw, hd, SUPER_EXP);
      } else {
        // Metal band spanning both right side (-aBand..+aBand) and left side (PI-aBand..PI+aBand)
        // Here we build right or left via separate pass or mirror. Handled below.
        const theta = lerp(-aBand, aBand, u);
        const bulge = Math.sin(u * Math.PI); // 0 at edges, 1 at center
        const wMul = lerp(0.90, 0.985, bulge);
        [px, pz] = superellipsePoint(theta, hw * wMul, hd, SUPER_EXP);
      }

      const worldP = center
        .clone()
        .addScaledVector(frame.inPlane, px)
        .addScaledVector(frame.zAxis, pz);

      positions.push(worldP.x, worldP.y, worldP.z);
      uvs.push(u, vCoord);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = s * ringCount + j;
      const b = a + 1;
      const c = (s + 1) * ringCount + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Close the seam edges on pearl half-shells if needed, or close flat cut ends
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  // For band, also generate the mirrored left side (-X)
  if (mode === 'band') {
    const posL: number[] = [];
    const uvL: number[] = [];
    const idxL: number[] = [];
    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      const frame = getBodyFrame(curve, st.t);
      const hw = BODY_HALF_W.sample(st.t) * st.scale;
      const hd = BODY_HALF_D.sample(st.t) * st.scale;
      const center = frame.pos
        .clone()
        .addScaledVector(frame.tangent, st.capShift);
      const vCoord = s / Math.max(1, stations.length - 1);
      for (let j = 0; j < ringCount; j++) {
        const u = j / ringSegs;
        const theta = lerp(Math.PI - aBand, Math.PI + aBand, u);
        const bulge = Math.sin(u * Math.PI);
        const wMul = lerp(0.90, 0.985, bulge);
        const [px, pz] = superellipsePoint(theta, hw * wMul, hd, SUPER_EXP);
        const worldP = center
          .clone()
          .addScaledVector(frame.inPlane, px)
          .addScaledVector(frame.zAxis, pz);
        posL.push(worldP.x, worldP.y, worldP.z);
        uvL.push(u, vCoord);
      }
    }
    for (let s = 0; s < stations.length - 1; s++) {
      for (let j = 0; j < ringSegs; j++) {
        const a = s * ringCount + j;
        const b = a + 1;
        const c = (s + 1) * ringCount + j;
        const d = c + 1;
        idxL.push(a, b, c);
        idxL.push(b, d, c);
      }
    }
    const geoL = new THREE.BufferGeometry();
    geoL.setAttribute('position', new THREE.Float32BufferAttribute(posL, 3));
    geoL.setAttribute('uv', new THREE.Float32BufferAttribute(uvL, 2));
    geoL.setIndex(idxL);
    geo.computeVertexNormals();
    geoL.computeVertexNormals();
    const merged = safeMerge([geo, geoL]);
    geo.dispose();
    geoL.dispose();
    return merged;
  }

  // Build flat seam lip strips on pearl shells so they meet the inset metal band cleanly
  const extras: THREE.BufferGeometry[] = [geo];

  const makeSeamStrip = (side: 1 | -1) => {
    const sPos: number[] = [];
    const sUv: number[] = [];
    const sIdx: number[] = [];
    const thetaOuter = side === 1 ? aBand : Math.PI - aBand;
    const zSign = mode === 'front' ? 1 : -1;
    const tAngle = mode === 'front' ? thetaOuter : Math.PI * 2 - thetaOuter;
    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      const frame = getBodyFrame(curve, st.t);
      const hw = BODY_HALF_W.sample(st.t) * st.scale;
      const hd = BODY_HALF_D.sample(st.t) * st.scale;
      const center = frame.pos
        .clone()
        .addScaledVector(frame.tangent, st.capShift);
      const [ox, oz] = superellipsePoint(tAngle, hw, hd, SUPER_EXP);
      const pOuter = center
        .clone()
        .addScaledVector(frame.inPlane, ox)
        .addScaledVector(frame.zAxis, oz);
      const pInner = center
        .clone()
        .addScaledVector(frame.inPlane, ox * 0.895)
        .addScaledVector(frame.zAxis, oz * 0.99);
      sPos.push(pOuter.x, pOuter.y, pOuter.z, pInner.x, pInner.y, pInner.z);
      const vCoord = s / Math.max(1, stations.length - 1);
      sUv.push(0, vCoord, 1, vCoord);
      void zSign;
    }
    for (let s = 0; s < stations.length - 1; s++) {
      const a = s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if ((mode === 'front' && side === 1) || (mode === 'back' && side === -1)) {
        sIdx.push(a, c, b, b, c, d);
      } else {
        sIdx.push(a, b, c, b, d, c);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    sg.setIndex(sIdx);
    sg.computeVertexNormals();
    extras.push(sg);
  };

  makeSeamStrip(1);
  makeSeamStrip(-1);

  geo.computeVertexNormals();
  // Weld smooth normals on the outer curved shell
  const welded = mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  geo.dispose();
  extras[0] = welded;

  if (options.flatStart || options.flatEnd) {
    // Closing caps are rendered separately with darkWell / capLining / metal rim
  }

  const out = safeMerge(extras);
  extras.forEach((g) => g.dispose());
  return out;
}

/**
 * Superellipse flat ring or solid disc aligned to a CurveFrame.
 */
function buildCutPlate(
  frame: CurveFrame,
  hw: number,
  hd: number,
  innerScale: number,
  segs = 36,
  flipNormal = false,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  if (innerScale <= 0.001) {
    pos.push(frame.pos.x, frame.pos.y, frame.pos.z);
    uv.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const [px, pz] = superellipsePoint(th, hw, hd, SUPER_EXP);
      const wp = frame.pos
        .clone()
        .addScaledVector(frame.inPlane, px)
        .addScaledVector(frame.zAxis, pz);
      pos.push(wp.x, wp.y, wp.z);
      uv.push(0.5 + 0.5 * Math.cos(th), 0.5 + 0.5 * Math.sin(th));
    }
    for (let i = 1; i <= segs; i++) {
      if (flipNormal) idx.push(0, i + 1, i);
      else idx.push(0, i, i + 1);
    }
  } else {
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const [ox, oz] = superellipsePoint(th, hw, hd, SUPER_EXP);
      const [ix, iz] = superellipsePoint(th, hw * innerScale, hd * innerScale, SUPER_EXP);
      const wO = frame.pos
        .clone()
        .addScaledVector(frame.inPlane, ox)
        .addScaledVector(frame.zAxis, oz);
      const wI = frame.pos
        .clone()
        .addScaledVector(frame.inPlane, ix)
        .addScaledVector(frame.zAxis, iz);
      pos.push(wO.x, wO.y, wO.z, wI.x, wI.y, wI.z);
      uv.push(i / segs, 0, i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (flipNormal) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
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
 * Superellipse metal rim torus/collar extruded thinly around the cut edge.
 */
function buildCutRim(
  frame: CurveFrame,
  hw: number,
  hd: number,
  thickness = 0.036,
  segs = 44,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const tubeSegs = 8;

  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const [cx, cz] = superellipsePoint(th, hw * 0.995, hd * 0.995, SUPER_EXP);
    const outDir = frame.inPlane
      .clone()
      .multiplyScalar(cx)
      .addScaledVector(frame.zAxis, cz)
      .normalize();
    const base = frame.pos
      .clone()
      .addScaledVector(frame.inPlane, cx)
      .addScaledVector(frame.zAxis, cz);

    for (let j = 0; j <= tubeSegs; j++) {
      const phi = (j / tubeSegs) * Math.PI * 2;
      const p = base
        .clone()
        .addScaledVector(outDir, Math.cos(phi) * thickness * 0.85)
        .addScaledVector(frame.tangent, Math.sin(phi) * thickness);
      pos.push(p.x, p.y, p.z);
      uv.push(i / segs, j / tubeSegs);
    }
  }

  const rc = tubeSegs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < tubeSegs; j++) {
      const a = i * rc + j;
      const b = a + 1;
      const c = (i + 1) * rc + j;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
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
 * Generates lathe-turned solid silicone ear bud with 3 soft steps and sound opening.
 * Origin at sleeve base (y = 0), extending along -Y.
 */
function buildEarBudGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.052, 0.02),
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.088, -0.14),
    new THREE.Vector2(0.11, -0.22),
    // Outer largest dome step (~.39)
    new THREE.Vector2(0.28, -0.24),
    new THREE.Vector2(0.375, -0.32),
    new THREE.Vector2(0.39, -0.40),
    new THREE.Vector2(0.33, -0.46),
    // Middle step (~.325)
    new THREE.Vector2(0.29, -0.47),
    new THREE.Vector2(0.325, -0.54),
    new THREE.Vector2(0.305, -0.61),
    new THREE.Vector2(0.22, -0.635),
    // Inner tip step (~.24)
    new THREE.Vector2(0.24, -0.68),
    new THREE.Vector2(0.22, -0.75),
    new THREE.Vector2(0.14, -0.79),
    // Sound opening recess
    new THREE.Vector2(0.075, -0.775),
    new THREE.Vector2(0.055, -0.70),
    new THREE.Vector2(0.004, -0.68),
  ];
  const g = new THREE.LatheGeometry(pts, 32);
  g.computeVertexNormals();
  return g;
}

export interface WireRig {
  group: THREE.Group;
  mesh: THREE.Mesh;
  bud: THREE.Mesh;
  updateMorph: (morph: number) => void;
  setOpacity: (opacity: number) => void;
  dispose: () => void;
}

function buildMorphableWire(
  materials: AuvaneMaterials,
  mirrorSign: 1 | -1,
): WireRig {
  const wornCurve = new THREE.CatmullRomCurve3(WIRE_WORN_PTS, false, 'centripetal');
  const storedCurve = new THREE.CatmullRomCurve3(WIRE_STORED_PTS, false, 'centripetal');

  const buildTubeData = (curve: THREE.CatmullRomCurve3) => {
    const g = new THREE.TubeGeometry(curve, WIRE_SEGMENTS, WIRE_RADIUS, WIRE_RADIAL, false);
    g.computeVertexNormals();
    return g;
  };

  const geoWorn = buildTubeData(wornCurve);
  const geoStored = buildTubeData(storedCurve);

  // Clone worn geometry as live mutable target (zero alloc in render loop!)
  const wireGeo = geoWorn.clone();
  const wornPos = geoWorn.getAttribute('position').array as Float32Array;
  const wornNorm = geoWorn.getAttribute('normal').array as Float32Array;
  const storedPos = geoStored.getAttribute('position').array as Float32Array;
  const storedNorm = geoStored.getAttribute('normal').array as Float32Array;

  geoWorn.dispose();
  geoStored.dispose();

  const wireMesh = new THREE.Mesh(wireGeo, materials.siliconeFade);

  // Ear bud attached strictly to wire tip
  const budGeo = buildEarBudGeometry();
  const budMesh = new THREE.Mesh(budGeo, materials.siliconeFade);

  const group = new THREE.Group();
  group.add(wireMesh);
  group.add(budMesh);

  const tipWorn = wornCurve.getPointAt(1);
  const tipStored = storedCurve.getPointAt(1);
  const tanWorn = wornCurve.getTangentAt(1).normalize();
  const tanStored = storedCurve.getTangentAt(1).normalize();

  const tmpTip = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const downAxis = new THREE.Vector3(0, -1, 0);
  const qAlign = new THREE.Quaternion();
  const qSide = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    Math.PI / 2 - 0.12,
  );
  const qTwist = new THREE.Quaternion();

  let lastMorph = -1;

  const updateMorph = (rawMorph: number) => {
    const m = clamp(rawMorph, 0, 1); // 0 = worn, 1 = stored
    if (Math.abs(m - lastMorph) < 1e-4) return;
    lastMorph = m;

    const posAttr = wireGeo.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = wireGeo.getAttribute('normal') as THREE.BufferAttribute;
    const pArr = posAttr.array as Float32Array;
    const nArr = normAttr.array as Float32Array;

    const invM = 1 - m;
    for (let i = 0; i < pArr.length; i++) {
      pArr[i] = wornPos[i] * invM + storedPos[i] * m;
      nArr[i] = wornNorm[i] * invM + storedNorm[i] * m;
    }
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;

    // Position and orient ear bud strictly at wire end
    tmpTip.lerpVectors(tipWorn, tipStored, m);
    tmpTan.lerpVectors(tanWorn, tanStored, m).normalize();

    budMesh.position.copy(tmpTip);

    // Base alignment along wire tangent, turned sideways 90° - 0.12 rad
    qAlign.setFromUnitVectors(downAxis, tmpTan);
    // Stored twist around wire axis (1.02 rad, mirrored between aids)
    qTwist.setFromAxisAngle(tmpTan, m * 1.02 * mirrorSign);

    budMesh.quaternion.copy(qTwist).multiply(qAlign).multiply(qSide);

    const sc = lerp(1.0, 0.96, m);
    budMesh.scale.setScalar(sc);
  };

  const setOpacity = (opacity: number) => {
    const o = clamp(opacity, 0, 1);
    materials.siliconeFade.opacity = o;
    group.visible = o > 0.01;
  };

  updateMorph(0);

  return {
    group,
    mesh: wireMesh,
    bud: budMesh,
    updateMorph,
    setOpacity,
    dispose: () => {
      wireGeo.dispose();
      budGeo.dispose();
    },
  };
}

/**
 * Rounded rectangle shape for the gold sound chip plate.
 */
function buildRoundedChipShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

export interface HearingAidAssembly {
  root: THREE.Group;        // outer transform wrapper (position/scale/roll/orbit)
  pivot: THREE.Group;       // shifts between body center and cut line
  bodyGroup: THREE.Group;   // holds body shells & cut mechanics
  wireRig: WireRig;
  coreMesh?: THREE.Mesh;
  coreHalo?: THREE.Mesh;
  coreLight?: THREE.PointLight;
  hitProxy: THREE.Mesh;
  cutLocalPos: THREE.Vector3;
  anchors: {
    pearl?: THREE.Object3D;
    wire?: THREE.Object3D;
    volume?: THREE.Object3D;
    mode?: THREE.Object3D;
    link?: THREE.Object3D;
    core?: THREE.Object3D;
    chip?: THREE.Object3D;
  };
  setOpen: (k: number, time: number, hoverCore: number) => void;
  setPivotToCut: (t: number) => void;
  setMirrorX: (mirror: boolean) => void;
  dispose: () => void;
}

export function buildHearingAid(
  materials: AuvaneMaterials,
  isHeroA: boolean,
): HearingAidAssembly {
  const curve = new THREE.CatmullRomCurve3(BODY_PTS, false, 'centripetal');
  const disposables: THREE.BufferGeometry[] = [];

  const root = new THREE.Group();
  const pivot = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(pivot);
  pivot.add(bodyGroup);

  const cutFrame = getBodyFrame(curve, CUT_T);
  const cutW = BODY_HALF_W.sample(CUT_T);
  const cutD = BODY_HALF_D.sample(CUT_T);

  // Build main body (for A it stops at CUT_T; for B it runs 0..1)
  const bodyEndT = isHeroA ? CUT_T : 1.0;

  const frontShell = buildBodySegment(curve, 0, bodyEndT, 'front', {
    steps: isHeroA ? 26 : 30,
    capStart: true,
    capEnd: !isHeroA,
  });
  const backShell = buildBodySegment(curve, 0, bodyEndT, 'back', {
    steps: isHeroA ? 26 : 30,
    capStart: true,
    capEnd: !isHeroA,
  });
  const mergedPearl = safeMerge([frontShell, backShell]);
  frontShell.dispose();
  backShell.dispose();
  disposables.push(mergedPearl);

  const pearlMesh = new THREE.Mesh(mergedPearl, materials.pearl);
  bodyGroup.add(pearlMesh);

  const bandGeo = buildBodySegment(curve, 0, bodyEndT, 'band', {
    steps: isHeroA ? 26 : 30,
    ringSegs: 10,
    capStart: true,
    capEnd: !isHeroA,
  });
  disposables.push(bandGeo);

  // Lights: status dots on both faces near the bottom, 3 touch dots along inner seam
  const dotGeos: THREE.BufferGeometry[] = [];
  const fStatus = getBodyFrame(curve, 0.78);
  const dStatus = BODY_HALF_D.sample(0.78);
  const sDotFront = new THREE.SphereGeometry(0.034, 14, 10);
  sDotFront.translate(fStatus.pos.x, fStatus.pos.y, dStatus + 0.008);
  dotGeos.push(sDotFront);
  const sDotBack = new THREE.SphereGeometry(0.034, 14, 10);
  sDotBack.translate(fStatus.pos.x, fStatus.pos.y, -dStatus - 0.008);
  dotGeos.push(sDotBack);
  const mergedStatus = safeMerge(dotGeos);
  dotGeos.forEach((g) => g.dispose());
  disposables.push(mergedStatus);
  bodyGroup.add(new THREE.Mesh(mergedStatus, materials.statusLight));

  // Three touch dots along the inner seam (+X side of body curve) at 20%, 50%, 72%
  const touchTs = [0.2, 0.5, 0.72];
  const touchGeos: THREE.BufferGeometry[] = [];
  const touchPositions: THREE.Vector3[] = [];
  for (const tt of touchTs) {
    const tf = getBodyFrame(curve, tt);
    const hw = BODY_HALF_W.sample(tt) * 0.96;
    const tp = tf.pos.clone().addScaledVector(tf.inPlane, hw + 0.014);
    touchPositions.push(tp);
    const dg = new THREE.SphereGeometry(0.03, 12, 10);
    dg.translate(tp.x, tp.y, tp.z);
    touchGeos.push(dg);
  }
  const mergedTouch = safeMerge(touchGeos);
  touchGeos.forEach((g) => g.dispose());
  disposables.push(mergedTouch);
  bodyGroup.add(new THREE.Mesh(mergedTouch, materials.touchDot));

  // Small silicone collar cone at top end holding the wire
  const fTop = getBodyFrame(curve, 0);
  const collarGeo = new THREE.CylinderGeometry(0.068, 0.145, 0.2, 20);
  disposables.push(collarGeo);
  const collarMesh = new THREE.Mesh(collarGeo, isHeroA ? materials.siliconeFade : materials.silicone);
  collarMesh.position.copy(fTop.pos).addScaledVector(fTop.tangent, -0.05);
  collarMesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    fTop.tangent.clone().negate(),
  );
  bodyGroup.add(collarMesh);

  // Wire rig (morphable)
  const wireRig = buildMorphableWire(materials, isHeroA ? 1 : -1);
  if (!isHeroA) {
    wireRig.mesh.material = materials.silicone;
    wireRig.bud.material = materials.silicone;
  }
  bodyGroup.add(wireRig.group);

  // Metal seam mesh
  const metalMesh = new THREE.Mesh(bandGeo, materials.metal);
  bodyGroup.add(metalMesh);

  // Hit proxy for raycasting (case hover / aid click)
  const proxyGeo = new THREE.CapsuleGeometry(0.68, 2.2, 6, 10);
  disposables.push(proxyGeo);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
  hitProxy.position.set(0.15, 0.25, 0);
  bodyGroup.add(hitProxy);

  const anchors: HearingAidAssembly['anchors'] = {};

  if (isHeroA) {
    const fPearl = getBodyFrame(curve, 0.36);
    const pearlAnchor = new THREE.Object3D();
    pearlAnchor.position.copy(fPearl.pos).addScaledVector(fPearl.zAxis, BODY_HALF_D.sample(0.36));
    bodyGroup.add(pearlAnchor);
    anchors.pearl = pearlAnchor;

    const wireAnchor = new THREE.Object3D();
    wireAnchor.position.set(1.9, 1.3, 0);
    bodyGroup.add(wireAnchor);
    anchors.wire = wireAnchor;

    const volAnchor = new THREE.Object3D();
    volAnchor.position.copy(touchPositions[0]);
    bodyGroup.add(volAnchor);
    anchors.volume = volAnchor;

    const modeAnchor = new THREE.Object3D();
    modeAnchor.position.copy(touchPositions[1]);
    bodyGroup.add(modeAnchor);
    anchors.mode = modeAnchor;

    const linkAnchor = new THREE.Object3D();
    linkAnchor.position.copy(touchPositions[2]);
    bodyGroup.add(linkAnchor);
    anchors.link = linkAnchor;
  }

  // Opening assembly for Hero Aid A
  let coreGroup: THREE.Group | undefined;
  let discsGroup: THREE.Group | undefined;
  let chipGroup: THREE.Group | undefined;
  let capGroup: THREE.Group | undefined;
  let coreMesh: THREE.Mesh | undefined;
  let coreHalo: THREE.Mesh | undefined;
  let coreLight: THREE.PointLight | undefined;

  if (isHeroA) {
    // 1) Body cut face: metal rim + dark recessed well
    const bodyRimGeo = buildCutRim(cutFrame, cutW, cutD, 0.036, 44);
    disposables.push(bodyRimGeo);
    bodyGroup.add(new THREE.Mesh(bodyRimGeo, materials.metal));

    const bodyWellGeo = buildCutPlate(cutFrame, cutW * 0.94, cutD * 0.94, 0, 36, false);
    disposables.push(bodyWellGeo);
    bodyGroup.add(new THREE.Mesh(bodyWellGeo, materials.darkWell));

    // Helper frame oriented along the cut normal (tangent points downward along opening axis)
    const openAxis = cutFrame.tangent.clone().normalize();
    const alignToCut = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      openAxis,
    );

    // 2) Core: flat glowing lens (.40 wide, .15 high) + soft additive halo (3 wide) + point light
    coreGroup = new THREE.Group();
    coreGroup.position.copy(cutFrame.pos);
    coreGroup.quaternion.copy(alignToCut);
    bodyGroup.add(coreGroup);

    const lensGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.15, 48);
    disposables.push(lensGeo);
    coreMesh = new THREE.Mesh(lensGeo, materials.coreMarble);
    coreMesh.scale.set(1.0, 1.0, cutD / cutW);
    coreGroup.add(coreMesh);

    const haloGeo = new THREE.PlaneGeometry(3.0, 3.0);
    disposables.push(haloGeo);
    coreHalo = new THREE.Mesh(haloGeo, materials.coreHalo);
    coreHalo.position.set(0, 0, 0.02);
    // Halo faces viewer via billboarding in update loop
    coreGroup.add(coreHalo);

    coreLight = new THREE.PointLight('#ffc9a0', 0, 6.5, 2);
    coreLight.position.set(0, 0, 0);
    coreGroup.add(coreLight);

    const coreAnchor = new THREE.Object3D();
    coreAnchor.position.set(0, 0, 0);
    coreGroup.add(coreAnchor);
    anchors.core = coreAnchor;

    // 3) Disc stack: 5 discs (r=.5, .475 brushed copper), dark grooves, 2 steps, 7 rim blocks, 6 rings
    discsGroup = new THREE.Group();
    discsGroup.position.copy(cutFrame.pos);
    discsGroup.quaternion.copy(alignToCut);
    bodyGroup.add(discsGroup);

    const copperGeos: THREE.BufferGeometry[] = [];
    const grooveGeos: THREE.BufferGeometry[] = [];

    for (let i = 0; i < 5; i++) {
      const r = i % 2 === 0 ? 0.5 : 0.475;
      const yOff = (i - 2) * 0.095;
      const dg = new THREE.CylinderGeometry(r, r, 0.068, 40);
      dg.translate(0, yOff, 0);
      copperGeos.push(dg);

      if (i < 4) {
        const gg = new THREE.CylinderGeometry(0.425, 0.425, 0.032, 32);
        gg.translate(0, yOff + 0.048, 0);
        grooveGeos.push(gg);
      }
    }

    // Two smaller dark steps on top (towards core = +Y in local openAxis-flipped space)
    const step1 = new THREE.CylinderGeometry(0.32, 0.35, 0.075, 32);
    step1.translate(0, 0.255, 0);
    grooveGeos.push(step1);
    const step2 = new THREE.CylinderGeometry(0.2, 0.23, 0.06, 28);
    step2.translate(0, 0.32, 0);
    grooveGeos.push(step2);

    // Seven small blocks around the rim
    for (let b = 0; b < 7; b++) {
      const ang = (b / 7) * Math.PI * 2;
      const bg = new THREE.BoxGeometry(0.085, 0.34, 0.065);
      bg.rotateY(-ang);
      bg.translate(Math.cos(ang) * 0.49, 0, Math.sin(ang) * 0.49);
      copperGeos.push(bg);
    }

    // Six fine concentric rings on the face towards the core
    for (let rIdx = 0; rIdx < 6; rIdx++) {
      const rad = 0.09 + rIdx * 0.065;
      const rg = new THREE.TorusGeometry(rad, 0.008, 8, 44);
      rg.rotateX(Math.PI / 2);
      rg.translate(0, 0.232, 0);
      copperGeos.push(rg);
    }

    const mergedCopper = safeMerge(copperGeos);
    const mergedGroove = safeMerge(grooveGeos);
    copperGeos.forEach((g) => g.dispose());
    grooveGeos.forEach((g) => g.dispose());
    disposables.push(mergedCopper, mergedGroove);

    discsGroup.add(new THREE.Mesh(mergedCopper, materials.copperDisc));
    discsGroup.add(new THREE.Mesh(mergedGroove, materials.darkGroove));

    // 4) Chip: rounded gold plate .40 x .54 x .05 (#c99a4e) with 6 small dark pins
    chipGroup = new THREE.Group();
    chipGroup.position.copy(cutFrame.pos);
    chipGroup.quaternion.copy(alignToCut);
    bodyGroup.add(chipGroup);

    const chipShape = buildRoundedChipShape(0.4, 0.54, 0.075);
    const chipGeo = new THREE.ExtrudeGeometry(chipShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 12,
    });
    chipGeo.center();
    chipGeo.rotateX(Math.PI / 2);
    disposables.push(chipGeo);
    chipGroup.add(new THREE.Mesh(chipGeo, materials.goldChip));

    const pinGeos: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 6; p++) {
      const row = p < 3 ? -0.15 : 0.15;
      const col = ((p % 3) - 1) * 0.15;
      const pg = new THREE.BoxGeometry(0.055, 0.032, 0.085);
      pg.translate(row, -0.028, col);
      pinGeos.push(pg);
    }
    const mergedPins = safeMerge(pinGeos);
    pinGeos.forEach((g) => g.dispose());
    disposables.push(mergedPins);
    chipGroup.add(new THREE.Mesh(mergedPins, materials.darkPin));

    const chipAnchor = new THREE.Object3D();
    chipAnchor.position.set(0.18, 0, 0);
    chipGroup.add(chipAnchor);
    anchors.chip = chipAnchor;

    // 5) Cap: lower end of body (CUT_T..1.0) with rim & grey-brown lining
    capGroup = new THREE.Group();
    bodyGroup.add(capGroup);

    const capFront = buildBodySegment(curve, CUT_T, 1.0, 'front', {
      steps: 10,
      capEnd: true,
    });
    const capBack = buildBodySegment(curve, CUT_T, 1.0, 'back', {
      steps: 10,
      capEnd: true,
    });
    const mergedCapPearl = safeMerge([capFront, capBack]);
    capFront.dispose();
    capBack.dispose();
    disposables.push(mergedCapPearl);
    capGroup.add(new THREE.Mesh(mergedCapPearl, materials.pearl));

    const capBand = buildBodySegment(curve, CUT_T, 1.0, 'band', {
      steps: 10,
      ringSegs: 10,
      capEnd: true,
    });
    disposables.push(capBand);
    capGroup.add(new THREE.Mesh(capBand, materials.metal));

    const capRim = buildCutRim(cutFrame, cutW, cutD, 0.036, 44);
    disposables.push(capRim);
    capGroup.add(new THREE.Mesh(capRim, materials.metal));

    const capLineGeo = buildCutPlate(cutFrame, cutW * 0.94, cutD * 0.94, 0, 36, true);
    disposables.push(capLineGeo);
    capGroup.add(new THREE.Mesh(capLineGeo, materials.capLining));
  }

  const cutLocalPos = cutFrame.pos.clone();
  const openDir = cutFrame.tangent.clone().normalize();
  const _tmpOffset = new THREE.Vector3();

  const setOpen = (rawK: number, time: number, hoverCore: number) => {
    if (!isHeroA || !coreGroup || !discsGroup || !chipGroup || !capGroup) return;
    const k = clamp(rawK, 0, 1);

    // Floating when open: .025 units, sin(1.1 * time), discs slightly out of step
    const floatA = Math.sin(1.1 * time) * 0.025 * k;
    const floatD = Math.sin(1.1 * time + 0.85) * 0.025 * k;
    const floatC = Math.sin(1.1 * time + 1.55) * 0.025 * k;
    const floatCap = Math.sin(1.1 * time + 2.1) * 0.025 * k;

    // Slide positions along openDir:
    // core -.20 to .42, discs .16 to 1.06, chip .30 to 1.82, cap 0 to 1.86
    coreGroup.position
      .copy(cutLocalPos)
      .addScaledVector(openDir, lerp(-0.2, 0.42, k) + floatA);
    discsGroup.position
      .copy(cutLocalPos)
      .addScaledVector(openDir, lerp(0.16, 1.06, k) + floatD);
    chipGroup.position
      .copy(cutLocalPos)
      .addScaledVector(openDir, lerp(0.3, 1.82, k) + floatC);

    _tmpOffset.copy(openDir).multiplyScalar(lerp(0, 1.86, k) + floatCap);
    capGroup.position.copy(_tmpOffset);

    // Only show inner mechanics once cap starts sliding so zero z-fighting closed
    const innerVisible = k > 0.005;
    coreGroup.visible = innerVisible;
    discsGroup.visible = innerVisible;
    chipGroup.visible = innerVisible;

    materials.coreMarble.uniforms.uTime.value = time;
    materials.coreMarble.uniforms.uGlow.value = k;
    materials.coreMarble.uniforms.uHover.value = hoverCore;

    materials.coreHalo.uniforms.uOpacity.value = k;
    materials.coreHalo.uniforms.uHover.value = hoverCore;

    if (coreLight) {
      coreLight.intensity = k * (4.2 + hoverCore * 3.0);
    }
  };

  const setPivotToCut = (t: number) => {
    const f = clamp(t, 0, 1);
    pivot.position.set(
      lerp(0, cutLocalPos.x * 0.55, f),
      lerp(0, cutLocalPos.y * 0.55, f),
      0,
    );
    bodyGroup.position.set(
      lerp(0, -cutLocalPos.x * 0.55, f),
      lerp(0, -cutLocalPos.y * 0.55, f),
      0,
    );
  };

  const setMirrorX = (mirror: boolean) => {
    bodyGroup.scale.x = mirror ? -1 : 1;
  };

  if (isHeroA) setOpen(0, 0, 0);

  return {
    root,
    pivot,
    bodyGroup,
    wireRig,
    coreMesh,
    coreHalo,
    coreLight,
    hitProxy,
    cutLocalPos,
    anchors,
    setOpen,
    setPivotToCut,
    setMirrorX,
    dispose: () => {
      disposables.forEach((g) => g.dispose());
      proxyMat.dispose();
      wireRig.dispose();
    },
  };
}
