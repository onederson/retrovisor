/**
 * vendel-cenas.js - Coreografias narrativas longas para o personagem Vendel (Lumen).
 * Implementa setup cinematografico, beats de forja/treino/meditacao, micro-historias e transicoes organicas.
 * Exposto em window.VendelCenas (com suporte a module.exports para testes Node).
 */
(function(root) {
  'use strict';

  // =========================================================================
  // 1. Biblioteca de Easing e Arcos
  // =========================================================================

  function clamp01(x) {
    return Math.min(1, Math.max(0, x));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    const x = clamp01(t);
    return 1 - Math.pow(1 - x, 3);
  }

  function easeInExpo(t) {
    const x = clamp01(t);
    return x === 0 ? 0 : Math.pow(2, 10 * x - 10);
  }

  function easeOutBack(t) {
    const x = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function easeOutElastic(t) {
    const x = clamp01(t);
    if (x === 0) return 0;
    if (x === 1) return 1;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
  }

  function easeInOutSine(t) {
    const x = clamp01(t);
    return -(Math.cos(Math.PI * x) - 1) / 2;
  }

  function arco(cx, cy, rx, ry, angInicio, angFim, t) {
    const p = clamp01(t);
    const ang = angInicio + (angFim - angInicio) * p;
    return [cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry];
  }

  /**
   * resolverChaveCena(sit, ativ, v)
   * Mapeia o estado (sit) e atividade (ativ) para a chave canonica da cena.
   */
  function resolverChaveCena(sit, ativ, v) {
    const s = sit || '';
    const a = ativ || '';

    if (a === 'erro') return 'erro';
    if (a === 'cooldown') return 'cooldown';
    if (a === 'testando') return 'testando';
    if (a === 'teste_ok') return 'teste_ok';
    if (a === 'arquiteto') return 'arquiteto';
    if (a === 'pescando') return 'pescando';
    if (a === 'enviando') return 'enviando';
    if (a === 'bibliotecario' && s === 'lendo') return 'bibliotecario';
    if (a === 'academia') return 'academia';

    if (s === 'executando' || s === 'trabalhando' || a === 'executando' || a === 'trabalhando') {
      return 'academia';
    }
    if (s === 'pensandoVoz' || a === 'pensandoVoz') {
      return 'pensando';
    }

    return s || 'ocioso';
  }

  /**
   * Helper interno umaVez(rig, chaveEvento)
   * Garante que eventos pontuais disparem apenas 1 vez por ciclo/iteracao.
   */
  function umaVez(rig, chaveEvento) {
    if (!rig) return false;
    if (!rig.eventoDisparado) {
      rig.eventoDisparado = Object.create(null);
    }
    if (rig.eventoDisparado[chaveEvento]) {
      return false;
    }
    rig.eventoDisparado[chaveEvento] = true;
    if (rig._chavesCiclo) {
      rig._chavesCiclo.push(chaveEvento);
    }
    return true;
  }

  /**
   * Helper para controle de ciclo e limpeza de chaves de iteracoes anteriores
   */
  function gerenciarCiclo(rig, ts, setupDur, cicloDur) {
    let c = ts;
    let iter = 0;
    if (ts >= setupDur) {
      c = (ts - setupDur) % cicloDur;
      iter = Math.floor((ts - setupDur) / cicloDur);
      if (rig._iterAtual !== iter) {
        rig._iterAtual = iter;
        if (rig._chavesCiclo) {
          for (let i = 0; i < rig._chavesCiclo.length; i++) {
            delete rig.eventoDisparado[rig._chavesCiclo[i]];
          }
        }
        rig._chavesCiclo = [];
      }
    } else {
      rig._iterAtual = -1;
    }
    return { c, iter, noSetup: ts < setupDur };
  }

  /**
   * calcularAlvoCena(rig, chave, info)
   * Retorna os alvos fisicos e propriedades da cena atual.
   */
  function calcularAlvoCena(rig, chave, info) {
    if (!rig) rig = {};
    if (!info) info = {};

    const cenaChave = chave || 'ocioso';

    // Transicao de estado da cena
    if (rig.estadoAtual !== cenaChave) {
      rig.estadoAnterior = rig.estadoAtual;
      rig.estadoAtual = cenaChave;
      rig.tempoCena = 0;
      rig.eventoDisparado = Object.create(null);
      rig._iterAtual = -1;
      rig._chavesCiclo = [];
    }

    const ts = (rig.tempoCena !== undefined && Number.isFinite(Number(rig.tempoCena)))
      ? Number(rig.tempoCena)
      : 0;
    const tGlobal = (info.t !== undefined && Number.isFinite(Number(info.t)))
      ? Number(info.t)
      : ts;
    const semente = (rig.semente !== undefined && Number.isFinite(Number(rig.semente)))
      ? Number(rig.semente)
      : 0;

    // Onda organica base
    const onda = (typeof window !== 'undefined' && window.VendelFisica && window.VendelFisica.ondaOrganica)
      ? window.VendelFisica.ondaOrganica(tGlobal, semente)
      : {
          corpoY: Math.sin(tGlobal * 2),
          maoLY: Math.sin(tGlobal * 2.3 + 0.8),
          maoRY: Math.sin(tGlobal * 2.1 + 2.4),
          mascaraRot: Math.sin(tGlobal * 1.7 + 1.3),
          mantoX: Math.sin(tGlobal * 1.9 + 0.5),
        };

    // Alvo base padrao
    const alvo = {
      chave: cenaChave,
      corpoX: 0,
      corpoY: -46 + onda.corpoY * 2.5,
      sx: 1,
      sy: 1,
      corpoRot: 0,
      mascaraX: 0,
      mascaraY: -10,
      mascaraRot: onda.mascaraRot * 0.04,
      maoLX: -30,
      maoLY: -38 + onda.maoLY * 3,
      angMaoL: 0,
      maoRX: 30,
      maoRY: -38 + onda.maoRY * 3,
      angMaoR: 0,
      maoLPose: 'relaxada',
      maoRPose: 'relaxada',
      rigidezMaos: 260,
      amortMaos: 20,
      olhos: 'open',
      olharX: 0,
      olharY: 0,
      pisca: false,
      boca: 'none',
      vendado: Boolean(info.principal && info.cego),
      mantoAbertura: 1.0,
      escalaCena: 1.0,
      nucleoEnergia: 1.0,
      calor: 0,
      derretido: 0,
      frascoInclin: 0,
      glitchFrames: false,
      caudaModo: 'normal',
      caudaAlvo: null,
      caudaPonta: 'cursor',
      alfa: 1.0,
      props: null,
      emissoes: [],
      impacto: null,
    };

    // =========================================================================
    // Coreografias
    // =========================================================================

    if (cenaChave === 'digitando') {
      // 1. digitando — O Ferreiro Cibernetico (Setup 0–1.8s + Ciclo 9.7s)
      const setupDur = 1.8;
      const cicloDur = 9.7;
      const { c, noSetup } = gerenciarCiclo(rig, ts, setupDur, cicloDur);

      const bigornaX = 24;
      let bigornaSubida = 1.0;
      let marteloVisivel = true;
      let marteloAng = 0;
      let barraVisivel = true;
      let barraCalor = 1.0;
      let baldeSubida = 0;
      let jatoCauda = false;
      let fase = 'forja';

      alvo.caudaModo = 'cinto';
      alvo.maoLPose = 'segurando';
      alvo.maoRPose = 'segurando';

      if (noSetup) {
        fase = 'setup';
        bigornaSubida = easeOutBack(clamp01(ts / 1.8));
        if (ts < 0.8) {
          const p = easeInOutCubic(ts / 0.8);
          alvo.maoLX = lerp(-30, -18, p);
          alvo.maoRX = lerp(30, 18, p);
          alvo.maoLY = lerp(-38, 0, p);
          alvo.maoRY = lerp(-38, 0, p);
        } else {
          const p = easeOutBack(clamp01((ts - 0.8) / 1.0));
          alvo.maoLX = lerp(-18, -14, p);
          alvo.maoRX = lerp(18, 28, p);
          alvo.maoLY = lerp(0, -22, p);
          alvo.maoRY = lerp(0, -38, p);
        }
        marteloVisivel = ts >= 0.8;
        barraVisivel = ts >= 0.8;
        if (ts >= 0.8 && umaVez(rig, 'forja_setup_tremor')) {
          alvo.impacto = { duracaoS: 0.05, ampPx: 2, alvo: 'prop', x: 24, y: -6 };
        }
      } else {
        if (c < 2.7) {
          // Combo de Forja — 3 batidas
          fase = 'forja';
          alvo.maoLX = 6;
          alvo.maoLY = -17;
          alvo.angMaoL = 0.08;

          if (c < 1.15) {
            // Batida 1 forte (0.0–1.15s)
            if (c < 0.46) {
              // Antecipacao dramatica em arco circular (0.0–0.46s, easeOutCubic)
              const p = easeOutCubic(clamp01(c / 0.46));
              const pt = arco(6, -46, 32, 44, 0.2, -2.05, p);
              alvo.maoRX = pt[0];
              alvo.maoRY = pt[1];
              alvo.corpoRot = lerp(0, -0.20, p);
              alvo.sy = lerp(1, 1.14, p);
              alvo.sx = lerp(1, 0.89, p);
              marteloAng = lerp(0, -1.35, p);
            } else if (c < 0.71) {
              // Pausa de tensao no apice (0.46–0.71s, 250ms)
              const ptApex = arco(6, -46, 32, 44, 0.2, -2.05, 1.0);
              alvo.maoRX = ptApex[0] + Math.sin(c * 70) * 0.9;
              alvo.maoRY = ptApex[1] + Math.cos(c * 70) * 0.9;
              alvo.corpoRot = -0.20;
              alvo.sy = 1.14;
              alvo.sx = 0.89;
              marteloAng = -1.35;
              alvo.olhos = 'esforco';
            } else if (c < 0.79) {
              // Golpe explosivo em arco (0.71–0.79s, easeInExpo)
              const p = easeInExpo(clamp01((c - 0.71) / 0.08));
              alvo.rigidezMaos = 900;
              alvo.amortMaos = 16;
              const ptArco = arco(8, -46, 32, 44, -2.05, 0.75, p);
              alvo.maoRX = lerp(ptArco[0], 24, p);
              alvo.maoRY = lerp(ptArco[1], -18, p);
              marteloAng = lerp(-1.35, 0.55, p);
              alvo.corpoRot = lerp(-0.20, 0.18, p);
              alvo.sx = lerp(0.89, 1.15, p);
              alvo.sy = lerp(1.14, 0.86, p);
            } else {
              // Rebote elastico suave (0.79–1.15s, easeOutBack)
              const p = easeOutBack(clamp01((c - 0.79) / 0.36));
              alvo.maoRX = lerp(24, 28, p);
              alvo.maoRY = lerp(-18, -45, p);
              alvo.sx = lerp(1.15, 1.0, p);
              alvo.sy = lerp(0.86, 1.0, p);
              alvo.corpoRot = lerp(0.18, 0, p);
              marteloAng = lerp(0.55, 0, p);
            }

            if (c >= 0.77 && umaVez(rig, 'forja_batida_1')) {
              alvo.impacto = { duracaoS: 0.055, ampPx: 3.5, alvo: 'prop', x: 24, y: -16 };
              const coresFaisca = ['#FFFDE7', '#FFD54A', '#FF8A00'];
              for (let i = 0; i < 12; i++) {
                const ang = -Math.PI * 0.1 - (i / 11) * Math.PI * 0.8;
                const spd = 65 + (i % 4) * 35;
                alvo.emissoes.push({
                  tipo: 'faisca',
                  x: 24,
                  y: -16,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  grav: 380,
                  quica: true,
                  cor: coresFaisca[i % coresFaisca.length],
                  tam: 3,
                  vida: 0.8 + (i % 3) * 0.2,
                });
              }
              alvo.emissoes.push({
                tipo: 'onda',
                x: 24,
                y: -16,
                r: 0,
                rMax: 26,
                vida: 0.4,
                cor: '#FFFDE7',
                alpha: 0.85,
              });
            }
          } else if (c < 1.85) {
            // Batida 2 (1.15–1.85s)
            if (c < 1.45) {
              const p = easeOutCubic(clamp01((c - 1.15) / 0.30));
              const pt = arco(12, -45, 18, 24, 0.1, -1.8, p);
              alvo.maoRX = pt[0];
              alvo.maoRY = pt[1];
              alvo.corpoRot = lerp(0, -0.08, p);
              marteloAng = lerp(0, -0.5, p);
            } else if (c < 1.55) {
              const p = easeInExpo(clamp01((c - 1.45) / 0.10));
              alvo.rigidezMaos = 800;
              alvo.amortMaos = 18;
              alvo.maoRX = lerp(alvo.maoRX, 24, p);
              alvo.maoRY = lerp(alvo.maoRY, -18, p);
              alvo.corpoRot = lerp(-0.08, 0.10, p);
              marteloAng = lerp(-0.5, 0.3, p);
            } else {
              const p = easeOutBack(clamp01((c - 1.55) / 0.30));
              alvo.maoRX = lerp(24, 26, p);
              alvo.maoRY = lerp(-18, -48, p);
              alvo.corpoRot = lerp(0.10, 0, p);
              marteloAng = lerp(0.3, 0, p);
            }

            if (c >= 1.52 && umaVez(rig, 'forja_batida_2')) {
              alvo.impacto = { duracaoS: 0.035, ampPx: 2.2, alvo: 'prop', x: 24, y: -16 };
              for (let i = 0; i < 6; i++) {
                alvo.emissoes.push({
                  tipo: 'faisca',
                  x: 24,
                  y: -16,
                  vx: (Math.random() - 0.5) * 60,
                  vy: -40 - Math.random() * 30,
                  grav: 380,
                  quica: true,
                  cor: '#FFD54A',
                  tam: 3,
                  vida: 0.7,
                });
              }
            }
          } else {
            // Batida 3 (1.85–2.7s)
            if (c < 2.15) {
              const p = easeOutCubic(clamp01((c - 1.85) / 0.30));
              const pt = arco(12, -48, 18, 24, 0.1, -1.8, p);
              alvo.maoRX = pt[0];
              alvo.maoRY = pt[1];
              alvo.corpoRot = lerp(0, -0.09, p);
              marteloAng = lerp(0, -0.55, p);
            } else if (c < 2.25) {
              const p = easeInExpo(clamp01((c - 2.15) / 0.10));
              alvo.rigidezMaos = 800;
              alvo.amortMaos = 18;
              alvo.maoRX = lerp(alvo.maoRX, 24, p);
              alvo.maoRY = lerp(alvo.maoRY, -18, p);
              alvo.corpoRot = lerp(-0.09, 0.12, p);
              marteloAng = lerp(-0.55, 0.35, p);
            } else {
              const p = easeOutBack(clamp01((c - 2.25) / 0.45));
              alvo.maoRX = lerp(24, 22, p);
              alvo.maoRY = lerp(-18, -36, p);
              alvo.corpoRot = lerp(0.12, 0, p);
              marteloAng = lerp(0.35, 0, p);
            }

            if (c >= 2.22 && umaVez(rig, 'forja_batida_3')) {
              alvo.impacto = { duracaoS: 0.035, ampPx: 2.2, alvo: 'prop', x: 24, y: -16 };
              for (let i = 0; i < 6; i++) {
                alvo.emissoes.push({
                  tipo: 'faisca',
                  x: 24,
                  y: -16,
                  vx: (Math.random() - 0.5) * 60,
                  vy: -40 - Math.random() * 30,
                  grav: 380,
                  quica: true,
                  cor: '#FFD54A',
                  tam: 3,
                  vida: 0.7,
                });
              }
            }
          }
        } else if (c < 5.0) {
          // Inspecao (2.7–5.0s)
          fase = 'inspecao';
          marteloAng = 0;
          alvo.maoRX = 22;
          alvo.maoRY = -36;
          alvo.maoLX = -10;
          alvo.maoLY = -56;
          const p = (c - 2.7) / 2.3;
          alvo.mascaraRot = 0.22 * Math.sin(p * Math.PI);
          alvo.olhos = 'scan';
          barraCalor = lerp(1.0, 0.35, easeInOutSine(p));
        } else if (c < 7.4) {
          // Reaquecimento (5.0–7.4s)
          fase = 'reaquecimento';
          alvo.caudaModo = 'apontar';
          alvo.caudaAlvo = [alvo.maoLX + 6, alvo.maoLY - 4];
          jatoCauda = true;
          const p = (c - 5.0) / 2.4;
          barraCalor = lerp(0.35, 1.0, easeInOutSine(p));
          const corLuz = (info.cor && info.cor.luz) || '#00e5ff';
          alvo.emissoes.push({
            tipo: 'faisca',
            x: alvo.maoLX + 6 + (Math.random() - 0.5) * 4,
            y: alvo.maoLY - 4 + (Math.random() - 0.5) * 4,
            vx: (Math.random() - 0.5) * 30,
            vy: (Math.random() - 0.5) * 30,
            cor: Math.random() > 0.5 ? corLuz : '#FFFDE7',
            tam: 3,
            vida: 0.3,
            grav: 100,
          });
        } else {
          // Tempera (7.4–9.7s)
          fase = 'tempera';
          baldeSubida = easeOutBack(clamp01((c - 7.4) / 0.6));
          const pMergulho = easeInOutCubic(clamp01((c - 7.4) / 0.6));
          alvo.maoLX = lerp(-10, -36, pMergulho);
          alvo.maoLY = lerp(-56, 0, pMergulho);
          barraCalor = Math.max(0, 1.0 - (c - 7.6) * 1.5);
          if (c >= 7.6 && umaVez(rig, 'tempera_vapor')) {
            for (let i = 0; i < 14; i++) {
              alvo.emissoes.push({
                tipo: 'vapor',
                x: -36 + (Math.random() - 0.5) * 10,
                y: (Math.random() - 0.5) * 6,
                vx: (Math.random() - 0.5) * 26,
                vy: -35 - Math.random() * 25,
                arrasto: 0.94,
                cor: '#ffffff',
                alpha: 0.75,
                tam: 6 + Math.random() * 6,
                vida: 1.2 + Math.random() * 0.4,
              });
            }
          }
          alvo.maoRPose = 'aberta';
          const tAbano = (c - 7.6) * 7;
          const ptAbano = arco(16, -52, 16, 10, -0.8, 0.8, Math.sin(tAbano) * 0.5 + 0.5);
          alvo.maoRX = ptAbano[0];
          alvo.maoRY = ptAbano[1];
          alvo.angMaoR = Math.sin(tAbano) * 0.3;
        }
      }

      alvo.props = {
        tipo: 'ferreiro',
        bigornaX,
        bigornaSubida,
        marteloVisivel,
        marteloAng,
        barraVisivel,
        barraCalor,
        baldeSubida,
        jatoCauda,
        fase,
      };

    } else if (cenaChave === 'academia') {
      // 2. academia — Treino de Alta Intensidade (Setup 0–2.0s + Ciclo 11.0s)
      const setupDur = 2.0;
      const cicloDur = 11.0;
      const { c, noSetup } = gerenciarCiclo(rig, ts, setupDur, cicloDur);

      let faixaVisivel = true;
      let barraVisivel = true;
      let barraY = -12;
      let envergadura = 0;
      let barraNoChao = false;
      let fase = 'preparacao';

      if (noSetup) {
        fase = 'setup';
        if (ts < 1.15) {
          const p = easeInExpo(ts / 1.15);
          barraY = lerp(-120, -12, p);
          barraNoChao = false;
        } else if (ts < 1.55) {
          if (umaVez(rig, 'academia_queda_barra')) {
            alvo.impacto = { duracaoS: 0.05, ampPx: 3, alvo: 'prop', x: 0, y: -4 };
            for (let i = 0; i < 10; i++) {
              alvo.emissoes.push({
                tipo: 'po',
                x: (Math.random() - 0.5) * 44,
                y: 0,
                vx: (Math.random() - 0.5) * 50,
                vy: -15 - Math.random() * 15,
                vida: 0.8,
                cor: '#e0e0e0',
                arrasto: 0.92,
              });
            }
          }
          const p = easeOutCubic((ts - 1.15) / 0.4);
          barraY = -12 - Math.sin(p * Math.PI) * 10;
          barraNoChao = false;
        } else if (ts < 1.85) {
          const p = easeOutCubic((ts - 1.55) / 0.3);
          barraY = -12 - Math.sin(p * Math.PI) * 4;
          barraNoChao = false;
        } else {
          barraY = -12;
          barraNoChao = true;
        }
      } else {
        if (c < 2.0) {
          // Preparacao (0.0–2.0s)
          fase = 'preparacao';
          if (c < 0.4) {
            alvo.maoLX = -25;
            alvo.maoRX = 25;
            alvo.maoLY = -45;
            alvo.maoRY = -45;
          } else if (c < 0.6) {
            const p = easeOutBack(clamp01((c - 0.4) / 0.2));
            alvo.maoLX = lerp(-25, 0, p);
            alvo.maoRX = lerp(25, 0, p);
            alvo.maoLY = -48;
            alvo.maoRY = -48;
            if (c >= 0.48 && umaVez(rig, 'po_magnesio')) {
              for (let i = 0; i < 12; i++) {
                alvo.emissoes.push({
                  tipo: 'po',
                  x: 0,
                  y: -48,
                  vx: (Math.random() - 0.5) * 48,
                  vy: (Math.random() - 0.5) * 36,
                  vida: 0.8,
                  cor: '#ffffff',
                  arrasto: 0.92,
                });
              }
            }
          } else {
            alvo.corpoY = -28;
            alvo.sx = 1.22;
            alvo.sy = 0.78;
            alvo.olhos = 'esforco';
            barraY = -12;
            barraNoChao = true;
          }
        } else if (c < 5.5) {
          // Levantamento Progressivo (2.0–5.5s)
          fase = 'levantamento';
          alvo.olhos = 'esforco';
          if (c < 4.0) {
            // Fase joelho com resistencia lenta (easeInOutSine)
            const p = easeInOutSine((c - 2.0) / 2.0);
            barraY = lerp(-12, -38, p);
            alvo.corpoY = lerp(-28, -42, p);
            envergadura = p * 6;
            alvo.calor = p;
            alvo.corpoX = Math.sin(c * 60) * 1.5;
            alvo.corpoRot = Math.sin(c * 40) * 0.04;
            barraNoChao = false;
          } else {
            // Clean & Jerk
            if (c < 4.6) {
              const p = easeOutCubic((c - 4.0) / 0.6);
              barraY = lerp(-38, -52, p);
              alvo.corpoY = lerp(-42, -46, p);
              envergadura = 6 - p * 2;
            } else if (c < 4.9) {
              // Micro-agachamento real
              alvo.corpoY = -36;
              alvo.sx = 1.18;
              alvo.sy = 0.84;
              barraY = -52;
              envergadura = 4.0;
            } else {
              // Empurrao final explosivo (easeOutBack) ate barraY = -92
              const p = easeOutBack(clamp01((c - 4.9) / 0.6));
              barraY = lerp(-52, -92, p);
              alvo.corpoY = lerp(-36, -48, p);
              alvo.sy = lerp(0.84, 1.15, p);
              alvo.sx = lerp(1.18, 0.88, p);
              envergadura = 4.0;
            }
            alvo.calor = 1.0;
            barraNoChao = false;
          }
        } else if (c < 7.8) {
          // Sustentacao no Topo (5.5–7.8s)
          fase = 'topo';
          const tremor = Math.sin(c * 50) * 1.2;
          barraY = -92 + tremor;
          alvo.corpoX = tremor * 0.8;
          alvo.corpoY = -48;
          alvo.sy = 1.15;
          alvo.sx = 0.88;
          alvo.caudaModo = 'contrapeso';
          alvo.olhos = 'esforco';
          alvo.calor = 1.0;
          envergadura = 3.0;
          barraNoChao = false;

          // 3 gotas de suor deslizando da mascara (x: +/-12, y: -56)
          if (c >= 5.8 && umaVez(rig, 'suor1')) {
            alvo.emissoes.push({
              tipo: 'suor',
              x: 12,
              y: -56,
              vy: 25,
              vx: 0,
              grav: 100,
              cor: '#88ddff',
              vida: 0.8,
            });
          }
          if (c >= 6.5 && umaVez(rig, 'suor2')) {
            alvo.emissoes.push({
              tipo: 'suor',
              x: -12,
              y: -56,
              vy: 25,
              vx: 0,
              grav: 100,
              cor: '#88ddff',
              vida: 0.8,
            });
          }
          if (c >= 7.2 && umaVez(rig, 'suor3')) {
            alvo.emissoes.push({
              tipo: 'suor',
              x: 12,
              y: -56,
              vy: 25,
              vx: 0,
              grav: 100,
              cor: '#88ddff',
              vida: 0.8,
            });
          }
        } else {
          // Soltura e Recuperacao (7.8–11.0s)
          fase = 'recuperacao';
          if (c < 7.9) {
            barraY = -92;
            barraNoChao = false;
          } else if (c < 8.15) {
            const p = easeInExpo((c - 7.9) / 0.25);
            barraY = lerp(-92, -12, p);
            alvo.maoLY = lerp(-92, -70, p);
            alvo.maoRY = alvo.maoLY;
            alvo.sy = 0.84;
            alvo.sx = 1.14;
            alvo.olhos = 'sleepy';
            barraNoChao = false;
          } else if (c < 8.5) {
            if (umaVez(rig, 'quique_barra_1')) {
              alvo.impacto = { duracaoS: 0.05, ampPx: 3, alvo: 'prop', x: 0, y: -12 };
              for (let i = 0; i < 8; i++) {
                alvo.emissoes.push({
                  tipo: 'po',
                  x: (Math.random() - 0.5) * 40,
                  y: 0,
                  vx: (Math.random() - 0.5) * 45,
                  vy: -18,
                  vida: 0.7,
                  cor: '#e0e0e0',
                  arrasto: 0.92,
                });
              }
            }
            const p = easeOutCubic((c - 8.15) / 0.35);
            barraY = -12 - Math.sin(p * Math.PI) * 12;
            alvo.sy = 0.84;
            alvo.sx = 1.14;
            alvo.olhos = 'sleepy';
            barraNoChao = false;
          } else {
            barraY = -12;
            barraNoChao = true;
            envergadura = 0;
            alvo.calor = Math.max(0, 1.0 - (c - 8.5) * 1.5);
            if (umaVez(rig, 'quique_barra_2')) {
              alvo.impacto = { duracaoS: 0.03, ampPx: 1.5, alvo: 'prop', x: 0, y: -12 };
              for (let i = 0; i < 5; i++) {
                alvo.emissoes.push({
                  tipo: 'po',
                  x: (Math.random() - 0.5) * 30,
                  y: 0,
                  vx: (Math.random() - 0.5) * 30,
                  vy: -10,
                  vida: 0.5,
                  cor: '#e0e0e0',
                  arrasto: 0.92,
                });
              }
            }
            if (c < 9.2) {
              alvo.sy = 0.84;
              alvo.sx = 1.14;
              alvo.olhos = 'sleepy';
            } else if (c < 10.0) {
              const p = easeInOutSine((c - 9.2) / 0.8);
              const pt = arco(8, -58, 6, 8, -0.6, 0.4, p);
              alvo.maoRX = pt[0];
              alvo.maoRY = pt[1];
              alvo.angMaoR = -0.4;
              alvo.mascaraRot = -0.12;
              alvo.olhos = 'sereno';
            } else {
              const puloT = (c - 10.0) * 2;
              const puloY = -Math.abs(Math.sin(puloT * Math.PI)) * 8;
              alvo.corpoY = -46 + puloY;
              alvo.olhos = 'happy';
            }
          }
        }

        // FIX CRITICO: Durante todo o levantamento (c: 0.6..7.9), maos travadas na barra
        if (c >= 0.6 && c < 7.9) {
          alvo.maoLX = -22;
          alvo.maoRX = 22;
          alvo.maoLY = barraY;
          alvo.maoRY = barraY;
          alvo.rigidezMaos = 700;
          alvo.amortMaos = 24;
          alvo.maoLPose = 'segurando';
          alvo.maoRPose = 'segurando';
        }
      }

      alvo.props = {
        tipo: 'academia',
        faixaVisivel,
        barraVisivel,
        barraY,
        envergadura,
        barraNoChao,
        fase,
      };

    } else if (cenaChave === 'pensando') {
      // 3. pensando — Meditacao Orbital (Setup 0–2.2s + Ciclo 11.8s)
      const setupDur = 2.2;
      const cicloDur = 11.8;
      const { c, noSetup } = gerenciarCiclo(rig, ts, setupDur, cicloDur);

      let aneisAlpha = 0;
      let alinhamento = 0;
      let sinapseAlpha = 0;

      alvo.maoLPose = 'aberta';
      alvo.maoRPose = 'aberta';

      if (noSetup) {
        const prog = easeInOutCubic(ts / 2.2);
        alvo.mantoAbertura = lerp(1.0, 0.52, prog);
        alvo.olhos = 'sereno';
        alvo.corpoY = lerp(-46, -66, prog);
        alvo.maoLX = lerp(-30, -36, prog);
        alvo.maoRX = lerp(30, 36, prog);
      } else {
        alvo.corpoY = -66 + onda.corpoY * 1.5;
        alvo.mantoAbertura = 0.52;
        alvo.olhos = 'sereno';

        if (c < 4.8) {
          // Desconstrucao Fluida
          const prog1 = easeInOutSine(c / 4.8);
          alvo.maoLX = -36 - prog1 * 10;
          alvo.maoRX = 36 + prog1 * 10;
          alvo.angMaoL = -0.35 * prog1;
          alvo.angMaoR = 0.35 * prog1;
          aneisAlpha = Math.min(1, c / 1.5);
          alinhamento = 0;
          sinapseAlpha = 0;
        } else if (c < 8.3) {
          // Sinapses
          aneisAlpha = 1;
          alvo.maoLX = -46 + Math.sin(c * 2) * 6;
          alvo.maoRX = 46 + Math.cos(c * 2.2) * 6;
          alvo.angMaoL = Math.sin(c * 2) * 0.2;
          alvo.angMaoR = -Math.cos(c * 2.2) * 0.2;
          sinapseAlpha = Math.min(1, (c - 4.8) / 1.5);
          alinhamento = 0;
          // Token orbitando para os aneis (fora do centro/rosto)
          if (Math.sin(c * 10) > 0.8) {
            const lado = Math.random() > 0.5 ? 1 : -1;
            alvo.emissoes.push({
              tipo: 'token',
              x: lado * (28 + Math.random() * 18),
              y: alvo.corpoY + (Math.random() - 0.5) * 16,
              vx: lado * (14 + Math.random() * 14),
              vy: -14,
              vida: 1.4,
              cor: '#88ffff',
            });
          }
        } else {
          // Pulso de Clareza
          aneisAlpha = 1;
          alinhamento = Math.max(0, 1 - Math.abs(c - 9.0) / 0.7);
          sinapseAlpha = Math.max(0, 1 - (c - 9.0) / 1.5);
          if (c >= 9.0 && umaVez(rig, 'pensando_onda_clareza')) {
            alvo.impacto = { duracaoS: 0.04, ampPx: 1.8, alvo: 'prop', x: 0, y: alvo.corpoY };
            alvo.emissoes.push({
              tipo: 'onda',
              x: 0,
              y: alvo.corpoY,
              r: 0,
              rMax: 70,
              vida: 1.2,
              cor: '#ffffff',
              alpha: 0.9,
            });
            alvo.emissoes.push({
              tipo: 'onda',
              x: 0,
              y: alvo.corpoY,
              r: 0,
              rMax: 95,
              vida: 1.5,
              cor: '#88ffff',
              alpha: 0.7,
            });
          }
        }
      }

      alvo.props = {
        tipo: 'meditacao',
        aneisAlpha,
        alinhamento,
        sinapseAlpha,
        tOrbita: ts,
      };

    } else if (cenaChave === 'lendo') {
      // 4. lendo — Explorador com Lanterna de Dados (Setup 0–1.5s + Ciclo 8.5s)
      const setupDur = 1.5;
      const cicloDur = 8.5;
      const { c, noSetup } = gerenciarCiclo(rig, ts, setupDur, cicloDur);

      let coneAlpha = 1.0;
      let fachoX = 0;
      let arquivoVisivel = false;
      let arquivoNaMao = false;
      let folheando = false;

      alvo.caudaModo = 'lanterna';
      alvo.caudaPonta = 'lanterna';
      alvo.caudaAlvo = [alvo.corpoX + 34, alvo.corpoY - 14];

      if (noSetup) {
        coneAlpha = easeOutCubic(ts / 1.5);
        fachoX = alvo.corpoX + 34;
      } else {
        if (c < 3.5) {
          // Varredura
          const dir = Math.sin(c * 2);
          alvo.corpoRot = 0.18 * dir;
          alvo.corpoX = dir * Math.min(26, ((info.slotW || 200) * 0.16));
          const bob = Math.abs(Math.sin(c * 6)) * 3;
          alvo.corpoY = -46 + bob;
          fachoX = alvo.corpoX + 34 + Math.sin(c * 2.1) * 18;
          alvo.caudaAlvo = [alvo.corpoX + 26, alvo.corpoY - 10];
          alvo.olharX = dir * 0.8;
          alvo.olharY = 0.4;
        } else if (c < 6.0) {
          // Descoberta
          arquivoVisivel = true;
          fachoX = 18;
          if (c < 4.2) {
            const p = easeOutBack(clamp01((c - 3.5) / 0.7));
            alvo.corpoX = lerp(alvo.corpoX, -8, p);
            alvo.corpoY = lerp(-46, -38, p);
            alvo.sx = lerp(1.0, 1.15, p);
            alvo.sy = lerp(1.0, 0.85, p);
            alvo.olhos = 'curioso';
          } else {
            alvo.corpoY = -38;
            alvo.mascaraX = 10;
            alvo.olhos = 'curioso';
          }
          alvo.caudaAlvo = [alvo.corpoX + 26, alvo.corpoY - 10];
          if (c >= 4.8) {
            arquivoNaMao = true;
            alvo.maoLPose = 'segurando';
            alvo.maoRPose = 'segurando';
            alvo.maoLX = 12;
            alvo.maoRX = 24;
            alvo.maoLY = -36;
            alvo.maoRY = -36;
          }
        } else {
          // Absorcao
          arquivoVisivel = true;
          arquivoNaMao = true;
          folheando = true;
          alvo.maoLPose = 'segurando';
          alvo.maoRPose = 'segurando';
          alvo.maoLX = -12;
          alvo.maoRX = 12;
          alvo.maoLY = -48 + Math.sin(c * 15) * 3;
          alvo.maoRY = -48 - Math.sin(c * 15) * 3;
          alvo.olhos = 'scan';
          alvo.caudaAlvo = [alvo.corpoX + 26, alvo.corpoY - 10];
          if (Math.sin(c * 12) > 0.4) {
            alvo.emissoes.push({
              tipo: 'token',
              x: 0,
              y: -48,
              alvoX: alvo.corpoX,
              alvoY: alvo.corpoY - 10,
              vida: 0.6,
              cor: '#00e5ff',
              tam: 3,
            });
          }
        }
      }

      alvo.props = {
        tipo: 'explorador',
        coneAlpha,
        fachoX,
        arquivoVisivel,
        arquivoNaMao,
        folheando,
      };

    } else if (cenaChave === 'testando' || cenaChave === 'teste_ok') {
      // 5. testando e teste_ok — O Alquimista de Testes (Setup 0–1.8s + Ciclo 9.2s)
      const setupDur = 1.8;
      const cicloDur = 9.2;
      const { c, noSetup } = gerenciarCiclo(rig, ts, setupDur, cicloDur);

      let oculosQuique = 0;
      let mesaSubida = 1.0;
      let gotaProg = 0;
      let redemoinho = false;
      let pranchetaVis = false;
      let ouroLiquido = false;
      let checkOk = false;

      alvo.maoLPose = 'segurando';
      alvo.maoRPose = 'segurando';

      if (noSetup) {
        const p = clamp01(ts / 1.8);
        oculosQuique = (1 - easeOutElastic(p)) * 15;
        mesaSubida = easeOutBack(clamp01(ts / 1.5));
      } else {
        if (c < 3.7) {
          // Mistura Cuidadosa
          alvo.maoLX = -16;
          alvo.maoLY = -36;
          alvo.maoRX = -4;
          alvo.maoRY = -56;
          alvo.angMaoR = -0.9;
          const progGota = (c % 0.9) / 0.9;
          gotaProg = progGota;
          if (progGota > 0.7) {
            const pEncolhe = easeOutCubic((progGota - 0.7) / 0.3);
            alvo.sy = lerp(1.0, 0.92, pEncolhe);
            alvo.olhos = 'pisca_medo';
          } else {
            alvo.olhos = 'curioso';
          }
          alvo.frascoInclin = -0.3 + Math.sin(c * 4) * 0.15;
        } else if (c < 6.7) {
          // Reacao Quimica
          alvo.maoLX = -16 + Math.cos(c * 8) * 6;
          alvo.maoLY = -36 + Math.sin(c * 8) * 6;
          redemoinho = true;
          if (Math.sin(c * 10) > 0.6) {
            const simbolos = ['{}', '=>', '✓', '[]', '01'];
            alvo.emissoes.push({
              tipo: 'bolha',
              x: -16,
              y: -36,
              vy: -25,
              vx: (Math.random() - 0.5) * 10,
              texto: simbolos[Math.floor(Math.random() * 5)],
              vida: 1.0,
              cor: '#88ffaa',
            });
          }
        } else {
          // Climax Dinamico
          if (cenaChave === 'teste_ok') {
            ouroLiquido = true;
            checkOk = true;
            alvo.olhos = 'happy';
            if (c >= 6.8 && umaVez(rig, 'teste_ok_estrelas')) {
              alvo.impacto = { duracaoS: 0.04, ampPx: 2, alvo: 'prop', x: -16, y: -36 };
              for (let i = 0; i < 10; i++) {
                alvo.emissoes.push({
                  tipo: 'estrela',
                  x: (Math.random() - 0.5) * 24,
                  y: -60,
                  vy: -20,
                  cor: '#ffd700',
                  vida: 1.2,
                });
              }
            }
          } else {
            pranchetaVis = true;
            alvo.maoRX = 18;
            alvo.maoRY = -42;
            alvo.maoLX = 8;
            alvo.maoLY = -40;
            if (Math.sin(c * 8) > 0.6) {
              alvo.emissoes.push({
                tipo: 'vapor',
                x: -16,
                y: -36,
                vy: -30,
                vx: (Math.random() - 0.5) * 15,
                cor: '#ff88ff',
                vida: 0.8,
                alpha: 0.7,
              });
            }
          }
        }
      }

      alvo.props = {
        tipo: 'alquimista',
        oculosVis: true,
        oculosQuique,
        mesaSubida,
        gotaProg,
        redemoinho,
        pranchetaVis,
        ouroLiquido,
        checkOk,
        testeOk: cenaChave === 'teste_ok',
      };

    } else if (cenaChave === 'pescando') {
      // 6. pescando — Pescador de Rede (Setup 0–2.0s + Ciclo 10.0s)
      const setupDur = 2.0;
      const cicloDur = 10.0;
      const { c, noSetup } = gerenciarCiclo(rig, ts, setupDur, cicloDur);

      let portalVis = true;
      const portalX = 40;
      let linhaTensao = 0.2;
      let boiaY = 0;
      let pacoteVis = false;
      let pacoteProg = 0;
      let fase = 'espera';

      alvo.caudaModo = 'arremesso';
      alvo.caudaPonta = 'gancho';

      if (noSetup) {
        fase = 'arremesso';
        linhaTensao = 0.5;
        if (ts < 1.4) {
          const p = easeInOutCubic(ts / 1.4);
          const pt = arco(20, -60, 20, 15, -Math.PI * 0.8, Math.PI * 0.3, p);
          alvo.maoRX = pt[0];
          alvo.maoRY = pt[1];
          alvo.angMaoR = ts * 10;
        } else {
          alvo.maoRX = 30;
          alvo.maoRY = -30;
          if (umaVez(rig, 'pesca_splash_arremesso')) {
            alvo.impacto = { duracaoS: 0.04, ampPx: 2, alvo: 'prop', x: portalX, y: 0 };
            for (let i = 0; i < 10; i++) {
              alvo.emissoes.push({
                tipo: 'splash',
                x: portalX,
                y: -2,
                vx: (Math.random() - 0.5) * 40,
                vy: -30 - Math.random() * 20,
                cor: '#00ffff',
                vida: 0.8,
              });
            }
          }
        }
      } else {
        if (c < 4.5) {
          // Espera Viva
          fase = 'espera';
          alvo.corpoY = -36;
          alvo.maoLX = -10;
          alvo.maoLY = -46;
          alvo.maoRX = 20;
          alvo.maoRY = -44;
          alvo.maoRPose = 'segurando';
          boiaY = Math.sin(c * 2) * 4;
          linhaTensao = 0.2;
        } else if (c < 7.5) {
          // Fisgada!
          fase = 'fisgada';
          linhaTensao = 1.0;
          boiaY = 6;
          alvo.maoRPose = 'segurando';
          if (c < 5.2) {
            const p = easeInOutCubic((c - 4.5) / 0.7);
            alvo.corpoX = p * 8;
          } else {
            alvo.corpoX = -10;
            alvo.corpoRot = -0.28;
            alvo.sx = 1.14;
            alvo.sy = 0.88;
            alvo.olhos = 'wide';
            if (umaVez(rig, 'pesca_fisgada_impacto')) {
              alvo.impacto = { duracaoS: 0.04, ampPx: 2.5, alvo: 'prop', x: portalX, y: 0 };
            }
            if (Math.sin(c * 12) > 0.4) {
              alvo.emissoes.push({
                tipo: 'faisca',
                x: portalX,
                y: -2,
                vx: (Math.random() - 0.5) * 20,
                vy: -20,
                vida: 0.4,
                cor: '#00e5ff',
              });
            }
          }
        } else {
          // Captura
          fase = 'captura';
          alvo.corpoRot = Math.sin((c - 7.5) * 4) * 0.2;
          pacoteProg = easeOutCubic(clamp01((c - 7.5) / 1.5));
          pacoteVis = true;
          alvo.olhos = 'happy';
          alvo.maoLX = -10;
          alvo.maoRX = 10;
          alvo.maoLY = -40;
          alvo.maoRY = -40;
          alvo.maoLPose = 'segurando';
          alvo.maoRPose = 'segurando';
          if (c >= 8.5 && umaVez(rig, 'pesca_tokens_absorve')) {
            for (let i = 0; i < 8; i++) {
              alvo.emissoes.push({
                tipo: 'token',
                x: 0,
                y: -40,
                vida: 0.8,
                cor: '#ffff88',
              });
            }
          }
        }
      }

      alvo.props = {
        tipo: 'pescador',
        portalVis,
        portalX,
        linhaTensao,
        boiaY,
        pacoteVis,
        pacoteProg,
        fase,
      };

    } else if (cenaChave === 'ocioso') {
      // 7. ocioso — Ociosidade Viva (~15s com 4 micro-historias + humor)
      alvo.pisca = (tGlobal + semente) % 3.8 < 0.14;
      alvo.olhos = 'open';
      alvo.maoLPose = 'relaxada';
      alvo.maoRPose = 'relaxada';

      // Micro-sacadas suaves de olhar
      const sacT = (tGlobal * 0.6 + semente) % 4.0;
      if (sacT < 0.6) {
        const p = easeInOutSine(sacT / 0.6);
        alvo.olharX = lerp(0, 0.4, p);
        alvo.olharY = lerp(0, -0.2, p);
      } else if (sacT < 2.0) {
        alvo.olharX = 0.4;
        alvo.olharY = -0.2;
      } else if (sacT < 2.6) {
        const p = easeInOutSine((sacT - 2.0) / 0.6);
        alvo.olharX = lerp(0.4, -0.35, p);
        alvo.olharY = lerp(-0.2, 0.15, p);
      } else {
        alvo.olharX = -0.35;
        alvo.olharY = 0.15;
      }

      if (info.humor) {
        const h = info.humor.estado;
        if (h === 'animado') {
          alvo.olhos = 'happy';
          alvo.sx = 1.05;
          alvo.sy = 1.05;
        } else if (h === 'curioso') {
          alvo.olhos = 'curioso';
          alvo.mascaraRot = 0.15;
        } else if (h === 'sonolento') {
          alvo.olhos = 'sleepy';
          alvo.corpoY = -40;
        } else if (h === 'carente') {
          alvo.olhos = 'sleepy';
          alvo.sx = 0.95;
          alvo.sy = 0.95;
        }

        const extras = info.humor.extras;
        const temCalorOuCansado = Array.isArray(extras)
          ? (extras.includes('calor') || extras.includes('cansado'))
          : Boolean(extras && (extras.calor || extras.cansado));
        if (temCalorOuCansado) {
          if (Math.sin(tGlobal * 3) > 0.8) {
            alvo.emissoes.push({
              tipo: 'suor',
              x: 0,
              y: alvo.corpoY - 10,
              vy: 20,
              vida: 0.6,
              cor: '#88ddff',
            });
          }
        }
      }

      const ciclo = ts % 11.0;
      const bloqHumor = Boolean(
        info.humor && (info.humor.estado === 'sonolento' || info.humor.estado === 'carente')
      );

      if (ciclo >= 6.8 && !bloqHumor) {
        const prog = (ciclo - 6.8) / 4.2;
        const idx = Math.floor((ts + semente * 3) / 11) % 4;

        if (idx === 0) {
          // 0. Malabarismo de Tokens
          if (prog > 0.72) {
            const pQ = easeOutBack(clamp01((prog - 0.72) / 0.28));
            alvo.sx = lerp(1.0, 1.1, pQ);
            alvo.sy = lerp(1.0, 0.9, pQ);
            alvo.corpoY = lerp(-46, -43, pQ);
            alvo.olhos = 'pisca_medo';
          }
          alvo.props = { tipo: 'malabarismo', prog, quicouCabeca: prog > 0.72 };
        } else if (idx === 1) {
          // 1. Espiando o Usuario
          const pEspia = easeInOutCubic(Math.min(1, prog / 0.3));
          alvo.escalaCena = lerp(1.0, 1.16, pEspia);
          alvo.corpoY = lerp(-46, -50, pEspia);
          alvo.mascaraRot = 0.18;
          alvo.olhos = 'curioso';
          if (prog >= 0.3 && prog < 0.45 && umaVez(rig, 'ocioso_toque1_' + Math.floor(ts / 11))) {
            alvo.impacto = { duracaoS: 0.03, ampPx: 1.5, alvo: 'prop', x: 15, y: -45 };
            alvo.emissoes.push({
              tipo: 'onda',
              x: 15,
              y: -45,
              r: 0,
              rMax: 15,
              vida: 0.6,
              cor: '#ffffff',
              alpha: 0.7,
            });
          }
          if (prog >= 0.6 && prog < 0.75 && umaVez(rig, 'ocioso_toque2_' + Math.floor(ts / 11))) {
            alvo.impacto = { duracaoS: 0.03, ampPx: 1.5, alvo: 'prop', x: 15, y: -45 };
            alvo.emissoes.push({
              tipo: 'onda',
              x: 15,
              y: -45,
              r: 0,
              rMax: 15,
              vida: 0.6,
              cor: '#ffffff',
              alpha: 0.7,
            });
          }
          alvo.props = { tipo: 'espiando', prog };
        } else if (idx === 2) {
          // 2. Brincando com a Propria Cauda (cambalhota fluida com easeInOutCubic)
          alvo.caudaModo = 'brincando';
          alvo.caudaPonta = 'fagulha';
          alvo.corpoRot = easeInOutCubic(prog) * 2 * Math.PI;
          alvo.props = { tipo: 'brincando_cauda', prog };
        } else {
          // 3. Alongamento alto + suspiro
          if (prog < 0.6) {
            const pAl = easeInOutSine(prog / 0.6);
            alvo.sy = lerp(1.0, 1.18, pAl);
            alvo.sx = lerp(1.0, 0.86, pAl);
            alvo.maoLY = lerp(-38, -86, pAl);
            alvo.maoRY = lerp(-38, -86, pAl);
            if (prog > 0.45) {
              alvo.corpoX = Math.sin(prog * 80) * 1.0;
            }
          } else {
            const pAl = easeOutBack(clamp01((prog - 0.6) / 0.4));
            alvo.sy = lerp(1.18, 0.90, pAl);
            alvo.sx = lerp(0.86, 1.08, pAl);
            alvo.olhos = 'happy';
          }
          alvo.props = { tipo: 'alongamento', prog };
        }
      } else {
        alvo.props = { tipo: 'ocioso' };
      }

    } else if (cenaChave === 'dormindo') {
      // 8. dormindo — Ritual de Sono (0–3.5s) + Soneca Profunda (8s loop)
      alvo.maoLPose = 'relaxada';
      alvo.maoRPose = 'relaxada';

      if (ts < 3.5) {
        // Ritual
        if (ts < 1.4) {
          alvo.mascaraRot = -0.22;
          alvo.olhos = 'closed';
          alvo.boca = 'big';
        } else if (ts < 2.6) {
          const p = easeInOutCubic((ts - 1.4) / 1.2);
          alvo.corpoRot = p * Math.PI * 2;
          alvo.mantoAbertura = lerp(1.0, 1.75, p);
        } else {
          const p = easeInOutCubic((ts - 2.6) / 0.9);
          alvo.corpoY = lerp(-46, -20, p);
          alvo.maoLX = lerp(-30, -11, p);
          alvo.maoRX = lerp(30, 11, p);
          alvo.maoLY = lerp(-38, -22, p);
          alvo.maoRY = lerp(-38, -22, p);
          alvo.angMaoL = lerp(0, 0.4, p);
          alvo.angMaoR = lerp(0, -0.4, p);
          alvo.caudaModo = 'enrolada';
        }
        alvo.props = { tipo: 'sono', dormindoProfundo: false, resp: 0 };
      } else {
        // FIX CRITICO: Durante o sono profundo (ts >= 3.5), maos aconchegadas juntas perto do peito/rosto
        const c = (ts - 3.5) % 8.0;
        const resp = Math.sin((c / 8.0) * Math.PI * 2);
        alvo.corpoY = -20 - resp * 2.2;
        alvo.sy = 0.88 + resp * 0.05;
        alvo.sx = 1.12 - resp * 0.04;
        alvo.mantoAbertura = 1.75;
        alvo.nucleoEnergia = 0.36;
        alvo.olhos = 'sereno';
        alvo.mascaraRot = 0.14;
        alvo.mascaraY = -6;
        alvo.maoLX = -11;
        alvo.maoLY = -22;
        alvo.maoRX = 11;
        alvo.maoRY = -22;
        alvo.angMaoL = 0.4;
        alvo.angMaoR = -0.4;
        alvo.caudaModo = 'enrolada';
        alvo.caudaPonta = 'apagada';
        alvo.alfa = 0.75;

        const ciclo16 = (ts - 3.5) % 16.0;
        if (ciclo16 >= 1.0 && ciclo16 < 1.5 && umaVez(rig, 'dormindo_zzz_' + Math.floor((ts - 3.5) / 16.0))) {
          alvo.emissoes.push({
            tipo: 'texto',
            x: 10,
            y: alvo.corpoY - 20,
            vy: -15,
            vx: 5,
            texto: '01... zzz',
            vida: 2.0,
            cor: '#88ffff',
            alpha: 0.8,
          });
        }
        if (ciclo16 >= 1.0 && ciclo16 < 1.5) {
          alvo.caudaModo = 'tremidinha';
        }

        alvo.props = { tipo: 'sono', dormindoProfundo: true, resp };
      }

    } else if (cenaChave === 'erro') {
      // 9. erro — Pane / Erro Critico (0–8.0s)
      const te = ts >= 8.0 ? 1.5 + ((ts - 8.0) % 6.5) : ts;
      const veioTestando = rig.estadoAnterior === 'testando';
      const errosMultiplos = Boolean(info.v && Number(info.v.errosSeguidos) >= 2);

      let modoBombeiro = false;
      let fogoVis = false;
      let extintorVis = false;

      if (te < 1.5 && !errosMultiplos) {
        // Impacto (0–1.5s)
        if (te < 0.24) {
          alvo.glitchFrames = true;
          if (umaVez(rig, 'erro_impacto_glitch')) {
            alvo.impacto = { duracaoS: 0.1, ampPx: 4, alvo: 'prop', x: 0, y: -40 };
          }
        } else {
          // derrete suavemente (easeOutCubic) ate derretido = 1.0
          const pDerr = easeOutCubic(clamp01((te - 0.24) / 0.8));
          alvo.derretido = lerp(0, 1.0, pDerr);
          alvo.corpoY = lerp(-46, -12, pDerr);
          alvo.mascaraRot = 0.32;
          alvo.olhos = 'spiral';
          alvo.caudaModo = 'arrepiada';
          alvo.maoLX = -24;
          alvo.maoLY = -4;
          alvo.maoRX = 24;
          alvo.maoRY = -4;
          if (veioTestando && umaVez(rig, 'kaboom_alquimico')) {
            for (let i = 0; i < 8; i++) {
              alvo.emissoes.push({
                tipo: 'fumaca',
                x: 0,
                y: -15,
                vx: (Math.random() - 0.5) * 50,
                vy: -30 - Math.random() * 30,
                cor: '#222222',
                alpha: 0.9,
                vida: 1.5,
              });
            }
          }
        }
      } else if (te < 5.5 || errosMultiplos) {
        // Modo Bombeiro (1.5–5.5s ou errosSeguidos >= 2)
        modoBombeiro = true;
        fogoVis = true;
        extintorVis = true;
        alvo.derretido = 0;
        alvo.corpoX = -18 + Math.sin(te * 25) * 2;
        alvo.olhos = 'wide';
        alvo.maoLX = alvo.corpoX + 6;
        alvo.maoLY = -36;
        alvo.maoRX = alvo.corpoX + 16;
        alvo.maoRY = -36;
        alvo.maoLPose = 'segurando';
        alvo.maoRPose = 'segurando';
        // Jato volumoso de particulas espuma mirando em x = 28
        if (Math.sin(te * 16) > 0.1) {
          alvo.emissoes.push({
            tipo: 'espuma',
            x: alvo.corpoX + 18,
            y: alvo.corpoY + 10,
            vx: 75 + Math.random() * 25,
            vy: -5 + (Math.random() - 0.5) * 16,
            arrasto: 0.90,
            tam: 4 + Math.random() * 5,
            cor: '#ffffff',
            vida: 0.55,
          });
        }
      } else {
        // Reset (5.5–8.0s)
        const p = clamp01((te - 5.5) / 2.5);
        alvo.derretido = 0;
        alvo.corpoRot = Math.sin(te * 44) * 0.28 * (1 - p);
        alvo.corpoY = lerp(-12, -46, easeOutBack(p));
        alvo.olhos = 'spiral';
      }

      alvo.props = {
        tipo: 'erro',
        modoBombeiro,
        fogoVis,
        extintorVis,
        oculosTortos: veioTestando,
      };

    } else if (cenaChave === 'enviando') {
      // enviando
      const c = ts % 7.5;
      let fase = 'embrulhando';
      let prog = 0;

      if (c < 2.5) {
        fase = 'embrulhando';
        prog = easeInOutSine(c / 2.5);
        alvo.maoLX = -12;
        alvo.maoRX = 12;
        alvo.maoLY = -40;
        alvo.maoRY = -40;
        alvo.maoLPose = 'segurando';
        alvo.maoRPose = 'segurando';
        alvo.olhos = 'curioso';
      } else if (c < 5.5) {
        fase = 'lancando';
        prog = easeOutBack(clamp01((c - 2.5) / 3.0));
        alvo.maoLX = -18;
        alvo.maoRX = 18;
        alvo.maoLY = -60;
        alvo.maoRY = -60;
        alvo.maoLPose = 'aberta';
        alvo.maoRPose = 'aberta';
        alvo.olharY = -1;
        alvo.emissoes.push({
          tipo: 'faisca',
          x: 0,
          y: -60 - prog * 40,
          vy: 30,
          cor: '#00e5ff',
          vida: 0.3,
        });
      } else {
        fase = 'tchau';
        prog = easeInOutSine((c - 5.5) / 2.0);
        alvo.maoRX = 22;
        alvo.maoRY = -62 + Math.sin(c * 15) * 8;
        alvo.angMaoR = Math.sin(c * 15) * 0.3;
        alvo.maoRPose = 'acenando';
        alvo.olhos = 'happy';
      }

      alvo.props = { tipo: 'enviando', fase, prog };

    } else if (cenaChave === 'arquiteto') {
      // arquiteto
      const prog = (ts % 6.0) / 6.0;
      alvo.pisca = (tGlobal + semente) % 4.2 < 0.15;
      alvo.corpoY = -48;
      alvo.maoLX = -18;
      alvo.maoLY = -42;
      alvo.maoRX = 14 + Math.sin(ts * 3) * 10;
      alvo.maoRY = -46 + Math.cos(ts * 3) * 6;
      alvo.maoLPose = 'segurando';
      alvo.maoRPose = 'apontando';
      alvo.olhos = 'scan';
      alvo.props = { tipo: 'arquiteto', prog };

    } else if (cenaChave === 'bibliotecario') {
      // bibliotecario
      alvo.pisca = (tGlobal + semente) % 4.0 < 0.15;
      alvo.mascaraRot = Math.sin(ts * 2) * 0.25;
      alvo.olhos = 'curioso';
      alvo.corpoY = -48;
      alvo.maoLPose = 'relaxada';
      alvo.maoRPose = 'apontando';
      if (Math.sin(ts * 5) > 0.7) {
        alvo.emissoes.push({
          tipo: 'token',
          x: (Math.random() - 0.5) * 30,
          y: -48,
          alvoX: alvo.corpoX,
          alvoY: alvo.corpoY - 10,
          vida: 0.8,
          cor: '#aaccff',
        });
      }
      alvo.props = { tipo: 'bibliotecario', tOrbita: ts };

    } else if (cenaChave === 'cooldown') {
      // cooldown
      alvo.pisca = (tGlobal + semente) % 3.5 < 0.18;
      alvo.corpoY = -38 + Math.sin(ts * 1.2) * 2;
      alvo.sy = 0.94;
      alvo.sx = 1.04;
      alvo.mantoAbertura = 1.3;
      alvo.olhos = 'sleepy';
      alvo.maoLX = -8;
      alvo.maoRX = 8;
      alvo.maoLY = -36;
      alvo.maoRY = -36;
      alvo.maoLPose = 'relaxada';
      alvo.maoRPose = 'relaxada';
      if (Math.sin(ts * 3) > 0.6) {
        alvo.emissoes.push({
          tipo: 'vapor',
          x: 0,
          y: -40,
          vy: -20,
          cor: '#ffffff',
          alpha: 0.5,
          vida: 1.0,
        });
      }
      alvo.props = { tipo: 'cooldown' };

    } else if (cenaChave === 'delegando') {
      // delegando
      alvo.maoRX = 25;
      alvo.maoRY = -52 + Math.sin(ts * 8) * 6;
      alvo.angMaoR = 0.2;
      alvo.maoRPose = 'apontando';
      alvo.olhos = 'happy';
      alvo.props = { tipo: 'delegando', tOrbita: ts };

    } else if (cenaChave === 'precisa') {
      // precisa
      alvo.corpoRot = 0.12;
      alvo.maoRX = 24;
      alvo.maoRY = -60 + Math.sin(ts * 12) * 10;
      alvo.angMaoR = Math.sin(ts * 12) * 0.4;
      alvo.maoRPose = 'acenando';
      if (ts > 6) {
        alvo.corpoY = -46 - Math.abs(Math.sin(ts * 8)) * 14;
        alvo.sx = 0.92;
        alvo.sy = 1.1;
      }
      alvo.props = { tipo: 'precisa', urgente: ts > 6 };

    } else if (cenaChave === 'concluido') {
      // concluido
      alvo.corpoY = -58 + Math.sin(ts * 4) * 8;
      alvo.corpoRot = Math.sin(ts * 3) * 0.15;
      alvo.sx = 1.08;
      alvo.sy = 1.08;
      alvo.maoLX = -35;
      alvo.maoRX = 35;
      alvo.maoLY = -70;
      alvo.maoRY = -70;
      alvo.maoLPose = 'aberta';
      alvo.maoRPose = 'aberta';
      alvo.olhos = 'happy';
      if (umaVez(rig, 'concluido_confetes')) {
        const cores = ['#ff4444', '#44ff44', '#4444ff', '#ffff44', '#ff44ff', '#44ffff', '#ffaa00', '#ffffff'];
        for (let i = 0; i < 8; i++) {
          alvo.emissoes.push({
            tipo: 'confete',
            x: (Math.random() - 0.5) * 30,
            y: -50,
            vx: (Math.random() - 0.5) * 50,
            vy: -40 - Math.random() * 30,
            cor: cores[i],
            vida: 1.5,
          });
        }
      }
      alvo.props = { tipo: 'concluido' };

    } else if (cenaChave === 'ouvindo') {
      // ouvindo
      alvo.corpoRot = 0.1;
      alvo.mascaraRot = 0.15;
      alvo.maoLX = -20;
      alvo.maoRX = 32;
      alvo.maoRY = -55;
      alvo.angMaoR = 0.5;
      alvo.maoRPose = 'relaxada';
      if (Math.sin(ts * 4) > 0.8 && umaVez(rig, 'onda_ouvindo_' + Math.floor(ts * 2))) {
        alvo.emissoes.push({
          tipo: 'onda',
          x: 32,
          y: -55,
          r: 0,
          rMax: 20,
          vida: 0.6,
          cor: '#88ddff',
          alpha: 0.7,
        });
      }
      alvo.props = { tipo: 'ouvindo' };

    } else if (cenaChave === 'falando') {
      // falando
      alvo.boca = Math.sin(ts * 14) > 0 ? 'open' : 'smile';
      alvo.maoLX = -25 + Math.sin(ts * 6) * 8;
      alvo.maoRX = 25 + Math.cos(ts * 5) * 8;
      alvo.maoLY = -40;
      alvo.maoRY = -40;
      alvo.maoLPose = 'aberta';
      alvo.maoRPose = 'aberta';
      alvo.props = { tipo: 'falando' };

    } else if (cenaChave === 'perguntando') {
      // perguntando
      alvo.mascaraRot = 0.28;
      alvo.corpoRot = 0.08;
      alvo.olhos = 'curioso';
      alvo.maoRX = 20;
      alvo.maoRY = -55;
      alvo.angMaoR = 0.3;
      alvo.maoRPose = 'apontando';
      alvo.props = { tipo: 'perguntando' };
    }

    // =========================================================================
    // Reacoes globais (sobrepostas no final)
    // =========================================================================

    if (info.susto) {
      alvo.olhos = 'wide';
      alvo.sx = 0.90;
      alvo.sy = 1.12;
      alvo.caudaModo = 'arrepiada';
    }

    if (info.carinho !== undefined && info.carinho !== null && info.carinho >= 0 && cenaChave !== 'dormindo') {
      alvo.olhos = 'happy';
      alvo.boca = 'smile';
      alvo.corpoY += -Math.abs(Math.sin(tGlobal * 10)) * 6;
      const carinhoChave = 'reacao_carinho_' + ((info.v && info.v.carinhoAte) || 0);
      if (umaVez(rig, carinhoChave)) {
        alvo.emissoes.push({
          tipo: 'coracao',
          x: alvo.corpoX,
          y: alvo.corpoY - 20,
          vy: -20,
          vida: 1.0,
          cor: '#ff4488',
        });
      }
    }

    if (info.achou) {
      alvo.propsAchou = true;
      if (alvo.props) {
        alvo.props.achou = true;
      }
    }

    return alvo;
  }

  const VendelCenas = {
    resolverChaveCena,
    calcularAlvoCena,
    umaVez,
  };

  if (typeof window !== 'undefined') {
    window.VendelCenas = VendelCenas;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VendelCenas;
  }
  if (typeof root !== 'undefined') {
    root.VendelCenas = VendelCenas;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
