"""Testes para o modo de gestos TV (server/gestos_tv.py e integracao com ControladorGestos)."""
from __future__ import annotations

import math
import pytest

from server.gestos import ControladorGestos
from server.gestos_tv import ControleTV


def montar_mao(
    centro: tuple[float, float] = (0.5, 0.5),
    tam: float = 0.2,
    pose: str = "aberta",
    lado: str = "Right",
    W: int = 640,
    H: int = 360,
) -> dict:
    """Monta 21 pontos sintetizados de mao aberta ou punho num centro e tamanho dados."""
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
    elif pose == "punho":
        pts[4] = (cx - 0.3 * tam, cy + 0.3 * tam)
        for i, tip, pip in [(5, 8, 6), (9, 12, 10), (13, 16, 14), (17, 20, 18)]:
            pts[pip] = (pts[i][0], cy - 0.2 * tam)
            pts[tip] = (pts[i][0], cy + 0.3 * tam)
    elif pose == "apontar":
        pts[4] = (cx - 0.3 * tam, cy + 0.3 * tam)
        pts[6] = (pts[5][0], cy - 0.3 * tam)
        pts[8] = (pts[5][0], cy - 0.7 * tam)
        for i, tip, pip in [(9, 12, 10), (13, 16, 14), (17, 20, 18)]:
            pts[pip] = (pts[i][0], cy - 0.2 * tam)
            pts[tip] = (pts[i][0], cy + 0.3 * tam)

    return {"pontos": pts, "lado": lado, "largura": W, "altura": H}


def test_mao_aberta_parada_3s():
    tv = ControleTV()
    gestos = []
    dt = 1.0 / 30.0
    for i in range(90):  # 3 s a 30 fps
        t = i * dt
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == []


