'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';

const FILAMENT_VERT = /* glsl */ `
  attribute float aPhase;
  varying float vPhase;

  void main() {
    vPhase = aPhase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FILAMENT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uWaveOffset;
  uniform vec3 uBaseColor;
  uniform vec3 uPulseColor;
  uniform float uOpacity;
  varying float vPhase;

  void main() {
    float wave = exp(-pow(fract(vPhase - uTime * 0.24 + uWaveOffset) - 0.5, 2.0) * 38.0);
    vec3 col = mix(uBaseColor, uPulseColor, wave * 0.9);
    float alpha = uOpacity + wave * 0.48;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`;

interface NetworkPart {
  group: THREE.Group;
  uniforms: {
    uTime: { value: number };
    uWaveOffset: { value: number };
    uBaseColor: { value: THREE.Color };
    uPulseColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  dispose: () => void;
}

function sampleObjectToNetwork(
  object: THREE.Object3D,
  opts: {
    sampleCount: number;
    maxNeighbors: number;
    maxDist: number;
    baseColor: number;
    pulseColor: number;
    opacity: number;
    waveOffset: number;
    nodeRadius?: number;
    nodeStride?: number;
  },
): NetworkPart | null {
  const meshes: THREE.Mesh[] = [];
  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).geometry) {
      meshes.push(child as THREE.Mesh);
    }
  });
  if (meshes.length === 0) return null;

  const points: THREE.Vector3[] = [];
  const perMesh = Math.max(80, Math.floor(opts.sampleCount / meshes.length));
  const tempPos = new THREE.Vector3();

  for (const mesh of meshes) {
    try {
      const sampler = new MeshSurfaceSampler(mesh).build();
      for (let i = 0; i < perMesh; i++) {
        sampler.sample(tempPos);
        tempPos.applyMatrix4(mesh.matrixWorld);
        points.push(tempPos.clone());
      }
    } catch {
      // Skip degenerate submeshes
    }
  }
  if (points.length < 16) return null;

  const linePositions: number[] = [];
  const linePhases: number[] = [];
  const maxDistSq = opts.maxDist * opts.maxDist;

  for (let i = 0; i < points.length; i++) {
    const pA = points[i];
    const nearest: { idx: number; d2: number }[] = [];
    for (let j = i + 1; j < points.length; j++) {
      const d2 = pA.distanceToSquared(points[j]);
      if (d2 < maxDistSq) nearest.push({ idx: j, d2 });
    }
    nearest.sort((a, b) => a.d2 - b.d2);
    const take = Math.min(opts.maxNeighbors, nearest.length);
    for (let k = 0; k < take; k++) {
      const pB = points[nearest[k].idx];
      linePositions.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
      const phase = (pA.x + 2.5) * 0.22 + pA.y * 0.08;
      linePhases.push(phase, phase + 0.05);
    }
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  lineGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(linePhases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uWaveOffset: { value: opts.waveOffset },
    uBaseColor: { value: new THREE.Color(opts.baseColor) },
    uPulseColor: { value: new THREE.Color(opts.pulseColor) },
    uOpacity: { value: opts.opacity },
  };

  const lineMat = new THREE.ShaderMaterial({
    vertexShader: FILAMENT_VERT,
    fragmentShader: FILAMENT_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const segments = new THREE.LineSegments(lineGeo, lineMat);

  // Subtle translucent inner volume shell for 3D depth without hiding filaments
  const stride = opts.nodeStride ?? 5;
  const nodePts = points.filter((_, idx) => idx % stride === 0);
  const nodeGeo = new THREE.SphereGeometry(opts.nodeRadius ?? 0.014, 6, 6);
  const nodeMat = new THREE.MeshBasicMaterial({
    color: opts.pulseColor,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nodesMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, nodePts.length);
  const dummy = new THREE.Object3D();
  nodePts.forEach((pt, idx) => {
    dummy.position.copy(pt);
    dummy.updateMatrix();
    nodesMesh.setMatrixAt(idx, dummy.matrix);
  });
  nodesMesh.instanceMatrix.needsUpdate = true;

  const group = new THREE.Group();
  group.add(segments);
  group.add(nodesMesh);

  return {
    group,
    uniforms,
    dispose: () => {
      lineGeo.dispose();
      lineMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
    },
  };
}

function createLatheAlongX(points: [number, number][], radialSegs = 28) {
  const geo = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    radialSegs,
  );
  geo.rotateZ(-Math.PI / 2);
  return geo;
}

/**
 * Builds articulated anatomical reference meshes for the Charging Bull
 * (torso, lowered head & sweeping horns, raised lunging foreleg, tail)
 * and converts each part into a dense champagne-gold 3D filament network.
 */
function createProceduralNetworkBull() {
  const mat = new THREE.MeshBasicMaterial();
  const root = new THREE.Group();
  const parts: NetworkPart[] = [];
  const tempGeos: THREE.BufferGeometry[] = [];
  const track = (g: THREE.BufferGeometry) => {
    tempGeos.push(g);
    return g;
  };

  // 1. Muscular Charging Body + Rear Legs + Grounded Left Foreleg
  const bodyObj = new THREE.Group();
  const torso = new THREE.Mesh(
    track(
      createLatheAlongX([
        [0.02, -1.25],
        [0.42, -1.05],
        [0.52, -0.5],
        [0.54, 0.05],
        [0.68, 0.5],
        [0.74, 0.88],
        [0.52, 1.2],
        [0.02, 1.32],
      ]),
    ),
    mat,
  );
  torso.position.set(0, 1.28, 0);
  torso.rotation.z = 0.14; // elevated chest / charging slope
  torso.scale.set(1.02, 1.08, 0.76);
  bodyObj.add(torso);

  const shoulderHump = new THREE.Mesh(track(new THREE.SphereGeometry(0.56, 22, 18)), mat);
  shoulderHump.position.set(0.62, 1.66, 0);
  shoulderHump.scale.set(1.12, 0.94, 0.8);
  bodyObj.add(shoulderHump);

  // Extended rear legs (charging push)
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.82, 1.18, side * 0.28),
      new THREE.Vector3(-1.12, 0.65, side * 0.3),
      new THREE.Vector3(-1.32, 0.08, side * 0.28),
    ]);
    bodyObj.add(new THREE.Mesh(track(new THREE.TubeGeometry(curve, 14, 0.14, 10, false)), mat));
  }
  // Planted left foreleg
  const plantedLeg = new THREE.Mesh(
    track(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.66, 1.15, 0.3),
          new THREE.Vector3(0.84, 0.62, 0.32),
          new THREE.Vector3(0.95, 0.08, 0.32),
        ]),
        14,
        0.13,
        10,
        false,
      ),
    ),
    mat,
  );
  bodyObj.add(plantedLeg);

  const bodyNet = sampleObjectToNetwork(bodyObj, {
    sampleCount: 1650,
    maxNeighbors: 3,
    maxDist: 0.32,
    baseColor: 0xc8a96e,
    pulseColor: 0xfef3c7,
    opacity: 0.42,
    waveOffset: 0.0,
    nodeStride: 4,
  });
  if (bodyNet) {
    root.add(bodyNet.group);
    parts.push(bodyNet);
  }

  // 2. Lowered Head & Prominent Sweeping Horns (pivoted at neck)
  const headPivot = new THREE.Group();
  headPivot.position.set(1.02, 1.38, 0);
  root.add(headPivot);

  const headObj = new THREE.Group();
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.48, 0.65, 18)), mat);
  neck.rotation.z = -Math.PI / 2.2;
  neck.position.set(0.2, -0.05, 0);
  headObj.add(neck);

  const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.35, 20, 16)), mat);
  skull.position.set(0.55, -0.15, 0);
  skull.scale.set(1.28, 0.9, 0.84);
  skull.rotation.z = -0.45;
  headObj.add(skull);

  const snout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.22, 0.38, 16)), mat);
  snout.position.set(0.78, -0.38, 0);
  snout.rotation.z = -Math.PI / 2.6;
  headObj.add(snout);

  for (const side of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.52, -0.02, side * 0.2),
      new THREE.Vector3(0.68, 0.14, side * 0.48),
      new THREE.Vector3(0.95, 0.34, side * 0.56),
      new THREE.Vector3(1.18, 0.54, side * 0.42),
    ]);
    headObj.add(new THREE.Mesh(track(new THREE.TubeGeometry(hornCurve, 18, 0.052, 10, false)), mat));
  }

  const headNet = sampleObjectToNetwork(headObj, {
    sampleCount: 720,
    maxNeighbors: 3,
    maxDist: 0.25,
    baseColor: 0xd6b576,
    pulseColor: 0xfffbeb,
    opacity: 0.52,
    waveOffset: 0.2,
    nodeStride: 3,
    nodeRadius: 0.015,
  });
  if (headNet) {
    headPivot.add(headNet.group);
    parts.push(headNet);
  }

  // 3. Raised Lunging Right Foreleg
  const legPivot = new THREE.Group();
  legPivot.position.set(0.68, 1.15, -0.3);
  root.add(legPivot);
  const legObj = new THREE.Group();
  legObj.add(
    new THREE.Mesh(
      track(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.32, -0.34, 0),
            new THREE.Vector3(0.08, -0.68, 0),
          ]),
          14,
          0.125,
          10,
          false,
        ),
      ),
      mat,
    ),
  );
  const legNet = sampleObjectToNetwork(legObj, {
    sampleCount: 240,
    maxNeighbors: 3,
    maxDist: 0.24,
    baseColor: 0xc8a96e,
    pulseColor: 0xfef3c7,
    opacity: 0.46,
    waveOffset: 0.35,
    nodeStride: 4,
  });
  if (legNet) {
    legPivot.add(legNet.group);
    parts.push(legNet);
  }

  // 4. Sweeping Tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-1.18, 1.48, 0);
  root.add(tailPivot);
  const tailObj = new THREE.Group();
  tailObj.add(
    new THREE.Mesh(
      track(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(-0.34, 0.08, 0.06),
            new THREE.Vector3(-0.56, -0.26, 0.1),
          ]),
          12,
          0.035,
          8,
          false,
        ),
      ),
      mat,
    ),
  );
  const tailNet = sampleObjectToNetwork(tailObj, {
    sampleCount: 120,
    maxNeighbors: 2,
    maxDist: 0.22,
    baseColor: 0xc8a96e,
    pulseColor: 0xfef3c7,
    opacity: 0.45,
    waveOffset: 0.15,
    nodeStride: 5,
  });
  if (tailNet) {
    tailPivot.add(tailNet.group);
    parts.push(tailNet);
  }

  tempGeos.forEach((g) => g.dispose());
  mat.dispose();

  return { root, bodyNet, headPivot, legPivot, tailPivot, parts };
}

