"""
Bateria extra de testes para o rastreador de maos com MediaPipe (RastreadorMaos,
OneEuroFilter, LeitorMediaPipe, garantir_modelo, ControladorGestos e _filtro_vf_mp).
"""
from __future__ import annotations

import json
import math
import random
import time
from pathlib import Path

import pytest

from server.gestos import ControladorGestos, DetectorGestos, _filtro_vf_mp
from server.maos_mp import (
    LeitorMediaPipe,
    OneEuroFilter,
    RastreadorMaos,
    caminho_modelo,
    garantir_modelo,
)
from tests.test_maos_mp import montar_mao


def test_01_mao_menos_21_pontos_ignorada():
    """1. Mao com menos de 21 pontos e ignorada (sem erro, visivel False)."""
    r = RastreadorMaos()

    # Menos de 21 pontos (20 pontos)
    mao_20_pts = {
        "pontos": [(0.5, 0.5)] * 20,
        "lado": "Right",
        "largura": 640,
        "altura": 360,
    }
    st1 = r.processar([mao_20_pts], 0.0)
    assert st1["visivel"] is False
    assert st1["calibracao"]["estado"] == "procurando"
    assert st1["modo"] == "inativo"
    assert st1["evento"] is None

    # Lista vazia de pontos
    st2 = r.processar([{"pontos": [], "lado": "Right", "largura": 640, "altura": 360}], 0.1)
    assert st2["visivel"] is False
    assert st2["calibracao"]["estado"] == "procurando"

    # Sem chave pontos
    st3 = r.processar([{"lado": "Right", "largura": 640, "altura": 360}], 0.2)
    assert st3["visivel"] is False
    assert st3["calibracao"]["estado"] == "procurando"


def test_02_mao_preferida_esquerda():
    """2. mao_preferida="esquerda": so mao 'Right' aberta parada 2 s nao trava; com 'Left' trava."""
    dt = 1.0 / 15.0

    # Teste com mao Right: parada aberta por 2 s nao trava
    r_dir = RastreadorMaos(mao_preferida="esquerda")
    passos_2s = int(2.0 / dt) + 2
    st_dir = None
    for step in range(passos_2s):
        t = step * dt
        mao_dir = montar_mao(centro=(0.5, 0.5), pose="aberta", lado="Right")
        st_dir = r_dir.processar([mao_dir], t)

    assert st_dir["calibracao"]["estado"] != "travada"
    assert st_dir["calibracao"]["estado"] == "procurando"

    # Teste com mao Left: parada aberta por 1.1s trava
    r_esq = RastreadorMaos(mao_preferida="esquerda")
    passos_trava = int(1.1 / dt) + 2
    st_esq = None
    for step in range(passos_trava):
        t = step * dt
        mao_esq = montar_mao(centro=(0.5, 0.5), pose="aberta", lado="Left")
        st_esq = r_esq.processar([mao_esq], t)

    assert st_esq["calibracao"]["estado"] == "travada"
    assert st_esq["modo"] == "ray"
    assert st_esq["mao"] == "esquerda"


