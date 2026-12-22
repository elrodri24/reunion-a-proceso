#!/usr/bin/env bash
# Comprueba el flujo del front con un proceso ficticio. No usa Claude ni gasta tokens.
set -euo pipefail
cd "$(dirname "$0")/.."
N=ejemplo-prueba
P="node scripts/proceso.mjs"
command -v node >/dev/null || { echo "Falta Node 20 o superior"; exit 1; }
command -v python3 >/dev/null || { echo "Falta Python 3"; exit 1; }
[ -e "base/$N" ] && { echo "Ya existe base/$N. Bórrala y repite."; exit 1; }
limpiar() { rm -rf "base/$N" "salidas/.respaldo/$N" "salidas/$N.json"; }
trap limpiar EXIT

$P texto reuniones/ejemplo-pago-proveedores.vtt >/dev/null
$P crear ejemplos/lectura-pago-proveedores.json --nombre "$N" --transcripcion salidas/ejemplo-pago-proveedores.txt
echo '{"resumen":"Agregué la validación del RUC.","acciones":[{"accion":"insertar","ref":"n1","tipo":"usuario","nombre":"Validar RUC del proveedor","despues_de":"p2","antes_de":"p3"}]}' > "salidas/$N.json"
$P cambiar "$N" "salidas/$N.json"
$P front "$N" >/dev/null
echo '{}' | python3 scripts/guardar-bloque.py
for f in lector-reunion agente-cambios agente-revisor agente-roast; do [ -f ".claude/agents/$f.md" ] || { echo "FALTA  .claude/agents/$f.md"; exit 1; }; done
echo
echo "OK. Mira el resultado en salidas/front-$N.html"
