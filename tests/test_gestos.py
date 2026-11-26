import pytest

from server import gestos, sentidos


def _quadro_faixa(cx_norm: float | None, largura_faixa: int = 8, fundo: int = 30, cor: int = 220) -> bytes:
    """Gera quadro 64x36 cinza com uma faixa vertical simulando a mao em cx_norm (0..1)."""
    w, h = gestos.LARGURA, gestos.ALTURA
    buf = bytearray([fundo] * (w * h))
    if cx_norm is not None:
        cx = int(round(cx_norm * (w - 1)))
        x0 = max(0, cx - largura_faixa // 2)
        x1 = min(w, x0 + largura_faixa)
        for y in range(4, h - 4):
            base = y * w
            for x in range(x0, x1):
                buf[base + x] = cor
    return bytes(buf)


def test_swipe_esquerda():
    det = gestos.DetectorGestos()
    det.processar(_quadro_faixa(None), agora=0.0)
    resultados = []
    posicoes = [0.85, 0.72, 0.58, 0.42, 0.28, 0.14]
    for i, pos in enumerate(posicoes, start=1):
        r = det.processar(_quadro_faixa(pos), agora=i * (1 / 15))
        if r:
            resultados.append(r)
    assert resultados == ["esquerda"]


def test_swipe_direita():
    det = gestos.DetectorGestos()
    det.processar(_quadro_faixa(None), agora=0.0)
    resultados = []
    posicoes = [0.15, 0.28, 0.42, 0.58, 0.72, 0.86]
    for i, pos in enumerate(posicoes, start=1):
        r = det.processar(_quadro_faixa(pos), agora=i * (1 / 15))
        if r:
            resultados.append(r)
    assert resultados == ["direita"]


def test_inverter_direcao():
    det = gestos.DetectorGestos(inverter=True)
    det.processar(_quadro_faixa(None), agora=0.0)
    resultados = []
    for i, pos in enumerate([0.85, 0.70, 0.55, 0.40, 0.22], start=1):
        r = det.processar(_quadro_faixa(pos), agora=i * 0.07)
        if r:
            resultados.append(r)
    assert resultados == ["direita"]


def test_cooldown_ignora_retorno_e_libera_depois():
    det = gestos.DetectorGestos(cooldown_s=0.8)
    det.processar(_quadro_faixa(None), agora=0.0)

    # Primeiro aceno: direita -> esquerda
    disparou = None
    t = 0.0
    for pos in [0.85, 0.70, 0.52, 0.35, 0.18]:
        t += 0.07
        r = det.processar(_quadro_faixa(pos), agora=t)
        if r:
            disparou = r
            break
    assert disparou == "esquerda"

    # Retorno imediato da mao dentro do cooldown nao deve disparar
    retorno = []
    for pos in [0.20, 0.40, 0.60, 0.82]:
        t += 0.07
        r = det.processar(_quadro_faixa(pos), agora=t)
        if r:
            retorno.append(r)
    assert retorno == []

    # Depois do cooldown, novo aceno deve disparar normalmente
    t += 1.0
    det.processar(_quadro_faixa(None), agora=t)
    depois = []
    for pos in [0.15, 0.32, 0.50, 0.68, 0.85]:
        t += 0.07
        r = det.processar(_quadro_faixa(pos), agora=t)
        if r:
            depois.append(r)
    assert depois == ["direita"]


def test_imagem_parada_e_ruido_pequeno_nao_disparam():
    det = gestos.DetectorGestos()
    base = bytearray(_quadro_faixa(None))
    det.processar(bytes(base), agora=0.0)
    for i in range(1, 10):
        q = bytearray(base)
        # Altera apenas 3 pixels espalhados (abaixo de min_pixels)
        q[10 * gestos.LARGURA + (i * 4) % gestos.LARGURA] = 250
        assert det.processar(bytes(q), agora=i * 0.07) is None


def test_flash_global_nao_dispara():
    det = gestos.DetectorGestos()
    escuro = bytes([20] * gestos.TAM_QUADRO)
    claro = bytes([230] * gestos.TAM_QUADRO)
    det.processar(escuro, agora=0.0)
    for i in range(1, 6):
        q = claro if i % 2 else escuro
        assert det.processar(q, agora=i * 0.07) is None


def test_oscilacao_sem_consistencia_nao_dispara():
    det = gestos.DetectorGestos()
    det.processar(_quadro_faixa(None), agora=0.0)
    # Vai e volta rapidamente sem direcao consistente
    posicoes = [0.20, 0.55, 0.25, 0.60, 0.30, 0.55]
    for i, pos in enumerate(posicoes, start=1):
        assert det.processar(_quadro_faixa(pos), agora=i * 0.06) is None


def test_cego_bloqueia_inicio():
    ctrl = gestos.ControladorGestos()
    antigo = sentidos.PRIVACIDADE["cego"]
    try:
        sentidos.PRIVACIDADE["cego"] = True
        resp = ctrl.iniciar({})
        assert resp["ok"] is False
        assert "cego" in resp["erro"]
        assert ctrl.ativo is False
    finally:
        sentidos.PRIVACIDADE["cego"] = antigo


def test_versao_scrcpy():
    assert gestos._versao_scrcpy(r"C:\apps\scrcpy-win64-v5.0.1\scrcpy.exe") == "5.0.1"
    assert gestos._versao_scrcpy(r"C:\apps\scrcpy\scrcpy.exe") == "5.0.1"


def test_ray_hover_e_pinch_tap():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    # Mao em distancia normal z=0.45, aberta -> modo ray
    st = det.processar_interacao(gestos.gerar_quadro_mao(pose="aberta", z=0.45), agora=0.05)
    assert st["visivel"] is True
    assert st["modo"] == "ray"
    assert st["pose"] == "aberta"
    assert st["pressionado"] is False

    # Fecha em pinca por 0.15s (< 0.5s)
    st_pinca = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.10)
    assert st_pinca["modo"] == "ray"
    assert st_pinca["pose"] == "pinca"
    assert st_pinca["pressionado"] is True

    det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.25)

    # Abre para aberta -> dispara tap
    st_abre = det.processar_interacao(gestos.gerar_quadro_mao(pose="aberta", z=0.45), agora=0.26)
    assert st_abre["pressionado"] is False
    assert st_abre["evento"] is not None
    assert st_abre["evento"]["tipo"] == "tap"
    assert st_abre["evento"]["modo"] == "ray"
    assert 0.14 <= st_abre["evento"]["duracao_s"] <= 0.18