def test_03_duas_maos_abertas_trava_maior_palma_e_outra_nao_mexe_cursor():
    """3. Duas maos abertas: trava a de maior palma; depois a outra (mesmo lado ou oposto) se mexendo nao mexe o cursor."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    # Mao maior (tam=0.25, Right) em (0.5, 0.5) e mao menor (tam=0.15, Left) em (0.2, 0.2)
    mao_maior = montar_mao(centro=(0.5, 0.5), tam=0.25, pose="aberta", lado="Right")
    mao_menor = montar_mao(centro=(0.2, 0.2), tam=0.15, pose="aberta", lado="Left")

    # Trava por 1.1s
    passos_trava = int(1.1 / dt) + 2
    st = None
    for _ in range(passos_trava):
        st = r.processar([mao_maior, mao_menor], t)
        t += dt

    assert st["calibracao"]["estado"] == "travada"
    assert r._lado_travado == "Right"
    x_ref = st["x"]
    y_ref = st["y"]

    # 1. Mao oposta (Left) se mexendo enquanto a maior fica parada: cursor nao varia
    for step in range(10):
        m_maior = montar_mao(centro=(0.5, 0.5), tam=0.25, pose="aberta", lado="Right")
        m_menor = montar_mao(
            centro=(0.1 + step * 0.05, 0.8 - step * 0.05),
            tam=0.15,
            pose="aberta",
            lado="Left",
        )
        st = r.processar([m_maior, m_menor], t)
        t += dt
        assert abs(st["x"] - x_ref) < 0.02
        assert abs(st["y"] - y_ref) < 0.02

    # 2. Outra mao do mesmo lado (Right) se mexendo longe: mao ativa segue a parada
    for step in range(10):
        m_maior = montar_mao(centro=(0.5, 0.5), tam=0.25, pose="aberta", lado="Right")
        m_outra_right = montar_mao(
            centro=(0.1 + step * 0.02, 0.9),
            tam=0.15,
            pose="aberta",
            lado="Right",
        )
        st = r.processar([m_maior, m_outra_right], t)
        t += dt
        assert abs(st["x"] - x_ref) < 0.02
        assert abs(st["y"] - y_ref) < 0.02


def test_04_cooldown_duas_pincas_rapidas_e_separadas():
    """4. Cooldown: duas pincas rapidas (a 2a comecando < click_cooldown_s apos o 1o tap) geram 1 tap; separadas por 0.6 s geram 2 taps."""
    dt = 1.0 / 15.0

    # Cenário A: duas pinças rápidas (< cooldown) geram apenas 1 tap
    r1 = RastreadorMaos(click_cooldown_s=0.25)
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r1.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    evs_rapidos = []
    # 1a pinca: 3 quadros pinca, 3 quadros aberta
    for _ in range(3):
        st = r1.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            evs_rapidos.append(st["evento"])
        t += dt

    for _ in range(3):
        st = r1.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            evs_rapidos.append(st["evento"])
        t += dt

    # 2a pinca rapida imediatamente (começando < click_cooldown_s)
    for _ in range(2):
        st = r1.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            evs_rapidos.append(st["evento"])
        t += dt

    for _ in range(2):
        st = r1.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            evs_rapidos.append(st["evento"])
        t += dt

    taps_rapidos = [e for e in evs_rapidos if e.get("tipo") == "tap"]
    assert len(taps_rapidos) == 1

    # Cenário B: duas pinças separadas por 0.6 s geram 2 taps
    r2 = RastreadorMaos(click_cooldown_s=0.25)
    t = 0.0
    for _ in range(int(1.1 / dt) + 2):
        r2.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    evs_separados = []
    # 1a pinca: 3 pinca, 3 aberta
    for _ in range(3):
        st = r2.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            evs_separados.append(st["evento"])
        t += dt

    for _ in range(3):
        st = r2.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            evs_separados.append(st["evento"])
        t += dt

    # Espera 0.6 s com a mao aberta
    passos_espera = int(0.6 / dt)
    for _ in range(passos_espera):
        st = r2.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            evs_separados.append(st["evento"])
        t += dt

    # 2a pinca: 3 pinca, 3 aberta
    for _ in range(3):
        st = r2.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            evs_separados.append(st["evento"])
        t += dt

    for _ in range(3):
        st = r2.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            evs_separados.append(st["evento"])
        t += dt

    taps_separados = [e for e in evs_separados if e.get("tipo") == "tap"]
    assert len(taps_separados) == 2


def test_05_pinca_piscando_zero_eventos():
    """5. Pinca piscando (alterna fechada/aberta a cada quadro por 2 s): zero eventos."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    eventos = []
    passos_2s = int(2.0 / dt) + 2
    for step in range(passos_2s):
        pose = "pinca" if (step % 2 == 0) else "aberta"
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose=pose)], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    assert len(eventos) == 0


