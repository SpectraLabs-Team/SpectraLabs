'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';

const FILAMENT_VERT = /* glsl */ `
  attribute float aPhase;
  varying float vPhase;
  varying vec3 vPos;

  void main() {
    vPhase = aPhase;
    vPos = position;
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
  varying vec3 vPos;

  void main() {
    float wave = exp(-pow(fract(vPhase - uTime * 0.22 + uWaveOffset) - 0.5, 2.0) * 42.0);
    vec3 col = mix(uBaseColor, uPulseColor, wave * 0.85);
    float alpha = uOpacity + wave * 0.42;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

interface SampledNetwork {
  group: THREE.Group;
  uniforms: {
    uTime: { value: number };
    uWaveOffset: { value: number };
    uBaseColor: { value: THREE.Color };
    uPulseColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  nodesMesh: THREE.InstancedMesh;
  dispose: () => void;
}

function buildSurfaceNetworkFromObject(
  object: THREE.Object3D,
  opts: {
    sampleCount: number;
    maxNeighbors: number;
    maxDist: number;
    baseColor: number;
    pulseColor: number;
    opacity: number;
    waveOffset: number;
  },
): SampledNetwork | null {
  const meshes: THREE.Mesh[] = [];
  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).geometry) {
      meshes.push(child as THREE.Mesh);
    }
  });
  if (meshes.length === 0) return null;

  // Normalize bounding box to ~3.4 units wide
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const scale = 3.4 / Math.max(0.001, Math.max(size.x, size.y, size.z));

  const points: THREE.Vector3[] = [];
  const perMesh = Math.max(200, Math.floor(opts.sampleCount / meshes.length));
  const tempPos = new THREE.Vector3();

  for (const mesh of meshes) {
    try {
      const sampler = new MeshSurfaceSampler(mesh).build();
      for (let i = 0; i < perMesh; i++) {
        sampler.sample(tempPos);
        tempPos.applyMatrix4(mesh.matrixWorld);
        tempPos.sub(center).multiplyScalar(scale);
        tempPos.y += 1.25;
        points.push(tempPos.clone());
      }
    } catch {
      // Skip non-indexed or degenerate submeshes
    }
  }

  if (points.length < 20) return null;

  // Connect k-nearest neighbors within maxDist to form fine anatomical filaments
  const linePositions: number[] = [];
  const linePhases: number[] = [];
  const maxDistSq = opts.maxDist * opts.maxDist;

  for (let i = 0; i < points.length; i++) {
    const pA = points[i];
    const nearest: { idx: number; d2: number }[] = [];
    for (let j = i + 1; j < points.length; j++) {
      const d2 = pA.distanceToSquared(points[j]);
      if (d2 < maxDistSq) {
        nearest.push({ idx: j, d2 });
      }
    }
    nearest.sort((a, b) => a.d2 - b.d2);
    const take = Math.min(opts.maxNeighbors, nearest.length);
    for (let k = 0; k < take; k++) {
      const pB = points[nearest[k].idx];
      linePositions.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
      const phase = (pA.x + 2.0) * 0.25;
      linePhases.push(phase, phase + 0.04);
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

  // Instanced luminous nodes at sampled points
  const nodeStride = Math.max(1, Math.floor(points.length / 420));
  const nodePoints = points.filter((_, idx) => idx % nodeStride === 0);
  const nodeGeo = new THREE.SphereGeometry(0.016, 6, 6);
  const nodeMat = new THREE.MeshBasicMaterial({
    color: opts.pulseColor,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nodesMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, nodePoints.length);
  const dummy = new THREE.Object3D();
  nodePoints.forEach((pt, idx) => {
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
    nodesMesh,
    dispose: () => {
      lineGeo.dispose();
      lineMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
    },
  };
}

/**
 * Interactive 3D Surface-Sampled Network Bull & Bear Renderer.
 * Loads anatomical `/models/bull.glb` and `/models/bear.glb`, samples surface filaments
 * & instanced luminous nodes, and falls back gracefully if GLB assets are not yet present.
 */
export function NetworkBullBear3D({
  className,
  onModelsUnavailable,
}: {
  className?: string;
  onModelsUnavailable?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let raf = 0;

    const loader = new GLTFLoader();

    Promise.all([loader.loadAsync('/models/bull.glb'), loader.loadAsync('/models/bear.glb')])
      .then(([bullGltf, bearGltf]) => {
        if (cancelled) return;

        try {
          renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
        } catch {
          setStatus('unavailable');
          onModelsUnavailable?.();
          return;
        }

        const bullNet = buildSurfaceNetworkFromObject(bullGltf.scene, {
          sampleCount: 2400,
          maxNeighbors: 3,
          maxDist: 0.28,
          baseColor: 0xc8a96e,
          pulseColor: 0xf4f0e8,
          opacity: 0.38,
          waveOffset: 0.0,
        });

        const bearNet = buildSurfaceNetworkFromObject(bearGltf.scene, {
          sampleCount: 2400,
          maxNeighbors: 3,
          maxDist: 0.28,
          baseColor: 0x64748b,
          pulseColor: 0xe2e8f0,
          opacity: 0.36,
          waveOffset: 0.5,
        });

        if (!bullNet || !bearNet) {
          bullNet?.dispose();
          bearNet?.dispose();
          renderer.dispose();
          setStatus('unavailable');
          onModelsUnavailable?.();
          return;
        }

        setStatus('ready');

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer.setPixelRatio(dpr);
        renderer.setClearColor(0x000000, 0);
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
        camera.position.set(0.6, 2.0, 9.2);
        camera.lookAt(0.6, 1.15, 0);

        const stage = new THREE.Group();
        stage.position.set(0.85, -0.35, 0);
        scene.add(stage);

        bullNet.group.position.set(2.05, 0, 0.15);
        bullNet.group.rotation.y = -0.22;
        stage.add(bullNet.group);

        bearNet.group.position.set(-2.0, 0, -0.15);
        bearNet.group.rotation.y = 0.22;
        stage.add(bearNet.group);

        // Glossy floor plane with subtle warm gold & cool silver under-glows
        const floorGeo = new THREE.PlaneGeometry(24, 16);
        floorGeo.rotateX(-Math.PI / 2);
        const floorMat = new THREE.MeshStandardMaterial({
          color: 0x070709,
          metalness: 0.85,
          roughness: 0.22,
        });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        stage.add(floor);

        const bullFloorLight = new THREE.PointLight(0xc8a96e, 2.2, 6);
        bullFloorLight.position.set(2.05, 0.6, 0.4);
        stage.add(bullFloorLight);

        const bearFloorLight = new THREE.PointLight(0x94a3b8, 1.8, 6);
        bearFloorLight.position.set(-2.0, 0.6, 0.4);
        stage.add(bearFloorLight);

        const resize = () => {
          if (!renderer) return;
          const rect = container.getBoundingClientRect();
          const w = Math.max(1, rect.width);
          const h = Math.max(1, rect.height);
          renderer.setSize(w, h, false);
          renderer.domElement.style.width = '100%';
          renderer.domElement.style.height = '100%';
          camera.aspect = w / h;
          stage.position.x = w < 768 ? 0.0 : 0.85;
          stage.scale.setScalar(w < 768 ? 0.62 : 0.95);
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
        const start = performance.now();

        const animate = (now: number) => {
          const t = reduce ? 0.6 : (now - start) / 1000;
          bullNet.uniforms.uTime.value = t;
          bearNet.uniforms.uTime.value = t;

          // Coordinated Bull & Bear confrontation breathing & subtle lunge cycle
          const cycle = Math.max(0, Math.sin(t * 0.45));
          const lunge = cycle * cycle;
          bullNet.group.position.x = -2.0 + lunge * 0.18;
          bullNet.group.rotation.z = -0.04 * lunge;
          bullNet.group.scale.y = 1 + Math.sin(t * 1.4) * 0.018;

          bearNet.group.position.x = 2.05 - lunge * 0.1;
          bearNet.group.rotation.z = 0.03 * lunge;
          bearNet.group.scale.y = 1 + Math.sin(t * 1.2 + 1.0) * 0.018;

          camera.position.x += (0.6 + pointerX * 0.35 - camera.position.x) * 0.05;
          camera.position.y += (2.0 - pointerY * 0.18 - camera.position.y) * 0.05;
          camera.lookAt(0.6, 1.15, 0);

          renderer?.render(scene, camera);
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
          cancelAnimationFrame(raf);
          ro.disconnect();
          io.disconnect();
          window.removeEventListener('pointermove', onMove);
          bullNet.dispose();
          bearNet.dispose();
          floorGeo.dispose();
          floorMat.dispose();
          renderer?.dispose();
        };
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('unavailable');
          onModelsUnavailable?.();
        }
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, [reduce, onModelsUnavailable]);

  if (status === 'unavailable') return null;

  return <div ref={containerRef} className={className} aria-hidden />;
}