def test_long_press_delay_early_release_e_cooldown():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.10)

    st_meio = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.35)
    assert st_meio["pressionado"] is True
    assert 0.40 <= st_meio["progresso_longo"] <= 0.60
    assert st_meio["evento"] is None

    # Segura ate 0.65 (0.55s >= 0.50s) -> dispara long_press
    st_lp = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.65)
    assert st_lp["progresso_longo"] == 1.0
    assert st_lp["evento"] is not None
    assert st_lp["evento"]["tipo"] == "long_press"
    assert st_lp["evento"]["modo"] == "ray"

    # Ao soltar em 0.70, NAO dispara tap duplicado
    st_solta = det.processar_interacao(gestos.gerar_quadro_mao(pose="aberta", z=0.45), agora=0.70)
    assert st_solta["evento"] is None
    assert st_solta["cooldown_ativo"] is True

    # Durante o cooldown de 0.25s, novo pinch e ignorado
    st_ignora = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.80)
    assert st_ignora["pressionado"] is False

    # Apos cooldown (0.30s apos long press, t=0.96), volta a funcionar
    st_volta = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.96)
    assert st_volta["pressionado"] is True
    assert st_volta["cooldown_ativo"] is False


def test_poke_touch_limiting_e_scroll():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    # Mão em pose="apontar" aproximando até z=0.85 (>= limiar_poke=0.72)
    st = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="apontar", z=0.85), agora=0.10)
    assert st["modo"] == "poke"
    assert st["tocado"] is True
    assert st["z_limitado"] == 0.72
    assert st["z_excesso"] > 0
    assert st["pressionado"] is True

    # Pinca em z=0.85 NÃO ativa modo="poke" (ativa "grab")
    det2 = gestos.DetectorGestos()
    det2.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    st_pinca = det2.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.85), agora=0.10)
    assert st_pinca["modo"] == "grab"
    assert st_pinca["modo"] != "poke"

    # Movendo o indicador durante o poke (cy de 0.5 para 0.3) -> poke_scroll com dy < 0
    st_scroll = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.3, pose="apontar", z=0.85), agora=0.18)
    assert st_scroll["arrastando"] is True
    assert st_scroll["evento"] is not None
    assert st_scroll["evento"]["tipo"] == "poke_scroll"
    assert st_scroll["evento"]["modo"] == "poke"
    assert st_scroll["evento"]["dy"] < 0


def test_distance_grab_tres_metodos_e_palm_grab():
    for metodo in ("interactable_to_hand", "anchor_at_hand", "hand_to_interactable"):
        det = gestos.DetectorGestos(metodo_distance_grab=metodo)
        det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

        # Mão em z=0.45 com punho (Palm Grab)
        st_inicio = det.processar_interacao(
            gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="punho", z=0.45),
            agora=0.10,
        )
        assert st_inicio["modo"] == "distance_grab"
        assert st_inicio["evento"] is not None
        assert st_inicio["evento"]["tipo"] == "grab_inicio"
        assert st_inicio["evento"]["gesto_grab"] == "palm_grab"
        assert st_inicio["evento"]["metodo"] == metodo

        # Movendo a mão (Palm Grab mover)
        st_mover = det.processar_interacao(
            gestos.gerar_quadro_mao(cx=0.62, cy=0.5, pose="punho", z=0.45),
            agora=0.18,
        )
        assert st_mover["arrastando"] is True
        assert st_mover["evento"] is not None
        assert st_mover["evento"]["tipo"] == "grab_mover"
        assert st_mover["evento"]["gesto_grab"] == "palm_grab"
        assert st_mover["evento"]["metodo"] == metodo

        # Abrindo a mão -> grab_fim
        st_fim = det.processar_interacao(
            gestos.gerar_quadro_mao(cx=0.62, cy=0.5, pose="aberta", z=0.45),
            agora=0.25,
        )
        assert st_fim["evento"] is not None
        assert st_fim["evento"]["tipo"] == "grab_fim"


def test_pose_detection_joinha_com_gating_e_mirrored_hgi():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    # Mao direita com joinha
    st_dir = det.processar_interacao(
        gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="joinha", mao="direita"),
        agora=0.05,
    )
    assert st_dir["pose"] == "joinha"
    assert st_dir["mao"] == "direita"

    # Mao esquerda com joinha
    det_esq = gestos.DetectorGestos()
    det_esq.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    st_esq = det_esq.processar_interacao(
        gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="joinha", mao="esquerda"),
        agora=0.05,
    )
    assert st_esq["pose"] == "joinha"
    assert st_esq["mao"] == "esquerda"

    # Gating temporal: antes de 0.45s nao dispara evento
    det_gate = gestos.DetectorGestos(pose_gate_s=0.45)
    det_gate.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    for t in [0.05, 0.15, 0.25, 0.35, 0.44]:
        st = det_gate.processar_interacao(
            gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="joinha", mao="direita"),
            agora=t,
        )
        assert st["evento"] is None

    # Aos 0.50s sustentado na zona central -> dispara evento tipo="pose"
    st_ok = det_gate.processar_interacao(
        gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="joinha", mao="direita"),
        agora=0.50,
    )
    assert st_ok["evento"] is not None
    assert st_ok["evento"]["tipo"] == "pose"
    assert st_ok["evento"]["pose"] == "joinha"

    # Fora da zona segura (ex: borda cx=0.04) o gating bloqueia
    det_borda = gestos.DetectorGestos(pose_gate_s=0.45)
    det_borda.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    for t in [0.05, 0.25, 0.55]:
        st_b = det_borda.processar_interacao(
            gestos.gerar_quadro_mao(cx=0.04, cy=0.5, pose="joinha", mao="direita"),
            agora=t,
        )
        assert st_b["evento"] is None


