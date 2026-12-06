import * as THREE from "three/webgpu";
import {
  Fn,
  mix,
  mrt,
  mx_noise_float,
  normalWorld,
  output,
  pass,
  renderOutput,
  saturation,
  screenCoordinate,
  uniform,
  vec4,
} from "three/tsl";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { sobel } from "three/addons/tsl/display/SobelOperatorNode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import gsap from "gsap";
import risoColors from "riso-colors";
import { setupDebug } from "./debug.js";

const RISO = risoColors;
const TRAMO = 260;

function smoothstep(edge0, edge1, value) {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hexRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(from, to, t) {
  const a = hexRgb(from);
  const b = hexRgb(to);
  const u = THREE.MathUtils.clamp(t, 0, 1);
  const channels = a.map((channel, index) =>
    Math.round(channel + (b[index] - channel) * u),
  );
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function saturateHex(hex, amount) {
  const [r, g, b] = hexRgb(hex);
  const gray = Math.round(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const channels = [r, g, b].map((channel) =>
    Math.round(gray + (channel - gray) * amount),
  );
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex) {
  const channels = hexRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrastRatio(from, to) {
  const hi = Math.max(luminance(from), luminance(to));
  const lo = Math.min(luminance(from), luminance(to));
  return (hi + 0.05) / (lo + 0.05);
}

function parejaRiso(avoid = []) {
  const blocked = new Set(avoid);
  let ink = RISO[0].hex;
  let paper = RISO[1].hex;

  for (let attempt = 0; attempt < 32; attempt++) {
    ink = RISO[Math.floor(Math.random() * RISO.length)].hex;
    paper = RISO[Math.floor(Math.random() * RISO.length)].hex;
    if (ink === paper || contrastRatio(ink, paper) < 2.4) continue;
    if (blocked.has(ink) && blocked.has(paper)) continue;
    break;
  }

  if (luminance(paper) < luminance(ink)) {
    const swap = paper;
    paper = ink;
    ink = swap;
  }

  return { ink, paper };
}

class DiaNoche {
  constructor() {
    this.canvas = document.querySelector("canvas.threejs");
    this.estado = document.querySelector(".state");
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.debug = /debug/i.test(location.hash);

    this.scene = new THREE.Scene();

    this.clock = new THREE.Timer();
    this.wheel = { frame: 0 };
    this.touchY = null;
    this.word = "día";
    this.elev = 1;
    this.dayAmount = 1;

    // pasar: la deriva empuja el tiempo hacia adelante.
    // el scroll suma velocidad en la misma variable y compite contra ella.
    // deltaY < 0 es arriba y adelanta; deltaY > 0 es abajo y devuelve.
    this.tiempo = { hora: 0.4, velocidad: 0 };
    this.fuerza = {
      deriva: 0.014,
      empuje: 0.0011,
      friccion: 1.35,
      tope: 0.85,
    };
    this.scrollDelta = 0;
    this.giro = { angulo: 0, velocidad: 0 };
    this.recorrido = 0;
    this.mezcla = 1;
    this.mezclando = false;
    this.saturacion = 1;
    const pair = parejaRiso();
    this.inkHex = pair.ink;
    this.paperHex = pair.paper;
    this.nextInk = pair.ink;
    this.nextPaper = pair.paper;

    this.setupViewport();
    this.setupCamera();
    this.setupRenderer();
    this.setupInput();
    this.setupIntro();
    this.boot();
  }

  setupViewport() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    window.addEventListener("resize", () => {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.resize();
    });
  }

  get aspect() {
    return this.width / Math.max(this.height, 1);
  }

  setupCamera() {
    this.camera = new THREE.PerspectiveCamera(28, this.aspect, 0.1, 40);
    this.cameraHome = new THREE.Vector3(3.6, 2.5, 4.8);
    this.lookHome = new THREE.Vector3(0, 1.9, 0);
    this.placeCamera();
    this.scene.add(this.camera);
  }

  placeCamera() {
    const radius = Math.hypot(this.cameraHome.x, this.cameraHome.z);
    const base = Math.atan2(this.cameraHome.x, this.cameraHome.z);
    const angle = base + this.giro.angulo;
    this.camera.position.set(
      Math.sin(angle) * radius,
      this.cameraHome.y,
      Math.cos(angle) * radius,
    );
    this.camera.lookAt(this.lookHome);
  }

  setupRenderer() {
    this.renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: false,
    });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  setupInput() {
    window.addEventListener(
      "wheel",
      (event) => {
        if (event.ctrlKey) return;
        event.preventDefault();
        const factor =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? window.innerHeight
              : 1;
        this.wheel.frame += event.deltaY * factor;
      },
      { passive: false },
    );

    window.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      this.wheel.frame += event.key === "ArrowDown" ? 110 : -110;
    });

    this.canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch") return;
      this.touchY = event.clientY;
    });

    window.addEventListener(
      "pointermove",
      (event) => {
        if (this.touchY == null || event.pointerType !== "touch") return;
        event.preventDefault();
        this.wheel.frame += event.clientY - this.touchY;
        this.touchY = event.clientY;
      },
      { passive: false },
    );

    const release = () => {
      this.touchY = null;
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  }

  setupIntro() {
    if (this.reduceMotion.matches) return;
    gsap.from(".mark > *", {
      y: 14,
      autoAlpha: 0,
      duration: 0.7,
      stagger: 0.06,
      delay: 0.12,
      ease: "power3.out",
    });
  }

  async boot() {
    try {
      await this.renderer.init();
      this.setupLights();
      this.setupStage();
      await this.setupSculpture();
      this.setupPostProcessing();
      setupDebug(this);
      this.resize();
      this.renderer.setAnimationLoop((time) => this.tick(time));
    } catch (error) {
      console.error(error);
      document.body.classList.add("no-webgpu");
    }
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight("#e4ecff", "#241e18", 0.62);
    this.scene.add(this.hemi);

    this.key = new THREE.DirectionalLight("#fff1d6", 2.5);
    this.scene.add(this.key);
    this.scene.add(this.key.target);
    this.key.target.position.set(0, 1, 0);

    this.rake = new THREE.DirectionalLight("#ffffff", 0.85);
    this.rake.position.set(-7, 5.5, 6);
    this.scene.add(this.rake);
  }

  setupStage() {
    this.material = new THREE.MeshStandardNodeMaterial({
      color: "#161616",
      roughness: 0.9,
      metalness: 0,
    });
    this.scene.background = new THREE.Color(this.paperHex);
  }

  async setupSculpture() {
    const modelUrl = new URL(
      `${import.meta.env.BASE_URL}sculpture_bust_of_roza_loewenfeld.glb`,
      window.location.href,
    ).href;
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    const bust = gltf.scene;

    bust.traverse((child) => {
      if (!child.isMesh) return;
      const previous = child.material;
      child.material = this.material;
      const materials = Array.isArray(previous) ? previous : [previous];
      for (const material of materials) material?.dispose();
    });

    // El modelo mira hacia +X. Este giro lo deja de frente a la cámara inicial.
    bust.rotation.y = -0.76;

    const box = new THREE.Box3().setFromObject(bust);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = 3.6 / size.y;

    bust.scale.setScalar(scale);
    bust.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    this.scene.add(bust);
    this.bust = bust;
  }

  createRisographNode(inputNode) {
    return Fn(() => {
      const sceneColor = inputNode.rgb;
      const grainUv = screenCoordinate.xy.div(this.risograph.noiseScale);
      const grain = mx_noise_float(grainUv);
      const printed = sceneColor.add(grain.mul(this.risograph.amount));
      return vec4(mix(sceneColor, printed, this.risograph.strength), 1);
    })();
  }

  setupPostProcessing() {
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false;

    const scenePass = pass(this.scene, this.camera);
    scenePass.setMRT(
      mrt({
        output,
        normal: normalWorld,
      }),
    );

    this.risograph = {
      strength: uniform(0.9),
      amount: uniform(0.16),
      noiseScale: uniform(2.1),
    };
    this.sobel = {
      low: uniform(0),
      high: uniform(0.002),
    };
    this.grade = {
      fromPaper: uniform(new THREE.Color(this.paperHex)),
      toPaper: uniform(new THREE.Color(this.paperHex)),
      fromInk: uniform(new THREE.Color(this.inkHex)),
      toInk: uniform(new THREE.Color(this.inkHex)),
      wipe: uniform(1),
      sat: uniform(1),
    };

    const sceneColor = scenePass.getTextureNode("output");
    const edges = sobel(sceneColor);
    const wipe = this.grade.wipe;
    const paper = saturation(
      mix(this.grade.fromPaper, this.grade.toPaper, wipe),
      this.grade.sat,
    );
    const ink = saturation(
      mix(this.grade.fromInk, this.grade.toInk, wipe),
      this.grade.sat,
    );
    const poster = edges.remapClamp(
      this.sobel.low,
      this.sobel.high,
      paper,
      ink,
    );
    const printed = this.createRisographNode(poster);

    this.pipeline.outputNode = fxaa(renderOutput(printed));
  }

  resize() {
    this.camera.aspect = this.aspect;
    const mobile = this.width < 720;
    this.camera.fov = mobile ? 36 : 28;
    this.cameraHome.set(
      mobile ? 4.6 : 3.6,
      mobile ? 2.85 : 2.5,
      mobile ? 6.1 : 4.8,
    );
    this.placeCamera();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  updateTiempo(dt) {
    const delta = THREE.MathUtils.clamp(this.wheel.frame, -6000, 6000);
    this.wheel.frame = 0;
    this.scrollDelta = delta;

    const deriva = this.reduceMotion.matches ? 0 : this.fuerza.deriva;
    const friccion = this.reduceMotion.matches
      ? this.fuerza.friccion * 2.6
      : this.fuerza.friccion;

    this.tiempo.velocidad += -delta * this.fuerza.empuje;
    this.tiempo.velocidad += deriva * dt;
    this.tiempo.velocidad *= Math.exp(-friccion * dt);
    this.tiempo.velocidad = THREE.MathUtils.clamp(
      this.tiempo.velocidad,
      -this.fuerza.tope,
      this.fuerza.tope,
    );

    if (
      deriva === 0 &&
      delta === 0 &&
      Math.abs(this.tiempo.velocidad) < 0.001
    ) {
      this.tiempo.velocidad = 0;
    }

    this.tiempo.hora += this.tiempo.velocidad * dt;
  }

  phase() {
    const wrapped = this.tiempo.hora % 1;
    return wrapped < 0 ? wrapped + 1 : wrapped;
  }

  updateAstros() {
    const angle = this.phase() * Math.PI * 2;
    this.elev = -Math.cos(angle);
    const travel = Math.sin(angle);

    const daylight = this.elev >= 0;
    this.key.position.set(travel * 3.2, 3.4 + this.elev, 2.4);
    this.key.color.set(daylight ? "#fff1d6" : "#c9d7ff");
    this.key.intensity = daylight ? 2.5 : 1.8;
    this.hemi.color.set(daylight ? "#e4ecff" : "#d5def2");
    this.hemi.intensity = daylight ? 0.62 : 0.7;

    this.dayAmount = smoothstep(-0.42, 0.42, this.elev);
  }

  updateOrbita(dt) {
    const friccion = this.reduceMotion.matches ? 8 : 1.85;
    this.giro.velocidad += -this.scrollDelta * 0.022;
    this.giro.velocidad *= Math.exp(-friccion * dt);
    this.giro.velocidad = THREE.MathUtils.clamp(this.giro.velocidad, -5.5, 5.5);
    if (Math.abs(this.giro.velocidad) < 0.0008) this.giro.velocidad = 0;
    this.giro.angulo += this.giro.velocidad * dt;
    this.placeCamera();
  }

  animarTinta(pair) {
    this.grade.fromPaper.value.copy(this.grade.toPaper.value);
    this.grade.fromInk.value.copy(this.grade.toInk.value);
    this.grade.toPaper.value.set(pair.paper);
    this.grade.toInk.value.set(pair.ink);
    this.paperHex = this.nextPaper;
    this.inkHex = this.nextInk;
    this.nextPaper = pair.paper;
    this.nextInk = pair.ink;
    this.mezcla = 0;
    this.grade.wipe.value = 0;
    this.mezclando = true;
  }

  updateTinta(dt) {
    this.recorrido += Math.abs(this.scrollDelta);

    if (this.mezclando) {
      const paso = this.reduceMotion.matches ? 1 : dt / 1.8;
      this.mezcla = Math.min(1, this.mezcla + paso);
      this.grade.wipe.value = this.mezcla;
      if (this.mezcla >= 1) {
        this.paperHex = this.nextPaper;
        this.inkHex = this.nextInk;
        this.grade.fromPaper.value.copy(this.grade.toPaper.value);
        this.grade.fromInk.value.copy(this.grade.toInk.value);
        this.mezclando = false;
      }
    }

    const sigue =
      this.scrollDelta !== 0 || Math.abs(this.giro.velocidad) > 0.04;
    if (!this.mezclando && sigue && this.recorrido >= TRAMO) {
      this.recorrido -= TRAMO;
      if (this.recorrido > TRAMO) this.recorrido = TRAMO;
      this.animarTinta(
        parejaRiso([this.inkHex, this.paperHex, this.nextInk, this.nextPaper]),
      );
    }
    if (!sigue && !this.mezclando) this.recorrido = 0;
  }

  updateSaturacion(dt) {
    const activo =
      this.scrollDelta !== 0 ||
      Math.abs(this.giro.velocidad) > 0.04 ||
      this.mezclando;
    const meta = activo ? 1 : 0;
    const rapidez = activo ? 7 : 0.7;
    this.saturacion += (meta - this.saturacion) * (1 - Math.exp(-rapidez * dt));
    this.grade.sat.value = this.saturacion;
  }

  updateGrade() {
    const wipe = this.grade.wipe.value;
    const paper = saturateHex(mixHex(this.paperHex, this.nextPaper, wipe), this.saturacion);
    const ink = saturateHex(mixHex(this.inkHex, this.nextInk, wipe), this.saturacion);
    this.scene.background.set(paper);
    document.documentElement.style.setProperty("--paper", paper);
    document.documentElement.style.setProperty("--ink", ink);

    const rising =
      Math.sin(this.phase() * Math.PI * 2) *
        (this.tiempo.velocidad >= 0 ? 1 : -1) >
      0;
    let word = "noche";
    if (this.elev > 0.45) word = "día";
    else if (this.elev > -0.2) word = rising ? "amanecer" : "atardecer";

    if (word !== this.word) {
      this.word = word;
      this.estado.textContent = word;
    }
  }

  tick(time) {
    this.clock.update(time);
    const dt = Math.min(this.clock.getDelta(), 1 / 30);
    this.updateTiempo(dt);
    this.updateOrbita(dt);
    this.updateAstros();
    this.updateTinta(dt);
    this.updateSaturacion(dt);
    this.updateGrade();
    this.pipeline.render();
  }
}

new DiaNoche();
