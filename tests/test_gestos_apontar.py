"""Testes para o modo de gestos apontar (server/gestos_tv.py ControleApontar e integracao)."""
from __future__ import annotations

import math
import pytest

from server.gestos import ControladorGestos
from server import gestos_tv as gt
from server.gestos_tv import ControleApontar, _dist


def montar_mao(
    centro: tuple[float, float] = (0.5, 0.5),
    tam: float = 0.2,
    pose: str = "apontar",
    direcao: str = "direita",
    escala_v: float = 1.0,
    lado: str = "Right",
    W: int = 640,
    H: int = 360,
) -> dict:
    """Monta 21 pontos sintetizados: apontando numa direcao, aberta ou punho."""
    cx, cy = centro
    W_f, H_f = float(W), float(H)
    c_px = (cx * W_f, cy * H_f)
    palma_px = 40.0 * (tam / 0.2)

    if pose == "ok":
        # Mao aberta com o indicador dobrado ate encostar a ponta no polegar (circulo do OK)
        mao = montar_mao(centro=centro, tam=tam, pose="aberta", lado=lado, W=W, H=H)
        pts_px = [(p[0] * W_f, p[1] * H_f) for p in mao["pontos"]]
        p5 = pts_px[5]
        pts_px[6] = (p5[0] - 0.1 * palma_px, p5[1] - 0.35 * palma_px)
        pts_px[7] = (p5[0] - 0.2 * palma_px, p5[1] - 0.35 * palma_px)
        pts_px[8] = (p5[0] - 0.25 * palma_px, p5[1] - 0.25 * palma_px)
        pts_px[4] = (p5[0] - 0.30 * palma_px, p5[1] - 0.20 * palma_px)
        mao["pontos"] = [(p[0] / W_f, p[1] / H_f) for p in pts_px]
        return mao

    if pose == "aberta":
        p0_px = (c_px[0], c_px[1] + 0.6 * palma_px)
        p5_px = (c_px[0] - 0.4 * palma_px, c_px[1] - 0.2 * palma_px)
        p9_px = (c_px[0] - 0.1 * palma_px, c_px[1] - 0.3 * palma_px)
        p13_px = (c_px[0] + 0.1 * palma_px, c_px[1] - 0.3 * palma_px)
        p17_px = (c_px[0] + 0.3 * palma_px, c_px[1] - 0.2 * palma_px)

        pts_px = [p0_px] * 21
        pts_px[0] = p0_px
        pts_px[5] = p5_px
        pts_px[9] = p9_px
        pts_px[13] = p13_px
        pts_px[17] = p17_px

        for base_i, tip_i, pip_i, dip_i in [(5, 8, 6, 7), (9, 12, 10, 11), (13, 16, 14, 15), (17, 20, 18, 19)]:
            b = pts_px[base_i]
            pts_px[pip_i] = (b[0], b[1] - 0.4 * palma_px)
            pts_px[dip_i] = (b[0], b[1] - 0.7 * palma_px)
            pts_px[tip_i] = (b[0], b[1] - 1.0 * palma_px)
        pts_px[4] = (p5_px[0] - 0.5 * palma_px, p5_px[1])
        pts = [(p[0] / W_f, p[1] / H_f) for p in pts_px]
        return {"pontos": pts, "lado": lado, "largura": W, "altura": H}

    elif pose == "punho":
        p0_px = (c_px[0], c_px[1] + 0.5 * palma_px)
        p5_px = (c_px[0] - 0.3 * palma_px, c_px[1] - 0.1 * palma_px)
        p9_px = (c_px[0] - 0.1 * palma_px, c_px[1] - 0.1 * palma_px)
        p13_px = (c_px[0] + 0.1 * palma_px, c_px[1] - 0.1 * palma_px)
        p17_px = (c_px[0] + 0.3 * palma_px, c_px[1] - 0.1 * palma_px)

        pts_px = [p0_px] * 21
        pts_px[0] = p0_px
        pts_px[5] = p5_px
        pts_px[9] = p9_px
        pts_px[13] = p13_px
        pts_px[17] = p17_px

        for base_i, tip_i, pip_i, dip_i in [(5, 8, 6, 7), (9, 12, 10, 11), (13, 16, 14, 15), (17, 20, 18, 19)]:
            b = pts_px[base_i]
            pts_px[pip_i] = (b[0], b[1] + 0.1 * palma_px)
            pts_px[dip_i] = (b[0], b[1] + 0.2 * palma_px)
            pts_px[tip_i] = (b[0], b[1] + 0.3 * palma_px)
        pts_px[4] = (p5_px[0], p5_px[1] + 0.2 * palma_px)
        pts = [(p[0] / W_f, p[1] / H_f) for p in pts_px]
        return {"pontos": pts, "lado": lado, "largura": W, "altura": H}

    elif pose == "apontar":
        if direcao == "direita":
            ux, uy = 1.0, 0.0
        elif direcao == "esquerda":
            ux, uy = -1.0, 0.0
        elif direcao == "baixo":
            ux, uy = 0.0, 1.0
        elif direcao == "cima":
            ux, uy = 0.0, -1.0
        elif direcao == "diagonal":
            ux, uy = 1.0 / math.sqrt(2), 1.0 / math.sqrt(2)
        else:
            ux, uy = 1.0, 0.0

        perp_x, perp_y = -uy, ux
        p0_px = (c_px[0] - 0.7 * palma_px * ux, c_px[1] - 0.7 * palma_px * uy)
        p5_px = (c_px[0] - 0.2 * palma_px * perp_x, c_px[1] - 0.2 * palma_px * perp_y)
        p9_px = (c_px[0], c_px[1])
        p13_px = (c_px[0] + 0.2 * palma_px * perp_x, c_px[1] + 0.2 * palma_px * perp_y)
        p17_px = (c_px[0] + 0.4 * palma_px * perp_x, c_px[1] + 0.4 * palma_px * perp_y)

        pts_px = [p0_px] * 21
        pts_px[0] = p0_px
        pts_px[5] = p5_px
        pts_px[9] = p9_px
        pts_px[13] = p13_px
        pts_px[17] = p17_px

        # Dedos dobrados: medio (9), anelar (13), minimo (17)
        for base_i, tip_i, pip_i, dip_i in [(9, 12, 10, 11), (13, 16, 14, 15), (17, 20, 18, 19)]:
            b = pts_px[base_i]
            pts_px[pip_i] = (b[0] + 0.20 * palma_px * ux, b[1] + 0.20 * palma_px * uy)
            pts_px[dip_i] = (b[0] + 0.05 * palma_px * ux, b[1] + 0.05 * palma_px * uy)
            pts_px[tip_i] = (b[0] - 0.10 * palma_px * ux, b[1] - 0.10 * palma_px * uy)

        pts_px[4] = (p5_px[0], p5_px[1])

        # Indicador esticado na direcao
        palma_real = _dist(p0_px, p9_px)
        L = escala_v * palma_real
        pts_px[6] = (p5_px[0] + 0.35 * L * ux, p5_px[1] + 0.35 * L * uy)
        pts_px[7] = (p5_px[0] + 0.70 * L * ux, p5_px[1] + 0.70 * L * uy)
        pts_px[8] = (p5_px[0] + L * ux, p5_px[1] + L * uy)

        pts = [(p[0] / W_f, p[1] / H_f) for p in pts_px]
        return {"pontos": pts, "lado": lado, "largura": W, "altura": H}

    return {"pontos": [(0.5, 0.5)] * 21, "lado": lado, "largura": W, "altura": H}