def test_06_long_press_depois_mover_depois_soltar():
    """6. Long press e depois mover muito a mao ainda pinçando, depois soltar: so 1 long_press, nenhum tap, nenhum grab_*."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    eventos = []
    # Pinca parada por 0.7 s (long_press_s padrao = 0.5 s)
    passos_long = int(0.7 / dt) + 2
    for _ in range(passos_long):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Move muito a mao ainda pincando
    for step in range(1, 10):
        st = r.processar([montar_mao(centro=(0.5 + step * 0.03, 0.5 + step * 0.03), pose="pinca")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    # Solta a pinca (aberta)
    for _ in range(4):
        st = r.processar([montar_mao(centro=(0.8, 0.8), pose="aberta")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    tipos = [e["tipo"] for e in eventos]
    assert tipos == ["long_press"]


def test_07_arrasto_e_mao_some_2s():
    """7. Arrasto e mao some 2 s: sai grab_fim uma vez e calibracao volta a "procurando"; nenhum tap."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    # Pinca por 2 quadros para iniciar pressao
    for _ in range(2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        t += dt

    # Move a mao para acionar arrasto (>0.06 de distancia)
    for step in range(1, 5):
        r.processar([montar_mao(centro=(0.5 + step * 0.03, 0.5), pose="pinca")], t)
        t += dt

    assert r._arrastando is True

    # Mao some por 2 s
    eventos_sumico = []
    st_fim = None
    passos_2s = int(2.0 / dt) + 2
    for _ in range(passos_2s):
        st_fim = r.processar([], t)
        if st_fim["evento"]:
            eventos_sumico.append(st_fim["evento"])
        t += dt

    tipos = [e["tipo"] for e in eventos_sumico]
    assert tipos.count("grab_fim") == 1
    assert "tap" not in tipos
    assert st_fim is not None
    assert st_fim["calibracao"]["estado"] == "procurando"


def test_08_mao_some_1s_e_volta():
    """8. Mao some 1.0 s e volta: continua "travada", sem eventos."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    assert r.estado_interacao()["calibracao"]["estado"] == "travada"

    # Mao some por 1.0 s
    eventos = []
    passos_1s = int(1.0 / dt)
    st = None
    for _ in range(passos_1s):
        st = r.processar([], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    assert st["calibracao"]["estado"] == "travada"

    # Mao volta
    for _ in range(5):
        st = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    assert st["calibracao"]["estado"] == "travada"
    assert len(eventos) == 0


def test_09_salto_centro_maior_2_5x_palma():
    """9. Salto do centro maior que 2.5 x palma num quadro: tratado como sem mao (cursor nao pula)."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    st_antes = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
    x_antes, y_antes = st_antes["x"], st_antes["y"]
    t += dt

    # Salto abrupto para (0.9, 0.9) em um unico quadro
    st_pulo = r.processar([montar_mao(centro=(0.9, 0.9), pose="aberta")], t)
    assert st_pulo["visivel"] is False
    assert abs(st_pulo["x"] - x_antes) < 1e-4
    assert abs(st_pulo["y"] - y_antes) < 1e-4


def test_10_direcao_cursor_e_limites():
    """10. Direcao: mao andando para a direita na imagem (x crescente) -> cursor x cresce; para baixo (y crescente) -> cursor y cresce; movimento extremo fica limitado a 0..1."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    st_centro = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
    x0, y0 = st_centro["x"], st_centro["y"]
    t += dt

    # Movimento para a direita em pequenos passos
    st_dir = None
    for step in range(1, 6):
        st_dir = r.processar([montar_mao(centro=(0.5 + step * 0.02, 0.5), pose="aberta")], t)
        t += dt
    assert st_dir["x"] > x0

    # Retorna ao centro e move para baixo
    for _ in range(5):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    st_baixo = None
    for step in range(1, 6):
        st_baixo = r.processar([montar_mao(centro=(0.5, 0.5 + step * 0.02), pose="aberta")], t)
        t += dt
    assert st_baixo["y"] > y0

    # Movimento extremo limitado a 0..1
    for step in range(25):
        st_ext = r.processar([montar_mao(centro=(0.5 + min(0.45, step * 0.02), 0.5), pose="aberta")], t)
        assert 0.0 <= st_ext["x"] <= 1.0
        assert 0.0 <= st_ext["y"] <= 1.0
        t += dt


def test_11_tremor_ruido_aleatorio():
    """11. Tremor: mao aberta travada com ruido aleatorio (random.seed fixo) de ate 2% da palma por 10 s: zero eventos e cursor varia menos que 0.02."""
    random.seed(42)
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    palma_ref = r._palma_ref
    xs = []
    ys = []
    eventos = []

    # 10 s = 150 quadros a 15 fps
    for _ in range(150):
        ruido_x = (random.uniform(-0.02, 0.02) * palma_ref) / 640.0
        ruido_y = (random.uniform(-0.02, 0.02) * palma_ref) / 360.0
        st = r.processar([montar_mao(centro=(0.5 + ruido_x, 0.5 + ruido_y), pose="aberta")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        xs.append(st["x"])
        ys.append(st["y"])
        t += dt

    assert len(eventos) == 0
    assert (max(xs) - min(xs)) < 0.02
    assert (max(ys) - min(ys)) < 0.02


def test_12_posicao_clique_ancoragem():
    """12. Posicao do clique: mao parada, fecha pinca (com o centro da palma descendo 0.3 x palma durante o fechamento): tap sai a menos de 0.02 da posicao do cursor antes da pinca."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    # Mantem parada por 0.5 s para estabilizar historico de cursor
    st_antes = None
    for _ in range(int(0.5 / dt)):
        st_antes = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    x_antes, y_antes = st_antes["x"], st_antes["y"]
    palma_norm_y = r._palma_ref / 360.0

    # Fecha a pinça descendo 0.3 x palma em 2 quadros
    r.processar([montar_mao(centro=(0.5, 0.5 + 0.15 * palma_norm_y), pose="pinca")], t)
    t += dt
    r.processar([montar_mao(centro=(0.5, 0.5 + 0.30 * palma_norm_y), pose="pinca")], t)
    t += dt

    # Solta a pinça abrindo a mão
    eventos = []
    for _ in range(3):
        st = r.processar([montar_mao(centro=(0.5, 0.5 + 0.30 * palma_norm_y), pose="aberta")], t)
        if st["evento"]:
            eventos.append(st["evento"])
        t += dt

    taps = [e for e in eventos if e.get("tipo") == "tap"]
    assert len(taps) == 1
    tap = taps[0]
    assert abs(tap["x"] - x_antes) < 0.02
    assert abs(tap["y"] - y_antes) < 0.02


def test_13_estrutura_dicionario_todos_estados():
    """13. Em TODO estado (procurando, travando, travada, pressionado, arrastando, perdida) o dicionario retornado tem todas as chaves de DetectorGestos()._estado_invisivel(0.0) mais calibracao com estado, progresso, mensagem; x,y,progresso dentro de 0..1; json.dumps funciona."""
    chaves_esperadas = set(DetectorGestos()._estado_invisivel(0.0).keys())

    def verificar_estrutura(st: dict, estado_nome: str):
        assert chaves_esperadas.issubset(set(st.keys())), f"Faltam chaves em {estado_nome}: {chaves_esperadas - set(st.keys())}"
        assert "calibracao" in st, f"Sem calibracao em {estado_nome}"
        calib = st["calibracao"]
        assert isinstance(calib, dict)
        assert {"estado", "progresso", "mensagem"}.issubset(set(calib.keys()))
        assert 0.0 <= st["x"] <= 1.0, f"x fora de 0..1 em {estado_nome}: {st['x']}"
        assert 0.0 <= st["y"] <= 1.0, f"y fora de 0..1 em {estado_nome}: {st['y']}"
        assert 0.0 <= calib["progresso"] <= 1.0, f"progresso fora de 0..1 em {estado_nome}: {calib['progresso']}"
        serialized = json.dumps(st)
        assert isinstance(serialized, str)

    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    # 1. procurando
    st1 = r.processar([], t)
    verificar_estrutura(st1, "procurando")
    t += dt

    # 2. travando
    st2 = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
    verificar_estrutura(st2, "travando")
    t += dt

    # 3. travada
    for _ in range(int(1.1 / dt) + 2):
        st3 = r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt
    verificar_estrutura(st3, "travada")

    # 4. pressionado
    for _ in range(2):
        st4 = r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        t += dt
    verificar_estrutura(st4, "pressionado")

    # 5. arrastando
    for step in range(1, 5):
        st5 = r.processar([montar_mao(centro=(0.5 + step * 0.03, 0.5), pose="pinca")], t)
        t += dt
    verificar_estrutura(st5, "arrastando")

    # 6. perdida
    st6 = None
    for _ in range(int(2.0 / dt) + 2):
        st6 = r.processar([], t)
        t += dt
    assert st6 is not None
    verificar_estrutura(st6, "perdida")


def test_14_reset_volta_procurando_sem_pressao():
    """14. reset() volta para 'procurando' sem pressao."""
    r = RastreadorMaos()
    dt = 1.0 / 15.0
    t = 0.0

    for _ in range(int(1.1 / dt) + 2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="aberta")], t)
        t += dt

    # Ativa pressao com pinca
    for _ in range(2):
        r.processar([montar_mao(centro=(0.5, 0.5), pose="pinca")], t)
        t += dt

    assert r.estado_interacao()["pressionado"] is True

    # Chama reset()
    r.reset()
    st = r.estado_interacao()
    assert st["calibracao"]["estado"] == "procurando"
    assert st["pressionado"] is False
    assert st["arrastando"] is False
    assert r._estado_calib == "procurando"
    assert r._pressionado is False
    assert r._arrastando is False


