import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { COURT_H, COURT_W } from './replay';

/**
 * The replay court in 3D (three.js, loaded only when someone picks 3D).
 * It draws whatever the 2D replay computed for this frame: the same player
 * spots, the same ball path (its height becomes a real arc to the rim).
 * Court units are metres; the scene is centred on the court.
 */

export interface Court3DProps {
  players: { id: string; side: 0 | 1; p: { x: number; y: number } }[];
  ball: { x: number; y: number; h: number };
  kits: [{ fill: string; edge: string }, { fill: string; edge: string }];
  focus?: string;
  /** Names to float above players (attackers, or the player in the play). */
  labels: { id: string; text: string; strong: boolean }[];
  /** Centre of the action along the court, in metres (0..28). */
  centerX: number;
  /** False: the whole court from high up. */
  zoom: boolean;
  /** WebGL is not available: show 2D instead. */
  onFail: () => void;
}

const RIM_H = 3.05;
const HOOP_X = 1.575;
const HAND_H = 1.15;

/** Court lines and wood, painted once into a texture. */
function floorTexture(): THREE.CanvasTexture {
  const ppm = 64;
  const c = document.createElement('canvas');
  c.width = COURT_W * ppm;
  c.height = COURT_H * ppm;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9c48f';
  g.fillRect(0, 0, c.width, c.height);
  // Boards.
  for (let i = 0; i < c.height; i += 18) {
    g.fillStyle = i % 36 === 0 ? 'rgba(120,70,20,0.06)' : 'rgba(255,255,255,0.05)';
    g.fillRect(0, i, c.width, 18);
  }
  const s = (v: number) => v * ppm;
  g.lineWidth = 5;
  g.strokeStyle = '#ffffff';
  const half = (flip: boolean) => {
    g.save();
    if (flip) {
      g.translate(c.width, 0);
      g.scale(-1, 1);
    }
    g.fillStyle = 'rgba(194,65,12,0.55)';
    g.fillRect(0, s(5.05), s(5.8), s(4.9));
    g.strokeRect(0, s(5.05), s(5.8), s(4.9));
    g.beginPath();
    g.arc(s(5.8), s(7.5), s(1.8), 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(0, s(0.9));
    g.lineTo(s(2.99), s(0.9));
    g.arc(s(HOOP_X), s(7.5), s(6.75), -Math.asin(6.6 / 6.75), Math.asin(6.6 / 6.75));
    g.lineTo(0, s(14.1));
    g.stroke();
    g.beginPath();
    g.arc(s(HOOP_X), s(7.5), s(1.25), -Math.PI / 2, Math.PI / 2);
    g.stroke();
    g.restore();
  };
  half(false);
  half(true);
  g.beginPath();
  g.moveTo(c.width / 2, 0);
  g.lineTo(c.width / 2, c.height);
  g.stroke();
  g.beginPath();
  g.arc(c.width / 2, c.height / 2, s(1.8), 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 8;
  g.strokeRect(4, 4, c.width - 8, c.height - 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function hoop(scene: THREE.Scene, left: boolean): void {
  const dir = left ? 1 : -1;
  const x = (left ? HOOP_X : COURT_W - HOOP_X) - COURT_W / 2;
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, transparent: true, opacity: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: '#30343b', roughness: 0.6 });
  const orange = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.4 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.05, 1.8), white);
  board.position.set(x - dir * 0.375, RIM_H + 0.4, 0);
  scene.add(board);
  const square = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.45, 0.59), new THREE.MeshBasicMaterial({ color: '#ea580c', wireframe: true }));
  square.position.set(x - dir * 0.37, RIM_H + 0.2, 0);
  scene.add(square);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 24), orange);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(x, RIM_H, 0);
  scene.add(rim);
  const net = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23, 0.14, 0.45, 12, 3, true),
    new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.7 }),
  );
  net.position.set(x, RIM_H - 0.23, 0);
  scene.add(net);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, RIM_H + 0.6, 10), dark);
  pole.position.set(x - dir * 1.9, (RIM_H + 0.6) / 2, 0);
  scene.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.12), dark);
  arm.position.set(x - dir * 1.15, RIM_H + 0.5, 0);
  scene.add(arm);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 1.2), dark);
  pad.position.set(x - dir * 1.9, 0.4, 0);
  scene.add(pad);
}

interface Figure {
  group: THREE.Group;
  body: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
}

function makeFigure(): Figure {
  const group = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: '#888', roughness: 0.55 });
  const trim = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: '#c68a5e', roughness: 0.7 });
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 10), trim);
  legs.position.y = 0.48;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.5, 4, 12), body);
  torso.position.y = 1.2;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), skin);
  head.position.y = 1.83;
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  group.add(legs, torso, head, shadow, ring);
  return { group, body, trim, ring };
}

