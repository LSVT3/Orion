// Outros telescópios para a cena 3D: um dobsoniano 8" (203/1200) Go-To de tubo aberto, e, escondido, o Hubble.
// Medidas em metros. O dobsoniano usa o tamanho real; o espacial é reduzido para caber na mesma cena.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Modelo = "" | "dobson" | "hubble";
/** um modelo montado: `raiz` entra na cena e `mirar` aponta para o azimute e a altura (graus) */
export type Montado = { raiz: THREE.Group; mirar: (az: number, alt: number) => void };

const R = Math.PI / 180;
type P3 = [number, number, number];

/* ---------- peças básicas ---------- */
const malha = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; return o; };
/** cilindro no eixo +Z, de 0 a comp */
function cil(r0: number, r1: number, comp: number, m: THREE.Material, seg = 64, aberto = false) {
  const g = new THREE.CylinderGeometry(r1, r0, comp, seg, 1, aberto); g.rotateX(Math.PI / 2); g.translate(0, 0, comp / 2); return malha(g, m);
}
const caixa = (x: number, y: number, z: number, m: THREE.Material, raio = 0.004) => malha(new RoundedBoxGeometry(x, y, z, 3, Math.min(raio, x / 2.1, y / 2.1, z / 2.1)), m);
const aro = (r: number, tubo: number, m: THREE.Material) => malha(new THREE.TorusGeometry(r, tubo, 12, 96), m);
function em<T extends THREE.Object3D>(pai: THREE.Object3D, o: T, x = 0, y = 0, z = 0): T { o.position.set(x, y, z); pai.add(o); return o; }
function barra(pai: THREE.Object3D, p: P3, q: P3, raio: number, m: THREE.Material) {
  const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), c = cil(raio, raio, d.length(), m, 20);
  c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()); return em(pai, c, ...p);
}
/** cilindro deitado no eixo X, centrado */
function disco(raio: number, esp: number, m: THREE.Material, seg = 64) {
  const g = new THREE.CylinderGeometry(raio, raio, esp, seg); g.rotateZ(Math.PI / 2); return malha(g, m);
}
function textura(w: number, h: number, desenhar: (c: CanvasRenderingContext2D) => void, cor = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; desenhar(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (cor) t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** sorteio com semente fixa: o desenho sai sempre igual */
function sorteio(n: number) { return () => (n = (n * 16807) % 2147483647) / 2147483647; }

/* ================= DOBSONIANO 8" ================= */
function dobson(): Montado {
  const pintado = new THREE.MeshPhysicalMaterial({ color: 0x14161c, metalness: 0.45, roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const madeira = new THREE.MeshStandardMaterial({ color: 0x17181a, metalness: 0.05, roughness: 0.62 });
  const preto = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.1, roughness: 0.8 });
  const dentro = new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 1, side: THREE.BackSide });
  const cromo = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 1, roughness: 0.18 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xaeb3ba, metalness: 1, roughness: 0.38 });
  const verde = new THREE.MeshStandardMaterial({ color: 0x1f8a5b, roughness: 0.5 });
  const espelho = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.04 });
  const lente = new THREE.MeshPhysicalMaterial({ color: 0x1b2a3a, metalness: 0.6, roughness: 0.06, clearcoat: 1 });
  const led = new THREE.MeshBasicMaterial({ color: 0xff4438 });

  const raiz = new THREE.Group(), giro = new THREE.Group(), tubo = new THREE.Group();
  /* base que fica no chão: disco com três pés */
  for (const g of [90, 210, 330]) em(raiz, cil(0.032, 0.026, 0.028, preto, 32), Math.cos(g * R) * 0.23, Math.sin(g * R) * 0.23, 0);
  em(raiz, cil(0.29, 0.29, 0.028, madeira, 96), 0, 0, 0.028);
  em(raiz, cil(0.255, 0.255, 0.012, alu, 96), 0, 0, 0.056);

  /* caixa que gira em azimute */
  raiz.add(giro);
  em(giro, cil(0.285, 0.285, 0.028, madeira, 96), 0, 0, 0.068);
  const PIV = 0.64, LADO = 0.166;
  for (const s of [-1, 1]) {
    /* lateral: mais larga embaixo, topo arredondado onde o eixo de altura apoia */
    const f = new THREE.Shape();
    f.moveTo(-0.215, 0); f.lineTo(0.215, 0); f.lineTo(0.175, 0.16); f.lineTo(0.082, PIV - 0.1);
    f.quadraticCurveTo(0.075, PIV - 0.02, 0, PIV - 0.015); f.quadraticCurveTo(-0.075, PIV - 0.02, -0.082, PIV - 0.1);
    f.lineTo(-0.175, 0.16); f.closePath();
    const vao = new THREE.Path(); vao.absellipse(0, 0.25, 0.038, 0.095, 0, Math.PI * 2, true, 0); f.holes.push(vao); /* alça para carregar */
    const g = new THREE.ExtrudeGeometry(f, { depth: 0.024, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 32 });
    g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.translate(-0.012, 0, 0);
    em(giro, malha(g, madeira), s * LADO, 0, 0.096);
    /* mancal e o manípulo de tensão */
    em(giro, disco(0.042, 0.012, alu), s * (LADO + 0.018), 0, PIV);
    em(giro, disco(0.032, 0.03, preto, 10), s * (LADO + 0.036), 0, PIV);
    em(giro, disco(0.009, 0.008, cromo, 24), s * (LADO + 0.054), 0, PIV);
  }
  em(giro, caixa(LADO * 2, 0.022, 0.2, madeira, 0.006), 0, 0.17, 0.2);                                /* tábua da frente */
  em(giro, caixa(LADO * 2, 0.022, 0.11, madeira, 0.006), 0, -0.17, 0.155);
  /* motores Go-To, tomada e o controle de mão no suporte */
  em(giro, caixa(0.045, 0.12, 0.085, preto, 0.012), LADO + 0.035, 0.07, 0.17);
  em(giro, disco(0.004, 0.004, led, 16), LADO + 0.059, 0.1, 0.19);
  em(giro, caixa(0.032, 0.066, 0.165, pintado, 0.016), LADO + 0.032, -0.085, 0.36);
  em(giro, caixa(0.004, 0.05, 0.04, verde, 0.002), LADO + 0.05, -0.085, 0.405);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) em(giro, disco(0.0055, 0.006, alu, 16), LADO + 0.05, -0.102 + j * 0.017, 0.365 - i * 0.018);

  /* tubo (eixo z do grupo interno = para a boca; +y = para baixo com o tubo deitado) */
  em(giro, tubo, 0, 0, PIV);
  const t = new THREE.Group(); t.rotation.x = -Math.PI / 2; tubo.add(t);
  const RT = 0.121;
  em(t, cil(RT, RT, 0.4, pintado, 96, true), 0, 0, -0.33);
  em(t, cil(RT - 0.003, RT - 0.003, 0.4, dentro, 96, true), 0, 0, -0.33);
  em(t, cil(RT + 0.006, RT + 0.006, 0.05, preto, 96), 0, 0, -0.38);                                    /* célula do espelho */
  for (const g of [30, 150, 270]) em(t, cil(0.012, 0.012, 0.016, cromo, 24), Math.cos(g * R) * 0.075, Math.sin(g * R) * 0.075, -0.396);
  em(t, malha(new THREE.CircleGeometry(0.102, 64), espelho), 0, 0, -0.327);
  em(t, aro(RT + 0.002, 0.007, preto), 0, 0, -0.33);
  em(t, aro(RT + 0.004, 0.011, preto), 0, 0, 0.072);
  for (const s of [-1, 1]) { /* eixo de altura preso ao tubo */
    em(t, caixa(0.016, 0.085, 0.085, preto, 0.008), s * (RT + 0.008), 0, 0);
    em(t, disco(0.07, 0.018, alu), s * (RT + 0.018), 0, 0);
  }
  /* três hastes cromadas do tubo dobrável */
  for (const g of [88, 208, 328]) {
    const x = Math.cos(g * R) * (RT + 0.012), y = Math.sin(g * R) * (RT + 0.012);
    barra(t, [x, y, 0.02], [x, y, 0.6], 0.0095, cromo);
    em(t, cil(0.016, 0.016, 0.075, preto, 24), x, y, 0.015);
    em(t, cil(0.014, 0.014, 0.04, preto, 24), x, y, 0.565);
  }
  /* parte de cima: anel curto com focalizador, secundário e buscadora */
  em(t, cil(RT + 0.002, RT + 0.002, 0.21, pintado, 96, true), 0, 0, 0.59);
  em(t, cil(RT - 0.002, RT - 0.002, 0.21, dentro, 96, true), 0, 0, 0.59);
  em(t, aro(RT + 0.003, 0.008, preto), 0, 0, 0.59);
  em(t, aro(RT + 0.003, 0.008, preto), 0, 0, 0.8);
  for (const g of [0, 90, 180, 270]) barra(t, [Math.cos(g * R) * 0.02, Math.sin(g * R) * 0.02, 0.72], [Math.cos(g * R) * (RT - 0.004), Math.sin(g * R) * (RT - 0.004), 0.72], 0.0014, preto);
  em(t, cil(0.026, 0.026, 0.05, preto, 32), 0, 0, 0.67);
  const sec = em(t, malha(new THREE.CircleGeometry(0.03, 40), espelho), 0, 0, 0.668); sec.rotation.y = Math.PI * 0.75;
  const foco = new THREE.Group(); foco.rotation.z = -35 * R; foco.position.z = 0.69; t.add(foco); /* focalizador, de lado e um pouco para cima */
  em(foco, caixa(0.022, 0.082, 0.092, preto, 0.008), RT + 0.01, 0, 0);
  em(foco, disco(0.031, 0.045, pintado), RT + 0.042, 0, 0);
  em(foco, disco(0.022, 0.028, cromo), RT + 0.078, 0, 0);
  em(foco, disco(0.026, 0.03, preto), RT + 0.104, 0, 0);
  em(foco, disco(0.022, 0.014, preto), RT + 0.125, 0, 0);
  barra(foco, [RT + 0.035, -0.06, 0], [RT + 0.035, 0.06, 0], 0.006, cromo);
  for (const s of [-1, 1]) { const k = em(foco, cil(0.021, 0.021, 0.02, preto, 20), RT + 0.035, s > 0 ? 0.045 : -0.065, 0); k.rotation.x = -Math.PI / 2; }
  const busca = new THREE.Group(); busca.rotation.z = -100 * R; busca.position.z = 0.7; t.add(busca); /* buscadora 9x50 */
  em(busca, caixa(0.02, 0.035, 0.1, preto, 0.006), RT + 0.008, 0, 0);
  em(busca, caixa(0.05, 0.016, 0.02, preto, 0.004), RT + 0.038, 0, 0);
  em(busca, aro(0.03, 0.005, preto), RT + 0.085, 0, 0);
  em(busca, cil(0.024, 0.024, 0.19, pintado, 48), RT + 0.085, 0, -0.1);
  em(busca, cil(0.03, 0.033, 0.045, pintado, 48), RT + 0.085, 0, 0.09);
  em(busca, cil(0.028, 0.028, 0.002, lente, 48), RT + 0.085, 0, 0.134);
  em(busca, cil(0.016, 0.016, 0.045, preto, 32), RT + 0.085, 0, -0.145);

  return { raiz, mirar: (az, alt) => { giro.rotation.z = -az * R; tubo.rotation.x = alt * R; } };
}

