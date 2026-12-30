import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface HeroGlassFanProps {
  onReady?: () => void;
  onError?: () => void;
}

interface CardSpec {
  textureUrl: string;
  label: string;
  position: [number, number, number];
  rotation: [number, number, number];
  isPrimary?: boolean;
  edgeColor: number;
  edgeOpacity: number;
  phase: number;
}

const CARD_WIDTH = 3.04;
const CARD_HEIGHT = 1.71; // exact 16:9 matching 768x432 compressed WebP textures
const CARD_RADIUS = 0.13;
const CARD_DEPTH = 0.05;
const CARD_BEVEL = 0.015;
const SCREEN_INSET = 0.045;

// Fan arranged back-to-front so each card stays recognizable with the Editor card leading.
const CARD_SPECS: CardSpec[] = [
  {
    textureUrl: './hero-cards/card-pipeline.webp',
    label: 'Pure-Rust Crate Pipeline',
    position: [-0.72, 0.7, -0.96],
    rotation: [0.05, -0.3, 0.14],
    edgeColor: 0x9d97b0,
    edgeOpacity: 0.36,
    phase: 0.4,
  },
  {
    textureUrl: './hero-cards/card-outliner.webp',
    label: 'Live Preview + Outliner',
    position: [-0.36, 0.24, -0.54],
    rotation: [0.03, -0.22, 0.07],
    edgeColor: 0x9d97b0,
    edgeOpacity: 0.46,
    phase: 1.5,
  },
  {
    textureUrl: './hero-cards/card-graph.webp',
    label: 'Global Knowledge Graph',
    position: [0.02, -0.2, -0.14],
    rotation: [0.015, -0.14, 0.0],
    edgeColor: 0xe6e4ee,
    edgeOpacity: 0.52,
    phase: 2.6,
  },
  {
    textureUrl: './hero-cards/card-editor.webp',
    label: 'Graphite Editor Live Preview',
    position: [0.38, -0.6, 0.28],
    rotation: [-0.015, -0.08, -0.05],
    isPrimary: true,
    edgeColor: 0xa882ff,
    edgeOpacity: 0.92,
    phase: 3.7,
  },
];

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);

  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function createRoundedScreenGeometry(width: number, height: number, radius: number): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const geom = new THREE.ShapeGeometry(shape, 12);
  const pos = geom.attributes.position;
  const uv = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + width / 2) / width;
    uv[i * 2 + 1] = (pos.getY(i) + height / 2) / height;
  }

  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.computeVertexNormals();
  return geom;
}

function createRoundedOutlineGeometry(width: number, height: number, radius: number): THREE.BufferGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const pts = shape.getSpacedPoints(72);
  const vecs = pts.map((p) => new THREE.Vector3(p.x, p.y, 0));
  return new THREE.BufferGeometry().setFromPoints(vecs);
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
  } catch {
    return false;
  }
}

