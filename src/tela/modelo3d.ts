// Telescópio em 3D realista (WebGL com three.js): refletor newtoniano com tubo de fibra de carbono numa montagem EQ3
// com motores de passo, tripé de alumínio e a caixa da placa, como nas fotos do usuário. Tudo offline, dentro do tela.html.
// Convenção do mundo (igual à do resto do app): x = leste, y = norte, z = cima. Medidas em metros.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type V3 = [number, number, number];
export type EstadoCena = {
  lat: number;            // latitude (graus)
  a: number; b: number;   // equatorial: ângulos de AR e Dec; altazimutal: azimute e altura (graus)
  altaz: boolean;
  giro: number; incl: number; zoom: number;   // câmera orbitando (radianos)
  noite: boolean;
  alvo?: V3;              // ponto para onde a câmera olha (padrão: o centro do telescópio)
  seta: { mover: V3; total: number } | null;  // seta do alinhamento polar
};
export type Cena3D = { render: (e: EstadoCena) => void; facesSeta: () => number; pixelsDesenhados: () => number };

const R = Math.PI / 180;
const ZZ = new THREE.Vector3(0, 0, 1);
const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const soma = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** WebGL está disponível? (testa num canvas à parte, para não "gastar" o canvas da tela) */
export function webglDisponivel(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; }
}

