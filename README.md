# De la reunión al proceso

Das la transcripción de una reunión y recibes un **front**: una página HTML con el proceso en BPMN, las observaciones por levantar y edición a mano. Los cambios con IA se piden en Claude Code; el front no usa IA.

## Uso, en Claude Code

Abre una sesión en este repositorio y escribe:

```
Procesa reuniones/ejemplo-pago-proveedores.vtt
```

1. Un agente lee la reunión y otro la revisa. Recibes el front con el AS IS y sus observaciones.
2. En el front respondes observaciones, editas a mano o anotas dudas. Todo queda registrado.
3. Pulsa **Copiar cambios** y pega en el chat.
4. El agente aplica tus ediciones, lleva tus respuestas al diagrama, el revisor agrega hasta 3 dudas nuevas y recibes el front actualizado.
5. Cuando el AS IS esté bien, cierra el candado: queda como línea base y sigues con el TO BE.

En cualquier momento puedes escribir en el chat:

| Pides | Qué pasa |
|---|---|
| `La constancia la envía cuentas por pagar` | Cambia el proceso con tus palabras |
| `Usa este correo como contexto` y subes un archivo | Lee lo nuevo y cambia lo que corresponda |
| `Revisa` | Entra el revisor |
| `Haz un roast` | Crítica dura, visible en el front |
| `Deshaz` | Vuelve a la versión anterior |
| `Guardar` | Sube `base/` a GitHub |

## Quién hace qué

| Subagente | Skill | Modelo |
|---|---|---|
| `lector-reunion` | `reunion-a-proceso-texto` | Opus |
| `agente-cambios` | `actualizar-proceso` y `cambiar-proceso` | Sonnet |
| `agente-revisor` | `revisar-proceso` | Opus |
| `agente-roast` | `roast-proceso` | Opus |

- **Para cambiar el modelo**, edita la línea `model:` en `.claude/agents/<nombre>.md` (`opus`, `sonnet` o `haiku`).
- **Para mejorar lo que hace una acción**, edita su `SKILL.md` en `.claude/skills/`.
- **No cambies** `scripts/ajustes.mjs` sin cambiar también el código: define el formato de respuesta.

## Comprobar que funciona

No usa Claude ni gasta tokens:

```bash
bash scripts/probar-front.sh
```

Necesita Node 20 o superior y Python 3.9 o superior. No hay que instalar nada más.

## Un proceso que ya tenías

Pide `Abre base/<proceso>/<archivo>.bpmn en el front`. Se crea una carpeta nueva en `base/` y tu archivo original no se toca.

## Carpetas

| Carpeta | Contenido |
|---|---|
| `base/<proceso>/` | AS IS, línea base, TO BE, observaciones y documento del proceso |
| `front/` | La página: diseño, edición y registro de cambios |
| `scripts/` | Lo que aplica los cambios sin IA |
| `reuniones/` y `salidas/` | Transcripciones y archivos de paso. No se suben a GitHub |

## Cuidado con los datos

Usa datos ficticios mientras sea una prueba. El front lleva dentro el proceso y las citas de la reunión: compártelo solo con quien deba verlos.

## Licencias

[bpmn-js](https://github.com/bpmn-io/bpmn-js) se carga desde jsDelivr y conserva su marca ([licencia](https://bpmn.io/license/)). `scripts/lib/xmldom/` es [xmldom](https://github.com/xmldom/xmldom) 0.9.8 (MIT).
