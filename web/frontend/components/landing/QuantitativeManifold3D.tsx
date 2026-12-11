'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vHarmonic;

  void main() {
    float phase = position.x * 1.45 + position.y * 1.15 - position.z * 1.3;
    float wave = sin(phase + uTime * 0.75) * 0.045 + cos(position.z * 2.2 - uTime * 0.5) * 0.025;
    vec3 displaced = position + normal * (wave * (1.0 + uScroll * 0.5));

    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    vHarmonic = 0.5 + 0.5 * sin(phase + uTime * 0.6);

    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vHarmonic;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);

    // Dual institutional key + rim lighting
    vec3 L1 = normalize(vec3(0.65, 0.85, 0.75));
    vec3 L2 = normalize(vec3(-0.85, -0.45, 0.35));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

    // Specular metallic highlight
    vec3 H = normalize(L1 + V);
    float spec = pow(max(dot(N, H), 0.0), 42.0);

    vec3 graphite = vec3(0.055, 0.058, 0.075);
    vec3 silver = vec3(0.76, 0.78, 0.82);
    vec3 champagne = vec3(0.784, 0.663, 0.431); // #C8A96E
    vec3 ivory = vec3(0.957, 0.941, 0.910);     // #F4F0E8

    vec3 base = mix(graphite, silver * 0.42, diff1 * 0.75 + diff2 * 0.25);
    base = mix(base, champagne, fresnel * (0.55 + 0.45 * vHarmonic));
    base += ivory * spec * 0.55;

    // Subtle contour bands along harmonic phase
    float contour = smoothstep(0.92, 0.99, abs(sin(vHarmonic * 18.0 - uTime * 0.4)));
    base = mix(base, champagne * 1.15, contour * 0.28);

    gl_FragColor = vec4(base, 0.94);
  }
`;

/**
 * Sculptural 3D Mathematical Harmonic Manifold + Metallic Covariance Orbitals + Phase-Space Particles.
 * Custom GLSL shaders with scroll-linked rotation/scale and pointer parallax.
 */
export function QuantitativeManifold3D({ className }: { className?: string }) {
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
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 0.2, 8.2);

    const root = new THREE.Group();
    root.position.set(1.65, 0.05, 0);
    scene.add(root);

    // 1. Central Harmonic Torus-Knot Manifold with custom GLSL shader
    const uniforms = {
      uTime: { value: 0 },
      uScroll: { value: 0 },
    };
    const knotGeo = new THREE.TorusKnotGeometry(1.55, 0.36, 220, 44, 2, 3);
    const knotMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      transparent: true,
    });
    const knotMesh = new THREE.Mesh(knotGeo, knotMat);
    root.add(knotMesh);

    // Fine metallic wireframe cage hugging the manifold
    const cageGeo = new THREE.TorusKnotGeometry(1.56, 0.365, 96, 16, 2, 3);
    const cageMat = new THREE.MeshBasicMaterial({
      color: 0xc8a96e,
      wireframe: true,
      transparent: true,
      opacity: 0.12,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    root.add(cageMesh);

    // 2. Three Tilted Metallic Covariance Orbital Filaments
    const orbitSpecs = [
      { radius: 2.85, tube: 0.009, color: 0xc8a96e, opacity: 0.45, rx: 1.05, ry: 0.35, rz: 0.2 },
      { radius: 3.35, tube: 0.007, color: 0xf4f0e8, opacity: 0.22, rx: -0.65, ry: 0.9, rz: -0.3 },
      { radius: 3.85, tube: 0.006, color: 0xa1a1aa, opacity: 0.18, rx: 0.4, ry: -0.7, rz: 0.85 },
    ];
    const orbits: { mesh: THREE.Mesh; geo: THREE.TorusGeometry; mat: THREE.MeshBasicMaterial; speed: number }[] = [];
    orbitSpecs.forEach((spec, idx) => {
      const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 12, 160);
      const mat = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(spec.rx, spec.ry, spec.rz);
      root.add(mesh);
      orbits.push({ mesh, geo, mat, speed: (idx % 2 === 0 ? 1 : -1) * (0.06 + idx * 0.025) });
    });

    // 3. Phase-Space Stochastic Particle Cloud (1,200 nodes)
    const particleCount = 1200;
    const pPositions = new Float32Array(particleCount * 3);
    const pColors = new Float32Array(particleCount * 3);
    let seed = 918273;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

    for (let i = 0; i < particleCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 2.4 + Math.pow(rand(), 0.7) * 3.1;
      pPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.78;
      pPositions[i * 3 + 2] = r * Math.cos(phi);

      const isGold = rand() > 0.62;
      pColors[i * 3] = isGold ? 0.78 : 0.88;
      pColors[i * 3 + 1] = isGold ? 0.66 : 0.87;
      pColors[i * 3 + 2] = isGold ? 0.43 : 0.84;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.032,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    root.add(particles);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      // Keep sculpture well-framed on narrow mobile viewports
      root.position.x = w < 768 ? 0.0 : 1.65;
      root.scale.setScalar(w < 768 ? 0.72 : 1.0);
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

    const renderFrame = (now: number) => {
      const t = reduce ? 1.8 : (now - start) / 1000;
      const scrollRatio = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));

      uniforms.uTime.value = t;
      uniforms.uScroll.value = scrollRatio;

      // Sculptural rotation + scroll-linked camera evolution
      const targetRotY = t * 0.11 + pointerX * 0.22 + scrollRatio * 0.85;
      const targetRotX = 0.18 - pointerY * 0.14 + scrollRatio * 0.35;
      knotMesh.rotation.y += (targetRotY - knotMesh.rotation.y) * 0.05;
      knotMesh.rotation.x += (targetRotX - knotMesh.rotation.x) * 0.05;
      cageMesh.rotation.copy(knotMesh.rotation);

      orbits.forEach((o, idx) => {
        o.mesh.rotation.z += reduce ? 0 : o.speed * 0.008;
        o.mesh.rotation.y += reduce ? 0 : (idx === 1 ? -0.002 : 0.0015);
      });

      particles.rotation.y = t * 0.025 + pointerX * 0.06;
      particles.rotation.x = -pointerY * 0.04;

      renderer.render(scene, camera);

      if (visible && !reduce) {
        raf = requestAnimationFrame(renderFrame);
      }
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !reduce) {
        raf = requestAnimationFrame(renderFrame);
      }
    });
    io.observe(container);

    renderFrame(performance.now());

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      knotGeo.dispose();
      knotMat.dispose();
      cageGeo.dispose();
      cageMat.dispose();
      orbits.forEach((o) => {
        o.geo.dispose();
        o.mat.dispose();
      });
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
            'radial-gradient(ellipse 65% 55% at 72% 48%, rgba(200, 169, 110, 0.18), rgba(9, 9, 12, 0) 70%)',
        }}
      />
    );
  }

  return <div ref={containerRef} className={className} aria-hidden />;
}
