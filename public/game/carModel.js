import * as THREE from '/vendor/three/three.module.js';

export function createGlowTexture(innerColor = 'rgba(255,255,255,1)', midColor = 'rgba(255,255,255,0.35)') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.28, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createCarbonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      ctx.fillStyle = (x + y) % 16 === 0 ? '#1e232e' : '#0c0e13';
      ctx.fillRect(x, y, 4, 4);
      ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

function createBrakeDiscTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8b95a5';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(30,41,59,0.55)';
  ctx.lineWidth = 2;
  for (let r = 24; r < 60; r += 5) {
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Generates a seamless lofted 3D automotive body shell from transverse cross-section profiles
 * so the car has realistic tumblehome, curved fenders, tapered nose/tail, and smooth normals.
 */
function buildLoftedMeshGeometry(slices, ringPointFn, capEnds = true) {
  const sampleRing = ringPointFn(slices[0]);
  const ringCount = sampleRing.length;
  const sliceCount = slices.length;

  const extraVerts = capEnds ? 2 : 0;
  const positions = new Float32Array((sliceCount * ringCount + extraVerts) * 3);
  const indices = [];

  for (let i = 0; i < sliceCount; i++) {
    const pts = ringPointFn(slices[i]);
    for (let j = 0; j < ringCount; j++) {
      const idx = (i * ringCount + j) * 3;
      positions[idx] = pts[j][0];
      positions[idx + 1] = pts[j][1];
      positions[idx + 2] = pts[j][2];
    }
  }

  // Outward-facing CCW winding: (a, b, c) and (b, d, c)
  for (let i = 0; i < sliceCount - 1; i++) {
    for (let j = 0; j < ringCount; j++) {
      const jNext = (j + 1) % ringCount;
      const a = i * ringCount + j;
      const b = i * ringCount + jNext;
      const c = (i + 1) * ringCount + j;
      const d = (i + 1) * ringCount + jNext;
      indices.push(a, b, c, b, d, c);
    }
  }

  if (capEnds) {
    const frontRing = ringPointFn(slices[0]);
    const rearRing = ringPointFn(slices[sliceCount - 1]);
    const avgY = (ring) => ring.reduce((acc, p) => acc + p[1], 0) / ring.length;

    const frontCenterIdx = sliceCount * ringCount;
    positions[frontCenterIdx * 3] = 0;
    positions[frontCenterIdx * 3 + 1] = avgY(frontRing);
    positions[frontCenterIdx * 3 + 2] = frontRing[0][2];

    const rearCenterIdx = frontCenterIdx + 1;
    positions[rearCenterIdx * 3] = 0;
    positions[rearCenterIdx * 3 + 1] = avgY(rearRing);
    positions[rearCenterIdx * 3 + 2] = rearRing[0][2];

    for (let j = 0; j < ringCount; j++) {
      const jNext = (j + 1) % ringCount;
      // Front cap faces -Z
      indices.push(frontCenterIdx, jNext, j);
      // Rear cap faces +Z
      const rBase = (sliceCount - 1) * ringCount;
      indices.push(rearCenterIdx, rBase + j, rBase + jNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Smooth BMW M5 Competition longitudinal cross-sections (-Z front -> +Z rear)
const M5_BODY_SLICES = [
  { z: -2.48, halfW: 0.66, bottomY: 0.24, beltHalfW: 0.62, beltY: 0.44, roofHalfW: 0.50, roofY: 0.48, crown: 0.02 },
  { z: -2.32, halfW: 0.88, bottomY: 0.22, beltHalfW: 0.84, beltY: 0.64, roofHalfW: 0.68, roofY: 0.69, crown: 0.04 },
  { z: -1.90, halfW: 0.96, bottomY: 0.22, beltHalfW: 0.91, beltY: 0.77, roofHalfW: 0.76, roofY: 0.81, crown: 0.05 },
  { z: -1.46, halfW: 1.00, bottomY: 0.23, beltHalfW: 0.94, beltY: 0.84, roofHalfW: 0.79, roofY: 0.87, crown: 0.05 },
  { z: -0.92, halfW: 0.94, bottomY: 0.22, beltHalfW: 0.90, beltY: 0.89, roofHalfW: 0.76, roofY: 0.92, crown: 0.04 },
  { z: -0.38, halfW: 0.93, bottomY: 0.22, beltHalfW: 0.89, beltY: 0.91, roofHalfW: 0.66, roofY: 1.32, crown: 0.05 },
  { z: 0.12,  halfW: 0.94, bottomY: 0.22, beltHalfW: 0.90, beltY: 0.92, roofHalfW: 0.65, roofY: 1.37, crown: 0.05 },
  { z: 0.68,  halfW: 0.95, bottomY: 0.22, beltHalfW: 0.91, beltY: 0.93, roofHalfW: 0.65, roofY: 1.34, crown: 0.04 },
  { z: 1.32,  halfW: 1.00, bottomY: 0.23, beltHalfW: 0.95, beltY: 0.96, roofHalfW: 0.74, roofY: 1.04, crown: 0.04 },
  { z: 1.82,  halfW: 0.98, bottomY: 0.24, beltHalfW: 0.92, beltY: 0.96, roofHalfW: 0.78, roofY: 0.98, crown: 0.03 },
  { z: 2.26,  halfW: 0.88, bottomY: 0.27, beltHalfW: 0.84, beltY: 0.93, roofHalfW: 0.73, roofY: 0.95, crown: 0.02 },
  { z: 2.42,  halfW: 0.74, bottomY: 0.30, beltHalfW: 0.70, beltY: 0.85, roofHalfW: 0.58, roofY: 0.87, crown: 0.01 },
];

function m5BodyRing(s) {
  const z = s.z;
  return [
    [0, s.bottomY, z],
    [s.halfW * 0.88, s.bottomY + 0.02, z],
    [s.halfW, s.bottomY + 0.16, z],
    [s.halfW * 1.01, (s.bottomY + s.beltY) * 0.55, z],
    [s.beltHalfW, s.beltY, z],
    [(s.beltHalfW + s.roofHalfW) * 0.52, (s.beltY + s.roofY) * 0.52, z],
    [s.roofHalfW, s.roofY, z],
    [s.roofHalfW * 0.45, s.roofY + s.crown, z],
    [0, s.roofY + s.crown * 1.15, z],
    [-s.roofHalfW * 0.45, s.roofY + s.crown, z],
    [-s.roofHalfW, s.roofY, z],
    [-(s.beltHalfW + s.roofHalfW) * 0.52, (s.beltY + s.roofY) * 0.52, z],
    [-s.beltHalfW, s.beltY, z],
    [-s.halfW * 1.01, (s.bottomY + s.beltY) * 0.55, z],
    [-s.halfW, s.bottomY + 0.16, z],
    [-s.halfW * 0.88, s.bottomY + 0.02, z],
  ];
}

// Flush wrap-around curved glass overlay hugging the cabin slices
const M5_GLASS_SLICES = [
  { z: -0.88, beltHalfW: 0.78, beltY: 0.93, roofHalfW: 0.74, roofY: 0.94 },
  { z: -0.36, beltHalfW: 0.87, beltY: 0.94, roofHalfW: 0.65, roofY: 1.31 },
  { z: 0.12,  beltHalfW: 0.88, beltY: 0.95, roofHalfW: 0.64, roofY: 1.35 },
  { z: 0.66,  beltHalfW: 0.89, beltY: 0.96, roofHalfW: 0.64, roofY: 1.32 },
  { z: 1.28,  beltHalfW: 0.88, beltY: 0.98, roofHalfW: 0.72, roofY: 1.03 },
];

function m5GlassRing(s) {
  const z = s.z;
  return [
    [0, s.beltY, z],
    [s.beltHalfW, s.beltY + 0.01, z],
    [(s.beltHalfW + s.roofHalfW) * 0.51, (s.beltY + s.roofY) * 0.51, z],
    [s.roofHalfW, s.roofY, z],
    [0, s.roofY + 0.03, z],
    [-s.roofHalfW, s.roofY, z],
    [-(s.beltHalfW + s.roofHalfW) * 0.51, (s.beltY + s.roofY) * 0.51, z],
    [-s.beltHalfW, s.beltY + 0.01, z],
  ];
}

function createRealisticTireGeometry() {
  const pts = [
    new THREE.Vector2(0.22, -0.15),
    new THREE.Vector2(0.295, -0.152),
    new THREE.Vector2(0.35, -0.132),
    new THREE.Vector2(0.365, -0.092),
    new THREE.Vector2(0.368, 0.0),
    new THREE.Vector2(0.365, 0.092),
    new THREE.Vector2(0.35, 0.132),
    new THREE.Vector2(0.295, 0.152),
    new THREE.Vector2(0.22, 0.15),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createCarModel() {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const mBluePaint = new THREE.MeshPhysicalMaterial({
    color: 0x1054b5,
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.1,
  });

  const shadowlineBlack = new THREE.MeshPhysicalMaterial({
    color: 0x090c12,
    metalness: 0.65,
    roughness: 0.2,
    clearcoat: 0.85,
    envMapIntensity: 1.4,
  });

  const chromeTrim = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.96,
    roughness: 0.1,
    envMapIntensity: 1.8,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: createCarbonTexture(),
    color: 0x262b36,
    metalness: 0.35,
    roughness: 0.25,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.4,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x030712,
    metalness: 0.2,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.4,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 3.2,
  });

  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff1e2d,
    emissiveIntensity: 1.0,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
  });

  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Grounded AO Underbody Contact Shadow (anchors car visually onto tarmac)
  const aoTex = createGlowTexture('rgba(0,0,0,0.78)', 'rgba(0,0,0,0.38)');
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.45),
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.075, 0);
  root.add(contactShadow);

  // Seamless Lofted BMW M5 Body + Flush Curved Glass Cabin
  const bodyMesh = new THREE.Mesh(buildLoftedMeshGeometry(M5_BODY_SLICES, m5BodyRing, true), mBluePaint);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  const glassMesh = new THREE.Mesh(buildLoftedMeshGeometry(M5_GLASS_SLICES, m5GlassRing, true), glassMat);
  bodyGroup.add(glassMesh);

  // Subtle curved carbon roof inlay flush with roof crown
  const roofCurve = new THREE.Mesh(
    new THREE.CylinderGeometry(3.8, 3.8, 0.96, 16, 1, false, -0.15, 0.30),
    carbonMat
  );
  roofCurve.rotation.z = Math.PI / 2;
  roofCurve.rotation.y = Math.PI / 2;
  roofCurve.position.set(0, -2.385, 0.14);
  bodyGroup.add(roofCurve);

  // Wheel Arch Flares & Dark Wheel-Well Recesses
  const archGeo = new THREE.TorusGeometry(0.435, 0.075, 12, 26, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  const wellGeo = new THREE.CylinderGeometry(0.425, 0.425, 0.34, 18, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);

  [
    { x: -0.96, z: -1.46 },
    { x: 0.96, z: -1.46 },
    { x: -0.97, z: 1.44 },
    { x: 0.97, z: 1.44 },
  ].forEach((pos) => {
    const flare = new THREE.Mesh(archGeo, mBluePaint);
    flare.position.set(pos.x, 0.41, pos.z);
    flare.castShadow = true;
    bodyGroup.add(flare);

    const liner = new THREE.Mesh(wellGeo, shadowlineBlack);
    liner.position.set(pos.x * 0.85, 0.41, pos.z);
    bodyGroup.add(liner);
  });

  // Carbon Front Splitter, Side Skirts & Aero M Mirrors
  const splitter = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 0.05, 18, 1, false, -Math.PI / 2, Math.PI), carbonMat);
  splitter.scale.set(1.04, 1, 0.42);
  splitter.position.set(0, 0.22, -2.26);
  splitter.rotation.y = Math.PI;
  bodyGroup.add(splitter);

  [-0.95, 0.95].forEach((xPos) => {
    const skirt = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 2.05, 4, 8), carbonMat);
    skirt.rotation.x = Math.PI / 2;
    skirt.position.set(xPos, 0.23, 0);
    bodyGroup.add(skirt);

    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), carbonMat);
    mirrorCap.scale.set(1.3, 0.75, 1.15);
    mirrorCap.position.set(xPos * 0.98, 1.01, -0.58);
    bodyGroup.add(mirrorCap);
  });

  // Signature Twin-Kidney Grille (rounded beveled frames + chrome slats)
  [-0.22, 0.22].forEach((xPos) => {
    const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 14), shadowlineBlack);
    frame.rotation.x = Math.PI / 2;
    frame.scale.set(1.08, 1, 0.72);
    frame.position.set(xPos, 0.50, -2.44);
    bodyGroup.add(frame);

    for (let s = -2; s <= 2; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.18, 0.09), chromeTrim);
      slat.position.set(xPos + s * 0.055, 0.50, -2.45);
      bodyGroup.add(slat);
    }
  });

  // Angular Twin-L BMW Laser Headlights + Soft Bloom Halos
  const blueWhiteGlowTex = createGlowTexture('rgba(235,248,255,0.95)', 'rgba(56,189,248,0.4)');
  const redGlowTex = createGlowTexture('rgba(255,140,140,0.95)', 'rgba(239,68,68,0.48)');
  const headSprites = [];
  const tailSprites = [];

  [-0.64, 0.64].forEach((xPos) => {
    const drl = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.26, 4, 8), drlMat);
    drl.rotation.z = Math.PI / 2 + (xPos > 0 ? 0.14 : -0.14);
    drl.position.set(xPos, 0.58, -2.38);
    bodyGroup.add(drl);

    const hSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: blueWhiteGlowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.78,
      })
    );
    hSprite.position.set(xPos, 0.58, -2.48);
    hSprite.scale.set(1.25, 0.8, 1);
    bodyGroup.add(hSprite);
    headSprites.push(hSprite);
  });

  const headlightBeam = new THREE.SpotLight(0xe0f2fe, 0, 115, Math.PI / 4.5, 0.55, 1.0);
  headlightBeam.position.set(0, 0.64, -2.4);
  headlightBeam.target.position.set(0, 0.05, -28);
  bodyGroup.add(headlightBeam);
  bodyGroup.add(headlightBeam.target);

  // Curved Rear Carbon Lip Wing + Finned Diffuser + Quad Exhausts + Sweeping L-Tail Lights
  const rearWing = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 1.38, 4, 8), carbonMat);
  rearWing.rotation.z = Math.PI / 2;
  rearWing.position.set(0, 0.96, 2.29);
  bodyGroup.add(rearWing);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 0.14), shadowlineBlack);
  diffuser.position.set(0, 0.34, 2.38);
  bodyGroup.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.22, 14);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.075, 0.58, 10);
  flameGeo.rotateX(Math.PI / 2);

  const exhaustFlames = [];
  [-0.58, -0.44, 0.44, 0.58].forEach((xPos) => {
    const tip = new THREE.Mesh(exhaustGeo, chromeTrim);
    tip.position.set(xPos, 0.32, 2.42);
    bodyGroup.add(tip);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(xPos, 0.32, 2.74);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);
  });

  // Sleek Sweeping BMW OLED L-Shaped Tail Lights
  [-0.54, 0.54].forEach((xPos) => {
    const tlBlade = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.36, 4, 8), tailLightMat);
    tlBlade.rotation.z = Math.PI / 2 + (xPos > 0 ? -0.08 : 0.08);
    tlBlade.position.set(xPos, 0.80, 2.43);
    const tlWrap = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.12, 4, 8), tailLightMat);
    tlWrap.position.set(xPos * 1.28, 0.77, 2.40);
    const rev = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.15, 4, 6), reverseLightMat);
    rev.rotation.z = Math.PI / 2;
    rev.position.set(xPos * 0.65, 0.75, 2.435);
    bodyGroup.add(tlBlade, tlWrap, rev);

    const tSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: redGlowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.52,
      })
    );
    tSprite.position.set(xPos, 0.79, 2.53);
    tSprite.scale.set(1.35, 0.7, 1);
    bodyGroup.add(tSprite);
    tailSprites.push(tSprite);
  });

  // Smooth 32-segment LatheGeometry Tires + Concave 10-Spoke Wheels + Brake Rotors
  const tireGeo = createRealisticTireGeometry();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f1116, roughness: 0.86, metalness: 0.08 });
  const wheelMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a2e38,
    metalness: 0.94,
    roughness: 0.16,
    clearcoat: 0.8,
    envMapIntensity: 1.7,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    map: createBrakeDiscTexture(),
    metalness: 0.85,
    roughness: 0.28,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    metalness: 0.55,
    roughness: 0.25,
  });

  const rimBarrelGeo = new THREE.CylinderGeometry(0.245, 0.245, 0.24, 24, 1, true);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.04, 20);
  rotorGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.25, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.038, 0.46, 0.03);
  const caliperGeo = new THREE.BoxGeometry(0.09, 0.17, 0.12);

  const wheelSpecs = [
    { x: -0.96, z: -1.46, steerable: true, side: -1 },
    { x: 0.96, z: -1.46, steerable: true, side: 1 },
    { x: -0.97, z: 1.44, steerable: false, side: -1 },
    { x: 0.97, z: 1.44, steerable: false, side: 1 },
  ];

  const frontPivots = [];
  const wheelSpinGroups = [];

  for (const spec of wheelSpecs) {
    const pivot = new THREE.Group();
    // Tire radius 0.368m at y=0.415 places tire bottom cleanly on the 0.06m asphalt surface
    pivot.position.set(spec.x, 0.415, spec.z);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(spec.side * -0.02, 0.04, 0.14);
    pivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;

    const barrel = new THREE.Mesh(rimBarrelGeo, wheelMat);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = spec.side * -0.02;
    const hub = new THREE.Mesh(hubGeo, chromeTrim);

    spinGroup.add(tire, barrel, rotor, hub);

    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Mesh(spokeGeo, wheelMat);
      sp.position.x = spec.side * 0.105;
      sp.rotation.x = (k * Math.PI) / 5;
      spinGroup.add(sp);
    }

    pivot.add(spinGroup);
    root.add(pivot);

    wheelSpinGroups.push(spinGroup);
    if (spec.steerable) frontPivots.push(pivot);
  }

  let headlightsOn = true;

  return {
    root,
    setHeadlights(enabled) {
      headlightsOn = Boolean(enabled);
      drlMat.emissiveIntensity = headlightsOn ? 3.2 : 0.4;
      headlightBeam.intensity = headlightsOn ? 3.8 : 0;
      for (const s of headSprites) s.material.opacity = headlightsOn ? 0.78 : 0.12;
    },
    toggleHeadlights() {
      this.setHeadlights(!headlightsOn);
      return headlightsOn;
    },
    update(physicsState, inputs) {
      root.position.set(physicsState.x, physicsState.y, physicsState.z);
      root.rotation.y = physicsState.heading;
      root.rotation.x = physicsState.roadPitch || 0;

      bodyGroup.rotation.x = physicsState.pitch;
      bodyGroup.rotation.z = physicsState.roll;

      for (const pivot of frontPivots) {
        pivot.rotation.y = -physicsState.visualSteerAngle;
      }

      for (const spinGroup of wheelSpinGroups) {
        spinGroup.rotation.x = -physicsState.wheelRotation;
      }

      const braking = inputs.brake > 0.05 || inputs.handbrake;
      tailLightMat.emissiveIntensity = braking ? 4.4 : 1.0;
      for (const s of tailSprites) {
        s.material.opacity = braking ? 0.94 : 0.46;
        s.scale.set(braking ? 1.7 : 1.3, braking ? 0.95 : 0.68, 1);
      }
      reverseLightMat.emissiveIntensity = physicsState.gear === 'R' ? 2.8 : 0.0;

      const showFlame = physicsState.shiftFlashTimer > 0;
      flameMat.opacity = showFlame ? 0.94 : 0;
      for (const flame of exhaustFlames) {
        flame.visible = showFlame;
        if (showFlame) {
          flame.scale.set(1, 1, 0.8 + Math.random() * 0.65);
        }
      }
    },
  };
}
