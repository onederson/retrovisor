"""
Testes unitarios para o modo arminha do RastreadorMaos e integracao com ControladorGestos.
"""
from __future__ import annotations

import pytest

from server.gestos import ControladorGestos, DetectorGestos
from server.maos_mp import (
    ALCANCE_DEDO,
    GATILHO_APERTO,
    GATILHO_SOLTO,
    RastreadorMaos,
)
from tests.test_maos_mp import montar_mao


def montar_arminha(
    centro: tuple[float, float] = (0.5, 0.5),
    tam: float = 0.2,
    gatilho: str = "levantado",
    lado: str = "Right",
    W: int = 640,
    H: int = 360,
    dx_ponta: float = 0.0,
    dy_ponta: float = 0.0,
) -> dict:
    cx, cy = centro
    p0 = (cx, cy + 0.4 * tam)
    p5 = (cx - 0.1 * tam, cy - 0.1 * tam)
    p6 = (cx - 0.1 * tam, cy - 0.3 * tam)
    p7 = (cx - 0.1 * tam + dx_ponta, cy - 0.5 * tam + dy_ponta)
    p8 = (cx - 0.1 * tam + dx_ponta, cy - 0.7 * tam + dy_ponta)

    p9 = (cx - 0.05 * tam, cy - 0.1 * tam)
    p13 = (cx + 0.05 * tam, cy - 0.1 * tam)
    p17 = (cx + 0.2 * tam, cy - 0.1 * tam)

    pts = [p0] * 21
    pts[0] = p0
    pts[5] = p5
    pts[6] = p6
    pts[7] = p7
    pts[8] = p8
    pts[9] = p9
    pts[13] = p13
    pts[17] = p17

    # Dedos medio, anelar e minimo dobrados para dentro da palma
    for base_i, tip_i, pip_i in [(9, 12, 10), (13, 16, 14), (17, 20, 18)]:
        pts[pip_i] = (pts[base_i][0], cy - 0.15 * tam)
        pts[tip_i] = (pts[base_i][0], cy + 0.1 * tam)

    # Dedao (pontos 1, 2, 3 e 4)
    pts[1] = (cx - 0.2 * tam, cy + 0.2 * tam)
    pts[2] = (cx - 0.25 * tam, cy + 0.1 * tam)
    pts[3] = (cx - 0.3 * tam, cy - 0.05 * tam)

    if gatilho == "apertado":
        # Encostado na lateral do indicador perto de p6
        pts[4] = (p6[0] - 0.02 * tam, p6[1])
    else:
        # Dedao levantado para cima / ao lado
        pts[4] = (cx - 0.35 * tam, cy - 0.3 * tam)

    return {"pontos": pts, "lado": lado, "largura": W, "altura": H}


def test_mao_aberta_parada_2s_nao_trava_no_estilo_arminha():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    passos_2s = int(2.0 / dt) + 2
    st = None
    for step in range(passos_2s):
        t = step * dt
        mao = montar_mao(centro=(0.5, 0.5), pose="aberta")
        st = r.processar([mao], t)

    assert st is not None
    assert st["calibracao"]["estado"] == "procurando"
    assert st["modo"] == "inativo"


def test_arminha_parada_1_1s_trava():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    passos_trava = int(1.1 / dt) + 2
    st = None
    for step in range(passos_trava):
        t = step * dt
        mao = montar_arminha(centro=(0.5, 0.5), gatilho="levantado")
        st = r.processar([mao], t)

    assert st is not None
    assert st["calibracao"]["estado"] == "travada"
    assert st["modo"] == "ray"
    assert st["calibracao"]["mensagem"] == "Mão reconhecida"


def test_gatilho_apertado_3_quadros_e_solto_3_um_tap():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        t += dt

    assert r.estado_interacao()["calibracao"]["estado"] == "travada"

    eventos = []
    # 3 quadros de gatilho apertado
    for _ in range(3):
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="apertado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # 3 quadros de gatilho solto
    for _ in range(3):
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    taps = [e for e in eventos if e.get("tipo") == "tap"]
    assert len(taps) == 1
    assert len(eventos) == 1
    assert taps[0]["tipo"] == "tap"
    assert taps[0]["modo"] == "ray"


def test_gatilho_piscando_a_cada_quadro_2s_zero_eventos():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        t += dt

    assert r.estado_interacao()["calibracao"]["estado"] == "travada"

    eventos = []
    passos_2s = int(2.0 / dt)
    for i in range(passos_2s):
        gat = "apertado" if (i % 2 == 0) else "levantado"
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho=gat)], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    assert len(eventos) == 0


