'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';

/**
 * 3D Quantitative Market Surface, Trajectory Ribbons & Precision Coordinate Bars.
 * Represents multi-horizon return trajectories, volatility skew surfaces, and discrete market bars
 * in a tilted architectural 3D coordinate space.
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
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0.4, 3.1, 8.8);
    camera.lookAt(0.4, 0.15, 0);

    const root = new THREE.Group();
    root.position.set(1.75, -0.25, 0);
    root.rotation.set(0.12, -0.48, 0);
    scene.add(root);

    // 1. 3D Volatility / Probability Surface Grid
    const segX = 44;
    const segZ = 32;
    const surfaceGeo = new THREE.PlaneGeometry(7.6, 5.2, segX, segZ);
    surfaceGeo.rotateX(-Math.PI / 2);

    const sPos = surfaceGeo.attributes.position as THREE.BufferAttribute;
    const sBase = new Float32Array(sPos.array.length);
    sBase.set(sPos.array as Float32Array);

    const sColors = new Float32Array(sPos.count * 3);
    surfaceGeo.setAttribute('color', new THREE.BufferAttribute(sColors, 3));

    const surfaceMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      wireframe: true,
      transparent: true,
      opacity: 0.34,
    });
    const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    surfaceMesh.position.y = -0.85;
    root.add(surfaceMesh);

    // 2. Precision Coordinate Base Axes
    const axesPoints = [
      new THREE.Vector3(-3.8, -0.85, 2.6),
      new THREE.Vector3(3.8, -0.85, 2.6),
      new THREE.Vector3(-3.8, -0.85, 2.6),
      new THREE.Vector3(-3.8, -0.85, -2.6),
      new THREE.Vector3(-3.8, -0.85, -2.6),
      new THREE.Vector3(-3.8, 1.85, -2.6),
    ];
    const axesGeo = new THREE.BufferGeometry().setFromPoints(axesPoints);
    const axesMat = new THREE.LineBasicMaterial({
      color: 0xc8a96e,
      transparent: true,
      opacity: 0.35,
    });
    const axesLines = new THREE.LineSegments(axesGeo, axesMat);
    root.add(axesLines);

    // 3. Discrete 3D Market Price / Volume Pillars along the primary trajectory
    const barCount = 26;
    const barGeo = new THREE.BoxGeometry(0.11, 1, 0.11);
    const barMeshes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseH: number }[] = [];

    for (let i = 0; i < barCount; i++) {
      const u = i / (barCount - 1);
      const x = -3.2 + u * 6.4;
      const trend = -0.35 + u * 1.65 + Math.sin(u * 5.2) * 0.28 + Math.cos(u * 11.0) * 0.12;
      const h = Math.max(0.22, trend + 0.85);
      const isUp = Math.sin(u * 11.0 + 0.4) > -0.25;
      const mat = new THREE.MeshBasicMaterial({
        color: isUp ? 0xc8a96e : 0xa1a1aa,
        transparent: true,
        opacity: isUp ? 0.62 : 0.32,
      });
      const mesh = new THREE.Mesh(barGeo, mat);
      mesh.position.set(x, -0.85 + h * 0.5, 0.55);
      mesh.scale.y = h;
      root.add(mesh);
      barMeshes.push({ mesh, mat, phase: i * 0.35, baseH: h });
    }

    // 4. Three Multi-Horizon Quantitative Trajectory Curves (Sharpe / Equity / Benchmark)
    const curveSpecs = [
      { z: 0.55, amp: 0.28, freq: 5.2, lift: 1.75, color: 0xf4f0e8, opacity: 0.92 },
      { z: -0.45, amp: 0.22, freq: 4.1, lift: 1.35, color: 0xc8a96e, opacity: 0.78 },
      { z: -1.35, amp: 0.16, freq: 3.3, lift: 0.95, color: 0x94a3b8, opacity: 0.45 },
    ];
    const curvePtsCount = 80;
    const trajectories: {
      geo: THREE.BufferGeometry;
      mat: THREE.LineBasicMaterial;
      spec: (typeof curveSpecs)[number];
    }[] = [];

    for (const spec of curveSpecs) {
      const pts = new Float32Array(curvePtsCount * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
      });
      const line = new THREE.Line(geo, mat);
      root.add(line);
      trajectories.push({ geo, mat, spec });
    }

    // 5. Sparse Coordinate Lattice Points above the surface
    const pCount = 260;
    const pPos = new Float32Array(pCount * 3);
    let seed = 424242;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (rand() - 0.5) * 7.8;
      pPos[i * 3 + 1] = -0.6 + rand() * 2.5;
      pPos[i * 3 + 2] = (rand() - 0.5) * 5.2;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xc8a96e,
      size: 0.035,
      transparent: true,
      opacity: 0.45,
    });
    const points = new THREE.Points(pGeo, pMat);
    root.add(points);

    const updateScene = (t: number) => {
      // Update 3D volatility skew surface
      const colAttr = surfaceGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < sPos.count; i++) {
        const bx = sBase[i * 3];
        const bz = sBase[i * 3 + 2];
        // Skew smile along Z + harmonic wave along X
        const skew = 0.085 * bz * bz;
        const wave = Math.sin(bx * 0.75 - t * 0.7) * 0.16 + Math.cos(bz * 0.9 + t * 0.45) * 0.09;
        const y = skew + wave;
        sPos.setY(i, y);

        const norm = Math.min(1, Math.max(0, (y + 0.25) / 1.15));
        colAttr.setXYZ(i, 0.22 + norm * 0.56, 0.21 + norm * 0.45, 0.24 + norm * 0.2);
      }
      sPos.needsUpdate = true;
      colAttr.needsUpdate = true;

      // Subtle breathing on 3D market pillars
      for (let i = 0; i < barMeshes.length; i++) {
        const b = barMeshes[i];
        const h = Math.max(0.18, b.baseH + Math.sin(t * 0.9 + b.phase) * 0.06);
        b.mesh.scale.y = h;
        b.mesh.position.y = -0.85 + h * 0.5;
      }

      // Update trajectory curves
      for (const tr of trajectories) {
        const pos = tr.geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < curvePtsCount; i++) {
          const u = i / (curvePtsCount - 1);
          const x = -3.4 + u * 6.8;
          const y =
            -0.35 +
            u * tr.spec.lift +
            Math.sin(u * tr.spec.freq + t * 0.65) * tr.spec.amp +
            Math.cos(u * 11.0 - t * 0.4) * 0.08;
          pos.setXYZ(i, x, y, tr.spec.z);
        }
        pos.needsUpdate = true;
      }
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      root.position.x = w < 768 ? 0.0 : 1.75;
      root.scale.setScalar(w < 768 ? 0.68 : 1.0);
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
      const t = reduce ? 1.0 : (now - start) / 1000;
      const scrollRatio = Math.min(1, window.scrollY / Math.max(1, window.innerHeight));

      updateScene(t);

      const targetRotY = -0.48 + pointerX * 0.14 + scrollRatio * 0.32;
      const targetRotX = 0.12 - pointerY * 0.08 + scrollRatio * 0.16;
      root.rotation.y += (targetRotY - root.rotation.y) * 0.06;
      root.rotation.x += (targetRotX - root.rotation.x) * 0.06;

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
      surfaceGeo.dispose();
      surfaceMat.dispose();
      axesGeo.dispose();
      axesMat.dispose();
      barGeo.dispose();
      barMeshes.forEach((b) => b.mat.dispose());
      trajectories.forEach((tr) => {
        tr.geo.dispose();
        tr.mat.dispose();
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
