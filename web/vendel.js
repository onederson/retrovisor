// Vendel: o bichinho da tela 8. Cada janela (sessao) do Claude Code vira um Vendel que mostra o que
// ela esta fazendo. Os dados chegam pelo WebSocket em dados.mini (server/mini.py) e o app.js repassa
// com window.Vendel.atualizar(mini, dados). Sem toque por 2 min, o painel vem sozinho para esta tela.
// Ele tambem tem humor (server/humor.py), conversa por voz e faz perguntas para melhorar a memoria
// (cerebro do Vendel, projeto Vendel, via /vendel/* em server/cerebro.py).
(() => {
  'use strict';

  const G = {
    corpo: '#161D24', chassiTopo: '#2A343D', chassiFundo: '#0A0E12', bordaChassi: '#3D4E5C',
    visor: '#030608',
    luz: '#00E676', forte: '#B9F6CA', fraca: '#0A5C32',
    coracao: '#FF4081', gota: '#7FC8FF', amarelo: '#FFD54A', metal: '#9EA7AD'
  };
  const OLHO_CLI = {
    claude: { luz: '#FF8A00', forte: '#FFD180', fraca: '#7A3E00' },   // ambar/laranja quente
    agy: { luz: '#2998FF', forte: '#A6D8FF', fraca: '#0E4A8A' },      // azul eletrico
    gemini: { luz: '#00E5FF', forte: '#B2F5FF', fraca: '#006878' },   // ciano vivo
    opencode: { luz: '#B366FF', forte: '#E5CCFF', fraca: '#5A248F' }, // roxo neon
    codex: { luz: '#FF4D94', forte: '#FFB3D1', fraca: '#8C1D4A' },    // rosa vibrante
    ollama: { luz: '#E2E8F0', forte: '#FFFFFF', fraca: '#64748B' }    // prata/gelo
  };
  function paletaOlho(cli) {
    if (!cli) return null;
    return OLHO_CLI[String(cli).trim().toLowerCase()] || null;
  }
  function corRgba(hex, alpha) {
    if (hex && hex.startsWith('#') && hex.length === 7) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return hex;
  }
  const ATIVOS = new Set(['pensando', 'digitando', 'lendo', 'executando', 'delegando', 'trabalhando']);
  const ROTULO = {
    ocioso: 'à toa', pensando: 'pensando', digitando: 'escrevendo', lendo: 'lendo',
    executando: 'rodando comando', delegando: 'chamou ajudante', trabalhando: 'trabalhando',
    precisa: 'precisa de você', concluido: 'terminou!', dormindo: 'dormindo',
    testando: 'rodando testes', teste_ok: 'testes passaram!', pescando: 'buscando dados',
    enviando: 'enviando git', arquiteto: 'planejando', bibliotecario: 'carregando contexto',
    academia: 'treinando pesado', erro: 'ops, erro!', cooldown: 'pausa pro café'
  };
  const HUMOR_ROTULO = { animado: 'animado', curioso: 'curioso', tranquilo: 'tranquilo', sonolento: 'com sono', carente: 'carente' };
  const REPOUSO_MS = 120000;   // sem toque: o painel vem para o Vendel
  const DORMIR_MS = 600000;    // sem nada acontecendo: ele dorme
  const MAX_VISIVEIS = 20;   // todos os terminais trabalhando (o servidor manda no máximo 20)

  const secao = document.getElementById('tela-vendel');
  if (!secao) return;
  const canvas = secao.querySelector('.vendel-canvas');
  const ctx = canvas.getContext('2d');
  const camada = secao.querySelector('.vendel-camada');
  const rotulosEl = secao.querySelector('.vendel-rotulos');
  const resumoEl = secao.querySelector('.vendel-resumo');
  const horaEl = secao.querySelector('.vendel-hora');
  const falaEl = secao.querySelector('.vendel-fala');
  const perguntaEl = secao.querySelector('.vendel-pergunta');
  const digitarEl = secao.querySelector('.vendel-digitar');
  const painelEl = secao.querySelector('.vendel-painel');
  const faixa = document.getElementById('vendel-faixa');

  const guardado = (chave, padrao) => { try { return localStorage.getItem(chave) ?? padrao; } catch (e) { return padrao; } };
  const guardar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch (e) {} };
  const enviarWs = (obj) => { if (window.painelEnviar) window.painelEnviar(obj); };
  function urlPainel(rota) {
    const t = new URLSearchParams(location.search).get('t');
    return t ? `${rota}${rota.includes('?') ? '&' : '?'}t=${encodeURIComponent(t)}` : rota;
  }

  // ---------- renderizacao vetorial 2D ("Vendel" - Espirito-Robo OLED do S10+ AI Telemetry Deck) ----------
  let W = 0, H = 0, dpr = 1, base = 30, ultimoSlotW = 100;
  function dimensionar() {
    const r = (secao.querySelector('.vendel-palco') || secao).getBoundingClientRect();
    if (!r.width || !r.height) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = Math.round(r.width);
    H = Math.round(r.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    base = H - Math.max(46, Math.round(H * 0.16));
    return true;
  }

  let ox = 0, oy = 0;          // deslocamento lento da cena inteira (OLED)
  const OURO = { luz: '#FFD54A', forte: '#FFF3B0', fraca: '#996B00' };

  // ---------- estado de vida (humor) e interacao ----------
  let humor = { estado: 'tranquilo', extras: [], motivo: '' };
  let vida = {};
  let especial = null, especialAte = 0; // 'ouvindo' | 'falando' | 'perguntando' | 'pensandoVoz' no Vendel principal
  function marcarEspecial(nome, ms) {
    especial = nome; especialAte = nome ? Date.now() + (ms || 60000) : 0;
    if (nome && window.GuardaOLED) window.GuardaOLED.atividade(); // ouvindo/falando: conversa conta como uso
  }

  // ---------- diretor: segura cada cena tempo bastante para ela fazer sentido ----------
  // O Claude Code troca de estado a cada ferramenta (1 a 3 s): lendo -> pensando -> digitando...
  // Sem isto o Vendel recomeça uma cena nova a cada segundo e parece fazer mil coisas ao mesmo tempo.
  // Regra: cena de trabalho dura no mínimo SEGURA_TRABALHO_MS; depois ele troca para a atividade
  // que mais aconteceu nos últimos segundos (votos que esquecem devagar). Avisos importantes cortam na hora.
  const CORTA_NA_HORA = new Set(['precisa', 'erro', 'concluido', 'teste_ok', 'ouvindo', 'falando', 'perguntando']);
  const SEGURA_MS = { erro: 4500, teste_ok: 3500, concluido: 3500, precisa: 1500 };
  const SEGURA_TRABALHO_MS = 12000;
  const CALMAS = new Set(['ocioso', 'dormindo']);
  function escolherCena(v, crua, agora, dt) {
    if (!v.cena) { v.cena = crua; v.cenaDesde = agora; v.votos = {}; return crua; }
    const votos = v.votos || (v.votos = {});
    const esquece = Math.exp(-dt / 10);
    for (const k in votos) { votos[k] *= esquece; if (votos[k] < 0.01) delete votos[k]; }
    if (!CORTA_NA_HORA.has(crua) && !CALMAS.has(crua)) votos[crua] = (votos[crua] || 0) + dt * (crua === 'pensando' ? 0.4 : 1); // pensando = intervalo entre ferramentas
    if (crua === v.cena) return v.cena;

    const desde = agora - v.cenaDesde;
    const trabalhoAtual = !CORTA_NA_HORA.has(v.cena) && !CALMAS.has(v.cena);
    const minimo = trabalhoAtual ? SEGURA_TRABALHO_MS : (SEGURA_MS[v.cena] || 0);
    let proxima = null;
    if (CORTA_NA_HORA.has(crua)) proxima = (crua === 'concluido' || desde >= Math.min(minimo, 800)) ? crua : null;
    else if (desde < minimo) proxima = null;
    else if (CALMAS.has(crua)) proxima = crua;
    else {
      // a atividade mais frequente ultimamente; se ainda é a atual, continua nela
      let melhor = crua, max = -1;
      for (const k in votos) if (votos[k] > max) { max = votos[k]; melhor = k; }
      proxima = melhor === v.cena ? null : melhor;
    }
    if (proxima && proxima !== v.cena) { v.cena = proxima; v.cenaDesde = agora; }
    return v.cena;
  }

  // ---------- um Vendel num quadro ----------
  function desenhar(v, t, dt, agora, slotW, principal) {
    let sit = v.mostra;
    const esp = principal && especial && agora < especialAte ? especial : null;
    if (esp && !ATIVOS.has(sit) && sit !== 'precisa') sit = esp;
    const ativ = v.dados && v.dados.atividade;

    const cx = Math.round(v.cx);
    const cy = Math.round(v.cy == null ? base : v.cy);
    const altura = v.altura || Math.min(H * 0.42, slotW * 0.50, 148);
    const s = Math.max(0.2, altura / 100);

    let mascara = Math.min(1, (agora - v.nasc) / 700);
    if (v.morte) mascara = Math.min(mascara, Math.max(0, 1 - (agora - v.morte) / 600));
    if (mascara <= 0) return;

    const carinho = v.carinhoAte > agora ? 1 - (v.carinhoAte - agora) / 1400 : -1;
    const susto = agora < v.sustoAte;
    const achou = agora < v.achouAte;

    const nivelForma = principal ? forma : 0;
    const transformando = principal && agora < transformandoAte;
    const cor = nivelForma === 3 ? OURO : (paletaOlho(v.dados && v.dados.cli) || G);

    // Todas as IAs aparecem como o Clawd (mascote do Claude Code), cada uma na sua cor.
    // Sem sessão, o Vendel na forma suprema é o Claude (cor oficial).
    const cli = (v.dados && v.dados.cli) || (nivelForma === 3 ? 'claude' : '');
    const VB = window.VendelClawd;
    if (!VB) return;
    if (!v.rig) v.rig = VB.criar(v.semente);

    const chave = escolherCena(v, VB.chaveCena(sit, ativ), agora, dt);
    VB.atualizar(v.rig, chave, {
      t, dt, humor, cego: principal && cego, forma: nivelForma, transformando, carinho, susto, achou, cor, cli,
      social: v.social
    });
    const e = s * 0.88; // o boneco novo tem ~115 de altura (antena inclusa)
    v.cxDesenho = cx + v.rig.corpoX * e;

    ctx.save();
    ctx.translate(cx + ox, cy + oy);
    ctx.scale(e, e);
    ctx.globalAlpha = mascara;
    VB.desenhar(ctx, v.rig, { cor, t });
    ctx.restore();
  }

  // ---------- estado vindo do servidor ----------
  const vendels = new Map(); // id -> {dados, cx, nasc, morte, fase, semente, carinhoAte, ativoDesde}
  let resumo = { concluidas: 0, trabalhando_s: 0, por_projeto: {} };
  let ultimoDados = null;
  let ultimaMudanca = Date.now();
  let assinatura = '';
  let ultimoToque = Date.now();

  function novoVendel(id, dados) {
    let h = 0;
    for (const ch of id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    const agora = Date.now();
    return { id, dados, cx: null, nasc: agora, morte: null, fase: (Math.abs(h) % 100) / 17,
             semente: h || 7, rig: null, carinhoAte: 0, mostra: dados.estado, ultimoMostra: dados.estado,
             entrouEstadoEm: agora, sustoAte: 0, achouAte: 0, errosSeguidos: 0,
             ultimaAtividade: (dados && dados.atividade) || '',
             ativoDesde: ATIVOS.has(dados.estado) ? agora : null };
  }

  function atualizar(mini, dados) {
    if (dados) ultimoDados = dados;
    if (!mini || !Array.isArray(mini.sessoes)) return;
    resumo = mini.hoje || resumo;
    if (mini.humor) humor = mini.humor;
    if (mini.vida) vida = mini.vida;
    if (typeof mini.pc_parado_s === "number") { pcParadoS = mini.pc_parado_s; pcParadoEm = Date.now(); }
    const agora = Date.now();
    const sessoes = mini.sessoes.slice(0, 20);
    const assin = sessoes.map((s) => s.id + ':' + s.estado).join('|');
    if (assin !== assinatura) { assinatura = assin; ultimaMudanca = agora; }

    const vistos = new Set();
    for (const s of sessoes) {
      vistos.add(s.id);
      let v = vendels.get(s.id);
      if (!v || v.morte) {
        v = novoVendel(s.id, s); vendels.set(s.id, v);
        if (s.estado === 'precisa') avisar(v, '', 'precisa');
      }
      const antes = v.dados.estado;
      v.dados = s;
      if (s.estado !== antes) avisar(v, antes, s.estado);
    }
    if (!sessoes.length) {
      vistos.add('_eu');
      if (!vendels.has('_eu') || vendels.get('_eu').morte) {
        vendels.set('_eu', novoVendel('_eu', { id: '_eu', projeto: '', estado: 'ocioso', tipo: 'eu' }));
      }
    }
    for (const v of vendels.values()) {
      if (!vistos.has(v.id) && !v.morte) v.morte = agora;
    }
    if (dados) conferirSaude(dados);
  }

  // ---------- formas, privacidade e voz ----------
  // Formas do Megabrain: base (Ollama pequeno) -> 2 (Ollama grande) -> 3 (agy, nuvem) -> suprema (Claude, nuvem).
  // Cansa: 10 min sem conversa numa forma alta e ele volta sozinho para a base.
  const FORMAS = [
    { modo: 'local', nome: 'Base', curto: 'Base' },
    { modo: 'local2', nome: 'Forma 2', curto: 'Forma 2' },
    { modo: 'agy', nome: 'Forma 3 (nuvem)', curto: 'Forma 3' },
    { modo: 'claude', nome: 'Forma suprema (Claude)', curto: 'Suprema' }
  ];
  let forma = Math.min(3, Math.max(0, Number(guardado('vendel_forma', '0')) || 0));
  let formaUsoEm = Date.now();
  let transformandoAte = 0;
  let vozLigada = guardado('vendel_voz', '1') === '1';
  let silencio = guardado('vendel_silencio', '0') === '1';
  let mudo = guardado('vendel_mudo', '0') === '1';   // microfone desligado de verdade
  let cego = guardado('vendel_cego', '0') === '1';   // camera desligada de verdade
  const noite = () => { const h = new Date().getHours(); return h >= 23 || h < 7; };
  const podeFalarSozinho = () => vozLigada && !silencio && !noite() && presente();

  // A voz vem do PC (vozes do Windows): o navegador do painel nao tem voz propria.
  let audioAtual = null;
  function falarAlto(texto, forcar) {
    if (!texto || (!forcar && !vozLigada)) return;
    try {
      if (audioAtual) audioAtual.pause();
      const a = new Audio(urlPainel('/vendel/voz?texto=' + encodeURIComponent(texto.slice(0, 1500))));
      audioAtual = a;
      a.onplay = () => marcarEspecial('falando', 60000);
      a.onended = a.onerror = () => { if (especial === 'falando') marcarEspecial(null); };
      a.play().catch(() => {});
    } catch (e) {}
  }
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- presenca: o dono mexeu no teclado/mouse do PC ha pouco (sem camera) ----------
  let pcParadoS = 0, pcParadoEm = Date.now();
  function presente() {
    const pc = pcParadoS + (Date.now() - pcParadoEm) / 1000;
    return pc < 240 || Date.now() - ultimoToque < 240000;
  }
  let ausenteDesde = null;
  function conferirPresenca() {
    if (presente()) {
      if (ausenteDesde && Date.now() - ausenteDesde > 20 * 60000) {   // voltou depois de 20 min fora
        const v = [...vendels.values()].find((x) => !x.morte);
        if (v) v.carinhoAte = Date.now() + 1400;
        ultimaMudanca = Date.now();
        if (vozLigada && !silencio && !noite()) falarAlto('Oi! Que bom que você voltou.');
      }
      ausenteDesde = null;
    } else if (!ausenteDesde) ausenteDesde = Date.now();
  }
  const enviarPrivacidade = () => enviarWs({ tipo: 'privacidade', mudo, cego });
  setInterval(enviarPrivacidade, 20000);
  setTimeout(enviarPrivacidade, 3000);

  let falaAte = 0;
  function mostrarFala(texto, ms) {
    if (!falaEl) return;
    falaEl.textContent = texto;
    falaEl.hidden = false;
    falaAte = Date.now() + (ms || 8000);
  }
  function aviso(texto) {
    if (podeFalarSozinho()) falarAlto(texto);
    if (naTelaVendel()) mostrarFala(texto, 6000);
  }

  // ---------- avisos fora da tela do Vendel ----------
  let faixaAte = 0;
  function vibrar(padrao) { if (navigator.vibrate) { try { navigator.vibrate(padrao); } catch (e) {} } }
  function mostrarFaixa(texto, tipo, ms) {
    if (!faixa) return;
    faixa.textContent = texto;
    faixa.dataset.tipo = tipo;
    faixa.hidden = false;
    faixaAte = ms ? Date.now() + ms : Infinity;
  }
  function esconderFaixa() { if (faixa) faixa.hidden = true; faixaAte = 0; }
  function avisar(v, antes, depois) {
    const nome = v.dados.projeto || v.dados.cli || 'IA';
    if (ATIVOS.has(depois) && !ATIVOS.has(antes)) v.ativoDesde = Date.now();
    if (depois === 'precisa') {
      if (!silencio) vibrar([80, 60, 80]);
      if (!naTelaVendel()) mostrarFaixa(`${nome} precisa de você`, 'precisa', 0);
      aviso(`${nome} precisa de você`);
    } else if (depois === 'concluido' && ATIVOS.has(antes)) {
      const trabalhou = v.ativoDesde ? (Date.now() - v.ativoDesde) / 1000 : 0;
      v.ativoDesde = null;
      if (!naTelaVendel()) mostrarFaixa(`${nome} terminou`, 'ok', 6000);
      if (trabalhou >= 120) aviso(`Terminei no ${nome}`);
      if (Date.now() - ultimoToque < 600000) setTimeout(() => talvezPerguntar(), 8000);
    }
  }
  function conferirFaixa() {
    if (!faixa || faixa.hidden) return;
    if (naTelaVendel()) { esconderFaixa(); return; }
    if (faixa.dataset.tipo === 'precisa') {
      const algum = [...vendels.values()].some((v) => !v.morte && v.dados.estado === 'precisa');
      if (!algum) esconderFaixa();
    } else if (Date.now() > faixaAte) esconderFaixa();
  }
  if (faixa) faixa.addEventListener('click', () => { esconderFaixa(); irParaVendel(); });

  // uso alto e GPU quente: avisa uma vez quando passa do limite
  let avisouUso = false, avisoGpuEm = 0;
  function conferirSaude(dados) {
    try {
      const lim = ((dados.claude_usage || {}).limites || []).find((l) => String(l.nome || '').startsWith('Sessão'));
      const uso = lim ? Number(lim.usado_pct) : null;
      if (uso != null && uso >= 80 && !avisouUso) { avisouUso = true; aviso(`Sua janela de 5 horas do Claude passou de ${Math.round(uso)}%`); }
      if (uso != null && uso < 70) avisouUso = false;
      const gpu = (dados.hardware || {}).gpu_temp;
      if (gpu != null && gpu >= 85 && Date.now() - avisoGpuEm > 1800000) { avisoGpuEm = Date.now(); aviso(`A placa de vídeo está a ${Math.round(gpu)} graus`); }
    } catch (e) {}
  }

  // ---------- conversa (microfone do celular, ligado pelo PC so durante a escuta) ----------
  // vazioOk: sem fala, chama depois('') (ex.: foto sem pergunta = "o que voce esta vendo?")
  let escutando = false;
  async function ouvir(depois, vazioOk) {
    if (escutando) { fetch(urlPainel('/vendel/escutar/parar'), { method: 'POST' }).catch(() => {}); return; }
    if (mudo) { pedirTexto(depois); return; }
    escutando = true;
    mostrarFala('Preparando o ouvido…', 30000);
    marcarEspecial('pensandoVoz', 30000);
    try {
      const r = await (await fetch(urlPainel('/vendel/escutar/iniciar'), { method: 'POST' })).json();
      if (!r.ok) throw new Error(r.erro || 'sem microfone');
      const limite = Date.now() + 90000;
      let anterior = '';
      while (Date.now() < limite) {
        await espera(300);
        const e = await (await fetch(urlPainel('/vendel/escutar/estado'))).json();
        if (e.estado !== anterior) {
          anterior = e.estado;
          if (e.estado === 'ouvindo') { marcarEspecial('ouvindo', 20000); mostrarFala('Pode falar…', 20000); vibrar(20); }
          if (e.estado === 'transcrevendo') { marcarEspecial('pensandoVoz', 60000); mostrarFala('…', 60000); }
        }
        if (e.estado === 'pronto') { marcarEspecial(null); depois(e.texto); return; }
        if (e.estado === 'nada') { marcarEspecial(null); if (vazioOk) depois(''); else mostrarFala('Não ouvi nada.', 3000); return; }
        if (e.estado === 'erro') throw new Error(e.erro || 'erro');
      }
      throw new Error('demorou demais');
    } catch (err) {
      marcarEspecial(null);
      mostrarFala('Não consegui abrir o microfone do celular. Pode escrever.', 4000);
      pedirTexto(depois);
    } finally { escutando = false; }
  }
  let aoDigitar = null;
  function pedirTexto(depois) {
    if (!digitarEl) return;
    aoDigitar = depois;
    digitarEl.hidden = false;
    const campo = digitarEl.querySelector('input');
    campo.value = '';
    setTimeout(() => campo.focus(), 50);
  }
  if (digitarEl) {
    const campo = digitarEl.querySelector('input');
    const enviar = () => {
      const txt = campo.value.trim();
      digitarEl.hidden = true;
      campo.blur();
      if (txt && aoDigitar) aoDigitar(txt);
      aoDigitar = null;
    };
    digitarEl.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
    digitarEl.querySelector('.vendel-cancelar').addEventListener('click', () => { digitarEl.hidden = true; aoDigitar = null; });
  }

  async function conversar(texto) {
    mostrarFala(`“${texto}”`, 240000);
    marcarEspecial('pensandoVoz', 240000);
    formaUsoEm = Date.now();
    try {
      const r = await fetch(urlPainel('/vendel/falar'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto, modo: FORMAS[forma].modo })
      });
      const d = await r.json();
      marcarEspecial(null);
      if (!r.ok || !d.resposta) throw new Error('sem resposta');
      mostrarFala(d.resposta, Math.max(8000, d.resposta.length * 90));
      falarAlto(d.resposta, true);
    } catch (e) {
      marcarEspecial(null);
      mostrarFala('Meu cérebro está desligado agora. Confira se o PC está ligado.', 6000);
    }
  }

  // ---------- perguntas para melhorar a memoria ----------
  let perguntaAtual = null, ultimaPerguntaEm = 0;
  async function talvezPerguntar() {
    if (silencio || noite() || perguntaAtual || Date.now() - ultimaPerguntaEm < 30 * 60000) return;
    ultimaPerguntaEm = Date.now();
    try {
      const d = await (await fetch(urlPainel('/vendel/pergunta'))).json();
      if (d && d.pergunta) mostrarPergunta(d.pergunta);
    } catch (e) {}
  }
  function mostrarPergunta(p) {
    if (!perguntaEl) return;
    perguntaAtual = p;
    perguntaEl.querySelector('.vendel-pergunta-texto').textContent = p.texto;
    perguntaEl.hidden = false;
    marcarEspecial('perguntando', 180000);
    if (naTelaVendel() || podeFalarSozinho()) falarAlto(p.texto);
  }
  function fecharPergunta() {
    if (perguntaEl) perguntaEl.hidden = true;
    perguntaAtual = null;
    if (especial === 'perguntando') marcarEspecial(null);
  }
  async function responderPergunta(texto) {
    const p = perguntaAtual;
    fecharPergunta();
    if (!p) return;
    try {
      await fetch(urlPainel('/vendel/responder'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, texto })
      });
      mostrarFala('Anotado! Obrigado.', 4000);
      falarAlto('Anotado! Obrigado.');
    } catch (e) { mostrarFala('Não consegui anotar agora.', 4000); }
  }
  if (perguntaEl) {
    perguntaEl.querySelector('.vendel-responder').addEventListener('click', () => ouvir(responderPergunta));
    perguntaEl.querySelector('.vendel-depois').addEventListener('click', fecharPergunta);
  }

  // ---------- botoes ----------
  function desenharBotoes() {
    const b = (cls) => secao.querySelector(cls);
    const marcar = (el, sim) => { if (el) el.setAttribute('aria-pressed', String(sim)); };
    const f = b('.vendel-forma');
    if (f) {
      f.dataset.forma = String(forma);
      f.setAttribute('aria-label', `Megabrain: ${FORMAS[forma].nome}. Toque para transformar`);
      const nome = f.querySelector('.vendel-forma-nome');
      if (nome) nome.textContent = FORMAS[forma].curto;
    }
    marcar(b('.vendel-voz'), vozLigada);
    marcar(b('.vendel-silencio'), silencio);
    marcar(b('.vendel-mudo'), mudo);
    marcar(b('.vendel-cego'), cego);
    secao.classList.toggle('mudo', mudo);
    secao.classList.toggle('cego', cego);
  }
  const clicar = (cls, fn) => { const el = secao.querySelector(cls); if (el) el.addEventListener('click', fn); };
  clicar('.vendel-mic', () => {
    if (audioAtual) { try { audioAtual.pause(); } catch (e) {} }
    if (mudo) { mostrarFala('Estou de ouvidos tapados. Pode escrever, ou tire o mudo.', 3000); }
    if (perguntaAtual) ouvir(responderPergunta); else ouvir(conversar);
  });
  clicar('.vendel-ver', async () => {
    if (cego) { mostrarFala('Estou de olhos vendados. Tire a venda no botão do olho.', 4000); return; }
    // primeiro a pergunta, depois a foto: da tempo de colocar a coisa na frente da camera
    ouvir(async (pergunta) => {
      marcarEspecial('pensandoVoz', 180000);
      mostrarFala('Segura na frente da câmera… olhando…', 180000);
      try {
        const r = await fetch(urlPainel('/vendel/olhar'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pergunta: pergunta || 'O que você está vendo?' })
        });
        const d = await r.json();
        marcarEspecial(null);
        if (!d.resposta) throw new Error('sem resposta');
        mostrarFala(d.resposta, Math.max(8000, d.resposta.length * 90));
        falarAlto(d.resposta, true);
      } catch (e) { marcarEspecial(null); mostrarFala('Não consegui olhar agora.', 4000); }
    }, true);
  });
  clicar('.vendel-forma', () => {
    forma = (forma + 1) % FORMAS.length;
    formaUsoEm = Date.now();
    transformandoAte = Date.now() + 1600;
    guardar('vendel_forma', String(forma)); desenharBotoes();
    vibrar(forma === 3 ? [40, 40, 40, 40, 120] : 30);
    if (forma >= 2) mostrarFala(`${FORMAS[forma].nome}: nesta forma eu penso na nuvem, e o pedacinho de memória da conversa sai do PC.`, 5000);
    else mostrarFala(`${FORMAS[forma].nome}: eu penso aqui no seu PC.`, 3000);
  });
  clicar('.vendel-voz', () => { vozLigada = !vozLigada; guardar('vendel_voz', vozLigada ? '1' : '0'); desenharBotoes(); });
  clicar('.vendel-silencio', () => { silencio = !silencio; guardar('vendel_silencio', silencio ? '1' : '0'); desenharBotoes(); });
  clicar('.vendel-mudo', () => {
    mudo = !mudo; guardar('vendel_mudo', mudo ? '1' : '0');
    desenharBotoes(); enviarPrivacidade();
  });
  clicar('.vendel-cego', () => {
    cego = !cego; guardar('vendel_cego', cego ? '1' : '0');
    desenharBotoes(); enviarPrivacidade();
  });
  // botoes e caixas nao contam como carinho nem abrem o resumo
  secao.querySelectorAll('.vendel-controle').forEach((el) => {
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
  });
  desenharBotoes();

  // ---------- resumo do dia (segurar o dedo) ----------
  function duracao(s) {
    if (s < 60) return `${Math.max(0, Math.round(s))} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min`;
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return `${h}h${String(m).padStart(2, '0')}`;
  }
  function abrirPainel() {
    if (!painelEl) return;
    const projetos = Object.entries(resumo.por_projeto || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maior = projetos.length ? projetos[0][1] : 1;
    const d = ultimoDados || {};
    const claudeHoje = (d.claude || {}).hoje || {};
    const custo = (d.financeiro || {}).claude_equiv_hoje_usd;
    const tokens = (claudeHoje.input || 0) + (claudeHoje.output || 0) + (claudeHoje.cache_write || 0);
    const fmt = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)} mi` : n >= 1e3 ? `${Math.round(n / 1e3)} mil` : String(n);
    painelEl.innerHTML = `
      <div class="vendel-painel-caixa">
        <div class="vendel-painel-topo"><b>Hoje</b><span>nível ${vida.nivel || 1} · ${HUMOR_ROTULO[humor.estado] || 'tranquilo'}</span></div>
        <div class="vendel-painel-numeros">
          <div><b>${resumo.concluidas || 0}</b><span>tarefas</span></div>
          <div><b>${duracao(resumo.trabalhando_s || 0)}</b><span>de IA</span></div>
          <div><b>${fmt(tokens)}</b><span>tokens</span></div>
          <div><b>${custo != null ? '$' + Number(custo).toFixed(2) : '—'}</b><span>se fosse API</span></div>
        </div>
        <div class="vendel-painel-projetos">${projetos.map(([nome, s]) => `
          <div class="vendel-barra"><span></span><i style="width:${Math.max(4, (s / maior) * 100)}%"></i><em>${duracao(s)}</em></div>`).join('') || '<p>Nenhum projeto hoje ainda.</p>'}
        </div>
        <p class="vendel-painel-motivo"></p>
      </div>`;
    painelEl.querySelectorAll('.vendel-barra span').forEach((el, i) => { el.textContent = projetos[i][0]; });
    painelEl.querySelector('.vendel-painel-motivo').textContent = humor.motivo ? `Como estou: ${humor.motivo}.` : '';
    painelEl.hidden = false;
  }
  if (painelEl) painelEl.addEventListener('click', () => { painelEl.hidden = true; });

  // ---------- navegacao e repouso ----------
  const container = document.getElementById('container-horizontal');
  function indiceTela() {
    if (!container) return -1;
    return Math.round(container.scrollLeft / (container.clientWidth || window.innerWidth));
  }
  function indiceVendel() {
    return container ? [...container.querySelectorAll('.tela')].indexOf(secao) : -1;
  }
  function naTelaVendel() { return indiceTela() === indiceVendel(); }
  function irParaVendel() { secao.scrollIntoView({ behavior: 'smooth', inline: 'start' }); }

  // Sem pulo automatico: o painel fica na tela que o dono deixou (decisao do dono).
  let toqueEnviadoEm = 0;
  const marcarToque = () => {
    ultimoToque = Date.now();
    if (ultimoToque - toqueEnviadoEm > 30000) { toqueEnviadoEm = ultimoToque; enviarWs({ tipo: 'toque' }); }
  };
  document.addEventListener('pointerdown', marcarToque, true);
  document.addEventListener('touchstart', marcarToque, { capture: true, passive: true });
  setInterval(() => {
    conferirFaixa();
    conferirPresenca();
    if (falaEl && !falaEl.hidden && Date.now() > falaAte && especial !== 'falando') falaEl.hidden = true;
    if (forma > 0 && Date.now() - formaUsoEm > 10 * 60000) {  // a transformacao cansa
      forma = 0; guardar('vendel_forma', '0'); desenharBotoes();
      if (naTelaVendel()) mostrarFala('Cansei… voltei para a forma base.', 4000);
    }
  }, 1000);

  // toque curto num Vendel = carinho; segurar = resumo do dia
  let segurar = null, inicioToque = null;
  secao.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest('.vendel-controle, .vendel-dock, .vendel-painel, .vendel-pergunta, .vendel-digitar')) return;
    inicioToque = { x: e.clientX, y: e.clientY, t: Date.now() };
    clearTimeout(segurar);
    segurar = setTimeout(() => { inicioToque = null; abrirPainel(); }, 650);
  });
  secao.addEventListener('pointermove', (e) => {
    if (inicioToque && Math.hypot(e.clientX - inicioToque.x, e.clientY - inicioToque.y) > 12) { clearTimeout(segurar); inicioToque = null; }
  });
  secao.addEventListener('pointerup', (e) => {
    clearTimeout(segurar);
    if (!inicioToque) return;
    inicioToque = null;
    if (e.target && e.target.closest('.vendel-controle, .vendel-dock, .vendel-painel, .vendel-pergunta, .vendel-digitar')) return;
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const x = e.clientX - r.left - ox;
    const y = e.clientY - r.top - oy;
    const tolerancia = Math.max(30, Math.min(90, ultimoSlotW * 0.4));
    let melhor = null, dist = tolerancia;
    for (const v of vendels.values()) {
      if (v.morte || v.cx == null) continue;
      const meioY = (v.cy == null ? base : v.cy) - (v.altura || 60) * 0.35;
      const dy = Math.max(0, Math.abs(meioY - y) - (v.altura || 60) * 0.45);
      const d = Math.hypot((v.cxDesenho ?? v.cx) - x, dy);
      if (d < dist) { dist = d; melhor = v; }
    }
    if (melhor) {
      melhor.carinhoAte = Date.now() + 1400; vibrar(15);
      enviarWs({ tipo: 'carinho' });
      setTimeout(() => talvezPerguntar(), 2500);
    }
  });
  secao.addEventListener('pointercancel', () => { clearTimeout(segurar); inicioToque = null; });

  // ---------- desenho ----------
  const rotulos = new Map(); // id -> div
  function textoRotulo(v, mostra) {
    if (v.id === '_eu') {
      const linha = mostra === 'dormindo' ? 'dormindo' : (HUMOR_ROTULO[humor.estado] || 'tranquilo');
      return { nome: 'Vendel', linha };
    }
    const ativ = v.dados && v.dados.atividade;
    const desde = Date.parse(v.dados.desde || '');
    const ha = Number.isFinite(desde) ? ` · ${duracao((Date.now() - desde) / 1000)}` : '';
    const nome = (v.dados.tipo === 'ajudante' ? 'ajudante · ' : '') + (v.dados.projeto || '?');
    const extra = mostra === 'concluido' || mostra === 'dormindo' ? '' : ha;
    const rotuloTexto = (ativ && ROTULO[ativ]) ? ROTULO[ativ] : (ROTULO[mostra] || mostra);
    return { nome, linha: rotuloTexto + extra };
  }

  // ---------- grade: todos aparecem; com muitos, em várias linhas e menores ----------
  const TOPO = 30;   // espaço do resumo e da hora
  function posicionar(lista) {
    const n = Math.max(1, lista.length);
    const linhas = n <= 4 ? 1 : n <= 8 ? 2 : n <= 15 ? 3 : 4;
    const cols = Math.ceil(n / linhas);
    const slotW = W / cols;
    const rotH = linhas > 1 ? 28 : 36;
    const alturaLinha = linhas > 1 ? (H - TOPO) / linhas : H;
    const altura = linhas > 1 ? Math.min(alturaLinha * 0.5, slotW * 0.5, 148) : Math.min(H * 0.42, slotW * 0.50, 148);
    lista.forEach((v, i) => {
      const lin = Math.floor(i / cols), col = i % cols;
      const naLinha = Math.min(cols, n - lin * cols);
      const alvoX = slotW * (col + 0.5) + (cols - naLinha) * slotW / 2;   // última linha fica no meio
      const alvoY = linhas > 1 ? TOPO + alturaLinha * (lin + 1) - rotH - 4 : base;
      v.cx = v.cx == null ? alvoX : v.cx + (alvoX - v.cx) * 0.15;
      v.cy = v.cy == null ? alvoY : v.cy + (alvoY - v.cy) * 0.15;
      v.altura = v.altura == null ? altura : v.altura + (altura - v.altura) * 0.15;
      v.lin = lin; v.col = col;
    });
    return { linhas, cols, slotW };
  }

  // ---------- convivência: com mais de um, eles se olham, conversam e comemoram juntos ----------
  let encontro = null;   // { a, b, inicio, ate }: dois vizinhos batendo papo
  let proxEncontro = Date.now() + 4000;
  const FESTA = new Set(['concluido', 'teste_ok']);
  const PREOCUPA = new Set(['erro', 'precisa']);
  function vizinhosDe(v, lista) {
    return lista.filter((o) => o !== v && o.lin === v.lin && Math.abs(o.col - v.col) === 1);
  }
  function conviver(lista, grade, agora) {
    for (const v of lista) v.social = null;
    if (lista.length < 2) { encontro = null; return; }
    const lado = (de, para) => Math.sign(para.cx - de.cx) || 1;
    const cenaDe = (v) => (v.dados && v.dados.atividade && FESTA.has(v.dados.atividade)) ? v.dados.atividade
      : (v.dados && v.dados.atividade === 'erro') ? 'erro' : v.mostra;

    // alguém terminou ou deu erro / pediu ajuda: os vizinhos olham para ele (e comemoram se terminou)
    for (const v of lista) {
      const c = cenaDe(v);
      if (!FESTA.has(c) && !PREOCUPA.has(c)) continue;
      for (const o of vizinhosDe(v, lista)) {
        if (o.mostra === 'dormindo' || FESTA.has(cenaDe(o)) || PREOCUPA.has(cenaDe(o))) continue;
        o.social = FESTA.has(c) ? { olhar: lado(o, v), festa: true } : { olhar: lado(o, v), preocupado: true };
      }
    }

    // bate-papo de tempos em tempos entre dois vizinhos que não estão ocupados com aviso
    const livre = (v) => v.mostra !== 'dormindo' && !PREOCUPA.has(cenaDe(v)) && !FESTA.has(cenaDe(v)) && !v.social;
    if (encontro && (agora > encontro.ate || !lista.includes(encontro.a) || !lista.includes(encontro.b)
        || !livre(encontro.a) || !livre(encontro.b))) {
      encontro = null;
      proxEncontro = agora + 8000 + Math.random() * 12000;
    }
    if (!encontro && agora > proxEncontro) {
      const pares = [];
      for (const v of lista) for (const o of vizinhosDe(v, lista)) if (o.col > v.col && livre(v) && livre(o)) pares.push([v, o]);
      if (pares.length) {
        const [a, b] = pares[Math.floor(Math.random() * pares.length)];
        encontro = { a, b, inicio: agora, ate: agora + 4500 + Math.random() * 3000 };
      } else proxEncontro = agora + 5000;
    }
    if (encontro) {
      const vezA = Math.floor((agora - encontro.inicio) / 1300) % 2 === 0;
      encontro.a.social = { olhar: lado(encontro.a, encontro.b), conversa: true, vez: vezA };
      encontro.b.social = { olhar: lado(encontro.b, encontro.a), conversa: true, vez: !vezA };
    }
  }

  let visivel = false;
  const calmo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const QUADRO_MS = calmo ? 250 : 15;
  let ultimoQuadro = 0;

  function quadro(agora) {
    requestAnimationFrame(quadro);
    if (!visivel || document.hidden || agora - ultimoQuadro < QUADRO_MS) return;
    const dt = ultimoQuadro ? Math.min(0.05, Math.max(0.001, (agora - ultimoQuadro) / 1000)) : 0.016;
    ultimoQuadro = agora;
    if (!W && !dimensionar()) return;
    const t = agora / 1000;
    const relogio = Date.now();
    const hora = new Date().getHours();
    const madrugada = hora >= 23 || hora < 6;

    // OLED: a cena inteira passeia 2 px a cada minuto
    const minuto = Math.floor(relogio / 60000);
    ox = [0, 1, 2, 1, 0, -1, -2, -1][minuto % 8];
    oy = [0, -1, 0, 1][Math.floor(minuto / 8) % 4];

    const ativos = [...vendels.values()].filter((v) => !v.morte);
    const algumAtivo = ativos.some((v) => ATIVOS.has(v.dados.estado) || v.dados.estado === 'precisa');
    const conversando = especial && relogio < especialAte;
    const parado = relogio - Math.max(ultimaMudanca, ultimoToque);
    const dormir = !algumAtivo && !conversando && (parado > DORMIR_MS || (madrugada && parado > REPOUSO_MS));

    const lista = ativos.slice(0, MAX_VISIVEIS);
    const grade = posicionar(lista);
    const slotW = grade.slotW;
    ultimoSlotW = slotW;
    conviver(lista, grade, relogio);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const v of vendels.values()) {
      if (v.morte && relogio - v.morte > 650) { vendels.delete(v.id); continue; }
      if (v.cx == null) continue;
      if (!v.morte && !lista.includes(v)) continue;
      const novoMostra = dormir && !ATIVOS.has(v.dados.estado) ? 'dormindo' : v.dados.estado;
      if (novoMostra !== v.mostra) {
        const antes = v.mostra;
        if ((antes === 'dormindo' || antes === 'ocioso') && (ATIVOS.has(novoMostra) || novoMostra === 'precisa')) {
          v.sustoAte = relogio + 200;
        }
        if (antes === 'lendo' && (ATIVOS.has(novoMostra) || novoMostra === 'concluido')) {
          v.achouAte = relogio + 450;
        }
        v.ultimoMostra = antes;
        v.mostra = novoMostra;
        v.entrouEstadoEm = relogio;
      }
      const ativAtual = v.dados && v.dados.atividade;
      if (ativAtual !== v.ultimaAtividade) {
        if (ativAtual === 'erro') {
          v.errosSeguidos = (v.errosSeguidos || 0) + 1;
        } else if (ativAtual && ativAtual !== 'erro') {
          v.errosSeguidos = 0;
        }
        v.ultimaAtividade = ativAtual;
      }
      if (novoMostra === 'concluido' || novoMostra === 'ocioso') {
        v.errosSeguidos = 0;
      }
      desenhar(v, t, dt, relogio, slotW, v === lista[0]);
    }

    const presentes = new Set();
    for (const v of lista) {
      presentes.add(v.id);
      let el = rotulos.get(v.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'vendel-rotulo';
        el.innerHTML = '<b></b><span></span>';
        rotulosEl.appendChild(el);
        rotulos.set(v.id, el);
      }
      const { nome, linha } = textoRotulo(v, v.mostra);
      if (el.firstChild.textContent !== nome) el.firstChild.textContent = nome;
      if (el.lastChild.textContent !== linha) el.lastChild.textContent = linha;
      el.dataset.estado = v.mostra;
      el.style.left = `${(v.cx / W) * 100}%`;
      el.style.top = `${Math.round(v.cy + 3)}px`;
      el.style.maxWidth = `${Math.max(40, Math.floor(slotW - 6))}px`;
    }
    for (const [id, el] of rotulos) if (!presentes.has(id)) { el.remove(); rotulos.delete(id); }
    rotulosEl.dataset.extras = '';
    rotulosEl.classList.toggle('compacto', grade.linhas > 1);

    if (resumoEl) {
      const n = resumo.concluidas || 0, s = resumo.trabalhando_s || 0;
      const txt = n || s ? `hoje: ${n} ${n === 1 ? 'tarefa' : 'tarefas'} · ${duracao(s)} de IA` : '';
      if (resumoEl.textContent !== txt) resumoEl.textContent = txt;
    }
    if (horaEl) {
      const d = new Date();
      const txt = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      if (horaEl.textContent !== txt) horaEl.textContent = txt;
    }
    camada.style.transform = `translate(${ox}px, ${oy}px)`;
    secao.classList.toggle('noite', (madrugada || dormir) && !conversando);
    const ouvindo = conversando && especial === 'ouvindo';
    const pensando = conversando && (especial === 'pensandoVoz' || especial === 'perguntando');
    secao.classList.toggle('ouvindo', ouvindo);
    secao.classList.toggle('pensando', pensando && !ouvindo);
    const nomeMic = secao.querySelector('.vendel-mic-nome');
    const txtMic = ouvindo ? 'Ouvindo…' : (escutando ? 'Preparando…' : (pensando ? 'Pensando…' : (especial === 'falando' && conversando ? 'Falando…' : 'Falar')));
    if (nomeMic && nomeMic.textContent !== txtMic) nomeMic.textContent = txtMic;
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((itens) => {
      for (const it of itens) visivel = it.intersectionRatio > 0.3;
    }, { threshold: [0, 0.3, 1] }).observe(secao);
  } else visivel = true;
  window.addEventListener('resize', () => { W = 0; });

  atualizar({ sessoes: [], hoje: resumo });
  requestAnimationFrame(quadro);
  window.Vendel = { atualizar, irPara: irParaVendel, falar: falarAlto };
})();