def test_mao_aberta_indo_4_direcoes_2_palmas_025s():
    dt = 1.0 / 30.0
    n_quadros = int(round(0.25 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0
    dy_palma_norm = palma_px / 360.0

    # 1) Direita: 2 palmas para a direita em 0.25 s
    tv = ControleTV()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        t = i * dt
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["direita"]

    # 2) Esquerda: 2 palmas para a esquerda em 0.25 s
    tv = ControleTV()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.8 - frac * (2.0 * dx_palma_norm)
        cy = 0.5
        t = i * dt
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["esquerda"]

    # 3) Baixo: 2 palmas para baixo em 0.25 s
    tv = ControleTV()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.5
        cy = 0.2 + frac * (2.0 * dy_palma_norm)
        t = i * dt
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["baixo"]

    # 4) Cima: 2 palmas para cima em 0.25 s
    tv = ControleTV()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.5
        cy = 0.8 - frac * (2.0 * dy_palma_norm)
        t = i * dt
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["cima"]


def test_movimento_lento_2_palmas_em_1_5s():
    dt = 1.0 / 30.0
    n_quadros = int(round(1.5 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0

    tv = ControleTV()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        t = i * dt
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == []


def test_diagonal_45_graus():
    dt = 1.0 / 30.0
    n_quadros = int(round(0.25 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0
    dy_palma_norm = palma_px / 360.0

    tv = ControleTV()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.2 + frac * (2.0 * dy_palma_norm)
        t = i * dt
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == []


def test_ida_para_direita_e_volta_imediata():
    dt = 1.0 / 30.0
    n_quadros = int(round(0.25 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0

    tv = ControleTV()
    gestos = []
    t = 0.0
    # Ida para a direita
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.3 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # Volta imediata para a esquerda
    for i in range(1, n_quadros + 1):
        frac = i / n_quadros
        cx = (0.3 + 2.0 * dx_palma_norm) - frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    assert gestos == ["direita"]


def test_dois_swipes_direita_separados_por_06s():
    dt = 1.0 / 30.0
    n_quadros = int(round(0.25 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0

    tv = ControleTV()
    gestos = []
    t = 0.0

    # 1o swipe para a direita
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # Intervalo de 0.6 s
    n_pausa = int(round(0.60 / dt))
    cx_pausa = 0.2 + 2.0 * dx_palma_norm
    for _ in range(n_pausa):
        st = tv.processar([montar_mao(centro=(cx_pausa, 0.5), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # 2o swipe para a direita
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    assert gestos == ["direita", "direita"]


def test_aberta_05s_punho_5_quadros_fechar_rearmar():
    dt = 1.0 / 30.0
    tv = ControleTV()
    gestos = []
    t = 0.0

    # 1) Aberta 0.5 s (15 quadros)
    for _ in range(15):
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == []

    # 2) Punho 5 quadros: dispara 1 "fechar" (no 3o quadro)
    for _ in range(5):
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="punho")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]

    # 3) Continuar em punho 2 s (60 quadros): nada mais
    for _ in range(60):
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="punho")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]

    # 4) Abrir a mao por 0.7 s (21 quadros) -- ja passou 1 s do 1o "fechar" (cooldown)
    for _ in range(21):
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]

    # 5) Fechar de novo (punho 5 quadros): dispara 2o "fechar"
    for _ in range(5):
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="punho")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar", "fechar"]


def test_passada_rapida_com_mao_sumindo_no_meio_conta():
    """Visto no S10+: a mao borrada some no meio da passada e reaparece do outro lado."""
    dt = 1.0 / 30.0
    tv = ControleTV()
    gestos = []
    t = 0.0
    for _ in range(10):  # parada a esquerda
        st = tv.processar([montar_mao(centro=(0.25, 0.5), pose="aberta")], t)
        gestos += [st["gesto"]] if st["gesto"] else []
        t += dt
    for _ in range(7):  # some ~0.23 s (borrao)
        st = tv.processar([], t)
        gestos += [st["gesto"]] if st["gesto"] else []
        t += dt
    st = tv.processar([montar_mao(centro=(0.75, 0.5), pose="aberta")], t)  # reaparece a direita
    gestos += [st["gesto"]] if st["gesto"] else []
    assert gestos == ["direita"]


def test_mao_piscando_aberta_ao_fechar_nao_gera_dois_fechar():
    """Visto no S10+: aberta -> punho, 1 quadro 'aberta' no meio, punho de novo = 1 so 'fechar'."""
    dt = 1.0 / 30.0
    tv = ControleTV()
    gestos = []
    t = 0.0
    seq = ["aberta"] * 15 + ["punho"] * 4 + ["aberta"] * 2 + ["punho"] * 6 + ["aberta"] * 1 + ["punho"] * 10
    for pose in seq:
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose=pose)], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]


def test_punho_sem_aberta_anterior():
    dt = 1.0 / 30.0
    tv = ControleTV()
    gestos = []
    t = 0.0
    for _ in range(30):
        st = tv.processar([montar_mao(centro=(0.5, 0.5), pose="punho")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == []


def test_punho_se_movendo_rapido_nenhum_swipe():
    dt = 1.0 / 30.0
    n_quadros = int(round(0.25 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0

    tv = ControleTV()
    gestos = []
    t = 0.0
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="punho")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == []


def test_inverter_troca_esquerda_direita():
    dt = 1.0 / 30.0
    n_quadros = int(round(0.25 / dt))
    palma_px = math.hypot(0.05 * 0.2 * 640, 0.5 * 0.2 * 360)
    dx_palma_norm = palma_px / 640.0
    dy_palma_norm = palma_px / 360.0

    tv = ControleTV(inverter=True)

    # Direita -> "esquerda"
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.2 + frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["esquerda"]

    # Esquerda -> "direita"
    tv.reset()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.8 - frac * (2.0 * dx_palma_norm)
        cy = 0.5
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["direita"]

    # Cima continua "cima"
    tv.reset()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.5
        cy = 0.8 - frac * (2.0 * dy_palma_norm)
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["cima"]

    # Baixo continua "baixo"
    tv.reset()
    gestos = []
    for i in range(n_quadros + 1):
        frac = i / n_quadros
        cx = 0.5
        cy = 0.2 + frac * (2.0 * dy_palma_norm)
        st = tv.processar([montar_mao(centro=(cx, cy), pose="aberta")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["baixo"]


def test_controlador_gestos_tv_config_simular():
    ctrl = ControladorGestos()
    assert ctrl.obter_config()["estilo_cursor"] == "apontar"
    assert ctrl.info()["estilo_cursor"] == "apontar"

    ctrl.configurar({"estilo_cursor": "tv"}, salvar=False)
    assert ctrl.obter_config()["estilo_cursor"] == "tv"
    assert ctrl.info()["estilo_cursor"] == "tv"

    seq_ant = ctrl.seq
    resp = ctrl.simular({"gesto_tv": "cima"})
    assert resp["ok"] is True
    assert ctrl.seq == seq_ant + 1
    assert ctrl.info()["ultimo"]["direcao"] == "cima"
    assert ctrl.ultimo_evento is not None
    assert ctrl.ultimo_evento.get("gesto") == "cima"

    r1 = ctrl.configurar({"estilo_cursor": "arminha"}, salvar=False)
    assert r1["ok"] is True
    assert ctrl.obter_config()["estilo_cursor"] == "arminha"

    r2 = ctrl.configurar({"estilo_cursor": "tv"}, salvar=False)
    assert r2["ok"] is True
    assert ctrl.obter_config()["estilo_cursor"] == "tv"
