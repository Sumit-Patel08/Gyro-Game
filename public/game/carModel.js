import * as THREE from '/vendor/three/three.module.js';

export function createCarModel() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    metalness: 0.65,
    roughness: 0.25,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.35,
    roughness: 0.55,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.9,
    roughness: 0.1,
    transparent: true,
    opacity: 0.85,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  // Lower chassis
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 4.35), paintMat);
  lowerBody.position.set(0, 0.56, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyGroup.add(lowerBody);

  // Sculpted hood slope
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.45), paintMat);
  hood.position.set(0, 0.84, -1.25);
  hood.rotation.x = 0.08;
  hood.castShadow = true;
  bodyGroup.add(hood);

  // Cabin / roof
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.54, 1.95), glassMat);
  cabin.position.set(0, 1.07, 0.15);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 1.45), paintMat);
  roof.position.set(0, 1.35, 0.22);
  roof.castShadow = true;
  bodyGroup.add(roof);

  // Front splitter & side skirts
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.45), trimMat);
  splitter.position.set(0, 0.28, -2.12);
  splitter.castShadow = true;
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.16, 0.3), trimMat);
  diffuser.position.set(0, 0.3, 2.12);
  bodyGroup.add(diffuser);

  // Rear racing wing
  const wingDeck = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.34), trimMat);
  wingDeck.position.set(0, 1.15, 2.02);
  wingDeck.rotation.x = -0.1;
  wingDeck.castShadow = true;
  bodyGroup.add(wingDeck);

  [-0.62, 0.62].forEach((xPos) => {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.2), trimMat);
    strut.position.set(xPos, 0.97, 2.02);
    bodyGroup.add(strut);
  });

  // Headlights
  [-0.68, 0.68].forEach((xPos) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), headlightMat);
    hl.position.set(xPos, 0.66, -2.17);
    bodyGroup.add(hl);
  });

  // Non-shadow headlight beam for night-style depth without GPU cost
  const headlightBeam = new THREE.SpotLight(0xe0f2fe, 0, 48, Math.PI / 5, 0.55, 1.2);
  headlightBeam.position.set(0, 0.72, -2.1);
  headlightBeam.target.position.set(0, 0.2, -18);
  bodyGroup.add(headlightBeam);
  bodyGroup.add(headlightBeam.target);

  // Tail / Brake light bar + Reverse lamps
  [-0.66, 0.66].forEach((xPos) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.08), brakeLightMat);
    tl.position.set(xPos, 0.7, 2.17);
    bodyGroup.add(tl);

    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), reverseLightMat);
    rev.position.set(xPos * 0.45, 0.7, 2.17);
    bodyGroup.add(rev);
  });

  // Wheels (radius 0.34m)
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.1,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.25,
    metalness: 0.85,
  });

  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 20);
  tireGeo.rotateZ(Math.PI / 2);

  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.27, 12);
  rimGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(0.28, 0.36, 0.05);

  const wheelSpecs = [
    { name: 'fl', x: -0.96, z: -1.34, steerable: true },
    { name: 'fr', x: 0.96, z: -1.34, steerable: true },
    { name: 'rl', x: -0.96, z: 1.34, steerable: false },
    { name: 'rr', x: 0.96, z: 1.34, steerable: false },
  ];

  const frontPivots = [];
  const wheelSpinGroups = [];

  for (const spec of wheelSpecs) {
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, 0.34, spec.z);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    const spokeA = new THREE.Mesh(spokeGeo, trimMat);
    const spokeB = new THREE.Mesh(spokeGeo, trimMat);
    spokeB.rotation.x = Math.PI / 2;

    spinGroup.add(tire, rim, spokeA, spokeB);
    pivot.add(spinGroup);
    root.add(pivot);

    wheelSpinGroups.push(spinGroup);
    if (spec.steerable) {
      frontPivots.push(pivot);
    }
  }

  let headlightsOn = true;

  return {
    root,
    setHeadlights(enabled) {
      headlightsOn = Boolean(enabled);
      headlightMat.emissiveIntensity = headlightsOn ? 1.8 : 0.15;
      headlightBeam.intensity = headlightsOn ? 2.4 : 0;
    },
    toggleHeadlights() {
      this.setHeadlights(!headlightsOn);
      return headlightsOn;
    },
    update(physicsState, inputs) {
      root.position.set(physicsState.x, physicsState.y, physicsState.z);
      root.rotation.y = physicsState.heading;

      bodyGroup.rotation.x = physicsState.pitch;
      bodyGroup.rotation.z = physicsState.roll;

      for (const pivot of frontPivots) {
        // Positive visualSteerAngle = turn RIGHT -> negative Three.js Y rotation
        pivot.rotation.y = -physicsState.visualSteerAngle;
      }

      for (const spinGroup of wheelSpinGroups) {
        // Moving forward (-Z) rolls wheel forward (-X rotation)
        spinGroup.rotation.x = -physicsState.wheelRotation;
      }

      const braking = (inputs.brake > 0.05 || inputs.handbrake || physicsState.gear === 'P');
      brakeLightMat.emissiveIntensity = braking ? 2.8 : 0.45;
      reverseLightMat.emissiveIntensity = physicsState.gear === 'R' ? 2.2 : 0.0;
    },
  };
}
