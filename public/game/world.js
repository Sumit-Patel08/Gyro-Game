import * as THREE from '/vendor/three/three.module.js';
import {
  TRACK_KERB_WIDTH,
  TRACK_ROAD_HALF_WIDTH,
  TRACK_WALL_HALF_WIDTH,
  buildTrackSamples,
} from './track.js';
import { createGlowTexture } from './carModel.js';

export function createSunsetEnvironment(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#071329');
  grad.addColorStop(0.32, '#1e3a6e');
  grad.addColorStop(0.47, '#e2743b');
  grad.addColorStop(0.51, '#ffd999');
  grad.addColorStop(0.55, '#2b2a38');
  grad.addColorStop(1.0, '#0c111a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const sunGrad = ctx.createRadialGradient(340, 118, 4, 340, 118, 82);
  sunGrad.addColorStop(0, 'rgba(255, 252, 240, 1.0)');
  sunGrad.addColorStop(0.28, 'rgba(255, 205, 130, 0.88)');
  sunGrad.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(230, 35, 220, 175);

  ctx.fillStyle = 'rgba(200, 232, 255, 0.28)';
  ctx.fillRect(0, 48, 512, 8);
  ctx.fillRect(0, 78, 512, 5);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

function createSkyDome() {
  const skyGeo = new THREE.SphereGeometry(1100, 36, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: new THREE.Vector3(0.55, 0.22, -0.8).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(vWorldPos.y, -0.1, 1.0);
        vec3 horizon = vec3(0.95, 0.48, 0.24);
        vec3 midSky = vec3(0.16, 0.22, 0.44);
        vec3 zenith = vec3(0.03, 0.08, 0.18);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.22, h));
        col = mix(col, zenith, smoothstep(0.20, 0.72, h));

        float sunAmt = max(dot(normalize(vWorldPos), sunDir), 0.0);
        col += vec3(1.0, 0.68, 0.30) * pow(sunAmt, 10.0) * 0.58;
        col += vec3(1.0, 0.95, 0.82) * smoothstep(0.996, 0.9992, sunAmt) * 1.7;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

function createAsphaltTextures() {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Deep smooth slate tarmac base
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, size, size);

  // Smooth specular tire-wear grooves in 4 lanes
  const laneCenters = [150, 380, 644, 874];
  for (const cx of laneCenters) {
    const g = ctx.createLinearGradient(cx - 70, 0, cx + 70, 0);
    g.addColorStop(0, 'rgba(10,12,16,0)');
    g.addColorStop(0.5, 'rgba(6,8,12,0.34)');
    g.addColorStop(1, 'rgba(10,12,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 70, 0, 140, size);

    const rg = rCtx.createLinearGradient(cx - 70, 0, cx + 70, 0);
    rg.addColorStop(0, 'rgba(112,112,112,0)');
    rg.addColorStop(0.5, '#343434');
    rg.addColorStop(1, 'rgba(112,112,112,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(cx - 70, 0, 140, size);
  }

  // Fine smooth micro-grain (1px soft alpha dots — no blocky squares)
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const shade = 20 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.25)`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Crisp solid white highway edge lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.fillRect(22, 0, 16, size);
  ctx.fillRect(size - 38, 0, 16, size);

  // Double amber center median stripes
  ctx.fillStyle = 'rgba(251, 191, 36, 0.92)';
  ctx.fillRect(size / 2 - 14, 0, 9, size);
  ctx.fillRect(size / 2 + 5, 0, 9, size);

  // Dashed white lane dividers
  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  for (let y = 32; y < size; y += 256) {
    ctx.fillRect(size * 0.26, y, 10, 128);
    ctx.fillRect(size * 0.74 - 10, y, 10, 128);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 8;

  return { map, roughnessMap };
}

/**
 * Smooth radial-gradient terrain detail texture (eliminates blocky pixel squares on mountains).
 */
function createSmoothTerrainTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#d4d8dd';
  ctx.fillRect(0, 0, size, size);

  // Soft overlapping organic gradients instead of sharp squares
  let s = 9001;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const cx = rnd() * size;
    const cy = rnd() * size;
    const r = 18 + rnd() * 52;
    const bright = Math.floor(175 + rnd() * 68);
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    grad.addColorStop(0, `rgba(${bright}, ${bright}, ${bright}, 0.22)`);
    grad.addColorStop(1, `rgba(${bright}, ${bright}, ${bright}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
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

function createChevronTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  for (let x = 22; x <= 98; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x - 14, 10);
    ctx.lineTo(x + 6, 32);
    ctx.lineTo(x - 14, 54);
    ctx.stroke();
  }
  return new THREE.CanvasTexture(canvas);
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

function buildRibbonGeometry(samples, innerOffset, outerOffset, yBias = 0, uvScaleV = 0.04) {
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
      // Upward-facing (+Y) CCW winding
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D Concrete Jersey Barrier ribbon along the track edge (wide base tapering to narrow top).
 */
function buildJerseyBarrierGeometry(samples, centerOffset, flipSide = 1) {
  const profile = [
    [-0.40 * flipSide, -0.2],
    [-0.36 * flipSide, 0.28],
    [-0.14 * flipSide, 0.96],
    [0.14 * flipSide, 0.96],
    [0.36 * flipSide, 0.28],
    [0.40 * flipSide, -0.2],
  ];
  const pLen = profile.length;
  const count = samples.length;
  const positions = new Float32Array((count + 1) * pLen * 3);
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    for (let j = 0; j < pLen; j++) {
      const lat = centerOffset + profile[j][0];
      const h = profile[j][1];
      const vIdx = (i * pLen + j) * 3;
      positions[vIdx] = s.x + s.nx * lat;
      positions[vIdx + 1] = s.y + h;
      positions[vIdx + 2] = s.z + s.nz * lat;
    }
  }

  for (let i = 0; i < count; i++) {
    for (let j = 0; j < pLen - 1; j++) {
      const a = i * pLen + j;
      const b = a + 1;
      const c = (i + 1) * pLen + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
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

function buildContinuousTunnelGeometry(samples, startIdx, endIdx, radius) {
  const archSteps = 12;
  const sliceCount = endIdx - startIdx + 1;
  const positions = new Float32Array(sliceCount * (archSteps + 1) * 3);
  const indices = [];

  for (let i = 0; i < sliceCount; i++) {
    const s = samples[(startIdx + i) % samples.length];
    for (let j = 0; j <= archSteps; j++) {
      const theta = (j / archSteps) * Math.PI;
      const lateral = -Math.cos(theta) * radius;
      const height = Math.sin(theta) * (radius * 0.72);
      const vIdx = (i * (archSteps + 1) + j) * 3;
      positions[vIdx] = s.x + s.nx * lateral;
      positions[vIdx + 1] = s.y + height - 0.2;
      positions[vIdx + 2] = s.z + s.nz * lateral;
    }
  }

  for (let i = 0; i < sliceCount - 1; i++) {
    for (let j = 0; j < archSteps; j++) {
      const a = i * (archSteps + 1) + j;
      const b = a + 1;
      const c = (i + 1) * (archSteps + 1) + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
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
  const size = 1650;
  const segments = 150;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  // Keep terrain strictly below road surface inside this margin so grass NEVER covers the road
  const roadClearanceRadius = TRACK_WALL_HALF_WIDTH + 13.0;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + 180;
    const z = pos.getZ(i) - 110;
    pos.setX(i, x);
    pos.setZ(i, z);

    const info = trackSampler.queryPosition(x, z);
    const roadSubY = info.closestY - 1.85;
    const d = info.distanceFromCenter;

    let y = roadSubY;
    if (d > roadClearanceRadius) {
      const blend = Math.min(1, (d - roadClearanceRadius) / 42);
      const ridge = mountainNoise(x, z);
      const outerBoost = Math.max(0, (Math.hypot(x - 180, z + 110) - 320) * 0.25);
      const mountainHeight = ridge * (68 + outerBoost * 1.5) - 2.0;
      y = roadSubY + blend * blend * mountainHeight;
    }
    pos.setY(i, y);

    let r = 0.13;
    let g = 0.27;
    let b = 0.16;
    if (y > 68) {
      const snowBlend = Math.min(1, (y - 68) / 18);
      r = 0.35 + snowBlend * 0.58;
      g = 0.39 + snowBlend * 0.56;
      b = 0.45 + snowBlend * 0.53;
    } else if (y > 26) {
      const rockBlend = Math.min(1, (y - 26) / 22);
      r = 0.13 + rockBlend * 0.22;
      g = 0.27 + rockBlend * 0.12;
      b = 0.16 + rockBlend * 0.24;
    }

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const detailTex = createSmoothTerrainTexture();
  const mat = new THREE.MeshStandardMaterial({
    map: detailTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export function createWorld(scene, trackSampler, hurdles) {
  scene.background = new THREE.Color(0x161b2e);
  scene.fog = new THREE.FogExp2(0x23223b, 0.00125);

  scene.add(createSkyDome());

  const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x2b1f2d, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffd6a5, 2.55);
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
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);
  scene.add(sunLight.target);

  scene.add(createMountainTerrain(trackSampler));

  const { samples } = buildTrackSamples(56);

  // 4-Lane Glossy Mountain Expressway Asphalt
  const asphaltTex = createAsphaltTextures();
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.50,
    metalness: 0.20,
    envMapIntensity: 1.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMesh = new THREE.Mesh(
    buildRibbonGeometry(samples, -TRACK_ROAD_HALF_WIDTH, TRACK_ROAD_HALF_WIDTH, 0.06, 0.032),
    roadMat
  );
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // Kerbs
  const kerbMat = new THREE.MeshStandardMaterial({
    map: createKerbTexture(),
    roughness: 0.58,
  });
  const leftKerb = new THREE.Mesh(
    buildRibbonGeometry(samples, -(TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH), -TRACK_ROAD_HALF_WIDTH, 0.07, 0.2),
    kerbMat
  );
  const rightKerb = new THREE.Mesh(
    buildRibbonGeometry(samples, TRACK_ROAD_HALF_WIDTH, TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH, 0.07, 0.2),
    kerbMat
  );
  leftKerb.receiveShadow = true;
  rightKerb.receiveShadow = true;
  scene.add(leftKerb, rightKerb);

  // Paved Shoulder Aprons & Retaining Viaduct Walls (100% solid between barriers)
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.85, metalness: 0.08 });
  const leftShoulder = new THREE.Mesh(
    buildRibbonGeometry(samples, -(TRACK_WALL_HALF_WIDTH + 1.4), -(TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH), 0.04, 0.04),
    shoulderMat
  );
  const rightShoulder = new THREE.Mesh(
    buildRibbonGeometry(samples, TRACK_ROAD_HALF_WIDTH + TRACK_KERB_WIDTH, TRACK_WALL_HALF_WIDTH + 1.4, 0.04, 0.04),
    shoulderMat
  );
  leftShoulder.receiveShadow = true;
  rightShoulder.receiveShadow = true;
  scene.add(leftShoulder, rightShoulder);

  const viaductMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const wallOffset = TRACK_WALL_HALF_WIDTH + 0.9;
  scene.add(
    new THREE.Mesh(buildVerticalWallRibbon(samples, -wallOffset, 0.05, -15), viaductMat),
    new THREE.Mesh(buildVerticalWallRibbon(samples, wallOffset, 0.05, -15), viaductMat)
  );

  // Solid 3D Concrete Jersey Barriers along both edges
  const barrierConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.72,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const leftWall = new THREE.Mesh(buildJerseyBarrierGeometry(samples, -wallOffset, -1), barrierConcreteMat);
  const rightWall = new THREE.Mesh(buildJerseyBarrierGeometry(samples, wallOffset, 1), barrierConcreteMat);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  scene.add(leftWall, rightWall);

  // Start/Finish Illuminated Racing Gantry + Intermediate Highway Arches
  const dummy = new THREE.Object3D();
  const gantry = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(1.1, 7.6, 1.1);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.25 });
  const lp = new THREE.Mesh(pillarGeo, pillarMat);
  lp.position.set(-TRACK_ROAD_HALF_WIDTH - 1.2, 3.8, 0);
  const rp = new THREE.Mesh(pillarGeo, pillarMat);
  rp.position.set(TRACK_ROAD_HALF_WIDTH + 1.2, 3.8, 0);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry((TRACK_ROAD_HALF_WIDTH + 1.8) * 2, 1.55, 0.75),
    new THREE.MeshStandardMaterial({ map: createCheckeredTexture(), roughness: 0.35 })
  );
  banner.position.set(0, 6.6, 0);
  const neonStrip = new THREE.Mesh(
    new THREE.BoxGeometry((TRACK_ROAD_HALF_WIDTH + 1.8) * 2, 0.2, 0.82),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.8 })
  );
  neonStrip.position.set(0, 5.7, 0);
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_ROAD_HALF_WIDTH * 2, 2.6),
    new THREE.MeshStandardMaterial({ map: createCheckeredTexture(), roughness: 0.65 })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.085, 0);
  gantry.add(lp, rp, banner, neonStrip, startLine);
  scene.add(gantry);

  // Asphalt-Style Glowing Neon Highway Arches every ~130 samples
  const archSpan = TRACK_WALL_HALF_WIDTH * 2 + 2.2;
  const archBarMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.4,
  });
  for (let i = 110; i < samples.length - 60; i += 140) {
    const s = samples[i];
    const arch = new THREE.Group();
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.2, 0.65), pillarMat);
    legL.position.set(-archSpan / 2, 3.6, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.2, 0.65), pillarMat);
    legR.position.set(archSpan / 2, 3.6, 0);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(archSpan + 0.8, 0.45, 0.7), pillarMat);
    topBar.position.set(0, 7.0, 0);
    const glowBar = new THREE.Mesh(new THREE.BoxGeometry(archSpan - 0.8, 0.18, 0.76), archBarMat);
    glowBar.position.set(0, 6.7, 0);
    arch.add(legL, legR, topBar, glowBar);
    arch.position.set(s.x, s.y, s.z);
    arch.rotation.y = Math.atan2(-s.tx, -s.tz);
    scene.add(arch);
  }

  // Continuous Vaulted Mountain Tunnel + Glowing Overhead Lights
  const tunnelStart = Math.floor(samples.length * 0.55);
  const tunnelEnd = Math.floor(samples.length * 0.62);
  const tunnelGeo = buildContinuousTunnelGeometry(samples, tunnelStart, tunnelEnd, TRACK_WALL_HALF_WIDTH + 0.9);
  const tunnelMesh = new THREE.Mesh(
    tunnelGeo,
    new THREE.MeshStandardMaterial({
      color: 0x1e2532,
      roughness: 0.75,
      metalness: 0.2,
      side: THREE.DoubleSide,
    })
  );
  scene.add(tunnelMesh);

  const tunnelLampCount = Math.floor((tunnelEnd - tunnelStart) / 6);
  const tunnelLampInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.8, 0.2, 1.4),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 3.2 }),
    tunnelLampCount
  );
  for (let i = 0; i < tunnelLampCount; i++) {
    const s = samples[tunnelStart + i * 6];
    dummy.position.set(s.x, s.y + (TRACK_WALL_HALF_WIDTH + 0.9) * 0.7 - 0.5, s.z);
    dummy.rotation.set(0, Math.atan2(-s.tx, -s.tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tunnelLampInst.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tunnelLampInst);

  // Asphalt-Style Glowing Neon Chevron Corner Signs on Curves
  const chevronTex = createChevronTexture();
  const chevronMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissiveMap: chevronTex,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.0,
  });
  const chevronPositions = [];
  for (let i = 14; i < samples.length - 14; i += 12) {
    const prev = samples[i - 6];
    const next = samples[i + 6];
    const turnCross = prev.tx * next.tz - prev.tz * next.tx;
    if (Math.abs(turnCross) > 0.12) {
      const outside = turnCross > 0 ? -1 : 1;
      const s = samples[i];
      chevronPositions.push({
        x: s.x + s.nx * outside * (wallOffset + 1.2),
        y: s.y + 2.1,
        z: s.z + s.nz * outside * (wallOffset + 1.2),
        yaw: Math.atan2(-s.tx, -s.tz),
      });
    }
  }
  if (chevronPositions.length > 0) {
    const chevInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 1.35, 0.18), chevronMat, chevronPositions.length);
    chevronPositions.forEach((c, idx) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevInst.setMatrixAt(idx, dummy.matrix);
    });
    scene.add(chevInst);
  }

  // Hurdles (Solid Concrete Chicanes + Knockable Orange Cones)
  const hazardTex = createHazardTexture();
  const barrierGeo = new THREE.BoxGeometry(4.3, 1.05, 1.1);
  const barrierMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5 });
  const beaconGeo = new THREE.BoxGeometry(0.42, 0.22, 0.42);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 3.0,
  });
  const amberGlowTex = createGlowTexture('rgba(255,220,120,0.95)', 'rgba(245,158,11,0.42)');

  const coneGeo = new THREE.ConeGeometry(0.36, 0.94, 16);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0x9a3412,
    emissiveIntensity: 0.45,
    roughness: 0.42,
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

      [-1.5, 1.5].forEach((bx) => {
        const spr = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: amberGlowTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: 0.75,
          })
        );
        spr.position.set(bx, 1.25, 0);
        spr.scale.set(1.8, 1.8, 1);
        grp.add(spr);
      });

      grp.position.set(h.x, h.y, h.z);
      grp.rotation.y = h.yaw;
      scene.add(grp);
    } else {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.castShadow = true;
      cone.position.set(h.x, h.y + 0.47, h.z);
      scene.add(cone);
      coneMeshes.push({ data: h, mesh: cone });
    }
  }

  // Smooth 14-Segment Multi-Tiered Alpine Pine Trees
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
    if (info.distanceFromCenter > TRACK_WALL_HALF_WIDTH + 16.0) {
      const blend = Math.min(1, (info.distanceFromCenter - (TRACK_WALL_HALF_WIDTH + 13.0)) / 42);
      const ridge = mountainNoise(x, z);
      const outerBoost = Math.max(0, (Math.hypot(x - 180, z + 110) - 320) * 0.25);
      const y = info.closestY - 1.85 + blend * blend * (ridge * (68 + outerBoost * 1.5) - 2.0);
      if (y < 54) {
        treePositions.push({ x, y, z, scale: 0.95 + rand() * 0.95 });
      }
    }
  }

  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.26, 0.44, 2.5, 10),
    new THREE.MeshStandardMaterial({ color: 0x452d1d, roughness: 0.92 }),
    treePositions.length
  );
  const foliageLowInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.35, 4.4, 14),
    new THREE.MeshStandardMaterial({ color: 0x134e2a, roughness: 0.88 }),
    treePositions.length
  );
  const foliageHighInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.65, 4.2, 14),
    new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.86 }),
    treePositions.length
  );
  foliageLowInst.castShadow = true;

  treePositions.forEach((t, idx) => {
    dummy.scale.setScalar(t.scale);
    dummy.rotation.set(0, idx * 0.8, 0);
    dummy.position.set(t.x, t.y + 1.2 * t.scale, t.z);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, t.y + 3.6 * t.scale, t.z);
    dummy.updateMatrix();
    foliageLowInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, t.y + 6.0 * t.scale, t.z);
    dummy.updateMatrix();
    foliageHighInst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(trunkInst, foliageLowInst, foliageHighInst);

  // Streetlight Poles
  const polePositions = [];
  for (let i = 0; i < samples.length; i += 28) {
    const s = samples[i];
    if (i >= tunnelStart && i <= tunnelEnd) continue;
    const side = (i / 28) % 2 === 0 ? 1 : -1;
    polePositions.push({
      x: s.x + s.nx * side * (TRACK_WALL_HALF_WIDTH + 1.8),
      y: s.y,
      z: s.z + s.nz * side * (TRACK_WALL_HALF_WIDTH + 1.8),
    });
  }
  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.16, 7.0, 10),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.3 }),
    polePositions.length
  );
  const lampInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.85, 0.22, 0.85),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 2.5 }),
    polePositions.length
  );
  polePositions.forEach((p, idx) => {
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(p.x, p.y + 3.5, p.z);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, p.y + 7.05, p.z);
    dummy.updateMatrix();
    lampInst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(poleInst, lampInst);

  // Drift Tire Smoke Particles
  const SMOKE_COUNT = 46;
  const smokePool = Array.from({ length: SMOKE_COUNT }, () => ({
    x: 0,
    y: -100,
    z: 0,
    life: 0,
    maxLife: 0.7,
    scale: 0.2,
  }));
  let smokeCursor = 0;
  const smokeInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.48, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.35, depthWrite: false }),
    SMOKE_COUNT
  );
  scene.add(smokeInst);

  return {
    update(physicsState, dt) {
      const texelSize = (d * 2) / 2048;
      const snappedX = Math.round(physicsState.x / texelSize) * texelSize;
      const snappedZ = Math.round(physicsState.z / texelSize) * texelSize;
      sunLight.position.set(snappedX + 65, physicsState.y + 90, snappedZ - 50);
      sunLight.target.position.set(snappedX, physicsState.y, snappedZ);
      sunLight.target.updateMatrixWorld();

      for (const c of coneMeshes) {
        c.mesh.position.set(c.data.x, c.data.y + 0.47, c.data.z);
        c.mesh.rotation.set(c.data.rx, 0, c.data.rz);
      }

      if (physicsState.drifting && physicsState.speedKmh > 25) {
        const fwdX = -Math.sin(physicsState.heading);
        const fwdZ = -Math.cos(physicsState.heading);
        const rightX = Math.cos(physicsState.heading);
        const rightZ = -Math.sin(physicsState.heading);

        for (const side of [-0.96, 0.96]) {
          const p = smokePool[smokeCursor];
          smokeCursor = (smokeCursor + 1) % SMOKE_COUNT;
          p.x = physicsState.x - fwdX * 1.48 + rightX * side + (Math.random() - 0.5) * 0.25;
          p.y = physicsState.y + 0.28;
          p.z = physicsState.z - fwdZ * 1.48 + rightZ * side + (Math.random() - 0.5) * 0.25;
          p.life = p.maxLife;
          p.scale = 0.55;
        }
      }

      for (let i = 0; i < SMOKE_COUNT; i++) {
        const p = smokePool[i];
        if (p.life > 0) {
          p.life -= dt;
          p.y += dt * 1.3;
          p.scale += dt * 2.5;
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
