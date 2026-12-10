'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';

/**
 * Real-time Three.js 3D Stochastic Probability Surface & Monte Carlo Particle Manifold.
 * Responds to pointer parallax and scroll position, pauses when offscreen,
 * and falls back gracefully if WebGL is unavailable or reduced motion is enabled.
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
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 3.6, 8.6);
    camera.lookAt(0, 0.1, 0);

    const group = new THREE.Group();
    group.position.set(1.3, -0.25, 0);
    scene.add(group);

    // 1. Undulating Probability / Volatility Surface (wireframe lattice)
    const segX = 56;
    const segZ = 56;
    const planeGeo = new THREE.PlaneGeometry(11, 11, segX, segZ);
    planeGeo.rotateX(-Math.PI / 2);

    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array as Float32Array);

    const colors = new Float32Array(posAttr.count * 3);
    planeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const wireMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    const surfaceMesh = new THREE.Mesh(planeGeo, wireMat);
    group.add(surfaceMesh);

    // 2. Monte Carlo Particle Nodes riding the manifold crests
    const pointMat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pointsMesh = new THREE.Points(planeGeo, pointMat);
    group.add(pointsMesh);

    // 3. Subtle reference coordinate ring beneath the surface
    const ringGeo = new THREE.RingGeometry(4.6, 4.63, 96);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = -0.85;
    group.add(ring);

    const updateManifold = (t: number) => {
      const colAttr = planeGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = basePositions[i * 3];
        const bz = basePositions[i * 3 + 2];
        const r2 = bx * bx * 0.08 + bz * bz * 0.08;
        // Gaussian envelope modulated by multi-frequency stochastic waves
        const envelope = Math.exp(-r2 * 0.45);
        const wave1 = Math.sin(bx * 0.85 + t * 0.9) * Math.cos(bz * 0.75 - t * 0.65);
        const wave2 = Math.sin((bx + bz) * 0.55 - t * 0.5) * 0.45;
        const y = (1.65 * envelope + 0.55 * wave1 * (0.4 + envelope) + 0.35 * wave2 * envelope) - 0.35;

        posAttr.setY(i, y);

        // Color gradient: deep slate-blue troughs -> electric cyan ridges -> warm ice peaks
        const norm = Math.min(1, Math.max(0, (y + 0.8) / 2.4));
        const r = 0.04 + norm * 0.25;
        const g = 0.22 + norm * 0.72;
        const b = 0.45 + norm * 0.55;
        colAttr.setXYZ(i, r, g, b);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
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
      const t = reduce ? 1.2 : (now - start) / 1000;
      const scrollRatio = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));

      updateManifold(t);

      // Subtle pointer parallax + scroll-driven pitch
      const targetRotY = -0.35 + pointerX * 0.14 + t * 0.035;
      const targetRotX = 0.06 - pointerY * 0.08 + scrollRatio * 0.22;
      group.rotation.y += (targetRotY - group.rotation.y) * 0.06;
      group.rotation.x += (targetRotX - group.rotation.x) * 0.06;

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

    // Render initial frame immediately (also serves static frame when reduced-motion is enabled)
    renderFrame(performance.now());

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      planeGeo.dispose();
      wireMat.dispose();
      pointMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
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
            'radial-gradient(ellipse 70% 60% at 72% 46%, rgba(56, 189, 248, 0.18), rgba(4, 7, 17, 0) 70%)',
        }}
      />
    );
  }

  return <div ref={containerRef} className={className} aria-hidden />;
}
