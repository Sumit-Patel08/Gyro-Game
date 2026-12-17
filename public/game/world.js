import * as THREE from '/vendor/three/three.module.js';
import {
  TRACK_KERB_WIDTH,
  TRACK_ROAD_HALF_WIDTH,
  TRACK_WALL_HALF_WIDTH,
  buildTrackSamples,
} from './track.js';

function createSkyDome() {
  const skyGeo = new THREE.SphereGeometry(950, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: new THREE.Vector3(0.55, 0.24, -0.78).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(vWorldPos.y, -0.1, 1.0);
        vec3 horizon = vec3(0.92, 0.42, 0.20);
        vec3 midSky = vec3(0.18, 0.19, 0.36);
        vec3 zenith = vec3(0.03, 0.07, 0.16);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.24, h));
        col = mix(col, zenith, smoothstep(0.22, 0.72, h));

        float sunAmt = max(dot(normalize(vWorldPos), sunDir), 0.0);
        col += vec3(1.0, 0.65, 0.28) * pow(sunAmt, 12.0) * 0.48;
        col += vec3(1.0, 0.92, 0.75) * smoothstep(0.9965, 0.9992, sunAmt) * 1.4;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

function createAsphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1b1f28';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tire wear tracks
  ctx.fillStyle = 'rgba(10, 12, 16, 0.35)';
  ctx.fillRect(48, 0, 38, 256);
  ctx.fillRect(170, 0, 38, 256);

  for (let i = 0; i < 3800; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 22 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp highway edge lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(6, 0, 6, 256);
  ctx.fillRect(244, 0, 6, 256);

  // Dashed highway center stripe
  ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
  ctx.fillRect(124, 14, 8, 96);
  ctx.fillRect(124, 144, 8, 96);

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
  ctx.fillStyle = '#e11d48';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 64, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createHazardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#111827';
  for (let x = -64; x < 192; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 16, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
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
      ctx.fillStyle = (x / size + y / size) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildRibbonGeometry(samples, innerOffset, outerOffset, yBias = 0, uvScaleV = 0.06) {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const uvs = new Float32Array((count + 1) * 2 * 2);
  const indices = [];
  let accumDist = 0;

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    if (i > 0) {
      const prev = samples[(i - 1) % count];
      accumDist += Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z);
    }

    const vIdx = i * 2;
    positions[vIdx * 3] = s.x + s.nx * innerOffset;
    positions[vIdx * 3 + 1] = s.y + yBias;
    positions[vIdx * 3 + 2] = s.z + s.nz * innerOffset;

    positions[(vIdx + 1) * 3] = s.x + s.nx * outerOffset;
    positions[(vIdx + 1) * 3 + 1] = s.y + yBias;
    positions[(vIdx + 1) * 3 + 2] = s.z + s.nz * outerOffset;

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
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildVerticalWallRibbon(samples, lateralOffset, topOffset, bottomOffset) {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const x = s.x + s.nx * lateralOffset;
    const z = s.z + s.nz * lateralOffset;
    const vIdx = i * 2;

    positions[vIdx * 3] = x;
    positions[vIdx * 3 + 1] = s.y + bottomOffset;
    positions[vIdx * 3 + 2] = z;

    positions[(vIdx + 1) * 3] = x;
    positions[(vIdx + 1) * 3 + 1] = s.y + topOffset;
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

function mountainNoise(x, z) {
  const n1 = Math.sin(x * 0.011) * Math.cos(z * 0.011);
  const n2 = Math.sin(x * 0.024 + 1.4) * Math.sin(z * 0.021 - 0.7);
  const n3 = Math.cos((x + z) * 0.017);
  const ridge = 1 - Math.abs(n1 * 0.55 + n2 * 0.3 + n3 * 0.15);
  return ridge * ridge;
}

function createMountainTerrain(trackSampler) {
  const size = 1550;
  const segments = 112;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + 180;
    const z = pos.getZ(i) - 110;
    pos.setX(i, x);
    pos.setZ(i, z);

    const info = trackSampler.queryPosition(x, z);
    const roadBaseY = info.closestY - 0.25;
    const d = info.distanceFromCenter;

    let y = roadBaseY;
    if (d > TRACK_WALL_HALF_WIDTH + 2) {
      const blend = Math.min(1, (d - (TRACK_WALL_HALF_WIDTH + 2)) / 38);
      const ridge = mountainNoise(x, z);
      const outerBoost = Math.max(0, (Math.hypot(x - 180, z + 110) - 320) * 0.22);
      const mountainHeight = ridge * (55 + outerBoost * 1.4) - 4;
      y = roadBaseY + blend * blend * mountainHeight;
    }
    pos.setY(i, y);

    // Elevation-based alpine biome vertex colors (pine valley -> granite cliff -> snow cap)
    let r = 0.11;
    let g = 0.23;
    let b = 0.14;
    if (y > 68) {
      // Snow peak
      const snowBlend = Math.min(1, (y - 68) / 18);
      r = 0.32 + snowBlend * 0.56;
      g = 0.36 + snowBlend * 0.56;
      b = 0.42 + snowBlend * 0.54;
    } else if (y > 28) {
      // Granite alpine rock
      const rockBlend = Math.min(1, (y - 28) / 24);
      r = 0.11 + rockBlend * 0.21;
      g = 0.23 + rockBlend * 0.12;
      b = 0.14 + rockBlend * 0.24;
    }

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export function createWorld(scene, trackSampler, hurdles) {
  scene.background = new THREE.Color(0x161b2e);
  scene.fog = new THREE.FogExp2(0x1e2238, 0.00145);

  // Sunset Alpine Sky Dome
  scene.add(createSkyDome());

  // Atmospheric Warm Sun + Cool Sky Hemisphere Lighting
  const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x2b1f2d, 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffd6a5, 2.35);
  sunLight.position.set(65, 90, -50);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 280;
  const d = 80;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Sculpted Mountain Terrain
  scene.add(createMountainTerrain(trackSampler));

  const { samples } = buildTrackSamples(28);

  // Semi-gloss Mountain Asphalt Surface
  const roadMesh = new THREE.Mesh(
    buildRibbonGeometry(samples, -TRACK_ROAD_HALF_WIDTH, TRACK_ROAD_HALF_WIDTH, 0.04, 0.065),
    new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(),
      roughness: 0.44,
      metalness: 0.14,
    })
  );
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // Raised Racing Kerbs
  const kerbMat = new THREE.MeshStandardMaterial({
    map: createKerbTexture(),
    roughness: 0.68,
  });
  const leftKerb = new THREE.Mesh(
    buildRibbonGeometry(samples, -(TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH), -TRACK_ROAD_HALF_WIDTH, 0.055, 0.2),
    kerbMat
  );
  const rightKerb = new THREE.Mesh(
    buildRibbonGeometry(samples, TRACK_ROAD_HALF_WIDTH, TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH, 0.055, 0.2),
    kerbMat
  );
  leftKerb.receiveShadow = true;
  rightKerb.receiveShadow = true;
  scene.add(leftKerb, rightKerb);

  // Road Shoulder / Embankment Skirt (anchors elevated passes cleanly into mountains)
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
  const leftShoulder = new THREE.Mesh(
    buildRibbonGeometry(samples, -(TRACK_WALL_HALF_WIDTH + 1.5), -(TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH), 0.01, 0.05),
    shoulderMat
  );
  const rightShoulder = new THREE.Mesh(
    buildRibbonGeometry(samples, TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH, TRACK_WALL_HALF_WIDTH + 1.5, 0.01, 0.05),
    shoulderMat
  );
  scene.add(leftShoulder, rightShoulder);

  const viaductMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const wallOffset = TRACK_WALL_HALF_WIDTH + 0.9;
  scene.add(
    new THREE.Mesh(buildVerticalWallRibbon(samples, -wallOffset, 0.0, -14), viaductMat),
    new THREE.Mesh(buildVerticalWallRibbon(samples, wallOffset, 0.0, -14), viaductMat)
  );

  // Metallic Guardrails
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.72,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  const leftRail = new THREE.Mesh(buildVerticalWallRibbon(samples, -wallOffset, 0.9, 0.2), railMat);
  const rightRail = new THREE.Mesh(buildVerticalWallRibbon(samples, wallOffset, 0.9, 0.2), railMat);
  leftRail.castShadow = true;
  rightRail.castShadow = true;
  scene.add(leftRail, rightRail);

  // Start/Finish Illuminated Gantry
  const gantry = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(1.0, 6.8, 1.0);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 });
  const lp = new THREE.Mesh(pillarGeo, pillarMat);
  lp.position.set(-TRACK_ROAD_HALF_WIDTH - 1.1, 3.4, 0);
  const rp = new THREE.Mesh(pillarGeo, pillarMat);
  rp.position.set(TRACK_ROAD_HALF_WIDTH + 1.1, 3.4, 0);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry((TRACK_ROAD_HALF_WIDTH + 1.6) * 2, 1.5, 0.7),
    new THREE.MeshStandardMaterial({ map: createCheckeredTexture(), roughness: 0.35 })
  );
  banner.position.set(0, 6.1, 0);
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_ROAD_HALF_WIDTH * 2, 2.4),
    new THREE.MeshStandardMaterial({ map: createCheckeredTexture(), roughness: 0.75 })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.06, 0);
  gantry.add(lp, rp, banner, startLine);
  scene.add(gantry);

  // Mountain Ridge Tunnel / Rock Archway section (samples ~55%..62%)
  const tunnelStart = Math.floor(samples.length * 0.56);
  const tunnelEnd = Math.floor(samples.length * 0.61);
  const tunnelArchGeo = new THREE.TorusGeometry(TRACK_ROAD_HALF_WIDTH + 2.6, 1.2, 8, 18, Math.PI);
  const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, metalness: 0.1 });
  const tunnelCount = Math.floor((tunnelEnd - tunnelStart) / 2);
  const tunnelInst = new THREE.InstancedMesh(tunnelArchGeo, tunnelMat, tunnelCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tunnelCount; i++) {
    const s = samples[tunnelStart + i * 2];
    dummy.position.set(s.x, s.y - 0.5, s.z);
    dummy.rotation.set(0, Math.atan2(-s.tx, -s.tz), 0);
    dummy.scale.set(1, 0.85, 1.8);
    dummy.updateMatrix();
    tunnelInst.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tunnelInst);

  // Hurdle Meshes (Solid Chicane Barriers + Dynamic Knockable Cones)
  const hazardTex = createHazardTexture();
  const barrierGeo = new THREE.BoxGeometry(4.3, 1.05, 1.1);
  const barrierMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55 });
  const beaconGeo = new THREE.BoxGeometry(0.4, 0.2, 0.4);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.2,
  });

  const coneGeo = new THREE.ConeGeometry(0.36, 0.92, 10);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });

  const coneMeshes = [];
  for (const h of hurdles) {
    if (h.type === 'barrier') {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(barrierGeo, barrierMat);
      body.position.y = 0.525;
      body.castShadow = true;
      body.receiveShadow = true;
      const b1 = new THREE.Mesh(beaconGeo, beaconMat);
      b1.position.set(-1.5, 1.14, 0);
      const b2 = new THREE.Mesh(beaconGeo, beaconMat);
      b2.position.set(1.5, 1.14, 0);
      grp.add(body, b1, b2);
      grp.position.set(h.x, h.y, h.z);
      grp.rotation.y = h.yaw;
      scene.add(grp);
    } else {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.castShadow = true;
      cone.position.set(h.x, h.y + 0.46, h.z);
      scene.add(cone);
      coneMeshes.push({ data: h, mesh: cone });
    }
  }

  // Instanced Alpine Pine Trees
  const treePositions = [];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 650; i++) {
    const x = (rand() - 0.5) * 1150 + 180;
    const z = (rand() - 0.5) * 1150 - 110;
    const info = trackSampler.queryPosition(x, z);
    if (info.distanceFromCenter > TRACK_WALL_HALF_WIDTH + 6.5) {
      const ridge = mountainNoise(x, z);
      const outerBoost = Math.max(0, (Math.hypot(x - 180, z + 110) - 320) * 0.22);
      const y = info.closestY - 0.25 + ridge * (55 + outerBoost * 1.4) - 4;
      if (y < 52) {
        treePositions.push({ x, y, z, scale: 0.95 + rand() * 0.95 });
      }
    }
  }

  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.28, 0.44, 2.4, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.92 }),
    treePositions.length
  );
  const foliageInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.1, 6.2, 7),
    new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.88 }),
    treePositions.length
  );
  foliageInst.castShadow = true;

  treePositions.forEach((t, idx) => {
    dummy.scale.setScalar(t.scale);
    dummy.rotation.set(0, idx * 0.8, 0);
    dummy.position.set(t.x, t.y + 1.1 * t.scale, t.z);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, t.y + 4.4 * t.scale, t.z);
    dummy.updateMatrix();
    foliageInst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(trunkInst, foliageInst);

  // Instanced Highway Light Poles along the whole mountain loop
  const polePositions = [];
  for (let i = 0; i < samples.length; i += 12) {
    const s = samples[i];
    const side = (i / 12) % 2 === 0 ? 1 : -1;
    polePositions.push({
      x: s.x + s.nx * side * (TRACK_WALL_HALF_WIDTH + 1.8),
      y: s.y,
      z: s.z + s.nz * side * (TRACK_WALL_HALF_WIDTH + 1.8),
    });
  }
  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.16, 6.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.35 }),
    polePositions.length
  );
  const lampInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.75, 0.24, 0.75),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.8 }),
    polePositions.length
  );
  polePositions.forEach((p, idx) => {
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(p.x, p.y + 3.4, p.z);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, p.y + 6.85, p.z);
    dummy.updateMatrix();
    lampInst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(poleInst, lampInst);

  // Pooled Tire Drift Smoke Particles (InstancedMesh)
  const SMOKE_COUNT = 42;
  const smokePool = Array.from({ length: SMOKE_COUNT }, () => ({
    x: 0,
    y: -100,
    z: 0,
    life: 0,
    maxLife: 0.65,
    scale: 0.2,
  }));
  let smokeCursor = 0;
  const smokeInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.45, 7, 7),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.35, depthWrite: false }),
    SMOKE_COUNT
  );
  scene.add(smokeInst);

  return {
    update(physicsState, dt) {
      // Snap shadow frustum center to texel grid following the M5
      const texelSize = (d * 2) / 2048;
      const snappedX = Math.round(physicsState.x / texelSize) * texelSize;
      const snappedZ = Math.round(physicsState.z / texelSize) * texelSize;
      sunLight.position.set(snappedX + 65, physicsState.y + 90, snappedZ - 50);
      sunLight.target.position.set(snappedX, physicsState.y, snappedZ);
      sunLight.target.updateMatrixWorld();

      // Sync knockable cones
      for (const c of coneMeshes) {
        c.mesh.position.set(c.data.x, c.data.y + 0.46, c.data.z);
        c.mesh.rotation.set(c.data.rx, 0, c.data.rz);
      }

      // Emit drift smoke from rear wheels
      if (physicsState.drifting && physicsState.speedKmh > 25) {
        const fwdX = -Math.sin(physicsState.heading);
        const fwdZ = -Math.cos(physicsState.heading);
        const rightX = Math.cos(physicsState.heading);
        const rightZ = -Math.sin(physicsState.heading);

        for (const side of [-0.95, 0.95]) {
          const p = smokePool[smokeCursor];
          smokeCursor = (smokeCursor + 1) % SMOKE_COUNT;
          p.x = physicsState.x - fwdX * 1.45 + rightX * side + (Math.random() - 0.5) * 0.25;
          p.y = physicsState.y + 0.28;
          p.z = physicsState.z - fwdZ * 1.45 + rightZ * side + (Math.random() - 0.5) * 0.25;
          p.life = p.maxLife;
          p.scale = 0.55;
        }
      }

      for (let i = 0; i < SMOKE_COUNT; i++) {
        const p = smokePool[i];
        if (p.life > 0) {
          p.life -= dt;
          p.y += dt * 1.25;
          p.scale += dt * 2.4;
          const fade = Math.max(0, p.life / p.maxLife);
          dummy.position.set(p.x, p.y, p.z);
          dummy.scale.setScalar(p.scale * fade);
        } else {
          dummy.position.set(0, -200, 0);
          dummy.scale.setScalar(0.01);
        }
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        smokeInst.setMatrixAt(i, dummy.matrix);
      }
      smokeInst.instanceMatrix.needsUpdate = true;
    },
  };
}

