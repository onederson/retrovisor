/**
 * Hands Interaction SDK (Quest 3 / Meta ISDK)
 * Implementa modos espaciais (Ray, Poke, Grab, Distance Grab, Locomocao),
 * poses com Mirrored HGI, dissociacao Z com Touch Limiting, Best Hover,
 * feedback sonoro via Web Audio API, telemetria e bancada interativa.
 */
(function () {
  'use strict';

  // SVGs otimizados das poses da mao (desenhados com verde OLED)
  const POSES_SVG = {
    aberta: '<svg viewBox="0 0 24 24"><path d="M6 14V7a1.5 1.5 0 0 1 3 0v6M9 7V4a1.5 1.5 0 0 1 3 0v9M12 5V3a1.5 1.5 0 0 1 3 0v10M15 7a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6H9a6 6 0 0 1-5.4-3.4L2 13a1.5 1.5 0 0 1 2.6-1.5L6 14"/></svg>',
    apontar: '<svg viewBox="0 0 24 24"><path d="M10 11V3a1.5 1.5 0 0 1 3 0v9M13 10a1.5 1.5 0 0 1 3 0v2M16 11a1.5 1.5 0 0 1 3 0v3a6 6 0 0 1-6 6H8a6 6 0 0 1-5.4-3.4L1 14a1.5 1.5 0 0 1 2.6-1.5L6 15"/></svg>',
    pinca: '<svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="4"/><path d="M14 10a1.5 1.5 0 0 1 3 0v3a5 5 0 0 1-5 5H9a5 5 0 0 1-4.5-2.8L3 13a1.5 1.5 0 0 1 2.6-1.5L7 14"/></svg>',
    punho: '<svg viewBox="0 0 24 24"><rect x="5" y="8" width="14" height="11" rx="4"/><path d="M8 8V6a2 2 0 0 1 4 0v2M12 8V6a2 2 0 0 1 4 0v2"/></svg>',
    joinha: '<svg viewBox="0 0 24 24"><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3M14 9V4a2 2 0 0 0-2-2l-4 9v11h11a2 2 0 0 0 2-1.7l1.4-8A2 2 0 0 0 20.4 10H14"/></svg>',
    nenhuma: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>'
  };

  // AudioContext para feedback sonoro tatil
  let audioCtx = null;
  function obterAudioContexto() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tocarSom(tipo) {
    if (HandsISDK.config.som_feedback === false) return;
    try {
      const ctx = obterAudioContexto();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (tipo === 'hover') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.exponentialRampToValueAtTime(1200, t + 0.03);
        gain.gain.setValueAtTime(0.04, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
        osc.start(t);
        osc.stop(t + 0.04);
      } else if (tipo === 'tap') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(540, t);
        osc.frequency.exponentialRampToValueAtTime(220, t + 0.06);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        osc.start(t);
        osc.stop(t + 0.065);
      } else if (tipo === 'poke') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320, t);
        osc.frequency.exponentialRampToValueAtTime(140, t + 0.08);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.start(t);
        osc.stop(t + 0.085);
      } else if (tipo === 'grab') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.linearRampToValueAtTime(560, t + 0.07);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        osc.start(t);
        osc.stop(t + 0.08);
      } else if (tipo === 'long_press') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.14);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.start(t);
        osc.stop(t + 0.16);
      } else if (tipo === 'locomocao') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.exponentialRampToValueAtTime(380, t + 0.10);
        gain.gain.setValueAtTime(0.10, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
        osc.start(t);
        osc.stop(t + 0.11);
      }
    } catch (e) {}
  }

  // Estado interno do Interaction SDK
  const HandsISDK = {
    ativo: false,
    hudAberto: false,
    ultimoSeq: -1,
    ultimoEventoSeq: -1,
    ultimoGestoDinamicoSeq: -1,
    _gestoProcessadoNaFila: false,
    ultimoAlvoHover: null,
    alvoTravado: null,
    ancoraGrab: null,
    acumuladoDy: 0,
    acumuladoVol: null,
    config: {
      destino: 'painel',
      metodo_distance_grab: 'anchor_at_hand',
      estilo_locomocao: 'snap',
      mao_preferida: 'auto',
      som_feedback: true,
      limiar_poke: 0.72
    },
    estadoMao: null
  };

  // Cache dos elementos do DOM
  let elOverlay = null;
  let elRaySvg = null;
  let elRayLinha = null;
  let elMagnetLinha = null;
  let elCursor = null;
  let elZAnel = null;
  let elTouchBadge = null;
  let elLongpressAnel = null;
  let elPoseIcone = null;
  let elGhost = null;
  let elLocomocaoBarra = null;
  let elLocModo = null;
  let elLocIndicador = null;

  // HUD
  let elHud = null;
  let elBtnHud = null;
  let elBtnFecharHud = null;
  let elTeleModo = null;
  let elTelePose = null;
  let elTeleMao = null;
  let elTeleZ = null;
  let elTeleEvento = null;
  let elCfgDestino = null;
  let elCfgDistGrab = null;
  let elCfgLocomocao = null;
  let elCfgMao = null;
  let elCfgSom = null;

  function inicializarDom() {
    elOverlay = document.getElementById('hands-overlay');
    elRaySvg = document.getElementById('hands-ray-svg');
    elRayLinha = document.getElementById('hands-ray-linha');
    elMagnetLinha = document.getElementById('hands-magnet-linha');
    elCursor = document.getElementById('hands-cursor');
    elZAnel = document.getElementById('hands-z-anel');
    elTouchBadge = document.getElementById('hands-touch-badge');
    elLongpressAnel = document.getElementById('hands-longpress-anel');
    elPoseIcone = document.getElementById('hands-pose-icone');
    elGhost = document.getElementById('hands-ghost');
    elLocomocaoBarra = document.getElementById('hands-locomocao-barra');
    elLocModo = document.getElementById('hands-loc-modo');
    elLocIndicador = document.getElementById('hands-loc-indicador');

    elHud = document.getElementById('hands-hud');
    elBtnHud = document.getElementById('botao-hands-hud');
    elBtnFecharHud = document.getElementById('hands-hud-fechar');
    elTeleModo = document.getElementById('tele-modo');
    elTelePose = document.getElementById('tele-pose');
    elTeleMao = document.getElementById('tele-mao');
    elTeleZ = document.getElementById('tele-z');
    elTeleEvento = document.getElementById('tele-evento');
    elCfgDestino = document.getElementById('cfg-destino-controle');
    elCfgDistGrab = document.getElementById('cfg-distance-grab');
    elCfgLocomocao = document.getElementById('cfg-estilo-locomocao');
    elCfgMao = document.getElementById('cfg-mao-pref');
    elCfgSom = document.getElementById('cfg-som-feedback');

    if (elBtnHud) {
      elBtnHud.addEventListener('click', alternarHud);
    }
    if (elBtnFecharHud) {
      elBtnFecharHud.addEventListener('click', fecharHud);
    }

    // Long press no botao de gestos abre o HUD
    const btnGestos = document.getElementById('botao-gestos');
    if (btnGestos) {
      let timerLongPress = null;
      btnGestos.addEventListener('pointerdown', () => {
        timerLongPress = setTimeout(() => {
          abrirHud();
          tocarSom('long_press');
        }, 500);
      });
      const limparTimer = () => { if (timerLongPress) { clearTimeout(timerLongPress); timerLongPress = null; } };
      btnGestos.addEventListener('pointerup', limparTimer);
      btnGestos.addEventListener('pointerleave', limparTimer);
      btnGestos.addEventListener('pointercancel', limparTimer);
    }

    // Bancada de simulacao interativa
    vincularBotaoSim('btn-sim-ray', () => simularInteracao('ray'));
    vincularBotaoSim('btn-sim-poke', () => simularInteracao('poke'));
    vincularBotaoSim('btn-sim-distance', () => simularInteracao('distance_grab'));
    vincularBotaoSim('btn-sim-longpress', () => simularInteracao('long_press'));
    vincularBotaoSim('btn-sim-locomocao', () => simularInteracao('locomocao'));
    vincularBotaoSim('btn-sim-joinha', () => simularInteracao('joinha'));

    // Config controls
    if (elCfgDestino) {
      elCfgDestino.addEventListener('change', () => enviarConfig({ destino: elCfgDestino.value }));
    }
    if (elCfgDistGrab) {
      elCfgDistGrab.addEventListener('change', () => enviarConfig({ metodo_distance_grab: elCfgDistGrab.value }));
    }
    if (elCfgLocomocao) {
      elCfgLocomocao.addEventListener('change', () => enviarConfig({ estilo_locomocao: elCfgLocomocao.value }));
    }
    if (elCfgMao) {
      elCfgMao.addEventListener('change', () => enviarConfig({ mao_preferida: elCfgMao.value }));
    }
    if (elCfgSom) {
      elCfgSom.addEventListener('change', () => enviarConfig({ som_feedback: elCfgSom.checked }));
    }
  }

  function vincularBotaoSim(id, fn) {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', fn);
  }

  function abrirHud() {
    HandsISDK.hudAberto = true;
    if (elHud) elHud.hidden = false;
    if (elBtnHud) elBtnHud.classList.add('aberto');
  }

  function fecharHud() {
    HandsISDK.hudAberto = false;
    if (elHud) elHud.hidden = true;
    if (elBtnHud) elBtnHud.classList.remove('aberto');
  }

  function alternarHud() {
    if (HandsISDK.hudAberto) fecharHud();
    else abrirHud();
  }

  async function enviarConfig(dados) {
    Object.assign(HandsISDK.config, dados);
    if (window.painelHands && typeof window.painelHands.comToken === 'function') {
      try {
        await fetch(window.painelHands.comToken('/gestos/config'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dados)
        });
      } catch (e) {}
    }
  }

  // Ripple visual luminoso (verde OLED ou ambar no longo)
  function dispararRipple(x, y, expandido) {
    if (!elOverlay) return;
    const rip = document.createElement('div');
    rip.className = 'hands-ripple' + (expandido ? ' expandido' : '');
    rip.style.left = x + 'px';
    rip.style.top = y + 'px';
    elOverlay.appendChild(rip);
    setTimeout(() => {
      if (rip.parentNode) rip.parentNode.removeChild(rip);
    }, expandido ? 600 : 500);
  }

  // First/Best Hover e Magnetismo ergonômico
  const SELETORES_ALVOS = [
    'button:not([disabled])',
    '.botao-stream',
    '.midia-btn',
    '#midia-volume-slider',
    '#midia-barra-progresso',
    '#energia-botao',
    '.vd-botao',
    '.ponto-pag',
    '.tabela-scroll',
    '.seletor-item',
    '#midia-capa-moldura',
    '.vendel-canvas'
  ].join(',');

  const SELETOR_GRABBABLE = '#midia-volume-slider, #midia-barra-progresso, #energia-botao, .tecla-rolavel, .tabela-scroll, #seletor-lista';

  function elementoEhVisivel(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('#hands-overlay') || el.closest('#hands-hud[hidden]')) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom >= 0 && r.top <= window.innerHeight && r.right >= 0 && r.left <= window.innerWidth;
  }

  function encontrarMelhorAlvo(px, py, modo, pressionado) {
    // Sticky Hover enquanto pressionado (para nao perder botao com micro-movimentos)
    if (pressionado && HandsISDK.alvoTravado && elementoEhVisivel(HandsISDK.alvoTravado.el)) {
      const r = HandsISDK.alvoTravado.el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      return {
        el: HandsISDK.alvoTravado.el,
        cx,
        cy,
        dist: Math.hypot(px - cx, py - cy),
        magnetismo: true,
        grabbable: Boolean(HandsISDK.alvoTravado.grabbable)
      };
    }

    const candidatos = document.querySelectorAll(SELETORES_ALVOS);
    let melhor = null;
    let menorDist = Infinity;

    // Raio ergonomico minimo: ~42px (diâmetro 84px ~ 22mm)
    const raioPadrao = 42;
    const raioExtraMagnetismo = 36; // +36px para grabbables

    for (let i = 0; i < candidatos.length; i++) {
      const el = candidatos[i];
      if (!elementoEhVisivel(el)) continue;

      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;

      // Ponto mais proximo do retangulo
      const cxClamped = Math.max(r.left, Math.min(px, r.right));
      const cyClamped = Math.max(r.top, Math.min(py, r.bottom));
      const distBorda = Math.hypot(px - cxClamped, py - cyClamped);
      const distCentro = Math.hypot(px - cx, py - cy);

      const grabbable = el.matches(SELETOR_GRABBABLE);
      const raioAlcance = grabbable || modo === 'distance_grab' ? (raioPadrao + raioExtraMagnetismo) : raioPadrao;

      const dentro = distBorda === 0 || distBorda <= raioAlcance;
      if (dentro && distCentro < menorDist) {
        menorDist = distCentro;
        melhor = {
          el,
          cx,
          cy,
          dist: distCentro,
          magnetismo: distBorda > 0,
          grabbable
        };
      }
    }

    return melhor;
  }

  function resolverAlvoInterativo(px, py, modo) {
    return (HandsISDK.alvoTravado && elementoEhVisivel(HandsISDK.alvoTravado.el) ? HandsISDK.alvoTravado.el : null) ||
           (HandsISDK.ultimoAlvoHover && elementoEhVisivel(HandsISDK.ultimoAlvoHover) ? HandsISDK.ultimoAlvoHover : null) ||
           (encontrarMelhorAlvo(px, py, modo, false)?.el || null);
  }

  // Atualizacao principal chamada por app.js a 20 Hz
  function atualizar(info) {
    if (!info) return;
    HandsISDK.ativo = Boolean(info.ativo);
    if (info.config) Object.assign(HandsISDK.config, info.config);
    if (info.destino) HandsISDK.config.destino = info.destino;

    const mao = info.mao || {};
    HandsISDK.estadoMao = mao;
    atualizarCalibracao(info, mao);

    // Atualiza telemetria no HUD
    if (HandsISDK.hudAberto) {
      atualizarTelemetria(info, mao);
    }

    // Se ativo e mao visivel e nao inativo, renderiza camada espacial ANTES dos eventos
    if (HandsISDK.ativo && mao.visivel && mao.modo !== 'inativo') {
      renderizarCamadaEspacial(info, mao);
    }

    HandsISDK._gestoProcessadoNaFila = false;
    processarFilaEventos(info, mao);
    processarGestosDinamicos(info, mao);

    // So DEPOIS de processar eventos e gestos dinamicos limpa se inativo ou mao nao visivel
    if (!HandsISDK.ativo || !mao.visivel || mao.modo === 'inativo') {
      limparCamadaEspacial();
    }
  }

  // Aviso de calibracao: "mostre a mao aberta" ate o servidor travar na mao do usuario.
  // Estilo inline (cores escuras para OLED) para nao depender do style.css.
  let elCalib = null;
  let calibOkAte = 0;
  function criarAvisoCalibracao() {
    const caixa = document.createElement('div');
    caixa.id = 'hands-calibracao';
    caixa.setAttribute('role', 'status');
    caixa.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:9999;'
      + 'background:#000;border:2px solid #2a6f97;border-radius:18px;padding:18px 26px;'
      + 'color:#9fd8ff;font:600 22px/1.3 system-ui,sans-serif;text-align:center;'
      + 'min-width:260px;max-width:86vw;pointer-events:none;display:none;';
    caixa.innerHTML = '<div style="font-size:46px;line-height:1">✋</div>'
      + '<div class="hc-msg" style="margin-top:8px"></div>'
      + '<div style="margin-top:12px;height:8px;background:#0b2233;border-radius:4px;overflow:hidden">'
      + '<div class="hc-barra" style="height:100%;width:0;background:#3fa7d6;transition:width .1s linear"></div></div>';
    if (document.body && document.body.appendChild) document.body.appendChild(caixa);
    return caixa;
  }
  function atualizarCalibracao(info, mao) {
    const cal = mao && mao.calibracao;
    if (!info || !info.ativo || !cal) {
      if (elCalib) elCalib.style.display = 'none';
      return;
    }
    if (!elCalib) elCalib = document.getElementById('hands-calibracao') || criarAvisoCalibracao();
    if (!elCalib) return;
    const agora = performance.now();
    if (cal.estado === 'travada') {
      // Mostra "Mao reconhecida" por 1,2 s e some.
      if (HandsISDK._calibEstadoAnterior !== 'travada') calibOkAte = agora + 1200;
      HandsISDK._calibEstadoAnterior = 'travada';
      if (agora > calibOkAte) { elCalib.style.display = 'none'; return; }
    } else {
      HandsISDK._calibEstadoAnterior = cal.estado;
    }
    elCalib.style.display = 'block';
    elCalib.querySelector('.hc-msg').textContent = cal.mensagem || '';
    const prog = cal.estado === 'travada' ? 1 : Math.max(0, Math.min(1, cal.progresso || 0));
    elCalib.querySelector('.hc-barra').style.width = `${Math.round(prog * 100)}%`;
    elCalib.style.borderColor = cal.estado === 'travada' ? '#2f8f5b' : '#2a6f97';
  }

  function limparCamadaEspacial() {
    if (elCursor) elCursor.style.display = 'none';
    if (elRayLinha) { elRayLinha.setAttribute('x1', '0'); elRayLinha.setAttribute('y1', '0'); elRayLinha.setAttribute('x2', '0'); elRayLinha.setAttribute('y2', '0'); }
    if (elMagnetLinha) { elMagnetLinha.setAttribute('x1', '0'); elMagnetLinha.setAttribute('y1', '0'); elMagnetLinha.setAttribute('x2', '0'); elMagnetLinha.setAttribute('y2', '0'); }
    if (elGhost) elGhost.style.display = 'none';
    if (elLocomocaoBarra) elLocomocaoBarra.style.display = 'none';

    if (HandsISDK.ultimoAlvoHover) {
      HandsISDK.ultimoAlvoHover.classList.remove('hands-hover', 'hands-magnetismo');
      HandsISDK.ultimoAlvoHover = null;
    }
    HandsISDK.alvoTravado = null;
    HandsISDK.ancoraGrab = null;
  }

  function atualizarTelemetria(info, mao) {
    if (elTeleModo) elTeleModo.textContent = mao.modo || 'inativo';
    if (elTelePose) elTelePose.textContent = mao.pose || 'nenhuma';
    if (elTeleMao) elTeleMao.textContent = (mao.mao === 'esquerda' ? 'Esquerda (HGI)' : 'Direita');
    if (elTeleZ) {
      const zPct = Math.round((mao.z || 0) * 100);
      elTeleZ.textContent = `${zPct}% ${mao.tocado ? '· TOCADO' : '· livre'}`;
    }
    if (elTeleEvento) {
      const ev = (Array.isArray(info.eventos) && info.eventos.length > 0) ? info.eventos[info.eventos.length - 1] : (info.evento || mao.evento);
      if (ev) {
        elTeleEvento.textContent = `${ev.tipo || 'evento'} (${ev.modo || mao.modo || ''})`;
      } else if (info.ultimo && info.ultimo.direcao) {
        elTeleEvento.textContent = `gesto: ${info.ultimo.direcao}`;
      }
    }
    // Sincroniza selects se necessario
    if (elCfgDestino && elCfgDestino.value !== HandsISDK.config.destino) {
      elCfgDestino.value = HandsISDK.config.destino || 'painel';
    }
    if (elCfgDistGrab && elCfgDistGrab.value !== HandsISDK.config.metodo_distance_grab) {
      elCfgDistGrab.value = HandsISDK.config.metodo_distance_grab || 'interactable_to_hand';
    }
    if (elCfgLocomocao && elCfgLocomocao.value !== HandsISDK.config.estilo_locomocao) {
      elCfgLocomocao.value = HandsISDK.config.estilo_locomocao || 'snap';
    }
    if (elCfgSom && elCfgSom.checked !== HandsISDK.config.som_feedback) {
      elCfgSom.checked = HandsISDK.config.som_feedback !== false;
    }
  }

  function renderizarCamadaEspacial(info, mao) {
    const W = window.innerWidth;
    const H = window.innerHeight;

    const px = Math.round((mao.x ?? 0.5) * W);
    const py = Math.round((mao.y ?? 0.5) * H);
    const ox = Math.round((mao.origem_x ?? 0.5) * W);
    const oy = Math.round((mao.origem_y ?? 0.98) * H);

    // Ajusta viewBox do SVG para pixel real
    if (elRaySvg) {
      elRaySvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    }

    // 1. Ray virtual
    if (elRayLinha) {
      elRayLinha.setAttribute('x1', String(ox));
      elRayLinha.setAttribute('y1', String(oy));
      elRayLinha.setAttribute('x2', String(px));
      elRayLinha.setAttribute('y2', String(py));
    }

    // 2. Best Hover e Magnetismo
    const melhorAlvo = encontrarMelhorAlvo(px, py, mao.modo, mao.pressionado);

    if (melhorAlvo && melhorAlvo.el) {
      if (HandsISDK.ultimoAlvoHover !== melhorAlvo.el) {
        if (HandsISDK.ultimoAlvoHover) {
          HandsISDK.ultimoAlvoHover.classList.remove('hands-hover', 'hands-magnetismo');
        }
        HandsISDK.ultimoAlvoHover = melhorAlvo.el;
        HandsISDK.ultimoAlvoHover.classList.add('hands-hover');
        tocarSom('hover');
      }
      if (melhorAlvo.magnetismo) {
        melhorAlvo.el.classList.add('hands-magnetismo');
      } else {
        melhorAlvo.el.classList.remove('hands-magnetismo');
      }
      // Linha magnetica
      if (elMagnetLinha) {
        elMagnetLinha.setAttribute('x1', String(px));
        elMagnetLinha.setAttribute('y1', String(py));
        elMagnetLinha.setAttribute('x2', String(Math.round(melhorAlvo.cx)));
        elMagnetLinha.setAttribute('y2', String(Math.round(melhorAlvo.cy)));
      }
      // Se pressionado, trava para sticky hover
      if (mao.pressionado && !HandsISDK.alvoTravado) {
        HandsISDK.alvoTravado = melhorAlvo;
      }
    } else {
      if (HandsISDK.ultimoAlvoHover) {
        HandsISDK.ultimoAlvoHover.classList.remove('hands-hover', 'hands-magnetismo');
        HandsISDK.ultimoAlvoHover = null;
      }
      if (elMagnetLinha) {
        elMagnetLinha.setAttribute('x1', '0');
        elMagnetLinha.setAttribute('y1', '0');
        elMagnetLinha.setAttribute('x2', '0');
        elMagnetLinha.setAttribute('y2', '0');
      }
    }

    if (!mao.pressionado) {
      HandsISDK.alvoTravado = null;
    }

    // 3. Cursor Multi-Estado
    if (elCursor) {
      elCursor.style.display = 'grid';
      elCursor.style.transform = `translate3d(${px}px, ${py}px, 0)`;

      // Anel Z (Touch Limiting & Dissociacao Z)
      if (elZAnel) {
        const limiar = HandsISDK.config.limiar_poke || 0.72;
        const zNorm = Math.max(0, Math.min(1.0, (mao.z || 0) / limiar));
        if (mao.tocado) {
          elZAnel.classList.add('hands-tocado');
          elZAnel.style.transform = 'scale(1)';
          if (elTouchBadge) {
            const excessoPct = Math.round((mao.z_excesso || 0) * 100);
            elTouchBadge.textContent = `POKE · LIMIT +${excessoPct}%`;
          }
        } else {
          elZAnel.classList.remove('hands-tocado');
          const escala = 0.55 + zNorm * 0.45;
          elZAnel.style.transform = `scale(${escala.toFixed(3)})`;
        }
      }

      // Anel SVG Long Press (0.5s)
      if (elLongpressAnel) {
        const prog = Math.max(0, Math.min(1.0, mao.progresso_longo || 0));
        const circ = 100.53;
        elLongpressAnel.style.strokeDashoffset = String((circ * (1 - prog)).toFixed(2));
      }

      // Icone da Pose com Mirrored HGI
      if (elPoseIcone) {
        const poseNome = mao.pose && POSES_SVG[mao.pose] ? mao.pose : 'nenhuma';
        elPoseIcone.innerHTML = POSES_SVG[poseNome] || POSES_SVG.nenhuma;
        if (mao.mao === 'esquerda') {
          elPoseIcone.classList.add('espelhado');
        } else {
          elPoseIcone.classList.remove('espelhado');
        }
      }
    }

    // 4. Distance Grab (Mao fantasma, preview card ou ancora)
    renderizarDistanceGrab(mao, melhorAlvo, px, py);

    // 5. Barra de Locomocao Gated
    if (elLocomocaoBarra) {
      const locAtiva = Boolean(mao.modo === 'locomocao' || mao.locomocao_ativa);
      if (locAtiva) {
        elLocomocaoBarra.style.display = 'flex';
        if (elLocModo) {
          const estilo = (mao.estilo_locomocao || HandsISDK.config.estilo_locomocao || 'snap').toUpperCase();
          elLocModo.textContent = `LOCOMOÇÃO GATED · ${estilo}`;
        }
        if (elLocIndicador) {
          const xDesloc = Math.round(((mao.x ?? 0.5) - 0.5) * 40);
          elLocIndicador.style.transform = `translateX(${xDesloc}px)`;
        }
      } else {
        elLocomocaoBarra.style.display = 'none';
      }
    }
  }

  function renderizarDistanceGrab(mao, melhorAlvo, px, py) {
    if (!elGhost) return;
    const metodo = mao.metodo_distance_grab || HandsISDK.config.metodo_distance_grab || 'interactable_to_hand';
    const ehDistGrab = mao.modo === 'distance_grab' || (mao.arrastando && melhorAlvo && melhorAlvo.grabbable);

    if (!ehDistGrab || !melhorAlvo || !melhorAlvo.el) {
      elGhost.style.display = 'none';
      return;
    }

    elGhost.style.display = 'block';

    if (metodo === 'hand_to_interactable') {
      // Mao fantasma translúcida diretamente sobre o controle distante
      elGhost.innerHTML = '<div class="hands-ghost-mao"><svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:var(--verde);fill:none;stroke-width:2;"><path d="M7 11V7a1.5 1.5 0 0 1 3 0v4M10 7V4a1.5 1.5 0 0 1 3 0v7"/></svg></div>';
      elGhost.style.transform = `translate3d(${Math.round(melhorAlvo.cx)}px, ${Math.round(melhorAlvo.cy)}px, 0)`;
    } else if (metodo === 'interactable_to_hand') {
      // Puxa card flutuante do controle para junto do cursor da mao
      const el = melhorAlvo.el;
      let titulo = el.getAttribute('aria-label') || el.title || el.id || 'Controle';
      let valor = '';
      if (el.tagName === 'INPUT') valor = el.value;
      else if (el.id === 'midia-volume-slider') valor = `${el.value}%`;
      else if (el.id === 'energia-botao') valor = el.textContent.trim().split('\n')[0];

      const card = document.createElement('div');
      card.className = 'hands-ghost-card';
      const sp = document.createElement('span');
      sp.textContent = String(titulo || 'Controle');
      const st = document.createElement('strong');
      st.textContent = String(valor || '');
      card.appendChild(sp);
      card.appendChild(st);
      elGhost.innerHTML = '';
      elGhost.appendChild(card);
      elGhost.style.transform = `translate3d(${px + 24}px, ${py - 20}px, 0)`;
    } else if (metodo === 'anchor_at_hand') {
      // Exibe ponto ancora e vetor de deslocamento
      if (!HandsISDK.ancoraGrab) {
        HandsISDK.ancoraGrab = { x: px, y: py };
      }
      elGhost.innerHTML = '<div class="hands-ghost-ancora"></div>';
      elGhost.style.transform = `translate3d(${HandsISDK.ancoraGrab.x}px, ${HandsISDK.ancoraGrab.y}px, 0)`;
    }
  }

  // Processamento e execucao da fila de eventos
  function processarFilaEventos(info, mao) {
    const seqServidor = Number(info.evento_seq || 0);
    if (HandsISDK.ultimoEventoSeq === -1) {
      HandsISDK.ultimoEventoSeq = seqServidor;
      return;
    }
    if (seqServidor < HandsISDK.ultimoEventoSeq) {
      HandsISDK.ultimoEventoSeq = 0;
    }

    let lista = [];
    if (Array.isArray(info.eventos)) {
      lista = info.eventos;
    } else if (info.evento || mao.evento) {
      lista = [Object.assign({ seq: seqServidor }, info.evento || mao.evento)];
    }

    if (!lista.length) return;

    const W = window.innerWidth;
    const H = window.innerHeight;

    for (let i = 0; i < lista.length; i++) {
      const ev = lista[i];
      if (!ev) continue;
      const evSeq = Number(ev.seq || seqServidor || 0);
      if (evSeq > 0 && evSeq <= HandsISDK.ultimoEventoSeq) {
        continue;
      }
      if (evSeq > 0) {
        HandsISDK.ultimoEventoSeq = evSeq;
      }

      if (ev.tipo === 'gesto' && ev.gesto) {
        HandsISDK._gestoProcessadoNaFila = true;
        executarGestoDinamico(ev.gesto, Boolean(ev.simulado));
        continue;
      }

      const px = Math.round((ev.x ?? mao.x ?? 0.5) * W);
      const py = Math.round((ev.y ?? mao.y ?? 0.5) * H);

      const tipo = ev.tipo;
      const modo = ev.modo || mao.modo;

      // 1. Tap (Ray ou Poke)
      if (tipo === 'tap') {
        executarTap(px, py, modo, Boolean(ev.simulado));
      }
      // 2. Long Press (0.5s)
      else if (tipo === 'long_press') {
        executarLongPress(px, py, modo, Boolean(ev.simulado));
      }
      // 3. Distance Grab, Direct Grab e Poke Scroll
      else if (tipo === 'grab_inicio' || tipo === 'grab_mover' || tipo === 'grab_fim' || tipo === 'poke_scroll') {
        executarGrabScroll(tipo, ev, px, py);
      }
      // 4. Pose Gated (Joinha)
      else if (tipo === 'pose' && ev.pose === 'joinha') {
        executarPoseJoinha(Boolean(ev.simulado));
      }
      // 5. Locomocao
      else if (tipo === 'locomocao') {
        executarLocomocao(ev);
      }
    }
  }

  function processarGestosDinamicos(info, mao) {
    if (info.gesto_dinamico_seq !== undefined && info.gesto_dinamico_seq !== null) {
      const gSeq = Number(info.gesto_dinamico_seq);
      if (HandsISDK.ultimoGestoDinamicoSeq === -1) {
        HandsISDK.ultimoGestoDinamicoSeq = gSeq;
        return;
      }
      if (gSeq < HandsISDK.ultimoGestoDinamicoSeq) {
        HandsISDK.ultimoGestoDinamicoSeq = 0;
      }
      if (gSeq > HandsISDK.ultimoGestoDinamicoSeq) {
        HandsISDK.ultimoGestoDinamicoSeq = gSeq;
        if (!HandsISDK._gestoProcessadoNaFila) {
          const gesto = info.ultimo_gesto_dinamico || mao.gesto;
          if (gesto) {
            executarGestoDinamico(gesto);
          }
        }
      }
    }
  }

  function executarTap(px, py, modo, simulado) {
    dispararRipple(px, py, false);
    tocarSom(modo === 'poke' ? 'poke' : 'tap');

    if (HandsISDK.config.destino === 'android' && !simulado) {
      return;
    }

    const alvo = resolverAlvoInterativo(px, py, modo);
    if (!alvo) return;

    if (alvo.classList.contains('vendel-canvas') || alvo.id === 'vendel-canvas') {
      if (window.painelEnviar) window.painelEnviar({ tipo: 'carinho' });
      if (window.painelHands) window.painelHands.exibirToast('Carinho no Vendel!', true);
      return;
    }

    // Simula clique real
    alvo.click();
  }

  function executarLongPress(px, py, modo, simulado) {
    dispararRipple(px, py, true);
    tocarSom('long_press');

    if (HandsISDK.config.destino === 'android' && !simulado) {
      return;
    }

    const alvo = resolverAlvoInterativo(px, py, modo);
    if (!alvo) return;

    alvo.classList.add('hands-longpress-ativo');
    setTimeout(() => alvo.classList.remove('hands-longpress-ativo'), 250);

    // Se o alvo tiver manipulador de segurar
    if (typeof alvo._aoSegurar === 'function') {
      alvo._aoSegurar();
      return;
    }

    // Botao de gestos abre o HUD
    if (alvo.id === 'botao-gestos' || alvo.closest('#botao-gestos')) {
      abrirHud();
      return;
    }

    // Botao de energia: executa acao ou gira
    if (alvo.id === 'energia-botao') {
      alvo.click();
      if (window.painelHands) window.painelHands.exibirToast('Energia: confirmação longa', true);
      return;
    }

    // Se estiver na Tela 8 (Vendel)
    const telaVendel = document.getElementById('tela-vendel');
    const estaNaTelaVendel = telaVendel && Math.abs(telaVendel.getBoundingClientRect().left) < window.innerWidth / 2;
    if (estaNaTelaVendel || alvo.classList.contains('vendel-canvas')) {
      if (window.painelEnviar) window.painelEnviar({ tipo: 'carinho' });
      if (window.painelHands) window.painelHands.exibirToast('Pressão longa (0,5s): ação secundária', true);
      return;
    }

    // Demais botoes
    alvo.click();
    if (window.painelHands) window.painelHands.exibirToast('Pressão longa (0,5s) confirmada', true);
  }

  function executarGrabScroll(tipo, ev, px, py) {
    if (tipo === 'grab_inicio') {
      tocarSom('grab');
      HandsISDK.ancoraGrab = { x: px, y: py };
      HandsISDK.acumuladoDy = 0;
      HandsISDK.acumuladoVol = null;
      return;
    }
    if (tipo === 'grab_fim') {
      HandsISDK.acumuladoVol = null;
    }

    if (HandsISDK.config.destino === 'android' && !ev.simulado) {
      return;
    }

    const dx = ev.dx || 0;
    const dy = ev.dy || 0;
    const alvo = resolverAlvoInterativo(px, py, ev.modo || (HandsISDK.estadoMao ? HandsISDK.estadoMao.modo : 'grab'));
    if (!alvo) return;

    // 1. Slider de volume da midia
    const sliderVol = alvo.id === 'midia-volume-slider' ? alvo : (alvo.closest ? alvo.closest('#midia-volume-slider') : null);
    if (sliderVol) {
      const atual = Number(sliderVol.value || 0);
      if (HandsISDK.acumuladoVol === null) {
        HandsISDK.acumuladoVol = atual;
      }
      HandsISDK.acumuladoVol = Math.max(0, Math.min(100, HandsISDK.acumuladoVol + dx * 100));
      const novo = Math.round(HandsISDK.acumuladoVol);
      if (novo !== atual) {
        sliderVol.value = novo;
        sliderVol.dispatchEvent(new Event('input', { bubbles: true }));
        if (window.painelHands && typeof window.painelHands.enviarVolumeThrottled === 'function') {
          window.painelHands.enviarVolumeThrottled(novo);
        }
      }
      return;
    }

    // 2. Barra de progresso da midia
    const barraProg = alvo.id === 'midia-barra-progresso' ? alvo : alvo.closest('#midia-barra-progresso');
    if (barraProg && tipo === 'grab_fim') {
      const r = barraProg.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (px - r.left) / r.width));
      if (window.painelHands && typeof window.painelHands.enviarComandoMidia === 'function') {
        window.painelHands.enviarComandoMidia('posicao', pct);
      }
      return;
    }

    // 3. Botao de energia e teclas rolaveis (peso virtual com simulacao de pointerdown/move/up)
    const ehRolavel = alvo.id === 'energia-botao' || alvo.classList.contains('tecla-rolavel');
    if (ehRolavel) {
      HandsISDK.acumuladoDy += dy;
      if (Math.abs(HandsISDK.acumuladoDy) >= 0.12) {
        const deltaDirecao = HandsISDK.acumuladoDy > 0 ? 1 : -1;
        HandsISDK.acumuladoDy = 0;
        const rect = alvo.getBoundingClientRect();
        const startY = rect.top + rect.height / 2;
        const endY = startY + (deltaDirecao > 0 ? 40 : -40);
        alvo.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rect.left + rect.width / 2, clientY: startY }));
        alvo.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + rect.width / 2, clientY: endY }));
        alvo.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: rect.left + rect.width / 2, clientY: endY }));
      }
      return;
    }

    // 4. Tabelas e listas com scroll
    const elScroll = alvo.closest('.tabela-scroll') || alvo.closest('#seletor-lista');
    if (elScroll) {
      elScroll.scrollTop -= dy * 260;
    }
  }

  function executarPoseJoinha(simulado) {
    tocarSom('long_press');
    if (HandsISDK.config.destino === 'android' && !simulado) {
      return;
    }
    const telaMidia = document.getElementById('tela-midia');
    const midiaAtiva = telaMidia && Math.abs(telaMidia.getBoundingClientRect().left) < window.innerWidth / 2;
    const telaVendel = document.getElementById('tela-vendel');
    const vendelAtivo = telaVendel && Math.abs(telaVendel.getBoundingClientRect().left) < window.innerWidth / 2;

    if (midiaAtiva) {
      const btnPlay = document.getElementById('midia-btn-play');
      if (btnPlay) btnPlay.click();
    } else if (vendelAtivo) {
      if (window.painelEnviar) window.painelEnviar({ tipo: 'carinho' });
      if (window.painelHands) window.painelHands.exibirToast('👍 Joinha: carinho no Vendel', true);
    } else {
      if (window.painelHands) window.painelHands.exibirToast('👍 Pose Joinha confirmada', true);
    }
  }

  function executarGestoDinamico(gesto, simulado) {
    if (HandsISDK.config.destino === 'android' && !simulado) {
      return;
    }
    if (gesto === 'aceno') {
      const overlayApagar = document.getElementById('overlay-apagar-tela');
      if (overlayApagar && overlayApagar.classList.contains('ativo')) {
        overlayApagar.click();
        return;
      }
      const telaVendel = document.getElementById('tela-vendel') || document.querySelectorAll('.tela')[7];
      if (telaVendel) telaVendel.scrollIntoView({ behavior: 'smooth' });
      if (window.painelHands) window.painelHands.exibirToast('👋 Aceno: chamando Vendel', true);
    } else if (gesto === 'cima' || gesto === 'baixo') {
      const listaOuTabela = Array.from(document.querySelectorAll('.tabela-scroll, #seletor-lista')).find(elementoEhVisivel);
      if (listaOuTabela) {
        const dir = gesto === 'cima' ? -1 : 1;
        listaOuTabela.scrollTop += dir * 90;
        return;
      }

      const rolavel = Array.from(document.querySelectorAll('#energia-botao, .tecla-rolavel')).find(elementoEhVisivel);
      if (rolavel) {
        const rect = rolavel.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const startY = rect.top + rect.height / 2;
        const endY = startY + (gesto === 'cima' ? -45 : 45);
        rolavel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: startY, button: 0 }));
        rolavel.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx, clientY: endY, button: 0 }));
        rolavel.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx, clientY: endY, button: 0 }));
      }
    }
  }

  function executarLocomocao(ev) {
    tocarSom('locomocao');
    if (HandsISDK.config.destino === 'android' && !ev.simulado) {
      return;
    }
    const estilo = ev.estilo || ev.modo || HandsISDK.config.estilo_locomocao || 'snap';

    if (estilo === 'snap') {
      const delta = ev.delta_pagina !== undefined ? ev.delta_pagina : (ev.delta_x < 0 ? 1 : -1);
      if (window.painelHands && typeof window.painelHands.navegarPaginaRelativa === 'function') {
        window.painelHands.navegarPaginaRelativa(delta);
      }
    } else {
      const container = document.getElementById('container-horizontal');
      if (container) {
        const dx = ev.delta_x || 0;
        container.scrollLeft += -dx * container.clientWidth * 1.15;
      }
    }
  }

  // Bancada de simulacao interativa (dispara apenas via retorno do servidor/WS, sem duplicar)
  async function simularInteracao(tipo) {
    let payload = { simulado: true };

    if (tipo === 'ray') {
      payload.evento = { tipo: 'tap', modo: 'ray', x: 0.5, y: 0.5, simulado: true };
      payload.mao = { visivel: true, modo: 'ray', pose: 'pinca', x: 0.5, y: 0.5, pinch_forca: 1.0, pressionado: true };
    } else if (tipo === 'poke') {
      payload.evento = { tipo: 'tap', modo: 'poke', x: 0.5, y: 0.5, simulado: true };
      payload.mao = { visivel: true, modo: 'poke', pose: 'apontar', x: 0.5, y: 0.5, z: 0.88, z_limitado: 0.72, z_excesso: 0.16, tocado: true, pressionado: true };
    } else if (tipo === 'distance_grab') {
      payload.evento = { tipo: 'grab_mover', modo: 'distance_grab', dx: 0.15, dy: 0.0, x: 0.65, y: 0.5, simulado: true };
      payload.mao = { visivel: true, modo: 'distance_grab', pose: 'punho', x: 0.65, y: 0.5, arrastando: true, pressionado: true };
    } else if (tipo === 'long_press') {
      payload.evento = { tipo: 'long_press', modo: 'ray', x: 0.5, y: 0.5, simulado: true };
      payload.mao = { visivel: true, modo: 'ray', pose: 'pinca', x: 0.5, y: 0.5, progresso_longo: 1.0, pressionado: true };
    } else if (tipo === 'locomocao') {
      payload.evento = { tipo: 'locomocao', estilo: 'snap', modo: 'snap', delta_pagina: 1, simulado: true };
      payload.mao = { visivel: true, modo: 'locomocao', locomocao_ativa: true, pose: 'punho' };
    } else if (tipo === 'joinha') {
      payload.evento = { tipo: 'pose', pose: 'joinha', simulado: true };
      payload.mao = { visivel: true, pose: 'joinha' };
    }

    if (window.painelHands && typeof window.painelHands.comToken === 'function') {
      try {
        const resp = await fetch(window.painelHands.comToken('/gestos/simular'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const dados = await resp.json();
        if (dados && dados.ok) {
          atualizar(dados);
        }
      } catch (e) {}
    }
  }

  // Exporta API pública no window
  window.HandsISDK = {
    atualizar,
    abrirHud,
    fecharHud,
    alternarHud,
    simular: simularInteracao,
    enviarConfig,
    tocarSom,
    config: HandsISDK.config,
    get estado() { return HandsISDK; }
  };

  // Inicializacao do DOM quando pronto
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarDom);
  } else {
    inicializarDom();
  }
})();
