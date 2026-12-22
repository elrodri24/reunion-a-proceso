/* Ajustes y datos de cada acción: los mismos que usaba la página. Las instrucciones están en .claude/skills/ */
const TIPOS_PEDIDO = 'inicio, fin, tarea, usuario (persona con sistema), manual (sin sistema), automatica, envio, recepcion, espera (de tiempo), decision, paralelo';
const SOLO_ESTO = 'Trabajas dentro de este repositorio. Omite los pasos de la skill que pidan ejecutar otros comandos o guardar otros archivos: todo lo que necesitas está en los datos.';

const VOCABULARIO = `Traduce lo que haya que cambiar a acciones. Responde solo con un objeto JSON:
{"resumen":"qué hiciste, en una o dos frases y en pasado","pregunta":"","acciones":[...]}

Acciones disponibles (usa los id del proceso; a lo que crees ponle un "ref" nuevo como "n1" y úsalo como id después):
{"accion":"insertar","ref":"n1","tipo":"...","nombre":"...","despues_de":"id","antes_de":"id","rol":"id de rol"}  inserta en la flecha entre los dos pasos
{"accion":"rama","ref":"n2","tipo":"...","nombre":"...","despues_de":"id","condicion":"No","rol":"id de rol"}  crea una salida nueva desde un paso
{"accion":"conectar","de":"id","a":"id","condicion":""}
{"accion":"desconectar","de":"id","a":"id"}
{"accion":"condicion","de":"id","a":"id","condicion":"Sí"}
{"accion":"renombrar","id":"id de paso o rol","nombre":"..."}
{"accion":"tipo","id":"id","tipo":"..."}
{"accion":"mover_a_rol","id":"id","rol":"id de rol"}
{"accion":"crear_rol","ref":"r1","nombre":"..."}
{"accion":"eliminar","id":"id"}  si el paso tiene una entrada y una salida, el flujo se vuelve a unir solo
{"accion":"ficha","id":"id","campo":"hace|entrada|salida|sistema|regla|ejemplo","valor":"..."}
Tipos: ${TIPOS_PEDIDO}.`;