def test_locomocao_gating_snap_e_continuo():
    # 1. Gating por punho na zona inferior (cy >= 0.78) por >= 0.25s
    det = gestos.DetectorGestos(locomocao_gate_s=0.25, estilo_locomocao="snap")
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.82, pose="punho"), agora=0.05)
    assert det.estado_interacao()["locomocao_ativa"] is False

    # Aos 0.35s (0.30s de duracao >= 0.25s) entra em locomocao
    st_loc = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.82, pose="punho"), agora=0.35)
    assert st_loc["locomocao_ativa"] is True
    assert st_loc["modo"] == "locomocao"

    # Mover dx <= -0.20 em snap dispara locomocao snap delta_pagina = 1
    st_snap = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.28, cy=0.82, pose="punho"), agora=0.45)
    assert st_snap["evento"] is not None
    assert st_snap["evento"]["tipo"] == "locomocao"
    assert st_snap["evento"]["estilo"] == "snap"
    assert st_snap["evento"]["direcao"] == "esquerda"
    assert st_snap["evento"]["delta_pagina"] == 1

    # Abrir a mao sai do modo locomocao
    st_aberta = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.28, cy=0.82, pose="aberta"), agora=0.55)
    assert st_aberta["locomocao_ativa"] is False
    assert st_aberta["modo"] != "locomocao"

    # 2. Ativacao explicita via definir_locomocao(True) e estilo continuo
    det_cont = gestos.DetectorGestos(estilo_locomocao="continuo")
    det_cont.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    det_cont.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.5, pose="punho"), agora=0.05)
    det_cont.definir_locomocao(True)

    st_cont = det_cont.processar_interacao(gestos.gerar_quadro_mao(cx=0.65, cy=0.5, pose="punho"), agora=0.15)
    assert st_cont["modo"] == "locomocao"
    assert st_cont["evento"] is not None
    assert st_cont["evento"]["tipo"] == "locomocao"
    assert st_cont["evento"]["estilo"] == "continuo"
    assert st_cont["evento"]["delta_x"] == pytest.approx(0.15, abs=0.02)


def test_controlador_configurar_e_simular():
    ctrl = gestos.ControladorGestos()
    cfg_ini = ctrl.obter_config()
    assert cfg_ini["metodo_distance_grab"] in gestos.METODOS_DISTANCE_GRAB
    assert cfg_ini["estilo_locomocao"] in gestos.ESTILOS_LOCOMOCAO

    # Configurar opcoes validas
    resp = ctrl.configurar({
        "metodo_distance_grab": "interactable_to_hand",
        "estilo_locomocao": "continuo",
        "mao_preferida": "esquerda",
        "limiar_poke": 0.80,
        "long_press_s": 0.65,
        "click_cooldown_s": 0.35,
        "som_feedback": False,
        "inverter": True,
    })
    assert resp["ok"] is True
    cfg_nova = ctrl.obter_config()
    assert cfg_nova["metodo_distance_grab"] == "interactable_to_hand"
    assert cfg_nova["estilo_locomocao"] == "continuo"
    assert cfg_nova["mao_preferida"] == "esquerda"
    assert cfg_nova["limiar_poke"] == 0.80
    assert cfg_nova["long_press_s"] == 0.65
    assert cfg_nova["click_cooldown_s"] == 0.35
    assert cfg_nova["som_feedback"] is False
    assert cfg_nova["inverter"] is True

    # Opcoes invalidas sao ignoradas
    ctrl.configurar({"estilo_locomocao": "estilo_inexistente", "limiar_poke": 5.0})
    cfg_mantida = ctrl.obter_config()
    assert cfg_mantida["estilo_locomocao"] == "continuo"
    assert cfg_mantida["limiar_poke"] == 0.80

    # Simular eventos e atualizar sequencias
    q0 = ctrl.quadro_seq
    e0 = ctrl.evento_seq
    s0 = ctrl.seq
    sim_resp = ctrl.simular({
        "evento": {"tipo": "tap", "modo": "ray", "x": 0.5, "y": 0.5},
        "direcao": "esquerda",
        "mao": {"visivel": True, "modo": "ray"},
    })
    assert sim_resp["ok"] is True
    assert ctrl.quadro_seq == q0 + 1
    assert ctrl.evento_seq == e0 + 1
    assert ctrl.seq == s0 + 1
    assert ctrl.ultimo_gesto == "esquerda"
    assert ctrl.ultimo_evento == {"tipo": "tap", "modo": "ray", "x": 0.5, "y": 0.5}

    info = ctrl.info()
    assert info["quadro_seq"] == ctrl.quadro_seq
    assert info["evento_seq"] == ctrl.evento_seq
    assert info["evento"] == ctrl.ultimo_evento
    assert "config" in info
    assert "mao" in info


