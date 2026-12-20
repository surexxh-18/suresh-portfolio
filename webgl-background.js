import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

/**
 * Modular, scroll-linked 3D WebGL background for the Obsidian & Crimson portfolio.
 * Uses Three.js + GSAP ScrollTrigger + Lenis with DPR capping, reduced-motion
 * support, mouse parallax, and full resource disposal.
 */
export class WebGLBackground {
  constructor(options = {}) {
    this.container = options.container || document.getElementById('webgl-bg-root');
    if (!this.container) {
      throw new Error('WebGLBackground: container element not found.');
    }

    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.isMobileViewport = (window.innerWidth || 1280) < 768;
    this.isFinePointer =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(pointer: fine)').matches;

    this.isDisposed = false;
    this.isPaused = false;
    this.rafId = 0;
    this._lastWidth = window.innerWidth || 1280;
    this.scrollTriggers = [];
    this.timelines = [];
    this.lenis = null;
    this.lenisTickerCallback = null;

    this.pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    this.clock = new THREE.Clock();

    this._onResize = this._onResize.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._animate = this._animate.bind(this);

    this._initContainer();
    this._initScene();
    this._initObjects();
    this._initLights();
    this._initEvents();

    if (!this.prefersReducedMotion) {
      this._initSmoothScroll();
      this._initScrollChoreography();
      this._animate();
    } else {
      // Render a single calm static frame when reduced motion is preferred.
      this.renderer.render(this.scene, this.camera);
    }
  }

