'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';

interface ArticulatedLimb {
  hip: THREE.Group;
  knee: THREE.Group;
}

function createLatheTorso(points: [number, number][], radialSegs = 28) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, radialSegs);
  geo.rotateZ(-Math.PI / 2); // align along +X axis
  geo.computeVertexNormals();
  return geo;
}

function buildSculpturalBull(mat: THREE.Material, hornMat: THREE.Material) {
  const root = new THREE.Group();

  // Torso (muscular chest hump + tapered waist along X, facing +X)
  const torsoGeo = createLatheTorso([
    [0.02, -1.18],
    [0.42, -1.05],
    [0.52, -0.55],
    [0.50, 0.0],
    [0.64, 0.45],
    [0.72, 0.85],
    [0.54, 1.18],
    [0.02, 1.28],
  ]);
  const torso = new THREE.Mesh(torsoGeo, mat);
  torso.position.y = 1.22;
  torso.scale.set(1.0, 1.12, 0.78);
  torso.castShadow = true;
  root.add(torso);

  // Muscular shoulder crest
  const humpGeo = new THREE.SphereGeometry(0.56, 24, 20);
  const hump = new THREE.Mesh(humpGeo, mat);
  hump.position.set(0.62, 1.56, 0);
  hump.scale.set(1.1, 0.95, 0.82);
  hump.castShadow = true;
  root.add(hump);

  // Neck + Head group (for lowering horns)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0.95, 1.42, 0);
  root.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(0.32, 0.50, 0.72, 22);
  neckGeo.rotateZ(-Math.PI / 2.35);
  const neck = new THREE.Mesh(neckGeo, mat);
  neck.position.set(0.28, 0.05, 0);
  neck.castShadow = true;
  neckPivot.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0.62, 0.14, 0);
  neckPivot.add(headGroup);

  const skullGeo = new THREE.SphereGeometry(0.34, 22, 18);
  const skull = new THREE.Mesh(skullGeo, mat);
  skull.scale.set(1.28, 0.92, 0.84);
  skull.rotation.z = -0.35;
  skull.castShadow = true;
  headGroup.add(skull);

  const snoutGeo = new THREE.CylinderGeometry(0.14, 0.22, 0.42, 18);
  snoutGeo.rotateZ(-Math.PI / 2.8);
  const snout = new THREE.Mesh(snoutGeo, mat);
  snout.position.set(0.32, -0.18, 0);
  snout.castShadow = true;
  headGroup.add(snout);

  // Sweeping curved horns (left & right)
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.08, 0.2, side * 0.22),
      new THREE.Vector3(0.22, 0.34, side * 0.52),
      new THREE.Vector3(0.46, 0.52, side * 0.62),
      new THREE.Vector3(0.62, 0.72, side * 0.48),
    ]);
    const hornGeo = new THREE.TubeGeometry(curve, 20, 0.055, 12, false);
    const horn = new THREE.Mesh(hornGeo, hornMat);
    horn.castShadow = true;
    headGroup.add(horn);
  }

  // Tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-1.1, 1.48, 0);
  root.add(tailPivot);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.22, -0.25, 0),
    new THREE.Vector3(-0.28, -0.68, 0.04),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.032, 8, false), mat);
  tailPivot.add(tail);

  // Articulated 4 legs
  const buildLeg = (x: number, z: number, upperR: number): ArticulatedLimb => {
    const hip = new THREE.Group();
    hip.position.set(x, 1.02, z);
    root.add(hip);

    const upperGeo = new THREE.CylinderGeometry(upperR, upperR * 0.68, 0.56, 14);
    const upper = new THREE.Mesh(upperGeo, mat);
    upper.position.y = -0.26;
    upper.castShadow = true;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.y = -0.52;
    hip.add(knee);

    const lowerGeo = new THREE.CylinderGeometry(upperR * 0.64, upperR * 0.48, 0.52, 12);
    const lower = new THREE.Mesh(lowerGeo, mat);
    lower.position.y = -0.24;
    lower.castShadow = true;
    knee.add(lower);

    const hoofGeo = new THREE.CylinderGeometry(upperR * 0.52, upperR * 0.62, 0.1, 12);
    const hoof = new THREE.Mesh(hoofGeo, hornMat);
    hoof.position.y = -0.48;
    knee.add(hoof);

    return { hip, knee };
  };

  const frontLeft = buildLeg(0.68, 0.34, 0.16);
  const frontRight = buildLeg(0.68, -0.34, 0.16);
  const backLeft = buildLeg(-0.78, 0.32, 0.17);
  const backRight = buildLeg(-0.78, -0.32, 0.17);

  return { root, torso, hump, neckPivot, headGroup, tailPivot, frontLeft, frontRight, backLeft, backRight };
}