def test_swipe_bloqueado_durante_interacao_e_poses():
    # Bloqueado durante toque/arrasto/pinch/grab/poke
    for p, z in (("pinca", 0.45), ("punho", 0.45), ("apontar", 0.85)):
        det = gestos.DetectorGestos()
        det.processar(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
        disparos = []
        for i, pos in enumerate([0.85, 0.70, 0.55, 0.40, 0.25], start=1):
            r = det.processar(gestos.gerar_quadro_mao(cx=pos, cy=0.5, pose=p, z=z), agora=i * 0.07)
            if r:
                disparos.append(r)
        assert disparos == [], f"Swipe disparou indevidamente para pose {p} em z={z}"

    # Nao bloqueado quando a mao passa livre sem pressionar (mesmo se a silhueta parecer apontar longe)
    det_livre = gestos.DetectorGestos()
    det_livre.processar(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    disparos_livre = []
    for i, pos in enumerate([0.85, 0.70, 0.55, 0.40, 0.20], start=1):
        r = det_livre.processar(gestos.gerar_quadro_mao(cx=pos, cy=0.5, pose="apontar", z=0.45), agora=i * 0.07)
        if r:
            disparos_livre.append(r)
    assert disparos_livre == ["esquerda"]

    det_loc = gestos.DetectorGestos()
    det_loc.processar(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    det_loc.definir_locomocao(True)
    disparos_loc = []
    for i, pos in enumerate([0.85, 0.70, 0.55, 0.40, 0.25], start=1):
        r = det_loc.processar(gestos.gerar_quadro_mao(cx=pos, cy=0.82, pose="punho"), agora=i * 0.07)
        if r:
            disparos_loc.append(r)
    assert disparos_loc == [], "Swipe disparou indevidamente com locomocao ativa"


def test_arrasto_incremental_soma_exata_sem_disparar():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    # Inicia pinca em x=0.30
    st0 = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.30, cy=0.5, pose="pinca", z=0.45), agora=0.05)
    x_ini = st0["x"]

    # Move ate x=0.55 em varios quadros
    dxs = []
    posicoes = [0.38, 0.44, 0.50, 0.55]
    for i, px in enumerate(posicoes, start=1):
        st = det.processar_interacao(gestos.gerar_quadro_mao(cx=px, cy=0.5, pose="pinca", z=0.45), agora=0.05 + i * 0.06)
        ev = st.get("evento")
        if ev and ev["tipo"] == "grab_mover":
            dxs.append(ev["dx"])
    x_fim = st["x"]

    # A soma dos dx incrementais deve bater com o deslocamento real (x_fim - x_ini ~ 0.25), nunca 0.70!
    assert len(dxs) >= 3
    assert sum(dxs) == pytest.approx(x_fim - x_ini, abs=1e-3)
    assert sum(dxs) == pytest.approx(0.25, abs=0.03)

    # Com a pinca parada no mesmo lugar (0.55), nao deve emitir novo grab_mover
    st_parado = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.55, cy=0.5, pose="pinca", z=0.45), agora=0.40)
    assert st_parado["evento"] is None