def test_15_controlador_gestos_integracao():
    """15. ControladorGestos() novo: com _usando_mp=True, info() tem "motor": "mediapipe" e mao.calibracao; com False, "motor": "simples". configurar repassa 4 valores ao rastreador. simular com _usando_mp=True nao levanta erro."""
    ctrl = ControladorGestos()

    # Com False, motor simples
    assert ctrl._usando_mp is False
    inf_simples = ctrl.info()
    assert inf_simples["motor"] == "simples"

    # Com True, motor mediapipe e mao.calibracao presente
    ctrl._usando_mp = True
    inf_mp = ctrl.info()
    assert inf_mp["motor"] == "mediapipe"
    assert "calibracao" in inf_mp["mao"]

    # configurar repassa os 4 valores ao rastreador
    ret = ctrl.configurar(
        {
            "long_press_s": 0.8,
            "click_cooldown_s": 0.3,
            "mao_preferida": "esquerda",
            "metodo_distance_grab": "hand_to_interactable",
        },
        salvar=False,
    )
    assert ret.get("ok") is True
    assert ctrl.rastreador.long_press_s == 0.8
    assert ctrl.rastreador.click_cooldown_s == 0.3
    assert ctrl.rastreador.mao_preferida == "esquerda"
    assert ctrl.rastreador.metodo_distance_grab == "hand_to_interactable"

    # simular com _usando_mp=True nao levanta erro
    sim_res = ctrl.simular({
        "mao": {
            "visivel": True,
            "x": 0.65,
            "y": 0.35,
            "calibracao": {
                "estado": "travada",
                "progresso": 1.0,
                "mensagem": "teste",
            },
        }
    })
    assert sim_res.get("ok") is True
    assert sim_res["motor"] == "mediapipe"


