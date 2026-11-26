"""Deteccao de gestos e Hands Interaction SDK (Quest 3 / Meta ISDK) pela camera frontal.

Suporta:
- Deteccao de gestos horizontais ('esquerda' / 'direita') via deslocamento de centroide.
- Hands Interaction SDK: Modos (inativo, ray, poke, grab, distance_grab, locomocao),
  poses (aberta, apontar, pinca, punho, joinha), touch limiting & dissociacao Z,
  long press selection, early release tap, locomocao snap/continuo e Mirrored HGI.
"""
from __future__ import annotations

import contextlib
import json
import logging
import math
import queue
import re
import socket
import subprocess
import threading
import time
from collections import deque
from pathlib import Path

from . import sentidos
from .gestos_tv import ControleTV, ControleApontar
from .maos_mp import RastreadorMaos, garantir_modelo, LeitorMediaPipe

log = logging.getLogger("gestos")

LARGURA = 64
ALTURA = 36
TAM_QUADRO = LARGURA * ALTURA

_FILTROS_GIRO = {
    90: "transpose=1",
    180: "transpose=1,transpose=1",
    270: "transpose=2",
}

# Constantes do Interaction SDK
DESTINOS_CONTROLE = ("painel", "android")
MODOS_INTERACAO = ("inativo", "ray", "poke", "grab", "distance_grab", "locomocao")
METODOS_DISTANCE_GRAB = ("interactable_to_hand", "anchor_at_hand", "hand_to_interactable")
ESTILOS_LOCOMOCAO = ("snap", "continuo")
POSES_MAO = ("nenhuma", "aberta", "apontar", "pinca", "punho", "joinha")
LIMIAR_POKE_Z = 0.72
LONG_PRESS_DELAY_S = 0.50
CLICK_COOLDOWN_S = 0.25
POSE_GATE_S = 0.45
LOCOMOCAO_GATE_S = 0.25


def gerar_quadro_mao(
    cx: float = 0.5,
    cy: float = 0.5,
    pose: str = "aberta",
    z: float = 0.45,
    mao: str = "direita",
    fundo: int = 30,
    cor: int = 220,
) -> bytes:
    """Gera quadro 64x36 com silhueta sintetica de mao centrada em (cx, cy)."""
    w, h = LARGURA, ALTURA
    buf = bytearray([fundo] * (w * h))
    if pose == "nenhuma":
        return bytes(buf)

    cor_efetiva = cor
    if cor == 220:
        cor_efetiva = min(255, max(120, int(round(130.0 + z * 125.0))))
        if z >= 0.72 and cor_efetiva < 245:
            cor_efetiva = 245
    if pose == "apontar" and z >= 0.72:
        cor_efetiva = max(cor_efetiva, 245)

    px = int(round(cx * (w - 1)))
    py = int(round(cy * (h - 1)))
    dh = 1 if z >= 0.72 else 0

    def _pintar(x: int, y: int, valor: int = cor_efetiva) -> None:
        if 0 <= x < w and 0 <= y < h:
            buf[y * w + x] = valor

    if pose == "aberta":
        # Base de palma: largura 14, altura 6
        # 4 dedos verticais separados por colunas de fundo na metade superior
        x_ini = max(1, min(w - 15, px - 7))
        y_ini = max(6, min(h - 7, py - 6))
        for dy, y in enumerate(range(y_ini, y_ini + 6)):
            for d in (1, 4, 7, 10):
                _pintar(x_ini + d, y)
                _pintar(x_ini + d + 1, y)
        for y in range(y_ini + 6, y_ini + 12 + dh):
            for x in range(x_ini, x_ini + 14):
                _pintar(x, y)

    elif pose == "apontar":
        # Base estreita (largura 8, altura 5) embaixo + 1 indicador vertical (largura 2, altura 7) centralizado
        x_ini = max(1, min(w - 9, px - 4))
        y_ini = max(6, min(h - 7, py - 6))
        cx_ind = x_ini + 3
        for y in range(y_ini, y_ini + 7):
            _pintar(cx_ind, y)
            _pintar(cx_ind + 1, y)
        for y in range(y_ini + 7, y_ini + 12 + dh):
            for x in range(x_ini, x_ini + 8):
                _pintar(x, y)

    elif pose == "pinca":
        # Base de palma (largura 10, altura 6) + 2 pontas (largura 3) separadas por vão de 4 px
        x_ini = max(1, min(w - 11, px - 5))
        y_ini = max(6, min(h - 7, py - 6))
        for y in range(y_ini, y_ini + 6):
            _pintar(x_ini, y)
            _pintar(x_ini + 1, y)
            _pintar(x_ini + 2, y)
            _pintar(x_ini + 7, y)
            _pintar(x_ini + 8, y)
            _pintar(x_ini + 9, y)
        for y in range(y_ini + 6, y_ini + 12 + dh):
            for x in range(x_ini, x_ini + 10):
                _pintar(x, y)

    elif pose == "punho":
        # Bloco compacto fechado e denso (largura 10, altura 9, fill ~ 1.0)
        x_ini = max(1, min(w - 11, px - 5))
        y_ini = max(1, min(h - 10, py - 4))
        for y in range(y_ini, y_ini + 9 + dh):
            for x in range(x_ini, x_ini + 10):
                _pintar(x, y)

    elif pose == "joinha":
        # Base de punho horizontal larga embaixo (largura 12, altura 6)
        # + 1 polegar vertical estreito (largura 2, altura 6) na lateral superior
        x_ini = max(1, min(w - 13, px - 6))
        y_ini = max(6, min(h - 7, py - 6))
        for y in range(y_ini + 6, y_ini + 12 + dh):
            for x in range(x_ini, x_ini + 12):
                _pintar(x, y)
        if mao == "direita":
            # Polegar na extremidade esquerda da base
            for y in range(y_ini, y_ini + 6):
                _pintar(x_ini, y)
                _pintar(x_ini + 1, y)
        else:
            # Polegar na extremidade direita da base
            for y in range(y_ini, y_ini + 6):
                _pintar(x_ini + 10, y)
                _pintar(x_ini + 11, y)

    return bytes(buf)