/* ---------- o espacial: flutua no lugar e gira inteiro para onde a montagem aponta ---------- */
function flutuando(corpo: THREE.Group): Montado {
  const raiz = new THREE.Group(); em(raiz, corpo, 0, 0, 0.74);
  return {
    raiz,
    mirar: (az, alt) => { /* z do corpo = direção apontada; y do corpo = o mais "para cima" possível */
      const a = az * R, h = alt * R, z = new THREE.Vector3(Math.cos(h) * Math.sin(a), Math.cos(h) * Math.cos(a), Math.sin(h));
      const x = new THREE.Vector3(-Math.cos(a), Math.sin(a), 0), y = new THREE.Vector3().crossVectors(z, x).normalize();
      x.crossVectors(y, z).normalize();
      corpo.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    },
  };
}

/* ================= HUBBLE (13,2 m → 1,5) ================= */
function hubble(): Montado {
  const amassado = textura(512, 512, c => { /* manta térmica: facetas claras e escuras */
    const s = sorteio(11); c.fillStyle = "#808080"; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) {
      const x = s() * 512, y = s() * 512, g = 70 + s() * 130 | 0; c.fillStyle = `rgba(${g},${g},${g},0.55)`;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + s() * 46 - 23, y + s() * 46 - 23); c.lineTo(x + s() * 46 - 23, y + s() * 46 - 23); c.fill();
    }
  }, false);
  const celulas = textura(128, 384, c => {
    c.fillStyle = "#b98a3c"; c.fillRect(0, 0, 128, 384); c.fillStyle = "#15234f";
    for (let i = 0; i < 6; i++) for (let j = 0; j < 24; j++) c.fillRect(4 + i * 20.3, 3 + j * 15.9, 18, 13.5);
  });
  const manta = new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.9, roughness: 0.38, bumpMap: amassado, bumpScale: 3 });
  const branco = new THREE.MeshStandardMaterial({ color: 0x8f949b, metalness: 0.6, roughness: 0.52, bumpMap: amassado, bumpScale: 1.2 });
  const preto = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 });
  const dentro = new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 1, side: THREE.BackSide });
  const painel = new THREE.MeshStandardMaterial({ map: celulas, metalness: 0.35, roughness: 0.35 });
  const ouro = new THREE.MeshStandardMaterial({ color: 0xd8a84a, metalness: 1, roughness: 0.3 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xb6bbc2, metalness: 1, roughness: 0.4 });

  const c = new THREE.Group();
  em(c, cil(0.19, 0.245, 0.05, branco, 96), 0, 0, -0.75);                                             /* tampa de trás */
  em(c, cil(0.245, 0.245, 0.36, manta, 96), 0, 0, -0.7);                                              /* seção traseira (instrumentos) */
  em(c, cil(0.262, 0.262, 0.14, manta, 12), 0, 0, -0.34);                                             /* anel das baias, facetado */
  em(c, cil(0.245, 0.182, 0.06, branco, 96), 0, 0, -0.2);
  em(c, cil(0.182, 0.182, 0.82, branco, 96, true), 0, 0, -0.14);                                      /* tubo da frente */
  em(c, cil(0.176, 0.176, 0.82, dentro, 96, true), 0, 0, -0.14);
  em(c, malha(new THREE.CircleGeometry(0.176, 64), preto), 0, 0, -0.02);
  em(c, cil(0.04, 0.04, 0.03, preto, 32), 0, 0, 0.02);
  for (const z of [-0.7, -0.52, -0.34, -0.2, -0.14, 0.16, 0.46, 0.68]) em(c, aro(z < -0.2 ? 0.249 : 0.185, 0.005, alu), 0, 0, z);
  for (let i = 0; i < 6; i++) { /* corrimãos dourados dos astronautas */
    const a = i * 60 * R + 0.5, x = Math.cos(a) * 0.197, y = Math.sin(a) * 0.197;
    barra(c, [x, y, -0.1], [x, y, 0.56], 0.0035, ouro);
    for (const z of [-0.1, 0.23, 0.56]) barra(c, [x, y, z], [x * 0.92, y * 0.92, z], 0.003, ouro);
  }
  /* tampa da abertura, aberta, presa na borda de cima */
  const tampa = new THREE.Group(); tampa.position.set(0, 0.182, 0.68); tampa.rotation.x = -105 * R; c.add(tampa);
  em(tampa, cil(0.186, 0.186, 0.018, branco, 96), 0, -0.182, 0);
  em(tampa, aro(0.186, 0.006, alu), 0, -0.182, 0.009);
  barra(c, [0.04, 0.182, 0.66], [0.04, 0.215, 0.69], 0.008, alu); barra(c, [-0.04, 0.182, 0.66], [-0.04, 0.215, 0.69], 0.008, alu);
  for (const s of [-1, 1]) {
    /* painéis solares, compridos no sentido do tubo */
    barra(c, [s * 0.18, 0, 0.04], [s * 0.3, 0, 0.04], 0.012, alu);
    em(c, caixa(0.29, 0.007, 0.83, ouro, 0.002), s * 0.445, 0, 0.04);
    for (const lado of [-1, 1]) { const f = em(c, malha(new THREE.PlaneGeometry(0.27, 0.81), painel), s * 0.445, lado * 0.0042, 0.04); f.rotation.x = -lado * Math.PI / 2; }
    barra(c, [s * 0.3, 0, -0.38], [s * 0.3, 0, 0.46], 0.007, alu);
    /* antenas de alto ganho */
    barra(c, [0, s * 0.18, 0.16], [0, s * 0.47, 0.16], 0.008, alu);
    const prato = em(c, malha(new THREE.SphereGeometry(0.11, 48, 12, 0, Math.PI * 2, 0, 0.7), new THREE.MeshStandardMaterial({ color: 0xe8e9ec, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide })), 0, s * 0.575, 0.16);
    prato.rotation.z = s > 0 ? 0 : Math.PI; prato.position.y = s * (0.47 + 0.11);
    prato.rotation.z += Math.PI; /* a boca do prato fica para fora */
    barra(c, [0, s * 0.47, 0.16], [0, s * 0.53, 0.16], 0.0045, ouro);
  }
  return flutuando(c);
}

export function montar3d(modelo: Exclude<Modelo, "">): Montado {
  return modelo === "dobson" ? dobson() : hubble();
}