  _initContainer() {
    Object.assign(this.container.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '-1',
      pointerEvents: 'none',
      overflow: 'hidden',
    });
  }

  _initScene() {
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 800;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0b0b0b, 0.085);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    this.camera.position.set(0, 0, 6.2);

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !this.isMobileViewport,
      powerPreference: 'high-performance',
    });
    const maxDpr = this.isMobileViewport ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');

    this.container.appendChild(this.renderer.domElement);
  }

  _initObjects() {
    const isMobile = (window.innerWidth || 1280) < 768;

    // Root groups so scroll choreography and mouse parallax never fight each other
    this.scrollGroup = new THREE.Group();
    this.parallaxGroup = new THREE.Group();
    this.scrollGroup.add(this.parallaxGroup);
    this.scene.add(this.scrollGroup);

    // Initial framing: offset slightly right on desktop so hero text stays unobstructed
    this.scrollGroup.position.set(isMobile ? 0 : 1.35, isMobile ? 0.35 : 0.05, -0.4);
    this.scrollGroup.scale.setScalar(isMobile ? 0.72 : 1.0);

    // 1. Centerpiece: Obsidian core + Crimson wireframe TorusKnot
    const knotGeo = new THREE.TorusKnotGeometry(
      1.12,
      0.32,
      isMobile ? 96 : 180,
      isMobile ? 16 : 28,
      2,
      3
    );

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x141112,
      metalness: 0.72,
      roughness: 0.32,
      transparent: true,
      opacity: 0.62,
    });
    this.knotCore = new THREE.Mesh(knotGeo, coreMat);

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xc41628,
      wireframe: true,
      transparent: true,
      opacity: 0.68,
    });
    this.knotWire = new THREE.Mesh(knotGeo, wireMat);
    this.knotWire.scale.setScalar(1.012);

    this.centerpiece = new THREE.Group();
    this.centerpiece.add(this.knotCore, this.knotWire);
    this.parallaxGroup.add(this.centerpiece);

    // 2. Subtle orbital ring framing the centerpiece
    const ringGeo = new THREE.TorusGeometry(2.15, 0.008, 8, isMobile ? 72 : 120);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x342326,
      transparent: true,
      opacity: 0.55,
    });
    this.orbitRing = new THREE.Mesh(ringGeo, ringMat);
    this.orbitRing.rotation.set(Math.PI * 0.38, Math.PI * 0.12, 0);
    this.parallaxGroup.add(this.orbitRing);

    // 3. Ambient Particle Field (warm off-white + crimson accents)
    const particleCount = isMobile ? 110 : 360;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);

    const warmWhite = new THREE.Color(0xf5f2ed);
    const crimson = new THREE.Color(0x8b0d1a);
    const crimsonInk = new THREE.Color(0xff8984);

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const radius = 2.6 + Math.random() * 5.2;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.75;
      positions[i3 + 2] = (Math.random() - 0.5) * 6.0;

      const pick = i % 5 === 0 ? crimson : i % 11 === 0 ? crimsonInk : warmWhite;
      colors[i3] = pick.r;
      colors[i3 + 1] = pick.g;
      colors[i3 + 2] = pick.b;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particleMat = new THREE.PointsMaterial({
      size: isMobile ? 0.038 : 0.034,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.particles = new THREE.Points(particleGeo, particleMat);
    this.parallaxGroup.add(this.particles);
  }

  _initLights() {
    const ambient = new THREE.AmbientLight(0xf5f2ed, 0.55);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xf5f2ed, 1.35);
    keyLight.position.set(4, 5, 5);
    this.scene.add(keyLight);

    const crimsonRim = new THREE.DirectionalLight(0xa51224, 2.2);
    crimsonRim.position.set(-5, -3, 2);
    this.scene.add(crimsonRim);

    const accentPoint = new THREE.PointLight(0x8b0d1a, 2.8, 14);
    accentPoint.position.set(2.5, -1.5, 3);
    this.scene.add(accentPoint);
  }

  _initEvents() {
    window.addEventListener('resize', this._onResize, { passive: true });
    if (this.isFinePointer) {
      window.addEventListener('mousemove', this._onPointerMove, { passive: true });
    }
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this._onLoad = () => ScrollTrigger.refresh();
    window.addEventListener('load', this._onLoad, { once: true });
  }

  _initSmoothScroll() {
    // Initialize Lenis: smooth wheel on desktop, native touch momentum on mobile
    this.lenis = new Lenis({
      duration: 0.85,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: 1,
      touchMultiplier: 1.2,
    });

    this.lenis.on('scroll', ScrollTrigger.update);

    this.lenisTickerCallback = (time) => {
      if (this.lenis) {
        this.lenis.raf(time * 1000);
      }
    };
    gsap.ticker.add(this.lenisTickerCallback);
    gsap.ticker.lagSmoothing(0);

    // Sync in-page anchor links with Lenis without altering existing link markup
    this._onAnchorClick = (e) => {
      const anchor = e.target.closest('a[href^="#"]');
      if (!anchor) return;
      const hash = anchor.getAttribute('href');
      if (!hash || hash.length < 2) return;
      const target = document.querySelector(hash);
      if (target && this.lenis) {
        e.preventDefault();
        this.lenis.scrollTo(target, { offset: -64 });
      }
    };
    document.addEventListener('click', this._onAnchorClick);
  }

  _initScrollChoreography() {
    const isMobile = (window.innerWidth || 1280) < 768;

    // Single continuous full-page timeline so section keyframes never fight or jump
    const masterTl = gsap.timeline({
      scrollTrigger: {
        trigger: document.body,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 1,
        invalidateOnRefresh: true,
      },
    });

    // Continuous gradual rotation across the entire page
    masterTl.to(
      this.centerpiece.rotation,
      {
        x: Math.PI * 1.1,
        y: Math.PI * 2.2,
        z: Math.PI * 0.45,
        ease: 'none',
        duration: 1,
      },
      0
    );
    masterTl.to(
      this.orbitRing.rotation,
      {
        z: Math.PI * 1.4,
        x: Math.PI * 0.65,
        ease: 'none',
        duration: 1,
      },
      0
    );

    // Smooth camera & centerpiece path across Hero -> About/Skills -> Projects -> CloudGuard -> Contact
    const waypoints = [
      {
        at: 0.18,
        pos: { x: isMobile ? -0.15 : -1.45, y: 0.18, z: 0.15 },
        scale: isMobile ? 0.7 : 0.96,
        camZ: 5.9,
      },
      {
        at: 0.46,
        pos: { x: 0.08, y: -0.12, z: -1.25 },
        scale: isMobile ? 0.78 : 1.1,
        camZ: 6.75,
      },
      {
        at: 0.72,
        pos: { x: isMobile ? 0.15 : 1.4, y: 0.12, z: -0.35 },
        scale: isMobile ? 0.72 : 0.98,
        camZ: 6.1,
      },
      {
        at: 1.0,
        pos: { x: 0, y: -0.25, z: 0.3 },
        scale: isMobile ? 0.68 : 0.92,
        camZ: 5.75,
      },
    ];

    let prevAt = 0;
    waypoints.forEach((wp) => {
      const segDuration = wp.at - prevAt;
      masterTl.to(
        this.scrollGroup.position,
        {
          x: wp.pos.x,
          y: wp.pos.y,
          z: wp.pos.z,
          ease: 'sine.inOut',
          duration: segDuration,
        },
        prevAt
      );
      masterTl.to(
        this.scrollGroup.scale,
        {
          x: wp.scale,
          y: wp.scale,
          z: wp.scale,
          ease: 'sine.inOut',
          duration: segDuration,
        },
        prevAt
      );
      masterTl.to(
        this.camera.position,
        {
          z: wp.camZ,
          ease: 'sine.inOut',
          duration: segDuration,
        },
        prevAt
      );
      prevAt = wp.at;
    });

    this.timelines.push(masterTl);
    ScrollTrigger.refresh();
  }

  _onPointerMove(event) {
    const width = window.innerWidth || 1;
    const height = window.innerHeight || 1;
    this.pointer.targetX = (event.clientX / width - 0.5) * 2;
    this.pointer.targetY = -(event.clientY / height - 0.5) * 2;
  }

  _onVisibilityChange() {
    if (this.isDisposed || this.prefersReducedMotion) return;
    if (document.hidden) {
      this.isPaused = true;
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.clock.stop();
    } else {
      this.isPaused = false;
      this.clock.start();
      if (!this.rafId) {
        this._animate();
      }
    }
  }

  _onResize() {
    if (this.isDisposed) return;
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 800;
    const isMobile = width < 768;
    const widthChanged = width !== this._lastWidth;
    this._lastWidth = width;
    this.isMobileViewport = isMobile;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const maxDpr = isMobile ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height);
    if (widthChanged) {
      ScrollTrigger.refresh();
    }
  }

  _animate() {
    if (this.isDisposed || this.isPaused) return;
    this.rafId = window.requestAnimationFrame(this._animate);

    const elapsed = this.clock.getElapsedTime();

    // Smooth mouse-parallax interpolation
    this.pointer.x += (this.pointer.targetX - this.pointer.x) * 0.045;
    this.pointer.y += (this.pointer.targetY - this.pointer.y) * 0.045;

    this.parallaxGroup.rotation.y = this.pointer.x * 0.22 + elapsed * 0.06;
    this.parallaxGroup.rotation.x = this.pointer.y * 0.16;
    this.parallaxGroup.position.x = this.pointer.x * 0.18;
    this.parallaxGroup.position.y = this.pointer.y * 0.14;

    if (this.particles) {
      this.particles.rotation.y = -elapsed * 0.025;
      this.particles.rotation.x = Math.sin(elapsed * 0.15) * 0.06;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('mousemove', this._onPointerMove);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    if (this._onLoad) {
      window.removeEventListener('load', this._onLoad);
    }
    if (this._onAnchorClick) {
      document.removeEventListener('click', this._onAnchorClick);
    }

    if (this.lenisTickerCallback) {
      gsap.ticker.remove(this.lenisTickerCallback);
      this.lenisTickerCallback = null;
    }
    if (this.lenis) {
      this.lenis.destroy();
      this.lenis = null;
    }

    this.timelines.forEach((tl) => {
      if (tl.scrollTrigger) tl.scrollTrigger.kill();
      tl.kill();
    });
    this.timelines = [];

    ScrollTrigger.getAll().forEach((st) => st.kill());

    if (this.scene) {
      this.scene.traverse((obj) => {
        if (obj.geometry) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((mat) => mat.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement && this.renderer.domElement.parentNode) {
        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
  }
}
