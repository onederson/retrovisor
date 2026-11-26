"""
Rastreamento e calibracao de maos com MediaPipe HandLandmarker.
"""
from __future__ import annotations

import logging
import math
from collections import deque
from pathlib import Path

log = logging.getLogger("maos_mp")

ONE_EURO_MIN_CUTOFF = 2.0
ONE_EURO_BETA = 6.0
# Quantos "palmos" (pulso ate a base do dedo do meio) a mao anda do centro ate a borda da tela.
# 1.0 = movimento curto, ~1 palmo para cada lado cobre a tela inteira.
ALCANCE_PALMAS = 1.0
ALCANCE_DEDO = 0.8
GATILHO_SOLTO = 0.42
GATILHO_APERTO = 0.30
ONE_EURO_D_CUTOFF = 1.0
URL_MODELO = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task"


class OneEuroFilter1D:
    def __init__(
        self,
        min_cutoff: float = ONE_EURO_MIN_CUTOFF,
        beta: float = ONE_EURO_BETA,
        d_cutoff: float = ONE_EURO_D_CUTOFF,
    ) -> None:
        self.min_cutoff = float(min_cutoff)
        self.beta = float(beta)
        self.d_cutoff = float(d_cutoff)
        self.x_prev: float | None = None
        self.dx_prev: float = 0.0
        self.t_prev: float | None = None

    def reset(self) -> None:
        self.x_prev = None
        self.dx_prev = 0.0
        self.t_prev = None

    def _alpha(self, cutoff: float, dt: float) -> float:
        tau = 1.0 / (2.0 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def filtrar(self, x: float, t: float) -> float:
        if self.t_prev is None or self.x_prev is None:
            self.x_prev = x
            self.dx_prev = 0.0
            self.t_prev = t
            return x

        dt = t - self.t_prev
        if dt <= 1e-6:
            return self.x_prev

        dx = (x - self.x_prev) / dt
        alpha_d = self._alpha(self.d_cutoff, dt)
        dx_hat = alpha_d * dx + (1.0 - alpha_d) * self.dx_prev

        cutoff = self.min_cutoff + self.beta * abs(dx_hat)
        alpha = self._alpha(cutoff, dt)
        x_hat = alpha * x + (1.0 - alpha) * self.x_prev

        self.x_prev = x_hat
        self.dx_prev = dx_hat
        self.t_prev = t
        return x_hat


class OneEuroFilter:
    """Filtro One Euro para coordenadas 2D (0..1)."""

    def __init__(
        self,
        min_cutoff: float = ONE_EURO_MIN_CUTOFF,
        beta: float = ONE_EURO_BETA,
        d_cutoff: float = ONE_EURO_D_CUTOFF,
    ) -> None:
        self.fx = OneEuroFilter1D(min_cutoff, beta, d_cutoff)
        self.fy = OneEuroFilter1D(min_cutoff, beta, d_cutoff)

    def reset(self) -> None:
        self.fx.reset()
        self.fy.reset()

    def filtrar(self, x: float, y: float, t: float) -> tuple[float, float]:
        rx = self.fx.filtrar(x, t)
        ry = self.fy.filtrar(y, t)
        return rx, ry


def _dist(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    return math.hypot(p1[0] - p2[0], p1[1] - p2[1])


def _obter_ponto(pt) -> tuple[float, float]:
    if hasattr(pt, "x") and hasattr(pt, "y"):
        return float(pt.x), float(pt.y)
    return float(pt[0]), float(pt[1])


class RastreadorMaos:
    """Rastreia interacoes da mao usando landmarks e calibracao estavel."""

    def __init__(
        self,
        long_press_s: float = 0.5,
        click_cooldown_s: float = 0.25,
        mao_preferida: str = "auto",
        metodo_distance_grab: str = "anchor_at_hand",
        estilo: str = "palma",
    ) -> None:
        self.long_press_s = float(long_press_s)
        self.click_cooldown_s = float(click_cooldown_s)
        self.mao_preferida = str(mao_preferida)
        self.metodo_distance_grab = str(metodo_distance_grab)
        if estilo not in ("palma", "arminha"):
            raise ValueError(f"Estilo inválido: {estilo}. Deve ser 'palma' ou 'arminha'.")
        self.estilo = str(estilo)

        self._filtro = OneEuroFilter()
        self._historico_cursor: deque[tuple[float, float, float]] = deque(maxlen=60)
        self.reset()

    def _msg_procurando(self) -> str:
        return (
            "Faça a arminha: indicador pra cima, dedão aberto, outros dedos fechados. Segure parada"
            if self.estilo == "arminha"
            else "Mostre a mão aberta, parada, na frente da câmera"
        )

    def _msg_perdida(self) -> str:
        return (
            "Perdi sua mão. Faça a arminha de novo"
            if self.estilo == "arminha"
            else "Perdi sua mão. Mostre a mão aberta de novo"
        )

    def reset(self) -> None:
        self._estado_calib: str = "procurando"
        self._calib_msg: str = self._msg_procurando()
        self._calib_progresso: float = 0.0
        self._t_inicio_travar: float = 0.0
        self._pos_travar: tuple[float, float] | None = None
        self._centro_travar: tuple[float, float] | None = None
        self._lado_candidato: str | None = None

        self._lado_travado: str | None = None
        self._pos_ref: tuple[float, float] | None = None
        self._centro_ref: tuple[float, float] | None = None
        self._ponta_ref: tuple[float, float] | None = None
        self.ponta_ref: tuple[float, float] | None = None
        self._palma_ref: float = 1.0
        self.palma_ref: float = 1.0
        self._ultima_pos: tuple[float, float] | None = None
        self._ultimo_centro: tuple[float, float] | None = None
        self._ultima_ponta: tuple[float, float] | None = None
        self._t_ultima_mao: float = 0.0

        self._pressionado: bool = False
        self._press_inicio: float = 0.0
        self._press_pos: tuple[float, float] = (0.5, 0.5)
        self._ultima_pos_arrasto: tuple[float, float] = (0.5, 0.5)
        self._ancora_arrasto: tuple[float, float] = (0.5, 0.5)
        self._arrastando: bool = False
        self._long_press_disparado: bool = False
        self._cooldown_ate: float = 0.0

        self._frames_baixo: int = 0
        self._frames_alto: int = 0
        self._frames_pinca_baixo: int = 0
        self._frames_pinca_alto: int = 0

        self._filtro.reset()
        self._historico_cursor.clear()
        self._estado_interacao = self._montar_estado(
            visivel=False,
            modo="inativo",
            pose="nenhuma",
            mao=self._mao_padrao(),
            x=0.5,
            y=0.5,
            origem_x=0.5,
            origem_y=0.98,
            pinch_forca=0.0,
            progresso_longo=0.0,
            t=0.0,
            evento=None,
            razao_gatilho=0.0,
        )

    def _mao_padrao(self) -> str:
        return self.mao_preferida if self.mao_preferida in ("direita", "esquerda") else "direita"

    def _montar_estado(
        self,
        visivel: bool,
        modo: str,
        pose: str,
        mao: str,
        x: float,
        y: float,
        origem_x: float,
        origem_y: float,
        pinch_forca: float,
        progresso_longo: float,
        t: float,
        evento: dict | None,
        razao_gatilho: float = 0.0,
    ) -> dict:
        return {
            "visivel": bool(visivel),
            "modo": str(modo),
            "pose": str(pose),
            "mao": str(mao),
            "x": float(x),
            "y": float(y),
            "origem_x": float(origem_x),
            "origem_y": float(origem_y),
            "z": 0.0,
            "z_limitado": 0.0,
            "z_excesso": 0.0,
            "tocado": False,
            "pinch_forca": float(pinch_forca),
            "pressionado": bool(self._pressionado),
            "arrastando": bool(self._arrastando),
            "progresso_longo": float(progresso_longo),
            "cooldown_ativo": bool(t < self._cooldown_ate),
            "locomocao_ativa": False,
            "estilo_locomocao": "snap",
            "metodo_distance_grab": self.metodo_distance_grab,
            "gesto": None,
            "evento": evento,
            "calibracao": {
                "estado": str(self._estado_calib),
                "progresso": float(self._calib_progresso),
                "mensagem": str(self._calib_msg),
                "razao_gatilho": float(razao_gatilho),
            },
        }

    def estado_interacao(self) -> dict:
        return dict(self._estado_interacao)

    def _analisar_mao(self, hand: dict) -> dict:
        W = float(hand.get("largura", 640))
        H = float(hand.get("altura", 360))
        pts_raw = hand.get("pontos", [])
        pts_px = [(_obter_ponto(p)[0] * W, _obter_ponto(p)[1] * H) for p in pts_raw]

        p0 = pts_px[0]
        p4 = pts_px[4]
        p5 = pts_px[5]
        p6 = pts_px[6]
        p7 = pts_px[7]
        p8 = pts_px[8]
        p9 = pts_px[9]
        p10 = pts_px[10]
        p12 = pts_px[12]
        p13 = pts_px[13]
        p14 = pts_px[14]
        p16 = pts_px[16]
        p17 = pts_px[17]
        p18 = pts_px[18]
        p20 = pts_px[20]

        tam_palma = _dist(p0, p9)
        tam_palma_seguro = max(tam_palma, 1e-4)

        cx_px = (p0[0] + p5[0] + p9[0] + p13[0] + p17[0]) / 5.0
        cy_px = (p0[1] + p5[1] + p9[1] + p13[1] + p17[1]) / 5.0
        centro_palma = (cx_px, cy_px)

        ponta = (0.7 * p8[0] + 0.3 * p7[0], 0.7 * p8[1] + 0.3 * p7[1])

        d_p4_p8 = _dist(p4, p8)
        razao_pinca = d_p4_p8 / tam_palma_seguro

        # Dedo esticado: dist(ponta, p0) > 1.10 * dist(pip, p0)
        ind_esticado = _dist(p8, p0) > 1.10 * _dist(p6, p0)
        med_esticado = _dist(p12, p0) > 1.10 * _dist(p10, p0)
        anl_esticado = _dist(p16, p0) > 1.10 * _dist(p14, p0)
        min_esticado = _dist(p20, p0) > 1.10 * _dist(p18, p0)

        dedos_dobrados = sum([not med_esticado, not anl_esticado, not min_esticado]) >= 2
        eh_arminha = bool(ind_esticado and dedos_dobrados)
        razao_gatilho = min(_dist(p4, p5), _dist(p4, p6), _dist(p4, p7)) / tam_palma_seguro

        todos_esticados = ind_esticado and med_esticado and anl_esticado and min_esticado
        nenhum_esticado = not (ind_esticado or med_esticado or anl_esticado or min_esticado)
        so_indicador = ind_esticado and not (med_esticado or anl_esticado or min_esticado)

        if razao_pinca < 0.28:
            pose_padrao = "pinca"
        elif todos_esticados and razao_pinca > 0.5:
            pose_padrao = "aberta"
        elif nenhum_esticado:
            pose_padrao = "punho"
        elif so_indicador:
            pose_padrao = "apontar"
        else:
            pose_padrao = "aberta"

        if self.estilo == "arminha":
            if eh_arminha and razao_gatilho > GATILHO_SOLTO:
                pose = "apontar"
            elif eh_arminha and razao_gatilho < GATILHO_APERTO:
                pose = "pinca"
            else:
                pose = pose_padrao
        else:
            pose = pose_padrao

        return {
            "lado": hand.get("lado", "Right"),
            "tam_palma": tam_palma,
            "centro_palma": centro_palma,
            "ponta": ponta,
            "razao_pinca": razao_pinca,
            "razao_gatilho": razao_gatilho,
            "ind_esticado": ind_esticado,
            "dedos_dobrados": dedos_dobrados,
            "eh_arminha": eh_arminha,
            "pose": pose,
            "largura": W,
            "altura": H,
        }

    def _atualizar_clique_arrasto(
        self,
        apertado: bool,
        solto: bool,
        cx_smooth: float,
        cy_smooth: float,
        t: float,
    ) -> tuple[dict | None, float, float, float, float]:
        evento: dict | None = None
        progresso_longo_ret = 0.0

        if not self._pressionado:
            if apertado:
                self._frames_baixo += 1
            else:
                self._frames_baixo = 0
            self._frames_alto = 0
            self._frames_pinca_baixo = self._frames_baixo
            self._frames_pinca_alto = 0
            progresso_longo_ret = 0.0

            if self._frames_baixo >= 2 and t >= self._cooldown_ate:
                self._pressionado = True
                self._press_inicio = t
                self._long_press_disparado = False
                self._arrastando = False

                t_alvo = t - 0.15
                if self._historico_cursor:
                    melhor = min(self._historico_cursor, key=lambda it: abs(it[0] - t_alvo))
                    self._press_pos = (melhor[1], melhor[2])
                else:
                    self._press_pos = (cx_smooth, cy_smooth)
                self._ultima_pos_arrasto = self._press_pos
                self._ancora_arrasto = (cx_smooth, cy_smooth)

            x_ret, y_ret = cx_smooth, cy_smooth
            origem_x_ret = cx_smooth
        else:
            if solto:
                self._frames_alto += 1
            else:
                self._frames_alto = 0
            self._frames_pinca_alto = self._frames_alto

            duracao = t - self._press_inicio

            if self._frames_alto >= 2:
                self._pressionado = False
                self._frames_baixo = 0
                self._frames_alto = 0
                self._frames_pinca_baixo = 0
                self._frames_pinca_alto = 0

                if self._arrastando:
                    self._arrastando = False
                    evento = {
                        "tipo": "grab_fim",
                        "modo": "ray",
                        "x": cx_smooth,
                        "y": cy_smooth,
                    }
                elif not self._long_press_disparado and duracao < self.long_press_s:
                    self._cooldown_ate = t + self.click_cooldown_s
                    evento = {
                        "tipo": "tap",
                        "modo": "ray",
                        "x": self._press_pos[0],
                        "y": self._press_pos[1],
                        "duracao_s": round(duracao, 3),
                    }
                x_ret, y_ret = cx_smooth, cy_smooth
                origem_x_ret = cx_smooth
                progresso_longo_ret = 0.0
            else:
                dist_clique = math.hypot(
                    cx_smooth - self._ancora_arrasto[0],
                    cy_smooth - self._ancora_arrasto[1],
                )

                if not self._long_press_disparado:
                    if not self._arrastando and dist_clique >= 0.06:
                        self._arrastando = True
                        self._ultima_pos_arrasto = self._press_pos
                        evento = {
                            "tipo": "grab_inicio",
                            "modo": "ray",
                            "metodo": self.metodo_distance_grab,
                            "gesto_grab": "pinch",
                            "x": self._press_pos[0],
                            "y": self._press_pos[1],
                        }
                    elif self._arrastando:
                        dx = round(cx_smooth - self._ultima_pos_arrasto[0], 4)
                        dy = round(cy_smooth - self._ultima_pos_arrasto[1], 4)
                        dx_total = round(cx_smooth - self._press_pos[0], 4)
                        dy_total = round(cy_smooth - self._press_pos[1], 4)
                        if abs(dx) >= 0.001 or abs(dy) >= 0.001:
                            self._ultima_pos_arrasto = (cx_smooth, cy_smooth)
                            evento = {
                                "tipo": "grab_mover",
                                "modo": "ray",
                                "metodo": self.metodo_distance_grab,
                                "gesto_grab": "pinch",
                                "dx": dx,
                                "dy": dy,
                                "dx_total": dx_total,
                                "dy_total": dy_total,
                                "x": cx_smooth,
                                "y": cy_smooth,
                            }
                    elif not self._arrastando:
                        progresso_longo_ret = min(1.0, duracao / self.long_press_s)
                        if duracao >= self.long_press_s:
                            self._long_press_disparado = True
                            self._cooldown_ate = t + self.click_cooldown_s
                            evento = {
                                "tipo": "long_press",
                                "modo": "ray",
                                "x": self._press_pos[0],
                                "y": self._press_pos[1],
                                "duracao_s": round(duracao, 3),
                            }

                if self._pressionado and not self._arrastando:
                    x_ret, y_ret = self._press_pos
                else:
                    x_ret, y_ret = cx_smooth, cy_smooth
                origem_x_ret = cx_smooth

        return evento, x_ret, y_ret, origem_x_ret, progresso_longo_ret

    def processar(self, maos: list[dict], t: float) -> dict:
        t = float(t)
        maos_parsed = [self._analisar_mao(h) for h in maos if h.get("pontos") and len(h["pontos"]) >= 21]

        evento: dict | None = None
        visivel = False
        modo = "inativo"
        pose_ret = "nenhuma"
        mao_ret = self._mao_padrao()
        x_ret = 0.5
        y_ret = 0.5
        origem_x_ret = 0.5
        origem_y_ret = 0.98
        pinch_forca_ret = 0.0
        progresso_longo_ret = 0.0
        razao_gatilho_ret = 0.0

        if self._estado_calib == "procurando":
            evento = None
            modo = "inativo"
            visivel = bool(maos_parsed)

            candidatos = []
            for h in maos_parsed:
                if self.estilo == "arminha":
                    qualifica = h["eh_arminha"] and (h["razao_gatilho"] > GATILHO_SOLTO)
                else:
                    qualifica = h["pose"] == "aberta"

                if qualifica:
                    if self.mao_preferida == "direita" and h["lado"] != "Right":
                        continue
                    if self.mao_preferida == "esquerda" and h["lado"] != "Left":
                        continue
                    candidatos.append(h)

            if candidatos:
                cand = max(candidatos, key=lambda c: c["tam_palma"])
                self._estado_calib = "travando"
                self._t_inicio_travar = t
                pos_c = cand["ponta"] if self.estilo == "arminha" else cand["centro_palma"]
                self._pos_travar = pos_c
                self._centro_travar = pos_c
                self._lado_candidato = cand["lado"]
                self._calib_msg = "Segure parada…"
                self._calib_progresso = 0.0
                pose_ret = cand["pose"]
                mao_ret = "direita" if cand["lado"] == "Right" else "esquerda"
                razao_gatilho_ret = cand["razao_gatilho"]
            else:
                self._calib_progresso = 0.0
                if self._calib_msg != self._msg_perdida():
                    self._calib_msg = self._msg_procurando()
                if maos_parsed:
                    pose_ret = maos_parsed[0]["pose"]
                    mao_ret = "direita" if maos_parsed[0]["lado"] == "Right" else "esquerda"
                    razao_gatilho_ret = maos_parsed[0]["razao_gatilho"]

        elif self._estado_calib == "travando":
            evento = None
            modo = "inativo"
            candidatos = [h for h in maos_parsed if h["lado"] == self._lado_candidato]
            cand = None
            if candidatos:
                if self.estilo == "arminha":
                    cand = min(candidatos, key=lambda c: _dist(c["ponta"], self._pos_travar))
                else:
                    cand = min(candidatos, key=lambda c: _dist(c["centro_palma"], self._pos_travar))

            if cand is None:
                self._estado_calib = "procurando"
                self._calib_msg = self._msg_procurando()
                self._calib_progresso = 0.0
                visivel = bool(maos_parsed)
                if maos_parsed:
                    pose_ret = maos_parsed[0]["pose"]
                    mao_ret = "direita" if maos_parsed[0]["lado"] == "Right" else "esquerda"
                    razao_gatilho_ret = maos_parsed[0]["razao_gatilho"]
            else:
                visivel = True
                pose_ret = cand["pose"]
                mao_ret = "direita" if cand["lado"] == "Right" else "esquerda"
                razao_gatilho_ret = cand["razao_gatilho"]

                if self.estilo == "arminha":
                    dist_pos = _dist(cand["ponta"], self._pos_travar)
                    abortou = (dist_pos > 0.5 * cand["tam_palma"]) or not (
                        cand["eh_arminha"] and cand["razao_gatilho"] > GATILHO_SOLTO
                    )
                else:
                    dist_pos = _dist(cand["centro_palma"], self._pos_travar)
                    abortou = (dist_pos > 0.6 * cand["tam_palma"]) or (cand["pose"] != "aberta")

                if abortou:
                    self._estado_calib = "procurando"
                    self._calib_msg = self._msg_procurando()
                    self._calib_progresso = 0.0
                else:
                    tempo = t - self._t_inicio_travar
                    if tempo >= 1.0:
                        self._estado_calib = "travada"
                        self._lado_travado = cand["lado"]
                        self._pos_ref = cand["ponta"] if self.estilo == "arminha" else cand["centro_palma"]
                        self._centro_ref = cand["centro_palma"]
                        self._ponta_ref = cand["ponta"]
                        self.ponta_ref = cand["ponta"]
                        self._palma_ref = cand["tam_palma"]
                        self.palma_ref = cand["tam_palma"]
                        self._ultima_pos = self._pos_ref
                        self._ultimo_centro = cand["centro_palma"]
                        self._ultima_ponta = cand["ponta"]
                        self._t_ultima_mao = t
                        self._calib_msg = "Mão reconhecida"
                        self._calib_progresso = 1.0
                        modo = "ray"
                        self._filtro.reset()
                        self._historico_cursor.clear()

                        alcance = (ALCANCE_DEDO if self.estilo == "arminha" else ALCANCE_PALMAS) * self._palma_ref
                        pos_cand = cand["ponta"] if self.estilo == "arminha" else cand["centro_palma"]
                        cx = 0.5 + (pos_cand[0] - self._pos_ref[0]) / (2.0 * alcance)
                        cy = 0.5 + (pos_cand[1] - self._pos_ref[1]) / (2.0 * alcance)
                        cx = max(0.0, min(1.0, cx))
                        cy = max(0.0, min(1.0, cy))
                        cx_smooth, cy_smooth = self._filtro.filtrar(cx, cy, t)
                        x_ret, y_ret = cx_smooth, cy_smooth
                        origem_x_ret = cx_smooth
                        self._historico_cursor.append((t, cx_smooth, cy_smooth))
                    else:
                        self._calib_progresso = min(1.0, max(0.0, tempo / 1.0))
                        self._calib_msg = "Segure parada…"

        elif self._estado_calib == "travada":
            candidatos = [h for h in maos_parsed if h["lado"] == self._lado_travado]
            mao_ativa = None
            if candidatos:
                if self.estilo == "arminha":
                    cand = min(candidatos, key=lambda c: _dist(c["ponta"], self._ultima_pos))
                    dist_salto = _dist(cand["ponta"], self._ultima_pos)
                else:
                    cand = min(candidatos, key=lambda c: _dist(c["centro_palma"], self._ultima_pos))
                    dist_salto = _dist(cand["centro_palma"], self._ultima_pos)
                if dist_salto <= 2.5 * self._palma_ref:
                    mao_ativa = cand

            if mao_ativa is None:
                visivel = False
                modo = "ray"
                mao_ret = "direita" if self._lado_travado == "Right" else "esquerda"
                if t - self._t_ultima_mao > 1.5:
                    if self._arrastando:
                        evento = {
                            "tipo": "grab_fim",
                            "modo": "ray",
                            "x": self._ultima_pos_arrasto[0],
                            "y": self._ultima_pos_arrasto[1],
                        }
                        self._arrastando = False
                    self._pressionado = False
                    self._long_press_disparado = False
                    self._frames_baixo = 0
                    self._frames_alto = 0
                    self._frames_pinca_baixo = 0
                    self._frames_pinca_alto = 0
                    self._estado_calib = "procurando"
                    self._calib_msg = self._msg_perdida()
                    self._calib_progresso = 0.0
                    modo = "inativo"
                    x_ret, y_ret = 0.5, 0.5
                else:
                    self._calib_msg = "Mão reconhecida"
                    self._calib_progresso = 1.0
                    if self._pressionado and not self._arrastando:
                        x_ret, y_ret = self._press_pos
                    elif self._historico_cursor:
                        x_ret, y_ret = self._historico_cursor[-1][1], self._historico_cursor[-1][2]
                    origem_x_ret = x_ret
            else:
                self._ultima_pos = mao_ativa["ponta"] if self.estilo == "arminha" else mao_ativa["centro_palma"]
                self._ultimo_centro = mao_ativa["centro_palma"]
                self._ultima_ponta = mao_ativa["ponta"]
                self._t_ultima_mao = t
                visivel = True
                modo = "ray"
                pose_ret = mao_ativa["pose"]
                mao_ret = "direita" if mao_ativa["lado"] == "Right" else "esquerda"
                self._calib_msg = "Mão reconhecida"
                self._calib_progresso = 1.0
                razao_gatilho_ret = mao_ativa["razao_gatilho"]

                alcance = (ALCANCE_DEDO if self.estilo == "arminha" else ALCANCE_PALMAS) * self._palma_ref
                pos_ativa = mao_ativa["ponta"] if self.estilo == "arminha" else mao_ativa["centro_palma"]
                cx = 0.5 + (pos_ativa[0] - self._pos_ref[0]) / (2.0 * alcance)
                cy = 0.5 + (pos_ativa[1] - self._pos_ref[1]) / (2.0 * alcance)
                cx = max(0.0, min(1.0, cx))
                cy = max(0.0, min(1.0, cy))
                cx_smooth, cy_smooth = self._filtro.filtrar(cx, cy, t)
                cx_smooth = max(0.0, min(1.0, cx_smooth))
                cy_smooth = max(0.0, min(1.0, cy_smooth))

                self._historico_cursor.append((t, cx_smooth, cy_smooth))
                while self._historico_cursor and (t - self._historico_cursor[0][0] > 1.0):
                    self._historico_cursor.popleft()

                if self.estilo == "arminha":
                    razao_g = mao_ativa["razao_gatilho"]
                    pinch_forca_ret = max(0.0, min(1.0, (0.55 - razao_g) / 0.30))
                    apertado = mao_ativa["ind_esticado"] and (razao_g < GATILHO_APERTO)
                    solto = (not mao_ativa["ind_esticado"]) or (razao_g > GATILHO_SOLTO)
                else:
                    razao_p = mao_ativa["razao_pinca"]
                    pinch_forca_ret = max(0.0, min(1.0, (0.6 - razao_p) / 0.4))
                    apertado = razao_p < 0.28
                    solto = razao_p > 0.45

                evento, x_ret, y_ret, origem_x_ret, progresso_longo_ret = self._atualizar_clique_arrasto(
                    apertado, solto, cx_smooth, cy_smooth, t
                )

        self._estado_interacao = self._montar_estado(
            visivel=visivel,
            modo=modo,
            pose=pose_ret,
            mao=mao_ret,
            x=x_ret,
            y=y_ret,
            origem_x=origem_x_ret,
            origem_y=origem_y_ret,
            pinch_forca=pinch_forca_ret,
            progresso_longo=progresso_longo_ret,
            t=t,
            evento=evento,
            razao_gatilho=razao_gatilho_ret,
        )
        return self._estado_interacao


def caminho_modelo(cfg: dict | None = None) -> Path:
    from . import config
    try:
        cache_dir = config.caminho(cfg or {}, "cache")
    except (KeyError, TypeError):
        cache_dir = config.RAIZ / "cache"
    return cache_dir / "modelos" / "hand_landmarker.task"


def garantir_modelo(cfg: dict | None = None) -> Path | None:
    p = caminho_modelo(cfg)
    if p.exists() and p.stat().st_size > 0:
        return p

    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        import httpx
        log.info("Baixando modelo MediaPipe HandLandmarker de %s...", URL_MODELO)
        with httpx.Client(timeout=30.0, follow_redirects=True) as client:
            resp = client.get(URL_MODELO)
            resp.raise_for_status()
            temp_p = p.with_suffix(".tmp")
            temp_p.write_bytes(resp.content)
            temp_p.replace(p)
        log.info("Modelo salvo com sucesso em %s", p)
        return p
    except Exception as e:
        log.warning("Falha ao baixar modelo MediaPipe: %s", e)
        return None


class LeitorMediaPipe:
    """Wrapper para inferencia do HandLandmarker do MediaPipe."""

    def __init__(self, caminho: Path | str) -> None:
        import mediapipe as mp
        from mediapipe.tasks.python import vision, BaseOptions
        import numpy as np

        self._mp = mp
        self._np = np
        self._caminho = Path(caminho)
        options = vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(self._caminho)),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
            min_hand_detection_confidence=0.45,
            min_hand_presence_confidence=0.45,
            min_tracking_confidence=0.45,
        )
        self._landmarker = vision.HandLandmarker.create_from_options(options)
        self._ultimo_ts_ms = -1

    def detectar(self, rgb_bytes: bytes, W: int, H: int, t: float) -> list[dict]:
        ts_ms = int(t * 1000)
        if ts_ms <= self._ultimo_ts_ms:
            ts_ms = self._ultimo_ts_ms + 1
        self._ultimo_ts_ms = ts_ms

        arr = self._np.frombuffer(rgb_bytes, dtype=self._np.uint8).reshape((H, W, 3))
        img = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=arr)
        r = self._landmarker.detect_for_video(img, ts_ms)

        resultado: list[dict] = []
        if not r or not r.hand_landmarks:
            return resultado

        for i, landmarks in enumerate(r.hand_landmarks):
            lado = "Right"
            if r.handedness and i < len(r.handedness) and r.handedness[i]:
                cat = r.handedness[i][0]
                lado = getattr(cat, "category_name", "Right")
            pts = [(lm.x, lm.y) for lm in landmarks]
            resultado.append({
                "pontos": pts,
                "lado": lado,
                "largura": W,
                "altura": H,
            })
        return resultado
