#!/usr/bin/env python3
"""Aplica al .bpmn los cambios copiados desde el editor visual.

Uso: python3 scripts/aplicar-cambios.py salidas/cambios.json [--archivo ruta.bpmn] [--forzar]

Solo toca los elementos que cambiaron. No escribe nada si el bloque llegó
incompleto, si el diagrama cambió por otro lado o si el resultado queda roto.
Se puede ejecutar dos veces con el mismo bloque sin duplicar nada.
"""
import argparse
import json
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BPMN = "{http://www.omg.org/spec/BPMN/20100524/MODEL}"
DI = "{http://www.omg.org/spec/BPMN/20100524/DI}"
DC = "{http://www.omg.org/spec/DD/20100524/DC}"
NODOS = ("task", "Task", "Event", "Gateway", "subProcess", "SubProcess", "callActivity", "transaction")


def firma(cambios):
    lineas = []
    for c in cambios:
        attrs = c.get("attrs") or {}
        texto = ";".join(f"{k}={'' if attrs[k] is None else attrs[k]}" for k in sorted(attrs))
        lineas.append("|".join([c["op"], c["id"], c.get("en") or "", c.get("tras") or "", c.get("xml") or c.get("n") or "", texto]))
    return f"{zlib.crc32(unicodedata.normalize('NFC', chr(10).join(lineas)).encode()):08x}"


def local(e):
    return e.tag.rsplit("}", 1)[-1] if isinstance(e.tag, str) else ""


class Diagrama:
    def __init__(self, ruta, ns):
        self.ns = dict(ns)
        for _, (pref, uri) in ET.iterparse(ruta, events=["start-ns"]):
            self.ns.setdefault(pref, uri)
        for pref, uri in self.ns.items():
            ET.register_namespace(pref, uri)
        self.arbol = ET.parse(ruta, ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))
        self.raiz = self.arbol.getroot()

    def buscar(self, clave):
        """Devuelve (elemento, padre)."""
        if self.raiz.get("id") == clave or clave == "@" + local(self.raiz):
            return self.raiz, None
        for padre in self.raiz.iter():
            for e in padre:
                if not isinstance(e.tag, str):
                    continue
                if clave[0] == "~":
                    if e.tag in (DI + "BPMNShape", DI + "BPMNEdge") and e.get("bpmnElement") == clave[1:]:
                        return e, padre
                elif clave[0] == "@":
                    if local(e) == clave[1:]:
                        return e, padre
                elif e.get("id") == clave and not e.tag.startswith(DI + "BPMNShape") and not e.tag.startswith(DI + "BPMNEdge"):
                    return e, padre
        return None, None

    def fragmento(self, xml):
        decl = " ".join(f'xmlns{":" if p else ""}{p}="{u}"' for p, u in self.ns.items() if p != "xml")
        return ET.fromstring(f"<raiz {decl}>{xml}</raiz>")[0]

    def nombre_attr(self, nombre):
        if ":" in nombre:
            pref, resto = nombre.split(":", 1)
            return f"{{{self.ns[pref]}}}{resto}"
        return nombre


def poner_caja(e, texto):
    for k, v in zip(("x", "y", "width", "height"), texto.split(",")):
        e.set(k, v)


def posicion(e, numeros):
    """Cambia solo las coordenadas: '1972,571,100,80 [2307,638,86,27]' o '886,273 1220,273'."""
    cuerpo, _, etiqueta = numeros.partition("[")
    caja = next((h for h in e if local(h) == "Bounds"), None)
    if caja is not None:
        poner_caja(caja, cuerpo.strip())
    else:
        puntos = [h for h in e if local(h) == "waypoint"]
        lugar = list(e).index(puntos[0])
        for h in puntos:
            e.remove(h)
        for i, par in enumerate(cuerpo.split()):
            x, y = par.split(",")
            e.insert(lugar + i, ET.Element(puntos[0].tag, {"x": x, "y": y}))
    if etiqueta:
        # el editor escribe a veces la etiqueta vacía: se crea o se vacía según haga falta
        texto = next((h for h in e if local(h) == "BPMNLabel"), None)
        if texto is None:
            texto = ET.SubElement(e, DI + "BPMNLabel")
        numeros = etiqueta.rstrip("]").strip()
        if not numeros:
            for h in list(texto):
                texto.remove(h)
        else:
            poner_caja(texto[0] if len(texto) else ET.SubElement(texto, DC + "Bounds"), numeros)


def conexiones(e, texto):
    """Cambia solo las flechas que entran y salen: 'f1 f2>f3'."""
    for h in [h for h in e if local(h) in ("incoming", "outgoing")]:
        e.remove(h)
    lugar = sum(1 for h in e if local(h) in ("documentation", "extensionElements"))
    for tipo, ids in zip(("incoming", "outgoing"), texto.split(">")):
        for i in ids.split():
            h = ET.Element(BPMN + tipo)
            h.text = i
            e.insert(lugar, h)
            lugar += 1


