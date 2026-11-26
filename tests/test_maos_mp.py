"""
Testes unitarios para RastreadorMaos e calibracao de maos com landmarks sintetizados.
"""
from __future__ import annotations

import pytest
from server.maos_mp import RastreadorMaos


def montar_mao(
    centro: tuple[float, float] = (0.5, 0.5),
    tam: float = 0.2,
    pose: str = "aberta",
    lado: str = "Right",
    W: int = 640,
    H: int = 360,
) -> dict:
    cx, cy = centro
    p0 = (cx, cy + 0.4 * tam)
    p5 = (cx - 0.2 * tam, cy - 0.1 * tam)
    p9 = (cx - 0.05 * tam, cy - 0.1 * tam)
    p13 = (cx + 0.05 * tam, cy - 0.1 * tam)
    p17 = (cx + 0.2 * tam, cy - 0.1 * tam)

    pts = [p0] * 21
    pts[0] = p0
    pts[5] = p5
    pts[9] = p9
    pts[13] = p13
    pts[17] = p17

    if pose == "aberta":
        pts[4] = (cx - 0.4 * tam, cy)
        for i, tip, pip in [(5, 8, 6), (9, 12, 10), (13, 16, 14), (17, 20, 18)]:
            pts[pip] = (pts[i][0], cy - 0.3 * tam)
            pts[tip] = (pts[i][0], cy - 0.7 * tam)
    elif pose == "pinca":
        p_contato = (cx - 0.1 * tam, cy - 0.2 * tam)
        pts[4] = p_contato
        pts[8] = p_contato
        pts[6] = (cx - 0.1 * tam, cy)
        for i, tip, pip in [(9, 12, 10), (13, 16, 14), (17, 20, 18)]:
            pts[pip] = (pts[i][0], cy - 0.3 * tam)
            pts[tip] = (pts[i][0], cy - 0.7 * tam)
    elif pose == "punho":
        pts[4] = (cx - 0.3 * tam, cy + 0.3 * tam)
        for i, tip, pip in [(5, 8, 6), (9, 12, 10), (13, 16, 14), (17, 20, 18)]:
            pts[pip] = (pts[i][0], cy - 0.2 * tam)
            pts[tip] = (pts[i][0], cy + 0.3 * tam)

    return {"pontos": pts, "lado": lado, "largura": W, "altura": H}


def test_sem_mao_e_mao_aberta_menos_de_1s():
    r = RastreadorMaos()

    # Sem mao
    st = r.processar([], 0.0)
    assert st["evento"] is None
    assert st["calibracao"]["estado"] == "procurando"
    assert st["modo"] == "inativo"
    assert not st["visivel"]

    # Mao aberta ha menos de 1 s (0.5 s)
    dt = 1.0 / 15.0
    for step in range(8):
        t = (step + 1) * dt
        mao = montar_mao(centro=(0.5, 0.5), pose="aberta")
        st = r.processar([mao], t)
        assert st["evento"] is None
        assert st["calibracao"]["estado"] != "travada"


def test_mao_aberta_parada_1_1s_trava():
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    st = None
    passos = int(1.1 / dt) + 2
    for step in range(passos):
        t = step * dt
        mao = montar_mao(centro=(0.5, 0.5), pose="aberta")
        st = r.processar([mao], t)

    assert st is not None
    assert st["calibracao"]["estado"] == "travada"
    assert st["modo"] == "ray"
    assert st["calibracao"]["mensagem"] == "Mão reconhecida"


def test_mao_aberta_que_se_mexe_muito_nao_trava():
    r = RastreadorMaos()
    dt = 1.0 / 15.0

    # Inicia travagem em (0.5, 0.5)
    mao1 = montar_mao(centro=(0.5, 0.5), pose="aberta")
    st1 = r.processar([mao1], 0.0)
    assert st1["calibracao"]["estado"] == "travando"

    # Mexe bruscamente para longe (> 0.6 * tam_palma)
    mao2 = montar_mao(centro=(0.85, 0.85), pose="aberta")
    st2 = r.processar([mao2], dt)
    assert st2["calibracao"]["estado"] == "procurando"


def test_travada_1_quadro_pinca_nao_clica_e_tap_exato():
    r = RastreadorMaos()
    dt = 1.0 / 15.0

    # 1. Trava a mao por 1.1s
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    assert r.estado_interacao()["calibracao"]["estado"] == "travada"

    # 2. 1 quadro de pinca: nao clica
    st_p1 = r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
    t += dt
    assert st_p1["evento"] is None
    assert not st_p1["pressionado"]

    # Abre a mao para resetar a histerese de inicio
    r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
    t += dt

    # 3. Pinca 3 quadros e abre 3 quadros: exatamente 1 tap
    eventos = []
    for _ in range(3):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    for _ in range(3):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    taps = [e for e in eventos if e.get("tipo") == "tap"]
    assert len(taps) == 1
    assert len(eventos) == 1
    assert taps[0]["tipo"] == "tap"
    assert taps[0]["modo"] == "ray"


def test_pinca_segurada_0_7s_long_press_sem_tap():
    r = RastreadorMaos()
    dt = 1.0 / 15.0

    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    # Pinca parada por 0.7s
    eventos = []
    passos_07 = int(0.7 / dt) + 2
    for _ in range(passos_07):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Abre a mao por 3 quadros
    for _ in range(3):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    long_presses = [e for e in eventos if e.get("tipo") == "long_press"]
    taps = [e for e in eventos if e.get("tipo") == "tap"]
    assert len(long_presses) == 1
    assert len(taps) == 0


def test_pinca_e_arrasto_ordem_sem_tap():
    r = RastreadorMaos()
    dt = 1.0 / 15.0

    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    eventos = []
    # 2 quadros de pinca em (0.5, 0.5) para acionar o pressionado
    for _ in range(2):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Move a mao progressivamente para longe (> 0.06 de deslocamento no cursor)
    for step in range(1, 6):
        cx = 0.5 + step * 0.04
        st = r.processar([montar_mao(centro=(cx, 0.5), pose="pinca")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Solta a pinca (abre a mao) por 2 quadros
    for _ in range(2):
        st = r.processar([montar_mao(centro=(0.7, 0.5), pose="aberta")], t)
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


def test_travada_e_mao_some_2s_volta_procurando():
    r = RastreadorMaos()
    dt = 1.0 / 15.0

    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    assert r.estado_interacao()["calibracao"]["estado"] == "travada"

    # Mao some por 2.0s
    passos_2s = int(2.0 / dt) + 2
    st = None
    for _ in range(passos_2s):
        st = r.processar([], t)
        t += dt

    assert st is not None
    assert st["calibracao"]["estado"] == "procurando"
    assert st["calibracao"]["mensagem"] == "Perdi sua mão. Mostre a mão aberta de novo"


def test_outra_mao_lado_oposto_nao_muda_cursor():
    r = RastreadorMaos()
    dt = 1.0 / 15.0

    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta", lado="Right")], t)
        t += dt

    st_antes = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta", lado="Right")], t)
    x_antes = st_antes["x"]
    y_antes = st_antes["y"]
    t += dt

    # Aparece uma mao esquerda longe em (0.1, 0.1), enquanto a direita segue em (0.5, 0.5)
    mao_dir = montar_mao(centro=(0.5, 0.5), pose="aberta", lado="Right")
    mao_esq = montar_mao(centro=(0.1, 0.1), pose="aberta", lado="Left")
    st_depois = r.processar([mao_dir, mao_esq], t)

    assert abs(st_depois["x"] - x_antes) < 0.02
    assert abs(st_depois["y"] - y_antes) < 0.02