function buildSculpturalBear(mat: THREE.Material, accentMat: THREE.Material) {
  const root = new THREE.Group();

  // Heavy bear torso (facing -X toward the bull, slightly reared/hunched)
  const torsoGeo = createLatheTorso([
    [0.02, -1.12],
    [0.52, -0.96],
    [0.64, -0.42],
    [0.68, 0.15],
    [0.74, 0.62],
    [0.56, 1.02],
    [0.02, 1.16],
  ]);
  const torso = new THREE.Mesh(torsoGeo, mat);
  torso.position.y = 1.38;
  torso.rotation.z = -0.18; // slightly elevated chest
  torso.scale.set(1.0, 1.1, 0.88);
  torso.castShadow = true;
  root.add(torso);

  // Broad shoulder mass
  const shoulderGeo = new THREE.SphereGeometry(0.62, 24, 20);
  const shoulder = new THREE.Mesh(shoulderGeo, mat);
  shoulder.position.set(-0.54, 1.72, 0);
  shoulder.scale.set(1.05, 1.0, 0.94);
  shoulder.castShadow = true;
  root.add(shoulder);

  // Bear Head & Neck
  const headPivot = new THREE.Group();
  headPivot.position.set(-0.96, 1.76, 0);
  root.add(headPivot);

  const craniumGeo = new THREE.SphereGeometry(0.42, 22, 18);
  const cranium = new THREE.Mesh(craniumGeo, mat);
  cranium.scale.set(1.15, 0.98, 0.96);
  cranium.castShadow = true;
  headPivot.add(cranium);

  const muzzleGeo = new THREE.CylinderGeometry(0.14, 0.24, 0.38, 16);
  muzzleGeo.rotateZ(Math.PI / 2.2);
  const muzzle = new THREE.Mesh(muzzleGeo, mat);
  muzzle.position.set(-0.42, -0.08, 0);
  muzzle.castShadow = true;
  headPivot.add(muzzle);

  // Rounded ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), mat);
    ear.position.set(0.06, 0.34, side * 0.28);
    ear.scale.set(0.7, 1, 0.9);
    headPivot.add(ear);
  }

  // Heavy Bear Limbs
  const buildBearLimb = (x: number, y: number, z: number, upperR: number): ArticulatedLimb => {
    const hip = new THREE.Group();
    hip.position.set(x, y, z);
    root.add(hip);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(upperR, upperR * 0.82, 0.64, 14), mat);
    upper.position.y = -0.3;
    upper.castShadow = true;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.y = -0.6;
    hip.add(knee);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(upperR * 0.8, upperR * 0.72, 0.56, 14), mat);
    lower.position.y = -0.26;
    lower.castShadow = true;
    knee.add(lower);

    const paw = new THREE.Mesh(new THREE.SphereGeometry(upperR * 0.78, 12, 10), accentMat);
    paw.position.set(-0.08, -0.54, 0);
    paw.scale.set(1.3, 0.5, 1.0);
    knee.add(paw);

    return { hip, knee };
  };

  const frontLeft = buildBearLimb(-0.62, 1.32, 0.42, 0.22);
  const frontRight = buildBearLimb(-0.62, 1.32, -0.42, 0.22);
  const backLeft = buildBearLimb(0.78, 1.12, 0.38, 0.23);
  const backRight = buildBearLimb(0.78, 1.12, -0.38, 0.23);

  return { root, torso, shoulder, headPivot, frontLeft, frontRight, backLeft, backRight };
}

/**
 * Cinematic 3D Sculptural Bull & Bear Confrontation Scene.
 * Brushed bronze Bull vs. obsidian-titanium Bear with articulated breathing,
 * horn-lowering step, stance shifting, soft shadows, and scroll-linked camera motion.
 */