function labelSprite(text: string, strong: boolean): THREE.Sprite {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = `${strong ? 700 : 600} 44px Inter, system-ui, sans-serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 28;
  c.width = w;
  c.height = 64;
  g.font = font;
  g.fillStyle = strong ? 'rgba(20,24,31,0.88)' : 'rgba(20,24,31,0.6)';
  g.beginPath();
  g.roundRect(0, 4, w, 56, 14);
  g.fill();
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 14, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const hgt = strong ? 0.62 : 0.5;
  sp.scale.set((hgt * w) / 64, hgt, 1);
  sp.renderOrder = 10;
  return sp;
}

interface World3D {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  figures: Map<string, Figure>;
  ball: THREE.Mesh;
  ballShadow: THREE.Mesh;
  labels: Map<string, THREE.Sprite>;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
}

function build(host: HTMLDivElement): World3D {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1b1f27');
  scene.add(new THREE.HemisphereLight('#ffffff', '#5b4630', 1.6));
  const sun = new THREE.DirectionalLight('#ffffff', 1.4);
  sun.position.set(-6, 18, 10);
  scene.add(sun);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W + 8, COURT_H + 8), new THREE.MeshStandardMaterial({ color: '#2b3140', roughness: 0.9 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.01;
  scene.add(apron);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W, COURT_H), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.45 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  hoop(scene, true);
  hoop(scene, false);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.5, emissive: '#7c2d12', emissiveIntensity: 0.25 }));
  scene.add(ball);
  const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3 }));
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.015;
  scene.add(ballShadow);
  const camera = new THREE.PerspectiveCamera(42, 4 / 3, 0.1, 200);
  return { renderer, scene, camera, figures: new Map(), ball, ballShadow, labels: new Map(), camPos: new THREE.Vector3(0, 14, 20), camLook: new THREE.Vector3() };
}

function update(w: World3D, p: Court3DProps, host: HTMLDivElement): void {
  const cx = (x: number) => x - COURT_W / 2;
  const cz = (y: number) => y - COURT_H / 2;
  // Players: make or reuse a figure for each one on the floor.
  const seen = new Set<string>();
  for (const pl of p.players) {
    seen.add(pl.id);
    let f = w.figures.get(pl.id);
    if (!f) {
      f = makeFigure();
      w.figures.set(pl.id, f);
      w.scene.add(f.group);
    }
    const kit = p.kits[pl.side];
    f.body.color.set(kit.fill);
    f.trim.color.set(kit.edge);
    f.group.position.set(cx(pl.p.x), 0, cz(pl.p.y));
    // Face the basket they attack or defend (roughly toward the ball).
    f.group.lookAt(cx(p.ball.x), 0, cz(p.ball.y));
    f.ring.visible = pl.id === p.focus;
    f.group.scale.setScalar(pl.id === p.focus ? 1.06 : 1);
  }
  for (const [id, f] of w.figures) {
    if (!seen.has(id)) {
      w.scene.remove(f.group);
      w.figures.delete(id);
    }
  }
  // Ball: in hands at chest height, a real arc to the rim when shot or passed high.
  const bh = p.ball.h > 0.02 ? HAND_H + p.ball.h * 3.45 : HAND_H;
  w.ball.position.set(cx(p.ball.x), bh, cz(p.ball.y));
  w.ballShadow.position.set(cx(p.ball.x), 0.015, cz(p.ball.y));
  // Names.
  const want = new Map(p.labels.map((l) => [`${l.id}|${l.text}|${l.strong ? 1 : 0}`, l]));
  for (const [key, sp] of w.labels) {
    if (!want.has(key)) {
      w.scene.remove(sp);
      sp.material.map?.dispose();
      sp.material.dispose();
      w.labels.delete(key);
    }
  }
  for (const [key, l] of want) {
    let sp = w.labels.get(key);
    if (!sp) {
      sp = labelSprite(l.text, l.strong);
      w.labels.set(key, sp);
      w.scene.add(sp);
    }
    const f = w.figures.get(l.id);
    if (f) sp.position.set(f.group.position.x, 2.35, f.group.position.z);
    sp.visible = !!f;
  }
  // Camera: from the side, high, looking at the half being attacked.
  const tx = p.zoom ? cx(p.centerX) : 0;
  const look = new THREE.Vector3(tx, 0.4, 0.6);
  const pos = p.zoom ? new THREE.Vector3(tx * 0.55, 10.5, 14) : new THREE.Vector3(0, 21, 21);
  w.camLook.lerp(look, 0.25);
  w.camPos.lerp(pos, 0.25);
  w.camera.position.copy(w.camPos);
  w.camera.lookAt(w.camLook);
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (width > 0 && height > 0) {
    const size = w.renderer.getSize(new THREE.Vector2());
    if (size.x !== width || size.y !== height) {
      w.renderer.setSize(width, height, false);
      w.camera.aspect = width / height;
      w.camera.updateProjectionMatrix();
    }
  }
  w.renderer.render(w.scene, w.camera);
}

export default function Court3D(props: Court3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World3D | null>(null);
  const last = useRef(props);
  last.current = props;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let w: World3D;
    try {
      w = build(el);
    } catch {
      last.current.onFail();
      return;
    }
    // Start the camera where it should be (no swoop on open).
    w.camPos.set(0, 21, 21);
    world.current = w;
    update(w, last.current, el);
    const ro = new ResizeObserver(() => world.current && update(world.current, last.current, el));
    ro.observe(el);
    // Keep easing the camera for a moment after playback pauses.
    let raf = 0;
    const loop = () => {
      if (world.current) update(world.current, last.current, el);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      w.renderer.dispose();
      w.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      el.removeChild(w.renderer.domElement);
      world.current = null;
    };
  }, []);

  return <div ref={host} className="rp-3d" />;
}
