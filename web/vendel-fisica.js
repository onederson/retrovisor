/**
 * vendel-fisica.js - Motor de fisica 60 FPS em tempo real para o personagem Vendel (Lumen).
 * Molas amortecidas, cadeia da cauda com modos expressivos, manto dinamico com arrasto de tecido,
 * fitas de gola (cachecol), smear trails de alta velocidade e particulas com hitstop/shake.
 */
(function () {
  'use strict';

  /**
   * Helper para parsing de alvos 2D com fallbacks seguros.
   */
  function parse2D(val, defX, defY, altX, altY) {
    if (val != null) {
      if (Array.isArray(val) && val.length >= 2) {
        const x = Number(val[0]);
        const y = Number(val[1]);
        return [
          Number.isFinite(x) ? x : defX,
          Number.isFinite(y) ? y : defY,
        ];
      }
      if (typeof val === 'object') {
        const vx = val.x !== undefined ? Number(val.x) : (val[0] !== undefined ? Number(val[0]) : defX);
        const vy = val.y !== undefined ? Number(val.y) : (val[1] !== undefined ? Number(val[1]) : defY);
        return [
          Number.isFinite(vx) ? vx : defX,
          Number.isFinite(vy) ? vy : defY,
        ];
      }
      if (typeof val === 'number' && Number.isFinite(val)) {
        return [val, val];
      }
    }
    const x = (altX !== undefined && Number.isFinite(Number(altX))) ? Number(altX) : defX;
    const y = (altY !== undefined && Number.isFinite(Number(altY))) ? Number(altY) : defY;
    return [x, y];
  }

  /**
   * Helper para parsing de alvos 1D com fallback seguro.
   */
  function parse1D(val, defVal, altVal) {
    if (val !== undefined && val !== null) {
      const n = Number(val);
      if (Number.isFinite(n)) return n;
    }
    if (altVal !== undefined && altVal !== null) {
      const n = Number(altVal);
      if (Number.isFinite(n)) return n;
    }
    return defVal;
  }

  /**
   * 1. Spring1D - Mola amortecida 1D estavel (Euler-Cromer com subpassos).
   */
  class Spring1D {
    constructor(valor = 0, k = 160, c = 16) {
      this.x = (valor !== undefined && valor !== null) ? Number(valor) : 0;
      this.v = 0;
      this.k = (k !== undefined && k !== null) ? Number(k) : 160;
      this.c = (c !== undefined && c !== null) ? Number(c) : 16;
    }

    definir(val) {
      this.x = Number(val) || 0;
      this.v = 0;
    }

    passo(alvo, dt = 0.016, kOverride, cOverride) {
      const dtTotal = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
      if (dtTotal <= 0) return this.x;

      const k = (kOverride !== undefined && kOverride !== null) ? Number(kOverride) : this.k;
      const c = (cOverride !== undefined && cOverride !== null) ? Number(cOverride) : this.c;
      const target = (alvo !== undefined && alvo !== null && Number.isFinite(Number(alvo))) ? Number(alvo) : this.x;

      const maxSubDt = 1 / 120;
      const steps = Math.max(1, Math.ceil(dtTotal / maxSubDt));
      const subDt = dtTotal / steps;

      for (let s = 0; s < steps; s++) {
        const f = -k * (this.x - target) - c * this.v;
        this.v += f * subDt;
        this.x += this.v * subDt;
      }

      if (!Number.isFinite(this.x)) this.x = target;
      if (!Number.isFinite(this.v)) this.v = 0;

      return this.x;
    }
  }

  /**
   * 2. Spring2D - Mola 2D composta por dois Spring1D.
   */
  class Spring2D {
    constructor(x = 0, y = 0, k = 160, c = 16) {
      this.sx = new Spring1D(x, k, c);
      this.sy = new Spring1D(y, k, c);
    }

    get x() { return this.sx.x; }
    set x(val) { this.sx.x = Number(val) || 0; }

    get y() { return this.sy.x; }
    set y(val) { this.sy.x = Number(val) || 0; }

    get vx() { return this.sx.v; }
    set vx(val) { this.sx.v = Number(val) || 0; }

    get vy() { return this.sy.v; }
    set vy(val) { this.sy.v = Number(val) || 0; }

    definir(nx, ny) {
      this.sx.definir(nx);
      this.sy.definir(ny);
    }

    passo(ax, ay, dt, kOverride, cOverride) {
      this.sx.passo(ax, dt, kOverride, cOverride);
      this.sy.passo(ay, dt, kOverride, cOverride);
      return this;
    }

    velocidade() {
      return Math.hypot(this.vx, this.vy);
    }
  }

  /**
   * 3. FollowChain - Cadeia de segmentos conectados com modos fisicos/expressivos.
   */
  class FollowChain {
    constructor(n = 6, segLen = 8.2, x0 = 0, y0 = -36) {
      this.n = Math.max(1, Math.floor(n) || 6);
      this.segLen = Number(segLen) || 8.2;
      const sx = Number(x0) || 0;
      const sy = Number(y0) || 0;
      this.nos = Array.from({ length: this.n }, (_, i) => ({
        x: sx - i * this.segLen,
        y: sy,
        vx: 0,
        vy: 0,
      }));
    }

    _calcularAlvo(i, ancoraX, ancoraY, opts = {}) {
      const modo = opts.modo || 'normal';
      const tempo = Number(opts.tempo) || 0;
      const fase = Number(opts.fase) || 0;
      const n = this.n;
      const frac = (n > 1) ? (i / (n - 1)) : 0;
      const alvoPonto = opts.alvoPonto;

      let tx = ancoraX - i * this.segLen;
      let ty = ancoraY;

      switch (modo) {
        case 'cinto': {
          // envolve rente a cintura em arco limpo (y perto de ancoraY + 4)
          const arcX = -15 + frac * 30;
          const arcY = 4 + Math.sin(frac * Math.PI) * 1.5;
          tx = ancoraX + arcX;
          ty = ancoraY + arcY;
          break;
        }
        case 'apontar': {
          // estende suavemente em curva direcionada para opts.alvoPonto = [tx, ty]
          const ptX = (Array.isArray(alvoPonto) && Number.isFinite(alvoPonto[0])) ? alvoPonto[0] : (ancoraX + 35);
          const ptY = (Array.isArray(alvoPonto) && Number.isFinite(alvoPonto[1])) ? alvoPonto[1] : ancoraY;
          const dx = ptX - ancoraX;
          const dy = ptY - ancoraY;
          const dist = Math.hypot(dx, dy) || 1;
          const dirX = dx / dist;
          const dirY = dy / dist;
          const curv = Math.sin(frac * Math.PI) * 5;
          tx = ancoraX + dirX * (i * this.segLen) - dirY * curv;
          ty = ancoraY + dirY * (i * this.segLen) + dirX * curv;
          break;
        }
        case 'lanterna': {
          // arqueia ALTO por cima do ombro e para a FRENTE (ancoraX + 26, ancoraY - 26)
          const ptX = (Array.isArray(alvoPonto) && Number.isFinite(alvoPonto[0])) ? alvoPonto[0] : (ancoraX + 26);
          const ptY = (Array.isArray(alvoPonto) && Number.isFinite(alvoPonto[1])) ? alvoPonto[1] : (ancoraY - 26);
          const archY = -Math.sin(frac * Math.PI) * 26;
          tx = ancoraX + frac * (ptX - ancoraX) + Math.sin(frac * Math.PI) * 5;
          ty = ancoraY + frac * (ptY - ancoraY) + archY;
          break;
        }
        case 'tensa': {
          // reta e erguida para cima/tras com micro-tremor de alta frequencia
          const tremor = Math.sin(tempo * 48 + i * 2.7) * 0.8;
          tx = ancoraX - i * (this.segLen * 0.72) + tremor;
          ty = ancoraY - i * (this.segLen * 0.72) - tremor;
          break;
        }
        case 'arrepiada': {
          // zigue-zague eletrico/arrepiado (offsets alternados +/- 5 por no)
          const zig = (i % 2 === 1 ? 1 : -1) * 5;
          const jitter = Math.sin(tempo * 35 + i * 4.3) * 1.5;
          tx = ancoraX - i * (this.segLen * 0.6) + zig + jitter;
          ty = ancoraY - i * (this.segLen * 0.6) - zig * 0.6;
          break;
        }
        case 'arremesso': {
          // chicote giratorio acima da cabeca ou lancado para opts.alvoPonto
          if (Array.isArray(alvoPonto) && Number.isFinite(alvoPonto[0]) && Number.isFinite(alvoPonto[1])) {
            const dx = alvoPonto[0] - ancoraX;
            const dy = alvoPonto[1] - ancoraY;
            const dist = Math.hypot(dx, dy) || 1;
            const dirX = dx / dist;
            const dirY = dy / dist;
            const snap = Math.sin(tempo * 22 + i * 1.2) * 3;
            tx = ancoraX + dirX * (i * this.segLen * 1.05) - dirY * snap;
            ty = ancoraY + dirY * (i * this.segLen * 1.05) + dirX * snap;
          } else {
            const rotAng = tempo * 16 + i * 0.7;
            tx = ancoraX + Math.cos(rotAng) * (i * this.segLen * 0.85);
            ty = (ancoraY - 16) + Math.sin(rotAng) * (i * this.segLen * 0.4);
          }
          break;
        }
        case 'contrapeso': {
          // balanco rapido atras do corpo (sin(tempo * 14)) fazendo contrapeso
          const swing = Math.sin(tempo * 14 + i * 0.4) * (7 + i * 3.5);
          tx = ancoraX - i * (this.segLen * 0.75) - 6;
          ty = ancoraY + i * 4.5 + swing;
          break;
        }
        case 'enrolada':
        case 'tremidinha': {
          // enrola suavemente ao redor da base no chao (y perto de -3..-1)
          const groundY = -2 + Math.sin(frac * Math.PI) * 0.9;
          const arcAng = frac * Math.PI * 0.95;
          const treme = (modo === 'tremidinha') ? Math.sin(tempo * 38 + i * 2.2) * (frac * 1.8) : 0;
          tx = ancoraX + 5 + Math.sin(arcAng) * 16 - frac * 3 + treme;
          ty = (i === 1 ? (ancoraY * 0.3 - 2) : groundY) + treme * 0.4;
          break;
        }
        case 'brincando': {
          // ponta foge em arco saltitante em torno do corpo
          const jumpAng = tempo * 5.2 + i * 0.75;
          const bounce = Math.abs(Math.sin(tempo * 6.5 + i * 0.4)) * 14;
          tx = ancoraX + Math.cos(jumpAng) * (16 + i * 4);
          ty = ancoraY + Math.sin(jumpAng) * 9 - bounce;
          break;
        }
        case 'fita': {
          // fitinhas/cachecol saindo da gola esvoacando com vento e movimento
          const ventoX = Number(opts.ventoX) || 0;
          const flutter = Math.sin(tempo * 4.2 + i * 1.1 + fase) * (1.2 + i * 0.9);
          const flutterY = Math.cos(tempo * 3.1 + i * 0.8 + fase) * (0.6 + i * 0.4);
          tx = ancoraX + ventoX * (1 + i * 0.6) + flutter;
          ty = ancoraY + (i * this.segLen * 0.9) + flutterY;
          break;
        }
        case 'normal':
        default: {
          // Curva em S felina/eterea elegante saindo mais aberta atras do corpo sem colidir com a mao esquerda
          const onda = Math.sin(tempo * 2.8 - i * 0.75 + fase) * (2.2 + i * 1.2);
          const sCurvaY = Math.sin(frac * Math.PI * 1.1) * 9.5 - Math.pow(frac, 1.8) * 11.5;
          const archX = Math.sin(frac * Math.PI) * 5.5;
          tx = ancoraX - 4 - (i * this.segLen * 0.92) - archX + onda * 0.25;
          ty = ancoraY + 4 + sCurvaY + onda * 0.85;
          break;
        }
      }
      return [tx, ty];
    }

    passo(ancoraX, ancoraY, dt = 0.016, opts = {}) {
      const ax = Number(ancoraX) || 0;
      const ay = Number(ancoraY) || 0;
      const delta = Math.min(Math.max(Number(dt) || 0.016, 0.001), 0.05);

      const prevX = new Float64Array(this.nos.length);
      const prevY = new Float64Array(this.nos.length);
      for (let i = 0; i < this.nos.length; i++) {
        prevX[i] = this.nos[i].x;
        prevY[i] = this.nos[i].y;
      }

      // Prende nos[0]
      this.nos[0].x = ax;
      this.nos[0].y = ay;

      // Puxa nos para a forma do modo
      const blend = Math.min(1, delta * 18);
      for (let i = 1; i < this.nos.length; i++) {
        const [tx, ty] = this._calcularAlvo(i, ax, ay, opts);
        this.nos[i].x += (tx - this.nos[i].x) * blend;
        this.nos[i].y += (ty - this.nos[i].y) * blend;
      }

      // 2 iteracoes de relaxamento de distancia segLen entre nos[i] e nos[i-1]
      for (let iter = 0; iter < 2; iter++) {
        this.nos[0].x = ax;
        this.nos[0].y = ay;
        for (let i = 1; i < this.nos.length; i++) {
          const p0 = this.nos[i - 1];
          const p1 = this.nos[i];
          let dx = p1.x - p0.x;
          let dy = p1.y - p0.y;
          let dist = Math.hypot(dx, dy);
          if (dist < 1e-6 || !Number.isFinite(dist)) {
            dx = -1;
            dy = 0;
            dist = 1;
          }
          const factor = this.segLen / dist;
          p1.x = p0.x + dx * factor;
          p1.y = p0.y + dy * factor;
        }
      }

      // Atualiza velocidades
      for (let i = 0; i < this.nos.length; i++) {
        this.nos[i].vx = (this.nos[i].x - prevX[i]) / delta;
        this.nos[i].vy = (this.nos[i].y - prevY[i]) / delta;
      }

      return this.nos;
    }
  }

  /**
   * 4. MantoChain - Barra inferior do poncho/manto com atraso e ondulacao.
   */
  class MantoChain {
    constructor(n = 7, largura = 38, yBase = -22) {
      this.n = Math.max(1, Math.floor(n) || 7);
      this.largura = Number(largura) || 38;
      this.yBase = Number(yBase) || -22;
      this.molas = [];
      this.nos = [];
      for (let i = 0; i < this.n; i++) {
        const frac = (this.n > 1) ? (i / (this.n - 1) - 0.5) : 0;
        const x = frac * this.largura;
        const y = this.yBase;
        const mola = new Spring2D(x, y, 78, 8.5);
        this.molas.push(mola);
        this.nos.push({ x: mola.x, y: mola.y });
      }
    }

    passo(corpoX, corpoY, corpoVx, corpoVy, abertura = 1, dt = 0.016, tempo = 0, rot = 0) {
      const cx = Number(corpoX) || 0;
      const cy = Number(corpoY) || 0;
      const cvx = Number(corpoVx) || 0;
      const cvy = Number(corpoVy) || 0;
      const ab = (abertura !== undefined && abertura !== null) ? Number(abertura) : 1;
      const delta = Math.min(Math.max(Number(dt) || 0.016, 0.001), 0.05);
      const t = Number(tempo) || 0;
      const r = Number(rot) || 0;

      const largEfetiva = this.largura * ab;
      const cosR = Math.cos(r);
      const sinR = Math.sin(r);

      for (let i = 0; i < this.n; i++) {
        const frac = (this.n > 1) ? (i / (this.n - 1) - 0.5) : 0;
        const offX = frac * largEfetiva;
        const offY = 22; // y em corpoY + 22

        // Rotacao relativa ao centro do corpo
        const rotX = offX * cosR - offY * sinR;
        const rotY = offX * sinR + offY * cosR;

        // Ondulacao suave
        const onda = Math.sin(t * 1.9 + i * 0.9);

        // Atraso inercial oposto a corpoVx/corpoVy (arrasto de tecido mais responsivo)
        const arrastoX = -cvx * 0.055;
        const arrastoY = -cvy * 0.035;

        const alvoX = cx + rotX + arrastoX + onda * 0.8;
        const alvoY = cy + rotY + arrastoY + onda * 2.0;

        this.molas[i].passo(alvoX, alvoY, delta, 78, 8.5);
        this.nos[i].x = this.molas[i].x;
        this.nos[i].y = this.molas[i].y;
      }
      return this.nos;
    }
  }

  /**
   * 5. SmearTrail - Rastro de movimento para golpes ou gestos rapidos.
   */
  class SmearTrail {
    constructor(maxPontos = 7, limiarVel = 140) {
      this.maxPontos = Math.max(1, Math.floor(maxPontos) || 7);
      this.limiarVel = Number(limiarVel) || 140;
      this.pontos = [];
    }

    registrar(x, y, vel, t) {
      const tempo = Number(t) || 0;
      const px = Number(x) || 0;
      const py = Number(y) || 0;
      const v = Number(vel) || 0;

      let tx = 0;
      let ty = 0;
      let ang = 0;

      if (this.pontos.length > 0) {
        const prev = this.pontos[this.pontos.length - 1];
        const dx = px - prev.x;
        const dy = py - prev.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-4) {
          tx = dx / dist;
          ty = dy / dist;
          ang = Math.atan2(dy, dx);
        }
      }

      this.pontos.push({
        x: px,
        y: py,
        vel: v,
        t: tempo,
        tx,
        ty,
        ang,
        nx: -ty,
        ny: tx,
      });

      // descarta pontos mais velhos que 0.14s
      this.pontos = this.pontos.filter(p => (tempo - p.t) <= 0.14);
      // mantem no maximo maxPontos
      if (this.pontos.length > this.maxPontos) {
        this.pontos.splice(0, this.pontos.length - this.maxPontos);
      }
    }

    ativo() {
      if (this.pontos.length < 2) return false;
      let maxV = 0;
      for (let i = 0; i < this.pontos.length; i++) {
        if (this.pontos[i].vel > maxV) maxV = this.pontos[i].vel;
      }
      return maxV >= this.limiarVel;
    }

    limpar() {
      this.pontos = [];
    }
  }

  /**
   * 6. ondaOrganica - Frequencias organicas e dessincronizadas de respiracao.
   */
  function ondaOrganica(t, fase = 0) {
    const tt = (Number(t) || 0) + (Number(fase) || 0);
    return {
      corpoY: Math.sin(2.0 * tt),
      maoLY: Math.sin(2.3 * tt + 0.8),
      maoRY: Math.sin(2.1 * tt + 2.4),
      mascaraRot: Math.sin(1.7 * tt + 1.3),
      mantoX: Math.sin(1.9 * tt + 0.5),
    };
  }

  /**
   * 7. Particulas - Gerenciador de particulas fisicas leves (quica, onda, atracao a alvo, arrasto).
   */
  class Particulas {
    constructor(max = 180) {
      this.max = Math.max(1, Math.floor(max) || 180);
      this.lista = [];
    }

    emitir(spec = {}) {
      const vidaMax = (spec.vidaMax !== undefined && spec.vidaMax !== null)
        ? Number(spec.vidaMax)
        : ((spec.vida !== undefined && spec.vida !== null) ? Number(spec.vida) : 1);
      const vida = (spec.vida !== undefined && spec.vida !== null) ? Number(spec.vida) : vidaMax;
      const p = {
        tipo: spec.tipo || 'padrao',
        x: Number(spec.x) || 0,
        y: Number(spec.y) || 0,
        vx: Number(spec.vx) || 0,
        vy: Number(spec.vy) || 0,
        vida: vida,
        vidaMax: vidaMax,
        tam: (spec.tam !== undefined && spec.tam !== null) ? Number(spec.tam) : 4,
        cor: spec.cor || '#ffffff',
        alpha: (spec.alpha !== undefined && spec.alpha !== null) ? Number(spec.alpha) : 1,
        grav: (spec.grav !== undefined && spec.grav !== null) ? Number(spec.grav) : 0,
        quica: Boolean(spec.quica),
        rot: Number(spec.rot) || 0,
        vrot: Number(spec.vrot) || 0,
        texto: (spec.texto !== undefined && spec.texto !== null) ? String(spec.texto) : '',
        r: Number(spec.r) || 0,
        rMax: (spec.rMax !== undefined && spec.rMax !== null) ? Number(spec.rMax) : 20,
        alvoX: (spec.alvoX !== undefined && spec.alvoX !== null) ? Number(spec.alvoX) : null,
        alvoY: (spec.alvoY !== undefined && spec.alvoY !== null) ? Number(spec.alvoY) : null,
        arrasto: (spec.arrasto !== undefined && spec.arrasto !== null && Number.isFinite(Number(spec.arrasto)))
          ? Number(spec.arrasto)
          : null,
      };

      while (this.lista.length >= this.max) {
        this.lista.shift();
      }
      this.lista.push(p);
      return p;
    }

    atualizar(dt) {
      const delta = Math.max(0, Number(dt) || 0);
      if (delta <= 0) return;

      for (let i = this.lista.length - 1; i >= 0; i--) {
        const p = this.lista[i];

        // Se alvoX != null && alvoY != null: puxa suavemente em direcao ao alvo
        if (p.alvoX !== null && p.alvoY !== null) {
          const dx = p.alvoX - p.x;
          const dy = p.alvoY - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.001) {
            const pull = Math.min(1, delta * 6);
            p.vx += (dx * 12 - p.vx) * pull;
            p.vy += (dy * 12 - p.vy) * pull;
          }
        }

        // Arrasto no ar (desacelera vapor/poeira suavemente)
        if (p.arrasto !== null && p.arrasto > 0 && p.arrasto <= 1) {
          const fator = Math.pow(p.arrasto, delta * 60);
          p.vx *= fator;
          p.vy *= fator;
        }

        // Gravidade
        p.vy += p.grav * delta;

        // Posicao e rotacao
        p.x += p.vx * delta;
        p.y += p.vy * delta;
        p.rot += p.vrot * delta;

        // Vida
        p.vida -= delta;

        // Se quica e y > 0: y = 0; vy = -Math.abs(vy) * 0.45; vx *= 0.72
        if (p.quica && p.y > 0) {
          p.y = 0;
          p.vy = -Math.abs(p.vy) * 0.45;
          p.vx *= 0.72;
        }

        // Se tipo === 'onda': interpola r de 0 ate rMax conforme progresso 1 - vida / vidaMax
        if (p.tipo === 'onda') {
          const vm = (p.vidaMax > 0) ? p.vidaMax : 1;
          const prog = Math.min(1, Math.max(0, 1 - (p.vida / vm)));
          p.r = prog * p.rMax;
        }

        // Remove particulas com vida <= 0
        if (p.vida <= 0) {
          this.lista.splice(i, 1);
        }
      }
    }

    limpar() {
      this.lista = [];
    }
  }

  /**
   * 8. criarRig - Monta o rig fisico completo de um Vendel.
   */
  function criarRig(semente = 7) {
    const sem = (semente !== undefined && semente !== null) ? Number(semente) : 7;
    return {
      semente: sem,
      corpoPos: new Spring2D(0, -46, 140, 16),
      corpoScale: new Spring2D(1, 1, 220, 18),
      corpoRot: new Spring1D(0, 150, 15),
      mascaraOff: new Spring2D(0, -10, 190, 18),
      mascaraRot: new Spring1D(0, 180, 16),
      maoL: new Spring2D(-30, -38, 260, 20),
      maoR: new Spring2D(30, -38, 260, 20),
      angMaoL: new Spring1D(0, 200, 18),
      angMaoR: new Spring1D(0, 200, 18),
      mantoAbertura: new Spring1D(1, 110, 14),
      escalaCena: new Spring1D(1, 110, 15),
      nucleoEnergia: new Spring1D(1, 80, 14),
      calor: new Spring1D(0, 70, 12),
      derretido: new Spring1D(0, 130, 14),
      frascoInclin: new Spring1D(0, 180, 10),
      cauda: new FollowChain(6, 8.2, -14, -34),
      manto: new MantoChain(7, 38, -22),
      fitaEsq: new FollowChain(4, 5.5, -8, -42),
      fitaDir: new FollowChain(4, 5.5, 8, -42),
      pisca: new Spring1D(0, 420, 26),
      olharPos: new Spring2D(0, 0, 180, 18),
      impactFlash: 0,
      impactX: 0,
      impactY: -20,
      ambienteMotes: Array.from({ length: 5 }, (_, i) => ({
        x: -40 + i * 20,
        y: -75 + (i * 15) % 60,
        vx: (i % 2 === 0 ? 1 : -1) * (4 + i * 1.5),
        vy: -5 - (i % 3) * 2,
        fase: i * 1.3,
        tam: 1.2 + (i % 3) * 0.5,
      })),
      smearL: new SmearTrail(7, 140),
      smearR: new SmearTrail(7, 140),
      hitstopRestante: 0,
      shakeAmp: 0,
      shakeAlvo: 'prop',
      shakeX: 0,
      shakeY: 0,
      tempoCena: 0,
      estadoAtual: '',
      estadoAnterior: '',
      eventoDisparado: Object.create(null),
      particulas: new Particulas(180),
      improvIdx: 0,
      improvFim: 0,
    };
  }

  /**
   * 9. dispararImpacto - Dispara hitstop, camera shake e flash de impacto.
   */
  function dispararImpacto(rig, duracaoS = 0.05, ampPx = 2.5, alvo = 'prop', x = 0, y = -20) {
    if (!rig) return;
    const dur = (duracaoS !== undefined && duracaoS !== null) ? Number(duracaoS) : 0.05;
    const amp = (ampPx !== undefined && ampPx !== null) ? Number(ampPx) : 2.5;
    rig.hitstopRestante = Math.max(Number(rig.hitstopRestante) || 0, dur);
    rig.shakeAmp = Math.max(Number(rig.shakeAmp) || 0, amp);
    rig.shakeAlvo = alvo || 'prop';
    rig.impactFlash = 1.0;
    rig.impactX = Number(x) || 0;
    rig.impactY = Number.isFinite(Number(y)) ? Number(y) : -20;
  }

  /**
   * 10. atualizarRig - Avanco fisico completo do rig por frame.
   */
  function atualizarRig(rig, alvo = {}, dt = 0.016, tGlobal) {
    if (!rig) return rig;
    const delta = Math.min(Math.max(Number(dt) || 0.016, 0.001), 0.05);
    const target = alvo || {};
    const tG = (tGlobal !== undefined && Number.isFinite(Number(tGlobal))) ? Number(tGlobal) : rig.tempoCena;

    // Se alvo.impacto: chama dispararImpacto
    if (target.impacto) {
      dispararImpacto(
        rig,
        target.impacto.duracaoS,
        target.impacto.ampPx,
        target.impacto.alvo,
        target.impacto.x,
        target.impacto.y
      );
    }

    // Se Array.isArray(alvo.emissoes): emite cada item
    if (Array.isArray(target.emissoes)) {
      for (let i = 0; i < target.emissoes.length; i++) {
        rig.particulas.emitir(target.emissoes[i]);
      }
    }

    // Se rig.hitstopRestante > 0:
    if (rig.hitstopRestante > 0) {
      rig.hitstopRestante = Math.max(0, rig.hitstopRestante - delta);
      rig.impactFlash = Math.max(0, (Number(rig.impactFlash) || 0) - delta * 5.5);
      // Atualiza rig.shakeX e rig.shakeY com tremor rapido (+/- rig.shakeAmp)
      const amp = rig.shakeAmp || 0;
      rig.shakeX = (Math.random() * 2 - 1) * amp;
      rig.shakeY = (Math.random() * 2 - 1) * amp;
      // Atualiza particulas quase pausadas no impacto
      rig.particulas.atualizar(delta * 0.35);
      // NAO avanca rig.tempoCena nem as molas durante o hitstop!
      return rig;
    }

    // Caso normal:
    rig.tempoCena += delta;

    // Decai shakeAmp; calcula shakeX/shakeY se shakeAmp > 0.05, senao 0
    rig.shakeAmp = Math.max(0, (rig.shakeAmp || 0) - delta * 18);
    if (rig.shakeAmp > 0.05) {
      rig.shakeX = (Math.random() * 2 - 1) * rig.shakeAmp;
      rig.shakeY = (Math.random() * 2 - 1) * rig.shakeAmp;
    } else {
      rig.shakeX = 0;
      rig.shakeY = 0;
    }

    // Decai impactFlash (~0.18s para decair de 1 para 0)
    rig.impactFlash = Math.max(0, (Number(rig.impactFlash) || 0) - delta * 5.5);

    // Atualiza estado do rig se fornecido
    if (target.estado && target.estado !== rig.estadoAtual) {
      rig.estadoAnterior = rig.estadoAtual;
      rig.estadoAtual = target.estado;
    }

    // Atualiza corpoPos com alvos
    const cp = parse2D(target.corpoPos, 0, -46, target.corpoX, target.corpoY);
    rig.corpoPos.passo(cp[0], cp[1], delta);

    // Squash & Stretch automatico por velocidade vertical sutil preservando volume
    const cs = parse2D(target.corpoScale, 1, 1, target.sx, target.sy);
    const velStretch = Math.max(-0.08, Math.min(0.08, -rig.corpoPos.vy * 0.0005));
    const targetSx = cs[0] * (1 - velStretch * 0.7);
    const targetSy = cs[1] * (1 + velStretch);
    rig.corpoScale.passo(targetSx, targetSy, delta);

    const cr = parse1D(target.corpoRot, 0, target.rot);
    rig.corpoRot.passo(cr, delta);

    // Inercia de sobreposicao na mascara: atraso no X e leve inclinacao em rotacao
    const mo = parse2D(target.mascaraOff, 0, -10, target.mascaraX !== undefined ? target.mascaraX : target.lx, target.mascaraY !== undefined ? target.mascaraY : target.ly);
    const atrasoMascaraX = -rig.corpoPos.vx * 0.012;
    rig.mascaraOff.passo(mo[0] + atrasoMascaraX, mo[1], delta);

    const mr = parse1D(target.mascaraRot, 0);
    const inerciaRot = Math.max(-0.14, Math.min(0.14, rig.corpoPos.vx * 0.0018));
    rig.mascaraRot.passo(mr + inerciaRot, delta);

    const mL = parse2D(target.maoL, -30, -38, target.maoLX, target.maoLY);
    rig.maoL.passo(mL[0], mL[1], delta, target.rigidezMaos, target.amortMaos);

    const mR = parse2D(target.maoR, 30, -38, target.maoRX, target.maoRY);
    rig.maoR.passo(mR[0], mR[1], delta, target.rigidezMaos, target.amortMaos);

    const amL = parse1D(target.angMaoL, 0);
    rig.angMaoL.passo(amL, delta);

    const amR = parse1D(target.angMaoR, 0);
    rig.angMaoR.passo(amR, delta);

    const mab = parse1D(target.mantoAbertura, 1, target.abertura);
    rig.mantoAbertura.passo(mab, delta);

    const esc = parse1D(target.escalaCena, 1);
    rig.escalaCena.passo(esc, delta);

    const nrg = parse1D(target.nucleoEnergia, 1);
    rig.nucleoEnergia.passo(nrg, delta);

    const cal = parse1D(target.calor, 0);
    rig.calor.passo(cal, delta);

    const der = parse1D(target.derretido, 0);
    rig.derretido.passo(der, delta);

    const frk = parse1D(target.frascoInclin, 0);
    rig.frascoInclin.passo(frk, delta);

    // Piscada suave e sacadas de olhar
    if (rig.pisca) {
      rig.pisca.passo(target.pisca ? 1 : 0, delta);
    }
    if (rig.olharPos) {
      const ox = (target.olharX !== undefined && Number.isFinite(Number(target.olharX)))
        ? Number(target.olharX)
        : (Array.isArray(target.olhar) && Number.isFinite(Number(target.olhar[0])) ? Number(target.olhar[0]) : 0);
      const oy = (target.olharY !== undefined && Number.isFinite(Number(target.olharY)))
        ? Number(target.olharY)
        : (Array.isArray(target.olhar) && Number.isFinite(Number(target.olhar[1])) ? Number(target.olhar[1]) : 0);
      rig.olharPos.passo(ox, oy, delta);
    }

    // Atualiza cauda com modo e onda organica
    rig.cauda.passo(
      rig.corpoPos.x - 10,
      rig.corpoPos.y + 10,
      delta,
      {
        modo: target.caudaModo || 'normal',
        alvoPonto: target.caudaAlvo || null,
        tempo: tG,
        fase: rig.semente,
      }
    );

    // Atualiza manto dinamico
    rig.manto.passo(
      rig.corpoPos.x,
      rig.corpoPos.y,
      rig.corpoPos.vx,
      rig.corpoPos.vy,
      rig.mantoAbertura.x,
      delta,
      tG,
      rig.corpoRot.x
    );

    // Atualiza fitinhas da gola / cachecol esvoacantes
    if (rig.fitaEsq) {
      rig.fitaEsq.passo(
        rig.corpoPos.x - 8,
        rig.corpoPos.y - 4,
        delta,
        {
          modo: target.fitaModo || 'fita',
          ventoX: -rig.corpoPos.vx * 0.045,
          tempo: tG,
          fase: rig.semente + 1.1,
        }
      );
    }
    if (rig.fitaDir) {
      rig.fitaDir.passo(
        rig.corpoPos.x + 8,
        rig.corpoPos.y - 4,
        delta,
        {
          modo: target.fitaModo || 'fita',
          ventoX: -rig.corpoPos.vx * 0.045,
          tempo: tG,
          fase: rig.semente + 2.7,
        }
      );
    }

    // Registra rastro smear
    rig.smearL.registrar(rig.maoL.x, rig.maoL.y, rig.maoL.velocidade(), tG);
    rig.smearR.registrar(rig.maoR.x, rig.maoR.y, rig.maoR.velocidade(), tG);

    // Atualiza esporos/poeiras ambientes flutuando suavemente na caixa x: -55..55, y: -95..-4
    if (Array.isArray(rig.ambienteMotes)) {
      for (let i = 0; i < rig.ambienteMotes.length; i++) {
        const m = rig.ambienteMotes[i];
        m.fase = (m.fase || 0) + delta * 1.6;
        const oscX = Math.sin(m.fase) * 3.5;
        const oscY = Math.cos(m.fase * 0.7) * 2.5;
        m.x += (m.vx + oscX) * delta;
        m.y += (m.vy + oscY) * delta;
        if (m.x < -55) m.x = 55;
        else if (m.x > 55) m.x = -55;
        if (m.y < -95) m.y = -4;
        else if (m.y > -4) m.y = -95;
      }
    }

    // Atualiza particulas
    rig.particulas.atualizar(delta);

    return rig;
  }

  const VendelFisica = {
    Spring1D,
    Spring2D,
    FollowChain,
    MantoChain,
    SmearTrail,
    ondaOrganica,
    Particulas,
    criarRig,
    dispararImpacto,
    atualizarRig,
  };

  if (typeof window !== 'undefined') {
    window.VendelFisica = VendelFisica;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VendelFisica;
  }
  if (typeof globalThis !== 'undefined' && !globalThis.VendelFisica) {
    globalThis.VendelFisica = VendelFisica;
  }
})();
