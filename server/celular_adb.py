import os
import re
import subprocess
import threading
import time
import psutil
from typing import Dict, Any

_CACHE_RESOLUCAO: dict[str, tuple[float, int, int]] = {}
_CACHE_TTL_S = 30.0

PACOTE_DIGITAL = "ro.andreimircius.remotefingerauth"
PACOTE_FULLY = "de.ozerov.fully"


def pc_bloqueado() -> bool:
    """Return True if LogonUI.exe is running (PC locked)."""
    return any((p.info.get("name") or "").lower() == "logonui.exe" for p in psutil.process_iter(["name"]))


def abrir_no_celular(cfg: Dict[str, Any], pacote: str) -> bool:
    """Open an app on the Android device via adb monkey command."""
    adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
    serial = cfg.get("celular", {}).get("adb_serial") or ""
    base = [adb_bin, "-s", serial] if serial else [adb_bin]
    try:
        if ":" in serial:
            subprocess.run([adb_bin, "connect", serial], capture_output=True, timeout=8)
        r = subprocess.run(
            [
                *base,
                "shell",
                "monkey",
                "-p",
                pacote,
                "-c",
                "android.intent.category.LAUNCHER",
                "1",
            ],
            capture_output=True,
            text=True,
            timeout=10,
        )
        return r.returncode == 0 and "Events injected: 1" in r.stdout
    except Exception:
        return False


def acordar_celular(cfg: Dict[str, Any]) -> bool:
    """Send WAKEUP keyevent to wake the device. Does not toggle power state."""
    adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
    serial = cfg.get("celular", {}).get("adb_serial") or ""
    base = [adb_bin, "-s", serial] if serial else [adb_bin]
    try:
        # WAKEUP keycode 224
        r = subprocess.run(
            [
                *base,
                "shell",
                "input",
                "keyevent",
                "224",
            ],
            capture_output=True,
            timeout=8,
        )
        return r.returncode == 0
    except Exception:
        return False


_VIGIA_PAISAGEM: threading.Thread | None = None


def vigiar_paisagem(cfg: Dict[str, Any], intervalo_s: float = 2.0) -> None:
    """Mantem o celular sempre deitado, inclusive nos apps que pedem tela em pe.

    A janela de digital da Samsung (BiometricPrompt) religa o giro automatico e poe a tela
    em pe sempre que aparece; sem root nao da para impedir, entao o vigia trava de novo.
    `wm` faz a tela ignorar o pedido de orientacao dos apps (some ao reiniciar o celular).
    """
    global _VIGIA_PAISAGEM
    if os.environ.get("PAINEL_SO_VALIDAR") == "1" or (_VIGIA_PAISAGEM and _VIGIA_PAISAGEM.is_alive()):
        return
    adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
    serial = cfg.get("celular", {}).get("adb_serial") or ""
    base = [adb_bin, "-s", serial] if serial else [adb_bin]
    rot = int(cfg.get("celular", {}).get("rotacao_paisagem", 3))  # 1 ou 3: o lado em que o celular fica montado
    travar = (
        f"[ \"$(settings get system accelerometer_rotation)\" = 0 ] || settings put system accelerometer_rotation 0;"
        f" [ \"$(settings get system user_rotation)\" = {rot} ] || settings put system user_rotation {rot}"
    )
    forcar_apps = "wm fixed-to-user-rotation enabled; wm set-ignore-orientation-request true"

    def laco() -> None:
        ultima_forca = 0.0
        while True:
            try:
                cmd = travar
                if time.monotonic() - ultima_forca > 30:
                    cmd = f"{forcar_apps} >/dev/null; {travar}"
                    ultima_forca = time.monotonic()
                subprocess.run([*base, "shell", cmd], capture_output=True, timeout=8)
            except Exception:
                pass
            time.sleep(intervalo_s)

    _VIGIA_PAISAGEM = threading.Thread(target=laco, name="vigia-paisagem", daemon=True)
    _VIGIA_PAISAGEM.start()