export default function HeroGlassFan({ onReady, onError }: HeroGlassFanProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onError?.();
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer.getContext());
    if (isSoftwareGl) {
      // Recreate without antialias on software rasterizers to keep frame pacing smooth.
      renderer.dispose();
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: 'default',
        });
      } catch {
        onError?.();
        return;
      }
    }

    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0.12, 0.06, 6.6);
    camera.lookAt(-0.1, 0, -0.2);

    // Soft studio reflections via RoomEnvironment + PMREM
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Crisp raking studio lights: bright glass bevels without washing out the dark UI screens
    const hemiLight = new THREE.HemisphereLight(0xe6e4ee, 0x131217, 0.4);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf3f1fa, 1.05);
    keyLight.position.set(3.4, 6.2, 4.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xb89cff, 1.35);
    rimLight.position.set(-4.6, 2.8, -4.4);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x9d97b0, 0.35);
    fillLight.position.set(3.4, -2.6, 3.8);
    scene.add(fillLight);

    // Shared geometries across all 4 cards to minimize VRAM & draw setup
    const slabShape = createRoundedRectShape(CARD_WIDTH, CARD_HEIGHT, CARD_RADIUS);
    const slabGeom = new THREE.ExtrudeGeometry(slabShape, {
      depth: CARD_DEPTH,
      bevelEnabled: true,
      bevelThickness: CARD_BEVEL,
      bevelSize: CARD_BEVEL,
      bevelSegments: isSoftwareGl ? 2 : 4,
      curveSegments: isSoftwareGl ? 8 : 14,
    });
    slabGeom.translate(0, 0, -CARD_DEPTH / 2);
    slabGeom.computeVertexNormals();

    const screenGeom = createRoundedScreenGeometry(
      CARD_WIDTH - SCREEN_INSET * 2,
      CARD_HEIGHT - SCREEN_INSET * 2,
      Math.max(CARD_RADIUS - SCREEN_INSET * 0.65, 0.04),
    );
    const backGeom = createRoundedScreenGeometry(
      CARD_WIDTH - 0.03,
      CARD_HEIGHT - 0.03,
      Math.max(CARD_RADIUS - 0.02, 0.04),
    );
    const outlineGeom = createRoundedOutlineGeometry(
      CARD_WIDTH + CARD_BEVEL * 1.15,
      CARD_HEIGHT + CARD_BEVEL * 1.15,
      CARD_RADIUS + CARD_BEVEL * 0.7,
    );
    const frontZ = CARD_DEPTH / 2 + CARD_BEVEL + 0.0025;
    const backZ = -(CARD_DEPTH / 2 + CARD_BEVEL + 0.002);

    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x1c1a24,
      roughness: 0.14,
      metalness: 0.1,
      clearcoat: isSoftwareGl ? 0.8 : 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.92,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: isSoftwareGl ? 0.86 : 0.78,
    });

    const backPlateMaterial = new THREE.MeshStandardMaterial({
      color: 0x16141c,
      roughness: 0.42,
      metalness: 0.18,
      envMapIntensity: 0.8,
    });

    const fanGroup = new THREE.Group();
    scene.add(fanGroup);

    const loader = new THREE.TextureLoader();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const textures: THREE.Texture[] = [];
    const materials: THREE.Material[] = [glassMaterial, backPlateMaterial];
    const cardGroups: Array<{
      group: THREE.Group;
      basePos: THREE.Vector3;
      baseRot: THREE.Euler;
      phase: number;
    }> = [];

    let loadedCount = 0;
    let disposed = false;

    const markLoaded = () => {
      if (disposed) return;
      loadedCount += 1;
      if (loadedCount === 1) {
        // Render an immediate frame as soon as the first texture arrives.
        renderFrame();
      }
      if (loadedCount === CARD_SPECS.length) {
        renderFrame();
        onReady?.();
      }
    };

    for (const spec of CARD_SPECS) {
      const cardGroup = new THREE.Group();
      cardGroup.name = spec.label;
      cardGroup.position.set(...spec.position);
      cardGroup.rotation.set(...spec.rotation);

      // Thick beveled glass slab
      const slabMesh = new THREE.Mesh(slabGeom, glassMaterial);
      cardGroup.add(slabMesh);

      // Opaque subtle neutral backplate to prevent distracting flicker through overlapping cards
      const backMesh = new THREE.Mesh(backGeom, backPlateMaterial);
      backMesh.position.z = backZ;
      backMesh.rotation.y = Math.PI;
      cardGroup.add(backMesh);

      // Crisp screen plane preserving deep Graphite dark contrast with subtle clearcoat sheen
      const screenMat = new THREE.MeshPhysicalMaterial({
        color: spec.isPrimary ? 0xffffff : 0xdcd9e8,
        roughness: 0.62,
        metalness: 0.0,
        clearcoat: isSoftwareGl ? 0.16 : 0.28,
        clearcoatRoughness: 0.22,
        envMapIntensity: spec.isPrimary ? 0.18 : 0.12,
      });
      materials.push(screenMat);

      const screenMesh = new THREE.Mesh(screenGeom, screenMat);
      screenMesh.position.z = frontZ;
      cardGroup.add(screenMesh);

      // Clean rounded edge highlight (front bevel + subtle rear bevel)
      const frontEdgeMat = new THREE.LineBasicMaterial({
        color: spec.edgeColor,
        transparent: true,
        opacity: spec.edgeOpacity,
      });
      materials.push(frontEdgeMat);

      const frontEdge = new THREE.LineLoop(outlineGeom, frontEdgeMat);
      frontEdge.position.z = frontZ + 0.002;
      cardGroup.add(frontEdge);

      const backEdgeMat = new THREE.LineBasicMaterial({
        color: spec.isPrimary ? 0xe6e4ee : 0x9d97b0,
        transparent: true,
        opacity: spec.isPrimary ? 0.42 : 0.18,
      });
      materials.push(backEdgeMat);

      const backEdge = new THREE.LineLoop(outlineGeom, backEdgeMat);
      backEdge.position.z = backZ - 0.002;
      cardGroup.add(backEdge);

      fanGroup.add(cardGroup);
      cardGroups.push({
        group: cardGroup,
        basePos: new THREE.Vector3(...spec.position),
        baseRot: new THREE.Euler(...spec.rotation),
        phase: spec.phase,
      });

      loader.load(
        spec.textureUrl,
        (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(maxAniso, 8);
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          textures.push(tex);
          screenMat.map = tex;
          screenMat.needsUpdate = true;
          markLoaded();
        },
        undefined,
        () => {
          markLoaded();
        },
      );
    }

    // Fit camera dynamically for desktop right column vs narrow mobile container
    const updateCameraFraming = (w: number, h: number) => {
      const aspect = Math.max(w / h, 0.5);
      camera.aspect = aspect;
      if (aspect < 1.05) {
        camera.position.set(0.02, 0.04, 7.3);
        fanGroup.scale.setScalar(0.95);
      } else if (aspect < 1.35) {
        camera.position.set(0.06, 0.04, 6.75);
        fanGroup.scale.setScalar(1.0);
      } else {
        camera.position.set(0.08, 0.04, 6.25);
        fanGroup.scale.setScalar(1.04);
      }
      camera.lookAt(-0.08, 0.0, -0.18);
      camera.updateProjectionMatrix();
    };
    updateCameraFraming(width, height);

    // Pointer parallax state (zero allocations inside animation loop)
    const targetPointer = { x: 0, y: 0 };
    const currentPointer = { x: 0, y: 0 };

    const handlePointerMove = (e: PointerEvent) => {
      targetPointer.x = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      targetPointer.y = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };
    const handlePointerLeave = () => {
      targetPointer.x = 0;
      targetPointer.y = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);

    let isVisible = true;
    let isTabVisible = !document.hidden;
    let rafId = 0;
    let softwareTimer = 0;
    let elapsed = 0;
    let lastTime = performance.now();

    function renderFrame() {
      renderer.render(scene, camera);
    }

    const syncDrawingAttr = () => {
      container.dataset.hero3dActive = isVisible && isTabVisible ? 'true' : 'false';
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (softwareTimer) {
        window.clearTimeout(softwareTimer);
        softwareTimer = 0;
      }
      syncDrawingAttr();
    };

    const afterDraw = (fn: () => void) => {
      if (disposed || !isVisible || !isTabVisible) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        softwareTimer = window.setTimeout(() => {
          softwareTimer = 0;
          fn();
        }, 0);
      });
    };

    const tick = () => {
      if (disposed || !isVisible || !isTabVisible) {
        stopLoop();
        return;
      }

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      // Exponentially damped pointer parallax
      currentPointer.x = THREE.MathUtils.damp(currentPointer.x, targetPointer.x, 4.5, dt);
      currentPointer.y = THREE.MathUtils.damp(currentPointer.y, targetPointer.y, 4.5, dt);

      fanGroup.rotation.y = currentPointer.x * 0.14 + Math.sin(elapsed * 0.35) * 0.04;
      fanGroup.rotation.x = currentPointer.y * 0.08 + Math.cos(elapsed * 0.28) * 0.02;

      for (let i = 0; i < cardGroups.length; i++) {
        const c = cardGroups[i];
        const floatY = Math.sin(elapsed * 0.55 + c.phase) * 0.028;
        const swayZ = Math.sin(elapsed * 0.4 + c.phase) * 0.009;
        c.group.position.y = c.basePos.y + floatY;
        c.group.rotation.z = c.baseRot.z + swayZ;
      }

      renderFrame();

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const startLoop = () => {
      if (disposed || rafId || softwareTimer || !isVisible || !isTabVisible) return;
      lastTime = performance.now();
      syncDrawingAttr();
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Pause rendering completely whenever scrolled off screen or tab is hidden
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        isVisible = Boolean(entry && entry.isIntersecting);
        if (isVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.02 },
    );
    io.observe(container);

    const handleVisibility = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible && isVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Resize smoothly inside the right hero grid column
    const ro = new ResizeObserver((entries) => {
      if (disposed) return;
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 1 || rect.height < 1) return;
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      const nextDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(nextW, nextH, false);
      updateCameraFraming(nextW, nextH);
      renderFrame();
    });
    ro.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      stopLoop();
      onError?.();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    renderFrame();
    startLoop();

    return () => {
      disposed = true;
      stopLoop();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      slabGeom.dispose();
      screenGeom.dispose();
      backGeom.dispose();
      outlineGeom.dispose();
      for (const tex of textures) tex.dispose();
      for (const mat of materials) mat.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [onError, onReady]);

  return <div ref={mountRef} className="h-full w-full" />;
}