def test_apontar_4_direcoes_03s():
    """apontar para a direita 0.3 s: 1 'direita'; idem as 4 direcoes."""
    dt = 1.0 / 30.0
    n_quadros = int(round(0.30 / dt))

    for d in ["direita", "esquerda", "cima", "baixo"]:
        ctrl = ControleApontar()
        gestos = []
        for i in range(n_quadros + 1):
            t = i * dt
            st = ctrl.processar([montar_mao(pose="apontar", direcao=d)], t)
            if st["gesto"]:
                gestos.append(st["gesto"])
        assert gestos == [d], f"Falhou para direcao {d}: {gestos}"


def test_apontar_015s_e_parar():
    """apontar 0.15 s e parar: 0 gestos."""
    dt = 1.0 / 30.0
    n_apontar = int(round(0.15 / dt))
    ctrl = ControleApontar()
    gestos = []
    t = 0.0
    for _ in range(n_apontar):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # Parou (sem mao por 0.3 s)
    for _ in range(10):
        st = ctrl.processar([], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    assert gestos == []


def test_apontar_direita_2s_seguidos():
    """apontar para a direita 2.0 s seguidos: 1o passo apos ESTAVEL_S, depois +1,0 s e +0,8 s (3 gestos)."""
    dt = 1.0 / 30.0
    n_quadros = int(round(2.10 / dt))
    ctrl = ControleApontar()
    disparos: list[tuple[float, str]] = []
    for i in range(n_quadros + 1):
        t = i * dt
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], t)
        if st["gesto"]:
            disparos.append((t, st["gesto"]))

    assert len(disparos) == 3
    assert [d[1] for d in disparos] == ["direita", "direita", "direita"]
    t0, t1, t2 = disparos[0][0], disparos[1][0], disparos[2][0]
    e = gt.ESTAVEL_S
    assert abs(t0 - e) <= 0.05, f"t0 fora de ~{e} s: {t0}"
    assert abs(t1 - (e + gt.PRIMEIRA_REPETICAO_S)) <= 0.05, f"t1 fora: {t1}"
    assert abs(t2 - (e + gt.PRIMEIRA_REPETICAO_S + gt.REPETICAO_S)) <= 0.05, f"t2 fora: {t2}"