def aplicar(d, cambios, forzar):
    conflictos, notas = [], []
    for c in cambios:
        if "antes" not in c:
            continue
        e, _ = d.buscar(c["id"])
        if e is None:
            continue
        validos = {c["antes"]}
        if c.get("xml"):
            validos.add(d.fragmento(c["xml"]).get("name", ""))
        if e.get("name", "") not in validos:
            conflictos.append(f"{c['id']}: el editor tenía «{c['antes']}» y el archivo tiene «{e.get('name', '')}»")
    if conflictos and not forzar:
        sys.exit("El diagrama cambió después de abrir el editor. No escribí nada.\n- " + "\n- ".join(conflictos)
                 + "\nVuelve a crear el editor con la versión actual, o usa --forzar para que ganen los cambios del editor.")

    for c in cambios:
        op, clave = c["op"], c["id"]
        e, padre = d.buscar(clave)
        if op == "quitar":
            if e is None:
                notas.append(f"{clave} ya no estaba")
            else:
                padre.remove(e)
        elif op == "atributos":
            if e is None:
                sys.exit(f"No encuentro {clave} en el archivo. No escribí nada.")
            for k, v in c["attrs"].items():
                k = d.nombre_attr(k)
                if v is None:
                    e.attrib.pop(k, None)
                else:
                    e.set(k, v)
        elif op in ("posicion", "conexiones"):
            if e is None:
                sys.exit(f"No encuentro {clave} en el archivo. No escribí nada.")
            (posicion if op == "posicion" else conexiones)(e, c["n"])
        elif op == "cambiar":
            if e is None:
                sys.exit(f"No encuentro {clave} en el archivo. No escribí nada.")
            padre[list(padre).index(e)] = d.fragmento(c["xml"])
        elif op == "agregar":
            nuevo = d.fragmento(c["xml"])
            if e is not None:
                notas.append(f"{clave} ya estaba; lo actualicé")
                padre[list(padre).index(e)] = nuevo
                continue
            caja, _ = d.buscar(c["en"])
            if caja is None:
                sys.exit(f"No encuentro {c['en']} en el archivo. No escribí nada.")
            hijos = list(caja)
            previo = d.buscar(c["tras"])[0] if c.get("tras") else None
            if previo is not None and previo in hijos:
                pos = hijos.index(previo) + 1
            elif c.get("tras"):
                pos = len(hijos)
            else:
                pos = sum(1 for h in hijos if local(h) in ("documentation", "extensionElements", ""))
            caja.insert(pos, nuevo)
        else:
            sys.exit(f"No conozco el cambio «{op}». No escribí nada.")
    return notas


def problemas(raiz):
    ids, repetidos = {}, []
    for e in raiz.iter():
        i = e.get("id")
        if i:
            if i in ids:
                repetidos.append(f"id repetido: {i}")
            ids[i] = e
    formas = {e.get("bpmnElement") for e in raiz.iter() if e.tag in (DI + "BPMNShape", DI + "BPMNEdge")}
    malos = repetidos
    for i, e in ids.items():
        if not e.tag.startswith(BPMN):
            continue
        t = local(e)
        if t in ("sequenceFlow", "messageFlow", "association"):
            for a in ("sourceRef", "targetRef"):
                if e.get(a) not in ids:
                    malos.append(f"{i}: {a} apunta a {e.get(a)}, que no existe")
        if (t == "sequenceFlow" or t.endswith(NODOS)) and i not in formas:
            malos.append(f"{i} no tiene dibujo")
    malos += [f"el dibujo de {f} no tiene elemento" for f in formas if f not in ids]
    for r in raiz.iter():
        if r.tag in (BPMN + "flowNodeRef", BPMN + "incoming", BPMN + "outgoing") and (r.text or "").strip() not in ids:
            malos.append(f"referencia a {r.text}, que no existe")
    return set(malos)


def main():
    p = argparse.ArgumentParser(description="Aplica los cambios copiados desde el editor visual.")
    p.add_argument("cambios")
    p.add_argument("--archivo", help="usa este .bpmn en vez del indicado en el bloque")
    p.add_argument("--forzar", action="store_true", help="ganan los cambios del editor si hay diferencias")
    a = p.parse_args()
    try:
        datos = json.loads(Path(a.cambios).read_text(encoding="utf-8"))
        cambios = datos["cambios"]
        esperado = datos["firma"]
    except (OSError, ValueError, KeyError) as err:
        sys.exit(f"No pude leer {a.cambios}: {err}. Copia el bloque otra vez desde el editor.")
    if firma(cambios) != esperado:
        sys.exit("El bloque no coincide con lo que generó el editor: se alteró o se cortó al copiarlo.\n"
                 "No escribí nada. Guarda el JSON exactamente como llegó, sin reescribirlo.")
    ruta = (RAIZ / (a.archivo or datos["archivo"])).resolve()
    if RAIZ not in ruta.parents or ruta.suffix not in (".bpmn", ".xml") or not ruta.is_file():
        sys.exit(f"No encuentro el diagrama {a.archivo or datos['archivo']} en este repositorio. Indícalo con --archivo.")

    d = Diagrama(ruta, datos.get("ns") or {})
    antes = problemas(d.raiz)
    notas = aplicar(d, cambios, a.forzar)
    nuevos = problemas(d.raiz) - antes
    if nuevos:
        sys.exit("El resultado tendría errores. No escribí nada.\n- " + "\n- ".join(sorted(nuevos)))
    ET.indent(d.arbol, "  ")
    texto = '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(d.raiz, encoding="unicode") + "\n"
    ET.fromstring(texto.encode())
    ruta.write_text(texto, encoding="utf-8")
    print(f"Listo: {len(cambios)} cambios aplicados en {ruta.relative_to(RAIZ).as_posix()}")
    for n in notas:
        print(f"- {n}")


if __name__ == "__main__":
    main()