class DetectorGestos:
    """Detecta swipes e interacoes completas do Meta Quest Interaction SDK."""

    def __init__(
        self,
        largura: int = LARGURA,
        altura: int = ALTURA,
        pixel_limiar: int = 24,
        min_pixels: int = 18,
        max_pixels: int = 380,
        max_pixels_fg: int = 1150,
        janela_s: float = 0.60,
        gap_reset_s: float = 0.25,
        min_quadros: int = 3,
        deslocamento_min: float = 0.26,
        consistencia_min: float = 0.65,
        cooldown_s: float = 0.85,
        inverter: bool = False,
        limiar_poke: float = LIMIAR_POKE_Z,
        long_press_s: float = LONG_PRESS_DELAY_S,
        click_cooldown_s: float = CLICK_COOLDOWN_S,
        pose_gate_s: float = POSE_GATE_S,
        locomocao_gate_s: float = LOCOMOCAO_GATE_S,
        metodo_distance_grab: str = "anchor_at_hand",
        estilo_locomocao: str = "snap",
        mao_preferida: str = "auto",
        som_feedback: bool = True,
    ) -> None:
        self.largura = largura
        self.altura = altura
        self.pixel_limiar = pixel_limiar
        self.min_pixels = min_pixels
        self.max_pixels = max_pixels
        self.max_pixels_fg = max_pixels_fg
        self.janela_s = janela_s
        self.gap_reset_s = gap_reset_s
        self.min_quadros = min_quadros
        self.deslocamento_min = deslocamento_min
        self.consistencia_min = consistencia_min
        self.cooldown_s = cooldown_s
        self.inverter = inverter

        self.limiar_poke = float(limiar_poke)
        self.long_press_s = float(long_press_s)
        self.click_cooldown_s = float(click_cooldown_s)
        self.pose_gate_s = float(pose_gate_s)
        self.locomocao_gate_s = float(locomocao_gate_s)
        self.metodo_distance_grab = str(metodo_distance_grab)
        self.estilo_locomocao = str(estilo_locomocao)
        self.mao_preferida = str(mao_preferida)
        self.som_feedback = bool(som_feedback)

        # Estado de swipe
        self._anterior: bytes | None = None
        self._traj: deque[tuple[float, float]] = deque()
        self._cooldown_ate: float = 0.0

        # Estado de Hands Interaction SDK
        self._fundo: bytearray | None = None
        self._fundo_f: list[float] | None = None
        self._ultimo_t: float | None = None
        self._gesto_dinamico_cooldown_ate: float = 0.0
        self._pressionado: bool = False
        self._press_inicio: float = 0.0
        self._press_pos: tuple[float, float] = (0.5, 0.5)
        self._ultima_pos_arrasto: tuple[float, float] = (0.5, 0.5)
        self._modo_press: str = "inativo"
        self._pose_press: str = "nenhuma"
        self._long_press_disparado: bool = False
        self._arrastando: bool = False
        self._click_cooldown_ate: float = 0.0

        self._locomocao_ativa: bool = False
        self._loc_ancora_x: float = 0.5
        self._loc_cooldown_ate: float = 0.0
        self._punho_baixo_inicio: float | None = None

        self._pose_atual: str = "nenhuma"
        self._pose_inicio: float = 0.0
        self._pose_evento_disparado: bool = False

        self._traj_interacao: deque[tuple[float, float, float]] = deque()  # (t, cx, cy)
        self._estado_interacao: dict = self._estado_invisivel(0.0)

    def reset(self) -> None:
        self._anterior = None
        self._traj.clear()
        self._cooldown_ate = 0.0

        self._fundo = None
        self._fundo_f = None
        self._ultimo_t = None
        self._gesto_dinamico_cooldown_ate = 0.0
        self._pressionado = False
        self._press_inicio = 0.0
        self._press_pos = (0.5, 0.5)
        self._ultima_pos_arrasto = (0.5, 0.5)
        self._modo_press = "inativo"
        self._pose_press = "nenhuma"
        self._long_press_disparado = False
        self._arrastando = False
        self._click_cooldown_ate = 0.0

        self._locomocao_ativa = False
        self._loc_ancora_x = 0.5
        self._loc_cooldown_ate = 0.0
        self._punho_baixo_inicio = None

        self._pose_atual = "nenhuma"
        self._pose_inicio = 0.0
        self._pose_evento_disparado = False

        self._traj_interacao.clear()
        self._estado_interacao = self._estado_invisivel(0.0)

    def definir_locomocao(self, ativo: bool) -> None:
        self._locomocao_ativa = bool(ativo)
        if self._locomocao_ativa:
            self._pressionado = False
            self._arrastando = False
            self._loc_ancora_x = self._estado_interacao.get("x", 0.5)
            self._loc_cooldown_ate = 0.0

    def _estado_invisivel(
        self,
        t: float,
        evento: dict | None = None,
        gesto: str | None = None,
        modo: str = "inativo",
    ) -> dict:
        mao_padrao = self.mao_preferida if self.mao_preferida in ("direita", "esquerda") else "direita"
        return {
            "visivel": False,
            "modo": modo,
            "pose": "nenhuma",
            "mao": mao_padrao,
            "x": 0.5,
            "y": 0.5,
            "origem_x": 0.5,
            "origem_y": 0.98,
            "z": 0.0,
            "z_limitado": 0.0,
            "z_excesso": 0.0,
            "tocado": False,
            "pinch_forca": 0.0,
            "pressionado": False,
            "arrastando": False,
            "progresso_longo": 0.0,
            "cooldown_ativo": bool(t < self._click_cooldown_ate),
            "locomocao_ativa": bool(self._locomocao_ativa),
            "estilo_locomocao": self.estilo_locomocao,
            "metodo_distance_grab": self.metodo_distance_grab,
            "gesto": gesto,
            "evento": evento,
        }

    def estado_interacao(self) -> dict:
        return dict(self._estado_interacao)

    def _processar_swipe(self, quadro: bytes, t: float) -> str | None:
        if self._anterior is None:
            self._anterior = quadro
            return None

        if t < self._cooldown_ate:
            self._anterior = quadro
            return None

        prev = self._anterior
        self._anterior = quadro

        larg = self.largura
        alt = self.altura
        limiar = self.pixel_limiar

        ativos = 0
        soma_x = 0.0
        soma_e = 0.0

        for y in range(2, alt - 2, 2):
            base = y * larg
            for x in range(2, larg - 2, 2):
                idx = base + x
                d = abs(quadro[idx] - prev[idx])
                if d >= limiar:
                    ativos += 1
                    soma_e += d
                    soma_x += x * d

        if ativos < self.min_pixels or ativos > self.max_pixels or soma_e <= 0.0:
            if self._traj and (t - self._traj[-1][0]) > self.gap_reset_s:
                self._traj.clear()
            return None

        cx = (soma_x / soma_e) / max(1, larg - 1)

        if self._traj and (t - self._traj[-1][0]) > self.gap_reset_s:
            self._traj.clear()

        if self._traj and abs(cx - self._traj[-1][1]) > 0.45:
            self._traj.clear()

        self._traj.append((t, cx))
        corte = t - self.janela_s
        while self._traj and self._traj[0][0] < corte:
            self._traj.popleft()

        if len(self._traj) < self.min_quadros:
            return None

        dx = self._traj[-1][1] - self._traj[0][1]
        if abs(dx) < self.deslocamento_min:
            return None

        sinal = 1 if dx > 0 else -1
        passos_validos = 0
        passos_alinhados = 0
        pts = list(self._traj)
        for i in range(1, len(pts)):
            passo = pts[i][1] - pts[i - 1][1]
            if abs(passo) < 0.005:
                continue
            passos_validos += 1
            if (passo > 0 and sinal > 0) or (passo < 0 and sinal < 0):
                passos_alinhados += 1

        if passos_validos == 0 or (passos_alinhados / passos_validos) < self.consistencia_min:
            return None

        self._traj.clear()
        self._cooldown_ate = t + self.cooldown_s

        direcao = "esquerda" if dx < 0 else "direita"
        if self.inverter:
            direcao = "direita" if direcao == "esquerda" else "esquerda"
        return direcao

    def _classificar_pose(
        self,
        fg_map: list[list[bool]],
        x0: int,
        y0: int,
        x1: int,
        y1: int,
        ativos_fg: int,
    ) -> tuple[str, float, str]:
        bw = x1 - x0 + 1
        bh = y1 - y0 + 1
        y_meio = y0 + max(1, bh // 2)

        picos_linha: list[int] = []
        fg_topo = 0
        soma_x_topo = 0.0
        for y in range(y0, y_meio):
            seg_count = 0
            in_seg = False
            for x in range(x0, x1 + 1):
                if fg_map[y][x]:
                    fg_topo += 1
                    soma_x_topo += x
                    if not in_seg:
                        seg_count += 1
                        in_seg = True
                else:
                    in_seg = False
            picos_linha.append(seg_count)
        if len(picos_linha) >= 2:
            # Usa o 2o maior valor para tolerar 1 linha isolada de ruido/sombra na camera real
            n_picos = sorted(picos_linha)[-2]
        else:
            n_picos = max(picos_linha) if picos_linha else 0

        # Detecta buraco/concavidade interna de pinca (ex: pinca 'O' onde pontas do indicador e polegar se tocam)
        y_pinca_lim = y0 + max(1, int(bh * 0.72))
        linhas_com_buraco = 0
        for y in range(y0, min(y1 + 1, y_pinca_lim)):
            xs_ativos = [x for x in range(x0, x1 + 1) if fg_map[y][x]]
            if len(xs_ativos) >= 3:
                rx0, rx1 = xs_ativos[0], xs_ativos[-1]
                lacuna = 0
                max_lacuna = 0
                for x in range(rx0 + 1, rx1):
                    if not fg_map[y][x]:
                        lacuna += 1
                        if lacuna > max_lacuna:
                            max_lacuna = lacuna
                    else:
                        lacuna = 0
                if max_lacuna >= 2:
                    linhas_com_buraco += 1

        fg_base = 0
        soma_x_base = 0.0
        for y in range(y_meio, y1 + 1):
            for x in range(x0, x1 + 1):
                if fg_map[y][x]:
                    fg_base += 1
                    soma_x_base += x

        num_linhas_topo = max(1, y_meio - y0)
        num_linhas_base = max(1, (y1 + 1) - y_meio)
        largura_topo = fg_topo / num_linhas_topo
        largura_base = fg_base / num_linhas_base
        cx_topo = (soma_x_topo / fg_topo) if fg_topo > 0 else (x0 + bw / 2.0)
        cx_base = (soma_x_base / fg_base) if fg_base > 0 else (x0 + bw / 2.0)
        fill = ativos_fg / max(1, bw * bh)
        razao_topo_base = largura_topo / max(1.0, largura_base)

        # Regras de classificacao robustas para silhuetas sinteticas e maos reais
        if n_picos >= 3:
            pose = "aberta"
            pinch_forca = 0.05
        elif n_picos == 2 or (linhas_com_buraco >= 2 and n_picos <= 2):
            pose = "pinca"
            pinch_forca = 0.92
        elif razao_topo_base <= 0.56:
            if abs(cx_topo - cx_base) >= max(1.6, bw * 0.14) and largura_base >= 5.5:
                pose = "joinha"
                pinch_forca = 0.15
            else:
                pose = "apontar"
                pinch_forca = 0.10
        elif fill >= 0.62 and 6 <= bh <= 22 and 0.50 <= (bw / max(1, bh)) <= 1.80:
            pose = "punho"
            pinch_forca = 0.70
        else:
            pose = "aberta"
            pinch_forca = 0.10

        # Mirrored HGI para determinacao da mao
        if self.mao_preferida in ("direita", "esquerda"):
            mao = self.mao_preferida
        else:
            if cx_topo < cx_base - 0.5:
                mao = "direita"
            elif cx_topo > cx_base + 0.5:
                mao = "esquerda"
            else:
                mao = "direita"

        return pose, pinch_forca, mao

    def _atualizar_interacao(self, quadro: bytes, t: float, direcao_swipe: str | None) -> dict:
        w, h = self.largura, self.altura

        # 1. Segmentacao de fundo e adaptacao temporal
        if self._fundo_f is None:
            self._fundo_f = [float(v) for v in quadro]
            self._ultimo_t = t
            cantos = [quadro[0], quadro[w - 1], quadro[(h - 1) * w], quadro[h * w - 1]]
            if len(set(cantos)) == 1:
                val_fundo = float(cantos[0])
                for idx in range(len(self._fundo_f)):
                    if abs(self._fundo_f[idx] - val_fundo) >= self.pixel_limiar:
                        self._fundo_f[idx] = val_fundo
            self._estado_interacao = self._estado_invisivel(t, gesto=direcao_swipe)
            return self._estado_interacao

        dt = min(0.25, max(0.0, t - self._ultimo_t)) if self._ultimo_t is not None else 0.066
        self._ultimo_t = t

        # Verificacao de flash global em relacao ao fundo
        mudancas_flash = 0
        for y in range(2, h - 2, 2):
            base = y * w
            for x in range(2, w - 2, 2):
                idx = base + x
                if abs(quadro[idx] - self._fundo_f[idx]) >= self.pixel_limiar:
                    mudancas_flash += 1

        # Varredura de foreground bruto
        ativos_fg_bruto = 0
        fg_map = [[False] * w for _ in range(h)]
        for y in range(1, h - 1):
            base = y * w
            for x in range(1, w - 1):
                idx = base + x
                d = abs(quadro[idx] - self._fundo_f[idx])
                if d >= self.pixel_limiar:
                    ativos_fg_bruto += 1
                    fg_map[y][x] = True

        if mudancas_flash > self.max_pixels or ativos_fg_bruto > self.max_pixels_fg:
            if mudancas_flash > self.max_pixels:
                self._fundo_f = [float(v) for v in quadro]
            elif ativos_fg_bruto > self.max_pixels_fg:
                for i in range(len(self._fundo_f)):
                    self._fundo_f[i] += 0.35 * (quadro[i] - self._fundo_f[i])
            ev_cancel = None
            if self._arrastando:
                ev_cancel = {
                    "tipo": "grab_fim",
                    "modo": self._modo_press,
                    "x": self._ultima_pos_arrasto[0],
                    "y": self._ultima_pos_arrasto[1],
                    "cancelado": True,
                }
            self._pressionado = False
            self._arrastando = False
            self._locomocao_ativa = False
            self._pose_atual = "nenhuma"
            self._punho_baixo_inicio = None
            self._estado_interacao = self._estado_invisivel(t, evento=ev_cancel, gesto=direcao_swipe)
            return self._estado_interacao

        # Maior componente 4-conexa entre os pixels de fg_map
        visitados = [False] * (w * h)
        componentes: list[list[tuple[int, int]]] = []
        for y in range(1, h - 1):
            base = y * w
            for x in range(1, w - 1):
                idx = base + x
                if fg_map[y][x] and not visitados[idx]:
                    comp: list[tuple[int, int]] = []
                    queue = deque([(x, y)])
                    visitados[idx] = True
                    while queue:
                        cx_q, cy_q = queue.popleft()
                        comp.append((cx_q, cy_q))
                        for nx, ny in ((cx_q + 1, cy_q), (cx_q - 1, cy_q), (cx_q, cy_q + 1), (cx_q, cy_q - 1)):
                            if 1 <= nx < w - 1 and 1 <= ny < h - 1:
                                nidx = ny * w + nx
                                if fg_map[ny][nx] and not visitados[nidx]:
                                    visitados[nidx] = True
                                    queue.append((nx, ny))
                    componentes.append(comp)

        evento: dict | None = None

        if not componentes:
            maior_comp: list[tuple[int, int]] = []
            ativos_fg = 0
        else:
            maior_comp = max(componentes, key=len)
            ativos_fg = len(maior_comp)

        if ativos_fg < self.min_pixels:
            modo_fim = "inativo"
            # Sem mão visivel
            if self._arrastando:
                modo_fim = self._modo_press
                evento = {
                    "tipo": "grab_fim",
                    "modo": self._modo_press,
                    "x": self._ultima_pos_arrasto[0],
                    "y": self._ultima_pos_arrasto[1],
                }
            elif (
                self._pressionado
                and (t - self._press_inicio) >= 0.04
                and (t - self._press_inicio) < self.long_press_s
                and not self._long_press_disparado
                and not self._arrastando
            ):
                modo_fim = self._modo_press
                evento = {
                    "tipo": "tap",
                    "modo": self._modo_press,
                    "x": self._press_pos[0],
                    "y": self._press_pos[1],
                    "duracao_s": round(t - self._press_inicio, 3),
                }
                self._click_cooldown_ate = t + self.click_cooldown_s
            elif self._pressionado and (self._pose_press == "punho" or self._modo_press in ("grab", "distance_grab")):
                modo_fim = self._modo_press
                evento = {
                    "tipo": "grab_fim",
                    "modo": self._modo_press,
                    "x": self._press_pos[0],
                    "y": self._press_pos[1],
                }

            self._pressionado = False
            self._arrastando = False
            self._locomocao_ativa = False
            self._pose_atual = "nenhuma"
            self._punho_baixo_inicio = None

            # Adaptação gradual de todo o fundo
            alpha = min(0.12, 0.8 * dt)
            for i in range(len(self._fundo_f)):
                self._fundo_f[i] += alpha * (quadro[i] - self._fundo_f[i])

            self._estado_interacao = self._estado_invisivel(t, evento=evento, gesto=direcao_swipe, modo=modo_fim)
            return self._estado_interacao

        # Usa apenas os pixels da maior componente
        fg_comp_map = [[False] * w for _ in range(h)]
        min_x, max_x = w, -1
        min_y, max_y = h, -1
        soma_x = 0.0
        soma_y = 0.0
        soma_contraste = 0.0

        for x, y in maior_comp:
            fg_comp_map[y][x] = True
            if x < min_x:
                min_x = x
            if x > max_x:
                max_x = x
            if y < min_y:
                min_y = y
            if y > max_y:
                max_y = y
            soma_x += x
            soma_y += y
            soma_contraste += abs(quadro[y * w + x] - self._fundo_f[y * w + x])

        # Adaptação gradual (EMA) de fundo com mão presente
        alpha_bg = min(0.08, 0.5 * dt)
        alpha_fg = min(0.008, 0.03 * dt)
        bx0 = min_x - 2
        bx1 = max_x + 2
        by0 = min_y - 2
        by1 = max_y + 2
        for y in range(h):
            base = y * w
            y_in = (by0 <= y <= by1)
            for x in range(w):
                idx = base + x
                alpha = alpha_fg if (y_in and bx0 <= x <= bx1) else alpha_bg
                self._fundo_f[idx] += alpha * (quadro[idx] - self._fundo_f[idx])

        # 2. Geometria, Pose, Profundidade Z e Touch Limiting
        pose, pinch_forca, mao = self._classificar_pose(fg_comp_map, min_x, min_y, max_x, max_y, ativos_fg)

        cx_bruto = (soma_x / ativos_fg) / max(1, w - 1)
        cy_bruto = (soma_y / ativos_fg) / max(1, h - 1)
        cx = round(1.0 - cx_bruto if self.inverter else cx_bruto, 4)
        cy = round(cy_bruto, 4)

        origem_x = round(0.5 + (cx - 0.5) * 0.65, 3)
        origem_y = 0.98

        contraste_medio = soma_contraste / ativos_fg
        z_area = min(1.0, ativos_fg / (130.0 if pose == "apontar" else 260.0))
        z_contraste = max(0.0, min(1.0, (contraste_medio - 105.0) / 110.0))
        z_bruto = round(min(1.0, max(z_area, 0.45 * z_area + 0.55 * z_contraste)), 3)

        z_limitado = round(min(z_bruto, self.limiar_poke), 3)
        z_excesso = round(max(0.0, z_bruto - self.limiar_poke), 3)
        tocado = bool(z_bruto >= self.limiar_poke)

        # 3. Gestos dinamicos extras (vertical e aceno)
        self._traj_interacao.append((t, cx, cy))
        corte_traj = t - max(self.janela_s, 0.90)
        while self._traj_interacao and self._traj_interacao[0][0] < corte_traj:
            self._traj_interacao.popleft()

        gesto_dinamico: str | None = direcao_swipe
        pode_dinamico = (
            t >= self._gesto_dinamico_cooldown_ate
            and not self._pressionado
            and not self._arrastando
            and not self._locomocao_ativa
        )
        if pode_dinamico:
            if gesto_dinamico is None and len(self._traj_interacao) >= 3:
                pts_janela = [p for p in self._traj_interacao if p[0] >= t - self.janela_s]
                if len(pts_janela) >= 3:
                    dy = pts_janela[-1][2] - pts_janela[0][2]
                    dx = pts_janela[-1][1] - pts_janela[0][1]
                    if abs(dy) >= 0.24 and abs(dy) > abs(dx) * 1.3:
                        gesto_dinamico = "cima" if dy < 0 else "baixo"

            if gesto_dinamico is None and len(self._traj_interacao) >= 4:
                # Aceno (duas inversoes horizontais com amplitude >= 0.14)
                reversoes = 0
                pts_x = [p[1] for p in self._traj_interacao]
                diffs = [pts_x[i] - pts_x[i - 1] for i in range(1, len(pts_x)) if abs(pts_x[i] - pts_x[i - 1]) >= 0.02]
                for i in range(1, len(diffs)):
                    if (diffs[i] > 0 and diffs[i - 1] < 0) or (diffs[i] < 0 and diffs[i - 1] > 0):
                        if max(pts_x) - min(pts_x) >= 0.14:
                            reversoes += 1
                if reversoes >= 2:
                    gesto_dinamico = "aceno"

            if gesto_dinamico in ("cima", "baixo", "aceno"):
                self._gesto_dinamico_cooldown_ate = t + 0.65
                self._traj_interacao.clear()

        # 4. Pose gating (joinha)
        if pose == "joinha" and 0.10 <= cx <= 0.90 and 0.10 <= cy <= 0.90:
            if self._pose_atual != "joinha":
                self._pose_atual = "joinha"
                self._pose_inicio = t
                self._pose_evento_disparado = False
            else:
                if not self._pose_evento_disparado and (t - self._pose_inicio) >= self.pose_gate_s:
                    self._pose_evento_disparado = True
                    evento = {"tipo": "pose", "pose": "joinha", "mao": mao, "x": cx, "y": cy}
        else:
            self._pose_atual = "nenhuma"
            self._pose_evento_disparado = False

        # 5. Locomocao
        if pose == "aberta":
            self._locomocao_ativa = False
            self._punho_baixo_inicio = None
        elif pose == "punho" and cy >= 0.78:
            if self._punho_baixo_inicio is None:
                self._punho_baixo_inicio = t
            elif (t - self._punho_baixo_inicio) >= self.locomocao_gate_s:
                if not self._locomocao_ativa:
                    self._locomocao_ativa = True
                    self._loc_ancora_x = cx
                    self._loc_cooldown_ate = t
        else:
            self._punho_baixo_inicio = None

        progresso_longo = 0.0

        if self._locomocao_ativa:
            modo = "locomocao"
            if self._pressionado or self._arrastando:
                evento = {
                    "tipo": "grab_fim",
                    "modo": self._modo_press,
                    "x": cx,
                    "y": cy,
                    "cancelado": True,
                }
            self._pressionado = False
            self._arrastando = False
            if self.estilo_locomocao == "snap":
                dx_loc = cx - self._loc_ancora_x
                if abs(dx_loc) >= 0.18 and t >= self._loc_cooldown_ate:
                    evento = {
                        "tipo": "locomocao",
                        "estilo": "snap",
                        "direcao": "esquerda" if dx_loc < 0 else "direita",
                        "delta_pagina": 1 if dx_loc < 0 else -1,
                    }
                    self._loc_ancora_x = cx
                    self._loc_cooldown_ate = t + 0.40
            else:
                dx_loc = round(cx - self._loc_ancora_x, 4)
                if abs(dx_loc) >= 0.01:
                    evento = {
                        "tipo": "locomocao",
                        "estilo": "continuo",
                        "delta_x": dx_loc,
                        "x": cx,
                    }
                    self._loc_ancora_x = cx

        else:
            # 6. Modos Ray, Poke, Grab, Distance Grab
            if z_bruto >= self.limiar_poke:
                if pose == "apontar":
                    modo = "poke"
                elif pose in ("pinca", "punho"):
                    modo = "grab"
                else:
                    modo = "ray"
            else:
                if pose == "punho" or (pose == "pinca" and self._arrastando):
                    modo = "distance_grab"
                else:
                    modo = "ray"

            # 7. Selecao, Tap, Long Press, Drag/Scroll e Cooldown
            # Na zona inferior (cy >= 0.78), punho aguarda o gate de locomocao sem disparar grab_inicio
            em_gate_locomocao = (pose == "punho" and cy >= 0.78 and not self._pressionado)
            acionado = not em_gate_locomocao and (
                (modo == "poke" and tocado)
                or (modo in ("ray", "distance_grab", "grab") and pose in ("pinca", "punho"))
            )

            if not self._pressionado and acionado:
                if t < self._click_cooldown_ate:
                    # Cooldown ativo, ignora inicio de clique
                    pass
                else:
                    self._pressionado = True
                    self._press_inicio = t
                    self._press_pos = (cx, cy)
                    self._ultima_pos_arrasto = (cx, cy)
                    self._modo_press = modo
                    self._pose_press = pose
                    self._long_press_disparado = False
                    self._arrastando = False
                    if pose == "punho" or modo in ("grab", "distance_grab"):
                        gesto_grab = "palm_grab" if pose == "punho" else "pinch"
                        evento = {
                            "tipo": "grab_inicio",
                            "modo": modo,
                            "metodo": self.metodo_distance_grab,
                            "gesto_grab": gesto_grab,
                            "x": cx,
                            "y": cy,
                        }

            elif self._pressionado and acionado:
                duracao = t - self._press_inicio
                dx_total = round(cx - self._press_pos[0], 4)
                dy_total = round(cy - self._press_pos[1], 4)
                dist = (dx_total * dx_total + dy_total * dy_total) ** 0.5
                if (self._arrastando or dist >= 0.06) and not self._long_press_disparado:
                    self._arrastando = True
                    dx = round(cx - self._ultima_pos_arrasto[0], 4)
                    dy = round(cy - self._ultima_pos_arrasto[1], 4)
                    self._ultima_pos_arrasto = (cx, cy)
                    if abs(dx) >= 0.001 or abs(dy) >= 0.001:
                        if self._modo_press == "poke":
                            evento = {
                                "tipo": "poke_scroll",
                                "modo": "poke",
                                "dx": dx,
                                "dy": dy,
                                "dx_total": dx_total,
                                "dy_total": dy_total,
                                "x": cx,
                                "y": cy,
                            }
                        else:
                            modo_atual = "grab" if tocado else "distance_grab"
                            gesto_grab = "palm_grab" if (self._pose_press == "punho" or pose == "punho") else "pinch"
                            evento = {
                                "tipo": "grab_mover",
                                "modo": modo_atual,
                                "metodo": self.metodo_distance_grab,
                                "gesto_grab": gesto_grab,
                                "dx": dx,
                                "dy": dy,
                                "dx_total": dx_total,
                                "dy_total": dy_total,
                                "x": cx,
                                "y": cy,
                            }
                elif not self._arrastando:
                    # Magnetismo de selecao (First/Best Hover)
                    cx, cy = self._press_pos
                    progresso_longo = min(1.0, round(duracao / max(0.05, self.long_press_s), 3))
                    if duracao >= self.long_press_s and not self._long_press_disparado:
                        self._long_press_disparado = True
                        self._click_cooldown_ate = t + self.click_cooldown_s
                        evento = {
                            "tipo": "long_press",
                            "modo": self._modo_press,
                            "x": self._press_pos[0],
                            "y": self._press_pos[1],
                            "duracao_s": round(duracao, 3),
                        }

            elif self._pressionado and not acionado:
                duracao = t - self._press_inicio
                self._pressionado = False
                if self._arrastando:
                    self._arrastando = False
                    evento = {
                        "tipo": "grab_fim",
                        "modo": self._modo_press,
                        "x": cx,
                        "y": cy,
                    }
                elif not self._long_press_disparado and duracao < self.long_press_s:
                    self._click_cooldown_ate = t + self.click_cooldown_s
                    evento = {
                        "tipo": "tap",
                        "modo": self._modo_press,
                        "x": self._press_pos[0],
                        "y": self._press_pos[1],
                        "duracao_s": round(duracao, 3),
                    }
                self._arrastando = False

        self._estado_interacao = {
            "visivel": True,
            "modo": modo,
            "pose": pose,
            "mao": mao,
            "x": cx,
            "y": cy,
            "origem_x": origem_x,
            "origem_y": origem_y,
            "z": z_bruto,
            "z_limitado": z_limitado,
            "z_excesso": z_excesso,
            "tocado": tocado,
            "pinch_forca": pinch_forca,
            "pressionado": self._pressionado,
            "arrastando": self._arrastando,
            "progresso_longo": progresso_longo,
            "cooldown_ativo": bool(t < self._click_cooldown_ate),
            "locomocao_ativa": bool(self._locomocao_ativa),
            "estilo_locomocao": self.estilo_locomocao,
            "metodo_distance_grab": self.metodo_distance_grab,
            "gesto": gesto_dinamico,
            "evento": evento,
        }
        return self._estado_interacao

    def processar(self, quadro: bytes, agora: float | None = None) -> str | None:
        esperado = self.largura * self.altura
        if not quadro or len(quadro) != esperado:
            return None

        t = time.monotonic() if agora is None else float(agora)
        bloqueado_antes = self._pressionado or self._arrastando or self._locomocao_ativa
        self._atualizar_interacao(quadro, t, None)
        bloqueado = (
            bloqueado_antes
            or self._pressionado
            or self._arrastando
            or self._locomocao_ativa
        )

        if bloqueado:
            self._anterior = quadro
            self._traj.clear()
            return None

        direcao_swipe = self._processar_swipe(quadro, t)
        if direcao_swipe in ("esquerda", "direita"):
            self._estado_interacao["gesto"] = direcao_swipe
        return direcao_swipe

    def processar_interacao(self, quadro: bytes, agora: float | None = None) -> dict:
        self.processar(quadro, agora=agora)
        return self.estado_interacao()


def _versao_scrcpy(exe: str) -> str:
    m = re.search(r"v(\d+\.\d+(?:\.\d+)?)", str(exe))
    return m.group(1) if m else "5.0.1"


def _porta_livre() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _filtro_vf(giro: int, espelhar: bool) -> str:
    partes: list[str] = []
    if giro in _FILTROS_GIRO:
        partes.append(_FILTROS_GIRO[giro])
    if espelhar:
        partes.append("hflip")
    partes.append(f"scale={LARGURA}:{ALTURA}")
    return ",".join(partes)


def _filtro_vf_mp(giro: int, espelhar: bool) -> tuple[str, int, int]:
    partes: list[str] = []
    if giro in _FILTROS_GIRO:
        partes.append(_FILTROS_GIRO[giro])
    if espelhar:
        partes.append("hflip")
    if giro in (90, 270):
        w, h = 360, 640
    else:
        w, h = 640, 360
    partes.append(f"scale={w}:{h}")
    return ",".join(partes), w, h


class ControladorGestos:
    """Gerencia o stream da camera frontal do S10+ e publica interacoes detectadas."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.ativo: bool = False
        self.estado: str = "parado"
        self.erro: str = ""
        self.seq: int = 0
        self.ultimo_gesto: str = ""
        self.ultimo_ts: float = 0.0

        self.quadro_seq: int = 0
        self.evento_seq: int = 0
        self.ultimo_evento: dict | None = None
        self._eventos: deque[dict] = deque(maxlen=64)
        self.gesto_dinamico_seq: int = 0
        self.ultimo_gesto_dinamico: str = ""
        self.destino: str = "painel"
        self._arq_config: Path | None = None
        self._inverter_manual: bool = False
        self.detector = DetectorGestos()
        self.rastreador = RastreadorMaos(estilo="arminha")
        self.controle_tv = ControleTV()
        self.controle_apontar = ControleApontar()
        self.estilo_cursor: str = "apontar"
        self._usando_mp: bool = False
        self._era_visivel: bool = False
        self._t_quadro_ant: float | None = None
        self._intervalos: deque[float] = deque(maxlen=60)
        self._ms_mao_media: float = 0.0

        self._cfg: dict | None = None
        self._parar = threading.Event()
        self._thread: threading.Thread | None = None
        self._proc_srv: subprocess.Popen | None = None
        self._proc_ff: subprocess.Popen | None = None
        self._porta_ativa: int | None = None
        self._adb_ativo: str = "adb"
        self._serial_ativo: str = ""
        self._adb_dx_acum: float = 0.0
        self._adb_dy_acum: float = 0.0
        self._adb_ultimo_x: float = 0.5
        self._adb_ultimo_y: float = 0.5
        self._ultimo_adb_arrasto_ts: float = -1.0
        self._adb_grab_ativo: bool = False
        self._adb_move_pendente: bool = False
        self._fila_adb: queue.Queue = queue.Queue()
        self._thread_adb: threading.Thread | None = None

    def _registrar_evento(self, ev: dict) -> dict:
        self.evento_seq += 1
        ev_completo = {**ev, "seq": self.evento_seq, "ts": time.time()}
        self._eventos.append(ev_completo)
        self.ultimo_evento = dict(ev)
        return ev_completo

    def eventos_desde(self, ultimo_seq: int) -> list[dict]:
        with self._lock:
            return [dict(e) for e in self._eventos if e.get("seq", 0) > ultimo_seq]

    def definir_arquivo_config(self, arq: Path | str) -> None:
        with self._lock:
            self._arq_config = Path(arq)
            if self._arq_config.exists():
                try:
                    with open(self._arq_config, "r", encoding="utf-8") as f:
                        dados = json.load(f)
                    if isinstance(dados, dict):
                        self.configurar(dados, salvar=False)
                except Exception as e:
                    log.warning("falha ao carregar gestos_config: %s", e)

    def _garantir_worker_adb(self) -> None:
        if self._thread_adb is not None and self._thread_adb.is_alive():
            return

        def _worker() -> None:
            while True:
                tarefa = self._fila_adb.get()
                try:
                    if tarefa is None:
                        break
                    fn, args, kwargs = tarefa
                    fn(*args, **kwargs)
                except Exception as ex:
                    log.warning("falha ao despachar evento para android: %s", ex)
                finally:
                    self._fila_adb.task_done()

        self._thread_adb = threading.Thread(target=_worker, daemon=True, name="despacho_android")
        self._thread_adb.start()

    def _enfileirar_adb(self, fn, *args, **kwargs) -> None:
        self._garantir_worker_adb()
        # Coalesce MOVEs pendentes na fila para nunca acumular atraso no Wi-Fi ADB
        if len(args) >= 2 and args[1] == "MOVE":
            with self._fila_adb.mutex:
                q = self._fila_adb.queue
                if q and q[-1] is not None:
                    ult_fn, ult_args, _ = q[-1]
                    if ult_fn == fn and len(ult_args) >= 2 and ult_args[1] == "MOVE":
                        q[-1] = (fn, args, kwargs)
                        return
        self._fila_adb.put((fn, args, kwargs))

    def _limpar_estado_adb(self) -> None:
        self._adb_dx_acum = 0.0
        self._adb_dy_acum = 0.0
        self._adb_move_pendente = False
        if self._adb_grab_ativo:
            self._adb_grab_ativo = False
            if self._cfg:
                from . import celular_adb
                self._enfileirar_adb(
                    celular_adb.motionevent_android,
                    self._cfg,
                    "UP",
                    self._adb_ultimo_x,
                    self._adb_ultimo_y,
                )

    def _flush_adb_arrasto(self, x: float | None = None, y: float | None = None, agora: float | None = None) -> None:
        cfg = self._cfg
        if not cfg:
            return
        dx_env = self._adb_dx_acum
        dy_env = self._adb_dy_acum
        if abs(dx_env) < 0.001 and abs(dy_env) < 0.001:
            return
        self._adb_dx_acum = 0.0
        self._adb_dy_acum = 0.0
        if agora is not None:
            self._ultimo_adb_arrasto_ts = float(agora)
        else:
            self._ultimo_adb_arrasto_ts = time.monotonic()
        xf = self._adb_ultimo_x if x is None else float(x)
        yf = self._adb_ultimo_y if y is None else float(y)
        from . import celular_adb
        self._enfileirar_adb(celular_adb.arrastar_android, cfg, xf - dx_env, yf - dy_env, xf, yf, duracao_ms=220)

    def _despachar_android(self, item: dict | str, agora: float | None = None) -> None:
        cfg = self._cfg
        if not cfg:
            return
        from . import celular_adb
        t_now = time.monotonic() if agora is None else float(agora)

        if isinstance(item, str):
            self._flush_adb_arrasto(agora=t_now)
            if self._adb_grab_ativo:
                self._limpar_estado_adb()
            if item == "esquerda":
                self._enfileirar_adb(celular_adb.arrastar_android, cfg, 0.75, 0.5, 0.25, 0.5, duracao_ms=220)
            elif item == "direita":
                self._enfileirar_adb(celular_adb.arrastar_android, cfg, 0.25, 0.5, 0.75, 0.5, duracao_ms=220)
            return

        if not isinstance(item, dict) or item.get("simulado"):
            return

        tipo = item.get("tipo")
        if tipo == "grab_inicio":
            self._flush_adb_arrasto(agora=t_now)
            if self._adb_grab_ativo:
                self._limpar_estado_adb()
            self._adb_ultimo_x = float(item.get("x", 0.5))
            self._adb_ultimo_y = float(item.get("y", 0.5))
            self._adb_grab_ativo = True
            self._adb_move_pendente = False
            self._ultimo_adb_arrasto_ts = t_now
            self._enfileirar_adb(celular_adb.motionevent_android, cfg, "DOWN", self._adb_ultimo_x, self._adb_ultimo_y)
            return

        if tipo == "grab_mover":
            x_atual = float(item.get("x", self._adb_ultimo_x))
            y_atual = float(item.get("y", self._adb_ultimo_y))
            dx_step = float(item.get("dx", 0.0))
            dy_step = float(item.get("dy", 0.0))
            if not self._adb_grab_ativo:
                x0 = x_atual - dx_step
                y0 = y_atual - dy_step
                self._adb_grab_ativo = True
                self._enfileirar_adb(celular_adb.motionevent_android, cfg, "DOWN", x0, y0)
            self._adb_ultimo_x = x_atual
            self._adb_ultimo_y = y_atual
            self._adb_move_pendente = True
            if self._ultimo_adb_arrasto_ts >= 0.0 and (t_now - self._ultimo_adb_arrasto_ts) < 0.35:
                return
            self._ultimo_adb_arrasto_ts = t_now
            self._adb_move_pendente = False
            self._enfileirar_adb(celular_adb.motionevent_android, cfg, "MOVE", x_atual, y_atual)
            return

        if tipo == "grab_fim":
            x_fim = float(item.get("x", self._adb_ultimo_x))
            y_fim = float(item.get("y", self._adb_ultimo_y))
            if self._adb_grab_ativo:
                if self._adb_move_pendente or abs(x_fim - self._adb_ultimo_x) >= 0.001 or abs(y_fim - self._adb_ultimo_y) >= 0.001:
                    self._enfileirar_adb(celular_adb.motionevent_android, cfg, "MOVE", x_fim, y_fim)
                self._enfileirar_adb(celular_adb.motionevent_android, cfg, "UP", x_fim, y_fim)
                self._adb_grab_ativo = False
                self._adb_move_pendente = False
                self._ultimo_adb_arrasto_ts = t_now
            else:
                self._flush_adb_arrasto(x=x_fim, y=y_fim, agora=t_now)
            return

        if tipo == "poke_scroll" or (tipo == "locomocao" and item.get("estilo") == "continuo"):
            if self._adb_grab_ativo:
                self._limpar_estado_adb()
            dx_step = float(item.get("delta_x", 0.0)) if tipo == "locomocao" else float(item.get("dx", 0.0))
            dy_step = 0.0 if tipo == "locomocao" else float(item.get("dy", 0.0))
            self._adb_dx_acum += dx_step
            self._adb_dy_acum += dy_step
            self._adb_ultimo_x = float(item.get("x", self._adb_ultimo_x))
            self._adb_ultimo_y = 0.5 if tipo == "locomocao" else float(item.get("y", self._adb_ultimo_y))
            if self._ultimo_adb_arrasto_ts >= 0.0 and (t_now - self._ultimo_adb_arrasto_ts) < 0.35:
                return
            self._flush_adb_arrasto(x=self._adb_ultimo_x, y=self._adb_ultimo_y, agora=t_now)
            return

        self._flush_adb_arrasto(agora=t_now)
        if tipo in ("tap", "long_press"):
            x_pt = float(item.get("x", self._adb_ultimo_x))
            y_pt = float(item.get("y", self._adb_ultimo_y))
            if self._adb_grab_ativo:
                # DOWN ja foi enviado em grab_inicio; mandar UP conclui o tap/long_press sem deixar dedo preso
                self._adb_grab_ativo = False
                self._adb_move_pendente = False
                self._enfileirar_adb(celular_adb.motionevent_android, cfg, "UP", x_pt, y_pt)
            else:
                self._enfileirar_adb(celular_adb.toque_android, cfg, x_pt, y_pt, longo=(tipo == "long_press"))
        elif tipo == "locomocao" and item.get("estilo") == "snap":
            if self._adb_grab_ativo:
                self._limpar_estado_adb()
            dp = int(item.get("delta_pagina", 1))
            if dp > 0:
                self._enfileirar_adb(celular_adb.arrastar_android, cfg, 0.78, 0.5, 0.22, 0.5, duracao_ms=220)
            else:
                self._enfileirar_adb(celular_adb.arrastar_android, cfg, 0.22, 0.5, 0.78, 0.5, duracao_ms=220)
        elif tipo == "gesto":
            if self._adb_grab_ativo:
                self._limpar_estado_adb()
            g = item.get("gesto")
            if g == "cima":
                self._enfileirar_adb(celular_adb.arrastar_android, cfg, 0.5, 0.72, 0.5, 0.28, duracao_ms=220)
            elif g == "baixo":
                self._enfileirar_adb(celular_adb.arrastar_android, cfg, 0.5, 0.28, 0.5, 0.72, duracao_ms=220)

    def info(self, eventos_desde_seq: int | None = None) -> dict:
        with self._lock:
            eventos_ret = (
                self.eventos_desde(eventos_desde_seq)
                if eventos_desde_seq is not None
                else [dict(e) for e in list(self._eventos)[-16:]]
            )
            if self._usando_mp:
                if self.estilo_cursor == "apontar":
                    estado_mao = self.controle_apontar.estado_interacao()
                elif self.estilo_cursor == "tv":
                    estado_mao = self.controle_tv.estado_interacao()
                else:
                    estado_mao = self.rastreador.estado_interacao()
            else:
                if self.estilo_cursor == "apontar":
                    estado_mao = self.controle_apontar.estado_interacao()
                elif self.estilo_cursor == "tv":
                    estado_mao = self.controle_tv.estado_interacao()
                else:
                    estado_mao = self.detector.estado_interacao()
            return {
                "estilo_cursor": self.estilo_cursor,
                "ativo": self.ativo,
                "estado": self.estado,
                "motor": "mediapipe" if self._usando_mp else "simples",
                "erro": self.erro,
                "seq": self.seq,
                "ultimo": {
                    "direcao": self.ultimo_gesto,
                    "ts": self.ultimo_ts,
                },
                "quadro_seq": self.quadro_seq,
                "evento_seq": self.evento_seq,
                "mao": estado_mao,
                "evento": self.ultimo_evento,
                "config": self.obter_config(),
                "gesto_dinamico_seq": self.gesto_dinamico_seq,
                "ultimo_gesto_dinamico": self.ultimo_gesto_dinamico,
                "eventos": eventos_ret,
                "desempenho": {
                    "fps": round(len(self._intervalos) / max(1e-3, sum(self._intervalos)), 1) if self._intervalos else 0.0,
                    "ms_intervalo_max": round(max(self._intervalos) * 1000.0) if self._intervalos else 0,
                    "quadros_colados": sum(1 for d in self._intervalos if d < 0.008),
                    "pausas_100ms": sum(1 for d in self._intervalos if d > 0.1),
                    "ms_mao": round(self._ms_mao_media, 1),
                },
            }

    def obter_config(self) -> dict:
        with self._lock:
            return {
                "metodo_distance_grab": self.detector.metodo_distance_grab,
                "estilo_locomocao": self.detector.estilo_locomocao,
                "mao_preferida": self.detector.mao_preferida,
                "som_feedback": self.detector.som_feedback,
                "inverter": self.detector.inverter,
                "long_press_s": self.detector.long_press_s,
                "click_cooldown_s": self.detector.click_cooldown_s,
                "limiar_poke": self.detector.limiar_poke,
                "destino": self.destino,
                "estilo_cursor": self.estilo_cursor,
            }

    def configurar(self, opcoes: dict, salvar: bool = True) -> dict:
        if not isinstance(opcoes, dict):
            return {"ok": False, "erro": "opcoes invalidas"}
        with self._lock:
            if "destino" in opcoes:
                d = str(opcoes["destino"])
                if d in DESTINOS_CONTROLE:
                    if self.destino == "android" and d != "android":
                        self._limpar_estado_adb()
                    self.destino = d
            if "metodo_distance_grab" in opcoes:
                m = str(opcoes["metodo_distance_grab"])
                if m in METODOS_DISTANCE_GRAB:
                    self.detector.metodo_distance_grab = m
                    self.rastreador.metodo_distance_grab = m
            if "estilo_locomocao" in opcoes:
                e = str(opcoes["estilo_locomocao"])
                if e in ESTILOS_LOCOMOCAO:
                    self.detector.estilo_locomocao = e
            if "mao_preferida" in opcoes:
                mp = str(opcoes["mao_preferida"])
                if mp in ("auto", "direita", "esquerda"):
                    self.detector.mao_preferida = mp
                    self.rastreador.mao_preferida = mp
            if "som_feedback" in opcoes:
                self.detector.som_feedback = bool(opcoes["som_feedback"])
            if "inverter" in opcoes:
                inv = bool(opcoes["inverter"])
                self.detector.inverter = inv
                self.controle_tv.inverter = inv
                self.controle_apontar.inverter = inv
                self._inverter_manual = True
            if "long_press_s" in opcoes:
                try:
                    lp = float(opcoes["long_press_s"])
                    if 0.2 <= lp <= 2.0:
                        self.detector.long_press_s = lp
                        self.rastreador.long_press_s = lp
                except (ValueError, TypeError):
                    pass
            if "click_cooldown_s" in opcoes:
                try:
                    cc = float(opcoes["click_cooldown_s"])
                    if 0.05 <= cc <= 1.0:
                        self.detector.click_cooldown_s = cc
                        self.rastreador.click_cooldown_s = cc
                except (ValueError, TypeError):
                    pass
            if "estilo_cursor" in opcoes:
                ec = str(opcoes["estilo_cursor"])
                if ec in ("tv", "apontar", "palma", "arminha"):
                    if ec != self.estilo_cursor:
                        self.estilo_cursor = ec
                        self.controle_tv.reset()
                        self.controle_apontar.reset()
                        if ec in ("palma", "arminha"):
                            self.rastreador.estilo = ec
                            self.rastreador.reset()
                    elif ec in ("palma", "arminha") and ec != self.rastreador.estilo:
                        self.rastreador.estilo = ec
                        self.rastreador.reset()
            if "limiar_poke" in opcoes:
                try:
                    lpz = float(opcoes["limiar_poke"])
                    if 0.5 <= lpz <= 0.95:
                        self.detector.limiar_poke = lpz
                except (ValueError, TypeError):
                    pass
            if salvar and self._arq_config:
                try:
                    self._arq_config.parent.mkdir(parents=True, exist_ok=True)
                    with open(self._arq_config, "w", encoding="utf-8") as f:
                        json.dump(self.obter_config(), f, indent=2)
                except Exception as e:
                    log.warning("falha ao salvar gestos_config: %s", e)
            return {"ok": True, "config": self.obter_config()}

    _CAMPOS_MAO_SIM = frozenset({
        "visivel", "modo", "pose", "mao", "x", "y", "origem_x", "origem_y",
        "z", "z_limitado", "z_excesso", "tocado", "pinch_forca", "pressionado",
        "arrastando", "progresso_longo", "cooldown_ativo", "locomocao_ativa",
        "estilo_locomocao", "metodo_distance_grab", "gesto", "calibracao",
        "apontando", "progresso_passo", "progresso_fechar",
    })

    def simular(self, dados: dict) -> dict:
        if not isinstance(dados, dict):
            return {"ok": False, "erro": "dados invalidos"}
        with self._lock:
            self.quadro_seq += 1
            if isinstance(dados.get("evento"), dict):
                self._registrar_evento(dict(dados["evento"]))
            if dados.get("direcao"):
                self.ultimo_gesto = str(dados["direcao"])
                self.ultimo_ts = time.time()
                self.seq += 1
            if dados.get("gesto_tv"):
                gtv = str(dados["gesto_tv"])
                if gtv in ("esquerda", "direita", "cima", "baixo", "fechar"):
                    self.seq += 1
                    self.ultimo_gesto = gtv
                    self.ultimo_ts = time.time()
                    # Tipo proprio: o hands.js trata "gesto" (cima/baixo rolam a tela); quem usa
                    # os gestos de TV e o app.js, pelo seq/ultimo.direcao.
                    self._registrar_evento({
                        "tipo": "gesto_tv",
                        "gesto": gtv,
                        "x": float(dados.get("x", 0.5)),
                        "y": float(dados.get("y", 0.5)),
                        "simulado": True,
                    })
            if isinstance(dados.get("mao"), dict):
                mao_filtrada = {k: v for k, v in dados["mao"].items() if k in self._CAMPOS_MAO_SIM}
                self.detector._estado_interacao.update(mao_filtrada)
                self.rastreador._estado_interacao.update(mao_filtrada)
                self.controle_tv._estado_interacao.update(mao_filtrada)
                self.controle_apontar._estado_interacao.update(mao_filtrada)
                g = mao_filtrada.get("gesto")
                if g in ("cima", "baixo", "aceno"):
                    self.gesto_dinamico_seq += 1
                    self.ultimo_gesto_dinamico = g
                    self._registrar_evento({
                        "tipo": "gesto",
                        "gesto": g,
                        "x": mao_filtrada.get("x", 0.5),
                        "y": mao_filtrada.get("y", 0.5),
                        "simulado": True,
                    })
            resp = {"ok": True, **self.info()}
            if not self.ativo:
                self.detector._estado_interacao["pressionado"] = False
                self.detector._estado_interacao["arrastando"] = False
                self.rastreador._estado_interacao["pressionado"] = False
                self.rastreador._estado_interacao["arrastando"] = False
                self.controle_tv._estado_interacao["pressionado"] = False
                self.controle_tv._estado_interacao["arrastando"] = False
                self.controle_apontar._estado_interacao["pressionado"] = False
                self.controle_apontar._estado_interacao["arrastando"] = False
            return resp

    def definir_locomocao(self, ativo: bool) -> None:
        with self._lock:
            if ativo and self._adb_grab_ativo:
                self._limpar_estado_adb()
            self.detector.definir_locomocao(ativo)

    def iniciar(self, cfg: dict) -> dict:
        if sentidos.PRIVACIDADE.get("cego"):
            return {**self.info(), "ok": False, "erro": "cego ligado"}
        with self._lock:
            if self.ativo and self.estado in ("conectando", "ativo"):
                return {"ok": True, **self.info()}
            self._cfg = cfg
            self.ativo = True
            self.estado = "conectando"
            self.erro = ""
            self._parar.clear()
            t = threading.Thread(target=self._loop_protegido, args=(cfg,), daemon=True, name="gestos")
            self._thread = t
            t.start()
        return {"ok": True, **self.info()}

    def _matar_processos(self) -> None:
        for attr in ("_proc_ff", "_proc_srv"):
            p = getattr(self, attr, None)
            if p is not None:
                try:
                    if p.poll() is None:
                        p.kill()
                except Exception:
                    pass
                setattr(self, attr, None)
        porta = self._porta_ativa
        if porta is not None and self._serial_ativo:
            self._porta_ativa = None
            try:
                subprocess.run(
                    [self._adb_ativo, "-s", self._serial_ativo, "forward", "--remove", f"tcp:{porta}"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=5,
                    creationflags=sentidos.SEM_JANELA,
                )
            except Exception:
                pass

    def parar(self) -> dict:
        self._parar.set()
        with self._lock:
            self.ativo = False
            self.estado = "parado"
            self.erro = ""
            self._limpar_estado_adb()
        self._matar_processos()
        return {"ok": True, **self.info()}

    @contextlib.contextmanager
    def pausar_para_foto(self):
        with self._lock:
            estava_ativo = self.ativo
            cfg = self._cfg
            thread = self._thread
            if estava_ativo:
                self.estado = "pausado"
        if not estava_ativo:
            yield
            return
        self._parar.set()
        self._matar_processos()
        if thread and thread.is_alive():
            thread.join(timeout=3.0)
        try:
            yield
        finally:
            if cfg is not None and not sentidos.PRIVACIDADE.get("cego"):
                with self._lock:
                    if self.ativo:
                        self.estado = "conectando"
                        self._parar.clear()
                        t = threading.Thread(target=self._loop_protegido, args=(cfg,), daemon=True, name="gestos")
                        self._thread = t
                        t.start()

    def _loop_protegido(self, cfg: dict) -> None:
        try:
            self._loop(cfg)
        except Exception as e:
            log.warning("loop de gestos falhou: %s", e)
            with self._lock:
                if self.ativo:
                    self.estado = "erro"
                    self.erro = str(e)[:120]
                    self.ativo = False
        finally:
            self._matar_processos()

    def _dormir_interrompivel(self, seg: float) -> bool:
        fim = time.monotonic() + seg
        while time.monotonic() < fim:
            if self._parar.is_set() or sentidos.PRIVACIDADE.get("cego"):
                return False
            time.sleep(0.1)
        return not (self._parar.is_set() or sentidos.PRIVACIDADE.get("cego"))

    def _loop(self, cfg: dict) -> None:
        exe = sentidos._scrcpy(cfg)
        serial = sentidos._serial(cfg)
        if not exe or not serial:
            with self._lock:
                self.ativo = False
                self.estado = "erro"
                self.erro = "scrcpy ou celular nao configurado"
            return

        srv_jar = Path(exe).parent / "scrcpy-server"
        if not srv_jar.exists():
            with self._lock:
                self.ativo = False
                self.estado = "erro"
                self.erro = "scrcpy-server nao encontrado"
            return

        adb = (cfg.get("caminhos") or {}).get("adb") or "adb"
        versao = _versao_scrcpy(exe)
        gcfg = cfg.get("gestos") or {}
        espelhar = bool(gcfg.get("espelhar", True))
        inverter = bool(gcfg.get("inverter", False))
        giro = sentidos._giro_camera(cfg)
        vf = _filtro_vf(giro, espelhar)

        self._adb_ativo = str(adb)
        self._serial_ativo = serial

        push = subprocess.run(
            [str(adb), "-s", serial, "push", str(srv_jar), "/data/local/tmp/scrcpy-server.jar"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=15,
            creationflags=sentidos.SEM_JANELA,
        )
        if push.returncode != 0:
            with self._lock:
                self.ativo = False
                self.estado = "erro"
                self.erro = "falha ao enviar scrcpy-server para o celular"
            return

        with self._lock:
            if not self._inverter_manual:
                self.detector.inverter = inverter
                self.controle_tv.inverter = inverter
                self.controle_apontar.inverter = inverter

        self._usando_mp = False
        leitor = None
        try:
            caminho_mod = garantir_modelo(cfg)
            if caminho_mod:
                leitor = LeitorMediaPipe(caminho_mod)
                self._usando_mp = True
                log.info("MediaPipe HandLandmarker ativado (%s)", caminho_mod)
        except Exception as e:
            log.warning("Falha ao inicializar MediaPipe, usando detector antigo: %s", e)
            self._usando_mp = False
            leitor = None

        tentativa = 0

        while not self._parar.is_set() and not sentidos.PRIVACIDADE.get("cego"):
            tentativa += 1
            porta = _porta_livre()
            scid = f"{(int(time.time() * 1000) + tentativa) & 0x7FFFFFFF:08x}"
            with self._lock:
                self.detector.reset()
                self.rastreador.reset()
                self.controle_tv.reset()
                self.controle_apontar.reset()
                if self.ativo:
                    self.estado = "conectando"

            try:
                subprocess.run(
                    [str(adb), "-s", serial, "forward", f"tcp:{porta}", f"localabstract:scrcpy_{scid}"],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=10,
                    creationflags=sentidos.SEM_JANELA,
                )
                self._porta_ativa = porta

                # MediaPipe: 640x360 a 30 fps (tamanho que ele usa, metade do atraso por quadro
                # e 1/4 do video na rede). Detector simples: como antes.
                if self._usando_mp and leitor is not None:
                    cam_args = "camera_size=640x360 camera_fps=30 video_bit_rate=2000000"
                else:
                    cam_args = "camera_size=1280x720 camera_fps=15 video_bit_rate=1000000"
                cmd_srv = [
                    str(adb), "-s", serial, "shell",
                    (
                        f"CLASSPATH=/data/local/tmp/scrcpy-server.jar app_process / "
                        f"com.genymobile.scrcpy.Server {versao} scid={scid} log_level=warn "
                        f"cleanup=false video_source=camera camera_facing=front "
                        f"{cam_args} "
                        f"audio=false control=false tunnel_forward=true raw_stream=true"
                    ),
                ]
                self._proc_srv = subprocess.Popen(
                    cmd_srv,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=sentidos.SEM_JANELA,
                )

                if not self._dormir_interrompivel(1.6):
                    break

                if self._usando_mp and leitor is not None:
                    vf_mp, w_mp, h_mp = _filtro_vf_mp(giro, espelhar)
                    # Baixo atraso: sem buffer de entrada e decodificacao em 1 thread
                    # (com varias threads o h264 segura 1 quadro por thread antes de entregar).
                    cmd_ff = [
                        "ffmpeg", "-loglevel", "error",
                        "-threads", "1",
                        "-probesize", "32768", "-analyzeduration", "100000",
                        "-f", "h264", "-i", f"tcp://127.0.0.1:{porta}",
                        "-f", "rawvideo", "-pix_fmt", "rgb24",
                        "-vf", vf_mp, "-",
                    ]
                else:
                    cmd_ff = [
                        "ffmpeg", "-loglevel", "error",
                        "-probesize", "32768", "-analyzeduration", "100000",
                        "-f", "h264", "-i", f"tcp://127.0.0.1:{porta}",
                        "-f", "rawvideo", "-pix_fmt", "gray",
                        "-vf", vf, "-",
                    ]
                self._proc_ff = subprocess.Popen(
                    cmd_ff,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    bufsize=0,
                    creationflags=sentidos.SEM_JANELA,
                )

                assert self._proc_ff.stdout is not None
                primeiro = True
                if self._usando_mp and leitor is not None:
                    tam_quadro_mp = w_mp * h_mp * 3
                    while not self._parar.is_set() and not sentidos.PRIVACIDADE.get("cego"):
                        buf = bytearray()
                        while len(buf) < tam_quadro_mp:
                            chunk = self._proc_ff.stdout.read(tam_quadro_mp - len(buf))
                            if not chunk:
                                break
                            buf.extend(chunk)
                        if len(buf) < tam_quadro_mp:
                            break
                        # A leitura da mao (MediaPipe) fica fora da trava para nao segurar info().
                        t_agora = time.monotonic()
                        maos = leitor.detectar(bytes(buf), w_mp, h_mp, t_agora)
                        # Medicao de desempenho (media movel): quadros/s que chegam e ms da leitura da mao.
                        ms_mao = (time.monotonic() - t_agora) * 1000.0
                        if self._t_quadro_ant is not None:
                            self._intervalos.append(t_agora - self._t_quadro_ant)
                        self._t_quadro_ant = t_agora
                        self._ms_mao_media = 0.9 * self._ms_mao_media + 0.1 * ms_mao if self._ms_mao_media else ms_mao
                        with self._lock:
                            if primeiro:
                                primeiro = False
                                if self.ativo:
                                    self.estado = "ativo"
                                    self.erro = ""
                            if self.estilo_cursor in ("apontar", "tv"):
                                controle = self.controle_apontar if self.estilo_cursor == "apontar" else self.controle_tv
                                rotulo = "gesto apontar" if self.estilo_cursor == "apontar" else "gesto tv"
                                inter = controle.processar(maos, t_agora)
                                visivel = inter.get("visivel", False)
                                if visivel or self._era_visivel:
                                    self.quadro_seq += 1
                                self._era_visivel = bool(visivel)
                                g = inter.get("gesto")
                                if g:
                                    log.info("%s: %s", rotulo, g)
                                    self.seq += 1
                                    self.ultimo_gesto = g
                                    self.ultimo_ts = time.time()
                                    ev_g = {
                                        "tipo": "gesto_tv",
                                        "gesto": g,
                                        "x": inter.get("x", 0.5),
                                        "y": inter.get("y", 0.5),
                                    }
                                    self._registrar_evento(ev_g)
                                    if self.destino == "android" and self._cfg and g in ("esquerda", "direita"):
                                        self._despachar_android(g)
                            else:
                                inter = self.rastreador.processar(maos, t_agora)
                                visivel = inter.get("visivel", False)
                                evento = inter.get("evento")
                                if visivel or self._era_visivel:
                                    self.quadro_seq += 1
                                self._era_visivel = bool(visivel)
                                if evento:
                                    self._registrar_evento(evento)
                                    if self.destino == "android" and self._cfg:
                                        self._despachar_android(evento)
                                if self.destino == "android" and self._cfg and not inter.get("pressionado"):
                                    if not inter.get("locomocao_ativa"):
                                        self._flush_adb_arrasto(x=inter.get("x"), y=inter.get("y"))
                                    if self._adb_grab_ativo:
                                        self._limpar_estado_adb()
                else:
                    while not self._parar.is_set() and not sentidos.PRIVACIDADE.get("cego"):
                        buf = bytearray()
                        while len(buf) < TAM_QUADRO:
                            chunk = self._proc_ff.stdout.read(TAM_QUADRO - len(buf))
                            if not chunk:
                                break
                            buf.extend(chunk)
                        if len(buf) < TAM_QUADRO:
                            break
                        with self._lock:
                            if primeiro:
                                primeiro = False
                                if self.ativo:
                                    self.estado = "ativo"
                                    self.erro = ""
                            direcao = self.detector.processar(bytes(buf))
                            inter = self.detector.estado_interacao()
                            visivel = inter.get("visivel", False)
                            evento = inter.get("evento")
                            if visivel or self._era_visivel:
                                self.quadro_seq += 1
                            self._era_visivel = bool(visivel)
                            if evento:
                                self._registrar_evento(evento)
                                if self.destino == "android" and self._cfg:
                                    self._despachar_android(evento)
                            if self.destino == "android" and self._cfg and not inter.get("pressionado"):
                                if not inter.get("locomocao_ativa"):
                                    self._flush_adb_arrasto(x=inter.get("x"), y=inter.get("y"))
                                if self._adb_grab_ativo:
                                    self._limpar_estado_adb()
                            g = inter.get("gesto")
                            if g in ("cima", "baixo", "aceno"):
                                self.gesto_dinamico_seq += 1
                                self.ultimo_gesto_dinamico = g
                                ev_g = {
                                    "tipo": "gesto",
                                    "gesto": g,
                                    "x": inter.get("x", 0.5),
                                    "y": inter.get("y", 0.5),
                                }
                                self._registrar_evento(ev_g)
                                if self.destino == "android" and self._cfg:
                                    self._despachar_android(ev_g)
                            if direcao:
                                log.info("gesto detectado: %s", direcao)
                                self.seq += 1
                                self.ultimo_gesto = direcao
                                self.ultimo_ts = time.time()
                                if self.destino == "android" and self._cfg:
                                    self._despachar_android(direcao)
            except Exception as e:
                log.warning("stream de gestos interrompido: %s", e)
                with self._lock:
                    if self.ativo:
                        self.erro = str(e)[:120]
            finally:
                with self._lock:
                    self._limpar_estado_adb()
                self._matar_processos()

            if self._parar.is_set() or sentidos.PRIVACIDADE.get("cego"):
                break
            if not self._dormir_interrompivel(2.0):
                break

        if sentidos.PRIVACIDADE.get("cego"):
            with self._lock:
                self.ativo = False
                self.estado = "parado"
                self.erro = ""


GESTOS = ControladorGestos()