export const ACCIONES = {
  leer: {
    fijo: () => `- ${SOLO_ESTO}
- La persona ve el diagrama, lo corrige y lo aprueba en la página. No te detengas a pedir aprobación, no uses human-gate y no escribas la tabla ni el documento.
- Es el proceso tal como se trabaja HOY (AS IS). Si se habló de varios procesos, trabaja el principal y nombra los demás en "otros".
- Responde solo con un objeto JSON con esta forma exacta:
{"proceso":"nombre corto","roles":["Rol 1","Rol 2"],
"pasos":[{"id":"p1","tipo":"inicio","nombre":"...","rol":"Rol 1","sistema":"","minuto":"00:00:15","cita":"frase textual corta"}],
"flechas":[{"de":"p1","a":"p2","condicion":""}],
"observaciones":[{"tipo":"pregunta","paso":"p3","texto":"...","citas":["00:01:10 Rol: \\"frase textual\\""]}],
"ideas":["..."],"otros":["..."]}
- Tipos de paso: ${TIPOS_PEDIDO}.
- Un solo inicio. Toda decisión tiene dos o más salidas, cada una con su condición, y primero la del camino normal. Lo que se abre en paralelo se cierra con otro paralelo sin nombre.
- Dos ramas que se juntan pueden llegar directo al mismo paso, sin fila de unión.
- "cita" es textual, de 3 a 12 palabras. Si nadie lo dijo, déjala vacía y agrega una observación de tipo "supuesto" escrita como pregunta. "sistema" solo si lo nombraron.
- Las contradicciones, los supuestos y las preguntas abiertas van en "observaciones" (tipo "contradiccion", "supuesto" o "pregunta"): una duda por observación, solo lo que hace falta confirmar para dar por bueno el AS IS, las más importantes primero, máximo 12.
- "ideas": mejoras o cambios a futuro que se mencionaron; no los pongas en los pasos. Ordena los roles según aparecen en el proceso.
- Si el texto no describe ningún proceso, responde {"error":"explicación breve"}.`,
    datos: d => `Transcripción:\n${d.transcripcion}`
  },
  actualizar: {
    fijo: d => `${VOCABULARIO}

- Agrega al JSON "respuestas":[{"n":1,"estado":"aplicada","nota":""}] con una entrada por observación: "aplicada" si cambió algo, "sin_cambio" si solo confirma lo que ya está, "dudosa" si no alcanza. En ese caso escribe la pregunta corta en "nota".
- Deja "pregunta" vacía: las dudas van en "nota".${d.version === 'tobe' ? '\n- Es el TO BE: el proceso futuro. Donde las instrucciones dicen AS IS, entiende TO BE.' : ''}`,
    datos: d => `Observaciones respondidas:\n${d.pedido}\n\nProceso actual:\n${d.retrato}`
  },
  editar: {
    fijo: d => `${VOCABULARIO}

- Es el ${d.version === 'tobe' ? 'TO BE: el proceso futuro' : 'AS IS: cómo se trabaja hoy'}.
- Si hace falta preguntar, deja "acciones" vacío y escribe la pregunta en "pregunta". Si no hay nada que cambiar, deja "acciones" vacío y dilo en "resumen".${d.seleccion ? `\n- Figura seleccionada: ${d.seleccion}. «Esto», «aquí» o «este paso» se refieren a ella.` : ''}`,
    datos: d => `Pedido:\n${d.pedido}\n\nProceso actual:\n${d.retrato}`
  },
  revisar: {
    fijo: d => `- ${SOLO_ESTO} La revisión automática de lógica ya se ejecutó: sus avisos están en los datos.
- Responde solo con un objeto JSON:
{"observaciones":[{"tipo":"pregunta","paso":"id del paso","texto":"...","citas":["00:01:10 Rol: \\"frase textual\\""]}]}
- Los errores de lógica confirmados van primero, como observaciones de tipo "pregunta" que digan qué está mal y qué hay que decidir.
- "tipo": pregunta, contradiccion o supuesto. "paso" es un id del proceso, o "" si es de todo el proceso.
- Las respuestas levantadas son ciertas y mandan sobre la transcripción.
- ${d.tope}${d.version === 'tobe' ? '\n- Es el TO BE: el proceso futuro. Revisa si se sostiene; que difiera de la reunión no es un error.' : ''}`,
    datos: d => `Observaciones que ya existen:\n${d.ya || '(ninguna)'}\n\nAvisos automáticos de lógica:\n${d.avisos || '(ninguno)'}\n\nProceso actual:\n${d.retrato}${d.transcripcion ? '\n\nTranscripción:\n' + d.transcripcion : '\n\nNo hay transcripción.'}`
  },
  roast: {
    fijo: d => `- Es el ${d.version === 'tobe' ? 'TO BE: el proceso propuesto' : 'AS IS: el proceso tal como se trabaja hoy'}.
- Responde solo con un objeto JSON:
{"veredicto":"una o dos frases con filo","hallazgos":[{"gravedad":"critica","paso":"id del paso","problema":"...","consecuencia":"...","${d.version === 'tobe' ? 'arreglo' : 'pregunta'}":"..."}],"salva":"lo que sí está bien resuelto, en una frase"}
- "gravedad": critica, alta, media o baja. "paso" es un id del proceso, o "" si es de todo el proceso.${d.version === 'tobe' ? '\n- En "arreglo" usa nombres de pasos, no sus id.' : ''}`,
    datos: d => `Ya está anotado:\n${d.ya || '(nada)'}\n\nAvisos automáticos de lógica:\n${d.avisos || '(ninguno)'}${d.version === 'tobe' ? '\n\nCambios frente al AS IS:\n' + (d.cambios || '(ninguno todavía)') : ''}\n\nProceso:\n${d.retrato}${d.version !== 'tobe' && d.transcripcion ? '\n\nTranscripción:\n' + d.transcripcion : ''}`
  }
};
