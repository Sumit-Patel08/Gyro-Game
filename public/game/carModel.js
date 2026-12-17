import * as THREE from '/vendor/three/three.module.js';

export function createCarModel() {
  const root = new THREE.Group();
  // YXZ order ensures heading (Y) applies first, then road slope pitch (X) tilts along car forward axis
  root.rotation.order = 'YXZ';

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // BMW M5 Competition Marina Bay Blue Metallic + Shadowline Gloss Black + Carbon Fiber
  const mBluePaint = new THREE.MeshStandardMaterial({
    color: 0x1652a8,
    metalness: 0.84,
    roughness: 0.18,
  });

  const shadowlineBlack = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    metalness: 0.55,
    roughness: 0.28,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    metalness: 0.35,
    roughness: 0.38,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x060b14,
    metalness: 0.95,
    roughness: 0.08,
    transparent: true,
    opacity: 0.88,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xdbeafe,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.65,
    roughness: 0.2,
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
  });

  // Main M5 Sedan Lower Body & Wide Fenders
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.54, 4.78), mBluePaint);
  chassis.position.set(0, 0.55, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Flared M wheel arches (front & rear)
  const fenderGeo = new THREE.BoxGeometry(2.06, 0.34, 1.05);
  const frontFenders = new THREE.Mesh(fenderGeo, mBluePaint);
  frontFenders.position.set(0, 0.52, -1.42);
  frontFenders.castShadow = true;
  const rearFenders = new THREE.Mesh(fenderGeo, mBluePaint);
  rearFenders.position.set(0, 0.54, 1.42);
  rearFenders.castShadow = true;
  bodyGroup.add(frontFenders, rearFenders);

  // Sculpted Hood + Power Dome
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.16, 1.62), mBluePaint);
  hood.position.set(0, 0.84, -1.35);
  hood.rotation.x = 0.065;
  hood.castShadow = true;
  bodyGroup.add(hood);

  const powerDome = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 1.18), mBluePaint);
  powerDome.position.set(0, 0.91, -1.32);
  powerDome.rotation.x = 0.065;
  bodyGroup.add(powerDome);

  // Fastback Sedan Cabin + Carbon Roof
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.54, 2.2), glassMat);
  cabin.position.set(0, 1.08, 0.22);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  const carbonRoof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.07, 1.52), carbonMat);
  carbonRoof.position.set(0, 1.36, 0.22);
  carbonRoof.castShadow = true;
  bodyGroup.add(carbonRoof);

  // Rear Trunk Deck + Carbon M Lip Spoiler
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.16, 0.95), mBluePaint);
  trunk.position.set(0, 0.87, 1.84);
  trunk.castShadow = true;
  bodyGroup.add(trunk);

  const lipSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.07, 0.18), carbonMat);
  lipSpoiler.position.set(0, 0.98, 2.28);
  lipSpoiler.rotation.x = -0.22;
  lipSpoiler.castShadow = true;
  bodyGroup.add(lipSpoiler);

  // Signature BMW Twin Kidney Grille (gloss black surround + vertical slats)
  [-0.25, 0.25].forEach((xPos) => {
    const kidneyFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.08), shadowlineBlack);
    kidneyFrame.position.set(xPos, 0.63, -2.38);
    bodyGroup.add(kidneyFrame);

    for (let s = -1; s <= 1; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.1), shadowlineBlack);
      slat.position.set(xPos + s * 0.1, 0.63, -2.4);
      bodyGroup.add(slat);
    }
  });

  // Aggressive M Front Bumper Intakes & Carbon Splitter
  const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.2, 0.1), shadowlineBlack);
  frontIntake.position.set(0, 0.37, -2.37);
  bodyGroup.add(frontIntake);

  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.06, 0.35), carbonMat);
  frontSplitter.position.set(0, 0.26, -2.3);
  bodyGroup.add(frontSplitter);

  // Side Skirts & M Winged Side Mirrors
  [-0.98, 0.98].forEach((xPos) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.55), shadowlineBlack);
    skirt.position.set(xPos, 0.26, 0);
    bodyGroup.add(skirt);

    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.14), shadowlineBlack);
    mirrorArm.position.set(xPos * 0.95, 0.96, -0.58);
    bodyGroup.add(mirrorArm);

    const gill = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.24), shadowlineBlack);
    gill.position.set(xPos, 0.62, -0.92);
    bodyGroup.add(gill);
  });

  // Angular BMW LED Headlights & Angel-Eye DRLs
  [-0.72, 0.72].forEach((xPos) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.1), shadowlineBlack);
    housing.position.set(xPos, 0.67, -2.36);
    bodyGroup.add(housing);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.11), drlMat);
    drl.position.set(xPos, 0.63, -2.37);
    bodyGroup.add(drl);
  });

  const headlightBeam = new THREE.SpotLight(0xe0f2fe, 0, 85, Math.PI / 5, 0.5, 1.1);
  headlightBeam.position.set(0, 0.72, -2.3);
  headlightBeam.target.position.set(0, 0.1, -24);
  bodyGroup.add(headlightBeam);
  bodyGroup.add(headlightBeam.target);

  // Rear Diffuser + Quad Black Exhausts + Backfire Flames + L-Shaped Tail Lights
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 0.16), shadowlineBlack);
  rearDiffuser.position.set(0, 0.31, 2.35);
  bodyGroup.add(rearDiffuser);

  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.065, 0.42, 8);
  flameGeo.rotateX(Math.PI / 2);

  const exhaustFlames = [];
  [-0.7, -0.54, 0.54, 0.7].forEach((xPos) => {
    const tip = new THREE.Mesh(exhaustGeo, shadowlineBlack);
    tip.position.set(xPos, 0.27, 2.41);
    bodyGroup.add(tip);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(xPos, 0.27, 2.66);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);
  });

  // L-shaped BMW LED Tail Lights + Reverse Lamps
  [-0.7, 0.7].forEach((xPos) => {
    const tlOuter = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.08), tailLightMat);
    tlOuter.position.set(xPos, 0.76, 2.38);
    const tlInner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.08), tailLightMat);
    tlInner.position.set(xPos * 1.22, 0.72, 2.38);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.08), reverseLightMat);
    rev.position.set(xPos * 0.58, 0.72, 2.38);
    bodyGroup.add(tlOuter, tlInner, rev);
  });

  // M Competition Y-Spoke Wheels (radius 0.35m) + Gold M Carbon-Ceramic Brake Calipers
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.85, metalness: 0.1 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x272a30, roughness: 0.25, metalness: 0.88 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.6 });

  const tireGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.28, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.3, 0.42, 0.04);
  const caliperGeo = new THREE.BoxGeometry(0.12, 0.18, 0.14);

  const wheelSpecs = [
    { x: -0.97, z: -1.42, steerable: true, side: -1 },
    { x: 0.97, z: -1.42, steerable: true, side: 1 },
    { x: -0.98, z: 1.42, steerable: false, side: -1 },
    { x: 0.98, z: 1.42, steerable: false, side: 1 },
  ];

  const frontPivots = [];
  const wheelSpinGroups = [];

  for (const spec of wheelSpecs) {
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, 0.35, spec.z);

    // Non-spinning brake caliper
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(spec.side * -0.05, 0.02, 0.12);
    pivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, wheelMat);

    const spokeA = new THREE.Mesh(spokeGeo, wheelMat);
    const spokeB = new THREE.Mesh(spokeGeo, wheelMat);
    spokeB.rotation.x = Math.PI / 3;
    const spokeC = new THREE.Mesh(spokeGeo, wheelMat);
    spokeC.rotation.x = -Math.PI / 3;

    spinGroup.add(tire, rim, spokeA, spokeB, spokeC);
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
      drlMat.emissiveIntensity = headlightsOn ? 2.4 : 0.4;
      headlightBeam.intensity = headlightsOn ? 3.2 : 0;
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
      tailLightMat.emissiveIntensity = braking ? 3.5 : 0.75;
      reverseLightMat.emissiveIntensity = physicsState.gear === 'R' ? 2.6 : 0.0;

      // Quad exhaust shift flame
      const showFlame = physicsState.shiftFlashTimer > 0;
      flameMat.opacity = showFlame ? 0.9 : 0;
      for (const flame of exhaustFlames) {
        flame.visible = showFlame;
        if (showFlame) {
          const s = 0.8 + Math.random() * 0.6;
          flame.scale.set(1, 1, s);
        }
      }
    },
  };
}