def test_16_filtro_vf_mp():
    """16. _filtro_vf_mp(g, True) para g em 0, 90, 180, 270: dimensoes (640,360) ou (360,640) corretas e string termina em scale=W:H; com espelhar False nao tem hflip."""
    # Com espelhar = True
    for g, (exp_w, exp_h) in [
        (0, (640, 360)),
        (90, (360, 640)),
        (180, (640, 360)),
        (270, (360, 640)),
    ]:
        s, w, h = _filtro_vf_mp(g, espelhar=True)
        assert (w, h) == (exp_w, exp_h)
        assert s.endswith(f"scale={exp_w}:{exp_h}")
        assert "hflip" in s

    # Com espelhar = False
    for g, (exp_w, exp_h) in [
        (0, (640, 360)),
        (90, (360, 640)),
        (180, (640, 360)),
        (270, (360, 640)),
    ]:
        s, w, h = _filtro_vf_mp(g, espelhar=False)
        assert (w, h) == (exp_w, exp_h)
        assert s.endswith(f"scale={exp_w}:{exp_h}")
        assert "hflip" not in s


def test_17_garantir_modelo(tmp_path, monkeypatch):
    """17. garantir_modelo com arquivo existente devolve o caminho sem chamar httpx. Sem arquivo e httpx falhando: devolve None sem levantar."""
    import httpx

    # 1. Arquivo existente
    cache_existente = tmp_path / "cache_ok"
    modelo_p = cache_existente / "modelos" / "hand_landmarker.task"
    modelo_p.parent.mkdir(parents=True, exist_ok=True)
    modelo_p.write_bytes(b"dados_modelo_sintetico")

    def mock_client_bloqueado(*args, **kwargs):
        raise RuntimeError("httpx.Client nao deveria ter sido chamado!")

    monkeypatch.setattr(httpx, "Client", mock_client_bloqueado)

    cfg_ok = {"caminhos": {"cache": str(cache_existente)}}
    p_retornado = garantir_modelo(cfg_ok)
    assert p_retornado == modelo_p
    assert p_retornado.exists()

    # 2. Sem arquivo e httpx falhando: devolve None sem levantar erro
    cache_vazio = tmp_path / "cache_vazio"
    cfg_vazio = {"caminhos": {"cache": str(cache_vazio)}}
    p_falha = garantir_modelo(cfg_vazio)
    assert p_falha is None