/**
 * Builds articulated anatomical reference meshes for the Defensive Bear
 * (broad hunched shoulders, crouched hindquarters, grounded paws, open-jaw muzzle)
 * and converts each part into a dense silver-white & graphite 3D filament network.
 */
function createProceduralNetworkBear() {
  const mat = new THREE.MeshBasicMaterial();
  const root = new THREE.Group();
  const parts: NetworkPart[] = [];
  const tempGeos: THREE.BufferGeometry[] = [];
  const track = (g: THREE.BufferGeometry) => {
    tempGeos.push(g);
    return g;
  };

  // 1. Broad Crouched Bear Body & Hindquarters (facing -X)
  const bodyObj = new THREE.Group();
  const torso = new THREE.Mesh(
    track(
      createLatheAlongX([
        [0.02, -1.1],
        [0.52, -0.92],
        [0.66, -0.38],
        [0.68, 0.18],
        [0.72, 0.65],
        [0.52, 1.0],
        [0.02, 1.12],
      ]),
    ),
    mat,
  );
  torso.position.set(0, 1.15, 0);
  torso.rotation.z = -0.08;
  torso.scale.set(1.04, 1.06, 0.9);
  bodyObj.add(torso);

  const shoulderHump = new THREE.Mesh(track(new THREE.SphereGeometry(0.6, 22, 18)), mat);
  shoulderHump.position.set(-0.56, 1.48, 0);
  shoulderHump.scale.set(1.06, 0.96, 0.94);
  bodyObj.add(shoulderHump);

  // Heavy grounded front & rear limbs with broad paws
  for (const side of [-1, 1]) {
    const front = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 1.15, side * 0.42),
      new THREE.Vector3(-0.78, 0.62, side * 0.44),
      new THREE.Vector3(-0.88, 0.08, side * 0.42),
    ]);
    bodyObj.add(new THREE.Mesh(track(new THREE.TubeGeometry(front, 14, 0.19, 10, false)), mat));

    const rear = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.74, 1.02, side * 0.38),
      new THREE.Vector3(0.92, 0.54, side * 0.38),
      new THREE.Vector3(0.86, 0.08, side * 0.38),
    ]);
    bodyObj.add(new THREE.Mesh(track(new THREE.TubeGeometry(rear, 14, 0.2, 10, false)), mat));
  }

  const bodyNet = sampleObjectToNetwork(bodyObj, {
    sampleCount: 1750,
    maxNeighbors: 3,
    maxDist: 0.32,
    baseColor: 0x64748b,
    pulseColor: 0xf1f5f9,
    opacity: 0.4,
    waveOffset: 0.5,
    nodeStride: 4,
  });
  if (bodyNet) {
    root.add(bodyNet.group);
    parts.push(bodyNet);
  }

  // 2. Bear Head, Rounded Ears & Slightly Open Muzzle
  const headPivot = new THREE.Group();
  headPivot.position.set(-0.98, 1.38, 0);
  root.add(headPivot);

  const headObj = new THREE.Group();
  const cranium = new THREE.Mesh(track(new THREE.SphereGeometry(0.42, 20, 16)), mat);
  cranium.scale.set(1.16, 0.96, 0.95);
  headObj.add(cranium);

  const upperMuzzle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.22, 0.36, 14)), mat);
  upperMuzzle.rotation.z = Math.PI / 2;
  upperMuzzle.position.set(-0.44, 0.04, 0);
  headObj.add(upperMuzzle);

  const lowerJaw = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.17, 0.32, 14)), mat);
  lowerJaw.rotation.z = Math.PI / 1.75;
  lowerJaw.position.set(-0.4, -0.14, 0);
  headObj.add(lowerJaw);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 12, 10)), mat);
    ear.position.set(0.06, 0.35, side * 0.28);
    headObj.add(ear);
  }

  const headNet = sampleObjectToNetwork(headObj, {
    sampleCount: 680,
    maxNeighbors: 3,
    maxDist: 0.24,
    baseColor: 0x94a3b8,
    pulseColor: 0xffffff,
    opacity: 0.5,
    waveOffset: 0.65,
    nodeStride: 3,
    nodeRadius: 0.015,
  });
  if (headNet) {
    headPivot.add(headNet.group);
    parts.push(headNet);
  }

  tempGeos.forEach((g) => g.dispose());
  mat.dispose();

  return { root, bodyNet, headPivot, parts };
}

