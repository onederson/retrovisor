/**
 * tests/test_vendel_anim.mjs
 * Teste headless automatizado para o motor Lumen 60 FPS do Vendel.
 * Carrega vendel-fisica.js, vendel-cenas.js e vendel-render.js via createRequire,
 * simula todas as cenas a 60 FPS com validação estrita anti-NaN no Canvas 2D.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const rootDir = path.resolve(__dirname, '..');

// Garante ambiente global window compatível com os 3 módulos
if (typeof globalThis.window === 'undefined') {
  globalThis.window = globalThis;
}

const VendelFisica = require(path.join(rootDir, 'web', 'vendel-fisica.js'));
globalThis.window.VendelFisica = VendelFisica;

const VendelCenas = require(path.join(rootDir, 'web', 'vendel-cenas.js'));
globalThis.window.VendelCenas = VendelCenas;

const VendelRender = require(path.join(rootDir, 'web', 'vendel-render.js'));
globalThis.window.VendelRender = VendelRender;

// ---------- Mock de CanvasRenderingContext2D com Validação Anti-NaN/Infinity ----------

let totalChamadasCanvas = 0;

function validarNumeroFinito(val, nomeArg, nomeMetodo) {
  totalChamadasCanvas++;
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(
      `[Canvas NaN/Infinity Detectado] Metodo ${nomeMetodo}() recebeu argumento '${nomeArg}' invalido: ${val}`
    );
  }
}

class MockGradient {
  addColorStop(offset, color) {
    validarNumeroFinito(offset, 'offset', 'addColorStop');
  }
}

class MockCanvasContext {
  constructor() {
    this._stack = [];
    this.fillStyle = '#000000';
    this.strokeStyle = '#000000';
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.miterLimit = 10;
    this._globalAlpha = 1;
    this.globalCompositeOperation = 'source-over';
    this.shadowColor = 'transparent';
    this.shadowBlur = 0;
    this.shadowOffsetX = 0;
    this.shadowOffsetY = 0;
    this.font = '10px sans-serif';
    this.textAlign = 'start';
    this.textBaseline = 'alphabetic';
  }

  get globalAlpha() {
    return this._globalAlpha;
  }

  set globalAlpha(val) {
    validarNumeroFinito(val, 'globalAlpha', 'set globalAlpha');
    this._globalAlpha = val;
  }

  save() {
    this._stack.push({
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      lineCap: this.lineCap,
      lineJoin: this.lineJoin,
      miterLimit: this.miterLimit,
      globalAlpha: this._globalAlpha,
      globalCompositeOperation: this.globalCompositeOperation,
      shadowColor: this.shadowColor,
      shadowBlur: this.shadowBlur,
      shadowOffsetX: this.shadowOffsetX,
      shadowOffsetY: this.shadowOffsetY,
      font: this.font,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
    });
  }

  restore() {
    if (this._stack.length > 0) {
      const state = this._stack.pop();
      Object.assign(this, state);
    }
  }

  translate(x, y) {
    validarNumeroFinito(x, 'x', 'translate');
    validarNumeroFinito(y, 'y', 'translate');
  }

  scale(x, y) {
    validarNumeroFinito(x, 'x', 'scale');
    validarNumeroFinito(y, 'y', 'scale');
  }

  rotate(angle) {
    validarNumeroFinito(angle, 'angle', 'rotate');
  }

  arc(x, y, radius, startAngle, endAngle, counterclockwise) {
    validarNumeroFinito(x, 'x', 'arc');
    validarNumeroFinito(y, 'y', 'arc');
    validarNumeroFinito(radius, 'radius', 'arc');
    validarNumeroFinito(startAngle, 'startAngle', 'arc');
    validarNumeroFinito(endAngle, 'endAngle', 'arc');
  }

  ellipse(x, y, radiusX, radiusY, rotation, startAngle, endAngle, counterclockwise) {
    validarNumeroFinito(x, 'x', 'ellipse');
    validarNumeroFinito(y, 'y', 'ellipse');
    validarNumeroFinito(radiusX, 'radiusX', 'ellipse');
    validarNumeroFinito(radiusY, 'radiusY', 'ellipse');
    validarNumeroFinito(rotation, 'rotation', 'ellipse');
    validarNumeroFinito(startAngle, 'startAngle', 'ellipse');
    validarNumeroFinito(endAngle, 'endAngle', 'ellipse');
  }

  moveTo(x, y) {
    validarNumeroFinito(x, 'x', 'moveTo');
    validarNumeroFinito(y, 'y', 'moveTo');
  }

  lineTo(x, y) {
    validarNumeroFinito(x, 'x', 'lineTo');
    validarNumeroFinito(y, 'y', 'lineTo');
  }

  quadraticCurveTo(cpx, cpy, x, y) {
    validarNumeroFinito(cpx, 'cpx', 'quadraticCurveTo');
    validarNumeroFinito(cpy, 'cpy', 'quadraticCurveTo');
    validarNumeroFinito(x, 'x', 'quadraticCurveTo');
    validarNumeroFinito(y, 'y', 'quadraticCurveTo');
  }

  bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
    validarNumeroFinito(cp1x, 'cp1x', 'bezierCurveTo');
    validarNumeroFinito(cp1y, 'cp1y', 'bezierCurveTo');
    validarNumeroFinito(cp2x, 'cp2x', 'bezierCurveTo');
    validarNumeroFinito(cp2y, 'cp2y', 'bezierCurveTo');
    validarNumeroFinito(x, 'x', 'bezierCurveTo');
    validarNumeroFinito(y, 'y', 'bezierCurveTo');
  }

  rect(x, y, w, h) {
    validarNumeroFinito(x, 'x', 'rect');
    validarNumeroFinito(y, 'y', 'rect');
    validarNumeroFinito(w, 'w', 'rect');
    validarNumeroFinito(h, 'h', 'rect');
  }

  roundRect(x, y, w, h, radii) {
    validarNumeroFinito(x, 'x', 'roundRect');
    validarNumeroFinito(y, 'y', 'roundRect');
    validarNumeroFinito(w, 'w', 'roundRect');
    validarNumeroFinito(h, 'h', 'roundRect');
    if (Array.isArray(radii)) {
      for (let i = 0; i < radii.length; i++) {
        validarNumeroFinito(radii[i], `radii[${i}]`, 'roundRect');
      }
    } else if (typeof radii === 'number') {
      validarNumeroFinito(radii, 'radii', 'roundRect');
    }
  }

  fillRect(x, y, w, h) {
    validarNumeroFinito(x, 'x', 'fillRect');
    validarNumeroFinito(y, 'y', 'fillRect');
    validarNumeroFinito(w, 'w', 'fillRect');
    validarNumeroFinito(h, 'h', 'fillRect');
  }

  strokeRect(x, y, w, h) {
    validarNumeroFinito(x, 'x', 'strokeRect');
    validarNumeroFinito(y, 'y', 'strokeRect');
    validarNumeroFinito(w, 'w', 'strokeRect');
    validarNumeroFinito(h, 'h', 'strokeRect');
  }

  clearRect(x, y, w, h) {
    validarNumeroFinito(x, 'x', 'clearRect');
    validarNumeroFinito(y, 'y', 'clearRect');
    validarNumeroFinito(w, 'w', 'clearRect');
    validarNumeroFinito(h, 'h', 'clearRect');
  }

  arcTo(x1, y1, x2, y2, radius) {
    validarNumeroFinito(x1, 'x1', 'arcTo');
    validarNumeroFinito(y1, 'y1', 'arcTo');
    validarNumeroFinito(x2, 'x2', 'arcTo');
    validarNumeroFinito(y2, 'y2', 'arcTo');
    validarNumeroFinito(radius, 'radius', 'arcTo');
  }

  beginPath() {
    totalChamadasCanvas++;
  }

  closePath() {
    totalChamadasCanvas++;
  }

  fill() {
    totalChamadasCanvas++;
  }

  stroke() {
    totalChamadasCanvas++;
  }

  clip() {
    totalChamadasCanvas++;
  }

  createLinearGradient(x0, y0, x1, y1) {
    validarNumeroFinito(x0, 'x0', 'createLinearGradient');
    validarNumeroFinito(y0, 'y0', 'createLinearGradient');
    validarNumeroFinito(x1, 'x1', 'createLinearGradient');
    validarNumeroFinito(y1, 'y1', 'createLinearGradient');
    return new MockGradient();
  }

  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    validarNumeroFinito(x0, 'x0', 'createRadialGradient');
    validarNumeroFinito(y0, 'y0', 'createRadialGradient');
    validarNumeroFinito(r0, 'r0', 'createRadialGradient');
    validarNumeroFinito(x1, 'x1', 'createRadialGradient');
    validarNumeroFinito(y1, 'y1', 'createRadialGradient');
    validarNumeroFinito(r1, 'r1', 'createRadialGradient');
    return new MockGradient();
  }

  setLineDash(segments) {
    if (Array.isArray(segments)) {
      for (let i = 0; i < segments.length; i++) {
        validarNumeroFinito(segments[i], `segments[${i}]`, 'setLineDash');
      }
    }
  }

  getLineDash() {
    return [];
  }

  fillText(text, x, y, maxWidth) {
    validarNumeroFinito(x, 'x', 'fillText');
    validarNumeroFinito(y, 'y', 'fillText');
    if (maxWidth !== undefined) {
      validarNumeroFinito(maxWidth, 'maxWidth', 'fillText');
    }
  }

  strokeText(text, x, y, maxWidth) {
    validarNumeroFinito(x, 'x', 'strokeText');
    validarNumeroFinito(y, 'y', 'strokeText');
    if (maxWidth !== undefined) {
      validarNumeroFinito(maxWidth, 'maxWidth', 'strokeText');
    }
  }

  measureText(text) {
    return { width: text ? String(text).length * 6 : 0 };
  }

  setTransform() {}
  resetTransform() {}
}

// ---------- Configuracoes de Teste ----------

const CORES_CLI = {
  claude: { luz: '#FF8A00', forte: '#FFD180', fraca: '#7A3E00' },
  agy: { luz: '#2998FF', forte: '#A6D8FF', fraca: '#0E4A8A' },
  gemini: { luz: '#00E5FF', forte: '#B2F5FF', fraca: '#006878' },
  ollama: { luz: '#E2E8F0', forte: '#FFFFFF', fraca: '#64748B' },
  padrao: { luz: '#00E676', forte: '#B9F6CA', fraca: '#0A5C32' },
  ouro: { luz: '#FFD54A', forte: '#FFF3B0', fraca: '#996B00' },
};

const CENAS = [
  'digitando',
  'academia',
  'pensando',
  'lendo',
  'testando',
  'teste_ok',
  'pescando',
  'ocioso',
  'dormindo',
  'erro',
  'enviando',
  'arquiteto',
  'bibliotecario',
  'cooldown',
  'delegando',
  'precisa',
  'concluido',
  'ouvindo',
  'falando',
  'perguntando',
];

function conferirMolasFinitas(rig, rotulo) {
  const chaves = [
    ['corpoPos', 'x'], ['corpoPos', 'y'],
    ['corpoScale', 'x'], ['corpoScale', 'y'],
    ['corpoRot', 'x'],
    ['mascaraPos', 'x'], ['mascaraPos', 'y'],
    ['mascaraRot', 'x'],
    ['maoL', 'x'], ['maoL', 'y'],
    ['maoR', 'x'], ['maoR', 'y'],
    ['mantoAbertura', 'x'],
    ['nucleoEnergia', 'x'],
    ['calor', 'x'],
    ['derretido', 'x'],
  ];

  for (const [mol, prop] of chaves) {
    if (rig[mol] && rig[mol][prop] !== undefined) {
      const val = rig[mol][prop];
      if (!Number.isFinite(val)) {
        throw new Error(`[Mola Invalida] ${rotulo}: rig.${mol}.${prop} = ${val}`);
      }
    }
  }
}

// ---------- Execucao dos Testes ----------

async function executarTestes() {
  console.log('=== TESTE AUTOMATIZADO VENDEL LUMEN 60 FPS ===\n');

  const ctx = new MockCanvasContext();
  const dt = 1 / 60; // 60 FPS
  const totalFrames = 960; // 16 segundos por cena

  let totalFramesExecutados = 0;
  const resultadosCenas = {};

  // 1. Simular todas as 19/20 cenas por 16 segundos cada
  for (let cIdx = 0; cIdx < CENAS.length; cIdx++) {
    const cena = CENAS[cIdx];
    const cliKeys = ['claude', 'agy', 'gemini', 'ollama', 'padrao'];
    const cli = cliKeys[cIdx % cliKeys.length];
    const cor = CORES_CLI[cli];

    // Reacoes variadas
    const susto = cIdx % 5 === 1;
    const carinho = cIdx % 5 === 2 ? 0.6 : -1;
    const achou = cIdx % 5 === 3;
    const nivelForma = cIdx % 6 === 5 ? 3 : 0;
    const mascara = cIdx % 7 === 0 ? 0.5 : 1.0;
    const transformando = cIdx % 8 === 7;

    const rig = VendelFisica.criarRig(101 + cIdx * 17);

    let maxCalor = 0;
    let maxDerretido = 0;
    let minNucleoEnergia = Infinity;
    let maxMantoAbertura = -Infinity;
    let emitiuFaisca = false;
    let emitiuVapor = false;
    let emitiuEspuma = false;

    for (let f = 0; f < totalFrames; f++) {
      const t = f * dt;
      const agora = t * 1000;

      const infoCena = {
        t,
        agora,
        slotW: 320,
        principal: true,
        cego: false,
        forma: nivelForma,
        transformando,
        carinho,
        susto,
        achou,
        cor,
        v: { id: `vendel-${cena}`, errosSeguidos: cena === 'erro' ? 1 : 0 },
      };

      const alvo = VendelCenas.calcularAlvoCena(rig, cena, infoCena);

      // Rastrear particulas emitidas
      if (Array.isArray(alvo.emissoes)) {
        for (const em of alvo.emissoes) {
          if (em.tipo === 'faisca') emitiuFaisca = true;
          if (em.tipo === 'vapor') emitiuVapor = true;
          if (em.tipo === 'espuma') emitiuEspuma = true;
        }
      }

      VendelFisica.atualizarRig(rig, alvo, dt, t);

      conferirMolasFinitas(rig, `${cena} frame ${f}`);

      maxCalor = Math.max(maxCalor, rig.calor.x);
      maxDerretido = Math.max(maxDerretido, rig.derretido.x);
      minNucleoEnergia = Math.min(minNucleoEnergia, rig.nucleoEnergia.x);
      maxMantoAbertura = Math.max(maxMantoAbertura, rig.mantoAbertura.x);

      ctx.save();
      ctx.translate(160, 240);
      ctx.scale(1.2, 1.2);
      ctx.globalAlpha = (alvo && alvo.alfa != null ? alvo.alfa : 1) * mascara;
      VendelRender.desenharVendel(ctx, rig, alvo, {
        cor: nivelForma === 3 ? CORES_CLI.ouro : cor,
        t,
        agora,
        s: 1.2,
        slotW: 320,
        mascara,
        nivelForma,
        transformando,
        carinho,
        susto,
        achou,
      });
      ctx.restore();

      totalFramesExecutados++;
    }

    resultadosCenas[cena] = {
      tempoCenaFinal: rig.tempoCena,
      maxCalor,
      maxDerretido,
      minNucleoEnergia,
      maxMantoAbertura,
      emitiuFaisca,
      emitiuVapor,
      emitiuEspuma,
    };

    console.log(
      `✓ Cena [${cena.padEnd(14)}] | CLI: ${cli.padEnd(7)} | tempoCena: ${rig.tempoCena.toFixed(2)}s | calor: ${maxCalor.toFixed(2)} | derretido: ${maxDerretido.toFixed(2)} | nrg: ${minNucleoEnergia.toFixed(2)} | manto: ${maxMantoAbertura.toFixed(2)}`
    );
  }

  // 2. Validacoes especificas requeridas
  console.log('\n--- Validacoes Especificas das Cenas ---');

  // a) digitando dispara hitstop (tempoCena < 16.0) e emite faiscas + vapor
  const resDigitando = resultadosCenas['digitando'];
  if (!resDigitando) throw new Error('Cena digitando nao foi executada!');
  if (!(resDigitando.tempoCenaFinal < 16.0)) {
    throw new Error(
      `[FALHA] digitando: esperava hitstop com tempoCena < 16.0s, obteve ${resDigitando.tempoCenaFinal}s`
    );
  }
  if (!resDigitando.emitiuFaisca) {
    throw new Error('[FALHA] digitando: nao emitiu faiscas!');
  }
  if (!resDigitando.emitiuVapor) {
    throw new Error('[FALHA] digitando: nao emitiu vapor!');
  }
  console.log(
    `✓ digitando: hitstop disparado (tempoCena = ${resDigitando.tempoCenaFinal.toFixed(3)}s < 16.0s), faiscas e vapor OK`
  );

  // b) academia eleva rig.calor.x > 0.3 durante o levantamento
  const resAcademia = resultadosCenas['academia'];
  if (!resAcademia) throw new Error('Cena academia nao foi executada!');
  if (!(resAcademia.maxCalor > 0.3)) {
    throw new Error(
      `[FALHA] academia: esperava rig.calor.x > 0.3, obteve maxCalor = ${resAcademia.maxCalor}`
    );
  }
  console.log(`✓ academia: calor atingiu ${resAcademia.maxCalor.toFixed(2)} (> 0.3) durante levantamento OK`);

  // c) erro ativa derretido > 0.3 na fase de impacto e emite espuma no modo bombeiro
  const resErro = resultadosCenas['erro'];
  if (!resErro) throw new Error('Cena erro nao foi executada!');
  if (!(resErro.maxDerretido > 0.3)) {
    throw new Error(
      `[FALHA] erro: esperava derretido > 0.3, obteve maxDerretido = ${resErro.maxDerretido}`
    );
  }
  if (!resErro.emitiuEspuma) {
    throw new Error('[FALHA] erro: nao emitiu espuma no modo bombeiro!');
  }
  console.log(
    `✓ erro: derretido atingiu ${resErro.maxDerretido.toFixed(2)} (> 0.3) e emitiu espuma no modo bombeiro OK`
  );

  // d) dormindo reduz nucleoEnergia < 0.6 e aumenta mantoAbertura > 1.4
  const resDormindo = resultadosCenas['dormindo'];
  if (!resDormindo) throw new Error('Cena dormindo nao foi executada!');
  if (!(resDormindo.minNucleoEnergia < 0.6)) {
    throw new Error(
      `[FALHA] dormindo: esperava nucleoEnergia < 0.6, obteve ${resDormindo.minNucleoEnergia}`
    );
  }
  if (!(resDormindo.maxMantoAbertura > 1.4)) {
    throw new Error(
      `[FALHA] dormindo: esperava mantoAbertura > 1.4, obteve ${resDormindo.maxMantoAbertura}`
    );
  }
  console.log(
    `✓ dormindo: nucleoEnergia = ${resDormindo.minNucleoEnergia.toFixed(2)} (< 0.6), mantoAbertura = ${resDormindo.maxMantoAbertura.toFixed(2)} (> 1.4) OK`
  );

  // 3. Teste de Transicoes Diretas entre Estados (dormindo -> digitando -> erro -> academia -> dormindo)
  console.log('\n--- Teste de Transicoes Diretas de Estado ---');
  const rigTrans = VendelFisica.criarRig(777);
  const sequenciaTrans = ['dormindo', 'digitando', 'erro', 'academia', 'pensando', 'dormindo'];
  const framesPorEtapa = 120; // 2 segundos por estado
  let frameTransGlobal = 0;

  for (let i = 0; i < sequenciaTrans.length; i++) {
    const estado = sequenciaTrans[i];
    for (let f = 0; f < framesPorEtapa; f++) {
      const t = (frameTransGlobal++) * dt;
      const agora = t * 1000;
      const alvo = VendelCenas.calcularAlvoCena(rigTrans, estado, {
        t,
        agora,
        slotW: 300,
        principal: true,
        forma: 0,
        cor: CORES_CLI.padrao,
      });

      VendelFisica.atualizarRig(rigTrans, alvo, dt, t);
      conferirMolasFinitas(rigTrans, `Transicao para ${estado} (frame ${f})`);

      ctx.save();
      ctx.translate(160, 240);
      VendelRender.desenharVendel(ctx, rigTrans, alvo, {
        cor: CORES_CLI.padrao,
        t,
        agora,
        s: 1.0,
        slotW: 300,
      });
      ctx.restore();
    }
    console.log(`✓ Transicao direta para [${estado}] completada sem NaN nas molas`);
  }

  console.log('\n=== RESUMO GERAL ===');
  console.log(`Total de cenas testadas: ${CENAS.length}`);
  console.log(`Total de frames 60 FPS: ${totalFramesExecutados + frameTransGlobal}`);
  console.log(`Total de operacoes Canvas validadas: ${totalChamadasCanvas}`);
  console.log('Zero excecoes e zero NaN/Infinity em todas as chamadas Canvas e molas.');
  console.log('TODOS OS TESTES PASSARAM COM SUCESSO!\n');
}

executarTestes()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n❌ ERRO NO TESTE:', err);
    process.exit(1);
  });