def test_hands_js_dom_arrasto_e_simulacao_via_node():
    import shutil
    import subprocess
    from pathlib import Path

    node = shutil.which("node")
    if not node:
        pytest.skip("node nao disponivel")

    hands_js = (Path(__file__).resolve().parent.parent / "web" / "hands.js").as_posix()
    script = f"""
const fs = require('fs');
const assert = require('assert');

// Mock minimo de browser/DOM para testar web/hands.js de verdade
const elementosPorId = {{}};
const listaAlvos = [];

function criarEl(id, tag = 'DIV', rect = {{ left: 360, top: 150, right: 440, bottom: 230, width: 80, height: 80 }}) {{
  const classes = new Set();
  const listeners = {{}};
  const el = {{
    id,
    tagName: tag,
    value: '30',
    scrollTop: 100,
    hidden: false,
    isConnected: true,
    style: {{}},
    textContent: '',
    innerHTML: '',
    classList: {{
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      contains: (c) => classes.has(c),
      toggle: (c, f) => {{ if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); }}
    }},
    setAttribute: () => {{}},
    getAttribute: () => id,
    addEventListener: (ev, fn) => {{ (listeners[ev] = listeners[ev] || []).push(fn); }},
    dispatchEvent: (ev) => {{ (listeners[ev.type] || []).forEach(fn => fn(ev)); }},
    click: function() {{ this._cliques = (this._cliques || 0) + 1; (listeners.click || []).forEach(fn => fn()); }},
    getBoundingClientRect: () => rect,
    matches: (sel) => sel.includes('#' + id) || Array.from(classes).some(c => sel.includes('.' + c)),
    closest: function(sel) {{ return this.matches(sel) ? this : null; }},
    appendChild: (c) => {{ c.parentNode = el; }},
    removeChild: () => {{}}
  }};
  if (id) elementosPorId[id] = el;
  return el;
}}

criarEl('hands-overlay');
criarEl('hands-ray-svg');
criarEl('hands-ray-linha');
criarEl('hands-magnet-linha');
criarEl('hands-cursor');
criarEl('hands-z-anel');
criarEl('hands-touch-badge');
criarEl('hands-longpress-anel');
criarEl('hands-pose-icone');
criarEl('hands-ghost');
criarEl('hands-locomocao-barra');
criarEl('hands-loc-modo');
criarEl('hands-loc-indicador');
criarEl('hands-hud');
criarEl('botao-hands-hud');
criarEl('hands-hud-fechar');
criarEl('botao-gestos');

const sliderVol = criarEl('midia-volume-slider', 'INPUT');
const tabelaScroll = criarEl('tabela-omni', 'DIV', {{ left: 100, top: 100, right: 300, bottom: 260, width: 200, height: 160 }});
tabelaScroll.classList.add('tabela-scroll');
const btnPlay = criarEl('midia-btn-play', 'BUTTON', {{ left: 500, top: 150, right: 560, bottom: 210, width: 60, height: 60 }});
btnPlay.classList.add('midia-btn');
const telaMidia = criarEl('tela-midia', 'SECTION', {{ left: 0, top: 0, right: 800, bottom: 372, width: 800, height: 372 }});
const telaVendel = criarEl('tela-vendel', 'SECTION', {{ left: 1600, top: 0, right: 2400, bottom: 372, width: 800, height: 372 }});
listaAlvos.push(sliderVol, tabelaScroll, btnPlay);

let volumesEnviados = [];
let paginasNavegadas = [];
let ultimaRespostaSimular = null;

global.window = global;
window.innerWidth = 800;
window.innerHeight = 372;
window.getComputedStyle = () => ({{ display: 'block', visibility: 'visible', opacity: '1' }});
window.Event = class {{ constructor(t) {{ this.type = t; }} }};
window.PointerEvent = class {{ constructor(t, o) {{ this.type = t; Object.assign(this, o); }} }};
window.painelHands = {{
  comToken: (u) => u,
  exibirToast: () => {{}},
  navegarPaginaRelativa: (d) => paginasNavegadas.push(d),
  executarAcao: () => {{}},
  enviarComandoMidia: () => {{}},
  enviarVolumeThrottled: (v) => volumesEnviados.push(v),
  abrirSeletorApp: () => {{}}
}};
global.fetch = async (url, opts) => {{
  const body = JSON.parse(opts.body);
  const seq = (window.HandsISDK.estado.ultimoEventoSeq || 0) + 1;
  const ev = Object.assign({{}}, body.evento, {{ seq }});
  ultimaRespostaSimular = {{
    ok: true,
    ativo: true,
    estado: 'ativo',
    evento_seq: seq,
    evento: ev,
    eventos: [ev],
    mao: body.mao || {{ visivel: true, modo: 'ray', x: 0.5, y: 0.5 }}
  }};
  return {{ ok: true, json: async () => ultimaRespostaSimular }};
}};
global.document = {{
  readyState: 'complete',
  getElementById: (id) => elementosPorId[id] || null,
  querySelectorAll: (sel) => {{
    if (sel === '.tabela-scroll, #seletor-lista') return [tabelaScroll];
    return listaAlvos;
  }},
  querySelector: () => tabelaScroll,
  createElement: () => criarEl('', 'DIV'),
  addEventListener: () => {{}}
}};

eval(fs.readFileSync('{hands_js}', 'utf-8'));

// 1. Primeiro pacote inicializa seq=0
window.HandsISDK.atualizar({{ ativo: true, estado: 'ativo', evento_seq: 0, gesto_dinamico_seq: 0, eventos: [], mao: {{ visivel: true, modo: 'ray', x: 0.5, y: 0.5 }} }});

// 2. Arrasto incremental do volume: 4 passos somando +0.25 (deve ir de 30 para 55, nao 100!)
const passosDx = [0.06, 0.06, 0.06, 0.07];
let seq = 1;
window.HandsISDK.atualizar({{
  ativo: true,
  evento_seq: seq,
  eventos: [{{ seq: seq++, tipo: 'grab_inicio', modo: 'distance_grab', x: 0.5, y: 0.5 }}],
  mao: {{ visivel: true, modo: 'distance_grab', pressionado: true, arrastando: true, x: 0.5, y: 0.5 }}
}});
for (const dx of passosDx) {{
  window.HandsISDK.atualizar({{
    ativo: true,
    evento_seq: seq,
    eventos: [{{ seq: seq++, tipo: 'grab_mover', modo: 'distance_grab', dx, dy: 0, x: 0.5, y: 0.5 }}],
    mao: {{ visivel: true, modo: 'distance_grab', pressionado: true, arrastando: true, x: 0.5, y: 0.5 }}
  }});
}}
assert.strictEqual(Number(sliderVol.value), 55, 'Volume deveria subir de 30 para 55 (+25), mas foi ' + sliderVol.value);

// 3. Tap quando a mao sai da camera (visivel: false no mesmo quadro do tap)
// Solta o grab anterior e foca no btnPlay (x=530/800=0.6625, y=180/372=0.4838)
window.HandsISDK.atualizar({{
  ativo: true,
  evento_seq: seq,
  eventos: [],
  mao: {{ visivel: true, modo: 'ray', pressionado: false, x: 0.6625, y: 0.4838 }}
}});
window.HandsISDK.atualizar({{
  ativo: true,
  evento_seq: seq,
  eventos: [],
  mao: {{ visivel: true, modo: 'ray', pressionado: true, x: 0.6625, y: 0.4838 }}
}});
// Mao sai da camera (visivel: false) emitindo o tap
window.HandsISDK.atualizar({{
  ativo: true,
  evento_seq: seq,
  eventos: [{{ seq: seq++, tipo: 'tap', modo: 'ray', x: 0.6625, y: 0.4838 }}],
  mao: {{ visivel: false, modo: 'ray', pressionado: false, x: 0.5, y: 0.5 }}
}});
assert.strictEqual(btnPlay._cliques, 1, 'Tap ao sair a mao deveria clicar 1 vez no btnPlay');

// 4. Botao de simulacao NAO duplica acao quando o pacote também chega pelo WebSocket
(async () => {{
  await window.HandsISDK.simular('locomocao');
  // WebSocket entrega o mesmo pacote logo depois:
  window.HandsISDK.atualizar(ultimaRespostaSimular);
  assert.strictEqual(paginasNavegadas.length, 1, 'Locomocao simulada deveria navegar 1 unica vez, mas navegou ' + paginasNavegadas.length);

  const cliquesAntes = btnPlay._cliques || 0;
  await window.HandsISDK.simular('joinha');
  window.HandsISDK.atualizar(ultimaRespostaSimular);
  assert.strictEqual((btnPlay._cliques || 0) - cliquesAntes, 1, 'Joinha simulado deveria acionar Play/Pause 1 unica vez');
  console.log('NODE_HANDS_OK');
}})();
"""
    r = subprocess.run([node, "-e", script], capture_output=True, text=True, timeout=15)
    assert r.returncode == 0, f"Falha no teste Node de hands.js: {r.stderr or r.stdout}"
    assert "NODE_HANDS_OK" in r.stdout


def test_tap_emitido_quando_mao_sai_da_camera():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    st1 = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.05)
    assert st1["pressionado"] is True

    st_sai = det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.20)
    assert st_sai["visivel"] is False
    assert st_sai["modo"] == "ray"
    assert st_sai["evento"] is not None
    assert st_sai["evento"]["tipo"] == "tap"
    assert st_sai["evento"]["modo"] == "ray"
    assert pytest.approx(0.15, abs=0.02) == st_sai["evento"]["duracao_s"]