/* ---------- texturas feitas em código ---------- */
function canvasTex(w: number, h: number, desenhar: (c: CanvasRenderingContext2D) => void, cor = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  desenhar(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (cor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** vinil de fibra de carbono: trama 2x2 (sarja) */
function texturaCarbono() {
  const tela = (c: CanvasRenderingContext2D) => {
    const n = 8, p = 32;
    c.fillStyle = "#101114"; c.fillRect(0, 0, n * p, n * p);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const horizontal = ((i + Math.floor(j / 2)) % 2) === 0;
      const g = horizontal ? c.createLinearGradient(0, j * p, 0, (j + 1) * p) : c.createLinearGradient(i * p, 0, (i + 1) * p, 0);
      g.addColorStop(0, "#0a0b0d"); g.addColorStop(0.5, horizontal ? "#2b2d33" : "#202228"); g.addColorStop(1, "#0a0b0d");
      c.fillStyle = g; c.fillRect(i * p, j * p, p, p);
    }
  };
  const map = canvasTex(256, 256, tela), bump = canvasTex(256, 256, tela, false);
  return { map, bump };
}
/** furinhos de ventilação (tampa da caixa da placa) */
function texturaVentilacao() {
  return canvasTex(256, 256, c => {
    c.fillStyle = "#17181b"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#050506";
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { c.beginPath(); c.arc(13 + i * 25.5, 13 + j * 25.5, 7.5, 0, 7); c.fill(); }
  });
}
/** marcas do círculo de ajuste (AR e Dec) */
function texturaGraduacao() {
  return canvasTex(512, 32, c => {
    c.fillStyle = "#d9dde2"; c.fillRect(0, 0, 512, 32); c.fillStyle = "#1a1b1e";
    for (let i = 0; i < 72; i++) { const x = (i / 72) * 512; c.fillRect(x, 0, 1.5, i % 6 === 0 ? 20 : 11); }
  });
}
function rotulo(texto: string) {
  const t = canvasTex(128, 128, c => { c.font = "bold 84px Segoe UI, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#9cc3bd"; c.fillText(texto, 64, 70); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85 }));
  s.scale.set(0.16, 0.16, 1); return s;
}

export function criarCena3D(canvas: HTMLCanvasElement): Cena3D {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const cena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const amb = pmrem.fromScene(new RoomEnvironment(), 0.03).texture; cena.environment = amb; cena.environmentIntensity = 0.8;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40); camera.up.set(0, 0, 1);

  /* luzes: uma principal (com sombra) e um preenchimento suave de cima e de baixo */
  const sol = new THREE.DirectionalLight(0xfff4e6, 2.6); sol.position.set(1.6, -1.1, 2.9); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.012; sol.shadow.radius = 4;
  Object.assign(sol.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 9 });
  cena.add(sol); cena.add(new THREE.HemisphereLight(0xcfe6ff, 0x2a2118, 0.55));
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.38 })); chao.receiveShadow = true; cena.add(chao);

  /* ---------- materiais ---------- */
  const { map: mapC, bump: bumpC } = texturaCarbono(); mapC.repeat.set(15, 30); bumpC.repeat.set(15, 30);
  const M = {
    tinta: new THREE.MeshPhysicalMaterial({ color: 0x0d0d10, metalness: 0.25, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22 }),
    fosco: new THREE.MeshStandardMaterial({ color: 0x101113, metalness: 0.1, roughness: 0.78 }),
    carbono: new THREE.MeshPhysicalMaterial({ map: mapC, bumpMap: bumpC, bumpScale: 1.6, color: 0xffffff, metalness: 0.1, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.42 }),
    interior: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1, metalness: 0, side: THREE.BackSide }),
    alu: new THREE.MeshStandardMaterial({ color: 0xc5c9cf, metalness: 1, roughness: 0.34 }),
    aluEscuro: new THREE.MeshStandardMaterial({ color: 0x6d7076, metalness: 1, roughness: 0.4 }),
    inox: new THREE.MeshStandardMaterial({ color: 0xe2e5ea, metalness: 1, roughness: 0.14 }),
    borracha: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.92, metalness: 0 }),
    vermelho: new THREE.MeshPhysicalMaterial({ color: 0xcf2f27, metalness: 0.7, roughness: 0.38, clearcoat: 0.4 }),
    vermelhoPlastico: new THREE.MeshStandardMaterial({ color: 0xb8201c, metalness: 0.05, roughness: 0.45 }),
    motor: new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.75, roughness: 0.42 }),
    espelho: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.04 }),
    led: new THREE.MeshBasicMaterial({ color: 0x3aa0ff }),
    corpoCamera: new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.3, roughness: 0.55 }),
    tela: new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0.2, roughness: 0.15 }),
    graduacao: new THREE.MeshStandardMaterial({ map: texturaGraduacao(), metalness: 0.8, roughness: 0.35 }),
    ventilacao: new THREE.MeshStandardMaterial({ map: texturaVentilacao(), roughness: 0.6, metalness: 0.1 }),
  };
  M.graduacao.map!.repeat.set(1, 1);
  /* o verniz preto não pode virar espelho nos ângulos rasos: limita o quanto ele reflete o ambiente */
  for (const [m, k] of [[M.carbono, 0.4], [M.tinta, 0.7], [M.fosco, 0.5]] as [THREE.MeshStandardMaterial, number][]) { m.envMap = amb; m.envMapIntensity = k; }

  /* ---------- peças básicas (eixo do cilindro = +Z local, de 0 a comprimento) ---------- */
  const malha = (g: THREE.BufferGeometry, m: THREE.Material, sombra = true) => { const o = new THREE.Mesh(g, m); o.castShadow = sombra; o.receiveShadow = true; return o; };
  const cil = (r0: number, r1: number, comp: number, m: THREE.Material, seg = 64, aberto = false) => {
    const g = new THREE.CylinderGeometry(r1, r0, comp, seg, 1, aberto); g.rotateX(Math.PI / 2); g.translate(0, 0, comp / 2); return malha(g, m);
  };
  const caixa = (x: number, y: number, z: number, m: THREE.Material, raio = 0.004) => malha(new RoundedBoxGeometry(x, y, z, 4, raio), m);
  const anel = (rExt: number, rInt: number, comp: number, m: THREE.Material, seg = 72) => { // tubo oco curto
    const s = new THREE.Shape(); s.absarc(0, 0, rExt, 0, Math.PI * 2, false);
    const h = new THREE.Path(); h.absarc(0, 0, rInt, 0, Math.PI * 2, true); s.holes.push(h);
    return malha(new THREE.ExtrudeGeometry(s, { depth: comp, bevelEnabled: false, curveSegments: seg }), m);
  };
  /** peça de revolução (perfil em [raio, altura]) com o eixo em +Z */
  const torno = (perfil: [number, number][], m: THREE.Material, seg = 64) => {
    const g = new THREE.LatheGeometry(perfil.map(([r, h]) => new THREE.Vector2(r, h)), seg); g.rotateX(Math.PI / 2); return malha(g, m);
  };
  const entre = (p: V3, q: V3, raio: number, m: THREE.Material, seg = 24) => {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), c = cil(raio, raio, d.length(), m, seg);
    c.position.set(...p); c.quaternion.setFromUnitVectors(ZZ, d.normalize()); return c;
  };
  const base = (o: THREE.Object3D, x: V3, y: V3, z: V3, pos: V3) => {
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(x), v3(y), v3(z))); o.position.set(...pos);
  };
  const lateral = (o: THREE.Object3D, ang: number, dist: number) => { o.position.x += Math.cos(ang) * dist; o.position.y += Math.sin(ang) * dist; };
  const grupo = (...f: THREE.Object3D[]) => { const g = new THREE.Group(); f.forEach(x => g.add(x)); cena.add(g); return g; };

  /* ================= TRIPÉ (alumínio prateado) ================= */
  const ALT = 0.90, PE = 0.60, ALTPERNA = 0.84, RAIO_CABECA = 0.075;
  const mundo = new THREE.Group(); cena.add(mundo);
  const dirPernas = [0, 120, 240].map(g => { const a = (90 - g) * R; return [Math.cos(a), Math.sin(a)] as [number, number]; }); // uma perna para o norte
  const pernaTopo: V3[] = [], pernaPe: V3[] = [];
  dirPernas.forEach(([dx, dy], i) => {
    const topo: V3 = [dx * RAIO_CABECA, dy * RAIO_CABECA, ALTPERNA], pe: V3 = [dx * PE, dy * PE, 0.025]; pernaTopo.push(topo); pernaPe.push(pe);
    const comp = Math.hypot(pe[0] - topo[0], pe[1] - topo[1], pe[2] - topo[2]);
    const dir = new THREE.Vector3(pe[0] - topo[0], pe[1] - topo[1], pe[2] - topo[2]).normalize();
    const lado = new THREE.Vector3(-dy, dx, 0), cima = new THREE.Vector3().crossVectors(dir, lado).normalize();
    const lg = new THREE.Group(); // eixos: x = largura, y = espessura (para fora), z = ao longo da perna
    const xAx = new THREE.Vector3().crossVectors(cima, dir).normalize();
    lg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, cima, dir)); lg.position.set(...topo);
    const sup = caixa(0.038, 0.027, comp * 0.62, M.alu, 0.004); sup.position.z = comp * 0.31; lg.add(sup);
    const canal = caixa(0.02, 0.004, comp * 0.60, M.fosco, 0.001); canal.position.set(0, 0.0128, comp * 0.31); lg.add(canal);
    const inf = caixa(0.031, 0.021, comp * 0.40, M.alu, 0.003); inf.position.z = comp * 0.80; lg.add(inf);
    const braco = caixa(0.046, 0.036, 0.034, M.tinta, 0.005); braco.position.z = comp * 0.62; lg.add(braco);  // trava da extensão
    const botao = torno([[0, 0], [0.011, 0.001], [0.012, 0.012], [0.009, 0.015], [0, 0.015]], M.tinta, 24); botao.rotation.x = -Math.PI / 2; botao.position.set(0.023, 0, comp * 0.62); botao.rotation.set(0, Math.PI / 2, 0); lg.add(botao);
    const pe3 = cil(0.0185, 0.0185, 0.055, M.borracha, 24); pe3.position.z = comp - 0.04; lg.add(pe3);
    const ponta = cil(0.0185, 0.004, 0.032, M.borracha, 24); ponta.position.z = comp + 0.015; lg.add(ponta);
    mundo.add(lg);
    // suporte da perna na cabeça
    const sup2 = caixa(0.05, 0.04, 0.05, M.tinta, 0.008); sup2.position.set(dx * 0.062, dy * 0.062, ALTPERNA + 0.012); sup2.rotation.z = Math.atan2(dy, dx); mundo.add(sup2);
    // travessa (apoio da bandeja) até o centro
    const meio: V3 = [dx * 0.30, dy * 0.30, 0.40 - 0.01 + (0.84 - 0.40) * 0 ];
    const noPerna: V3 = [dx * (RAIO_CABECA + (PE - RAIO_CABECA) * 0.52), dy * (RAIO_CABECA + (PE - RAIO_CABECA) * 0.52), ALTPERNA + (0.025 - ALTPERNA) * 0.52];
    mundo.add(entre([0, 0, 0.405], [noPerna[0], noPerna[1], noPerna[2] + 0.0], 0.0075, M.tinta, 16));
    const dobradica = caixa(0.03, 0.03, 0.03, M.tinta, 0.005); dobradica.position.set(...noPerna); mundo.add(dobradica);
    void meio; void i;
  });
  // cabeça do tripé: placa triangular arredondada
  const placa = (() => { const s = new THREE.Shape(); const pts = dirPernas.map(([dx, dy]) => new THREE.Vector2(dx * 0.105, dy * 0.105));
    s.moveTo(pts[0].x, pts[0].y); pts.slice(1).forEach(p => s.lineTo(p.x, p.y)); s.closePath();
    return malha(new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.016, bevelThickness: 0.006, bevelSegments: 4 }), M.tinta); })();
  placa.position.z = ALT - 0.022; mundo.add(placa);
  const haste = cil(0.0045, 0.0045, 0.50, M.tinta, 16); haste.position.z = 0.40; mundo.add(haste);        // haste central
  // bandeja redonda com furos
  const bandeja = (() => { const s = new THREE.Shape(); s.absarc(0, 0, 0.165, 0, Math.PI * 2, false);
    const furo = (x: number, y: number, r: number) => { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(h); };
    furo(0, 0, 0.012); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.2; furo(Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.03 - (i % 2) * 0.006); }
    return malha(new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 48 }), M.tinta); })();
  bandeja.position.z = 0.385; mundo.add(bandeja);
  const bordaBandeja = malha(new THREE.TorusGeometry(0.165, 0.0035, 12, 80), M.tinta); bordaBandeja.position.z = 0.389; mundo.add(bordaBandeja);

  /* ================= CAIXA DA PLACA E FONTE (presas nas pernas) ================= */
  const caixaPlaca = caixa(0.14, 0.095, 0.045, M.fosco, 0.006);
  const tampa = malha(new THREE.PlaneGeometry(0.1, 0.06), M.ventilacao); tampa.position.z = 0.0228; caixaPlaca.add(tampa);
  const ledPlaca = malha(new THREE.SphereGeometry(0.0025, 10, 10), M.led, false); ledPlaca.position.set(0.058, -0.04, 0.0235); caixaPlaca.add(ledPlaca);
  {
    /* a caixa vai presa na lateral da perna do norte, com o comprimento acompanhando a perna e a tampa com ventilação para fora */
    const i = 0, t = pernaTopo[i], p = pernaPe[i], f = 0.36;
    const pos = new THREE.Vector3(t[0] + (p[0] - t[0]) * f, t[1] + (p[1] - t[1]) * f, t[2] + (p[2] - t[2]) * f);
    const dir = new THREE.Vector3(p[0] - t[0], p[1] - t[1], p[2] - t[2]).normalize();
    const lado = new THREE.Vector3(-dirPernas[i][1], dirPernas[i][0], 0), cima = new THREE.Vector3().crossVectors(dir, lado).normalize(); // mesma base da perna
    caixaPlaca.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, lado, cima)); // X (comprimento) ao longo da perna, Z (espessura) para fora
    caixaPlaca.position.copy(pos).addScaledVector(cima, 0.0135 + 0.0225 + 0.001);
    mundo.add(caixaPlaca);
    const fitaMat = new THREE.MeshStandardMaterial({ color: 0x8b8e93, roughness: 0.75, metalness: 0.1 });
    for (const along of [-0.048, 0.048]) {   // duas fitas que dão a volta na caixa e na perna
      const fita = caixa(0.012, 0.1, 0.0485, fitaMat, 0.0008); fita.position.set(along, 0, 0); caixaPlaca.add(fita);
      const volta = caixa(0.012, 0.1, 0.004, fitaMat, 0.0008); volta.position.set(along, 0, -(0.0225 + 0.0135 * 2 + 0.002)); caixaPlaca.add(volta);
    }
  }
  const fonte = caixa(0.092, 0.046, 0.03, M.fosco, 0.007);
  const ledFonte = malha(new THREE.SphereGeometry(0.0022, 10, 10), M.led, false); ledFonte.position.set(0.035, 0.0, 0.0155); fonte.add(ledFonte);
  fonte.position.set(pernaPe[1][0] * 0.55 + 0.08, pernaPe[1][1] * 0.55 - 0.05, 0.0155); fonte.rotation.set(0, 0, 0.7); mundo.add(fonte);

  /* ================= MONTAGEM EQ3 (partes fixas) ================= */
  const topoCabeca: V3 = [0, 0, ALT];
  const base0 = cil(0.064, 0.064, 0.048, M.tinta, 64); base0.position.set(0, 0, ALT); mundo.add(base0);              // base azimutal
  const aneloBase = cil(0.068, 0.068, 0.006, M.alu, 64); aneloBase.position.set(0, 0, ALT + 0.046); mundo.add(aneloBase);
  const botaoAz = (lado: number) => { const k = torno([[0, 0], [0.013, 0], [0.016, 0.004], [0.016, 0.014], [0.011, 0.02], [0, 0.02]], M.vermelhoPlastico, 32);
    const h = cil(0.004, 0.004, 0.034, M.inox, 12); k.position.z = 0.034; const g = new THREE.Group(); g.add(h, k); g.rotation.y = Math.PI / 2 * lado; return g; };
  const bA = botaoAz(1); bA.position.set(0.062, 0, ALT + 0.024); mundo.add(bA);
  const bB = botaoAz(-1); bB.position.set(-0.062, 0, ALT + 0.024); mundo.add(bB);

  /* ================= PARTES QUE MEXEM ================= */
  // --- equatorial ---
  const poloGrupo = new THREE.Group(); cena.add(poloGrupo);   // eixo polar: Z local = direção do polo
  const corpoPolar = cil(0.043, 0.043, 0.20, M.tinta, 64); corpoPolar.position.z = 0.0; poloGrupo.add(corpoPolar);
  const tampaPolar = torno([[0, 0], [0.043, 0], [0.043, 0.012], [0.032, 0.02], [0, 0.02]], M.tinta, 64); tampaPolar.position.z = 0.20; poloGrupo.add(tampaPolar);
  const yugo = caixa(0.115, 0.085, 0.07, M.tinta, 0.01); yugo.position.z = 0.02; poloGrupo.add(yugo);
  const circAR = cil(0.052, 0.052, 0.012, M.graduacao, 72); circAR.position.z = 0.085; poloGrupo.add(circAR);
  const lateralAR = cil(0.004, 0.004, 0.04, M.inox, 12); lateralAR.rotation.y = Math.PI / 2; lateralAR.position.set(0.04, 0, 0.06); poloGrupo.add(lateralAR);
  const motorAR = caixa(0.043, 0.043, 0.04, M.motor, 0.002); motorAR.position.set(-0.105, 0.0, 0.07); motorAR.rotation.y = Math.PI / 2;     // NEMA17 do eixo de AR
  const eixoMotorAR = cil(0.0025, 0.0025, 0.03, M.inox, 12); eixoMotorAR.position.set(-0.078, 0, 0.07); eixoMotorAR.rotation.y = Math.PI / 2;
  const tampaMotorAR = caixa(0.044, 0.044, 0.006, M.alu, 0.002); tampaMotorAR.position.set(-0.126, 0, 0.07); tampaMotorAR.rotation.y = Math.PI / 2;
  poloGrupo.add(motorAR, eixoMotorAR, tampaMotorAR);
  const botaoLat = botaoAz(1); botaoLat.position.set(0.045, 0.0, 0.0); botaoLat.scale.set(0.9, 0.9, 0.9); poloGrupo.add(botaoLat);

  const decGrupo = new THREE.Group(); cena.add(decGrupo);     // X local = eixo de Dec, Z local = eixo polar
  const corpoDec = cil(0.038, 0.038, 0.15, M.tinta, 64); corpoDec.rotation.y = Math.PI / 2; corpoDec.position.set(-0.075, 0, 0); decGrupo.add(corpoDec);
  const cubo = caixa(0.10, 0.08, 0.085, M.tinta, 0.012); decGrupo.add(cubo);
  const circDec = cil(0.034, 0.034, 0.008, M.graduacao, 64); circDec.rotation.y = Math.PI / 2; circDec.position.set(0.072, 0, 0); decGrupo.add(circDec);
  const eixoDec = cil(0.0145, 0.0145, 0.05, M.inox, 32); eixoDec.rotation.y = Math.PI / 2; eixoDec.position.set(0.07, 0, 0); decGrupo.add(eixoDec);
  const motorDec = caixa(0.043, 0.043, 0.04, M.motor, 0.002); motorDec.position.set(-0.01, 0.075, 0.0); decGrupo.add(motorDec);
  const tampaMotorDec = caixa(0.044, 0.006, 0.044, M.alu, 0.002); tampaMotorDec.position.set(-0.01, 0.1, 0); decGrupo.add(tampaMotorDec);
  const botaoFreio = botaoAz(1); botaoFreio.rotation.set(0, 0, 0); botaoFreio.position.set(-0.04, -0.04, 0.0); botaoFreio.rotation.x = Math.PI / 2; botaoFreio.scale.set(0.8, 0.8, 0.8); decGrupo.add(botaoFreio);
  // contrapeso: haste de inox + peso preto + trava em T
  const haste2 = cil(0.0085, 0.0085, 0.44, M.inox, 24); haste2.rotation.y = -Math.PI / 2; haste2.position.set(-0.03, 0, 0); decGrupo.add(haste2);
  const peso = torno([[0.012, 0], [0.058, 0], [0.062, 0.004], [0.062, 0.062], [0.058, 0.066], [0.012, 0.066]], M.tinta, 72); peso.rotation.y = -Math.PI / 2; peso.position.set(-0.27, 0, 0); decGrupo.add(peso);
  const tampaPeso = cil(0.058, 0.058, 0.002, M.alu, 48); tampaPeso.rotation.y = -Math.PI / 2; tampaPeso.position.set(-0.336, 0, 0); decGrupo.add(tampaPeso);
  const trava = cil(0.0035, 0.0035, 0.034, M.inox, 12); trava.position.set(-0.30, 0, 0.018); trava.rotation.y = 0; decGrupo.add(trava);
  const batente = cil(0.012, 0.012, 0.012, M.tinta, 24); batente.rotation.y = -Math.PI / 2; batente.position.set(-0.465, 0, 0); decGrupo.add(batente);

  // --- tubo (newtoniano 130/900, ~6:1) ---
  const RT = 0.0725, LT = 0.90, ZC = 0.40;              // raio externo, comprimento e ponto de equilíbrio (z local do tubo)
  const tuboGrupo = new THREE.Group(); cena.add(tuboGrupo); // origem no ponto de apoio; Z = frente, Y = lado oposto à montagem
  const raiz = new THREE.Group(); raiz.position.z = -ZC; tuboGrupo.add(raiz);
  const casca = cil(RT, RT, LT, M.carbono, 128, true); raiz.add(casca);
  const miolo = cil(RT - 0.002, RT - 0.002, LT, M.interior, 96, true); raiz.add(miolo);
  const bocal = anel(RT + 0.005, RT - 0.006, 0.026, M.tinta, 96); bocal.position.z = LT - 0.026; raiz.add(bocal);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, p = cil(0.0032, 0.0032, 0.004, M.inox, 12); p.position.set(Math.cos(a) * (RT + 0.003), Math.sin(a) * (RT + 0.003), LT - 0.013); p.rotation.set(Math.sin(a) * 0, 0, 0); p.lookAt(0, 0, LT - 0.013); raiz.add(p); }
  const celula = torno([[0, 0], [RT + 0.004, 0], [RT + 0.006, 0.004], [RT + 0.006, 0.055], [RT - 0.002, 0.058], [0, 0.058]], M.tinta, 96); raiz.add(celula);
  for (let i = 0; i < 3; i++) { const a = i * 2 * Math.PI / 3 + Math.PI / 2; const par = new THREE.Group(); par.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0);
    const k1 = torno([[0, 0], [0.007, 0], [0.008, 0.003], [0.008, 0.011], [0.005, 0.013], [0, 0.013]], M.tinta, 24), k2 = k1.clone(); k1.rotation.x = Math.PI; k2.rotation.x = Math.PI; k2.position.x = 0.021; k1.position.x = -0.0; par.add(k1); raiz.add(par); void k2; }
  const centroCelula = cil(0.012, 0.012, 0.004, M.fosco, 24); centroCelula.position.z = -0.003; raiz.add(centroCelula);
  // aranha e espelho secundário perto da boca
  const zSec = LT - 0.085;
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, v = caixa(0.0012, RT - 0.018, 0.0035, M.fosco, 0.0003); v.position.set(Math.cos(a) * (RT / 2 + 0.006), Math.sin(a) * (RT / 2 + 0.006), zSec); v.rotation.z = a - Math.PI / 2; v.rotation.x = 0; raiz.add(v); }
  const suporteSec = cil(0.013, 0.013, 0.03, M.fosco, 24); suporteSec.position.z = zSec - 0.015; raiz.add(suporteSec);
  const sec = malha(new THREE.CylinderGeometry(0.0235, 0.0235, 0.003, 48), M.espelho, false); sec.scale.set(1, 1, 1.42); sec.rotation.set(0, 0, 0);
  const secG = new THREE.Group(); secG.position.set(0, 0, zSec - 0.006); secG.rotation.set(Math.PI / 2, 0, 0); secG.rotation.x = Math.PI / 2; sec.rotation.x = 0; secG.add(sec); secG.rotation.set(0, 0, 0); sec.rotation.set(Math.PI / 4, 0, 0); sec.rotation.order = "XYZ"; raiz.add(secG);
  // anéis do tubo, barra de encaixe e sela
  const aneis = [0.32, 0.50].map(z => { const g = new THREE.Group(); g.position.z = z;
    g.add(anel(RT + 0.012, RT + 0.0005, 0.03, M.tinta, 96));
    const orelha = caixa(0.028, 0.014, 0.034, M.tinta, 0.003); orelha.position.set(RT + 0.014, 0, 0); g.add(orelha);
    const parafuso = cil(0.004, 0.004, 0.026, M.inox, 12); parafuso.rotation.x = Math.PI / 2; parafuso.position.set(RT + 0.014, -0.013, 0); g.add(parafuso);
    const botao = torno([[0, 0], [0.008, 0], [0.009, 0.003], [0.009, 0.009], [0, 0.009]], M.vermelhoPlastico, 24); botao.rotation.x = Math.PI / 2; botao.position.set(RT + 0.014, 0.014, 0); g.add(botao);
    raiz.add(g); return g; }); void aneis;
  const barra = caixa(0.048, 0.012, 0.40, M.tinta, 0.003); barra.position.set(0, -(RT + 0.013), 0.40); raiz.add(barra);
  const sela = caixa(0.075, 0.034, 0.12, M.tinta, 0.006); sela.position.set(0, -(RT + 0.013 + 0.023), ZC); raiz.add(sela);
  for (const s of [-1, 1]) { const p = cil(0.006, 0.006, 0.03, M.inox, 16); p.rotation.y = Math.PI / 2; p.position.set(s * 0.0375 - (s > 0 ? 0 : 0.0), -(RT + 0.04), ZC + 0.03); p.position.x = s > 0 ? 0.037 : -0.067; raiz.add(p); }
  // focalizador (lado +X) e câmera
  const zFoc = LT - 0.15;
  const basFoc = caixa(0.07, 0.014, 0.07, M.tinta, 0.004); basFoc.position.set(RT + 0.007, 0, zFoc); basFoc.rotation.set(0, 0, Math.PI / 2); raiz.add(basFoc);
  const corpoFoc = cil(0.027, 0.027, 0.05, M.tinta, 48); corpoFoc.rotation.y = Math.PI / 2; corpoFoc.position.set(RT + 0.012, 0, zFoc); raiz.add(corpoFoc);
  const tuboFoc = cil(0.0165, 0.0165, 0.05, M.alu, 48); tuboFoc.rotation.y = Math.PI / 2; tuboFoc.position.set(RT + 0.060, 0, zFoc); raiz.add(tuboFoc);
  const botoesFoc = (s: number) => { const g = torno([[0, 0], [0.012, 0], [0.013, 0.003], [0.013, 0.012], [0.01, 0.014], [0, 0.014]], M.tinta, 32); g.rotation.x = s * Math.PI / 2; g.position.set(RT + 0.036, s * 0.03, zFoc); return g; };
  raiz.add(botoesFoc(1), botoesFoc(-1));
  const parafusoFoc = cil(0.003, 0.003, 0.02, M.inox, 12); parafusoFoc.position.set(RT + 0.036, 0, zFoc + 0.027); parafusoFoc.rotation.x = Math.PI / 2; raiz.add(parafusoFoc);
  const adaptador = cil(0.027, 0.027, 0.018, M.tinta, 40); adaptador.rotation.y = Math.PI / 2; adaptador.position.set(RT + 0.105, 0, zFoc); raiz.add(adaptador);
  const cameraFoto = (() => { const g = new THREE.Group(); const corpo = caixa(0.075, 0.13, 0.095, M.corpoCamera, 0.012); corpo.position.set(0.0375, 0, 0); g.add(corpo);
    const visor = caixa(0.03, 0.038, 0.02, M.corpoCamera, 0.006); visor.position.set(0.04, 0.0, 0.055); g.add(visor);
    const telaCam = caixa(0.004, 0.085, 0.06, M.tela, 0.001); telaCam.position.set(0.0775, 0, -0.095 / 2 + 0.005); telaCam.rotation.set(0, -0.5, 0); telaCam.position.set(0.09, 0, -0.03); g.add(telaCam);
    return g; })();
  cameraFoto.position.set(RT + 0.114, 0, zFoc); raiz.add(cameraFoto);
  // luneta guia com câmera de anel vermelho (no alto, perto da frente)
  const zGuia = LT - 0.26, yGuia = RT + 0.045;
  const suporteGuia = caixa(0.05, 0.034, 0.06, M.tinta, 0.006); suporteGuia.position.set(0, RT + 0.012, zGuia); raiz.add(suporteGuia);
  const garra = anel(0.021, 0.0155, 0.014, M.tinta, 48); garra.position.set(0, yGuia, zGuia - 0.04); raiz.add(garra);
  const garra2 = anel(0.021, 0.0155, 0.014, M.tinta, 48); garra2.position.set(0, yGuia, zGuia + 0.04); raiz.add(garra2);
  const hasteGuia = caixa(0.012, 0.03, 0.1, M.tinta, 0.003); hasteGuia.position.set(0, RT + 0.026, zGuia); raiz.add(hasteGuia);
  const tuboGuia = cil(0.0155, 0.0155, 0.16, M.tinta, 40); tuboGuia.position.set(0, yGuia, zGuia - 0.09); raiz.add(tuboGuia);
  const lenteGuia = anel(0.0185, 0.0125, 0.012, M.alu, 40); lenteGuia.position.set(0, yGuia, zGuia + 0.062); raiz.add(lenteGuia);
  const vidro = cil(0.0128, 0.0128, 0.001, M.espelho, 32); vidro.position.set(0, yGuia, zGuia + 0.065); raiz.add(vidro);
  const camGuia = cil(0.0175, 0.0175, 0.04, M.tinta, 40); camGuia.position.set(0, yGuia, zGuia - 0.145); raiz.add(camGuia);
  const aneloVerm = cil(0.0182, 0.0182, 0.011, M.vermelho, 40); aneloVerm.position.set(0, yGuia, zGuia - 0.118); raiz.add(aneloVerm);
  /* cabinho da câmera de guiagem: sai do fundo da câmera (que termina em zGuia - 0.165) e cai para baixo, sem ficar solto no ar */
  raiz.add(entre([0, yGuia, zGuia - 0.163], [0, yGuia, zGuia - 0.188], 0.0022, M.fosco, 8));
  raiz.add(entre([0, yGuia, zGuia - 0.188], [0, yGuia - 0.022, zGuia - 0.2], 0.0022, M.fosco, 8));

  // --- altazimutal (se a placa informar) ---
  const azGrupo = new THREE.Group(); cena.add(azGrupo);
  azGrupo.add((() => { const c = cil(0.07, 0.07, 0.04, M.tinta, 48); c.position.z = 0; return c; })());
  const braco = caixa(0.05, 0.04, 0.22, M.tinta, 0.006); braco.position.set(0, 0, 0.13); azGrupo.add(braco);

  /* ---------- cabos dos motores (fios vermelho, azul, verde e preto, como nas fotos) ---------- */
  const fio = (cor: number, dx: number) => ({ cor, dx, malha: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55 })) });
  const fiosAR = [fio(0xc7211f, -0.004), fio(0x1f4fc7, -0.0013), fio(0x1a1a1a, 0.0013), fio(0x2a9d4a, 0.004)];
  const fiosDec = [fio(0xc7211f, -0.004), fio(0x1f4fc7, -0.0013), fio(0x1a1a1a, 0.0013), fio(0x2a9d4a, 0.004)];
  [...fiosAR, ...fiosDec].forEach(f => { f.malha.castShadow = true; cena.add(f.malha); });
  let ultimoCabo = { a: 1e9, b: 1e9, lat: 1e9 };
  const pontoCaixa = new THREE.Vector3(); // onde o cabo chega na caixa

  /* ---------- seta do alinhamento polar ---------- */
  const seta = new THREE.Group(); seta.visible = false; seta.renderOrder = 20; cena.add(seta);
  const matSeta = new THREE.MeshBasicMaterial({ color: 0xffbe3c, depthTest: false, transparent: true, opacity: 0.96 });
  const hastSeta = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 20), matSeta); hastSeta.geometry.rotateX(Math.PI / 2); hastSeta.geometry.translate(0, 0, 0.5);
  const pontaSeta = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.07, 28), matSeta); pontaSeta.geometry.rotateX(Math.PI / 2); pontaSeta.geometry.translate(0, 0, 0.035);
  hastSeta.renderOrder = pontaSeta.renderOrder = 20; seta.add(hastSeta, pontaSeta);
  const trianguloSeta = [hastSeta, pontaSeta].reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3), 0);
  let facesSeta = 0;

  /* ---------- letreiros N S L O no chão ---------- */
  for (const [t, x, y] of [["N", 0, 1.05], ["S", 0, -1.05], ["L", 1.05, 0], ["O", -1.05, 0]] as [string, number, number][]) { const s = rotulo(t); s.position.set(x, y, 0.08); cena.add(s); }

  /* ---------- quadro a quadro ---------- */
  let largura = 0, altura = 0, chave = "", chaveGeometria = "";
  const n3 = (v: number) => v.toFixed(3);
  function render(e: EstadoCena) {
    const W = canvas.clientWidth || 640, H = canvas.clientHeight || 480, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    /* só redesenha se algo mudou (poupa a placa de vídeo com o telescópio parado); a sombra só é refeita quando a montagem se mexe */
    const geometria = [n3(e.lat), n3(e.a), n3(e.b), e.altaz].join("|");
    const k = [W, H, dpr, geometria, n3(e.giro), n3(e.incl), n3(e.zoom || 1), e.noite, e.alvo ? e.alvo.join() : "", e.seta ? e.seta.mover.map(n3).join() + n3(e.seta.total) : ""].join("#");
    if (k === chave) return;
    chave = k;
    if (geometria !== chaveGeometria) { chaveGeometria = geometria; renderer.shadowMap.needsUpdate = true; }
    if (W !== largura || H !== altura) { largura = W; altura = H; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); camera.aspect = W / H; }
    camera.setViewOffset(W, H, W > 980 ? W * 0.03 : 0, 0, W, H); /* o modelo fica um pouco à esquerda, longe do painel da direita */
    canvas.style.filter = e.noite ? "grayscale(1) sepia(1) saturate(7) hue-rotate(-38deg) brightness(0.8) contrast(1.05)" : "";

    const f = e.lat * R, h = f < 0 ? -1 : 1;
    const N: V3 = [0, Math.cos(f), Math.sin(f)], Mv: V3 = [0, -Math.sin(f), Math.cos(f)], O: V3 = [-1, 0, 0];
    const P: V3 = mul(N, h);
    const equ = (t: number): V3 => soma(mul(Mv, Math.cos(t * R)), O, Math.sin(t * R));

    poloGrupo.visible = decGrupo.visible = !e.altaz; azGrupo.visible = e.altaz;
    const fixoCabo = (o: THREE.Object3D) => { o.visible = !e.altaz; };
    [...fiosAR, ...fiosDec].forEach(x => fixoCabo(x.malha));
    let cx: V3;
    if (!e.altaz) {
      const d = equ(e.a), T = soma(mul(P, Math.cos(e.b * R)), equ(e.a + 90), Math.sin(e.b * R));
      const basePolar: V3 = topoCabeca; basePolar[2] = ALT + 0.05;
      base(poloGrupo, O, cruz(P, O), P, [0, 0, ALT + 0.05]);
      const pivo = soma([0, 0, ALT + 0.05], P, 0.215);
      base(decGrupo, d, cruz(P, d), P, pivo);
      const ladoTubo = cruz(d, T); // X local do tubo
      base(tuboGrupo, ladoTubo, d, T, soma(pivo, d, 0.20));
      cx = soma(pivo, P, 0.05);
      /* cabos: do motor de AR (fixo) e do motor de Dec (que gira) até a caixa, com uma folga */
      if (Math.abs(e.a - ultimoCabo.a) > 0.2 || Math.abs(e.b - ultimoCabo.b) > 0.2 || e.lat !== ultimoCabo.lat) {
        ultimoCabo = { a: e.a, b: e.b, lat: e.lat }; cena.updateMatrixWorld(true);
        caixaPlaca.getWorldPosition(pontoCaixa);
        const caixaTopo = pontoCaixa.clone().add(new THREE.Vector3(0, 0, 0.03));
        const da = new THREE.Vector3(); motorAR.getWorldPosition(da); da.add(new THREE.Vector3(0, 0, -0.03));
        const dd = new THREE.Vector3(); motorDec.getWorldPosition(dd);
        const juncao = new THREE.Vector3(0.03, -0.01, ALT - 0.01);
        const monta = (conj: typeof fiosAR, inicio: THREE.Vector3, folga: number) => conj.forEach(fi => {
          const p0 = inicio.clone().add(new THREE.Vector3(fi.dx, 0, 0)), pf = caixaTopo.clone().add(new THREE.Vector3(fi.dx * 2, 0.01, 0));
          const m1 = p0.clone().lerp(juncao, 0.5).add(new THREE.Vector3(folga, 0, -0.05));
          const m2 = juncao.clone().add(new THREE.Vector3(fi.dx, 0, -0.02));
          const m3 = juncao.clone().lerp(pf, 0.55).add(new THREE.Vector3(0.0, 0.02, -0.12));
          fi.malha.geometry.dispose();
          fi.malha.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, m1, m2, m3, pf]), 36, 0.0017, 6, false);
        });
        monta(fiosAR, da, 0.02); monta(fiosDec, dd, -0.03);
      }
    } else {
      const z = e.a * R, hh = e.b * R;
      const T: V3 = [Math.cos(hh) * Math.sin(z), Math.cos(hh) * Math.cos(z), Math.sin(hh)], d: V3 = [Math.cos(z), -Math.sin(z), 0];
      azGrupo.position.set(0, 0, ALT + 0.05); azGrupo.rotation.z = -z;
      base(tuboGrupo, cruz(mul(d, -1), T), mul(d, -1), T, [0 + d[0] * 0.2, d[1] * 0.2, ALT + 0.05 + 0.24]);
      cx = [0, 0, ALT + 0.3];
    }

    /* seta do alinhamento (só no modo equatorial) */
    if (e.seta && !e.altaz && Math.hypot(...e.seta.mover) > 0) {
      const m = e.seta.mover, L = 0.32 + Math.min(0.35, e.seta.total * 0.25), cor = e.seta.total < 0.05 ? 0x50dc8c : e.seta.total < 0.25 ? 0xffbe3c : 0xff5a46;
      matSeta.color.setHex(cor); seta.visible = true;
      seta.position.set(...soma([0, 0, ALT + 0.05], P, 0.30));
      seta.quaternion.setFromUnitVectors(ZZ, v3(m).normalize());
      hastSeta.scale.set(1, 1, L - 0.07); pontaSeta.position.z = L - 0.07;
      facesSeta = trianguloSeta;
    } else { seta.visible = false; facesSeta = 0; }

    /* câmera orbitando: mesma convenção de antes (giro em torno do vertical, incl = elevação) */
    const alvoCam = e.alvo ? v3(e.alvo) : new THREE.Vector3(0, 0, 0.74), dist = 3.4 / (e.zoom || 1);
    const frente = new THREE.Vector3(Math.cos(e.incl) * Math.sin(e.giro), Math.cos(e.incl) * Math.cos(e.giro), Math.sin(e.incl));
    camera.position.copy(alvoCam).addScaledVector(frente, dist); camera.lookAt(alvoCam); void cx;
    renderer.render(cena, camera);
  }
  let ultimo: EstadoCena | null = null;
  const renderLembrando = (e: EstadoCena) => { ultimo = e; render(e); };
  /** quantos pixels do quadro atual têm algo desenhado (lido da placa de vídeo logo depois de desenhar; usado nos testes) */
  function pixelsDesenhados() {
    if (!ultimo) return 0;
    chave = ""; render(ultimo);
    const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let n = 0; for (let i = 3; i < buf.length; i += 4) if (buf[i] > 0) n++;
    return n;
  }
  return { render: renderLembrando, facesSeta: () => facesSeta, pixelsDesenhados };
}
