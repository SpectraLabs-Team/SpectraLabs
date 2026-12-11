'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';

const SURFACE_VERT = /* glsl */ `
  uniform float uTime;
  varying float vElevation;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Smooth implied volatility smile + multi-horizon term structure wave
    float skew = 0.08 * pos.z * pos.z;
    float wave = sin(pos.x * 0.72 - uTime * 0.55) * 0.24
               + cos(pos.z * 0.95 + uTime * 0.4) * 0.16
               + sin((pos.x + pos.z) * 0.45 - uTime * 0.35) * 0.12;
    float y = skew + wave;
    pos.y += y;

    vElevation = y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const SURFACE_FRAG = /* glsl */ `
  varying float vElevation;
  varying vec2 vUv;

  void main() {
    // Crisp topographic iso-contour lines every 0.11 units of elevation
    float contourCoord = vElevation * 9.5;
    float contourDist = abs(fract(contourCoord - 0.5) - 0.5) / fwidth(contourCoord);
    float contourLine = 1.0 - smoothstep(0.0, 1.35, contourDist);

    // Subtle coordinate grid lines
    float gx = abs(fract(vUv.x * 16.0 - 0.5) - 0.5) / fwidth(vUv.x * 16.0);
    float gz = abs(fract(vUv.y * 12.0 - 0.5) - 0.5) / fwidth(vUv.y * 12.0);
    float grid = 1.0 - min(smoothstep(0.0, 1.1, gx), smoothstep(0.0, 1.1, gz));

    // Soft radial edge fade so the surface dissolves seamlessly into #09090C
    vec2 centered = (vUv - 0.5) * 2.0;
    float radial = 1.0 - smoothstep(0.55, 1.02, length(centered));

    float norm = clamp((vElevation + 0.35) / 1.4, 0.0, 1.0);
    vec3 lowCol = vec3(0.11, 0.13, 0.18);      // deep slate
    vec3 midCol = vec3(0.784, 0.663, 0.431);   // champagne gold #C8A96E
    vec3 highCol = vec3(0.957, 0.941, 0.910);  // warm ivory #F4F0E8

    vec3 lineCol = mix(lowCol, midCol, smoothstep(0.15, 0.75, norm));
    lineCol = mix(lineCol, highCol, smoothstep(0.75, 1.0, norm));

    float alpha = (contourLine * 0.72 + grid * 0.14 + 0.03) * radial;
    gl_FragColor = vec4(lineCol, alpha);
  }
`;

/**
 * Sleek 3D Topographic Volatility Surface with GLSL iso-contours,
 * luminous equity trajectory curves, and fine vertical coordinate drop-lines.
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
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0.2, 3.4, 8.6);
    camera.lookAt(0.4, 0.0, 0);

    const root = new THREE.Group();
    root.position.set(1.85, -0.35, 0);
    root.rotation.set(0.08, -0.45, 0);
    scene.add(root);

    // 1. Custom GLSL Iso-Contour Volatility Surface (smooth, no chunky mesh lines)
    const uniforms = { uTime: { value: 0 } };
    const surfaceGeo = new THREE.PlaneGeometry(8.2, 5.8, 140, 100);
    surfaceGeo.rotateX(-Math.PI / 2);
    const surfaceMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: SURFACE_FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    surfaceMesh.position.y = -0.65;
    root.add(surfaceMesh);

    // 2. Luminous Multi-Horizon Trajectory Curves floating cleanly above the surface
    const curveSpecs = [
      { z: 0.45, amp: 0.24, freq: 5.0, lift: 1.55, color: 0xf4f0e8, opacity: 0.9 },
      { z: -0.45, amp: 0.18, freq: 4.0, lift: 1.15, color: 0xc8a96e, opacity: 0.78 },
      { z: -1.25, amp: 0.14, freq: 3.2, lift: 0.75, color: 0x94a3b8, opacity: 0.42 },
    ];
    const ptsCount = 96;
    const curves: { geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial; spec: (typeof curveSpecs)[number] }[] = [];
    for (const spec of curveSpecs) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ptsCount * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
      });
      root.add(new THREE.Line(geo, mat));
      curves.push({ geo, mat, spec });
    }

    // 3. Delicate 1px Vertical Drop-Lines + Glowing Nodes along the primary curve
    const pinCount = 14;
    const pinGeo = new THREE.BufferGeometry();
    pinGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pinCount * 2 * 3), 3));
    const pinMat = new THREE.LineBasicMaterial({
      color: 0xc8a96e,
      transparent: true,
      opacity: 0.35,
    });
    root.add(new THREE.LineSegments(pinGeo, pinMat));

    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pinCount * 3), 3));
    const nodeMat = new THREE.PointsMaterial({
      color: 0xf4f0e8,
      size: 0.065,
      transparent: true,
      opacity: 0.9,
    });
    root.add(new THREE.Points(nodeGeo, nodeMat));

    const evalCurveY = (u: number, t: number, spec: (typeof curveSpecs)[number]) =>
      -0.25 +
      u * spec.lift +
      Math.sin(u * spec.freq + t * 0.55) * spec.amp +
      Math.cos(u * 9.5 - t * 0.35) * 0.06;

    const updateCurves = (t: number) => {
      for (const c of curves) {
        const attr = c.geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ptsCount; i++) {
          const u = i / (ptsCount - 1);
          const x = -3.4 + u * 6.8;
          attr.setXYZ(i, x, evalCurveY(u, t, c.spec), c.spec.z);
        }
        attr.needsUpdate = true;
      }

      const pinAttr = pinGeo.attributes.position as THREE.BufferAttribute;
      const nodeAttr = nodeGeo.attributes.position as THREE.BufferAttribute;
      const primary = curveSpecs[0];
      for (let i = 0; i < pinCount; i++) {
        const u = (i + 0.5) / pinCount;
        const x = -3.4 + u * 6.8;
        const y = evalCurveY(u, t, primary);
        pinAttr.setXYZ(i * 2, x, -0.65, primary.z);
        pinAttr.setXYZ(i * 2 + 1, x, y, primary.z);
        nodeAttr.setXYZ(i, x, y, primary.z);
      }
      pinAttr.needsUpdate = true;
      nodeAttr.needsUpdate = true;
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      root.position.x = w < 768 ? 0.0 : 1.85;
      root.scale.setScalar(w < 768 ? 0.65 : 1.0);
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

      uniforms.uTime.value = t;
      updateCurves(t);

      const targetRotY = -0.45 + pointerX * 0.12 + scrollRatio * 0.28;
      const targetRotX = 0.08 - pointerY * 0.06 + scrollRatio * 0.14;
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
      curves.forEach((c) => {
        c.geo.dispose();
        c.mat.dispose();
      });
      pinGeo.dispose();
      pinMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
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
            'radial-gradient(ellipse 65% 55% at 72% 48%, rgba(200, 169, 110, 0.16), rgba(9, 9, 12, 0) 70%)',
        }}
      />
    );
  }

  return <div ref={containerRef} className={className} aria-hidden />;
}