export function BullBearScene3D({ className }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x09090c, 0.045);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(1.2, 2.5, 9.6);
    camera.lookAt(1.3, 1.2, 0);

    // Studio Lighting
    const ambient = new THREE.AmbientLight(0xd4d4d8, 0.38);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xf7e7c4, 2.8);
    keyLight.position.set(4.5, 7.5, 5.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -3;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.5);
    rimLight.position.set(-4.5, 4.2, -5.5);
    scene.add(rimLight);

    const warmFill = new THREE.PointLight(0xc8a96e, 1.6, 12);
    warmFill.position.set(-0.5, 1.8, 3.0);
    scene.add(warmFill);

    // Stage Group (shifted right on desktop so left editorial headline stays crisp)
    const stage = new THREE.Group();
    stage.position.set(1.75, -0.35, 0);
    scene.add(stage);

    // Subtle reflective floor + quantitative coordinate rings
    const floorGeo = new THREE.PlaneGeometry(24, 24);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x09090c,
      metalness: 0.65,
      roughness: 0.45,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    stage.add(floor);

    for (const r of [2.4, 3.6, 4.8]) {
      const ringGeo = new THREE.RingGeometry(r, r + 0.014, 96);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xc8a96e,
        transparent: true,
        opacity: r === 3.6 ? 0.22 : 0.1,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.005;
      stage.add(ring);
    }

    // Materials
    const bullMat = new THREE.MeshStandardMaterial({
      color: 0xc8a96e,
      metalness: 0.88,
      roughness: 0.28,
    });
    const bullHornMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0e8,
      metalness: 0.92,
      roughness: 0.16,
    });
    const bearMat = new THREE.MeshStandardMaterial({
      color: 0x262934,
      metalness: 0.82,
      roughness: 0.34,
    });
    const bearAccentMat = new THREE.MeshStandardMaterial({
      color: 0x52586b,
      metalness: 0.85,
      roughness: 0.26,
    });

    const bull = buildSculpturalBull(bullMat, bullHornMat);
    bull.root.position.set(-2.05, 0, 0.25);
    bull.root.rotation.y = 0.22;
    stage.add(bull.root);

    const bear = buildSculpturalBear(bearMat, bearAccentMat);
    bear.root.position.set(2.1, 0, -0.2);
    bear.root.rotation.y = -0.22;
    stage.add(bear.root);

    // Atmospheric Dust Particles
    const pCount = 320;
    const pPos = new Float32Array(pCount * 3);
    let seed = 13579;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (rand() - 0.5) * 11;
      pPos[i * 3 + 1] = 0.15 + rand() * 3.8;
      pPos[i * 3 + 2] = (rand() - 0.5) * 7;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xc8a96e,
      size: 0.03,
      transparent: true,
      opacity: 0.42,
    });
    const particles = new THREE.Points(pGeo, pMat);
    stage.add(particles);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      stage.position.x = w < 768 ? 0.0 : 1.75;
      stage.scale.setScalar(w < 768 ? 0.62 : 0.92);
      camera.updateProjectionMatrix();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let visible = true;
    let raf = 0;
    const start = performance.now();

    const animate = (now: number) => {
      const t = reduce ? 0.8 : (now - start) / 1000;
      const scrollRatio = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));

      // --- Bull Natural Animation ---
      const bullBreath = Math.sin(t * 1.45) * 0.025;
      bull.torso.scale.set(1.0, 1.12 + bullBreath, 0.78 + bullBreath * 0.8);
      bull.hump.position.y = 1.56 + bullBreath * 0.4;

      // Occasional horn-lowering & forward step cycle
      const chargeCycle = Math.max(0, Math.sin(t * 0.55 - 0.4));
      const chargeEase = chargeCycle * chargeCycle;
      bull.neckPivot.rotation.z = -0.18 * chargeEase + Math.sin(t * 1.1) * 0.03;
      bull.headGroup.rotation.z = -0.22 * chargeEase;
      bull.root.position.x = -2.05 + chargeEase * 0.24;
      bull.frontRight.hip.rotation.z = 0.28 * chargeEase;
      bull.frontRight.knee.rotation.z = -0.36 * chargeEase;
      bull.frontLeft.hip.rotation.z = -0.1 * chargeEase;
      bull.tailPivot.rotation.z = Math.sin(t * 2.1) * 0.14;

      // --- Bear Natural Animation ---
      const bearBreath = Math.sin(t * 1.15 + 1.1) * 0.028;
      bear.torso.scale.set(1.0, 1.1 + bearBreath, 0.88 + bearBreath * 0.8);
      bear.shoulder.position.y = 1.72 + bearBreath * 0.5;

      // Stance shift & head sweep
      const sway = Math.sin(t * 0.65) * 0.06;
      bear.root.rotation.y = -0.22 + sway;
      bear.headPivot.rotation.y = Math.sin(t * 0.85) * 0.16;
      bear.headPivot.rotation.z = Math.cos(t * 0.7) * 0.06;
      bear.frontLeft.hip.rotation.z = -0.12 - Math.max(0, Math.sin(t * 0.75)) * 0.18;
      bear.frontLeft.knee.rotation.z = 0.16 + Math.max(0, Math.sin(t * 0.75)) * 0.22;

      // Atmospheric drift + slow cinematic camera orbit & scroll transition
      particles.rotation.y = t * 0.02;
      const camX = 1.2 + Math.sin(t * 0.18) * 0.45 + pointerX * 0.35;
      const camY = 2.5 - pointerY * 0.22 + scrollRatio * 1.1;
      const camZ = 9.6 - scrollRatio * 1.6;
      camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.05);
      camera.lookAt(1.3, 1.15 - scrollRatio * 0.35, 0);

      renderer.render(scene, camera);

      if (visible && !reduce) {
        raf = requestAnimationFrame(animate);
      }
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !reduce) {
        raf = requestAnimationFrame(animate);
      }
    });
    io.observe(container);

    animate(performance.now());

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      floorGeo.dispose();
      floorMat.dispose();
      bullMat.dispose();
      bullHornMat.dispose();
      bearMat.dispose();
      bearAccentMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [reduce]);

  if (webglFailed) {
    return (
      <div
        aria-hidden
        className={className}
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 68% 50%, rgba(200, 169, 110, 0.18), rgba(9, 9, 12, 0) 70%)',
        }}
      />
    );
  }

  return <div ref={containerRef} className={className} aria-hidden />;
}