def test_gatilho_apertado_0_7s_long_press_sem_tap():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        t += dt

    eventos = []
    passos_07 = int(0.7 / dt) + 2
    for _ in range(passos_07):
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="apertado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Solta o gatilho
    for _ in range(3):
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    long_presses = [e for e in eventos if e.get("tipo") == "long_press"]
    taps = [e for e in eventos if e.get("tipo") == "tap"]
    assert len(long_presses) == 1
    assert len(taps) == 0


def test_apertado_e_movendo_ponta_grab_sem_tap():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        t += dt

    eventos = []
    # 2 quadros com gatilho apertado em (0.5, 0.5) para acionar pressionado
    for _ in range(2):
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="apertado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Move a mao progressivamente para longe (> 0.06 no cursor)
    for step in range(1, 6):
        cx = 0.5 + step * 0.04
        st = r.processar([montar_arminha(centro=(cx, 0.5), gatilho="apertado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Solta o gatilho por 2 quadros
    for _ in range(2):
        st = r.processar([montar_arminha(centro=(0.7, 0.5), gatilho="levantado")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    tipos = [e["tipo"] for e in eventos]
    assert "grab_inicio" in tipos
    assert "grab_mover" in tipos
    assert "grab_fim" in tipos
    assert "tap" not in tipos

    idx_inicio = tipos.index("grab_inicio")
    idx_mover = tipos.index("grab_mover")
    idx_fim = tipos.index("grab_fim")
    assert idx_inicio < idx_mover < idx_fim
    assert eventos[idx_inicio]["gesto_grab"] == "pinch"


def test_ponta_parada_e_dedao_abaixando_nao_move_cursor_mais_que_0_02():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        st0 = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], t)
        t += dt

    x0 = st0["x"]
    y0 = st0["y"]

    # Abaixa o dedao sem mover a ponta
    for _ in range(10):
        st = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="apertado")], t)
        assert abs(st["x"] - x0) <= 0.02
        assert abs(st["y"] - y0) <= 0.02
        t += dt


def test_mover_ponta_0_4_palma_leva_cursor_a_0_75():
    r = RastreadorMaos(estilo="arminha")
    dt = 1.0 / 15.0
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_arminha(centro=(0.5, 0.5), tam=0.2, gatilho="levantado")], t)
        t += dt

    palma_ref = r._palma_ref
    # Deslocamento em pixels = 0.4 * palma_ref
    # Em coordenadas normalizadas de largura W=640:
    dx_norm = (0.4 * palma_ref) / 640.0

    st = None
    # 30 quadros para o filtro OneEuro assentar
    for _ in range(30):
        st = r.processar([montar_arminha(centro=(0.5 + dx_norm, 0.5), tam=0.2, gatilho="levantado")], t)
        t += dt

    assert st is not None
    assert abs(st["x"] - 0.75) <= 0.05


def test_controlador_gestos_padrao_arminha():
    ctrl = ControladorGestos()
    assert ctrl.rastreador.estilo == "arminha"


def test_configurar_muda_para_palma():
    ctrl = ControladorGestos()
    assert ctrl.rastreador.estilo == "arminha"
    ret = ctrl.configurar({"estilo_cursor": "palma"}, salvar=False)
    assert ret.get("ok") is True
    assert ctrl.rastreador.estilo == "palma"
    assert ctrl.obter_config()["estilo_cursor"] == "palma"


def test_estado_tem_todas_as_chaves_detector_e_calibracao():
    chaves_esperadas = set(DetectorGestos()._estado_invisivel(0.0).keys())
    r = RastreadorMaos(estilo="arminha")

    # Estado invisivel / inicial
    st1 = r.processar([], 0.0)
    assert chaves_esperadas.issubset(set(st1.keys()))
    assert "calibracao" in st1
    assert isinstance(st1["calibracao"], dict)
    assert {"estado", "progresso", "mensagem", "razao_gatilho"}.issubset(set(st1["calibracao"].keys()))
    assert isinstance(st1["calibracao"]["razao_gatilho"], float)

    # Com arminha presente
    st2 = r.processar([montar_arminha(centro=(0.5, 0.5), gatilho="levantado")], 0.1)
    assert chaves_esperadas.issubset(set(st2.keys()))
    assert "calibracao" in st2
    assert {"estado", "progresso", "mensagem", "razao_gatilho"}.issubset(set(st2["calibracao"].keys()))
    assert isinstance(st2["calibracao"]["razao_gatilho"], float)