def test_fila_de_eventos_nao_perde_eventos_no_mesmo_tick():
    ctrl = gestos.ControladorGestos()
    seq0 = ctrl.evento_seq

    ctrl.simular({"evento": {"tipo": "grab_mover", "dx": 0.05, "dy": -0.02, "x": 0.55, "y": 0.48}})
    ctrl.simular({"evento": {"tipo": "grab_fim", "x": 0.55, "y": 0.48}})

    info = ctrl.info(eventos_desde_seq=seq0)
    eventos = info["eventos"]
    assert len(eventos) == 2
    assert eventos[0]["tipo"] == "grab_mover"
    assert eventos[0]["seq"] == seq0 + 1
    assert eventos[1]["tipo"] == "grab_fim"
    assert eventos[1]["seq"] == seq0 + 2


def test_gestos_dinamicos_cima_baixo_aceno_com_cooldown_e_seq():
    det = gestos.DetectorGestos()
    det.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)

    # 1. Movimento vertical rápido para cima (cy: 0.75 -> 0.50 -> 0.25)
    st_cima = None
    for i, cy in enumerate([0.75, 0.50, 0.25], start=1):
        st = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=cy, pose="aberta"), agora=i * 0.07)
        if st.get("gesto") == "cima":
            st_cima = st

    assert st_cima is not None
    assert st_cima["gesto"] == "cima"

    # Cooldown de 0.65s: novo movimento aos 0.35s NÃO dispara novo gesto dinâmico
    det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.75, pose="aberta"), agora=0.35)
    st_cooldown2 = det.processar_interacao(gestos.gerar_quadro_mao(cx=0.5, cy=0.30, pose="aberta"), agora=0.42)
    assert st_cooldown2.get("gesto") != "cima"

    # Teste de incremento de gesto_dinamico_seq e registro de evento no ControladorGestos
    ctrl = gestos.ControladorGestos()
    seq0 = ctrl.gesto_dinamico_seq
    ctrl.simular({"mao": {"visivel": True, "gesto": "baixo", "x": 0.5, "y": 0.8}})
    assert ctrl.gesto_dinamico_seq == seq0 + 1
    assert ctrl.ultimo_gesto_dinamico == "baixo"

    ctrl.simular({"mao": {"visivel": True, "gesto": "aceno", "x": 0.5, "y": 0.5}})
    assert ctrl.gesto_dinamico_seq == seq0 + 2
    assert ctrl.ultimo_gesto_dinamico == "aceno"

    info = ctrl.info()
    assert info["gesto_dinamico_seq"] == seq0 + 2
    assert info["ultimo_gesto_dinamico"] == "aceno"
    assert any(e.get("tipo") == "gesto" and e.get("gesto") == "aceno" for e in info["eventos"])


def test_fundo_adapta_gradualmente_e_rejeita_mancha_grande():
    det = gestos.DetectorGestos()
    det.processar_interacao(bytes([30] * gestos.TAM_QUADRO), agora=0.0)

    # Inicia press
    st_p = det.processar_interacao(gestos.gerar_quadro_mao(pose="pinca", z=0.45), agora=0.05)
    assert st_p["pressionado"] is True

    # Mancha gigante (> 1150 pixels, ex: 1500 pixels)
    quadro_mancha = bytearray([30] * gestos.TAM_QUADRO)
    for i in range(1500):
        quadro_mancha[i] = 220
    st_mancha = det.processar_interacao(bytes(quadro_mancha), agora=0.10)
    assert st_mancha["visivel"] is False
    assert st_mancha["pressionado"] is False
    assert st_mancha["evento"] is None  # SEM tap falso!

    # Adaptação gradual do fundo a mudança lenta de iluminação (abaixo de pixel_limiar=24, sem flash)
    det2 = gestos.DetectorGestos()
    det2.processar_interacao(bytes([30] * gestos.TAM_QUADRO), agora=0.0)
    assert det2._fundo_f is not None
    assert det2._fundo_f[100] == pytest.approx(30.0)

    for i in range(1, 20):
        det2.processar_interacao(bytes([45] * gestos.TAM_QUADRO), agora=i * 0.1)

    assert 35.0 < det2._fundo_f[100] < 45.0


def test_config_persiste_nao_sobrescreve_inverter_e_main_rejeita_json_invalido(tmp_path, monkeypatch):
    import json
    from fastapi.testclient import TestClient
    from server import main

    # 1. Persistência de config
    arq = tmp_path / "gestos_config.json"
    ctrl = gestos.ControladorGestos()
    ctrl.definir_arquivo_config(arq)
    ctrl.configurar({"destino": "android", "inverter": True})
    assert arq.exists()
    with open(arq, "r", encoding="utf-8") as f:
        dados = json.load(f)
    assert dados["destino"] == "android"
    assert dados["inverter"] is True
    assert ctrl._inverter_manual is True

    # Nova instância carrega o arquivo existente
    ctrl2 = gestos.ControladorGestos()
    ctrl2.definir_arquivo_config(arq)
    assert ctrl2.obter_config()["destino"] == "android"
    assert ctrl2.obter_config()["inverter"] is True

    # 2. Main rejeita JSON inválido e corpo não-dict com 400
    monkeypatch.setattr(main, "_local", lambda h: True)
    client = TestClient(main.app)

    r1 = client.post("/gestos/config", content=b"invalid json{", headers={"Content-Type": "application/json"})
    assert r1.status_code == 400
    assert r1.json()["detail"] == "json invalido"

    r2 = client.post("/gestos/config", json=["lista", "invalida"])
    assert r2.status_code == 400
    assert r2.json()["detail"] == "corpo invalido"

    r3 = client.post("/gestos/simular", content=b"invalid json{", headers={"Content-Type": "application/json"})
    assert r3.status_code == 400
    assert r3.json()["detail"] == "json invalido"

    r4 = client.post("/gestos/simular", json="string_invalida")
    assert r4.status_code == 400
    assert r4.json()["detail"] == "corpo invalido"


