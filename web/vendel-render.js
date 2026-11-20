/**
 * vendel-render.js - Renderizador modular 7 camadas para o personagem Vendel (Lumen)
 * Espirito-Automato do Terminal em Canvas 2D otimizado para display OLED preto.
 * Arte vetorial AAA estilo Hollow Knight / Ori / Journey.
 */
(function () {
  'use strict';

  // ---------- Helpers Seguros de Numeros e Cores ----------

  function num(v, def = 0) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (v != null) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
    return def;
  }

  function posNum(v, minVal = 0.01) {
    const n = num(v, minVal);
    return Math.max(minVal, n);
  }

  function corRgba(hex, alpha) {
    const a = Math.max(0, Math.min(1, num(alpha, 1)));
    if (typeof hex !== 'string') return `rgba(255, 255, 255, ${a})`;
    const h = hex.trim();
    if (h.startsWith('#')) {
      if (h.length === 7) {
        const r = parseInt(h.slice(1, 3), 16) || 0;
        const g = parseInt(h.slice(3, 5), 16) || 0;
        const b = parseInt(h.slice(5, 7), 16) || 0;
        return `rgba(${r}, ${g}, ${b}, ${a})`;
      }
      if (h.length === 4) {
        const r = parseInt(h[1] + h[1], 16) || 0;
        const g = parseInt(h[2] + h[2], 16) || 0;
        const b = parseInt(h[3] + h[3], 16) || 0;
        return `rgba(${r}, ${g}, ${b}, ${a})`;
      }
    }
    if (h.startsWith('rgba')) return h;
    if (h.startsWith('rgb')) {
      return h.replace('rgb', 'rgba').replace(')', `, ${a})`);
    }
    return hex;
  }

  function parseHex(hex) {
    if (typeof hex !== 'string') return [255, 255, 255];
    const h = hex.trim();
    if (h.startsWith('#') && h.length === 7) {
      return [
        parseInt(h.slice(1, 3), 16) || 0,
        parseInt(h.slice(3, 5), 16) || 0,
        parseInt(h.slice(5, 7), 16) || 0,
      ];
    }
    if (h.startsWith('#') && h.length === 4) {
      return [
        parseInt(h[1] + h[1], 16) || 0,
        parseInt(h[2] + h[2], 16) || 0,
        parseInt(h[3] + h[3], 16) || 0,
      ];
    }
    return [255, 255, 255];
  }

  function misturarHex(hexA, hexB, f) {
    const t = Math.min(1, Math.max(0, num(f, 0)));
    const [r1, g1, b1] = parseHex(hexA);
    const [r2, g2, b2] = parseHex(hexB);
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    const toHex = (n) => n.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function obterCorCalor(corLuz, calor) {
    const c = Math.min(1, Math.max(0, num(calor, 0)));
    if (c <= 0.5) {
      return misturarHex(corLuz, '#9C27B0', c * 2);
    }
    return misturarHex('#9C27B0', '#FF3D00', (c - 0.5) * 2);
  }

  function val1D(obj, def = 0) {
    if (obj == null) return def;
    if (typeof obj === 'number' && Number.isFinite(obj)) return obj;
    if (typeof obj.x === 'number' && Number.isFinite(obj.x)) return obj.x;
    const n = Number(obj);
    return Number.isFinite(n) ? n : def;
  }

  function val2D(obj, defX = 0, defY = 0) {
    if (obj == null) return [defX, defY];
    if (typeof obj.x === 'number' && typeof obj.y === 'number') {
      return [
        Number.isFinite(obj.x) ? obj.x : defX,
        Number.isFinite(obj.y) ? obj.y : defY,
      ];
    }
    if (Array.isArray(obj)) {
      const x = Number(obj[0]);
      const y = Number(obj[1]);
      return [
        Number.isFinite(x) ? x : defX,
        Number.isFinite(y) ? y : defY,
      ];
    }
    return [defX, defY];
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rx = num(x, 0);
    const ry = num(y, 0);
    const rw = num(w, 1);
    const rh = num(h, 1);
    const maxR = Math.min(Math.abs(rw) / 2, Math.abs(rh) / 2);
    const rad = Math.max(0, Math.min(num(r, 0), maxR));

    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(rx, ry, rw, rh, rad);
    } else {
      ctx.moveTo(rx + rad, ry);
      ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      ctx.arcTo(rx, ry + rh, rx, ry, rad);
      ctx.arcTo(rx, ry, rx + rw, ry, rad);
    }
  }

  // ---------- [Camada 0] Piso OLED Iluminado + Sombra + Poeira Ambiente ----------

  function desenharCamadaPisoESombra(ctx, corpoPos, cor, t, rig) {
    const cx = corpoPos[0];
    const cy = corpoPos[1];
    const alt = Math.max(0, -cy - 18);

    // 1. Halo difuso de luz rebatida no chao (y = 0) tingido pela cor CLI (lighter)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rxLuz = Math.max(16, 44 - alt * 0.28);
    const ryLuz = Math.max(4, rxLuz * 0.24);
    const alphaLuz = Math.max(0.04, 0.28 - alt * 0.0035);

    const gradLuzChao = ctx.createRadialGradient(cx, 0, 1.5, cx, 0, rxLuz);
    gradLuzChao.addColorStop(0, corRgba(cor.luz, alphaLuz));
    gradLuzChao.addColorStop(0.35, corRgba(cor.forte, alphaLuz * 0.45));
    gradLuzChao.addColorStop(1, corRgba(cor.luz, 0));

    ctx.fillStyle = gradLuzChao;
    ctx.beginPath();
    ctx.ellipse(cx, 0, rxLuz, ryLuz, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Sombra de contato escura nitida no centro
    ctx.save();
    const rxSombra = Math.max(8, 22 - alt * 0.25);
    const rySombra = Math.max(2.5, rxSombra * 0.22);
    const alphaSombra = Math.max(0.12, 0.48 - alt * 0.005);

    const gradSombra = ctx.createRadialGradient(cx, 0, 1.0, cx, 0, rxSombra);
    gradSombra.addColorStop(0, `rgba(0, 0, 0, ${alphaSombra * 0.98})`);
    gradSombra.addColorStop(0.45, `rgba(0, 0, 0, ${alphaSombra * 0.55})`);
    gradSombra.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.fillStyle = gradSombra;
    ctx.beginPath();
    ctx.ellipse(cx, 0, rxSombra, rySombra, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Poeira Ambiente / Micro-esporos luminosos sutis
    const motes = (rig && Array.isArray(rig.ambienteMotes)) ? rig.ambienteMotes : null;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (motes && motes.length > 0) {
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        const r = posNum(m.r, 1.0);
        const a = Math.max(0.15, Math.min(0.45, num(m.alpha, 0.25)));
        ctx.fillStyle = corRgba(cor.luz, a);
        ctx.beginPath();
        ctx.arc(num(m.x, cx), num(m.y, -20), r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 5 micro-esporos ambientais organicos flutuando suavemente ao redor
      for (let i = 0; i < 5; i++) {
        const f = ((t * 0.08 + i * 0.2) % 1);
        const px = cx + Math.sin(t * 1.2 + i * 1.7) * (26 + i * 4);
        const py = -6 - f * 64;
        const r = 0.8 + (i % 3) * 0.35;
        const a = (0.15 + 0.18 * Math.sin(t * 2.4 + i * 1.3)) * (1 - f * 0.5);
        ctx.fillStyle = corRgba(cor.luz, a);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ---------- [Camada 0.5] Aura Megabrain ----------

  function desenharAuraMegabrain(ctx, corpoPos, info, cor, t) {
    const nivel = num(info.nivelForma, (info.forma !== undefined ? num(info.forma, 0) : (info.transformando ? 1 : 0)));
    if (nivel <= 0 && !info.transformando) return;

    ctx.save();
    const cx = corpoPos[0];
    const cy = corpoPos[1] - 8;
    ctx.translate(cx, cy);

    const pulso = Math.sin(t * 3.5) * 0.12;
    const raio = 40 * (1 + pulso);

    if (nivel >= 3) {
      // Nivel 3 (Suprema Ouro): coroa de luz radiante + feixes sutis rotativos + particulas douradas
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Halo dourado rico
      const gradDourado = ctx.createRadialGradient(0, 0, 8, 0, 0, raio * 1.45);
      gradDourado.addColorStop(0, 'rgba(255, 253, 231, 0.65)');
      gradDourado.addColorStop(0.35, 'rgba(255, 215, 64, 0.35)');
      gradDourado.addColorStop(0.7, 'rgba(255, 179, 0, 0.15)');
      gradDourado.addColorStop(1, 'rgba(255, 179, 0, 0)');

      ctx.fillStyle = gradDourado;
      ctx.beginPath();
      ctx.arc(0, 0, raio * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Feixes sutis rotativos em cruz/estrela
      const angBase = t * 0.45;
      ctx.fillStyle = 'rgba(255, 245, 157, 0.12)';
      for (let i = 0; i < 8; i++) {
        const a = angBase + (i * Math.PI) / 4;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const len = raio * 1.5;
        const wPerp = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(cosA * len - sinA * wPerp, sinA * len + cosA * wPerp);
        ctx.lineTo(cosA * (len + 8), sinA * (len + 8));
        ctx.lineTo(cosA * len + sinA * wPerp, sinA * len - cosA * wPerp);
        ctx.closePath();
        ctx.fill();
      }

      // Micro-particulas douradas ascendentes
      ctx.fillStyle = '#FFF9C4';
      for (let i = 0; i < 7; i++) {
        const f = ((t * 1.3 + i * 0.14) % 1);
        const px = Math.sin(t * 3.8 + i * 1.5) * (18 + i * 2.5);
        const py = 22 - f * 68;
        const pTam = 1.6 * (1 - f);
        ctx.globalAlpha = (1 - f) * 0.85;
        ctx.beginPath();
        ctx.arc(px, py, pTam, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Nivel 1-2 / Transformando: aneis etereos pulsantes + halo suave
      const corBase = nivel === 2 ? '#00E5FF' : cor.luz;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const gradAura = ctx.createRadialGradient(0, 0, 6, 0, 0, raio);
      gradAura.addColorStop(0, corRgba(corBase, 0.42));
      gradAura.addColorStop(0.55, corRgba(corBase, 0.18));
      gradAura.addColorStop(1, corRgba(corBase, 0));

      ctx.fillStyle = gradAura;
      ctx.beginPath();
      ctx.arc(0, 0, raio, 0, Math.PI * 2);
      ctx.fill();

      // Aneis etereos duplos pulsantes
      ctx.strokeStyle = corRgba(corBase, 0.38);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, raio * (0.8 + pulso * 0.4), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = corRgba(corBase, 0.22);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, raio * (1.05 - pulso * 0.3), 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- [Camada 1] Cauda-Cabo (Fibra Optica Afilada / Tapered Hull) ----------

  function obterPontosSplineCauda(nos, totalPts = 24) {
    const pts = [];
    if (!nos || nos.length < 2) return pts;
    if (nos.length === 2) {
      for (let i = 0; i <= totalPts; i++) {
        const f = i / totalPts;
        pts.push({
          x: nos[0].x + (nos[1].x - nos[0].x) * f,
          y: nos[0].y + (nos[1].y - nos[0].y) * f,
        });
      }
      return pts;
    }

    // Amostragem suave da curva quadratica composta que liga os nos
    for (let i = 0; i < nos.length - 1; i++) {
      const p0 = (i === 0) ? { x: nos[0].x, y: nos[0].y } : { x: (nos[i - 1].x + nos[i].x) / 2, y: (nos[i - 1].y + nos[i].y) / 2 };
      const p1 = { x: nos[i].x, y: nos[i].y };
      const p2 = (i === nos.length - 2) ? { x: nos[i + 1].x, y: nos[i + 1].y } : { x: (nos[i].x + nos[i + 1].x) / 2, y: (nos[i].y + nos[i + 1].y) / 2 };

      const subDivs = Math.max(3, Math.floor(totalPts / (nos.length - 1)));
      for (let s = 0; s < subDivs; s++) {
        const t = s / subDivs;
        const inv = 1 - t;
        const qx = inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x;
        const qy = inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y;
        pts.push({ x: qx, y: qy });
      }
    }
    const ult = nos[nos.length - 1];
    pts.push({ x: ult.x, y: ult.y });
    return pts;
  }

  function desenharPontaCauda(ctx, ponta, modo, cor, t, alvo) {
    const px = num(ponta.x, 0);
    const py = num(ponta.y, 0);

    switch (modo) {
      case 'cursor': {
        const pisca = Math.floor(t * 3.5) % 2 === 0;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Joia-cursor holografica delicada [ _ ]
        ctx.fillStyle = corRgba(cor.luz, 0.25);
        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = corRgba(cor.luz, 0.75);
        ctx.lineWidth = 1.0;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 6;
        // Colchete esquerdo [
        ctx.beginPath();
        ctx.moveTo(px - 3.2, py - 3.0);
        ctx.lineTo(px - 4.8, py - 3.0);
        ctx.lineTo(px - 4.8, py + 3.0);
        ctx.lineTo(px - 3.2, py + 3.0);
        ctx.stroke();
        // Colchete direito ]
        ctx.beginPath();
        ctx.moveTo(px + 3.2, py - 3.0);
        ctx.lineTo(px + 4.8, py - 3.0);
        ctx.lineTo(px + 4.8, py + 3.0);
        ctx.lineTo(px + 3.2, py + 3.0);
        ctx.stroke();

        // Barra piscante suave no centro
        if (pisca) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px - 2.0, py + 1.8);
          ctx.lineTo(px + 2.0, py + 1.8);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'fagulha': {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * 7);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = cor.forte;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        // Estrela de 4 pontas longa e afiada
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -6.5);
          ctx.lineTo(1.1, 0);
          ctx.lineTo(0, 6.5);
          ctx.lineTo(-1.1, 0);
          ctx.closePath();
          ctx.fill();
        }
        // Nucleo branco-quente
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'lanterna': {
        const fachoX = (alvo && alvo.props && alvo.props.fachoX !== undefined)
          ? num(alvo.props.fachoX, px + 28)
          : (px + 28);
        ctx.save();

        // Cone volumetrico de luz em 2 camadas (lighter)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Camada 1: Cone difuso amplo
        const gradConeDifuso = ctx.createLinearGradient(px, py, fachoX, 0);
        gradConeDifuso.addColorStop(0, corRgba(cor.luz, 0.42));
        gradConeDifuso.addColorStop(0.65, corRgba(cor.luz, 0.14));
        gradConeDifuso.addColorStop(1, corRgba(cor.luz, 0));

        ctx.fillStyle = gradConeDifuso;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(fachoX - 25, 0);
        ctx.lineTo(fachoX + 25, 0);
        ctx.closePath();
        ctx.fill();

        // Camada 2: Nucleo central intenso
        const gradConeIntenso = ctx.createLinearGradient(px, py, fachoX, 0);
        gradConeIntenso.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
        gradConeIntenso.addColorStop(0.5, corRgba(cor.forte, 0.22));
        gradConeIntenso.addColorStop(1, corRgba(cor.luz, 0));

        ctx.fillStyle = gradConeIntenso;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(fachoX - 12, 0);
        ctx.lineTo(fachoX + 12, 0);
        ctx.closePath();
        ctx.fill();

        // Elipse brilhante rebatida no chao
        const gradChaoLant = ctx.createRadialGradient(fachoX, 0, 2, fachoX, 0, 26);
        gradChaoLant.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
        gradChaoLant.addColorStop(0.35, corRgba(cor.luz, 0.35));
        gradChaoLant.addColorStop(1, corRgba(cor.luz, 0));

        ctx.fillStyle = gradChaoLant;
        ctx.beginPath();
        ctx.ellipse(fachoX, 0, 25, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // 4 pontinhos de poeira flutuando no feixe
        ctx.fillStyle = '#FFFFFF';
        for (let i = 0; i < 4; i++) {
          const fracP = ((t * 0.45 + i * 0.25) % 1);
          const dx = px + (fachoX - px) * fracP + Math.sin(t * 3 + i) * 3;
          const dy = py + (0 - py) * fracP;
          ctx.globalAlpha = Math.sin(fracP * Math.PI) * 0.75;
          ctx.beginPath();
          ctx.arc(dx, dy, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Lanterna detalhada: aro metalico escuro + anel giratorio + esfera de cristal
        ctx.fillStyle = '#16202B';
        ctx.strokeStyle = '#3A4D5E';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Anel giratorio fino
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * 4);
        ctx.strokeStyle = corRgba(cor.luz, 0.7);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, 4.6, 0.2, Math.PI * 1.8);
        ctx.stroke();
        ctx.restore();

        // Esfera de cristal brilhante central
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.restore();
        break;
      }
      case 'gancho': {
        ctx.save();
        // Gancho energetico curvo
        ctx.strokeStyle = cor.luz;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 7;
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(px, py - 2.5, 4.5, 0.15 * Math.PI, 1.35 * Math.PI);
        ctx.stroke();

        // Linha de pesca catenaria elegante (curva quadratica tensionada)
        if (alvo && alvo.props && (alvo.props.tipo === 'pescador' || alvo.props.pescando)) {
          const portalX = (alvo.props.portalX !== undefined) ? num(alvo.props.portalX, 30) : 30;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = corRgba(cor.luz, 0.55);
          ctx.lineWidth = 1.1;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 5;
          ctx.beginPath();
          ctx.moveTo(px, py);
          const sag = Math.sin(t * 4) * 2;
          ctx.quadraticCurveTo((px + portalX) * 0.5, Math.min(py, 0) + 12 + sag, portalX, -3);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
        break;
      }
      case 'apagada': {
        // Brasa bem fraquinha (modo sono)
        ctx.save();
        ctx.fillStyle = cor.fraca;
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
      default: {
        // Ponta normal: orbe de cristal com halo aditivo e duplo destaque
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = cor.luz;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px - 0.9, py - 0.9, 1.3, 0, Math.PI * 2);
        ctx.arc(px + 0.9, py + 0.9, 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
    }
  }

  function desenharCamadaCauda(ctx, cauda, alvo, cor, t) {
    if (!cauda || !Array.isArray(cauda.nos) || cauda.nos.length < 2) return;
    const nos = cauda.nos;
    const pts = obterPontosSplineCauda(nos, 24);
    if (pts.length < 2) return;

    ctx.save();

    // 1. Poligono afilado suave (tapered hull): largura 4.6px na raiz afinando ate 1.4px na ponta
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < pts.length; i++) {
      const f = i / (pts.length - 1);
      const w = 4.6 * (1 - f) + 1.4 * f;
      const hw = w * 0.5;

      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      const dx = pNext.x - pPrev.x;
      const dy = pNext.y - pPrev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      leftPts.push({ x: pts[i].x + nx * hw, y: pts[i].y + ny * hw });
      rightPts.push({ x: pts[i].x - nx * hw, y: pts[i].y - ny * hw });
    }

    // Desenha bainha externa escura metalizada + borda sutil
    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = '#16202B';
    ctx.fill();
    ctx.strokeStyle = '#2D3F52';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 2. Filamento interno luminoso afilado (lighter bloom)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = cor.luz;
    ctx.lineWidth = 1.4;
    ctx.shadowColor = cor.luz;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();

    // 3. Pulso de dados animado: 1 pontinho branco-quente brilhante deslizando continuously
    const progData = (t * 1.1) % 1;
    const idxData = Math.min(pts.length - 1, Math.max(0, Math.floor(progData * (pts.length - 1))));
    const pData = pts[idxData];
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = cor.luz;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(pData.x, pData.y, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore(); // restore lighter

    ctx.restore();

    // 4. Ponta vetorial no ultimo no
    const modo = (alvo && (alvo.caudaPonta || alvo.caudaModo || (alvo.props && alvo.props.caudaModo))) || 'cursor';
    desenharPontaCauda(ctx, nos[nos.length - 1], modo, cor, t, alvo);
  }

  // ---------- [Camada 1.5] Props Traseiros (Profundidade 3D) ----------

  function desenharPropsTraseiros(ctx, rig, alvo, cor, t) {
    const props = (alvo && alvo.props) ? alvo.props : {};
    const tipo = props.tipo || '';
    const corpoPos = val2D(rig.corpoPos, 0, -46);

    ctx.save();

    // 1. Faixa de treino (academia) esvoacando atras da mascara
    if (tipo === 'academia' && props.faixaVisivel !== false) {
      const balA = Math.sin(t * 7.5) * 4.5;
      const balB = Math.cos(t * 6.5) * 4.0;
      const tx = corpoPos[0];
      const ty = corpoPos[1] - 16;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.strokeStyle = corRgba(cor.luz, 0.85);
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.shadowColor = cor.luz;
      ctx.shadowBlur = 6;

      // Ponta esquerda traseira
      ctx.beginPath();
      ctx.moveTo(-14, -2);
      ctx.quadraticCurveTo(-22 + balA, -8, -28 + balB, -2);
      ctx.stroke();

      // Ponta direita traseira
      ctx.beginPath();
      ctx.moveTo(14, -2);
      ctx.quadraticCurveTo(22 + balB, -6, 29 + balA, 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Astrolabio de Meditacao (Metade TRASEIRA dos 3 aneis)
    if (tipo === 'meditacao') {
      const alpha = props.aneisAlpha !== undefined ? Math.max(0, Math.min(1, num(props.aneisAlpha, 1))) : 1;
      if (alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = alpha;
        const cyTorso = corpoPos[1] + 4; // orbita em torno do torso, NUNCA sobre o rosto
        ctx.translate(corpoPos[0], cyTorso);

        const aneis = [
          { v: 1.4, inc: 0.35, r: 44, ex: 16 },
          { v: -1.7, inc: -0.45, r: 38, ex: 14 },
          { v: 2.1, inc: 0.8, r: 32, ex: 11 },
        ];

        for (let i = 0; i < aneis.length; i++) {
          const a = aneis[i];
          ctx.save();
          ctx.rotate(a.inc);
          ctx.strokeStyle = corRgba(cor.luz, 0.28);
          ctx.lineWidth = 1.1;

          // Metade traseira da elipse: Math.PI ate Math.PI * 2
          const ry = Math.max(2.5, a.ex * Math.abs(Math.cos(t * a.v * 0.7)));
          ctx.beginPath();
          ctx.ellipse(0, 0, a.r, ry, 0, Math.PI, Math.PI * 2);
          ctx.stroke();

          // Tracinhos graduados astronomicos na parte de tras
          for (let k = 0; k < 6; k++) {
            const angK = Math.PI + (k / 5) * Math.PI;
            const px = Math.cos(angK) * a.r;
            const py = Math.sin(angK) * ry;
            ctx.beginPath();
            ctx.moveTo(px * 0.95, py * 0.95);
            ctx.lineTo(px * 1.05, py * 1.05);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // 3. Livros do Bibliotecario que estao atras do corpo (sin(ang) < 0)
    if (tipo === 'bibliotecario') {
      const tOrb = props.tOrbita !== undefined ? num(props.tOrbita, t) : t;
      ctx.save();
      ctx.translate(corpoPos[0], corpoPos[1] + 2);
      for (let i = 0; i < 3; i++) {
        const ang = tOrb * 2.2 + (i * Math.PI * 2) / 3;
        const s = Math.sin(ang);
        if (s < 0) {
          const lx = Math.cos(ang) * 32;
          const ly = s * 10;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.fillStyle = '#0D171F';
          ctx.strokeStyle = corRgba(cor.luz, 0.45);
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          roundRect(ctx, -5, -7, 10, 14, 1.5);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- [Camada 2] Manto Traseiro + Nucleo Plasma + Poncho Frontal ----------

  function desenharPocaPlasma(ctx, d, corPlasma, corForte, t, cx = 0) {
    ctx.save();
    ctx.translate(cx, 0);
    const osc = Math.sin(t * 3.5) * 1.6;
    const rx = 26 + d * 20 + osc;
    const ry = 7 + d * 3.5;

    // Anel externo luminoso
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gradPoca = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    gradPoca.addColorStop(0, '#FFFFFF');
    gradPoca.addColorStop(0.28, corForte);
    gradPoca.addColorStop(0.68, corPlasma);
    gradPoca.addColorStop(1, corRgba(corPlasma, 0));

    ctx.fillStyle = gradPoca;
    ctx.shadowColor = corPlasma;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ondulacao viscosa e bolhinhas estourando
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 5; i++) {
      const f = ((t * 2.2 + i * 0.22) % 1);
      const bx = Math.sin(i * 2.4 + t * 1.8) * (rx * 0.65);
      const by = Math.cos(i * 1.6) * (ry * 0.5) - f * 8;
      ctx.globalAlpha = (1 - f) * 0.75;
      ctx.beginPath();
      ctx.arc(bx, by, 1.6 * (1 - f), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function desenharGotaPlasmaOrganica(ctx, energia, corPlasma, corForte, t, glitch) {
    // Forma arredondada organica de espirito/chama suave centrada no peito (y: -16..+20)
    // NUNCA mais triangulo pontudo acima da mascara!
    const ondaA = Math.sin(t * 4.5) * 1.2;
    const ondaB = Math.cos(t * 3.8 + 1) * 1.1;
    const tipEsq = Math.sin(t * 5.0) * 2.0;
    const tipDir = Math.cos(t * 5.2 + 0.5) * 2.0;

    const desenharCaminho = (ox = 0, oy = 0) => {
      ctx.beginPath();
      // Cupula arredondada superior suave em y = -16 (logo abaixo da mascara)
      ctx.moveTo(ox - 12 + ondaB, oy - 2);
      ctx.bezierCurveTo(ox - 12, oy - 14, ox - 8, oy - 16, ox, oy - 16);
      ctx.bezierCurveTo(ox + 8, oy - 16, ox + 12, oy - 14, ox + 12 - ondaB, oy - 2);
      // Lateral direita descendo para ponta eterea direita
      ctx.bezierCurveTo(ox + 13 + ondaA, oy + 8, ox + 9, oy + 17, ox + 5, oy + 21 + tipDir);
      // Entalhe central entre as duas pontas etereas
      ctx.bezierCurveTo(ox + 2, oy + 16, ox - 2, oy + 16, ox - 5, oy + 21 + tipEsq);
      // Lateral esquerda subindo
      ctx.bezierCurveTo(ox - 9, oy + 17, ox - 13 - ondaA, oy + 8, ox - 12 + ondaB, oy - 2);
      ctx.closePath();
    };

    if (glitch) {
      // Glitch RGB: fatias horizontais deslocadas
      ctx.save();
      ctx.globalAlpha = 0.55 * energia;
      ctx.fillStyle = '#FF0055';
      desenharCaminho(-3.5, 0);
      ctx.fill();

      ctx.fillStyle = '#00F0FF';
      desenharCaminho(3.5, 0);
      ctx.fill();
      ctx.restore();
    }

    // 1. Bloom aditivo externo amplo (lighter)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gradBloom = ctx.createRadialGradient(0, 0, 3, 0, 0, 24);
    gradBloom.addColorStop(0, corRgba(corForte, 0.45 * energia));
    gradBloom.addColorStop(0.65, corRgba(corPlasma, 0.18 * energia));
    gradBloom.addColorStop(1, corRgba(corPlasma, 0));

    ctx.fillStyle = gradBloom;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Corpo do plasma com gradiente radial rico
    ctx.save();
    const gradCorpo = ctx.createRadialGradient(0, -2, 2, 0, 2, 19);
    gradCorpo.addColorStop(0, '#FFFFFF');
    gradCorpo.addColorStop(0.28, corForte);
    gradCorpo.addColorStop(0.72, corPlasma);
    gradCorpo.addColorStop(1, corRgba(corPlasma, 0.12));

    ctx.fillStyle = gradCorpo;
    ctx.shadowColor = corPlasma;
    ctx.shadowBlur = Math.max(4, 12 * energia);
    desenharCaminho(0, 0);
    ctx.fill();

    // Contorno suave luminoso
    ctx.strokeStyle = corRgba(corForte, 0.45);
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // 3. 3 mini-fagulhas internas subindo suavemente dentro do nucleo
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 3; i++) {
      const sf = ((t * 2.2 + i * 0.33) % 1);
      const sx = Math.sin(t * 4.0 + i * 2.1) * 4.5;
      const sy = 14 - sf * 26;
      ctx.globalAlpha = (1 - sf) * 0.85;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.2 * (1 - sf * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function desenharCamadaPlasmaEManto(ctx, rig, alvo, cor, t) {
    const corpoPos = val2D(rig.corpoPos, 0, -46);
    const corpoScale = val2D(rig.corpoScale, 1, 1);
    const corpoRot = val1D(rig.corpoRot, 0);
    const calor = val1D(rig.calor, 0);
    const derretido = val1D(rig.derretido, 0);
    const energia = Math.max(0.2, val1D(rig.nucleoEnergia, 1));
    const abertura = val1D(rig.mantoAbertura, 1);
    const glitch = Boolean(alvo && alvo.glitchFrames && alvo.glitchFrames > 0);

    const corPlasma = obterCorCalor(cor.luz, calor);

    // Se derretido: desenha poca de plasma luminosa no chao
    if (derretido > 0.08) {
      desenharPocaPlasma(ctx, derretido, corPlasma, cor.forte, t, corpoPos[0]);
    }

    const cosR = Math.cos(corpoRot);
    const sinR = Math.sin(corpoRot);
    const cx = corpoPos[0];
    const cy = corpoPos[1];

    // Ombros e pescoco no espaco da cena
    const shLX = cx + (-16 * cosR - (-2) * sinR);
    const shLY = cy + (-16 * sinR + (-2) * cosR);
    const shRX = cx + (16 * cosR - (-2) * sinR);
    const shRY = cy + (16 * sinR + (-2) * cosR);
    const neckX = cx + (0 * cosR - (-10) * sinR);
    const neckY = cy + (0 * sinR + (-10) * cosR);

    // 2a. Capa Traseira (atras do nucleo de plasma): silhueta escura mais larga dando profundidade 3D
    if (derretido < 0.85 && rig.manto && Array.isArray(rig.manto.nos) && rig.manto.nos.length >= 3) {
      const mnos = rig.manto.nos;
      const ult = mnos.length - 1;
      ctx.save();
      ctx.fillStyle = '#070C12';
      ctx.beginPath();
      ctx.moveTo(shLX - 3, shLY);
      ctx.quadraticCurveTo(neckX, neckY - 2, shRX + 3, shRY);
      ctx.quadraticCurveTo(shRX + 5, (shRY + mnos[ult].y) * 0.5, mnos[ult].x + 3, mnos[ult].y);
      for (let i = ult; i >= 1; i--) {
        const mx = (mnos[i].x + mnos[i - 1].x) / 2;
        const my = (mnos[i].y + mnos[i - 1].y) / 2;
        ctx.quadraticCurveTo(mnos[i].x, mnos[i].y, mx, my);
      }
      ctx.lineTo(mnos[0].x - 3, mnos[0].y);
      ctx.quadraticCurveTo(shLX - 5, (shLY + mnos[0].y) * 0.5, shLX - 3, shLY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2b. Nucleo de Plasma Volumetrico (dentro da transformacao do corpo)
    if (derretido < 0.95) {
      ctx.save();
      const bodyShakeX = (rig.shakeAlvo === 'corpo' ? num(rig.shakeX, 0) : 0);
      const bodyShakeY = (rig.shakeAlvo === 'corpo' ? num(rig.shakeY, 0) : 0);
      ctx.translate(corpoPos[0] + bodyShakeX, corpoPos[1] + bodyShakeY);
      ctx.rotate(corpoRot);
      ctx.scale(corpoScale[0], (1 - derretido * 0.8) * corpoScale[1]);

      desenharGotaPlasmaOrganica(ctx, energia, corPlasma, cor.forte, t, glitch);
      ctx.restore();
    }

    // 2c. Poncho Frontal + Gola Esculpida + Decote em V + Bordado Runico + Fitas
    if (derretido < 0.85 && rig.manto && Array.isArray(rig.manto.nos) && rig.manto.nos.length >= 3) {
      const mnos = rig.manto.nos;
      const ult = mnos.length - 1;
      const midIdx = Math.floor(ult / 2);
      const q1Idx = Math.max(1, Math.floor(ult / 3));
      const q3Idx = Math.min(ult - 1, Math.ceil((ult * 2) / 3));
      ctx.save();

      // Tecido veludo-obsidiana com gradiente direcional rico
      const gradPoncho = ctx.createLinearGradient(neckX, neckY, mnos[midIdx].x, mnos[midIdx].y);
      gradPoncho.addColorStop(0, '#223344');
      gradPoncho.addColorStop(0.35, '#141E28');
      gradPoncho.addColorStop(0.75, '#0B1117');
      gradPoncho.addColorStop(1, '#05090E');

      ctx.fillStyle = gradPoncho;
      ctx.beginPath();
      ctx.moveTo(shLX, shLY);

      // Gola alta com decote em V expressivo deixando o coracao de plasma brilhar no peito
      const vY = neckY + 13;
      ctx.quadraticCurveTo((shLX + neckX) * 0.5, neckY, neckX - 6, neckY + 3);
      ctx.lineTo(neckX, vY);
      ctx.lineTo(neckX + 6, neckY + 3);
      ctx.quadraticCurveTo((shRX + neckX) * 0.5, neckY, shRX, shRY);

      // Conecta ombro direito ate o ultimo no da barra
      if (abertura > 1.4) {
        ctx.quadraticCurveTo(shRX + 10, (shRY + mnos[ult].y) * 0.5, mnos[ult].x + 4, mnos[ult].y);
      } else if (abertura < 0.65) {
        ctx.quadraticCurveTo(shRX - 5, (shRY + mnos[ult].y) * 0.5, mnos[ult].x, mnos[ult].y);
      } else {
        ctx.quadraticCurveTo(shRX + 2, (shRY + mnos[ult].y) * 0.5, mnos[ult].x, mnos[ult].y);
      }

      // Barra inferior por todos os nos (ult ate 0)
      for (let i = ult; i >= 1; i--) {
        const mx = (mnos[i].x + mnos[i - 1].x) / 2;
        const my = (mnos[i].y + mnos[i - 1].y) / 2;
        ctx.quadraticCurveTo(mnos[i].x, mnos[i].y, mx, my);
      }
      ctx.lineTo(mnos[0].x, mnos[0].y);

      // Conecta no 0 de volta ao ombro esquerdo
      if (abertura > 1.4) {
        ctx.quadraticCurveTo(shLX - 10, (shLY + mnos[0].y) * 0.5, shLX, shLY);
      } else if (abertura < 0.65) {
        ctx.quadraticCurveTo(shLX + 5, (shLY + mnos[0].y) * 0.5, shLX, shLY);
      } else {
        ctx.quadraticCurveTo(shLX - 2, (shLY + mnos[0].y) * 0.5, shLX, shLY);
      }

      ctx.closePath();
      ctx.fill();

      // Brilho de contorno (rim light) fino na cor CLI ao longo dos ombros
      ctx.strokeStyle = corRgba(cor.luz, 0.45);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(shLX, shLY);
      ctx.quadraticCurveTo((shLX + neckX) * 0.5, neckY - 1, neckX - 4, neckY + 3);
      ctx.moveTo(neckX + 4, neckY + 3);
      ctx.quadraticCurveTo((shRX + neckX) * 0.5, neckY - 1, shRX, shRY);
      ctx.stroke();

      // Dobras organicas suaves acompanhando os nos do manto
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(neckX - 4, vY);
      ctx.quadraticCurveTo(mnos[q1Idx].x, (vY + mnos[q1Idx].y) * 0.5, mnos[q1Idx].x, mnos[q1Idx].y - 3);
      ctx.moveTo(neckX + 4, vY);
      ctx.quadraticCurveTo(mnos[q3Idx].x, (vY + mnos[q3Idx].y) * 0.5, mnos[q3Idx].x, mnos[q3Idx].y - 3);
      ctx.stroke();

      // Bordado geometrico/runico luminoso: linha tracejada 3.5px acima da barra
      ctx.save();
      ctx.strokeStyle = corRgba(cor.luz, 0.55);
      ctx.lineWidth = 0.9;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(mnos[0].x, mnos[0].y - 3.5);
      for (let i = 1; i <= ult; i++) {
        const mx = (mnos[i].x + mnos[i - 1].x) / 2;
        const my = (mnos[i].y + mnos[i - 1].y) / 2 - 3.5;
        ctx.quadraticCurveTo(mnos[i - 1].x, mnos[i - 1].y - 3.5, mx, my);
      }
      ctx.lineTo(mnos[ult].x, mnos[ult].y - 3.5);
      ctx.stroke();
      ctx.restore();

      // Barra inferior brilhante na cor CLI com bloom suave
      ctx.strokeStyle = cor.luz;
      ctx.lineWidth = 2.0;
      ctx.shadowColor = cor.luz;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(mnos[0].x, mnos[0].y);
      for (let i = 1; i <= ult; i++) {
        const mx = (mnos[i].x + mnos[i - 1].x) / 2;
        const my = (mnos[i].y + mnos[i - 1].y) / 2;
        ctx.quadraticCurveTo(mnos[i - 1].x, mnos[i - 1].y, mx, my);
      }
      ctx.lineTo(mnos[ult].x, mnos[ult].y);
      ctx.stroke();

      // Fitas da gola (rig.fitaEsq, rig.fitaDir) usando fisica real da cadeia
      const desenharFita = (cadeia) => {
        if (!cadeia || !Array.isArray(cadeia.nos) || cadeia.nos.length < 2) return;
        const fn = cadeia.nos;
        ctx.strokeStyle = '#14202C';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fn[0].x, fn[0].y);
        for (let i = 1; i < fn.length - 1; i++) {
          const mx = (fn[i].x + fn[i + 1].x) / 2;
          const my = (fn[i].y + fn[i + 1].y) / 2;
          ctx.quadraticCurveTo(fn[i].x, fn[i].y, mx, my);
        }
        const fim = fn[fn.length - 1];
        ctx.lineTo(fim.x, fim.y);
        ctx.stroke();
        ctx.fillStyle = cor.luz;
        ctx.beginPath();
        ctx.arc(fim.x, fim.y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      };
      if (rig.fitaEsq && rig.fitaDir) {
        desenharFita(rig.fitaEsq);
        desenharFita(rig.fitaDir);
      }

      // Pontas etereas de plasma brilhando suavemente sob a barra do manto + coracao luminoso no decote V
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gradPeito = ctx.createRadialGradient(neckX, neckY + 5, 1, neckX, neckY + 5, 9);
      gradPeito.addColorStop(0, corRgba('#FFFFFF', 0.65 * energia));
      gradPeito.addColorStop(0.45, corRgba(corPlasma, 0.45 * energia));
      gradPeito.addColorStop(1, corRgba(corPlasma, 0));
      ctx.fillStyle = gradPeito;
      ctx.beginPath();
      ctx.arc(neckX, neckY + 5, 9, 0, Math.PI * 2);
      ctx.fill();

      const wispY = mnos[midIdx].y + 2;
      const gradWisp = ctx.createRadialGradient(mnos[midIdx].x, wispY, 1, mnos[midIdx].x, wispY + 4, 12);
      gradWisp.addColorStop(0, corRgba(cor.forte, 0.38 * energia));
      gradWisp.addColorStop(0.6, corRgba(corPlasma, 0.16 * energia));
      gradWisp.addColorStop(1, corRgba(corPlasma, 0));
      ctx.fillStyle = gradWisp;
      ctx.beginPath();
      ctx.ellipse(mnos[midIdx].x, wispY + 3, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  // ---------- [Camada 3] Mascara-Visor Esculpida + Olhos Vetoriais ----------

  function desenharSilhuetaMascaraEsculpida(ctx) {
    // Contorno esculpido organico: testa convexa suave (y = -15 no centro),
    // orelhas/cristas elegantes nos cantos (+/- 16.5, -20.5) e bochechas afuniladas para queixo arredondado
    ctx.beginPath();
    ctx.moveTo(0, -15);
    // Testa convexa suave em direcao a crista esquerda
    ctx.bezierCurveTo(-6, -15, -10.5, -14.5, -13, -15.8);
    // Crista esquerda elegante
    ctx.bezierCurveTo(-15.5, -18.2, -16.8, -20.2, -16.6, -20.8);
    ctx.bezierCurveTo(-15.2, -19.2, -14.2, -15.5, -14.8, -10.5);
    // Bochecha esquerda afunilando para o queixo
    ctx.bezierCurveTo(-15.6, -1.8, -14.0, 7.2, -8.8, 10.6);
    // Queixo suave arredondado
    ctx.bezierCurveTo(-4.2, 12.2, 4.2, 12.2, 8.8, 10.6);
    // Bochecha direita subindo
    ctx.bezierCurveTo(14.0, 7.2, 15.6, -1.8, 14.8, -10.5);
    // Crista direita elegante
    ctx.bezierCurveTo(14.2, -15.5, 15.2, -19.2, 16.6, -20.8);
    ctx.bezierCurveTo(16.8, -20.2, 15.5, -18.2, 13, -15.8);
    // Testa direita fechando no topo convexo
    ctx.bezierCurveTo(10.5, -14.5, 6, -15, 0, -15);
    ctx.closePath();
  }

  function desenharVisorCurvoEmbutido(ctx) {
    // Visor de vidro curvo embutido acompanhando a silhueta da porcelana
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.bezierCurveTo(-6, -10, -10, -10.5, -12, -8);
    ctx.bezierCurveTo(-13.5, -2, -12.5, 5, -8, 8.5);
    ctx.bezierCurveTo(-4, 10, 4, 10, 8, 8.5);
    ctx.bezierCurveTo(12.5, 5, 13.5, -2, 12, -8);
    ctx.bezierCurveTo(10, -10.5, 6, -10, 0, -10);
    ctx.closePath();
  }

  function desenharOlhos(ctx, tipo, lx, ly, cor, t, fecho) {
    const ey = -2.5 + ly;
    const escY = Math.max(0.08, 1 - fecho * 0.92);

    ctx.save();
    // Halo bloom aditivo geral dos olhos
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = cor.luz;
    ctx.shadowBlur = 8;

    switch (tipo) {
      case 'closed': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        for (const ex of [-8.5, 8.5]) {
          ctx.beginPath();
          ctx.arc(ex + lx, ey, 4.2, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
        break;
      }
      case 'sereno': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        for (const ex of [-8.5, 8.5]) {
          const cx = ex + lx;
          ctx.beginPath();
          ctx.moveTo(cx - 4.5, ey);
          ctx.quadraticCurveTo(cx - 2, ey - 2.5 * escY, cx, ey);
          ctx.quadraticCurveTo(cx + 2, ey + 2.5 * escY, cx + 4.5, ey);
          ctx.stroke();
        }
        break;
      }
      case 'happy': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (const ex of [-8.5, 8.5]) {
          ctx.beginPath();
          ctx.arc(ex + lx, ey + 2.5, 4.4, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        }
        // Bochechinhas coradas fofas
        ctx.fillStyle = 'rgba(255, 107, 154, 0.45)';
        ctx.shadowColor = 'rgba(255, 107, 154, 0.45)';
        ctx.shadowBlur = 4;
        for (const bx of [-11.5, 11.5]) {
          ctx.beginPath();
          ctx.ellipse(bx + lx, ey + 5.5, 3.2, 1.8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'wide': {
        ctx.fillStyle = cor.forte;
        for (const ex of [-8.5, 8.5]) {
          ctx.beginPath();
          ctx.ellipse(ex + lx, ey, 5.8, 6.4 * escY, 0, 0, Math.PI * 2);
          ctx.fill();

          // Duplo brilho especular branco
          ctx.save();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex + lx - 1.8, ey - 2.0 * escY, 2.0 * escY, 0, Math.PI * 2);
          ctx.arc(ex + lx + 1.8, ey + 1.8 * escY, 1.1 * escY, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'curioso': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 2.2;
        // Olho esquerdo normal
        ctx.beginPath();
        ctx.ellipse(-8.5 + lx, ey, 5.2, 5.8 * escY, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = cor.forte;
        ctx.beginPath();
        ctx.arc(-8.5 + lx, ey, 2.0 * escY, 0, Math.PI * 2);
        ctx.fill();

        // Olho direito mais arregalado e curioso
        ctx.beginPath();
        ctx.ellipse(8.5 + lx, ey - 1, 6.0, 6.6 * escY, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(8.5 + lx, ey - 1, 2.4 * escY, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'sleepy': {
        ctx.fillStyle = cor.luz;
        for (const ex of [-8.5, 8.5]) {
          ctx.beginPath();
          ctx.arc(ex + lx, ey, 4.6 * escY, 0, Math.PI);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'spiral': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 1.8;
        for (const ex of [-8.5, 8.5]) {
          ctx.beginPath();
          for (let a = 0; a < Math.PI * 3.5; a += 0.25) {
            const r = 0.8 + a * 1.1;
            const sx = ex + lx + Math.cos(a + t * 8) * r;
            const sy = ey + Math.sin(a + t * 8) * r * escY;
            if (a === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          }
          ctx.stroke();
        }
        break;
      }
      case 'esforco': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        // Olho esquerdo >
        ctx.beginPath();
        ctx.moveTo(-11.5 + lx, ey - 3.5);
        ctx.lineTo(-6.5 + lx, ey);
        ctx.lineTo(-11.5 + lx, ey + 3.5);
        ctx.stroke();
        // Olho direito <
        ctx.beginPath();
        ctx.moveTo(11.5 + lx, ey - 3.5);
        ctx.lineTo(6.5 + lx, ey);
        ctx.lineTo(11.5 + lx, ey + 3.5);
        ctx.stroke();
        break;
      }
      case 'scan': {
        const scanOffset = Math.sin(t * 7) * 3.5;
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 1.8;
        for (const ex of [-8.5, 8.5]) {
          ctx.beginPath();
          ctx.moveTo(ex + lx - 5, ey + scanOffset);
          ctx.lineTo(ex + lx + 5, ey + scanOffset);
          ctx.stroke();
          // Pontinhos de telemetria
          ctx.fillStyle = cor.forte;
          ctx.fillRect(ex + lx - 3, ey - 3, 2, 2);
          ctx.fillRect(ex + lx + 1, ey + 2, 2, 2);
        }
        break;
      }
      case 'pisca_medo': {
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        // Olho esquerdo espremido >
        ctx.beginPath();
        ctx.moveTo(-11.5 + lx, ey - 3.5);
        ctx.lineTo(-6.5 + lx, ey);
        ctx.lineTo(-11.5 + lx, ey + 3.5);
        ctx.stroke();

        // Olho direito arregalado de susto
        ctx.beginPath();
        ctx.ellipse(8.5 + lx, ey, 4.2, 5.5 * escY, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = cor.forte;
        ctx.beginPath();
        ctx.arc(8.5 + lx, ey, 2.0 * escY, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'open':
      default: {
        // Formato amendoa/capsula levemente inclinada super fofa e expressiva
        ctx.fillStyle = cor.luz;
        for (const ex of [-8.5, 8.5]) {
          const rotOlho = ex > 0 ? -0.09 : 0.09;
          ctx.beginPath();
          ctx.ellipse(ex + lx, ey, 4.4, 6.0 * escY, rotOlho, 0, Math.PI * 2);
          ctx.fill();

          // Duplo brilho especular branco (catchlight principal + secundario) que da VIDA real
          ctx.save();
          ctx.fillStyle = '#FFFFFF';
          ctx.shadowBlur = 0;
          const hx = ex > 0 ? (ex + lx - 1.2) : (ex + lx + 1.2);
          ctx.beginPath();
          ctx.arc(hx, ey - 2.2 * escY, 1.6 * escY, 0, Math.PI * 2);
          ctx.arc(hx + (ex > 0 ? 2.4 : -2.4), ey + 1.8 * escY, 0.8 * escY, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
    }
    ctx.restore(); // restore lighter
    ctx.restore();
  }

  function desenharBoca(ctx, boca, cor, t) {
    if (!boca) return;
    ctx.save();
    ctx.shadowColor = cor.luz;
    ctx.shadowBlur = 5;

    if (boca === 'smile') {
      ctx.strokeStyle = cor.luz;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 5.2, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (boca === 'big') {
      ctx.fillStyle = cor.luz;
      ctx.beginPath();
      ctx.ellipse(0, 5.5, 3.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (boca === 'open') {
      ctx.fillStyle = cor.luz;
      for (let i = -1; i <= 1; i++) {
        const hEq = 2 + Math.abs(Math.sin(t * 12 + i * 1.2)) * 4.0;
        ctx.fillRect(i * 3.5 - 1.0, 5.5 - hEq / 2, 2.0, hEq);
      }
    }
    ctx.restore();
  }

  function desenharAcessoriosMascara(ctx, props, cor, t) {
    if (!props) return;

    // 1. Faixa de treino frontal (academia)
    if (props.tipo === 'academia' && props.faixaVisivel !== false) {
      ctx.save();
      ctx.strokeStyle = cor.luz;
      ctx.lineWidth = 3.0;
      ctx.shadowColor = cor.luz;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(-16, -7);
      ctx.quadraticCurveTo(0, -10, 16, -7);
      ctx.stroke();

      // No lateral
      ctx.fillStyle = cor.forte;
      ctx.beginPath();
      ctx.arc(15, -7, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Oculos de alquimista (alquimista / oculosTortos)
    if (props.tipo === 'alquimista' || props.oculosTortos) {
      ctx.save();
      const torto = props.oculosTortos ? 0.22 : 0;
      const quique = (props.oculosQuique !== undefined) ? num(props.oculosQuique, 0) : 0;
      ctx.translate(0, quique);
      ctx.rotate(torto);

      // Aros metalicos dourado-escuro detalhados
      ctx.strokeStyle = '#B388FF';
      ctx.fillStyle = 'rgba(0, 229, 255, 0.24)';
      ctx.lineWidth = 1.6;

      for (const ox of [-8.5, 8.5]) {
        ctx.beginPath();
        ctx.arc(ox, -2.5, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Reflexo diagonal de vidro
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(ox - 3, -5.5);
        ctx.lineTo(ox + 3, 0.5);
        ctx.stroke();
        ctx.restore();
      }

      // Ponte central
      ctx.beginPath();
      ctx.moveTo(-2.3, -2.5);
      ctx.lineTo(2.3, -2.5);
      ctx.stroke();

      ctx.restore();
    }

    // 3. Capacete/Visor holografico de arquiteto
    if (props.tipo === 'arquiteto') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#00F0FF';
      ctx.lineWidth = 1.4;
      ctx.shadowColor = '#00F0FF';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(0, -3, 19, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();

      // Reticula HUD sutil acima da testa
      ctx.fillStyle = '#00F0FF';
      ctx.fillRect(-15, -13, 4, 1.5);
      ctx.fillRect(11, -13, 4, 1.5);
      ctx.restore();
    }
  }

  function desenharCamadaMascara(ctx, rig, alvo, cor, t) {
    const corpoPos = val2D(rig.corpoPos, 0, -46);
    const mascaraOff = val2D(rig.mascaraOff, 0, -10);
    const mascaraRot = val1D(rig.mascaraRot, 0);

    const mx = corpoPos[0] + mascaraOff[0];
    const my = corpoPos[1] + mascaraOff[1];

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mascaraRot);

    // 1. Sombra suave projetada abaixo do queixo
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 13, 11, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Silhueta esculpida de porcelana escura 3D
    const gradPorcelana = ctx.createLinearGradient(0, -21, 0, 12);
    gradPorcelana.addColorStop(0, '#2E3E4E');
    gradPorcelana.addColorStop(0.35, '#151F29');
    gradPorcelana.addColorStop(1, '#080D12');

    ctx.fillStyle = gradPorcelana;
    ctx.strokeStyle = '#3A4D5E';
    ctx.lineWidth = 1.3;
    desenharSilhuetaMascaraEsculpida(ctx);
    ctx.fill();
    ctx.stroke();

    // 3. Highlight especular fino DENTRO da borda superior da testa e pontas das cristas
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8.5, -13.4);
    ctx.quadraticCurveTo(0, -14.4, 8.5, -13.4);
    ctx.stroke();
    // Pontinhas brilhantes nas duas cristas
    ctx.fillStyle = '#6D8BA6';
    ctx.beginPath();
    ctx.arc(-16.1, -20.1, 0.9, 0, Math.PI * 2);
    ctx.arc(16.1, -20.1, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. Visor de vidro curvo embutido (preto profundo CRT + reflexo diagonal)
    ctx.fillStyle = '#020508';
    ctx.strokeStyle = corRgba(cor.luz, 0.18);
    ctx.lineWidth = 1.0;
    desenharVisorCurvoEmbutido(ctx);
    ctx.fill();
    ctx.stroke();

    // Reflexo diagonal de vidro
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-10, -8);
    ctx.lineTo(8, 8);
    ctx.stroke();
    ctx.restore();

    // 5. Olhos ou Venda
    const props = (alvo && alvo.props) ? alvo.props : {};
    if (alvo && alvo.vendado) {
      ctx.save();
      ctx.fillStyle = '#0F161C';
      ctx.strokeStyle = cor.fraca;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      roundRect(ctx, -15, -7, 30, 10, 3);
      ctx.fill();
      ctx.stroke();

      // Nozinho lateral elegante
      ctx.fillStyle = cor.luz;
      ctx.beginPath();
      ctx.arc(15, -2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const tipoOlho = (alvo && (alvo.olhos || alvo.eyes)) || 'open';
      const olhar = val2D(rig.olharPos, (alvo && (alvo.olharX !== undefined ? alvo.olharX : alvo.lx)) || 0, (alvo && (alvo.olharY !== undefined ? alvo.olharY : alvo.ly)) || 0);
      const lx = olhar[0] * 3.2;
      const ly = olhar[1] * 2.2;
      const fecho = Math.max(0, Math.min(1, val1D(rig.pisca, 0)));
      desenharOlhos(ctx, tipoOlho, lx, ly, cor, t, fecho);
    }

    // 6. Boca opcional
    const boca = (alvo && (alvo.boca || alvo.mouth)) || '';
    desenharBoca(ctx, boca, cor, t);

    // 7. Acessorios acoplados a mascara
    desenharAcessoriosMascara(ctx, props, cor, t);

    ctx.restore();
  }

  // ---------- [Camada 4] Maos Espirituais Esculpidas + Smear Sakuga ----------

  function desenharSmearSakuga(ctx, smear, cor) {
    if (!smear || typeof smear.ativo !== 'function' || !smear.ativo()) return;
    const pts = smear.pontos;
    if (!Array.isArray(pts) || pts.length < 2) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Constroi poligono de fita em crescente usando vetores perpendiculares
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < pts.length; i++) {
      const f = i / (pts.length - 1);
      const w = 0.5 + 8.5 * f; // de 0.5px na cauda ate 9.0px na frente
      const hw = w * 0.5;

      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      const dx = pNext.x - pPrev.x;
      const dy = pNext.y - pPrev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      leftPts.push({ x: pts[i].x + nx * hw, y: pts[i].y + ny * hw });
      rightPts.push({ x: pts[i].x - nx * hw, y: pts[i].y - ny * hw });
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();

    // Gradiente translucido cor.luz -> cor.forte -> #FFFFFF
    const pTail = pts[0];
    const pHead = pts[pts.length - 1];
    const gradSmear = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
    gradSmear.addColorStop(0, corRgba(cor.luz, 0.05));
    gradSmear.addColorStop(0.5, corRgba(cor.forte, 0.45));
    gradSmear.addColorStop(1, 'rgba(255, 255, 255, 0.85)');

    ctx.fillStyle = gradSmear;
    ctx.fill();

    ctx.restore();
  }

  function desenharRastroEtereoMao(ctx, x1, y1, x2, y2, cor) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 26) return; // Nao desenha nada se proximo

    // 2 micro-pontinhos luminosos sutis apenas quando a mao esta longe
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = corRgba(cor.luz, 0.22);
    for (const f of [0.4, 0.7]) {
      const inv = 1 - f;
      const midY = (y1 + y2) * 0.5 - 5;
      const px = inv * inv * x1 + 2 * inv * f * ((x1 + x2) * 0.5) + f * f * x2;
      const py = inv * inv * y1 + 2 * inv * f * midY + f * f * y2;
      ctx.beginPath();
      ctx.arc(px, py, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function desenharMaoEspiritual(ctx, hx, hy, ang, pose, cor) {
    ctx.save();
    ctx.translate(hx, hy);
    if (ang) ctx.rotate(ang);

    // Luva espiritual esculpida
    const gradMao = ctx.createRadialGradient(-1.2, -1.2, 1, 0, 0, 5.8);
    gradMao.addColorStop(0, '#2D3B47');
    gradMao.addColorStop(0.55, '#172129');
    gradMao.addColorStop(1, '#090E13');

    ctx.fillStyle = gradMao;
    ctx.strokeStyle = '#3D4E5C';
    ctx.lineWidth = 1.1;

    if (pose === 'segurando') {
      // Punho fechado firme segurando ferramenta
      ctx.beginPath();
      roundRect(ctx, -5.0, -4.5, 10.0, 9.0, 3.5);
      ctx.fill();
      ctx.stroke();

      // Polegar fechado envolvendo
      ctx.beginPath();
      ctx.ellipse(-2.5, 3.2, 3.2, 2.0, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pose === 'aberta') {
      // Mao estendida / aberta
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.8, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Polegar estendido
      ctx.beginPath();
      ctx.ellipse(-3.8, 2.6, 2.6, 1.8, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Relaxada / suave
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(-2.8, 2.8, 2.4, 1.6, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Punho luminoso na cor CLI
    ctx.strokeStyle = corRgba(cor.luz, 0.6);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(0, -3.8, 3.2, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();

    // Joia energetica no dorso da mao
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = cor.luz;
    ctx.shadowColor = cor.luz;
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-0.4, -0.4, 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function desenharCamadaMaos(ctx, rig, alvo, cor) {
    const maoL = val2D(rig.maoL, -30, -38);
    const maoR = val2D(rig.maoR, 30, -38);
    const angMaoL = val1D(rig.angMaoL, 0);
    const angMaoR = val1D(rig.angMaoR, 0);
    const corpoPos = val2D(rig.corpoPos, 0, -46);

    // 1. Smear Sakuga quando ativo
    desenharSmearSakuga(ctx, rig.smearL, cor);
    desenharSmearSakuga(ctx, rig.smearR, cor);

    // 2. Rastro etereo sutil (sem linhas tracejadas feias!)
    desenharRastroEtereoMao(ctx, corpoPos[0] - 12, corpoPos[1] + 12, maoL[0], maoL[1], cor);
    desenharRastroEtereoMao(ctx, corpoPos[0] + 12, corpoPos[1] + 12, maoR[0], maoR[1], cor);

    // 3. Maos espirituais esculpidas
    const poseL = (alvo && alvo.maoLPose) || 'relaxada';
    const poseR = (alvo && alvo.maoRPose) || 'relaxada';
    desenharMaoEspiritual(ctx, maoL[0], maoL[1], angMaoL, poseL, cor);
    desenharMaoEspiritual(ctx, maoR[0], maoR[1], angMaoR, poseR, cor);
  }

  // ---------- [Camada 5] Props Ilustrados Nivel Studio (Frente!) ----------

  function desenharBigornaEsculpida(ctx, cor, barraPerto, barraCalor) {
    ctx.save();
    // Bigorna de Obsidiana com chifre curvo a esquerda, mesa chanfrada e cintura entalhada
    const gradBigorna = ctx.createLinearGradient(0, -16, 0, 0);
    gradBigorna.addColorStop(0, '#26333D');
    gradBigorna.addColorStop(0.5, '#151D24');
    gradBigorna.addColorStop(1, '#080C10');

    ctx.fillStyle = gradBigorna;
    ctx.strokeStyle = '#4A6273';
    ctx.lineWidth = 1.3;

    ctx.beginPath();
    ctx.moveTo(-18, 0); // canto inferior esquerdo da base
    ctx.lineTo(18, 0);  // canto inferior direito da base
    ctx.lineTo(14, -6); // escalonamento da base
    ctx.lineTo(11, -9); // cintura direita entalhada
    ctx.lineTo(19, -15); // mesa direita chanfrada
    ctx.lineTo(-14, -15); // mesa esquerda
    ctx.lineTo(-22, -11); // ponta do chifre curvo a esquerda
    ctx.lineTo(-13, -9); // curva sob o chifre
    ctx.lineTo(-11, -6); // cintura esquerda
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Chanfro superior metálico brilhante
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-14, -15);
    ctx.lineTo(19, -15);
    ctx.stroke();

    // Reflexo alaranjado quente no topo quando a barra incandescente esta perto
    if (barraPerto) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const c = num(barraCalor, 0.5);
      const gradCalor = ctx.createLinearGradient(-14, -15, 19, -15);
      gradCalor.addColorStop(0, corRgba('#FF3D00', 0.15 * c));
      gradCalor.addColorStop(0.5, corRgba('#FF9100', 0.45 * c));
      gradCalor.addColorStop(1, corRgba('#FFD54F', 0.25 * c));
      ctx.strokeStyle = gradCalor;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-12, -15);
      ctx.lineTo(16, -15);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function desenharBarraOlimpica(ctx, props, maoL, maoR, cor) {
    const barraY = (props.barraY !== undefined) ? num(props.barraY, (maoL[1] + maoR[1]) / 2) : ((maoL[1] + maoR[1]) / 2);
    const env = num(props.envergadura, 0);

    ctx.save();
    // Haste de aco flexivel com curva quadratica real
    ctx.strokeStyle = '#CFD8DC';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-44, barraY);
    ctx.quadraticCurveTo(0, barraY + env, 44, barraY);
    ctx.stroke();

    // Recartilhado / marcas de pegada
    ctx.strokeStyle = '#90A4AE';
    ctx.lineWidth = 1.0;
    for (const sx of [-28, -24, 24, 28]) {
      ctx.beginPath();
      ctx.moveTo(sx, barraY + env * 0.5 - 2);
      ctx.lineTo(sx, barraY + env * 0.5 + 2);
      ctx.stroke();
    }

    // Anilhas duplas 3D chanfradas em cada lado (-40 e +40)
    for (const sx of [-40, 40]) {
      // Anilha externa
      ctx.fillStyle = '#11171D';
      ctx.strokeStyle = '#455A64';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      roundRect(ctx, sx - 4.5, barraY - 15, 9, 30, 2.5);
      ctx.fill();
      ctx.stroke();

      // Anel interno luminoso na cor CLI
      ctx.strokeStyle = corRgba(cor.luz, 0.7);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      roundRect(ctx, sx - 2.5, barraY - 11, 5, 22, 1.5);
      ctx.stroke();

      // Texto nitido GB
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GB', sx, barraY);
    }
    ctx.restore();
  }

  function desenharAstrolabioFrontal(ctx, props, cor, t, corpoPos) {
    const alpha = props.aneisAlpha !== undefined ? Math.max(0, Math.min(1, num(props.aneisAlpha, 1))) : 1;
    if (alpha <= 0.02) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const pulso = (props.alinhamento !== undefined)
      ? num(props.alinhamento, 0)
      : ((props.pulsoClareza !== undefined) ? num(props.pulsoClareza, 0) : 0);

    const cyTorso = corpoPos[1] + 4; // orbita em torno do torso, NUNCA sobre o rosto
    ctx.translate(corpoPos[0], cyTorso);

    const aneis = [
      { v: 1.4, inc: 0.35, r: 44, ex: 16 },
      { v: -1.7, inc: -0.45, r: 38, ex: 14 },
      { v: 2.1, inc: 0.8, r: 32, ex: 11 },
    ];

    const orbesPos = [];

    // Metade FRONTAL dos 3 aneis de astrolabio (0 ate Math.PI)
    for (let i = 0; i < aneis.length; i++) {
      const a = aneis[i];
      ctx.save();
      ctx.rotate(a.inc * (1 - pulso * 0.3));
      ctx.strokeStyle = corRgba(cor.luz, 0.5 + pulso * 0.45);
      ctx.lineWidth = 1.4;
      ctx.shadowColor = cor.luz;
      ctx.shadowBlur = 6;

      const ry = Math.max(2.5, a.ex * Math.abs(Math.cos(t * a.v * (1 - pulso * 0.6))));
      ctx.beginPath();
      ctx.ellipse(0, 0, a.r, ry, 0, 0, Math.PI);
      ctx.stroke();

      // Marcacoes astronomicas gravadas na frente
      for (let k = 0; k < 6; k++) {
        const angK = (k / 5) * Math.PI;
        const px = Math.cos(angK) * a.r;
        const py = Math.sin(angK) * ry;
        ctx.beginPath();
        ctx.moveTo(px * 0.95, py * 0.95);
        ctx.lineTo(px * 1.05, py * 1.05);
        ctx.stroke();
      }

      // Orbe luminoso orbitando
      const orbAng = (t * a.v) % (Math.PI * 2);
      if (orbAng >= 0 && orbAng <= Math.PI) {
        const ox = Math.cos(orbAng) * a.r;
        const oy = Math.sin(orbAng) * ry;
        orbesPos.push({ x: ox, y: oy });

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(ox, oy, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    // Sinapses: arcos energeticos curvos conectando orbes
    const sinAlpha = num(props.sinapseAlpha, 0);
    if (sinAlpha > 0.05 && orbesPos.length >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = corRgba(cor.forte, sinAlpha);
      ctx.lineWidth = 1.4;
      ctx.shadowColor = cor.luz;
      ctx.shadowBlur = 8;

      ctx.beginPath();
      ctx.moveTo(orbesPos[0].x, orbesPos[0].y);
      for (let i = 1; i < orbesPos.length; i++) {
        const midX = (orbesPos[i - 1].x + orbesPos[i].x) * 0.5;
        const midY = (orbesPos[i - 1].y + orbesPos[i].y) * 0.5 - 6;
        ctx.quadraticCurveTo(midX, midY, orbesPos[i].x, orbesPos[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function desenharPropsCena(ctx, rig, alvo, cor, t) {
    const props = (alvo && alvo.props) ? alvo.props : {};
    const tipo = props.tipo || '';
    const maoL = val2D(rig.maoL, -30, -38);
    const maoR = val2D(rig.maoR, 30, -38);
    const corpoPos = val2D(rig.corpoPos, 0, -46);

    ctx.save();
    if (rig.shakeAlvo === 'prop') {
      ctx.translate(num(rig.shakeX, 0), num(rig.shakeY, 0));
    }

    switch (tipo) {
      case 'ferreiro': {
        const subBig = props.bigornaSubida !== undefined ? Math.max(0, Math.min(1, num(props.bigornaSubida, 1))) : 1;
        const bCalor = num(props.barraCalor, 0);
        if (subBig > 0.02) {
          ctx.save();
          ctx.translate(24, (1 - subBig) * 16);
          desenharBigornaEsculpida(ctx, cor, true, bCalor);
          ctx.restore();
        }

        // Barra de Codigo Incandescente em Pinca Metalica na mao esquerda
        if (props.barraVisivel !== false) {
          ctx.save();
          ctx.translate(maoL[0], maoL[1]);
          const naBigorna = props.fase === 'forja';
          if (naBigorna) {
            // Na forja, a pinca segura a barra HORIZONTALMENTE sobre a mesa da bigorna!
            ctx.strokeStyle = '#37474F';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(-4, 0);
            ctx.lineTo(6, -1);
            ctx.moveTo(-4, 2);
            ctx.lineTo(6, 2);
            ctx.stroke();

            const corBarra = misturarHex('#FF5722', '#FFFDE7', bCalor);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = corBarra;
            ctx.shadowColor = '#FF6D00';
            ctx.shadowBlur = 12;
            ctx.beginPath();
            roundRect(ctx, 5, -2.5, 19, 5, 1.5);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 4.5px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('<10>', 14.5, 0.2);
            ctx.restore();
          } else {
            // Na inspecao/reaquecimento/tempera, segura verticalmente
            ctx.strokeStyle = '#37474F';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(-6, -4);
            ctx.lineTo(-2, -9);
            ctx.lineTo(2, -9);
            ctx.stroke();

            const corBarra = misturarHex('#FF5722', '#FFFDE7', bCalor);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = corBarra;
            ctx.shadowColor = '#FF6D00';
            ctx.shadowBlur = 10;
            ctx.fillRect(-2.5, -15, 5, 17);

            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 5px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('<>', 0, -11);
            ctx.fillText('10', 0, -5);
            ctx.restore();
          }
          ctx.restore();
        }

        // Martelo de Forja Detalhado na mao direita
        if (props.marteloVisivel !== false) {
          ctx.save();
          ctx.translate(maoR[0], maoR[1]);
          if (props.marteloAng) ctx.rotate(num(props.marteloAng, 0));

          // Cabo ergonomico escuro com virola
          ctx.fillStyle = '#263238';
          ctx.fillRect(-1.5, -17, 3, 19);
          ctx.fillStyle = '#90A4AE';
          ctx.fillRect(-2, -18, 4, 2);

          // Cabeca pesada chanfrada
          const gradMartelo = ctx.createLinearGradient(-7, -22, 7, -22);
          gradMartelo.addColorStop(0, '#78909C');
          gradMartelo.addColorStop(0.5, '#455A64');
          gradMartelo.addColorStop(1, '#37474F');
          ctx.fillStyle = gradMartelo;
          ctx.beginPath();
          roundRect(ctx, -7, -22, 14, 8, 2);
          ctx.fill();

          // Runa luminosa CLI gravada no centro do martelo
          ctx.fillStyle = cor.luz;
          ctx.beginPath();
          ctx.arc(0, -18, 1.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }

        // Jato de plasma da ponta da cauda para a barra quando jatoCauda
        if (props.jatoCauda && rig.cauda && Array.isArray(rig.cauda.nos) && rig.cauda.nos.length) {
          const tip = rig.cauda.nos[rig.cauda.nos.length - 1];
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          // Feixe duplo brilhante
          ctx.strokeStyle = corRgba(cor.luz, 0.45);
          ctx.lineWidth = 4.0;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(tip.x, tip.y);
          ctx.lineTo(maoL[0] + 4, maoL[1] - 4);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }

        // Tonel/balde de tempera
        const subBalde = num(props.baldeSubida, 0);
        if (subBalde > 0.05) {
          ctx.save();
          ctx.translate(0, (1 - subBalde) * 16);
          // Balde metalico
          ctx.fillStyle = '#1E282D';
          ctx.strokeStyle = '#37474F';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          roundRect(ctx, -38, -14, 14, 14, 2);
          ctx.fill();
          ctx.stroke();
          // Agua turquesa brilhante ondulando
          ctx.fillStyle = '#00E5FF';
          ctx.fillRect(-36, -12, 10, 4);
          ctx.restore();
        }
        break;
      }
      case 'academia': {
        if (props.barraVisivel !== false) {
          desenharBarraOlimpica(ctx, props, maoL, maoR, cor);
        }
        break;
      }
      case 'meditacao': {
        desenharAstrolabioFrontal(ctx, props, cor, t, corpoPos);
        break;
      }
      case 'explorador': {
        if (props.arquivoVisivel === false) break;
        const arqX = props.arquivoNaMao ? maoL[0] : 18;
        const arqY = props.arquivoNaMao ? maoL[1] : -8;
        ctx.save();
        ctx.translate(arqX, arqY);

        // Painel holografico chanfrado translucido
        ctx.fillStyle = 'rgba(16, 32, 39, 0.85)';
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 1.2;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        roundRect(ctx, -11, -13, 22, 17, 2.5);
        ctx.fill();
        ctx.stroke();

        // Linhas de codigo animadas
        ctx.fillStyle = cor.forte;
        ctx.fillRect(-8, -9, 13, 1.4);
        ctx.fillRect(-8, -5, 9, 1.4);
        ctx.fillRect(-8, -1, 11, 1.4);

        // Paginas luminosas em perspectiva quando folheando
        if (props.folheando) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = corRgba(cor.luz, 0.65);
          for (let i = 0; i < 3; i++) {
            const f = ((t * 3.2 + i * 0.33) % 1);
            ctx.save();
            ctx.translate(f * 18, -f * 20);
            ctx.rotate(f * 0.8);
            ctx.beginPath();
            roundRect(ctx, -4, -5, 8, 10, 1);
            ctx.stroke();
            ctx.restore();
          }
          ctx.restore();
        }
        ctx.restore();
        break;
      }
      case 'alquimista': {
        const subMesa = props.mesaSubida !== undefined ? Math.max(0, Math.min(1, num(props.mesaSubida, 1))) : 1;
        ctx.save();
        ctx.translate(0, (1 - subMesa) * 18);

        // Tampo da bancada com borda luminosa e pes chanfrados
        ctx.fillStyle = '#1D272C';
        ctx.strokeStyle = '#37474F';
        ctx.lineWidth = 1.0;
        ctx.fillRect(-28, -6, 56, 4);
        ctx.strokeRect(-28, -6, 56, 4);
        ctx.fillRect(-24, -2, 4, 3);
        ctx.fillRect(20, -2, 4, 3);

        // 3 frascos com formatos diferentes: balao redondo (esq), Erlenmeyer (centro), tubo alto (dir)
        const inclin = val1D(rig.frascoInclin, 0);

        // 1. Balao esferico esquerdo
        ctx.save();
        ctx.translate(-16, -12);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(0, 3, 4.5, 0, Math.PI * 2);
        ctx.moveTo(-1.5, -2);
        ctx.lineTo(-1.5, -5);
        ctx.lineTo(1.5, -5);
        ctx.lineTo(1.5, -2);
        ctx.stroke();
        // Liquido com menisco
        ctx.fillStyle = props.ouroLiquido ? '#FFD54F' : '#00E5FF';
        ctx.beginPath();
        ctx.arc(0, 3, 3.5, 0, Math.PI);
        ctx.fill();
        ctx.restore();

        // 2. Erlenmeyer conico centro
        ctx.save();
        ctx.translate(0, -12);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(-1.5, -5);
        ctx.lineTo(1.5, -5);
        ctx.lineTo(1.5, -2);
        ctx.lineTo(4.5, 6);
        ctx.lineTo(-4.5, 6);
        ctx.lineTo(-1.5, -2);
        ctx.closePath();
        ctx.stroke();
        // Liquido inclinado
        ctx.fillStyle = props.ouroLiquido ? '#FFD54F' : '#E040FB';
        ctx.beginPath();
        ctx.moveTo(-3.5, 3 + inclin * 2);
        ctx.lineTo(3.5, 3 - inclin * 2);
        ctx.lineTo(4.0, 5.5);
        ctx.lineTo(-4.0, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // 3. Tubo alto direito
        ctx.save();
        ctx.translate(16, -12);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        roundRect(ctx, -2.5, -6, 5, 12, 1.5);
        ctx.stroke();
        ctx.fillStyle = props.ouroLiquido ? '#FFD54F' : '#FFD54A';
        ctx.fillRect(-2, 1, 4, 4.5);
        ctx.restore();

        ctx.restore();

        // Bequer na mao esquerda com redemoinho ou ouro liquido
        ctx.save();
        ctx.translate(maoL[0], maoL[1]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        roundRect(ctx, -5, -10, 10, 11, 2);
        ctx.stroke();
        ctx.fillStyle = props.ouroLiquido ? '#FFD54F' : cor.luz;
        ctx.fillRect(-4, -4, 8, 4);

        if (props.redemoinho) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.arc(0, -3, 2.5, 0, Math.PI);
          ctx.stroke();
        }
        ctx.restore();

        // Gota luminosa caindo em formato de lagrima
        if (props.gotaProg > 0 && props.gotaProg < 0.95) {
          const gy = maoR[1] + 4 + props.gotaProg * (maoL[1] - maoR[1] - 8);
          const gx = (maoL[0] + maoR[0]) * 0.5;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = props.ouroLiquido ? '#FFD54F' : cor.forte;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.moveTo(gx, gy - 3);
          ctx.quadraticCurveTo(gx + 2, gy, gx, gy + 3);
          ctx.quadraticCurveTo(gx - 2, gy, gx, gy - 3);
          ctx.fill();
          ctx.restore();
        }

        // Prancheta holografica detalhada
        if (props.pranchetaVis) {
          ctx.save();
          ctx.translate(22, -46);
          ctx.fillStyle = '#102027';
          ctx.strokeStyle = cor.luz;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          roundRect(ctx, -7, -9, 14, 18, 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = cor.forte;
          ctx.fillRect(-4, -5, 8, 1.4);
          ctx.fillRect(-4, -1, 6, 1.4);
          ctx.restore();
        }

        // Check verde-dourado brilhante quando checkOk
        if (props.checkOk) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = '#00E676';
          ctx.lineWidth = 2.8;
          ctx.shadowColor = '#00E676';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(20, -28);
          ctx.lineTo(25, -23);
          ctx.lineTo(34, -34);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'pescador': {
        const portalX = (props.portalX !== undefined) ? num(props.portalX, 34) : 34;
        ctx.save();

        // Portal runico no chao: 2 aneis concentricos giratorios e brilho interno
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = corRgba(cor.luz, 0.25);
        ctx.strokeStyle = cor.luz;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.ellipse(portalX, 0, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = corRgba(cor.forte, 0.6);
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.ellipse(portalX, 0, 12, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Boia holografica com ripples se expandindo
        const boiaY = -3 + num(props.boiaY, 0) * 0.5;
        ctx.fillStyle = cor.forte;
        ctx.beginPath();
        ctx.arc(portalX, boiaY, 3.0, 0, Math.PI * 2);
        ctx.fill();

        // Pacote de dados 3D isometrico saltando do portal
        if (props.pacoteVis) {
          const prog = Math.max(0, Math.min(1, num(props.pacoteProg, 0)));
          const px = portalX + (0 - portalX) * prog;
          const py = -4 + (-40 - (-4)) * prog - Math.sin(prog * Math.PI) * 18;
          ctx.save();
          ctx.translate(px, py);
          ctx.fillStyle = cor.forte;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 8;
          // Cubo isometrico
          ctx.fillRect(-4, -4, 8, 8);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-3, -3, 6, 2);
          ctx.restore();
        }
        ctx.restore();
        break;
      }
      case 'malabarismo': {
        // 3 esferas com rastro no malabarismo
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) {
          const f = ((t * 1.8 + i * 0.33) % 1) * Math.PI * 2;
          const bx = Math.sin(f) * 25;
          const by = -52 + Math.sin(f * 2) * 13;
          ctx.fillStyle = cor.luz;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(bx - 1.2, by - 1.2, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        break;
      }
      case 'erro': {
        // Fogo estilizado multi-camada no chao
        if (props.fogoVis !== false) {
          ctx.save();
          ctx.translate(22, 0);
          // 3 linguas de fogo ondulantes: vermelho externo, laranja medio, amarelo-branco nucleo
          for (let i = -1; i <= 1; i++) {
            const hFogo = 10 + Math.sin(t * 14 + i * 2) * 5;
            const fx = i * 5;
            // Camada externa vermelha
            ctx.fillStyle = '#FF3D00';
            ctx.shadowColor = '#FF3D00';
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.moveTo(fx - 4, 0);
            ctx.quadraticCurveTo(fx, -hFogo - 2, fx + 4, 0);
            ctx.fill();

            // Camada media laranja
            ctx.fillStyle = '#FF9100';
            ctx.beginPath();
            ctx.moveTo(fx - 2.5, 0);
            ctx.quadraticCurveTo(fx, -hFogo * 0.75, fx + 2.5, 0);
            ctx.fill();

            // Nucleo amarelo-branco
            ctx.fillStyle = '#FFF59D';
            ctx.beginPath();
            ctx.moveTo(fx - 1.2, 0);
            ctx.quadraticCurveTo(fx, -hFogo * 0.45, fx + 1.2, 0);
            ctx.fill();
          }
          ctx.restore();
        }

        // Mini-extintor pressurizado detalhado
        if (props.modoBombeiro || props.extintorVis || props.modo === 'bombeiro' || props.extintor) {
          ctx.save();
          ctx.translate(maoR[0], maoR[1]);
          // Cilindro vermelho 3D com destaque especular vertical
          ctx.fillStyle = '#D50000';
          ctx.beginPath();
          roundRect(ctx, -4.5, -14, 9, 16, 2.8);
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillRect(-2, -13, 1.5, 14);

          // Valvula e manometro
          ctx.fillStyle = '#CFD8DC';
          ctx.fillRect(-1.5, -17, 3, 3);
          ctx.fillStyle = '#90A4AE';
          ctx.fillRect(1, -16, 7, 2.2);
          ctx.restore();
        }
        break;
      }
      case 'enviando': {
        // Mini-foguete estilizado com aletas e chama
        ctx.save();
        const fAlt = (t * 42) % 85;
        ctx.translate(22, -15 - fAlt);
        ctx.fillStyle = cor.forte;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(4.5, 5);
        ctx.lineTo(-4.5, 5);
        ctx.closePath();
        ctx.fill();
        // Aletas laterais
        ctx.fillStyle = '#37474F';
        ctx.fillRect(-6, 2, 2, 4);
        ctx.fillRect(4, 2, 2, 4);
        // Chama propulsora
        ctx.fillStyle = '#FF9100';
        ctx.beginPath();
        ctx.moveTo(-2, 5);
        ctx.lineTo(0, 10 + Math.sin(t * 18) * 3);
        ctx.lineTo(2, 5);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'arquiteto': {
        // Blueprint holografico detalhado com grade e nos
        ctx.save();
        ctx.translate(20, -36);
        ctx.strokeStyle = '#00F0FF';
        ctx.lineWidth = 1.0;
        ctx.shadowColor = '#00F0FF';
        ctx.shadowBlur = 7;
        ctx.beginPath();
        roundRect(ctx, -13, -16, 26, 32, 2);
        ctx.stroke();

        ctx.fillStyle = '#00F0FF';
        ctx.beginPath();
        ctx.arc(-7, -7, 2, 0, Math.PI * 2);
        ctx.arc(7, 7, 2, 0, Math.PI * 2);
        ctx.arc(7, -7, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-7, -7);
        ctx.lineTo(7, 7);
        ctx.lineTo(7, -7);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'bibliotecario': {
        // Livros frontais abertos (sin(ang) >= 0)
        const tOrb = props.tOrbita !== undefined ? num(props.tOrbita, t) : t;
        ctx.save();
        ctx.translate(corpoPos[0], corpoPos[1] + 2);
        for (let i = 0; i < 3; i++) {
          const ang = tOrb * 2.2 + (i * Math.PI * 2) / 3;
          const s = Math.sin(ang);
          if (s >= 0) {
            const lx = Math.cos(ang) * 32;
            const ly = s * 10;
            ctx.save();
            ctx.translate(lx, ly);
            ctx.fillStyle = '#102027';
            ctx.strokeStyle = cor.luz;
            ctx.lineWidth = 1.2;
            ctx.shadowColor = cor.luz;
            ctx.shadowBlur = 6;
            ctx.beginPath();
            roundRect(ctx, -5, -7, 10, 14, 1.5);
            ctx.fill();
            ctx.stroke();
            // Paginas brilhantes
            ctx.fillStyle = cor.forte;
            ctx.fillRect(-3, -4, 6, 1.2);
            ctx.fillRect(-3, 0, 4, 1.2);
            ctx.restore();
          }
        }
        ctx.restore();
        break;
      }
      case 'cooldown': {
        // Caneca de ceramica escura com asa e cafe luminoso
        ctx.save();
        ctx.translate(maoR[0], maoR[1]);
        ctx.fillStyle = '#263238';
        ctx.beginPath();
        roundRect(ctx, -4.5, -8.5, 9, 9, 2);
        ctx.fill();
        // Asa
        ctx.strokeStyle = '#37474F';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(5.5, -4, 2.5, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
        // Vapor suave ondulante
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(0, -9.5);
        ctx.quadraticCurveTo(Math.sin(t * 4) * 3, -16, 0, -22);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'delegando': {
        // Mini-Lumen ajudante com micro-mascara
        ctx.save();
        const wx = 36 + Math.cos(t * 3) * 6;
        const wy = -44 + Math.sin(t * 3) * 4;
        ctx.translate(wx, wy);
        ctx.fillStyle = cor.luz;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        // Micro-mascara com olhinhos felizes
        ctx.fillStyle = '#070B10';
        ctx.fillRect(-2.5, -1, 1.5, 1.5);
        ctx.fillRect(1, -1, 1.5, 1.5);
        ctx.restore();
        break;
      }
      case 'precisa': {
        // Prancheta + exclamacao neon elegante
        ctx.save();
        ctx.translate(0, -94);
        const pulso = 1 + Math.sin(t * 8) * 0.14;
        ctx.scale(pulso, pulso);
        ctx.fillStyle = '#FFD54A';
        ctx.beginPath();
        roundRect(ctx, -8.5, -10.5, 17, 17, 4);
        ctx.fill();
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', 0, -2);
        ctx.restore();
        break;
      }
      case 'concluido': {
        // Check triunfante com halo
        ctx.save();
        ctx.translate(0, -96);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#00E676';
        ctx.lineWidth = 3.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = '#00E676';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(-11, 0);
        ctx.lineTo(-3, 8);
        ctx.lineTo(12, -7);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ouvindo': {
        // Arcos de onda sonora suaves
        ctx.save();
        ctx.translate(22, -56);
        ctx.strokeStyle = cor.luz;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 6;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 3; i++) {
          const r = 6 + ((t * 14 + i * 5) % 15);
          ctx.globalAlpha = Math.max(0.1, 1 - (r - 6) / 15);
          ctx.beginPath();
          ctx.arc(0, 0, r, -0.7, 0.7);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'perguntando': {
        // ? estilizado
        ctx.save();
        ctx.translate(0, -94);
        ctx.fillStyle = cor.luz;
        ctx.shadowColor = cor.luz;
        ctx.shadowBlur = 8;
        ctx.font = 'bold 18px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 0);
        ctx.restore();
        break;
      }
      default:
        break;
    }

    // Starburst de Impacto (Game feel imediato!)
    const impactVal = num(rig.impactFlash, 0);
    const hitVal = num(rig.hitstopRestante, 0);
    if (impactVal > 0.02 || (hitVal > 0.02 && num(rig.shakeAmp, 0) > 1.5)) {
      const impX = num(rig.impactX, 18);
      const impY = num(rig.impactY, -14);
      ctx.save();
      ctx.translate(impX, impY);
      ctx.globalCompositeOperation = 'lighter';

      // Estrela nitida de 6 pontas
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = '#FFD54F';
      ctx.shadowBlur = 12;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(1.4, 0);
        ctx.lineTo(0, 9);
        ctx.lineTo(-1.4, 0);
        ctx.closePath();
        ctx.fill();
      }

      // Anel de choque rapido
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }

  function desenharReacoesSobrepostas(ctx, info, cor, t) {
    if (!info) return;

    if (info.susto) {
      ctx.save();
      ctx.translate(0, -96);
      ctx.fillStyle = '#FFD54A';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      roundRect(ctx, -10, -12, 20, 18, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, -3);
      ctx.restore();
    }

    if (info.achou) {
      ctx.save();
      ctx.translate(0, -98);
      ctx.fillStyle = '#FFD54A';
      ctx.shadowColor = '#FFD54A';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, -6, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#37474F';
      ctx.fillRect(-3, 2, 6, 4);
      ctx.restore();
    }

    if (typeof info.carinho === 'number' && info.carinho >= 0) {
      const f = (info.carinho % 1);
      ctx.save();
      ctx.translate(0, -42 - f * 38);
      ctx.globalAlpha = 1 - f;
      ctx.fillStyle = '#FF4081';
      ctx.shadowColor = '#FF4081';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-4, -5, -8, -2, -8, 2);
      ctx.bezierCurveTo(-8, 6, -4, 9, 0, 12);
      ctx.bezierCurveTo(4, 9, 8, 6, 8, 2);
      ctx.bezierCurveTo(8, -2, 4, -5, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---------- [Camada 6] Particulas de Frente Polidas ----------

  function desenharParticulasFrente(ctx, lista, cor) {
    if (!Array.isArray(lista) || lista.length === 0) return;

    ctx.save();
    for (let i = 0; i < lista.length; i++) {
      const p = lista[i];
      const vm = posNum(p.vidaMax, 1);
      const prog = num(p.vida, 0) / vm;
      const alpha = Math.max(0, Math.min(1, num(p.alpha, 1) * prog));
      if (alpha <= 0.01) continue;

      ctx.save();
      ctx.globalAlpha = alpha;

      switch (p.tipo) {
        case 'faisca': {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.cor || cor.luz;
          ctx.shadowColor = p.cor || cor.luz;
          ctx.shadowBlur = 6;
          ctx.lineWidth = Math.max(1.0, num(p.tam, 2.5) * 0.75);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(num(p.x, 0), num(p.y, 0));
          ctx.lineTo(num(p.x, 0) - num(p.vx, 0) * 0.05, num(p.y, 0) - num(p.vy, 0) * 0.05);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'vapor':
        case 'fumaca':
        case 'po':
        case 'espuma': {
          // Nuvens macias com gradiente radial (nunca circulos solidos chapados!)
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          const r = posNum(p.tam, 4) * (1 + (1 - prog) * 0.7);
          const corBase = p.cor || '#FFFFFF';

          const gradNuvem = ctx.createRadialGradient(px, py, 0.5, px, py, r);
          gradNuvem.addColorStop(0, corRgba(corBase, 0.55));
          gradNuvem.addColorStop(0.65, corRgba(corBase, 0.22));
          gradNuvem.addColorStop(1, corRgba(corBase, 0));

          ctx.fillStyle = gradNuvem;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'suor': {
          // Lagrima real com curva Bezier e brilho especular branco
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          const sTam = posNum(p.tam, 2.8);
          ctx.fillStyle = '#64B5F6';
          ctx.beginPath();
          ctx.moveTo(px, py - sTam);
          ctx.bezierCurveTo(px + sTam, py, px + sTam * 0.8, py + sTam, px, py + sTam);
          ctx.bezierCurveTo(px - sTam * 0.8, py + sTam, px - sTam, py, px, py - sTam);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(px - sTam * 0.3, py, sTam * 0.25, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'bolha': {
          // Esfera translucida com arco de reflexo especular
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          const bTam = posNum(p.tam, 3.5);
          ctx.strokeStyle = p.cor || 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.arc(px, py, bTam, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(px, py, bTam * 0.7, -1.2, -0.4);
          ctx.stroke();

          // Mini texto de codigo se quase estourando
          if (prog < 0.4 && p.texto) {
            ctx.fillStyle = cor.luz;
            ctx.font = '7px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(p.texto, px, py);
          }
          break;
        }
        case 'token': {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          ctx.save();
          ctx.translate(px, py);
          if (p.rot) ctx.rotate(num(p.rot, 0));
          ctx.fillStyle = p.cor || cor.luz;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 6;
          const s = posNum(p.tam, 4) * 0.8;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s, 0);
          ctx.lineTo(0, s);
          ctx.lineTo(-s, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'onda': {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          const r = posNum(p.r, 4);
          ctx.strokeStyle = p.cor || cor.luz;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'splash': {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          const sz = posNum(p.tam, 3);
          ctx.fillStyle = p.cor || cor.luz;
          ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
          break;
        }
        case 'confete': {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          ctx.save();
          ctx.translate(px, py);
          if (p.rot) ctx.rotate(num(p.rot, 0));
          ctx.fillStyle = p.cor || '#FFFFFF';
          ctx.fillRect(-2, -3, 4, 6);
          ctx.restore();
          break;
        }
        case 'estrela': {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          ctx.save();
          ctx.translate(px, py);
          if (p.rot) ctx.rotate(num(p.rot, 0));
          ctx.fillStyle = p.cor || cor.forte;
          ctx.shadowColor = cor.luz;
          ctx.shadowBlur = 6;
          const st = posNum(p.tam, 3.5);
          ctx.beginPath();
          ctx.moveTo(0, -st);
          ctx.lineTo(st * 0.3, 0);
          ctx.lineTo(0, st);
          ctx.lineTo(-st * 0.3, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'coracao': {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          ctx.save();
          ctx.translate(px, py);
          ctx.fillStyle = p.cor || '#FF4081';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-2, -3, -4, -1, -4, 1);
          ctx.bezierCurveTo(-4, 3, -2, 5, 0, 7);
          ctx.bezierCurveTo(2, 5, 4, 3, 4, 1);
          ctx.bezierCurveTo(4, -1, 2, -3, 0, 0);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'texto': {
          ctx.fillStyle = p.cor || cor.luz;
          ctx.font = '8px monospace';
          ctx.fillText(p.texto || '', num(p.x, 0), num(p.y, 0));
          break;
        }
        default: {
          const px = num(p.x, 0);
          const py = num(p.y, 0);
          ctx.fillStyle = p.cor || '#FFFFFF';
          ctx.beginPath();
          ctx.arc(px, py, posNum(p.tam, 2), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------- [Camada 7] Teletransporte ----------

  function desenharTeletransporte(ctx, mascara, cor) {
    if (mascara >= 1) return;
    const m = Math.max(0, Math.min(1, num(mascara, 1)));

    ctx.save();
    // Linha de scan varrendo verticalmente com faixas de interferencia
    const scanY = 5 - (1 - m) * 115;
    const scanW = 48;

    const gradScan = ctx.createLinearGradient(-scanW, scanY, scanW, scanY);
    gradScan.addColorStop(0, corRgba(cor.luz, 0));
    gradScan.addColorStop(0.5, cor.luz);
    gradScan.addColorStop(1, corRgba(cor.luz, 0));

    ctx.strokeStyle = gradScan;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = cor.luz;
    ctx.shadowBlur = 10;

    ctx.beginPath();
    ctx.moveTo(-scanW, scanY);
    ctx.lineTo(scanW, scanY);
    ctx.stroke();

    ctx.fillStyle = corRgba(cor.forte, 0.45);
    for (let i = -2; i <= 2; i++) {
      ctx.fillRect(i * 16 - 6, scanY + (i % 2 === 0 ? -3 : 3), 12, 1.2);
    }
    ctx.restore();
  }

  // ---------- Funcao Principal: desenharVendel ----------

  /**
   * desenharVendel(ctx, rig, alvo, info)
   * Renderiza as camadas modulares do Vendel (Lumen).
   * Ordem de camadas:
   *  [Camada 0] Piso OLED Iluminado + Sombra de Contato + Poeira Ambiente
   *  [Camada 0.5] Aura Megabrain
   *  [Camada 1] Cauda-Cabo de Fibra Optica Afilada
   *  [Camada 1.5] Props Traseiros (Profundidade 3D)
   *  [Camada 2] Manto Traseiro + Nucleo de Plasma Volumetrico + Poncho Frontal
   *  [Camada 3] Mascara-Visor Esculpida + Olhos Vetoriais com Alma
   *  [Camada 4] Maos Espirituais Esculpidas + Smear Sakuga
   *  [Camada 5] Props Ilustrados Nivel Studio + Starburst de Impacto + Reacoes
   *  [Camada 6] Particulas de Frente Polidas
   *  [Camada 7] Teletransporte
   */
  function desenharVendel(ctx, rig, alvo, info) {
    if (!ctx) return;

    const r = rig || {};
    const a = alvo || {};
    const inf = info || {};

    const cor = inf.cor || {
      luz: '#00E676',
      forte: '#B9F6CA',
      fraca: '#0A5C32',
    };
    const t = num(inf.t, 0);
    const mascara = inf.mascara !== undefined ? num(inf.mascara, 1) : 1;

    ctx.save();

    // 0. Tremor de cena e escala
    if (r.shakeAlvo === 'cena') {
      ctx.translate(num(r.shakeX, 0), num(r.shakeY, 0));
    }
    const esc = val1D(r.escalaCena, 1);
    if (Math.abs(esc - 1) > 0.002) {
      ctx.scale(esc, esc);
    }

    const corpoPos = val2D(r.corpoPos, 0, -46);

    // [Camada 0] Piso OLED Iluminado + Sombra de Contato + Poeira Ambiente (y = 0)
    desenharCamadaPisoESombra(ctx, corpoPos, cor, t, r);

    // [Camada 0.5] Aura Megabrain (atras do boneco)
    desenharAuraMegabrain(ctx, corpoPos, inf, cor, t);

    // [Camada 1] Cauda-Cabo de Fibra Optica Afilada
    desenharCamadaCauda(ctx, r.cauda, a, cor, t);

    // [Camada 1.5] Props Traseiros (Profundidade 3D!)
    desenharPropsTraseiros(ctx, r, a, cor, t);

    // [Camada 2] Manto Traseiro + Nucleo de Plasma Volumetrico + Poncho Frontal
    desenharCamadaPlasmaEManto(ctx, r, a, cor, t);

    // [Camada 3] Mascara-Visor Esculpida + Olhos Vetoriais com Alma
    desenharCamadaMascara(ctx, r, a, cor, t);

    // [Camada 4] Maos Espirituais Esculpidas + Smear Sakuga em Crescente
    desenharCamadaMaos(ctx, r, a, cor);

    // [Camada 5] Props Ilustrados Nivel Studio + Reacoes Sobrepostas + Starburst
    desenharPropsCena(ctx, r, a, cor, t);
    desenharReacoesSobrepostas(ctx, inf, cor, t);

    // [Camada 6] Particulas de Frente Polidas
    if (r.particulas && Array.isArray(r.particulas.lista)) {
      desenharParticulasFrente(ctx, r.particulas.lista, cor);
    }

    // [Camada 7] Efeito de Teletransporte (se mascara < 1)
    desenharTeletransporte(ctx, mascara, cor);

    ctx.restore();
  }

  const VendelRender = {
    desenharVendel,
    corRgba,
    misturarHex,
  };

  if (typeof window !== 'undefined') {
    window.VendelRender = VendelRender;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VendelRender;
  }
  if (typeof globalThis !== 'undefined' && !globalThis.VendelRender) {
    globalThis.VendelRender = VendelRender;
  }
})();
