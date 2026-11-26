"""Controle de TV por gestos (swipes em 4 direcoes + fechar a mao).

Logica pura, sem dependencia do mediapipe.
"""
from __future__ import annotations

import math
from collections import deque

# Constantes do modo TV
# Ajustado com o teste no S10+: numa passada rapida a camera perde a mao (borrao) e ela
# reaparece do outro lado; o caminho e guardado por GAP_RESET_S para essa passada contar.
JANELA_S = 0.50
SWIPE_H_PALMAS = 1.1
SWIPE_V_PALMAS = 1.0
COOLDOWN_S = 0.45
BLOQUEIO_VOLTA_S = 0.80
GAP_RESET_S = 0.35
QUADROS_MIN_VISTA = 1
QUADROS_PUNHO = 3
JANELA_ABERTA_FECHAR_S = 1.0
# Para um novo "fechar" valer, a mao precisa ficar aberta ~0,2 s (a mao "piscando" aberta
# por 1-2 quadros enquanto fecha gerava dois "fechar" seguidos) e passar 1 s do anterior.
QUADROS_REARMAR_ABERTA = 6
COOLDOWN_FECHAR_S = 1.0
DESLOC_MAX_FECHAR_PALMAS = 0.6

# Constantes do modo Apontar
ESTAVEL_S = 0.15
PRIMEIRA_REPETICAO_S = 1.0
REPETICAO_S = 0.8
TOLERANCIA_SUMIU_S = 0.20
PUNHO_S = 0.20
DESLOC_MAX_PUNHO_PALMAS = 0.35
LIMIAR_DEDO_ENCOLHIDO_PALMAS = 0.55
JANELA_NAO_PUNHO_FECHAR_S = 1.5
QUADROS_REARMAR_NAO_PUNHO = 6
MAX_QUADROS_RUIDO_DIR = 2
# Gesto de "OK" (circulo com polegar e indicador) escolhe no modo Apontar, no lugar do punho:
# pontas do polegar e do indicador quase encostadas e pelo menos 2 dos outros 3 dedos esticados.
LIMIAR_OK_PALMAS = 0.30
# Apontar com o polegar (mao fechada): dedao comprido o bastante e com a ponta bem fora da mao.
LIMIAR_POLEGAR_PALMAS = 0.55
LIMIAR_POLEGAR_FORA_PALMAS = 0.85

_OPOSICAO = {
    "direita": "esquerda",
    "esquerda": "direita",
    "cima": "baixo",
    "baixo": "cima",
}


def _obter_ponto(pt) -> tuple[float, float]:
    if hasattr(pt, "x") and hasattr(pt, "y"):
        return float(pt.x), float(pt.y)
    return float(pt[0]), float(pt[1])


