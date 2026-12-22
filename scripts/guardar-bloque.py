#!/usr/bin/env python3
"""Guarda en salidas/cambios.json el bloque que la persona pega desde el front.

Lo ejecuta Claude Code al recibir cada mensaje (ver .claude/settings.json), así
Claude no tiene que volver a escribir el bloque. Si el mensaje no trae cambios
del front, no hace nada.
"""
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def main():
    try:
        mensaje = (json.load(sys.stdin).get("prompt") or "").replace("\r\n", "\n")
        for bloque in reversed(re.findall(r"```json\s*\n(.*?)\n\s*```", mensaje, re.S)):
            datos = json.loads(bloque)
            if {"proceso", "rev", "firma"} <= set(datos):
                break
        else:
            return
        destino = RAIZ / "salidas" / "cambios.json"
        destino.parent.mkdir(exist_ok=True)
        destino.write_text(bloque, encoding="utf-8")
        print("El bloque de cambios ya está guardado en salidas/cambios.json. No lo reescribas ni lo leas: sigue el flujo B de CLAUDE.md desde el paso 2.")
    except (ValueError, AttributeError, OSError):
        return  # Claude lo guarda a mano, como dice CLAUDE.md


if __name__ == "__main__":
    main()