/**
 * Genuinely 3D Animated Surface-Sampled Network Bull & Bear Scene.
 * Automatically upgrades to `/models/bull.glb` & `/models/bear.glb` if placed in `public/models/`,
 * and otherwise builds articulated anatomical 3D network sculptures directly in Three.js.
 */
export function NetworkBullBear3D({ className }: { className?: string }) {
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
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0.7, 2.05, 9.4);
    camera.lookAt(0.7, 1.15, 0);

    const stage = new THREE.Group();
    stage.position.set(0.95, -0.42, 0);
    scene.add(stage);

    // Glossy Reflective Dark Floor + Warm Gold & Cool Silver Under-Lights
    const floorGeo = new THREE.PlaneGeometry(26, 16);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x070709,
      metalness: 0.88,
      roughness: 0.24,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    stage.add(floor);

    const bullLight = new THREE.PointLight(0xc8a96e, 3.2, 8);
    bullLight.position.set(-1.95, 0.55, 0.5);
    stage.add(bullLight);

    const bearLight = new THREE.PointLight(0x94a3b8, 2.4, 8);
    bearLight.position.set(2.05, 0.55, 0.5);
    stage.add(bearLight);

    // Subtle Background Coordinate Grid & Candlestick Silhouettes in 3D Space
    const bgGroup = new THREE.Group();
    bgGroup.position.set(0, 1.6, -2.6);
    stage.add(bgGroup);

    const gridPts: number[] = [];
    for (let x = -5; x <= 5; x += 1) {
      gridPts.push(x, -1.6, 0, x, 2.2, 0);
    }
    for (let y = -1.6; y <= 2.2; y += 0.76) {
      gridPts.push(-5, y, 0, 5, y, 0);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
    const gridMat = new THREE.LineBasicMaterial({ color: 0xf4f0e8, transparent: true, opacity: 0.045 });
    bgGroup.add(new THREE.LineSegments(gridGeo, gridMat));

    // Faint 3D Candlestick Silhouettes behind the animals
    const candleGeo = new THREE.BoxGeometry(0.11, 1, 0.02);
    const candleMat = new THREE.MeshBasicMaterial({ color: 0xf4f0e8, transparent: true, opacity: 0.065 });
    const candleInst = new THREE.InstancedMesh(candleGeo, candleMat, 22);
    const cDummy = new THREE.Object3D();
    for (let i = 0; i < 22; i++) {
      const x = -4.2 + i * 0.4;
      const h = 0.28 + ((i * 19) % 10) * 0.08;
      const y = -0.3 + i * 0.055 + Math.sin(i * 0.7) * 0.22;
      cDummy.position.set(x, y, 0);
      cDummy.scale.set(1, h, 1);
      cDummy.updateMatrix();
      candleInst.setMatrixAt(i, cDummy.matrix);
    }
    candleInst.instanceMatrix.needsUpdate = true;
    bgGroup.add(candleInst);

    // Drifting Ambient Network Particles
    const pCount = 180;
    const pPos = new Float32Array(pCount * 3);
    let seed = 551199;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (rand() - 0.5) * 9.5;
      pPos[i * 3 + 1] = 0.1 + rand() * 3.2;
      pPos[i * 3 + 2] = (rand() - 0.5) * 4.5;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xc8a96e, size: 0.026, transparent: true, opacity: 0.42 });
    const particles = new THREE.Points(pGeo, pMat);
    stage.add(particles);

    // Build procedural network Bull & Bear immediately so 3D renders with zero delay
    const procBull = createProceduralNetworkBull();
    procBull.root.position.set(-1.85, 0, 0.2);
    procBull.root.rotation.y = 0.22;
    stage.add(procBull.root);

    const procBear = createProceduralNetworkBear();
    procBear.root.position.set(2.05, 0, -0.15);
    procBear.root.rotation.y = -0.22;
    stage.add(procBear.root);

    let glbBull: NetworkPart | null = null;
    let glbBear: NetworkPart | null = null;
    let cancelled = false;

    // Optional upgrade: if /models/bull.glb & /models/bear.glb exist, swap them in automatically
    const loader = new GLTFLoader();
    Promise.all([loader.loadAsync('/models/bull.glb'), loader.loadAsync('/models/bear.glb')])
      .then(([b1, b2]) => {
        if (cancelled) return;
        const n1 = sampleObjectToNetwork(b1.scene, {
          sampleCount: 2400,
          maxNeighbors: 3,
          maxDist: 0.28,
          baseColor: 0xc8a96e,
          pulseColor: 0xfef3c7,
          opacity: 0.42,
          waveOffset: 0.0,
        });
        const n2 = sampleObjectToNetwork(b2.scene, {
          sampleCount: 2400,
          maxNeighbors: 3,
          maxDist: 0.28,
          baseColor: 0x64748b,
          pulseColor: 0xf1f5f9,
          opacity: 0.4,
          waveOffset: 0.5,
        });
        if (n1 && n2) {
          stage.remove(procBull.root);
          stage.remove(procBear.root);
          glbBull = n1;
          glbBear = n2;
          glbBull.group.position.set(-1.85, 0, 0.2);
          glbBull.group.rotation.y = 0.22;
          glbBear.group.position.set(2.05, 0, -0.15);
          glbBear.group.rotation.y = -0.22;
          stage.add(glbBull.group);
          stage.add(glbBear.group);
        }
      })
      .catch(() => {
        // Expected when custom GLB files are not supplied; procedural 3D network Bull & Bear remain active
      });

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      stage.position.x = w < 768 ? 0.0 : 0.95;
      stage.scale.setScalar(w < 768 ? 0.58 : 0.94);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let pointerX = 0;
    let pointerY = 0;
    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    let visible = true;
    let raf = 0;
    const start = performance.now();

    const animate = (now: number) => {
      const t = reduce ? 0.8 : (now - start) / 1000;
      const scrollRatio = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));

      // Slow coordinated Bull & Bear confrontation cycle
      const cycle = Math.max(0, Math.sin(t * 0.42));
      const lunge = cycle * cycle;

      if (glbBull && glbBear) {
        glbBull.uniforms.uTime.value = t;
        glbBear.uniforms.uTime.value = t;
        glbBull.group.position.x = -1.85 + lunge * 0.16;
        glbBull.group.scale.y = 1 + Math.sin(t * 1.4) * 0.02;
        glbBear.group.position.x = 2.05 - lunge * 0.1;
        glbBear.group.scale.y = 1 + Math.sin(t * 1.15 + 1.0) * 0.02;
      } else {
        procBull.parts.forEach((p) => {
          p.uniforms.uTime.value = t;
        });
        procBear.parts.forEach((p) => {
          p.uniforms.uTime.value = t;
        });

        // Bull: breathing, head-lowering lunge, raised foreleg & tail
        const bullBreath = Math.sin(t * 1.45) * 0.024;
        procBull.root.scale.set(1, 1 + bullBreath, 1 + bullBreath * 0.6);
        procBull.root.position.x = -1.85 + lunge * 0.22;
        procBull.headPivot.rotation.z = -0.18 * lunge + Math.sin(t * 1.0) * 0.035;
        procBull.legPivot.rotation.z = 0.26 * lunge + Math.sin(t * 1.3) * 0.05;
        procBull.tailPivot.rotation.z = Math.sin(t * 2.0) * 0.12;

        // Bear: breathing, crouched sway & head lean
        const bearBreath = Math.sin(t * 1.15 + 1.1) * 0.026;
        procBear.root.scale.set(1, 1 + bearBreath, 1 + bearBreath * 0.6);
        procBear.root.rotation.y = -0.22 + Math.sin(t * 0.55) * 0.05;
        procBear.root.position.x = 2.05 - lunge * 0.12;
        procBear.headPivot.rotation.z = 0.1 * lunge + Math.sin(t * 0.85) * 0.04;
        procBear.headPivot.rotation.y = Math.cos(t * 0.7) * 0.09;
      }

      particles.rotation.y = t * 0.02;
      const targetCamX = 0.7 + Math.sin(t * 0.18) * 0.35 + pointerX * 0.32;
      const targetCamY = 2.05 - pointerY * 0.18 + scrollRatio * 0.85;
      const targetCamZ = 9.4 - scrollRatio * 1.2;
      camera.position.x += (targetCamX - camera.position.x) * 0.05;
      camera.position.y += (targetCamY - camera.position.y) * 0.05;
      camera.position.z += (targetCamZ - camera.position.z) * 0.05;
      camera.lookAt(0.7, 1.15 - scrollRatio * 0.3, 0);

      renderer.render(scene, camera);
      if (visible && !reduce) raf = requestAnimationFrame(animate);
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !reduce) raf = requestAnimationFrame(animate);
    });
    io.observe(container);

    animate(performance.now());

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      procBull.parts.forEach((p) => p.dispose());
      procBear.parts.forEach((p) => p.dispose());
      glbBull?.dispose();
      glbBear?.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      gridGeo.dispose();
      gridMat.dispose();
      candleGeo.dispose();
      candleMat.dispose();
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
            'radial-gradient(ellipse 65% 55% at 68% 50%, rgba(200, 169, 110, 0.16), rgba(7, 7, 9, 0) 70%)',
        }}
      />
    );
  }

  return <div ref={containerRef} className={className} aria-hidden />;
}