def test_destino_android_adb_em_modo_validar(monkeypatch):
    from server import celular_adb

    monkeypatch.setenv("PAINEL_SO_VALIDAR", "1")

    ctrl = gestos.ControladorGestos()
    resp = ctrl.configurar({"destino": "android"})
    assert resp["ok"] is True
    assert ctrl.destino == "android"
    assert ctrl.obter_config()["destino"] == "android"

    cfg = {"caminhos": {"adb": "adb"}, "celular": {"adb_serial": "dummy"}}
    assert celular_adb.resolucao_tela(cfg) == (2280, 1080)
    assert celular_adb.toque_android(cfg, 0.5, 0.5, longo=False) is True
    assert celular_adb.toque_android(cfg, 0.5, 0.5, longo=True) is True
    assert celular_adb.arrastar_android(cfg, 0.2, 0.5, 0.8, 0.5, duracao_ms=220) is True
    assert celular_adb.motionevent_android(cfg, "DOWN", 0.3, 0.5) is True
    assert celular_adb.motionevent_android(cfg, "MOVE", 0.5, 0.5) is True
    assert celular_adb.motionevent_android(cfg, "UP", 0.5, 0.5) is True
    assert celular_adb.motionevent_android(cfg, "INVALIDO", 0.5, 0.5) is False

    # Testa _despachar_android com mocks para tap, long_press, swipe, locomocao, gesto, motionevent (grab) e poke_scroll acumulado
    toques = []
    arrastos = []
    motions = []
    monkeypatch.setattr(celular_adb, "toque_android", lambda c, x, y, longo=False: toques.append((round(x, 3), round(y, 3), longo)) or True)
    monkeypatch.setattr(celular_adb, "arrastar_android", lambda c, x0, y0, x1, y1, duracao_ms=220: arrastos.append((round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3))) or True)
    monkeypatch.setattr(celular_adb, "motionevent_android", lambda c, acao, x, y: motions.append((acao, round(x, 3), round(y, 3))) or True)

    ctrl._cfg = cfg
    ctrl._despachar_android({"tipo": "tap", "x": 0.4, "y": 0.6}, agora=0.0)
    ctrl._despachar_android({"tipo": "long_press", "x": 0.7, "y": 0.3}, agora=0.1)
    ctrl._despachar_android("esquerda", agora=0.2)
    ctrl._despachar_android({"tipo": "locomocao", "estilo": "snap", "delta_pagina": -1}, agora=0.3)
    ctrl._despachar_android({"tipo": "gesto", "gesto": "cima"}, agora=0.4)
    ctrl._fila_adb.join()

    assert toques == [(0.4, 0.6, False), (0.7, 0.3, True)]
    assert (0.75, 0.5, 0.25, 0.5) in arrastos
    assert (0.22, 0.5, 0.78, 0.5) in arrastos
    assert (0.5, 0.72, 0.5, 0.28) in arrastos

    # 1. Grab continuo com motionevent DOWN -> MOVE -> UP sem soltar o dedo no meio (0.30 -> 0.70)
    motions.clear()
    x_pos = 0.30
    ctrl._despachar_android({"tipo": "grab_inicio", "x": x_pos, "y": 0.5}, agora=1.0)
    for i in range(1, 21):
        x_pos = round(x_pos + 0.02, 4)
        ctrl._despachar_android({"tipo": "grab_mover", "dx": 0.02, "dy": 0.0, "x": x_pos, "y": 0.5}, agora=1.0 + i * 0.05)
    ctrl._despachar_android({"tipo": "grab_fim", "x": x_pos, "y": 0.5}, agora=2.05)
    ctrl._fila_adb.join()

    assert motions[0] == ("DOWN", 0.30, 0.5)
    assert motions[-1] == ("UP", 0.70, 0.5)
    assert all(m[0] == "MOVE" for m in motions[1:-1])
    assert 3 <= len(motions) <= 6
    assert ("MOVE", 0.70, 0.5) in motions

    # 2. Scroll com poke_scroll (20 passos de 0.02 a cada 50 ms = 0.40 total) acumula 100% do movimento
    arrastos.clear()
    x_pos = 0.30
    for i in range(1, 21):
        x_pos = round(x_pos + 0.02, 4)
        ctrl._despachar_android({"tipo": "poke_scroll", "dx": 0.02, "dy": 0.0, "x": x_pos, "y": 0.5}, agora=3.0 + i * 0.05)
    ctrl._flush_adb_arrasto(x=x_pos, y=0.5, agora=4.10)
    ctrl._fila_adb.join()

    assert 2 <= len(arrastos) <= 5
    soma_dx_adb = sum(x1 - x0 for (x0, _y0, x1, _y1) in arrastos)
    assert soma_dx_adb == pytest.approx(0.40, abs=1e-3)

    # 3. _limpar_estado_adb zera acumulados e solta UP se grab estava ativo
    motions.clear()
    ctrl._despachar_android({"tipo": "grab_inicio", "x": 0.45, "y": 0.55}, agora=5.0)
    ctrl._adb_dx_acum = 0.12
    ctrl._limpar_estado_adb()
    ctrl._fila_adb.join()
    assert ctrl._adb_dx_acum == 0.0
    assert ctrl._adb_grab_ativo is False
    assert [m[0] for m in motions] == ["DOWN", "UP"]

    # 4. grab_inicio seguido de tap ou long_press manda UP (sem toque_android duplicado nem dedo preso)
    motions.clear()
    toques.clear()
    ctrl._despachar_android({"tipo": "grab_inicio", "x": 0.30, "y": 0.40}, agora=6.0)
    ctrl._despachar_android({"tipo": "tap", "x": 0.30, "y": 0.40}, agora=6.15)
    ctrl._fila_adb.join()
    assert ctrl._adb_grab_ativo is False
    assert toques == []
    assert motions == [("DOWN", 0.30, 0.40), ("UP", 0.30, 0.40)]

    motions.clear()
    toques.clear()
    ctrl._despachar_android({"tipo": "grab_inicio", "x": 0.35, "y": 0.45}, agora=7.0)
    ctrl._despachar_android({"tipo": "long_press", "x": 0.35, "y": 0.45}, agora=7.55)
    ctrl._fila_adb.join()
    assert ctrl._adb_grab_ativo is False
    assert toques == []
    assert motions == [("DOWN", 0.35, 0.45), ("UP", 0.35, 0.45)]

    # 5. Mao sumindo da camera no meio de um arrasto emite grab_fim
    det_arr = gestos.DetectorGestos()
    det_arr.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    det_arr.processar_interacao(gestos.gerar_quadro_mao(cx=0.30, cy=0.5, pose="punho", z=0.45), agora=0.05)
    st_mv = det_arr.processar_interacao(gestos.gerar_quadro_mao(cx=0.48, cy=0.5, pose="punho", z=0.45), agora=0.12)
    assert st_mv["arrastando"] is True
    st_sumiu = det_arr.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.20)
    assert st_sumiu["evento"] is not None
    assert st_sumiu["evento"]["tipo"] == "grab_fim"

    # 6. Punho na zona inferior de locomocao (cy >= 0.78) nao deixa DOWN orfao no Android
    motions.clear()
    det_loc = gestos.DetectorGestos()
    det_loc.processar_interacao(gestos.gerar_quadro_mao(pose="nenhuma"), agora=0.0)
    for step in range(1, 10):
        st_l = det_loc.processar_interacao(
            gestos.gerar_quadro_mao(cx=0.5, cy=0.82, pose="punho", z=0.45),
            agora=step * 0.05,
        )
        if st_l.get("evento"):
            ctrl._despachar_android(st_l["evento"], agora=step * 0.05)
        if not st_l.get("pressionado") and ctrl._adb_grab_ativo:
            ctrl._limpar_estado_adb()
    ctrl._fila_adb.join()
    assert st_l["locomocao_ativa"] is True
    assert ctrl._adb_grab_ativo is False
    assert [m[0] for m in motions].count("DOWN") == [m[0] for m in motions].count("UP")

    # 7. Trocar destino de "android" para "painel" durante grab ativo libera UP imediatamente
    motions.clear()
    ctrl.configurar({"destino": "android"}, salvar=False)
    ctrl._despachar_android({"tipo": "grab_inicio", "x": 0.40, "y": 0.50}, agora=8.0)
    assert ctrl._adb_grab_ativo is True
    ctrl.configurar({"destino": "painel"}, salvar=False)
    ctrl._fila_adb.join()
    assert ctrl._adb_grab_ativo is False
    assert [m[0] for m in motions] == ["DOWN", "UP"]