def resolucao_tela(cfg: Dict[str, Any]) -> tuple[int, int]:
    """Consulta resolucao da tela via adb (com cache e rotacao) e fallback (2280, 1080)."""
    if os.environ.get("PAINEL_SO_VALIDAR") == "1":
        return (2280, 1080)
    adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
    serial = cfg.get("celular", {}).get("adb_serial") or ""
    chave = f"{adb_bin}|{serial}"
    agora = time.monotonic()
    cached = _CACHE_RESOLUCAO.get(chave)
    if cached and (agora - cached[0]) < _CACHE_TTL_S:
        return (cached[1], cached[2])

    base = [adb_bin, "-s", serial] if serial else [adb_bin]
    try:
        r = subprocess.run([*base, "shell", "wm size; dumpsys input | grep SurfaceOrientation"], capture_output=True, text=True, timeout=5)
        saida = r.stdout or ""
        m = re.search(r"(\d+)\s*x\s*(\d+)", saida)
        if m:
            dim1, dim2 = int(m.group(1)), int(m.group(2))
            menor, maior = min(dim1, dim2), max(dim1, dim2)
            m_rot = re.search(r"SurfaceOrientation:\s*(\d+)", saida)
            rot = int(m_rot.group(1)) if m_rot else 1
            res = (maior, menor) if rot in (1, 3) else (menor, maior)
            _CACHE_RESOLUCAO[chave] = (agora, res[0], res[1])
            return res
    except Exception:
        pass
    return (2280, 1080)


def toque_android(cfg: Dict[str, Any], x_norm: float, y_norm: float, longo: bool = False) -> bool:
    """Envia toque ou toque longo via adb."""
    if os.environ.get("PAINEL_SO_VALIDAR") == "1":
        return True
    try:
        w, h = resolucao_tela(cfg)
        x_clamped = max(0.0, min(1.0, float(x_norm)))
        y_clamped = max(0.0, min(1.0, float(y_norm)))
        px = int(round(x_clamped * (w - 1)))
        py = int(round(y_clamped * (h - 1)))
        adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
        serial = cfg.get("celular", {}).get("adb_serial") or ""
        base = [adb_bin, "-s", serial] if serial else [adb_bin]
        if longo:
            cmd = [*base, "shell", "input", "swipe", str(px), str(py), str(px), str(py), "550"]
        else:
            cmd = [*base, "shell", "input", "tap", str(px), str(py)]
        r = subprocess.run(cmd, capture_output=True, timeout=8)
        return r.returncode == 0
    except Exception:
        return False


def arrastar_android(cfg: Dict[str, Any], x0: float, y0: float, x1: float, y1: float, duracao_ms: int = 220) -> bool:
    """Envia gesto de arrastar/swipe via adb."""
    if os.environ.get("PAINEL_SO_VALIDAR") == "1":
        return True
    try:
        w, h = resolucao_tela(cfg)
        px0 = int(round(max(0.0, min(1.0, float(x0))) * (w - 1)))
        py0 = int(round(max(0.0, min(1.0, float(y0))) * (h - 1)))
        px1 = int(round(max(0.0, min(1.0, float(x1))) * (w - 1)))
        py1 = int(round(max(0.0, min(1.0, float(y1))) * (h - 1)))
        adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
        serial = cfg.get("celular", {}).get("adb_serial") or ""
        base = [adb_bin, "-s", serial] if serial else [adb_bin]
        cmd = [*base, "shell", "input", "swipe", str(px0), str(py0), str(px1), str(py1), str(int(duracao_ms))]
        r = subprocess.run(cmd, capture_output=True, timeout=8)
        return r.returncode == 0
    except Exception:
        return False


def motionevent_android(cfg: Dict[str, Any], acao: str, x_norm: float, y_norm: float) -> bool:
    """Envia input motionevent DOWN|MOVE|UP|CANCEL via adb (confirmado no Galaxy S10+)."""
    acao_up = str(acao).upper()
    if acao_up not in ("DOWN", "MOVE", "UP", "CANCEL"):
        return False
    if os.environ.get("PAINEL_SO_VALIDAR") == "1":
        return True
    try:
        w, h = resolucao_tela(cfg)
        px = int(round(max(0.0, min(1.0, float(x_norm))) * (w - 1)))
        py = int(round(max(0.0, min(1.0, float(y_norm))) * (h - 1)))
        adb_bin = str(cfg.get("caminhos", {}).get("adb", "adb"))
        serial = cfg.get("celular", {}).get("adb_serial") or ""
        base = [adb_bin, "-s", serial] if serial else [adb_bin]
        cmd = [*base, "shell", "input", "motionevent", acao_up, str(px), str(py)]
        r = subprocess.run(cmd, capture_output=True, timeout=8)
        return r.returncode == 0
    except Exception:
        return False
