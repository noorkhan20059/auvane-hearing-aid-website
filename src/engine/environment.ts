import * as THREE from 'three';

/**
 * Generates the espresso studio room environment map once in code.
 * Matches the exact softbox configuration specified:
 * - dark brown room #1d1411
 * - large warm white above left (7.5)
 * - tall one right (5)
 * - narrow one left (3.2)
 * - dim one below (1.5)
 * - strip behind above (5.5)
 * - weak brown wall in front (0.9)
 */
export function buildStudioEnvironment(renderer: THREE.WebGLRenderer): {
  texture: THREE.Texture;
  dispose: () => void;
} {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#1d1411');

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    hex: string,
    intensity: number,
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    geometries.push(geo);
    const col = new THREE.Color(hex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    materials.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
  };

  // Enclosed dark brown room shell
  const roomGeo = new THREE.BoxGeometry(36, 26, 36);
  geometries.push(roomGeo);
  const roomMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#1d1411'),
    side: THREE.BackSide,
    toneMapped: false,
  });
  materials.push(roomMat);
  envScene.add(new THREE.Mesh(roomGeo, roomMat));

  // Large warm white above left (strength 7.5)
  addSoftbox(14, 10, [-9, 10, 8], [0, 0, 0], '#fff3e8', 7.5);
  // Tall softbox right (strength 5)
  addSoftbox(6, 18, [13, 1.5, 4], [0, 0, 0], '#ffd2b2', 5.0);
  // Narrow softbox left (strength 3.2)
  addSoftbox(3, 14, [-13, 0, -2], [0, 0, 0], '#ffe7d6', 3.2);
  // Dim one below (strength 1.5)
  addSoftbox(18, 12, [0, -11, 2], [0, 0, 0], '#9e7660', 1.5);
  // Strip behind above (strength 5.5)
  addSoftbox(18, 2.8, [0, 9.5, -11], [0, 0, 0], '#ffefe2', 5.5);
  // Weak brown wall in front (strength 0.9)
  addSoftbox(22, 16, [0, 0, 15], [0, 0, 0], '#785a4a', 0.9);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.045);

  pmrem.dispose();
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());

  return {
    texture: rt.texture,
    dispose: () => rt.dispose(),
  };
}

export function buildDirectLights(scene: THREE.Scene): {
  key: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
} {
  // Key light: #fff0e4 at 1.05 from (-4, 6, 7)
  const key = new THREE.DirectionalLight('#fff0e4', 1.05);
  key.position.set(-4, 6, 7);
  scene.add(key);

  // Copper rim light: #ffc7a4 at 1.3 from (8, 2, -3)
  const rim = new THREE.DirectionalLight('#ffc7a4', 1.3);
  rim.position.set(8, 2, -3);
  scene.add(rim);

  // Subtle warm/espresso hemisphere bounce for crevice legibility
  const hemi = new THREE.HemisphereLight('#ffe7d8', '#221815', 0.18);
  scene.add(hemi);

  return { key, rim, hemi };
}