def test_poses_organicas_com_ruido_inclinacao_e_pinca_fechada():
    """Valida reconhecimento de poses em silhuetas organicas/elipticas com gradiente e ruido (sem usar gerar_quadro_mao)."""
    w, h = gestos.LARGURA, gestos.ALTURA

    def _fundo_gradiente() -> bytearray:
        buf = bytearray(w * h)
        for y in range(h):
            for x in range(w):
                # Gradiente de iluminacao real do quarto + leve textura
                buf[y * w + x] = 28 + (x // 4) + (y // 3) + ((x * 7 + y * 13) % 5)
        return buf

    # 1. Punho organico eliptico (fill ~ 0.68..0.75) com 1 pixel de sombra/ruido no topo
    det = gestos.DetectorGestos()
    fundo = _fundo_gradiente()
    det.processar_interacao(bytes(fundo), agora=0.0)
    q_punho = bytearray(fundo)
    for y in range(12, 22):
        for x in range(26, 37):
            # Elipse arredondada
            if ((x - 31.0) / 5.5) ** 2 + ((y - 16.5) / 5.0) ** 2 <= 1.0:
                q_punho[y * w + x] = 175
    # Sombra isolada em apenas 1 linha do topo (nao deve falsificar para pinca!)
    q_punho[12 * w + 31] = fundo[12 * w + 31]
    st_punho = det.processar_interacao(bytes(q_punho), agora=0.08)
    assert st_punho["pose"] == "punho"

    # 2. Pinca em 'O' fechada no topo (pontas do indicador e polegar encostadas no topo, buraco interno no meio)
    det_pinca = gestos.DetectorGestos()
    det_pinca.processar_interacao(bytes(fundo), agora=0.0)
    q_pinca_o = bytearray(fundo)
    for y in range(10, 22):
        for x in range(26, 36):
            # Buraco interno da pinca entre y=12..15 e x=29..32
            if 12 <= y <= 15 and 29 <= x <= 32:
                continue
            q_pinca_o[y * w + x] = 180
    st_pinca_o = det_pinca.processar_interacao(bytes(q_pinca_o), agora=0.08)
    assert st_pinca_o["pose"] == "pinca"

    # 3. Indicador apontando levemente inclinado sobre palma arredondada
    det_ap = gestos.DetectorGestos()
    det_ap.processar_interacao(bytes(fundo), agora=0.0)
    q_ap = bytearray(fundo)
    for y in range(9, 16):
        cx_dedo = 31 + (y - 12) // 3  # leve inclinacao
        q_ap[y * w + cx_dedo] = 185
        q_ap[y * w + cx_dedo + 1] = 185
    for y in range(16, 22):
        for x in range(27, 36):
            q_ap[y * w + x] = 180
    st_ap = det_ap.processar_interacao(bytes(q_ap), agora=0.08)
    assert st_ap["pose"] == "apontar"


def test_simular_filtra_campos_e_limpa_pressionado_com_camera_desligada():
    ctrl = gestos.ControladorGestos()
    assert ctrl.ativo is False

    resp = ctrl.simular({
        "mao": {
            "visivel": True,
            "modo": "ray",
            "pose": "pinca",
            "pressionado": True,
            "arrastando": True,
            "campo_invalido_injetado": "lixo",
        }
    })
    # No snapshot retornado pela simulacao, pressionado veio True para o evento imediato:
    assert resp["mao"]["pressionado"] is True
    assert "campo_invalido_injetado" not in resp["mao"]

    # Mas como a camera esta desligada (ctrl.ativo == False), o estado subsequente nao fica preso em pressionado:
    info_depois = ctrl.info()
    assert info_depois["mao"]["pressionado"] is False
    assert info_depois["mao"]["arrastando"] is False
    assert "campo_invalido_injetado" not in info_depois["mao"]


