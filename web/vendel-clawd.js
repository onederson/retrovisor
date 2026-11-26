/**
 * web/vendel-clawd.js — Clawd, o mascote oficial do Claude Code (Anthropic), em pixel art fiel
 * ao desenho que o Claude Code mostra ao abrir:
 *
 *    ▐▛███▜▌
 *   ▝▜█████▛▘
 *     ▘▘ ▝▝
 *
 * Cada caractere de bloco = 2x2 pixels -> grade de 18 x 5. Cor oficial: rgb(215,119,87).
 * Todas as IAs usam o Clawd (decisão do dono); só muda a cor: Claude na cor oficial, as outras na cor delas.
 * Animação em passos de pixel (sem esticar o desenho), calma, e um ícone pequeno acima da cabeça
 * mostra a atividade. API: criar / atualizar / desenhar.
 */
(function () {
  'use strict';

  const COR = '#D77757';
  const P = 7;                 // largura de um pixel do sprite (unidades do palco)
  const PH = 2 * P;            // altura: no terminal o meio-bloco é 2x mais alto que largo
  const COLS = 18;
  const OX = -COLS / 2;        // coluna 0 fica em x = -9 px

  function rgba(hex, a) {
    const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16) || 0;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const passo = (t, hz) => Math.floor(t * hz);           // contador de quadros "de pixel"
  const pisca = (t, sem) => ((t + sem) % 4.1) < 0.14;     // pisca a cada ~4 s

  // ---------- ícones 7x7 (pixel = P/2) ----------
  // '#' = cor do ícone, '.' = vazio
  const ICONES = {
    terminal: ['#######', '#.....#', '#.#...#', '#..#..#', '#.#.###', '#.....#', '#######'],
    livro:    ['.##.##.', '#..#..#', '#..#..#', '#..#..#', '#..#..#', '.##.##.', '...#...'],
    lupa:     ['.###...', '#...#..', '#...#..', '#...#..', '.###...', '....##.', '.....##'],
    globo:    ['..###..', '.#.#.#.', '#######', '#..#..#', '#######', '.#.#.#.', '..###..'],
    pasta:    ['###....', '#######', '#.....#', '#.....#', '#.....#', '#.....#', '#######'],
    lapis:    ['.....##', '....#.#', '...#.#.', '..#.#..', '.#.#...', '##.....', '#......'],
    frasco:   ['..###..', '...#...', '...#...', '..#.#..', '.#...#.', '#.###.#', '#######'],
    engrenagem: ['..#.#..', '.#####.', '##...##', '.#...#.', '##...##', '.#####.', '..#.#..'],
    aviao:    ['......#', '....##.', '..##.#.', '##..#..', '..##...', '...#...', '...#...'],
    cafe:     ['.#.#...', '..#.#..', '.......', '#####..', '#...###', '#...#.#', '#####..'],
    ok:       ['......#', '.....##', '#...##.', '##.##..', '.###...', '..#....', '.......'],
    x:        ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
    alerta:   ['...#...', '...#...', '...#...', '...#...', '...#...', '.......', '...#...'],
    pergunta: ['.####..', '#....#.', '.....#.', '...##..', '...#...', '.......', '...#...'],
    onda:     ['....#..', '..#..#.', '#..#..#', '#..#..#', '#..#..#', '..#..#.', '....#..'],
    fala:     ['#######', '#.....#', '#.#.#.#', '#.....#', '#######', '.##....', '#......'],
    ajudante: ['.......', '.#####.', '.#.#.#.', '#######', '.#####.', '.#.#.#.', '.......'],
    z:        ['#######', '.....#.', '....#..', '...#...', '..#....', '.#.....', '#######'],
  };
  const COR_ICONE = { ok: '#5BD68A', x: '#FF6B6B', alerta: '#FFD54A', pergunta: '#F2E6DC', z: '#C8B6F0' };

  // atividade -> ícone e jeito de mexer
  const CENA = {
    ocioso:        { icone: null,         jeito: 'passeia' },
    dormindo:      { icone: 'z',          jeito: 'dorme' },
    pensando:      { icone: null,         jeito: 'pensa' },
    digitando:     { icone: 'terminal',   jeito: 'digita' },
    lendo:         { icone: 'livro',      jeito: 'le' },
    academia:      { icone: 'engrenagem', jeito: 'forca' },
    testando:      { icone: 'frasco',     jeito: 'digita' },
    teste_ok:      { icone: 'ok',         jeito: 'comemora' },
    pescando:      { icone: 'globo',      jeito: 'le' },
    bibliotecario: { icone: 'pasta',      jeito: 'le' },
    arquiteto:     { icone: 'lapis',      jeito: 'pensa' },
    enviando:      { icone: 'aviao',      jeito: 'digita' },
    delegando:     { icone: 'ajudante',   jeito: 'acena' },
    cooldown:      { icone: 'cafe',       jeito: 'senta' },
    erro:          { icone: 'x',          jeito: 'treme' },
    precisa:       { icone: 'alerta',     jeito: 'chama' },
    concluido:     { icone: 'ok',         jeito: 'comemora' },
    ouvindo:       { icone: 'onda',       jeito: 'escuta' },
    falando:       { icone: 'fala',       jeito: 'fala' },
    perguntando:   { icone: 'pergunta',   jeito: 'pensa' },
  };

  /** Estado (sit) + atividade (ativ) vindos do servidor -> nome da atividade em CENA. */
  function chaveCena(sit, ativ) {
    const s = sit || '', a = ativ || '';
    const porAtividade = ['erro', 'cooldown', 'testando', 'teste_ok', 'arquiteto', 'pescando', 'enviando', 'academia'];
    if (porAtividade.includes(a)) return a;
    if (a === 'bibliotecario' && s === 'lendo') return 'bibliotecario';
    if (s === 'executando' || s === 'trabalhando' || a === 'executando' || a === 'trabalhando') return 'academia';
    if (s === 'pensandoVoz' || a === 'pensandoVoz') return 'pensando';
    return CENA[s] ? s : 'ocioso';
  }

  function criar(semente) {
    const s = Number.isFinite(Number(semente)) ? Number(semente) : 7;
    return { sem: (Math.abs(s) % 100) / 23, cena: null, tc: 0, g: 0, x: 0, xAlvo: 0, proxPasseio: 3, corpoX: 0, pose: null, parts: [] };
  }

  function atualizar(b, chave, info) {
    const inf = info || {};
    const dt = clamp(Number.isFinite(inf.dt) ? inf.dt : 1 / 60, 0.001, 0.05);
    b.g = Number.isFinite(inf.t) ? inf.t : b.g + dt;
    const k = CENA[chave] ? chave : 'ocioso';
    if (k !== b.cena) { b.cena = k; b.tc = 0; } else b.tc += dt;
    const c = CENA[k];
    const g = b.g, tc = b.tc;

    // pose em pixels inteiros
    const p = {
      dx: 0, dy: 0,                      // deslocamento em pixels do sprite
      olho: 'aberto', olharX: 0,         // olharX: -1, 0, 1 (coluna)
      bracoE: 0, bracoD: 0,              // -1 baixo, 0 normal, 1 cima
      perna: 0,                          // 0 parado, 1/2 passos
      sentado: false,
      icone: c.icone, iconeDy: 0,
      reflexo: false,
    };

    // respiração: sobe 1 pixel por um instante a cada ~1,2 s
    const resp = (g * 0.85 + b.sem) % 1 < 0.5 ? 0 : 0;
    p.dy = resp;

    // convivência (vários bichinhos): olhar o vizinho, conversar, comemorar junto
    const soc = inf.social && c.jeito !== 'dorme' ? inf.social : null;
    if (soc && soc.conversa && k === 'ocioso') { b.xAlvo = (soc.olhar || 0) * 3; b.proxPasseio = g + 3; }

    switch (c.jeito) {
      case 'passeia': {
        // anda um pouco para um lado e para o outro, olhando para onde vai
        if (g > b.proxPasseio) { b.xAlvo = (Math.round(Math.sin(g * 1.7 + b.sem) * 4)); b.proxPasseio = g + 4 + (b.sem % 3); }
        const falta = b.xAlvo - b.x;
        if (Math.abs(falta) > 0.05) {
          b.x += Math.sign(falta) * Math.min(Math.abs(falta), dt * 3);   // 3 pixels por segundo
          p.perna = 1 + (passo(g, 6) % 2);
          p.olharX = Math.sign(falta);
          p.dy = passo(g, 6) % 2 ? -0 : 0;
        } else {
          p.olharX = Math.round(Math.sin(g * 0.5 + b.sem) * 1.2);
          p.dy = (g * 0.8 + b.sem) % 1 < 0.15 ? -1 : 0;   // pulinho de respirar
        }
        break;
      }
      case 'dorme':
        p.sentado = true; p.olho = 'fechado'; p.bracoE = -1; p.bracoD = -1;
        p.iconeDy = -((tc * 0.6) % 1) * 3;
        break;
      case 'pensa':
        p.olharX = 1; p.olho = 'cima';
        p.bracoD = passo(tc, 0.5) % 2 ? 1 : 0;
        break;
      case 'digita':
        p.olho = 'baixo';
        p.bracoE = passo(g, 5) % 2 ? 1 : 0;
        p.bracoD = passo(g, 5) % 2 ? 0 : 1;
        break;
      case 'le':
        p.olho = 'baixo';
        p.olharX = passo(tc, 0.8) % 2 ? 1 : -1;
        p.bracoE = 1; p.bracoD = 1;
        break;
      case 'forca': {
        const f = passo(tc, 1.6) % 2;
        p.bracoE = f ? 1 : -1; p.bracoD = f ? 1 : -1;
        p.dy = f ? 0 : 0;
        p.olho = f ? 'fechado' : 'aberto';
        break;
      }
      case 'comemora': {
        const f = (tc % 1.4) / 1.4;
        p.dy = f < 0.12 ? -1 : f < 0.3 ? -2 : f < 0.42 ? -1 : 0;
        p.bracoE = 1; p.bracoD = 1; p.olho = 'feliz';
        break;
      }
      case 'acena':
        p.bracoD = passo(g, 3) % 2 ? 1 : 0; p.olharX = 1; p.olho = 'feliz';
        break;
      case 'senta':
        p.sentado = true; p.olho = 'meio'; p.bracoD = (tc % 4) < 1.2 ? 1 : 0;
        break;
      case 'treme':
        p.dx = tc < 1 ? (passo(tc, 14) % 2 ? 1 : -1) * 0.5 : 0;
        p.olho = tc < 1 ? 'fechado' : 'baixo';
        p.bracoE = -1; p.bracoD = 1;
        break;
      case 'chama': {
        const f = passo(g, 2.5) % 2;
        p.bracoE = f ? 1 : 0; p.bracoD = f ? 0 : 1;
        p.dy = (g * 1.25) % 1 < 0.2 ? -1 : 0;
        break;
      }
      case 'escuta':
        p.olharX = 1; p.bracoD = 1;
        break;
      case 'fala':
        p.bracoE = passo(g, 2) % 2 ? 1 : 0; p.bracoD = passo(g, 2) % 2 ? 0 : 1;
        break;
    }

    if (soc) {
      const lado = soc.olhar > 0 ? 1 : soc.olhar < 0 ? -1 : 0;
      const andando = k === 'ocioso' && Math.abs(b.xAlvo - b.x) > 0.05;
      if (lado && !andando) p.olharX = lado;
      if (soc.conversa) {
        if (soc.vez) {   // fala: balão e o braço do lado do amigo mexendo
          p.icone = 'fala';
          const f = passo(g, 2.5) % 2;
          if (lado > 0) p.bracoD = f ? 1 : 0; else p.bracoE = f ? 1 : 0;
        } else if (p.olho === 'baixo' || p.olho === 'cima') p.olho = 'aberto';   // escuta olhando
      }
      if (soc.festa) {   // o vizinho terminou: comemora junto
        p.olho = 'feliz';
        if (lado > 0) p.bracoD = 1; else p.bracoE = 1;
        if (k === 'ocioso') { const f = (g % 1.4) / 1.4; p.dy = f < 0.15 ? -1 : f < 0.3 ? -2 : f < 0.45 ? -1 : 0; p.bracoE = 1; p.bracoD = 1; }
      }
      if (soc.preocupado && p.olho !== 'fechado') p.olho = 'aberto';
    }

    if (pisca(g, b.sem) && (p.olho === 'aberto' || p.olho === 'baixo' || p.olho === 'cima')) p.olho = 'fechado';

    // reações por cima
    const carinho = Number.isFinite(inf.carinho) ? inf.carinho : -1;
    if (carinho >= 0) { p.olho = 'feliz'; p.dy = carinho < 0.3 ? -1 : 0; p.bracoE = 1; p.bracoD = 1; }
    if (inf.susto) { p.dy = -2; p.bracoE = 1; p.bracoD = 1; p.olho = 'aberto'; }
    if (inf.achou) p.icone = 'alerta';
    p.vendado = !!inf.cego;

    if (k !== 'ocioso') b.x += (0 - b.x) * Math.min(1, dt * 4);   // volta para o meio ao trabalhar
    // Claude usa a cor oficial; as outras IAs usam a cor delas
    b.corCorpo = inf.cli === 'claude' || !inf.cor ? COR : inf.cor.luz;
    b.pose = p;
    b.corpoX = (b.x + p.dx) * P;
  }

  // ---------- desenho ----------
  function px(ctx, col, row, dx, dy, w = 1, h = 1) {
    ctx.fillRect((OX + col + dx) * P, (row - 5 + dy) * PH, w * P, h * PH);
  }

  function desenharIcone(ctx, nome, x, y, cor, alfa) {
    const m = ICONES[nome];
    if (!m) return;
    const q = P * 0.5;
    ctx.save();
    ctx.globalAlpha *= alfa;
    ctx.fillStyle = cor;
    for (let r = 0; r < m.length; r++) for (let cc = 0; cc < m[r].length; cc++) {
      if (m[r][cc] === '#') ctx.fillRect(x + (cc - 3.5) * q, y + (r - 3.5) * q, q, q);
    }
    ctx.restore();
  }

  function desenhar(ctx, b, info) {
    if (!ctx || !b || !b.pose) return;
    const p = b.pose;
    const dx = Math.round((b.x + p.dx) * 2) / 2, dy = p.dy + (p.sentado ? 1 : 0);
    ctx.save();

    // brilho suave no chão
    const corC = b.corCorpo || COR;
    const gr = ctx.createRadialGradient(dx * P, 0, 1, dx * P, 0, 60);
    gr.addColorStop(0, rgba(corC, 0.18)); gr.addColorStop(1, rgba(corC, 0));
    ctx.save(); ctx.scale(1, 0.18); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(dx * P, 0, 60, 0, Math.PI * 2); ctx.fill(); ctx.restore();

    ctx.fillStyle = corC;
    // corpo (linhas 0 a 3, colunas 3 a 14)
    px(ctx, 3, 0, dx, dy, 12, 4);
    // braços (linha 2 normal; 1 levantado; 3 abaixado)
    const linhaBraco = (v) => (v > 0 ? 1 : v < 0 ? 3 : 2);
    px(ctx, 1, linhaBraco(p.bracoE), dx, dy, 2, 1);
    px(ctx, 15, linhaBraco(p.bracoD), dx, dy, 2, 1);
    // pernas (linha 4); andando: um par levanta meio pixel
    if (!p.sentado) {
      const lev = (i) => (p.perna === 0 ? 0 : ((i % 2) === (p.perna - 1) ? 0.5 : 0));
      [4, 6, 11, 13].forEach((col, i) => ctx.fillRect((OX + col + dx) * P, (4 - 5 + dy) * PH, P, PH * (1 - lev(i))));
    }
    // olhos: buracos pretos (1 pixel), na linha 1, colunas 5 e 12
    ctx.fillStyle = '#000';
    const ox = p.olharX > 0 ? 1 : p.olharX < 0 ? -1 : 0;
    const olhos = [5 + ox, 12 + ox];
    if (p.vendado) {
      ctx.fillStyle = '#3A2A24'; px(ctx, 4, 1, dx, dy, 10, 1);
    } else {
      for (const col of olhos) {
        const x = (OX + col + dx) * P, y = (1 - 5 + dy) * PH, P2 = PH;
        if (p.olho === 'fechado') ctx.fillRect(x, y + P2 * 0.7, P, P2 * 0.3);
        else if (p.olho === 'meio') ctx.fillRect(x, y + P2 * 0.45, P, P2 * 0.55);
        else if (p.olho === 'feliz') { ctx.fillRect(x, y, P, P2 * 0.35); }
        else if (p.olho === 'baixo') ctx.fillRect(x, y + P2 * 0.3, P, P2 * 0.7);
        else if (p.olho === 'cima') ctx.fillRect(x, y, P, P2 * 0.7);
        else ctx.fillRect(x, y, P, P2);
      }
    }

    // ícone da atividade acima da cabeça (com um balãozinho escuro atrás)
    const ic = p.icone;
    if (ic) {
      const ix = (dx + 6) * P, iy = (-5 + dy) * PH - P * 3.4 + p.iconeDy * P;
      const ent = clamp(b.tc / 0.25);
      ctx.save();
      ctx.globalAlpha *= ent;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(ix - P * 2.6, iy - P * 2.6, P * 5.2, P * 5.2);
      ctx.restore();
      const corIc = COR_ICONE[ic] || '#F2E6DC';
      const piscaIc = ic === 'terminal' ? 1 : 1;
      desenharIcone(ctx, ic, ix, iy, corIc, ent * piscaIc);
      if (ic === 'terminal' && Math.floor(b.g * 2) % 2) { ctx.fillStyle = corIc; ctx.fillRect(ix + P * 0.25, iy + P * 0.75, P * 1, P * 0.5); }
    }
    // pensando: três pontinhos que aparecem um a um
    if (b.cena === 'pensando') {
      const n = Math.floor(b.tc * 2) % 4;
      ctx.fillStyle = '#F2E6DC';
      for (let i = 0; i < n; i++) ctx.fillRect((dx + 3 + i * 1.6) * P, (-5 + dy) * PH - P * 2, P * 0.9, P * 0.9);
    }
    ctx.restore();
  }

  const VendelClawd = { criar, chaveCena, atualizar, desenhar, ICONES, CENA, COR };
  if (typeof window !== 'undefined') window.VendelClawd = VendelClawd;
  if (typeof module !== 'undefined' && module.exports) module.exports = VendelClawd;
})();