def test_diagonal_45_graus():
    """diagonal 45 graus: 0 gestos."""
    dt = 1.0 / 30.0
    n_quadros = int(round(1.0 / dt))
    ctrl = ControleApontar()
    gestos = []
    for i in range(n_quadros + 1):
        t = i * dt
        st = ctrl.processar([montar_mao(pose="apontar", direcao="diagonal")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == []


def test_dedo_encolhido():
    """dedo encolhido (|v| = 0.3*palma): 0 gestos."""
    dt = 1.0 / 30.0
    n_quadros = int(round(1.0 / dt))
    ctrl = ControleApontar()
    gestos = []
    for i in range(n_quadros + 1):
        t = i * dt
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita", escala_v=0.3)], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == []


def test_apontando_com_3_quadros_sem_mao_no_meio():
    """apontando com 3 quadros sem mao no meio: continua valendo (1 gesto em 0.3 s total)."""
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    gestos = []
    t = 0.0

    # 3 quadros apontando (0.00, 0.033, 0.067)
    for _ in range(3):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # 3 quadros sem mao (0.100, 0.133, 0.167)
    for _ in range(3):
        st = ctrl.processar([], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # Mais quadros apontando ate completar 0.30 s total (4 quadros)
    for _ in range(4):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    assert gestos == ["direita"]


def test_um_quadro_isolado_outra_direcao_nao_zera():
    """1 quadro isolado de outra direcao no meio: nao zera."""
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    gestos = []
    t = 0.0

    # 4 quadros apontando para a direita (~0.13 s)
    for _ in range(4):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # 1 quadro apontando para a esquerda (ruido isolado)
    st = ctrl.processar([montar_mao(pose="apontar", direcao="esquerda")], t)
    if st["gesto"]:
        gestos.append(st["gesto"])
    t += dt

    # Continua apontando para a direita ate 0.30 s total (5 quadros)
    for _ in range(5):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    assert gestos == ["direita"]


def test_mao_aberta_parada_3s():
    """mao aberta (nao apontando) parada 3 s: 0 gestos."""
    dt = 1.0 / 30.0
    n_quadros = int(round(3.0 / dt))
    ctrl = ControleApontar()
    gestos = []
    for i in range(n_quadros + 1):
        t = i * dt
        st = ctrl.processar([montar_mao(pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == []


def test_aberta_ok_parado_e_movendo_rapido():
    """aberta 0.5 s -> ok parado 0.4 s: 1 'fechar'; ok continuando 2 s: so 1; ok se movendo rapido (0.6 palma/quadro): 0 'fechar'."""
    dt = 1.0 / 30.0

    # Caso 1: aberta 0.5 s -> ok parado 0.4 s (1 fechar) -> ok continuando 2 s (continua 1 so)
    ctrl = ControleApontar()
    gestos = []
    t = 0.0

    for _ in range(int(round(0.50 / dt))):
        st = ctrl.processar([montar_mao(pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == []

    for _ in range(int(round(0.40 / dt))):
        st = ctrl.processar([montar_mao(pose="ok")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]

    for _ in range(int(round(2.0 / dt))):
        st = ctrl.processar([montar_mao(pose="ok")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]

    # Caso 2: aberta 0.5 s -> ok se movendo rapido (0.6 palma/quadro): 0 "fechar"
    ctrl2 = ControleApontar()
    gestos2 = []
    t = 0.0

    for _ in range(int(round(0.50 / dt))):
        st = ctrl2.processar([montar_mao(pose="aberta")], t)
        if st["gesto"]:
            gestos2.append(st["gesto"])
        t += dt

    palma_norm_x = (40.0) / 640.0
    n_mover = int(round(0.50 / dt))
    for i in range(n_mover):
        cx = 0.1 + i * (0.6 * palma_norm_x)
        st = ctrl2.processar([montar_mao(centro=(cx, 0.5), pose="ok")], t)
        if st["gesto"]:
            gestos2.append(st["gesto"])
        t += dt
    assert gestos2 == []


def test_ok_pisca_aberto_1_quadro_no_meio():
    """ok que 'pisca' aberto 1 quadro no meio: 1 so 'fechar'."""
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    gestos = []
    t = 0.0

    # Aberta 0.5 s
    for _ in range(int(round(0.50 / dt))):
        st = ctrl.processar([montar_mao(pose="aberta")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt

    # Punho parado 0.4 s -> 1 fechar
    for _ in range(int(round(0.40 / dt))):
        st = ctrl.processar([montar_mao(pose="ok")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]

    # Pisca aberta 1 quadro
    st = ctrl.processar([montar_mao(pose="aberta")], t)
    if st["gesto"]:
        gestos.append(st["gesto"])
    t += dt

    # Punho parado 0.4 s -> nao rearmou, continua 1 so fechar
    for _ in range(int(round(0.40 / dt))):
        st = ctrl.processar([montar_mao(pose="ok")], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == ["fechar"]


def test_punho_nao_escolhe_mais():
    """No modo apontar, fechar a mao em punho nao dispara 'fechar' (agora e o gesto de OK)."""
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    gestos = []
    t = 0.0
    for pose, dur in (("aberta", 0.5), ("punho", 1.0)):
        for _ in range(int(round(dur / dt))):
            st = ctrl.processar([montar_mao(pose=pose)], t)
            if st["gesto"]:
                gestos.append(st["gesto"])
            t += dt
    assert gestos == []


def test_ok_mostra_pose_ok():
    st = ControleApontar().processar([montar_mao(pose="ok")], 0.0)
    assert st["pose"] == "ok"
    assert st["apontando"] is None


def test_inverter_troca_esquerda_direita():
    """inverter=True troca esquerda/direita."""
    dt = 1.0 / 30.0
    n_quadros = int(round(0.30 / dt))

    # Direita vira esquerda
    ctrl = ControleApontar(inverter=True)
    gestos = []
    for i in range(n_quadros + 1):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="direita")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["esquerda"]

    # Esquerda vira direita
    ctrl.reset()
    gestos = []
    for i in range(n_quadros + 1):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="esquerda")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["direita"]

    # Cima continua cima
    ctrl.reset()
    gestos = []
    for i in range(n_quadros + 1):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="cima")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["cima"]

    # Baixo continua baixo
    ctrl.reset()
    gestos = []
    for i in range(n_quadros + 1):
        st = ctrl.processar([montar_mao(pose="apontar", direcao="baixo")], i * dt)
        if st["gesto"]:
            gestos.append(st["gesto"])
    assert gestos == ["baixo"]


def test_controlador_gestos_padrao_apontar_e_configurar():
    """ControladorGestos(): obter_config()["estilo_cursor"] == "apontar"; configurar({"estilo_cursor":"tv"}, salvar=False) muda e volta."""
    ctrl = ControladorGestos()
    assert ctrl.obter_config()["estilo_cursor"] == "apontar"
    assert ctrl.info()["estilo_cursor"] == "apontar"

    r1 = ctrl.configurar({"estilo_cursor": "tv"}, salvar=False)
    assert r1["ok"] is True
    assert ctrl.obter_config()["estilo_cursor"] == "tv"
    assert ctrl.info()["estilo_cursor"] == "tv"

    r2 = ctrl.configurar({"estilo_cursor": "apontar"}, salvar=False)
    assert r2["ok"] is True
    assert ctrl.obter_config()["estilo_cursor"] == "apontar"
    assert ctrl.info()["estilo_cursor"] == "apontar"


def _mao_polegar(lado_polegar: str) -> dict:
    """Punho fechado com o dedao esticado para o lado (na imagem)."""
    mao = montar_mao(pose="punho")
    W_f, H_f = 640.0, 360.0
    pts = [(p[0] * W_f, p[1] * H_f) for p in mao["pontos"]]
    p5 = pts[5]
    s = 1.0 if lado_polegar == "direita" else -1.0
    base = (p5[0] + s * 0.1 * 40.0, p5[1] + 0.3 * 40.0)
    pts[2] = base
    pts[3] = (base[0] + s * 0.5 * 40.0, base[1] - 0.05 * 40.0)
    pts[4] = (base[0] + s * 0.9 * 40.0, base[1] - 0.1 * 40.0)
    mao["pontos"] = [(p[0] / W_f, p[1] / H_f) for p in pts]
    return mao


@pytest.mark.parametrize("lado", ["direita", "esquerda"])
def test_polegar_aponta_para_o_lado(lado):
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    gestos = []
    t = 0.0
    for _ in range(int(round(0.40 / dt))):
        st = ctrl.processar([_mao_polegar(lado)], t)
        if st["gesto"]:
            gestos.append(st["gesto"])
        t += dt
    assert gestos == [lado]
    assert st["apontando"] == lado


def test_dedo_some_rapido_nao_passa_duas_vezes():
    """Apontar, a camera perder o dedo 4 quadros e voltar: conta 1 passo so (nao 2 em 0,5 s)."""
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    eventos = []
    t = 0.0
    seq = ["apontar"] * 10 + ["aberta"] * 4 + ["apontar"] * 12
    for pose in seq:
        st = ctrl.processar([montar_mao(pose=pose, direcao="direita")], t)
        if st["gesto"]:
            eventos.append((st["gesto"], t))
        t += dt
    assert [g for g, _ in eventos] == ["direita"]


def test_outra_direcao_logo_depois_vale_na_hora():
    dt = 1.0 / 30.0
    ctrl = ControleApontar()
    gestos = []
    t = 0.0
    for pose, d, n in (("apontar", "direita", 10), ("aberta", "direita", 4), ("apontar", "esquerda", 12)):
        for _ in range(n):
            st = ctrl.processar([montar_mao(pose=pose, direcao=d)], t)
            if st["gesto"]:
                gestos.append(st["gesto"])
            t += dt
    assert gestos == ["direita", "esquerda"]
