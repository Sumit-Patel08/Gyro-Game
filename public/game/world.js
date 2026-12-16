import * as THREE from '/vendor/three/three.module.js';
import {
  TRACK_KERB_WIDTH,
  TRACK_ROAD_HALF_WIDTH,
  TRACK_WALL_HALF_WIDTH,
  buildTrackSamples,
} from './track.js';

function createAsphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#242933';
  ctx.fillRect(0, 0, 256, 256);

  // Fine aggregate grain
  for (let i = 0; i < 3500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 26 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // White edge lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  ctx.fillRect(6, 0, 6, 256);
  ctx.fillRect(244, 0, 6, 256);

  // Dashed center line
  ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.fillRect(125, 16, 6, 96);
  ctx.fillRect(125, 144, 6, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createKerbTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 64, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createGrassTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e3a24';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const g = 48 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(24, ${g}, 28)`;
    ctx.fillRect(x, y, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  return tex;
}

function createCheckeredTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const size = 16;
  for (let y = 0; y < 64; y += size) {
    for (let x = 0; x < 256; x += size) {
      ctx.fillStyle = ((x / size + y / size) % 2 === 0) ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildRibbonGeometry(samples, innerOffset, outerOffset, yLevel, uvScaleV = 0.1) {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const normals = new Float32Array((count + 1) * 2 * 3);
  const uvs = new Float32Array((count + 1) * 2 * 2);
  const indices = [];

  let accumDist = 0;

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    if (i > 0) {
      const prev = samples[(i - 1) % count];
      accumDist += Math.hypot(s.x - prev.x, s.z - prev.z);
    }

    const vIdx = i * 2;
    const lx = s.x + s.nx * innerOffset;
    const lz = s.z + s.nz * innerOffset;
    const rx = s.x + s.nx * outerOffset;
    const rz = s.z + s.nz * outerOffset;

    positions[vIdx * 3] = lx;
    positions[vIdx * 3 + 1] = yLevel;
    positions[vIdx * 3 + 2] = lz;

    positions[(vIdx + 1) * 3] = rx;
    positions[(vIdx + 1) * 3 + 1] = yLevel;
    positions[(vIdx + 1) * 3 + 2] = rz;

    normals[vIdx * 3 + 1] = 1;
    normals[(vIdx + 1) * 3 + 1] = 1;

    uvs[vIdx * 2] = 0;
    uvs[vIdx * 2 + 1] = accumDist * uvScaleV;
    uvs[(vIdx + 1) * 2] = 1;
    uvs[(vIdx + 1) * 2 + 1] = accumDist * uvScaleV;

    if (i < count) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildVerticalWallRibbon(samples, lateralOffset, height, yBase = 0) {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const x = s.x + s.nx * lateralOffset;
    const z = s.z + s.nz * lateralOffset;
    const vIdx = i * 2;

    positions[vIdx * 3] = x;
    positions[vIdx * 3 + 1] = yBase;
    positions[vIdx * 3 + 2] = z;

    positions[(vIdx + 1) * 3] = x;
    positions[(vIdx + 1) * 3 + 1] = yBase + height;
    positions[(vIdx + 1) * 3 + 2] = z;

    if (i < count) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createWorld(scene, trackSampler) {
  scene.background = new THREE.Color(0x0b1628);
  scene.fog = new THREE.FogExp2(0x0d1b2f, 0.0022);

  // Ambient + Hemisphere + Dynamic Follow Sun Light
  const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.9);
  sunLight.position.set(55, 85, 35);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  const d = 75;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Grass Terrain
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1100, 1100),
    new THREE.MeshStandardMaterial({
      map: createGrassTexture(),
      roughness: 0.95,
      metalness: 0.0,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const { samples } = buildTrackSamples(22);

  // Asphalt Surface
  const roadGeo = buildRibbonGeometry(
    samples,
    -TRACK_ROAD_HALF_WIDTH,
    TRACK_ROAD_HALF_WIDTH,
    0.03,
    0.065
  );
  const roadMesh = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(),
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // Left & Right Kerbs
  const kerbMat = new THREE.MeshStandardMaterial({
    map: createKerbTexture(),
    roughness: 0.7,
  });
  const leftKerb = new THREE.Mesh(
    buildRibbonGeometry(
      samples,
      -(TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH),
      -TRACK_ROAD_HALF_WIDTH,
      0.04,
      0.22
    ),
    kerbMat
  );
  const rightKerb = new THREE.Mesh(
    buildRibbonGeometry(
      samples,
      TRACK_ROAD_HALF_WIDTH,
      TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH,
      0.04,
      0.22
    ),
    kerbMat
  );
  leftKerb.receiveShadow = true;
  rightKerb.receiveShadow = true;
  scene.add(leftKerb, rightKerb);

  // Outer & Inner Guardrails
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.7,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  const wallOffset = TRACK_WALL_HALF_WIDTH + 1.0;
  const leftRail = new THREE.Mesh(buildVerticalWallRibbon(samples, -wallOffset, 0.75, 0.25), railMat);
  const rightRail = new THREE.Mesh(buildVerticalWallRibbon(samples, wallOffset, 0.75, 0.25), railMat);
  leftRail.castShadow = true;
  rightRail.castShadow = true;
  scene.add(leftRail, rightRail);

  // Start / Finish Gantry Arch at (0, 0, 0)
  const gantryGroup = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(0.9, 6.2, 0.9);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-TRACK_ROAD_HALF_WIDTH - 0.8, 3.1, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.set(TRACK_ROAD_HALF_WIDTH + 0.8, 3.1, 0);
  rightPillar.castShadow = true;

  const banner = new THREE.Mesh(
    new THREE.BoxGeometry((TRACK_ROAD_HALF_WIDTH + 1.2) * 2, 1.35, 0.65),
    new THREE.MeshStandardMaterial({ map: createCheckeredTexture(), roughness: 0.4 })
  );
  banner.position.set(0, 5.7, 0);
  banner.castShadow = true;

  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_ROAD_HALF_WIDTH * 2, 2.2),
    new THREE.MeshStandardMaterial({ map: createCheckeredTexture(), roughness: 0.8 })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.045, 0);
  startLine.receiveShadow = true;

  gantryGroup.add(leftPillar, rightPillar, banner, startLine);
  scene.add(gantryGroup);

  // Instanced Trees & Buildings (keeps draw calls extremely low)
  const treePositions = [];
  const buildingPositions = [];

  // Deterministic pseudo-random placement safely outside track walls
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 320; i++) {
    const x = (rand() - 0.5) * 560;
    const z = (rand() - 0.5) * 560;
    const info = trackSampler.queryPosition(x, z);
    if (info.distanceFromCenter > TRACK_WALL_HALF_WIDTH + 6.5) {
      if (info.distanceFromCenter > 42 && rand() > 0.72) {
        buildingPositions.push({ x, z, h: 10 + rand() * 26, w: 8 + rand() * 10, rot: rand() * Math.PI });
      } else {
        treePositions.push({ x, z, scale: 0.8 + rand() * 0.75 });
      }
    }
  }

  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.2, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const foliageGeo = new THREE.ConeGeometry(1.85, 5.2, 8);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, treePositions.length);
  foliageInst.castShadow = true;

  const dummy = new THREE.Object3D();
  treePositions.forEach((t, idx) => {
    dummy.position.set(t.x, 1.1 * t.scale, t.z);
    dummy.scale.setScalar(t.scale);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, 4.1 * t.scale, t.z);
    dummy.updateMatrix();
    foliageInst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(trunkInst, foliageInst);

  if (buildingPositions.length > 0) {
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.25 });
    const bInst = new THREE.InstancedMesh(bGeo, bMat, buildingPositions.length);
    bInst.castShadow = true;
    bInst.receiveShadow = true;

    buildingPositions.forEach((b, idx) => {
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.scale.set(b.w, b.h, b.w);
      dummy.rotation.set(0, b.rot, 0);
      dummy.updateMatrix();
      bInst.setMatrixAt(idx, dummy.matrix);
    });
    scene.add(bInst);
  }

  // Instanced trackside light poles every 16 samples
  const polePositions = [];
  for (let i = 0; i < samples.length; i += 14) {
    const s = samples[i];
    const side = (i / 14) % 2 === 0 ? 1 : -1;
    polePositions.push({
      x: s.x + s.nx * side * (TRACK_WALL_HALF_WIDTH + 2.2),
      z: s.z + s.nz * side * (TRACK_WALL_HALF_WIDTH + 2.2),
    });
  }
  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.16, 6.5, 6),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.4 }),
    polePositions.length
  );
  const lampInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.7, 0.25, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.5 }),
    polePositions.length
  );
  polePositions.forEach((p, idx) => {
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(p.x, 3.25, p.z);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 6.6, p.z);
    dummy.updateMatrix();
    lampInst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(poleInst, lampInst);

  return {
    updateLightingTarget(carX, carZ) {
      // Snap shadow frustum center to shadow-map texel grid to prevent shadow edge shimmer
      const texelSize = (d * 2) / 2048;
      const snappedX = Math.round(carX / texelSize) * texelSize;
      const snappedZ = Math.round(carZ / texelSize) * texelSize;
      sunLight.position.set(snappedX + 55, 85, snappedZ + 35);
      sunLight.target.position.set(snappedX, 0, snappedZ);
      sunLight.target.updateMatrixWorld();
    },
  };
}