def test_18_leitor_mediapipe_modelo_real(capsys):
    """18. LeitorMediaPipe com o modelo real: imagem preta 640x360 -> []; chamado 3 vezes com o MESMO t nao levanta erro (timestamp crescente); tempo medio por quadro < 60 ms (imprima o valor)."""
    p1 = caminho_modelo({"caminhos": {"cache": "cache"}})
    p2 = Path(r"C:\Users\Vendel\Desktop\Projetos\s10+\cache\modelos\hand_landmarker.task")
    modelo_path = None
    if p1.exists() and p1.stat().st_size > 0:
        modelo_path = p1
    elif p2.exists() and p2.stat().st_size > 0:
        modelo_path = p2

    if modelo_path is None:
        pytest.skip("Modelo hand_landmarker.task nao encontrado no disco.")

    leitor = LeitorMediaPipe(modelo_path)
    W, H = 640, 360
    img_preta = bytes([0] * (W * H * 3))

    # 1. Imagem preta -> []
    res_preta = leitor.detectar(img_preta, W, H, 0.0)
    assert res_preta == []

    # 2. Chamado 3 vezes com o MESMO t nao levanta erro
    for _ in range(3):
        res_mesmo_t = leitor.detectar(img_preta, W, H, 1.0)
        assert res_mesmo_t == []

    # 3. Tempo medio por quadro < 60 ms (imprime o valor)
    n_frames = 15
    t_inicio = time.perf_counter()
    for i in range(n_frames):
        leitor.detectar(img_preta, W, H, 2.0 + i * (1.0 / 15.0))
    dt_total = time.perf_counter() - t_inicio
    tempo_medio_ms = (dt_total / n_frames) * 1000.0

    with capsys.disabled():
        print(f"\n[LeitorMediaPipe] Tempo medio por quadro: {tempo_medio_ms:.2f} ms")

    assert tempo_medio_ms < 60.0


def test_19_one_euro_filter():
    """19. OneEuroFilter: valor constante converge para ele mesmo; dt=0 nao divide por zero."""
    f = OneEuroFilter()

    # 1. Valor constante converge para ele mesmo
    rx, ry = 0.0, 0.0
    for i in range(25):
        t = i * 0.1
        rx, ry = f.filtrar(0.5, 0.5, t)
    assert abs(rx - 0.5) < 1e-4
    assert abs(ry - 0.5) < 1e-4

    # Transicao para outro valor constante converge
    for i in range(25, 60):
        t = i * 0.1
        rx, ry = f.filtrar(0.8, 0.2, t)
    assert abs(rx - 0.8) < 1e-3
    assert abs(ry - 0.2) < 1e-3

    # 2. dt=0 nao divide por zero
    f_dt0 = OneEuroFilter()
    r1x, r1y = f_dt0.filtrar(0.4, 0.6, 1.0)
    assert (r1x, r1y) == (0.4, 0.6)
    r2x, r2y = f_dt0.filtrar(0.9, 0.1, 1.0)
    assert r2x == 0.4
    assert r2y == 0.6
