"""Trava de seguranca para TODOS os testes: nenhum teste pode bloquear, apagar ou desligar o PC.

Sem isto, o teste do botao "apagar tela" chamava LockWorkStation de verdade e o PC pedia a digital
no meio do trabalho.
"""
import ctypes

import pytest

from server import actions


@pytest.fixture(autouse=True)
def _pc_nunca_bloqueia(monkeypatch):
    monkeypatch.setattr(actions, "_bloquear_e_apagar_pc", lambda: None)
    user32 = getattr(getattr(ctypes, "windll", None), "user32", None)
    if user32 is not None:
        monkeypatch.setattr(user32, "LockWorkStation", lambda: 0, raising=False)
    # suspender/desligar/reiniciar: troca o comando por um que nao faz nada
    monkeypatch.setattr(actions, "ENERGIA", {k: (["cmd.exe", "/c", "rem"], msg) for k, (_, msg) in actions.ENERGIA.items()})
