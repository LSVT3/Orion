// Telescópio em 3D realista (WebGL com three.js): refletor newtoniano com tubo de fibra de carbono numa montagem EQ3
// com motores de passo, tripé de alumínio, caixa OnStepX, buscadora e luneta guia, como nas fotos do usuário. Tudo offline, dentro do tela.html.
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
/** frente da caixa da placa: plástico impresso, grade em colmeia (com os fios atrás) e o nome em relevo. u = comprimento (para baixo), v = largura */
function texturaCaixa() {
  return canvasTex(540, 400, c => {
    c.translate(0, 400); c.rotate(-Math.PI / 2); /* desenha "em pé": 400 de largura por 540 de altura */
    c.fillStyle = "#4a4b4f"; c.fillRect(0, 0, 400, 540);
    for (let i = 0; i < 5200; i++) { c.fillStyle = i % 2 ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.16)"; c.fillRect((i * 137.5) % 400, (i * 71.3) % 540, 2, 2); } /* granulado da impressão */
    c.save(); c.beginPath(); c.arc(148, 250, 100, 0, 7); c.clip();
    c.fillStyle = "#0c0d0f"; c.fillRect(40, 140, 220, 220);
    [["#c7211f", 190], ["#1f4fc7", 245], ["#2a9d4a", 300]].forEach(([cor, y]) => { c.strokeStyle = cor as string; c.lineWidth = 7; c.beginPath(); c.moveTo(48, y as number); c.bezierCurveTo(110, (y as number) - 45, 180, (y as number) + 40, 250, (y as number) - 20); c.stroke(); });
    c.strokeStyle = "#515256"; c.lineWidth = 7; /* colmeia */
    for (let l = -4; l <= 4; l++) for (let k = -4; k <= 4; k++) {
      const x = 148 + k * 36 + (l % 2 ? 18 : 0), y = 250 + l * 31;
      c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; c.lineTo(x + 20 * Math.cos(a), y + 20 * Math.sin(a)); } c.closePath(); c.stroke();
    }
    c.restore();
    c.save(); c.translate(345, 290); c.rotate(Math.PI / 2); c.textAlign = "center"; c.textBaseline = "middle"; c.font = "bold 66px Georgia, serif";
    c.fillStyle = "#2c2d30"; c.fillText("OnStepX", 2, 2); c.fillStyle = "#77787d"; c.fillText("OnStepX", 0, 0); c.restore();
  });
}
/** adesivo "X STARLINK" do tubo. u = em volta do tubo, v = ao longo dele (o texto corre da boca para o fundo) */
function texturaAdesivo() {
  return canvasTex(256, 512, c => {
    c.translate(256, 0); c.rotate(Math.PI / 2); /* desenha deitado: 512 de largura por 256 de altura */
    c.fillStyle = "#e9ebee";
    const forma = (p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
    forma([150, 20, 215, 20, 345, 160, 280, 160]);                     /* perna do X que desce */
    forma([150, 160, 185, 160, 255, 92, 232, 72]);                     /* perna de baixo, à esquerda */
    c.beginPath(); c.moveTo(250, 82); c.quadraticCurveTo(350, 8, 500, 6); c.quadraticCurveTo(360, 36, 276, 108); c.closePath(); c.fill(); /* arco */
    c.fillRect(60, 172, 392, 70);
    c.fillStyle = "#111214"; c.font = "bold 52px Segoe UI, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    "STARLINK".split("").forEach((l, i) => c.fillText(l, 92 + i * 47, 208));
  });
}
function texturaSvbony() {
  return canvasTex(256, 64, c => { c.fillStyle = "#141518"; c.fillRect(0, 0, 256, 64); c.fillStyle = "#e6e8ea"; c.font = "bold 46px Segoe UI, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SVBONY", 128, 34); });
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
    impresso: new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.66, metalness: 0.12 }),
    frenteCaixa: new THREE.MeshStandardMaterial({ map: texturaCaixa(), roughness: 0.6, metalness: 0.15 }),
    adesivo: new THREE.MeshStandardMaterial({ map: texturaAdesivo(), transparent: true, roughness: 0.45, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }),
    svbony: new THREE.MeshStandardMaterial({ map: texturaSvbony(), roughness: 0.55, metalness: 0.2 }),
    lente: new THREE.MeshPhysicalMaterial({ color: 0x14202c, metalness: 0.6, roughness: 0.06, clearcoat: 1 }),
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

  /* ================= CAIXA DA PLACA (OnStepX) E FONTE ================= */
  const caixaPlaca = caixa(0.135, 0.10, 0.045, M.impresso, 0.007);
  const frenteCaixa = malha(new THREE.PlaneGeometry(0.129, 0.094), M.frenteCaixa); frenteCaixa.position.z = 0.0228; caixaPlaca.add(frenteCaixa);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { /* 4 parafusos nos cantos */
    const p = cil(0.0042, 0.0042, 0.0025, M.inox, 20); p.position.set(sx * 0.058, sy * 0.0405, 0.0228); caixaPlaca.add(p);
    const sextavado = cil(0.0018, 0.0018, 0.0006, M.fosco, 6); sextavado.position.set(sx * 0.058, sy * 0.0405, 0.0252); caixaPlaca.add(sextavado);
  }
  {
    /* presa na face de fora da perna do norte, logo abaixo da cabeça, em pé */
    const i = 0, t = pernaTopo[i], p = pernaPe[i], f = 0.17;
    const pos = new THREE.Vector3(t[0] + (p[0] - t[0]) * f, t[1] + (p[1] - t[1]) * f, t[2] + (p[2] - t[2]) * f);
    const dir = new THREE.Vector3(p[0] - t[0], p[1] - t[1], p[2] - t[2]).normalize();
    const lado = new THREE.Vector3(-dirPernas[i][1], dirPernas[i][0], 0), cima = new THREE.Vector3().crossVectors(dir, lado).normalize(); // mesma base da perna
    caixaPlaca.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, lado, cima)); // X (comprimento) ao longo da perna, Z (espessura) para fora
    caixaPlaca.position.copy(pos).addScaledVector(cima, 0.0135 + 0.0225 + 0.001);
    mundo.add(caixaPlaca);
    /* cabo USB saindo por baixo e o conduíte preto descendo até a bandeja */
    cena.updateMatrixWorld(true);
    const local = (x: number, y: number, z: number) => caixaPlaca.localToWorld(new THREE.Vector3(x, y, z));
    const cabo = (pontos: THREE.Vector3[], raio: number, m: THREE.Material) => mundo.add(malha(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pontos), 48, raio, 10, false), m));
    const plugue = caixa(0.022, 0.014, 0.01, M.fosco, 0.003); plugue.position.set(0.078, -0.012, 0); caixaPlaca.add(plugue);
    cabo([local(0.088, -0.012, 0), local(0.15, -0.012, 0.004), local(0.3, -0.03, 0.01), new THREE.Vector3(0.16, 0.34, 0.012), new THREE.Vector3(0.36, 0.42, 0.006)], 0.0028, M.borracha);
    cabo([local(0.066, 0.028, -0.008), local(0.12, 0.07, -0.01), local(0.2, 0.075, -0.03), new THREE.Vector3(-0.1, 0.14, 0.45), new THREE.Vector3(-0.04, 0.06, 0.40)], 0.0065, M.borracha);
  }
  const fonte = caixa(0.092, 0.046, 0.03, M.fosco, 0.007);
  const ledFonte = malha(new THREE.SphereGeometry(0.0022, 10, 10), M.led, false); ledFonte.position.set(0.035, 0.0, 0.0155); fonte.add(ledFonte);
  fonte.position.set(pernaPe[1][0] * 0.55 + 0.08, pernaPe[1][1] * 0.55 - 0.05, 0.0155); fonte.rotation.set(0, 0, 0.7); mundo.add(fonte);

  /* ================= MONTAGEM EQ3 (partes fixas) ================= */
  const topoCabeca: V3 = [0, 0, ALT];
  const base0 = cil(0.064, 0.064, 0.048, M.tinta, 64); base0.position.set(0, 0, ALT); mundo.add(base0);              // base azimutal
  const aneloBase = cil(0.068, 0.068, 0.006, M.alu, 64); aneloBase.position.set(0, 0, ALT + 0.046); mundo.add(aneloBase);
  const botaoAz = (lado: number) => { const k = torno([[0, 0], [0.013, 0], [0.016, 0.004], [0.016, 0.014], [0.011, 0.02], [0, 0.02]], M.tinta, 32);
    const h = cil(0.004, 0.004, 0.034, M.inox, 12); k.position.z = 0.034; const g = new THREE.Group(); g.add(h, k); g.rotation.y = Math.PI / 2 * lado; return g; };
  const bA = botaoAz(1); bA.position.set(0.062, 0, ALT + 0.024); mundo.add(bA);
  const bB = botaoAz(-1); bB.position.set(-0.062, 0, ALT + 0.024); mundo.add(bB);

  /* ajuste de latitude: fuso roscado com botão preto atrás da cabeça */
  mundo.add(entre([0, 0.05, ALT + 0.035], [0, 0.115, ALT + 0.035], 0.004, M.inox, 12));
  mundo.add(entre([0, 0.108, ALT + 0.035], [0, 0.128, ALT + 0.035], 0.018, M.tinta, 8));

  /* ================= PARTES QUE MEXEM ================= */
  /* ---------- peças pequenas repetidas ---------- */
  /** botão serrilhado (eixo +Z, de 0 a h) */
  const serrilhado = (r: number, h: number, m: THREE.Material) => { // uma peça só: contorno dentado extrudado
    const s = new THREE.Shape(), n = 26;
    for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, rr = i % 2 ? r : r * 1.09; if (i) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.moveTo(rr, 0); }
    return malha(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }), m);
  };
  /** manípulo vermelho em cruz, com parafuso sextavado (eixo +Z) */
  const cruzeta = () => {
    const g = new THREE.Group(), haste = cil(0.006, 0.006, 0.012, M.inox, 16); g.add(haste);
    for (const a of [Math.PI / 4, -Math.PI / 4]) { const b = caixa(0.044, 0.0105, 0.009, M.vermelho, 0.004); b.position.z = 0.0155; b.rotation.z = a; g.add(b); }
    const cubo0 = cil(0.0095, 0.0095, 0.011, M.vermelho, 32); cubo0.position.z = 0.0105; g.add(cubo0);
    const cabeca = cil(0.0058, 0.0058, 0.004, M.inox, 24); cabeca.position.z = 0.0205; g.add(cabeca);
    const furo = cil(0.0028, 0.0028, 0.0008, M.fosco, 6); furo.position.z = 0.0244; g.add(furo);
    return g;
  };
  const em = <T extends THREE.Object3D>(pai: THREE.Object3D, o: T, x: number, y: number, z: number): T => { o.position.set(x, y, z); pai.add(o); return o; };
  /** gira uma peça de eixo +Z para apontar em outro eixo local */
  const apontar = <T extends THREE.Object3D>(o: T, eixo: "x" | "-x" | "y" | "-y"): T => {
    if (eixo === "x") o.rotation.y = Math.PI / 2; else if (eixo === "-x") o.rotation.y = -Math.PI / 2;
    else if (eixo === "y") o.rotation.x = -Math.PI / 2; else o.rotation.x = Math.PI / 2;
    return o;
  };

  // --- equatorial ---
  const poloGrupo = new THREE.Group(); cena.add(poloGrupo);   // eixo polar: Z local = direção do polo; no hemisfério sul, +Y aponta para baixo
  em(poloGrupo, cil(0.043, 0.043, 0.20, M.tinta, 64), 0, 0, 0);
  em(poloGrupo, torno([[0, 0], [0.043, 0], [0.043, 0.012], [0.032, 0.02], [0, 0.02]], M.tinta, 64), 0, 0, 0.20);
  em(poloGrupo, caixa(0.09, 0.085, 0.07, M.tinta, 0.01), 0, 0, 0.02);
  em(poloGrupo, cil(0.049, 0.049, 0.02, M.graduacao, 72), 0, 0, 0.135);
  em(poloGrupo, cil(0.047, 0.047, 0.012, M.tinta, 72), 0, 0, 0.155);
  em(poloGrupo, apontar(cruzeta(), "-x"), -0.04, -0.004, 0.11);
  /* redutor do eixo de AR: chapa, polia grande no eixo, correia e o motor NEMA17 com a polia pequena */
  em(poloGrupo, caixa(0.005, 0.11, 0.05, M.fosco, 0.002), -0.047, 0.062, 0.065);
  em(poloGrupo, apontar(cil(0.031, 0.031, 0.004, M.alu, 48), "-x"), -0.052, 0.035, 0.065);
  em(poloGrupo, apontar(cil(0.027, 0.027, 0.01, M.borracha, 48), "-x"), -0.056, 0.035, 0.065);
  em(poloGrupo, apontar(cil(0.031, 0.031, 0.004, M.alu, 48), "-x"), -0.066, 0.035, 0.065);
  em(poloGrupo, apontar(cil(0.004, 0.004, 0.004, M.fosco, 12), "-x"), -0.07, 0.035, 0.065);
  em(poloGrupo, apontar(serrilhado(0.0105, 0.018, M.aluEscuro), "-x"), -0.052, 0.103, 0.065);
  for (const s of [-1, 1]) { const c0 = em(poloGrupo, caixa(0.008, 0.072, 0.0025, M.borracha, 0.001), -0.061, 0.069, 0.065 + s * 0.0185); c0.rotation.x = -s * 0.235; }
  const motorAR = em(poloGrupo, caixa(0.04, 0.043, 0.043, M.motor, 0.002), -0.024, 0.103, 0.065);
  em(poloGrupo, caixa(0.006, 0.044, 0.044, M.alu, 0.002), -0.001, 0.103, 0.065);

  const decGrupo = new THREE.Group(); cena.add(decGrupo);     // X local = eixo de Dec (para o tubo), Z local = eixo polar
  em(decGrupo, apontar(cil(0.03, 0.03, 0.075, M.tinta, 48), "x"), -0.09, 0, 0);
  em(decGrupo, apontar(cil(0.022, 0.03, 0.012, M.tinta, 48), "x"), -0.102, 0, 0);
  em(decGrupo, apontar(cil(0.039, 0.039, 0.058, M.tinta, 64), "x"), -0.018, 0, 0);
  em(decGrupo, apontar(cil(0.038, 0.038, 0.012, M.graduacao, 72), "x"), 0.04, 0, 0);
  em(decGrupo, apontar(cil(0.037, 0.037, 0.038, M.tinta, 64), "x"), 0.052, 0, 0);
  em(decGrupo, apontar(cil(0.046, 0.046, 0.012, M.tinta, 64), "x"), 0.09, 0, 0);
  em(decGrupo, apontar(cruzeta(), "-y"), 0.065, -0.034, 0);
  em(decGrupo, cil(0.006, 0.006, 0.025, M.inox, 16), 0.052, 0, 0.034); // eixo da roldana
  em(decGrupo, cil(0.026, 0.026, 0.007, M.inox, 40), 0.052, 0, 0.056);
  em(decGrupo, cil(0.022, 0.022, 0.004, M.borracha, 40), 0.052, 0, 0.063);
  em(decGrupo, cil(0.026, 0.026, 0.005, M.inox, 40), 0.052, 0, 0.067);
  em(decGrupo, cil(0.003, 0.003, 0.03, M.inox, 12), 0.05, 0, -0.064);
  const motorDec = em(decGrupo, caixa(0.043, 0.043, 0.04, M.motor, 0.002), -0.01, 0.062, 0.0);
  em(decGrupo, caixa(0.044, 0.006, 0.044, M.alu, 0.002), -0.01, 0.087, 0);
  /* contrapeso: haste de inox, peso preto e batente */
  em(decGrupo, apontar(cil(0.0085, 0.0085, 0.375, M.inox, 24), "-x"), -0.10, 0, 0);
  em(decGrupo, apontar(torno([[0.012, 0], [0.05, 0], [0.054, 0.004], [0.054, 0.07], [0.05, 0.074], [0.012, 0.074]], M.tinta, 72), "-x"), -0.31, 0, 0);
  em(decGrupo, cil(0.0035, 0.0035, 0.03, M.inox, 12), -0.345, 0, 0.052);
  em(decGrupo, serrilhado(0.008, 0.008, M.tinta), -0.345, 0, 0.08);
  em(decGrupo, apontar(cil(0.012, 0.012, 0.012, M.tinta, 24), "-x"), -0.475, 0, 0);

  // --- tubo (newtoniano 130/900) ---
  /* coordenadas do tubo: Z = para a boca, X = lado do focalizador, Y = lado oposto à montagem. Tudo foi posto conforme as fotos */
  const RT = 0.0725, LT = 0.90, ZC = 0.40;              // raio externo, comprimento e ponto de equilíbrio (z local do tubo)
  const tuboGrupo = new THREE.Group(); cena.add(tuboGrupo); // origem no ponto de apoio
  const raiz = new THREE.Group(); raiz.position.z = -ZC; tuboGrupo.add(raiz);
  /** grupo preso na parede do tubo no ângulo dado (graus a partir de +X): x local = para fora, y = tangente, z = ao longo do tubo */
  const naParede = (graus: number, z = 0) => { const g = new THREE.Group(); g.rotation.z = graus * R; g.position.z = z; raiz.add(g); return g; };
  /** pedaço de anel (entre dois ângulos, em graus), para as travessas da braçadeira */
  const setor = (r0: number, r1: number, a0: number, a1: number, comp: number, m: THREE.Material) => {
    const s = new THREE.Shape(); s.absarc(0, 0, r1, a0 * R, a1 * R, false); s.absarc(0, 0, r0, a1 * R, a0 * R, true); s.closePath();
    return malha(new THREE.ExtrudeGeometry(s, { depth: comp, bevelEnabled: false, curveSegments: 24 }), m);
  };
  raiz.add(cil(RT, RT, LT, M.carbono, 128, true));
  raiz.add(cil(RT - 0.002, RT - 0.002, LT, M.interior, 96, true));
  em(raiz, anel(RT + 0.005, RT - 0.004, 0.022, M.impresso, 96), 0, 0, LT - 0.02);          // aro da boca (aberta, sem tampa)
  em(raiz, malha(new THREE.TorusGeometry(RT + 0.0005, 0.0045, 16, 128), M.impresso), 0, 0, LT + 0.002);
  em(raiz, torno([[0, 0], [RT + 0.004, 0], [RT + 0.006, 0.004], [RT + 0.006, 0.055], [RT - 0.002, 0.058], [0, 0.058]], M.tinta, 96), 0, 0, 0); // célula do fundo
  for (let i = 0; i < 3; i++) { const a = i * 2 * Math.PI / 3 + Math.PI / 2; em(raiz, serrilhado(0.008, 0.011, M.tinta), Math.cos(a) * 0.05, Math.sin(a) * 0.05, -0.011); } // parafusos de colimação do primário
  em(raiz, malha(new THREE.CircleGeometry(RT - 0.009, 64), M.espelho, false), 0, 0, 0.0595); // espelho primário
  /* aranha de 3 hastes, cubo com os parafusos de colimação e o secundário a 45° virado para o focalizador */
  const zFoc = LT - 0.11, zCubo = zFoc + 0.022;
  for (const g of [93, 213, 333]) {
    const a = g * R, fim: V3 = [Math.cos(a) * (RT - 0.003), Math.sin(a) * (RT - 0.003), zCubo];
    raiz.add(entre([Math.cos(a) * 0.012, Math.sin(a) * 0.012, zCubo], fim, 0.0016, M.fosco, 10));
    em(naParede(g, zCubo), caixa(0.006, 0.016, 0.012, M.fosco, 0.002), RT - 0.005, 0, 0);
  }
  em(raiz, cil(0.017, 0.017, 0.016, M.tinta, 40), 0, 0, zCubo - 0.006);
  for (let i = 0; i < 4; i++) { const a = i * 2 * Math.PI / 3 + Math.PI / 6, r = i === 3 ? 0 : 0.0095; em(raiz, cil(0.0028, 0.0028, 0.0022, M.aluEscuro, 16), Math.cos(a) * r, Math.sin(a) * r, zCubo + 0.01); }
  em(raiz, cil(0.016, 0.016, 0.02, M.fosco, 32), 0, 0, zFoc - 0.006);
  const sec = em(raiz, malha(new THREE.CircleGeometry(0.019, 48), M.espelho, false), 0.004, 0, zFoc - 0.008);
  sec.quaternion.setFromUnitVectors(ZZ, new THREE.Vector3(1, 0, -1).normalize()); sec.scale.x = 1.41;

  /* braçadeira única: dois aros ligados por travessas (ficam as janelas mostrando o carbono), com trava e a base redonda na montagem */
  for (const z of [ZC - 0.062, ZC + 0.038]) em(raiz, anel(RT + 0.012, RT + 0.0005, 0.024, M.tinta, 96), 0, 0, z);
  for (const [a0, a1] of [[-17, 17], [80, 100], [163, 197], [244, 296]]) em(raiz, setor(RT + 0.0005, RT + 0.0105, a0, a1, 0.076, M.tinta), 0, 0, ZC - 0.038);
  const trava = naParede(0, ZC);
  for (const s of [-1, 1]) em(trava, caixa(0.012, 0.008, 0.05, M.tinta, 0.002), RT + 0.015, s * 0.006, 0);
  em(trava, apontar(cil(0.0035, 0.0035, 0.018, M.inox, 12), "y"), RT + 0.018, -0.006, 0);
  em(trava, caixa(0.008, 0.012, 0.028, M.fosco, 0.003), RT + 0.025, 0.012, 0);
  em(trava, apontar(cil(0.0042, 0.0042, 0.004, M.inox, 16), "x"), RT + 0.012, -0.022, 0);
  em(naParede(270, ZC), apontar(cil(0.046, 0.046, 0.018, M.tinta, 64), "x"), RT + 0.008, 0, 0);
  for (const s of [-1, 1]) em(naParede(270, ZC), apontar(cil(0.006, 0.006, 0.006, M.inox, 6), "x"), RT + 0.024, s * 0.028, 0);

  /* adesivo no lado do focalizador, entre a braçadeira e a boca */
  {
    const larg = 66 * R, comp = 0.17, g = new THREE.CylinderGeometry(RT + 0.0006, RT + 0.0006, comp, 48, 1, true, (12 * R + Math.PI / 2) - larg / 2, larg);
    g.rotateX(Math.PI / 2); em(raiz, malha(g, M.adesivo, false), 0, 0, 0.62);
  }

  /* focalizador impresso em 3D (sem câmera presa, como nas fotos) */
  const foc = naParede(0, zFoc);
  em(foc, caixa(0.012, 0.064, 0.07, M.impresso, 0.003), RT + 0.004, 0, 0);
  em(foc, caixa(0.032, 0.058, 0.046, M.impresso, 0.008), RT + 0.025, 0, 0);
  for (const s of [-1, 1]) { em(foc, cil(0.0055, 0.0055, 0.003, M.aluEscuro, 24), RT + 0.027, s * 0.015, 0.023); em(foc, caixa(0.0012, 0.008, 0.0008, M.fosco, 0.0002), RT + 0.027, s * 0.015, 0.0263); }
  em(foc, apontar(cil(0.024, 0.024, 0.044, M.impresso, 48), "x"), RT + 0.038, 0, 0);
  em(foc, apontar(anel(0.027, 0.0195, 0.009, M.impresso, 48), "x"), RT + 0.078, 0, 0);
  em(foc, apontar(cil(0.0195, 0.0195, 0.001, M.borracha, 40), "x"), RT + 0.0825, 0, 0);
  for (const s of [-1, 1]) em(foc, caixa(0.032, 0.003, 0.007, M.alu, 0.001), RT + 0.058, 0.0238, s * 0.009); // trilhos de alumínio
  em(foc, serrilhado(0.0065, 0.006, M.aluEscuro), RT + 0.065, 0, 0.0235);
  em(foc, cil(0.006, 0.006, 0.014, M.fosco, 16), RT + 0.04, -0.031, 0.012);
  em(foc, serrilhado(0.0175, 0.016, M.impresso), RT + 0.04, -0.031, 0.024);
  em(foc, apontar(cil(0.021, 0.021, 0.03, M.impresso, 40, true), "-x"), RT + 0.001, 0, 0); // tubo que entra no telescópio

  /* parafuso prateado no alto, perto da boca */
  em(naParede(108, LT - 0.055), apontar(serrilhado(0.0085, 0.007, M.inox), "x"), RT, 0, 0);

  /* buscadora: pé com dois parafusos, haste, anel com 3 parafusos pretos e o tubo com a lente na frente e a ocular atrás */
  const zBusca = LT - 0.11, RB = 0.135, busca = naParede(63, zBusca);
  em(busca, caixa(0.009, 0.034, 0.062, M.tinta, 0.003), RT + 0.003, 0, 0);
  for (const s of [-1, 1]) em(busca, apontar(serrilhado(0.0055, 0.006, M.fosco), "x"), RT + 0.007, 0.009, s * 0.02);
  em(busca, caixa(RB - RT - 0.026, 0.014, 0.034, M.tinta, 0.004), (RT + RB - 0.022) / 2, 0, 0);
  em(busca, anel(0.026, 0.0185, 0.022, M.tinta, 48), RB, 0, -0.011);
  for (const g of [0, 120, 240]) { const p = em(busca, new THREE.Group(), RB, 0, 0); p.rotation.z = g * R; em(p, apontar(cil(0.0022, 0.0022, 0.012, M.inox, 10), "x"), 0.022, 0, 0); em(p, apontar(serrilhado(0.0055, 0.006, M.fosco), "x"), 0.032, 0, 0); }
  em(busca, cil(0.0182, 0.0182, 0.11, M.tinta, 48), RB, 0, -0.062);
  em(busca, anel(0.022, 0.0182, 0.045, M.tinta, 48), RB, 0, 0.045);
  em(busca, cil(0.018, 0.018, 0.001, M.lente, 40), RB, 0, 0.07);
  em(busca, cil(0.0145, 0.0145, 0.028, M.tinta, 40), RB, 0, -0.09);
  em(busca, cil(0.0165, 0.0165, 0.016, M.tinta, 40), RB, 0, -0.106);
  em(busca, anel(0.018, 0.009, 0.007, M.borracha, 40), RB, 0, -0.113);

  /* luneta guia SVBONY: sapata, braço com o nome, abraçadeira com parafusos prateados, anel de foco vermelho e sem tampa nem câmera */
  const zGuia = LT - 0.11, RG = 0.13, guia = naParede(122, zGuia);
  em(guia, caixa(0.011, 0.038, 0.05, M.fosco, 0.002), RT + 0.004, 0, 0);
  for (const s of [-1, 1]) em(guia, apontar(serrilhado(0.0048, 0.009, M.inox), "x"), RT + 0.01, 0.012, s * 0.014);
  em(guia, caixa(RG - RT - 0.028, 0.026, 0.02, M.fosco, 0.003), (RT + RG - 0.022) / 2, -0.004, 0);
  for (const s of [-1, 1]) { const nome = em(guia, malha(new THREE.PlaneGeometry(0.03, 0.0075), M.svbony, false), (RT + RG - 0.02) / 2, -0.004, s * 0.0102); nome.rotation.y = s > 0 ? 0 : Math.PI; }
  em(guia, anel(0.0275, 0.0208, 0.022, M.fosco, 48), RG, 0, -0.011);
  for (const [g, comp] of [[40, 0.008], [140, 0.008], [255, 0.022]]) { const p = em(guia, new THREE.Group(), RG, 0, 0); p.rotation.z = g * R; em(p, apontar(cil(0.0028, 0.0028, comp, M.inox, 12), "x"), 0.026, 0, 0); em(p, apontar(serrilhado(0.0058, 0.007, M.inox), "x"), 0.026 + comp, 0, 0); }
  em(guia, cil(0.0207, 0.0207, 0.085, M.fosco, 48), RG, 0, -0.052);
  em(guia, serrilhado(0.0232, 0.018, M.vermelho), RG, 0, 0.02);
  em(guia, cil(0.0218, 0.0218, 0.012, M.fosco, 48), RG, 0, 0.038);
  em(guia, anel(0.0225, 0.0185, 0.038, M.fosco, 48), RG, 0, 0.049);
  em(guia, cil(0.0185, 0.0185, 0.001, M.lente, 40), RG, 0, 0.0505);
  em(guia, cil(0.018, 0.018, 0.016, M.fosco, 40), RG, 0, -0.068);
  em(guia, anel(0.0165, 0.0115, 0.012, M.fosco, 40), RG, 0, -0.08);
  em(guia, cil(0.0115, 0.0115, 0.001, M.borracha, 32), RG, 0, -0.072);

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
        const caixaTopo = pontoCaixa.clone().add(new THREE.Vector3(0, -0.02, 0.066));
        const da = new THREE.Vector3(); motorAR.getWorldPosition(da); da.add(new THREE.Vector3(0, 0, -0.022));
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
