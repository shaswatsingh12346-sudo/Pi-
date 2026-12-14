import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface ParticlePiBackdropProps {
  active?: boolean;
}

/**
 * Signed-distance helper for a 3D extruded π symbol:
 * horizontal curved top bar + two vertical legs (smooth-unioned),
 * sampled inside a bounding volume so particles form a rich glowing π cloud.
 */
function sdBox(px: number, py: number, pz: number, bx: number, by: number, bz: number): number {
  const qx = Math.abs(px) - bx;
  const qy = Math.abs(py) - by;
  const qz = Math.abs(pz) - bz;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  const inn = Math.min(Math.max(qx, Math.max(qy, qz)), 0);
  return out + inn;
}

function smin(a: number, b: number, k = 0.08): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdPiSymbol(x: number, y: number, z: number): number {
  // Top bar (slightly arched)
  const archY = y - 0.56 - 0.05 * Math.sin((x + 0.8) * 1.4);
  const topBar = sdBox(x, archY, z, 0.78, 0.13, 0.18);
  // Left leg (slight inward slant + foot flare)
  const leftX = x + 0.36 + Math.max(0, -y) * 0.06;
  const leftLeg = sdBox(leftX, y + 0.08, z, 0.13, 0.68, 0.18);
  // Right leg (vertical with subtle right curl at bottom)
  const curl = Math.max(0, -y - 0.5) * 0.28;
  const rightX = x - 0.34 - curl * 0.45;
  const rightLeg = sdBox(rightX, y + 0.08, z, 0.13, 0.68, 0.18);

  return smin(topBar, smin(leftLeg, rightLeg, 0.09), 0.09);
}

