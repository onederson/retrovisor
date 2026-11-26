/**
 * web/oled.js — Guarda-OLED: protege a tela AMOLED do S10+ contra marca (burn-in) no painel todo.
 *
 * O painel fica ligado o dia inteiro com icones parados no mesmo lugar. Quatro defesas:
 *  1. Orbita: o painel todo passeia devagar ate ORBITA_PX para cada lado (sem saltos visiveis).
 *  2. Barra do topo: anda mais longe que o resto (style.css, "Guarda-OLED"), pois nunca sai da tela.
 *  3. Brilho por presenca: toque no painel, gestos e voz contam como "olhando o painel";
 *     teclado/mouse do PC (pc_parado_s do servidor) contam como "voce esta por perto".
 *  4. Protetor: ninguem por perto -> tela preta com um relogio fraco que muda de lugar.
 *  5. PC bloqueado, desligado, suspenso ou com o monitor apagado -> preto total (pixel apagado)
 *     depois de APAGAR_PC_FORA_S. Um toque mostra o painel de novo (portao, desbloquear).
 *     O primeiro toque so acorda (nao aperta o botao que estava embaixo).
 *
 * Uso por outros arquivos: window.GuardaOLED.atividade(), .pcParado(segundos) e .pcFora(bool).
 */
(function (raiz) {
  'use strict';

  // Tempos em segundos
  const CFG = {
    TOQUE_CHEIO_S: 120,     // tocou no painel ha menos disto: brilho cheio
    PRESENTE_S: 300,        // alguem mexeu (painel ou PC) ha menos disto: meia luz leve
    PROTETOR_S: 600,        // ninguem mexeu ha mais disto: protetor de tela
    APAGAR_PC_FORA_S: 20,   // PC bloqueado/desligado ha isto (e sem toque ha isto): preto total
    ORBITA_PX: 8,
    ORBITA_PERIODO_X_S: 420,  // periodos diferentes e "quebrados": o caminho nunca se repete igual
    ORBITA_PERIODO_Y_S: 677,
  };
  // nivel -> opacidade do veu preto por cima do painel
  const VEU = [0, 0.3, 0.6, 1, 1];

  /**
   * 0 = cheio, 1 = leve (PC em uso, painel parado), 2 = escuro (ninguem ha pouco), 3 = protetor,
   * 4 = preto total (PC fora). tForaS: segundos desde que o PC bloqueou/desligou (ausente = PC ativo).
   */
  function calcularNivel(tToqueS, tPcS, tForaS, cfg) {
    const c = cfg || CFG;
    if (typeof tForaS === 'number' && Math.min(tForaS, tToqueS) >= c.APAGAR_PC_FORA_S) return 4;
    if (tToqueS < c.TOQUE_CHEIO_S) return 0;
    const presente = Math.min(tToqueS, tPcS);
    if (presente < c.PRESENTE_S) return 1;
    if (presente < c.PROTETOR_S) return 2;
    return 3;
  }

  /** Onda triangular: gasta o mesmo tempo em cada posicao (desgaste igual), ao contrario do seno. */
  function triangulo(t, periodo) {
    const f = ((t / periodo) % 1 + 1) % 1;
    return f < 0.5 ? 4 * f - 1 : 3 - 4 * f; // -1..1
  }

  function posicaoOrbita(tS, cfg) {
    const c = cfg || CFG;
    return {
      x: Math.round(triangulo(tS, c.ORBITA_PERIODO_X_S) * c.ORBITA_PX),
      y: Math.round(triangulo(tS + 97, c.ORBITA_PERIODO_Y_S) * c.ORBITA_PX),
    };
  }

  const api = { CFG, VEU, calcularNivel, triangulo, posicaoOrbita };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ---------------- navegador ----------------
  let ultimaAtividade = Date.now();
  let pcParadoS = Infinity, pcParadoEm = 0;
  let nivel = -1;
  let pcForaDesde = 0;

  const veu = document.createElement('div');
  veu.className = 'oled-veu';
  const relogio = document.createElement('div');
  relogio.className = 'oled-relogio';
  veu.appendChild(relogio);
  document.body.appendChild(veu);

  function atividade() {
    ultimaAtividade = Date.now();
    if (nivel > 0 && nivel < 3) aplicar(); // sai da meia luz na hora; o protetor so sai pelo toque nele
  }

  function pcParado(segundos) {
    if (typeof segundos !== 'number' || !Number.isFinite(segundos)) return;
    pcParadoS = segundos; pcParadoEm = Date.now();
  }

  // app.js avisa a cada segundo se o PC esta fora (bloqueado, desligado, suspenso, monitor apagado)
  function pcFora(fora) {
    if (fora && !pcForaDesde) { pcForaDesde = Date.now(); }
    else if (!fora && pcForaDesde) { pcForaDesde = 0; ultimaAtividade = Date.now(); } // PC voltou: luz cheia
    else return;
    aplicar();
  }

  function tempoPcS() {
    if (!pcParadoEm) return Infinity;
    const idade = (Date.now() - pcParadoEm) / 1000;
    if (idade > 15) return Infinity; // sem noticia do PC (desligado ou sem conexao): ninguem no PC
    return pcParadoS + idade;
  }

  function horaAgora() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // o relogio do protetor troca de lugar a cada minuto (sem ficar parado sobre os mesmos pixels)
  let ultimoMinutoRelogio = '';
  function moverRelogio() {
    const h = horaAgora();
    if (h === ultimoMinutoRelogio) return;
    ultimoMinutoRelogio = h;
    relogio.textContent = h;
    relogio.style.left = (10 + Math.random() * 70) + '%';
    relogio.style.top = (10 + Math.random() * 70) + '%';
  }

  function aplicar() {
    const agora = Date.now();
    const tFora = pcForaDesde ? (agora - pcForaDesde) / 1000 : undefined;
    const novo = calcularNivel((agora - ultimaAtividade) / 1000, tempoPcS(), tFora);
    if (novo === 3) moverRelogio();
    if (novo === nivel) return;
    nivel = novo;
    veu.style.opacity = String(VEU[novo]);
    veu.classList.toggle('protetor', novo >= 3);
    veu.classList.toggle('apagado', novo === 4); // sem relogio: preto puro
    document.documentElement.dataset.oled = String(novo);
    if (novo === 3) { ultimoMinutoRelogio = ''; moverRelogio(); }
  }

  // Toque no protetor: so acorda. Se a tela "Video desligado" estiver aberta, ja acende o monitor.
  function acordarDoProtetor(e) {
    if (nivel < 3) return;
    e.preventDefault(); e.stopPropagation();
    ultimaAtividade = Date.now();
    aplicar();
    const telaVideo = document.getElementById('tela-video');
    const botaoVideo = document.getElementById('botao-video');
    if (telaVideo && botaoVideo && telaVideo.classList.contains('ativa')) botaoVideo.click();
  }
  veu.addEventListener('click', acordarDoProtetor);
  veu.addEventListener('pointerdown', (e) => { if (nivel >= 3) { e.preventDefault(); e.stopPropagation(); } });

  ['pointerdown', 'keydown', 'wheel'].forEach((ev) => {
    document.addEventListener(ev, (e) => { if (!veu.contains(e.target)) atividade(); }, { capture: true, passive: true });
  });

  // Orbita: 1 passo de 1 px a cada poucos segundos, com transicao suave
  function orbitar() {
    const p = posicaoOrbita(Date.now() / 1000);
    document.body.style.translate = p.x + 'px ' + p.y + 'px';
  }

  orbitar();
  aplicar();
  setInterval(orbitar, 5000);
  setInterval(aplicar, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { ultimaAtividade = Date.now(); aplicar(); }
  });

  raiz.GuardaOLED = Object.assign(api, {
    atividade, pcParado, pcFora,
    nivel: () => nivel,
  });
})(typeof window !== 'undefined' ? window : globalThis);