def _dist(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    return math.hypot(p1[0] - p2[0], p1[1] - p2[1])


def _analisar_mao(hand: dict) -> dict:
    W = float(hand.get("largura", 640))
    H = float(hand.get("altura", 360))
    pts_raw = hand.get("pontos", [])
    pts_px = [(_obter_ponto(p)[0] * W, _obter_ponto(p)[1] * H) for p in pts_raw]

    p0 = pts_px[0]
    p5 = pts_px[5]
    p6 = pts_px[6]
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

    palma = _dist(p0, p9)

    cx_px = (p0[0] + p5[0] + p9[0] + p13[0] + p17[0]) / 5.0
    cy_px = (p0[1] + p5[1] + p9[1] + p13[1] + p17[1]) / 5.0
    cx_norm = max(0.0, min(1.0, cx_px / W))
    cy_norm = max(0.0, min(1.0, cy_px / H))

    # Dedo esticado: dist(ponta, p0) > 1.10 * dist(pip, p0)
    ind_esticado = _dist(p8, p0) > 1.10 * _dist(p6, p0)
    med_esticado = _dist(p12, p0) > 1.10 * _dist(p10, p0)
    anl_esticado = _dist(p16, p0) > 1.10 * _dist(p14, p0)
    min_esticado = _dist(p20, p0) > 1.10 * _dist(p18, p0)

    num_esticados = sum([ind_esticado, med_esticado, anl_esticado, min_esticado])
    if num_esticados <= 1:
        pose = "punho"
    elif num_esticados >= 3:
        pose = "aberta"
    else:
        pose = "apontar"

    lado_raw = str(hand.get("lado", "Right")).lower()
    lado = "esquerda" if lado_raw in ("left", "esquerda") else "direita"

    return {
        "palma": palma,
        "centro_px": (cx_px, cy_px),
        "centro_norm": (cx_norm, cy_norm),
        "pose": pose,
        "lado": lado,
        "largura": W,
        "altura": H,
        "pts_px": pts_px,
        "ind_esticado": ind_esticado,
        "med_esticado": med_esticado,
        "anl_esticado": anl_esticado,
        "min_esticado": min_esticado,
        "num_esticados": num_esticados,
    }


class ControleTV:
    """Reconhece swipes em 4 direcoes e gesto de fechar a mao."""

    def __init__(self, inverter: bool = False) -> None:
        self.inverter: bool = bool(inverter)
        self.reset()

    def reset(self) -> None:
        self._historico: deque[tuple[float, tuple[float, float]]] = deque()  # (t, centro_px)
        self._candidato: tuple[float, tuple[float, float]] | None = None
        self._quadros_vista: int = 0
        self._t_ultima_vista: float | None = None

        self._cooldown_swipe_ate: float = 0.0
        self._bloqueio_oposto_ate: float = 0.0
        self._direcao_bloqueada: str | None = None

        self._t_ultima_aberta: float = -1.0
        self._quadros_aberta_rearm: int = 0
        self._rearmado_fechar: bool = False
        self._frames_punho: deque[tuple[float, tuple[float, float], float]] = deque()  # (t, centro_px, palma)
        self._cooldown_fechar_ate: float = 0.0

        self._estado_interacao: dict = self._montar_estado(
            visivel=False,
            pose="nenhuma",
            mao="direita",
            x=0.5,
            y=0.5,
            t=0.0,
            gesto=None,
        )

    def _montar_estado(
        self,
        visivel: bool,
        pose: str,
        mao: str,
        x: float,
        y: float,
        t: float,
        gesto: str | None,
    ) -> dict:
        return {
            "visivel": bool(visivel),
            "modo": "inativo",
            "pose": str(pose),
            "mao": str(mao),
            "x": float(x),
            "y": float(y),
            "origem_x": float(x),
            "origem_y": 0.98,
            "z": 0.0,
            "z_limitado": 0.0,
            "z_excesso": 0.0,
            "tocado": False,
            "pinch_forca": 0.0,
            "pressionado": False,
            "arrastando": False,
            "progresso_longo": 0.0,
            "cooldown_ativo": bool(t < self._cooldown_swipe_ate or t < self._cooldown_fechar_ate),
            "locomocao_ativa": False,
            "estilo_locomocao": "snap",
            "metodo_distance_grab": "anchor_at_hand",
            "gesto": gesto,
            "evento": None,
            "calibracao": None,
        }

    def estado_interacao(self) -> dict:
        return dict(self._estado_interacao)

    def processar(self, maos: list[dict], t: float) -> dict:
        t = float(t)
        candidatos = []
        for h in maos:
            if isinstance(h, dict) and h.get("pontos") and len(h["pontos"]) >= 21:
                candidatos.append(_analisar_mao(h))

        mao_seguida = max(candidatos, key=lambda m: m["palma"]) if candidatos else None

        if mao_seguida is None:
            self._quadros_vista = 0
            self._candidato = None
            self._frames_punho.clear()
            self._quadros_aberta_rearm = 0
            if self._t_ultima_vista is not None and (t - self._t_ultima_vista) > GAP_RESET_S:
                self._historico.clear()

            st = self._montar_estado(
                visivel=False,
                pose="nenhuma",
                mao="direita",
                x=0.5,
                y=0.5,
                t=t,
                gesto=None,
            )
            self._estado_interacao = st
            return st

        # Mao visivel
        self._quadros_vista += 1
        self._t_ultima_vista = t

        palma = max(mao_seguida["palma"], 1e-4)
        centro_px = mao_seguida["centro_px"]
        cx_norm, cy_norm = mao_seguida["centro_norm"]
        pose = mao_seguida["pose"]
        lado = mao_seguida["lado"]

        gesto_disparado: str | None = None

        # 1. Gesto de fechar a mao
        if pose == "aberta":
            self._t_ultima_aberta = t
            self._quadros_aberta_rearm += 1
            if self._quadros_aberta_rearm >= QUADROS_REARMAR_ABERTA:
                self._rearmado_fechar = True
            self._frames_punho.clear()
        elif pose == "punho":
            self._quadros_aberta_rearm = 0
            self._frames_punho.append((t, centro_px, palma))
            if len(self._frames_punho) >= QUADROS_PUNHO:
                ultimos_3 = list(self._frames_punho)[-QUADROS_PUNHO:]
                p_ref = ultimos_3[0][1]
                desloc_max = max(_dist(p_ref, pt[1]) for pt in ultimos_3)
                estava_aberta = (self._t_ultima_aberta >= 0.0) and ((t - self._t_ultima_aberta) <= JANELA_ABERTA_FECHAR_S)
                if (
                    desloc_max < DESLOC_MAX_FECHAR_PALMAS * palma
                    and estava_aberta
                    and self._rearmado_fechar
                    and t >= self._cooldown_fechar_ate
                ):
                    gesto_disparado = "fechar"
                    self._rearmado_fechar = False
                    self._cooldown_fechar_ate = t + COOLDOWN_FECHAR_S
        else:  # apontar
            self._quadros_aberta_rearm = 0
            self._frames_punho.clear()

        # 2. Gesto de passar a mao (swipe)
        if pose == "punho":
            self._historico.clear()
            self._candidato = None
        else:
            if self._quadros_vista < QUADROS_MIN_VISTA:
                self._candidato = (t, centro_px)
            else:
                if self._candidato is not None:
                    self._historico.append(self._candidato)
                    self._candidato = None
                self._historico.append((t, centro_px))

            while self._historico and (t - self._historico[0][0]) > JANELA_S:
                self._historico.popleft()

            if gesto_disparado is None and len(self._historico) >= 2:
                p_primeiro = self._historico[0][1]
                p_ultimo = self._historico[-1][1]
                dx = p_ultimo[0] - p_primeiro[0]
                dy = p_ultimo[1] - p_primeiro[1]

                cand_dir: str | None = None
                if abs(dx) >= SWIPE_H_PALMAS * palma and abs(dx) >= 2.0 * abs(dy):
                    cand_dir = "direita" if dx > 0 else "esquerda"
                elif abs(dy) >= SWIPE_V_PALMAS * palma and abs(dy) >= 2.0 * abs(dx):
                    cand_dir = "baixo" if dy > 0 else "cima"

                if cand_dir is not None:
                    if self.inverter:
                        if cand_dir == "direita":
                            cand_dir = "esquerda"
                        elif cand_dir == "esquerda":
                            cand_dir = "direita"

                    bloqueado = False
                    if t < self._cooldown_swipe_ate:
                        bloqueado = True
                    elif cand_dir == self._direcao_bloqueada and t < self._bloqueio_oposto_ate:
                        bloqueado = True
                        self._historico.clear()
                        self._candidato = None

                    if not bloqueado:
                        gesto_disparado = cand_dir
                        self._historico.clear()
                        self._candidato = None
                        self._cooldown_swipe_ate = t + COOLDOWN_S
                        self._direcao_bloqueada = _OPOSICAO[cand_dir]
                        self._bloqueio_oposto_ate = t + BLOQUEIO_VOLTA_S

        st = self._montar_estado(
            visivel=True,
            pose=pose,
            mao=lado,
            x=cx_norm,
            y=cy_norm,
            t=t,
            gesto=gesto_disparado,
        )
        self._estado_interacao = st
        return st


class ControleApontar:
    """Reconhece navegacao apontando o dedo e o gesto de OK parado (evento "fechar")."""

    def __init__(self, inverter: bool = False) -> None:
        self.inverter: bool = bool(inverter)
        self.reset()

    def reset(self) -> None:
        self._t_ultima_mao: float | None = None

        # Estado de apontar / passo
        self._dir_estavel: str | None = None
        self._t_inicio_dir: float | None = None
        self._t_ultimo_disparo: float | None = None
        self._cont_disparos: int = 0
        self._quadros_ruido_dir: int = 0
        self._dir_ultimo_passo: str | None = None
        self._t_ultimo_passo: float | None = None

        # Estado de fechar (punho)
        self._frames_punho: deque[tuple[float, tuple[float, float], float]] = deque()  # (t, centro_px, palma)
        self._t_inicio_punho: float | None = None
        self._t_ultimo_nao_punho: float = -1.0
        self._quadros_nao_punho_rearm: int = 0
        self._rearmado_fechar: bool = False
        self._disparou_fechar_neste_punho: bool = False
        self._cooldown_fechar_ate: float = 0.0

        self._estado_interacao: dict = self._montar_estado(
            visivel=False,
            pose="nenhuma",
            mao="direita",
            x=0.5,
            y=0.5,
            t=0.0,
            gesto=None,
            apontando=None,
            progresso_passo=0.0,
            progresso_fechar=0.0,
        )

    def _montar_estado(
        self,
        visivel: bool,
        pose: str,
        mao: str,
        x: float,
        y: float,
        t: float,
        gesto: str | None,
        apontando: str | None = None,
        progresso_passo: float = 0.0,
        progresso_fechar: float = 0.0,
    ) -> dict:
        return {
            "visivel": bool(visivel),
            "modo": "inativo",
            "pose": str(pose),
            "mao": str(mao),
            "x": float(x),
            "y": float(y),
            "origem_x": float(x),
            "origem_y": 0.98,
            "z": 0.0,
            "z_limitado": 0.0,
            "z_excesso": 0.0,
            "tocado": False,
            "pinch_forca": 0.0,
            "pressionado": False,
            "arrastando": False,
            "progresso_longo": 0.0,
            "cooldown_ativo": bool(t < self._cooldown_fechar_ate),
            "locomocao_ativa": False,
            "estilo_locomocao": "snap",
            "metodo_distance_grab": "anchor_at_hand",
            "gesto": gesto,
            "evento": None,
            "calibracao": None,
            "apontando": apontando,
            "progresso_passo": float(progresso_passo),
            "progresso_fechar": float(progresso_fechar),
        }

    def estado_interacao(self) -> dict:
        return dict(self._estado_interacao)

    def processar(self, maos: list[dict], t: float) -> dict:
        t = float(t)
        candidatos = []
        for h in maos:
            if isinstance(h, dict) and h.get("pontos") and len(h["pontos"]) >= 21:
                candidatos.append(_analisar_mao(h))

        mao_seguida = max(candidatos, key=lambda m: m["palma"]) if candidatos else None

        if mao_seguida is None:
            if self._t_ultima_mao is not None and (t - self._t_ultima_mao) > TOLERANCIA_SUMIU_S:
                self._dir_estavel = None
                self._t_inicio_dir = None
                self._t_ultimo_disparo = None
                self._cont_disparos = 0
                self._quadros_ruido_dir = 0

                self._frames_punho.clear()
                self._t_inicio_punho = None
                self._disparou_fechar_neste_punho = False
                self._quadros_nao_punho_rearm = 0

            st = self._montar_estado(
                visivel=False,
                pose="nenhuma",
                mao="direita",
                x=0.5,
                y=0.5,
                t=t,
                gesto=None,
                apontando=None,
                progresso_passo=0.0,
                progresso_fechar=0.0,
            )
            self._estado_interacao = st
            return st

        # Mao visivel
        self._t_ultima_mao = t

        palma = max(mao_seguida["palma"], 1e-4)
        centro_px = mao_seguida["centro_px"]
        cx_norm, cy_norm = mao_seguida["centro_norm"]
        lado = mao_seguida["lado"]

        pts_px = mao_seguida["pts_px"]
        p5 = pts_px[5]
        p8 = pts_px[8]
        vx = p8[0] - p5[0]
        vy = p8[1] - p5[1]
        norm_v = math.hypot(vx, vy)

        ind_esticado = mao_seguida["ind_esticado"]
        med_esticado = mao_seguida["med_esticado"]
        anl_esticado = mao_seguida["anl_esticado"]
        min_esticado = mao_seguida["min_esticado"]
        num_esticados = mao_seguida["num_esticados"]

        nao_esticados = (0 if med_esticado else 1) + (0 if anl_esticado else 1) + (0 if min_esticado else 1)

        # 0. Gesto de OK: circulo polegar-indicador com os outros dedos esticados
        outros_esticados = int(med_esticado) + int(anl_esticado) + int(min_esticado)
        sinal_ok = outros_esticados >= 2 and _dist(pts_px[4], p8) < LIMIAR_OK_PALMAS * palma

        # 1. Direcao bruta do apontar
        dir_bruta: str | None = None
        if not sinal_ok and ind_esticado and nao_esticados >= 2 and norm_v >= LIMIAR_DEDO_ENCOLHIDO_PALMAS * palma:
            if abs(vx) >= 1.4 * abs(vy):
                dir_bruta = "direita" if vx > 0 else "esquerda"
            elif abs(vy) >= 1.4 * abs(vx):
                dir_bruta = "baixo" if vy > 0 else "cima"

        # 1b. Apontar com o polegar (punho fechado, dedao esticado para o lado): so esquerda/direita.
        # Ponta do dedao bem fora da mao, para nao confundir com o dedao dobrado por cima dos dedos.
        if dir_bruta is None and not sinal_ok and not ind_esticado and nao_esticados == 3:
            p2 = pts_px[2]
            p4 = pts_px[4]
            tx = p4[0] - p2[0]
            ty = p4[1] - p2[1]
            if (
                math.hypot(tx, ty) >= LIMIAR_POLEGAR_PALMAS * palma
                and _dist(p4, pts_px[9]) >= LIMIAR_POLEGAR_FORA_PALMAS * palma
                and abs(tx) >= 1.4 * abs(ty)
            ):
                dir_bruta = "direita" if tx > 0 else "esquerda"

        if dir_bruta is not None and self.inverter:
            if dir_bruta == "direita":
                dir_bruta = "esquerda"
            elif dir_bruta == "esquerda":
                dir_bruta = "direita"

        # 2. Pose do quadro
        if sinal_ok:
            pose = "ok"
        elif dir_bruta is not None:
            pose = "apontar"
        elif num_esticados <= 1 and not ind_esticado:
            pose = "punho"
        elif num_esticados >= 3:
            pose = "aberta"
        else:
            pose = "nenhuma"

        gesto_disparado: str | None = None
        progresso_fechar = 0.0

        # 3. Logica de ESCOLHER (gesto de OK parado; o evento continua se chamando "fechar")
        if pose == "ok":
            self._quadros_nao_punho_rearm = 0
            if self._t_inicio_punho is None:
                self._t_inicio_punho = t
            self._frames_punho.append((t, centro_px, palma))

            while len(self._frames_punho) > 1 and (t - self._frames_punho[1][0]) > PUNHO_S:
                self._frames_punho.popleft()

            tempo_punho = t - self._t_inicio_punho
            frames_janela = list(self._frames_punho)
            p_ref = frames_janela[0][1]
            desloc_max = max(_dist(p_ref, pt[1]) for pt in frames_janela)
            palma_ref = frames_janela[-1][2]
            parado = desloc_max < DESLOC_MAX_PUNHO_PALMAS * palma_ref

            if parado:
                progresso_fechar = 1.0 if self._disparou_fechar_neste_punho else min(1.0, max(0.0, tempo_punho / PUNHO_S))
            else:
                progresso_fechar = 0.0

            if tempo_punho >= (PUNHO_S - 1e-5) and parado:
                estava_nao_punho = (self._t_ultimo_nao_punho >= 0.0) and ((t - self._t_ultimo_nao_punho) <= JANELA_NAO_PUNHO_FECHAR_S)
                if estava_nao_punho and self._rearmado_fechar and (t >= self._cooldown_fechar_ate) and not self._disparou_fechar_neste_punho:
                    gesto_disparado = "fechar"
                    self._disparou_fechar_neste_punho = True
                    self._rearmado_fechar = False
                    self._cooldown_fechar_ate = t + COOLDOWN_FECHAR_S
        else:
            self._frames_punho.clear()
            self._t_inicio_punho = None
            self._disparou_fechar_neste_punho = False
            self._t_ultimo_nao_punho = t
            self._quadros_nao_punho_rearm += 1
            if self._quadros_nao_punho_rearm >= QUADROS_REARMAR_NAO_PUNHO:
                self._rearmado_fechar = True

        # 4. Logica de PASSO (apontando)
        if pose in ("ok", "punho"):
            self._dir_estavel = None
            self._t_inicio_dir = None
            self._t_ultimo_disparo = None
            self._cont_disparos = 0
            self._quadros_ruido_dir = 0
        else:
            if self._dir_estavel is None:
                if dir_bruta is not None:
                    self._dir_estavel = dir_bruta
                    self._t_inicio_dir = t
                    self._t_ultimo_disparo = None
                    self._cont_disparos = 0
                    self._quadros_ruido_dir = 0
            else:
                if dir_bruta == self._dir_estavel:
                    self._quadros_ruido_dir = 0
                else:
                    self._quadros_ruido_dir += 1
                    if self._quadros_ruido_dir > MAX_QUADROS_RUIDO_DIR:
                        if dir_bruta is not None:
                            self._dir_estavel = dir_bruta
                            self._t_inicio_dir = t
                            self._t_ultimo_disparo = None
                            self._cont_disparos = 0
                            self._quadros_ruido_dir = 0
                        else:
                            self._dir_estavel = None
                            self._t_inicio_dir = None
                            self._t_ultimo_disparo = None
                            self._cont_disparos = 0
                            self._quadros_ruido_dir = 0

            if gesto_disparado is None and self._dir_estavel is not None and self._quadros_ruido_dir == 0:
                assert self._t_inicio_dir is not None
                tempo_estavel = t - self._t_inicio_dir
                if self._cont_disparos == 0:
                    # A camera perdeu o dedo por alguns quadros e a mesma direcao voltou logo:
                    # e o mesmo gesto, entao segue o ritmo da repeticao em vez de passar outra vez.
                    if (
                        self._dir_ultimo_passo == self._dir_estavel
                        and self._t_ultimo_passo is not None
                        and (t - self._t_ultimo_passo) < PRIMEIRA_REPETICAO_S
                    ):
                        self._cont_disparos = 1
                        self._t_ultimo_disparo = self._t_ultimo_passo
                    elif tempo_estavel >= (ESTAVEL_S - 1e-5):
                        gesto_disparado = self._dir_estavel
                        self._cont_disparos = 1
                        self._t_ultimo_disparo = t
                elif self._cont_disparos == 1:
                    assert self._t_ultimo_disparo is not None
                    if (t - self._t_ultimo_disparo) >= (PRIMEIRA_REPETICAO_S - 1e-5):
                        gesto_disparado = self._dir_estavel
                        self._cont_disparos = 2
                        self._t_ultimo_disparo = t
                else:
                    assert self._t_ultimo_disparo is not None
                    if (t - self._t_ultimo_disparo) >= (REPETICAO_S - 1e-5):
                        gesto_disparado = self._dir_estavel
                        self._cont_disparos += 1
                        self._t_ultimo_disparo = t

        if gesto_disparado in _OPOSICAO:
            self._dir_ultimo_passo = gesto_disparado
            self._t_ultimo_passo = t

        if self._dir_estavel is not None and pose not in ("ok", "punho"):
            apontando = self._dir_estavel
            if self._cont_disparos >= 1:
                progresso_passo = 1.0
            else:
                assert self._t_inicio_dir is not None
                progresso_passo = min(1.0, max(0.0, (t - self._t_inicio_dir) / ESTAVEL_S))
        else:
            apontando = None
            progresso_passo = 0.0

        st = self._montar_estado(
            visivel=True,
            pose=pose,
            mao=lado,
            x=cx_norm,
            y=cy_norm,
            t=t,
            gesto=gesto_disparado,
            apontando=apontando,
            progresso_passo=progresso_passo,
            progresso_fechar=progresso_fechar,
        )
        self._estado_interacao = st
        return st