export const ParticlePiBackdrop: React.FC<ParticlePiBackdropProps> = ({ active = true }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !active) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobile = window.innerWidth < 768;
    const COUNT = isMobile ? 16384 : 65536;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      return;
    }

    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 1);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      50,
    );
    camera.position.set(0, 0, 5.2);

    // Sample points inside the π SDF
    const positions = new Float32Array(COUNT * 3);
    const randAttr = new Float32Array(COUNT);
    const colorMix = new Float32Array(COUNT);

    let filled = 0;
    let attempts = 0;
    while (filled < COUNT && attempts < COUNT * 18) {
      attempts++;
      const x = (Math.random() - 0.5) * 2.1;
      const y = (Math.random() - 0.5) * 1.9;
      const z = (Math.random() - 0.5) * 0.52;
      const d = sdPiSymbol(x, y, z);
      if (d <= 0.02) {
        const i3 = filled * 3;
        positions[i3] = x * 1.18;
        positions[i3 + 1] = y * 1.18;
        positions[i3 + 2] = z * 1.18;
        randAttr[filled] = Math.random();
        // Lavender sparkle points on surface edges
        colorMix[filled] = d > -0.03 ? 1.0 : Math.random();
        filled++;
      }
    }
    // Fill any remainder cleanly along the top bar
    while (filled < COUNT) {
      const i3 = filled * 3;
      positions[i3] = (Math.random() - 0.5) * 1.6;
      positions[i3 + 1] = 0.6 + (Math.random() - 0.5) * 0.16;
      positions[i3 + 2] = (Math.random() - 0.5) * 0.25;
      randAttr[filled] = Math.random();
      colorMix[filled] = Math.random();
      filled++;
    }

    const piGeo = new THREE.BufferGeometry();
    piGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    piGeo.setAttribute('aRand', new THREE.BufferAttribute(randAttr, 1));
    piGeo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));

    const piMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAssemble: { value: prefersReducedMotion ? 1.0 : 0.0 },
        uSize: { value: (isMobile ? 18.0 : 14.0) * dpr },
        uPointer: { value: new THREE.Vector3(0, 0, 1.5) },
        uPointerVel: { value: new THREE.Vector2(0, 0) },
        uDeepBlue: { value: new THREE.Color('#5b5bff') },
        uPurple: { value: new THREE.Color('#aa88ff') },
        uSparkle: { value: new THREE.Color('#efe7ff') },
      },
      vertexShader: `
        attribute float aRand;
        attribute float aColorMix;
        uniform float uTime;
        uniform float uAssemble;
        uniform float uSize;
        uniform vec3 uPointer;
        uniform vec2 uPointerVel;
        varying float vAlpha;
        varying float vMix;
        varying float vSpark;

        vec3 curlOffset(vec3 p, float t) {
          float s = sin(p.y * 2.4 + t * 0.9 + aRand * 6.2831);
          float c = cos(p.x * 2.4 - t * 0.8 + aRand * 4.1);
          return vec3(s * 0.03, c * 0.03, sin(p.z * 3.0 + t) * 0.025);
        }

        void main() {
          float delay = aRand * 0.35;
          float t = clamp((uAssemble - delay) / 0.65, 0.0, 1.0);
          float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;

          float ang = aRand * 6.2831853;
          vec3 ringStart = vec3(cos(ang) * 1.45, sin(ang) * 1.45, -0.4);
          vec3 home = position + curlOffset(position, uTime);

          // Fluid cursor spring-back displacement
          vec2 diff = home.xy - uPointer.xy;
          float dist = length(diff);
          float influence = exp(-dist * dist * 2.6);
          vec2 pushDir = dist > 0.001 ? diff / dist : vec2(0.0, 1.0);
          home.xy += pushDir * influence * 0.16 + uPointerVel * influence * 0.35;
          home.z += influence * 0.28;

          vec3 pos = mix(ringStart, home, e);
          pos.z += sin(e * 3.14159) * (0.6 + aRand * 0.8);

          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(0.5, -mv.z);
          gl_PointSize = uSize * (0.45 + aRand * 1.15) * (1.0 + influence * 0.8) / depth;

          vAlpha = mix(0.25, 0.92, e);
          vMix = aColorMix;
          vSpark = influence;
        }
      `,
      fragmentShader: `
        uniform vec3 uDeepBlue;
        uniform vec3 uPurple;
        uniform vec3 uSparkle;
        varying float vAlpha;
        varying float vMix;
        varying float vSpark;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          float soft = exp(-16.0 * r2);
          vec3 baseCol = mix(uDeepBlue, uPurple, vMix);
          vec3 col = mix(baseCol, uSparkle, clamp(vSpark * 0.85 + step(0.92, vMix) * 0.55, 0.0, 1.0));
          gl_FragColor = vec4(col * soft * vAlpha, soft * vAlpha);
        }
      `,
    });

    const piPoints = new THREE.Points(piGeo, piMat);
    piPoints.frustumCulled = false;
    scene.add(piPoints);

    // Faint upward lavender dust
    const DUST_COUNT = 600;
    const dustPos = new Float32Array(DUST_COUNT * 3);
    const dustRand = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 9;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 6;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 4 - 1;
      dustRand[i] = Math.random();
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aRand', new THREE.BufferAttribute(dustRand, 1));

    const dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 14.0 * dpr },
        uCol: { value: new THREE.Color('#aa88ff') },
      },
      vertexShader: `
        attribute float aRand;
        uniform float uTime;
        uniform float uSize;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + 3.0 + uTime * (0.04 + aRand * 0.05), 6.0) - 3.0;
          p.x += sin(uTime * 0.25 + aRand * 25.0) * 0.14;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * (0.5 + aRand) / max(1.0, -mv.z);
          vA = 0.12 + aRand * 0.18;
        }
      `,
      fragmentShader: `
        uniform vec3 uCol;
        varying float vA;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          float soft = exp(-14.0 * r2);
          gl_FragColor = vec4(uCol * soft * vA, soft * vA);
        }
      `,
    });

    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    scene.add(dustPoints);

    // Gaze camera & pointer interaction
    const targetPointer = new THREE.Vector2(0, 0);
    const currentPointer = new THREE.Vector2(0, 0);
    const pointerVel = new THREE.Vector2(0, 0);

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      targetPointer.set(nx * 1.4, ny * 1.1);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!document.hidden && !prefersReducedMotion) {
        elapsed += dt;
        piMat.uniforms.uTime.value = elapsed;
        dustMat.uniforms.uTime.value = elapsed;
        piMat.uniforms.uAssemble.value = Math.min(1.0, elapsed / 1.8);

        const prevX = currentPointer.x;
        const prevY = currentPointer.y;
        const alpha = 1 - Math.exp(-dt * 5.0);
        currentPointer.x += (targetPointer.x - currentPointer.x) * alpha;
        currentPointer.y += (targetPointer.y - currentPointer.y) * alpha;
        pointerVel.set(currentPointer.x - prevX, currentPointer.y - prevY).multiplyScalar(1.8);

        piMat.uniforms.uPointer.value.set(currentPointer.x, currentPointer.y, 1.5);
        piMat.uniforms.uPointerVel.value.copy(pointerVel);

        // Gaze camera subtle tilt
        camera.position.x = currentPointer.x * 0.22;
        camera.position.y = currentPointer.y * 0.16;
        camera.lookAt(0, 0, 0);
      }

      renderer.render(scene, camera);

      if (prefersReducedMotion) {
        return; // render once and freeze
      }
      if (isSoftwareGl) {
        rafId = window.setTimeout(() => requestAnimationFrame(tick), 80);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      piGeo.dispose();
      piMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [active]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 bg-black"
    />
  );
};
