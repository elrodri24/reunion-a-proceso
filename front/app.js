/* Front de un proceso: ver, responder observaciones y editar a mano. No usa IA.
   Todo lo que cambia queda registrado y se copia en un bloque para que el agente lo aplique en Claude Code. */
{
const DATOS = JSON.parse($('datos').textContent), CL = 'front-proceso:' + DATOS.id;
const leerLS = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const ponerLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
/* pr: el proceso como va quedando. b0: cada versión como llegó, ya pasada por el editor, para comparar */
let pr = structuredClone(DATOS), b0 = {}, v = 'asis', antes = [], cambios = { lista: [], nuevos: [], tocados: [] }, problemas = [], movido = false, dl = null, sinGuardar = false, registro = [], previos = null;
const cerrado = () => v === 'asis' && !!pr.linea && !pr.reabierto, fijo = cerrado;
const deV = (q = v) => pr.obs.filter(o => !o.borrada && (o.v || 'asis') === q), abiertas = (q = v) => deV(q).filter(o => !o.lista), numObs = o => pr.obs.indexOf(o) + 1;
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`, S = x => String(x ?? '').trim();
const sinSignos = x => sinTilde(S(x)).replace(/[^a-z0-9]+/g, ' ').trim();
const fecha = f => new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });

/* ---------- Registro: qué cambió la persona desde que recibió esta versión ---------- */
const sinIds = t => t.replace(/ \((?:[A-Z][a-z]+_[\w]+|[a-z]+_?\d+)\)/g, '');
const parte = (x, y) => { const c = comparar(leer(x), leer(y)); if (!c.length) return null; const ns = Object.fromEntries([...leer(y).documentElement.attributes].filter(a => /^xmlns(:|$)/.test(a.name)).map(a => [a.name.slice(6), a.value])); return { ns, firma: firma(c), cambios: c }; };
const lineaNueva = () => !!pr.linea && pr.linea.fecha !== DATOS.linea?.fecha;
const obsCambiadas = () => pr.obs.flatMap((o, i) => {
  const d = DATOS.obs[i], n = i + 1, t = S(o.borrador);
  if (!d) return o.borrada ? [] : [{ a: 'nueva', tipo: o.tipo, paso: o.paso || null, texto: o.texto, ...(o.v ? { v: o.v } : {}), ...(t || S(o.respuesta) ? { t: t || S(o.respuesta) } : {}) }];
  if (o.borrada && !d.borrada) return [{ a: 'eliminar', n }];
  if (!!o.lista !== !!d.lista) return [o.lista ? o.descartada ? { a: 'descartar', n } : { a: 'levantar', n, t: S(o.respuesta) } : { a: 'reabrir', n, ...(t ? { t } : {}) }];
  return !o.lista && t !== S(d.borrador) && (t || S(d.borrador)) ? [{ a: 'responder', n, t }] : [];
});
const armarBloque = () => {
  const b = { version: 2, proceso: pr.id, rev: DATOS.rev }, asis = b0.asis && pr.asis !== b0.asis && parte(b0.asis, pr.asis), tobe = b0.tobe && pr.tobe !== b0.tobe && parte(b0.tobe, pr.tobe);
  if (asis) b.asis = asis;
  if (lineaNueva()) { const difiere = comparar(leer(pr.linea.xml), leer(pr.asis)).length; b.linea = { fecha: pr.linea.fecha, ...(difiere ? parte(b0.asis, pr.linea.xml) || { cambios: [], firma: firma([]), ns: {} } : {}) }; }
  if (!!pr.reabierto !== !!DATOS.reabierto) b.reabierto = !!pr.reabierto;
  if (tobe || pr.tobe && !DATOS.tobe) b.tobe = tobe || {};
  const m = Object.fromEntries(['asis', 'tobe'].filter(k => !!pr.movido?.[k] !== !!DATOS.movido?.[k]).map(k => [k, !!pr.movido?.[k]])); if (Object.keys(m).length) b.movido = m;
  const o = obsCambiadas(); if (o.length) b.obs = o;
  return b;
};
const corto = t => t.length > 90 ? t.slice(0, 88).trimEnd() + '…' : t;
const listar = b => {
  const L = [], mano = (k, x, y) => describir(leer(x), leer(y)).lista.filter((c, i, T) => !/^(Moví|Ajusté)/.test(c.t) || pr.arrastro?.[k] && T.findIndex(o => /^(Moví|Ajusté)/.test(o.t)) === i).forEach(c => L.push({ id: c.id, v: k, t: `${k === 'asis' ? 'AS IS' : 'TO BE'}: ${/^(Moví|Ajusté)/.test(c.t) ? 'Acomodé figuras o flechas a mano' : sinIds(c.t)}` }));
  if (b.asis) mano('asis', b0.asis, pr.asis);
  if (b.linea) L.push({ t: 'Fijé el AS IS como línea base' }); else if (b.reabierto) L.push({ t: 'Reabrí el AS IS' }); else if (b.reabierto === false) L.push({ t: 'Volví a cerrar el AS IS' });
  if (b.tobe) b.tobe.cambios ? mano('tobe', b0.tobe, pr.tobe) : L.push({ t: 'Empecé el TO BE como copia del AS IS' });
  for (const c of b.obs || []) L.push({ obs: c.n ? pr.obs[c.n - 1] : pr.obs.find(o => o.texto === c.texto), t: { responder: () => c.t ? `Respondí la ${c.n}: ${corto(c.t)}` : `Borré mi respuesta a la ${c.n}`, levantar: () => `Levanté la ${c.n} sin cambiar el diagrama: ${corto(c.t)}`, descartar: () => `Descarté la observación ${c.n}`, eliminar: () => `Eliminé la observación ${c.n}`, reabrir: () => `Reabrí la observación ${c.n}`, nueva: () => `Anoté: ${corto(c.texto)}${c.t ? ` Respuesta: ${corto(c.t)}` : ''}` }[c.a]() });
  return L;
};
const mensaje = (b, L) => {
  const j = JSON.stringify({ ...b, firma: crc(JSON.stringify(b)) }).replaceAll('},{"op"', '},\n{"op"').replaceAll('},{"a"', '},\n{"a"');
  return `Revisé el proceso «${pr.nombre}» en el front (versión ${DATOS.rev}). Aplica estos cambios.

Qué hice:
${L.map((x, i) => `${i + 1}. ${x.t}`).join('\n')}

Sigue el flujo B de CLAUDE.md. Si el bloque no quedó guardado solo, guárdalo sin modificarlo en salidas/cambios.json.

\`\`\`json
${j}
\`\`\``;
};
let texto1 = '';
const registrar = () => { const b = armarBloque(), hay = Object.keys(b).length > 3; registro = hay ? listar(b) : []; if (hay && !registro.length) registro = [{ t: 'Acomodé el dibujo' }]; texto1 = hay ? mensaje(b, registro) : ''; };

/* ---------- Guardado en este navegador, por si se cierra la página ---------- */
const guardar = () => {
  try { const q = g('canvas').viewbox(); pr.vista = { ...pr.vista, [v]: [q.x, q.y, q.width, q.height].map(Math.round) }; } catch {}
  pr.v = v; if (previos) return; sinGuardar = !ponerLS(CL, { rev: DATOS.rev, pr, b0, n: registro.length, texto: texto1 });
};
/* ---------- Taller: abrir una versión ---------- */
const xmlDe = q => pr[q];
let grande = true;
/* letra según el tamaño de las tareas; se espera la fuente para medir bien los textos */
const fuente = Promise.race([Promise.all(['500 15px Lexend', '600 15px Lexend'].map(f => document.fonts.load(f))).catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
const letras = xml => {
  const A = [...leer(xml).getElementsByTagNameNS(URI.bpmndi, 'BPMNShape')].map(e => hijos(e, 'Bounds')[0]).filter(b => b && +b.getAttribute('height') >= 60 && +b.getAttribute('height') <= 130 && +b.getAttribute('width') <= 260).map(b => +b.getAttribute('width')).sort((a, b) => a - b);
  grande = !A.length || A[A.length >> 1] >= 135; const T = g('textRenderer');
  T.getDefaultStyle().fontSize = grande ? 15 : 12; T.getExternalStyle().fontSize = grande ? 14 : 12;
};
const legible = () => grande ? .78 : .95;
const ponerXml = async (xml, vista) => {
  clearTimeout(espera); await fuente; letras(xml); await mod.importXML(xml); marcas = []; sel = null; guia('');
  if (vista) { const [x, y, width, height] = vista; g('canvas').viewbox({ x, y, width, height }); } else encuadrar(legible());
};
const entrar = async q => {
  document.body.classList.toggle('sinpanel', !panel); if (!mod) crearLienzo(); g('canvas').resized();
  decir(''); v = q; antes = []; nueva = null; obsAbierta = null; movido = !!pr.movido?.[q]; document.body.dataset.v = q; modo(''); $('aviso').hidden = true;
  try { await ponerXml(xmlDe(q), pr.vista?.[q]); } catch (e) { $('aviso').hidden = false; $('aviso').textContent = 'No se pudo dibujar el proceso. ' + e.message; return; }
  if (!b0[q]) b0[q] = (await mod.saveXML({ format: true })).xml;
  cajon(null); await revisar();
};
const PASIVO = { Agregué: 'Se agregó', Cambié: 'Se cambió', Quité: 'Se quitó', Conecté: 'Se conectó', Reconecté: 'Se reconectó', Pasé: 'Pasó', Enlacé: 'Se enlazó', Actualicé: 'Se actualizó' };
const comparado = () => {
  if (v !== 'tobe' || !pr.linea) return { lista: [], nuevos: [], tocados: [] };
  const d = describir(leer(pr.linea.xml), leer(pr.tobe)), lista = d.lista.filter(x => !/^(Moví|Ajusté)/.test(x.t)).map(x => { const k = Object.keys(PASIVO).find(k => x.t.startsWith(k)); return { ...x, t: ((k ? PASIVO[k] + x.t.slice(k.length) : x.t).replace(/ \((?:[A-Z][a-z]+_[\w]+|[a-z]+_?\d+)\)/g, '')) }; });
  const ids = new Set(lista.map(x => x.id)); return { lista, nuevos: d.nuevos, tocados: d.tocados.filter(i => ids.has(i)) };
};
let espera;
const revisar = async () => {
  const x = (await mod.saveXML({ format: true })).xml; pr[v] = x === b0[v] ? b0[v] : x;
  cambios = comparado(); problemas = revision();
  const p = reg().find(e => es(e, 'Participant')); if (p && nom(p)) pr.nombre = nom(p);
  marcar(); pintarTodo(); guardar();
};
const pintarTodo = () => { registrar(); pintarCabecera(); pintarRegistro(); pintarObs(); pintarCambios(); pintarFicha(); pintarBarra(); if (tab === 'roast') pintarRoast(); };
const marcar = () => {
  const c = g('canvas'), r = reg(), O = g('overlays');
  for (const [i, k] of marcas) if (r.get(i)) c.removeMarker(i, k);
  marcas = []; const pon = (i, k) => { if (r.get(i)) { marcas.push([i, k]); c.addMarker(i, k); } };
  carriles().filter(l => es(l, 'Lane')).sort((a, b) => a.y - b.y).forEach((l, i) => { pon(l.id, 'l' + i % 6); (bo(l).flowNodeRef || []).forEach(b => pon(b.id, 'r' + i % 6)); });
  nodos().forEach(e => { if (es(e, 'StartEvent')) pon(e.id, 'ini'); else if (es(e, 'EndEvent')) pon(e.id, 'ter'); });
  const M = v === 'tobe' ? cambios : DATOS.deClaude?.v === v ? DATOS.deClaude : { nuevos: [], tocados: [] }; M.nuevos.forEach(i => pon(i, 'nuevo')); M.tocados.forEach(i => pon(i, 'cambiado')); if (ver.traspasos) traspasos().forEach(f => pon(f.id, 'traspaso'));
  O.remove({ type: 'nota' }); O.remove({ type: 'nu' });
  const chapa = (e, k, t, tit, position, al) => { const d = h('button', { type: 'button', className: 'mk ' + (k === 'nota' ? 'adh' : k), title: tit, textContent: t }); d.onclick = al; O.add(e, k, { position, html: d, scale: { min: .6, max: 1.2 } }); };
  { const por = new Map(); for (const o of abiertas()) if (o.paso && r.get(o.paso)) por.set(o.paso, [...(por.get(o.paso) || []), o]); for (const [i, L] of por) L.forEach((o, k) => chapa(r.get(i), 'nota', String(numObs(o)), o.texto, es(r.get(i), 'Gateway') ? { top: -8, left: -12 - k * 26 } : { top: -12, right: 10 + k * 26 }, () => irObs(o))); }
  if (ver.numeros) for (const [i, n] of numeros()) chapa(r.get(i), 'nu', String(n), 'Actividad ' + n, { top: -10, left: -6 }, () => elegir(r.get(i)));
};
const pintarCabecera = () => {
  $('nombre').textContent = pr.nombre; document.title = pr.nombre;
  $('v-asis').setAttribute('aria-pressed', v === 'asis'); $('v-tobe').setAttribute('aria-pressed', v === 'tobe');
  const n = abiertas('asis').length;
  $('s-asis').textContent = pr.linea && !pr.reabierto ? `Línea base, ${fecha(pr.linea.fecha)}` : pr.reabierto ? 'Reabierto' : n ? `${n} por levantar` : 'Listo para fijar';
  $('s-tobe').textContent = !pr.linea ? 'Fija antes el AS IS' : v === 'tobe' ? (cambios.lista.length ? `${cambios.lista.length} ${cambios.lista.length === 1 ? 'cambio' : 'cambios'}` : 'Igual al AS IS') : pr.tobe ? 'En curso' : 'Empieza de una copia';
  $('v-tobe').classList.toggle('cerrado', !pr.linea);
  document.body.classList.toggle('fijo', fijo());
  const k0 = registro.length; $('copiar').disabled = !k0; $('copiarT').replaceChildren(k0 ? `Copiar ${k0}` : 'Copiar', h('span', { textContent: k0 === 1 ? ' cambio' : ' cambios' })); $('copiar').title = k0 ? 'Copiar tus cambios para pegarlos en Claude Code' : 'Aquí se registran tus cambios';
  const cerrado = !!pr.linea && !pr.reabierto, k = $('candado');
  k.classList.toggle('abierto', !cerrado); k.title = k.ariaLabel = cerrado ? 'Candado cerrado: el AS IS está fijado. Abrir para volver a editarlo' : 'Candado abierto. Cerrar para fijar la línea base AS IS';
  pintarPanel();
  $('sinGuardar').hidden = !sinGuardar;
};

/* ---------- Panel derecho: se puede ocultar ---------- */
let panel = leerLS('front-proceso-panel') !== false;
const pintarPanel = () => {
  const o = abiertas().length, n = o || (v === 'asis' ? 0 : cambios.lista.length), t = o || v === 'asis' ? 'Observaciones' : 'Cambios';
  document.body.classList.toggle('sinpanel', !panel); $('verPanel').hidden = panel; $('verPanel').textContent = n ? `${t} ${n}` : t; $('verPanel').ariaLabel = `Mostrar ${t.toLowerCase()}`;
};
const mostrarPanel = (a, foco) => { panel = a; ponerLS('front-proceso-panel', a); pintarPanel(); const lejos = g('canvas').viewbox().scale < .68; g('canvas').resized(); if (lejos) encuadrar(.05); if (foco) $(a ? 'ocultar' : 'verPanel').focus(); };

/* ---------- Lo que se va a enviar y lo que llegó ---------- */
const irA = x => { if (x.obs) return irObs(x.obs); const e = x.id && (!x.v || x.v === v) && reg().get(x.id); if (e) { elegir(e, true); acercar(e); } };
const items = L => h('ol', { className: 'lista' }, L.map(x => { const b = boton(x.t, () => irA(x)); b.disabled = !(x.obs && (x.obs.v || 'asis') === v || x.id && (!x.v || x.v === v) && reg().get(x.id)); return h('li', {}, b); }));
const abierto = { mios: false, claude: true };
const plegable = (k, t, L) => { const d = h('details', { open: abierto[k] }, h('summary', { textContent: t }), items(L)); d.ontoggle = () => { abierto[k] = d.open; }; return d; };
const pintarRegistro = () => {
  const P = $('p-registro'), C = DATOS.deClaude?.v === v ? DATOS.deClaude.lista : []; P.replaceChildren();
  if (registro.length) P.append(plegable('mios', `Tus cambios sin enviar (${registro.length})`, registro));
  if (C.length) P.append(plegable('claude', `Qué cambió Claude (${C.length})`, C));
  P.hidden = !P.children.length;
};
const volver = async () => { localStorage.removeItem(CL); pr = structuredClone(DATOS); b0 = {}; pr.v = v = pr.v === 'tobe' && pr.tobe ? 'tobe' : 'asis'; await entrar(v); decir('Volviste a la versión que te envió Claude.', 'nota'); };
const mostrarCopia = async (t, L) => {
  const ok = await alPortapapeles(t); $('copiarX').value = t; $('copiarX').hidden = ok; $('copiarL').replaceChildren(...L.map(x => h('li', { textContent: x.t }))); $('copiarL').hidden = !L.length;
  $('tCopiar').textContent = ok ? 'Cambios copiados' : 'Copia este texto'; $('copiarD').textContent = ok ? 'Pégalos en tu sesión de Claude Code. El agente los aplica, procesa tus respuestas, el revisor mira otra vez el proceso y recibes esta página actualizada.' : 'El navegador no dejó copiar solo. Selecciona el texto, cópialo con Ctrl + C y pégalo en Claude Code.';
  if (!$('dlgCopiar').open) $('dlgCopiar').showModal(); if (!ok) { $('copiarX').focus(); $('copiarX').select(); }
};

/* ---------- Observaciones ---------- */
const NOMOBS = { pregunta: 'Pregunta', contradiccion: 'Versiones distintas', supuesto: 'Supuesto por confirmar', propia: 'Anotada por ti' };
let obsAbierta = null, nueva = null, tg;
const luego = () => { clearTimeout(tg); tg = setTimeout(() => { registrar(); pintarCabecera(); pintarRegistro(); guardar(); }, 350); };
/* si el diagrama se ve muy chico, acerca la figura para poder leerla */
const acercar = e => { const c = g('canvas'), b = c.viewbox(); if (b.scale >= .68) return; const z = .85, w = b.outer.width / z, H = b.outer.height / z; c.viewbox({ x: Math.max(b.inner.x - 88 / z, e.x + e.width / 2 - w / 2), y: Math.max(b.inner.y - 76 / z, e.y + e.height / 2 - H * .4), width: w, height: H }); };
const irObs = o => { obsAbierta = o; if (!panel) mostrarPanel(true); pintarObs(); const e = o.paso && reg().get(o.paso); if (e) { elegir(e, true); acercar(e); } $('p-obs').querySelector('.nota.activa')?.scrollIntoView({ block: 'nearest' }); };
const nota = o => {
  const e = o.paso && reg().get(o.paso), a = o === obsAbierta && !fijo(), li = h('li', { className: 'nota' + (a ? ' activa' : '') + (o.reciente ? ' reciente' : '') });
  const cab = h('button', { type: 'button', className: 'cabNota', ariaExpanded: String(a) }, h('b', { textContent: numObs(o) }), h('span', { textContent: o.texto }));
  cab.onclick = () => { if (a) { obsAbierta = null; pintarObs(); } else irObs(o); };
  li.append(cab, h('p', { className: 'meta', textContent: (o.reciente ? 'Nueva. ' : '') + NOMOBS[o.tipo] + (e ? ` en «${rotulo(e)}»` : '') }));
  if (a || fijo()) o.citas.forEach(c => li.append(h('blockquote', { textContent: c })));
  if (a) {
    const t = h('textarea', { id: 'resp', rows: 2, value: o.borrador || '', placeholder: 'Escribe lo que te confirmaron' }), b = boton('Levantar sin cambiar el diagrama', () => { o.lista = true; o.descartada = false; o.respuesta = o.borrador.trim(); delete o.borrador; delete o.duda; obsAbierta = null; revisar(); });
    t.oninput = () => { o.borrador = t.value; delete o.reciente; if (o.duda) { delete o.duda; li.querySelector('.duda')?.remove(); } b.disabled = !t.value.trim(); luego(); }; b.disabled = !t.value.trim();
    li.append(h('label', {}, 'Respuesta', t), h('p', { className: 'meta', textContent: 'Claude la lleva al diagrama cuando pegues tus cambios.' }), h('div', { className: 'fila' }, b, boton(o.tipo === 'propia' ? 'Eliminar' : 'Descartar', () => { obsAbierta = null; if (o.tipo === 'propia') { o.borrada = true; } o.lista = o.descartada = true; revisar(); }, 'texto')));
  } else if ((o.borrador || '').trim()) li.append(h('p', { className: 'dada' }, h('b', { textContent: 'Tu respuesta: ' }), o.borrador.trim()));
  if (o.duda && !fijo()) li.append(h('p', { className: 'duda', textContent: 'Claude no la aplicó: ' + o.duda }));
  return li;
};
const pintarObs = () => {
  const P = $('p-obs'), y = $('panel').scrollTop, act = document.activeElement, foco = ['resp', 'nuevaT', 'nuevaR'].includes(act?.id) ? [act.id, act.selectionStart] : null, A = abiertas(), T = deV(), L = T.filter(o => o.lista); P.replaceChildren();
  $('tituloPanel').textContent = A.length ? cuantos(A.length, 'observación', 'observaciones') : v === 'tobe' ? 'TO BE' : T.length ? 'Todo levantado' : 'Sin observaciones';
  if (!fijo()) { P.append(h('div', { id: 'acciones' }, h('div', { className: 'par' }, nueva ? null : boton('Agregar observación', () => { const e = sel && reg().get(sel); nueva = { texto: '', resp: '', paso: e && esNodo(e) ? e.id : '' }; pintarObs(); $('nuevaT').focus(); })))); if (nueva) P.append(formNueva()); }
  if (A.length) P.append(h('ol', { className: 'notas' }, [...A.filter(o => o.reciente), ...A.filter(o => !o.reciente)].map(nota)));
  else if (v === 'asis') P.append(h('p', { className: 'suave', textContent: fijo() ? 'El AS IS quedó fijado sin dudas abiertas.' : 'Revisa el diagrama y fija la línea base cuando esté bien.' }));
  if (problemas.length && !fijo() && v === 'asis') P.append(h('h3', { textContent: 'Por corregir en el flujo' }), h('ul', { className: 'lista' }, problemas.map(r => { const b = boton(r.t, () => { const e = reg().get(r.id); if (e) elegir(e); }); b.disabled = !r.id; return h('li', {}, b); })));
  if (v === 'asis' && pr.otros?.length) P.append(h('details', {}, h('summary', { textContent: `Otros procesos mencionados (${pr.otros.length})` }), h('ul', { className: 'lista' }, pr.otros.map(t => h('li', {}, h('p', { textContent: t }))))));
  if (L.length) P.append(h('details', { open: !A.length && v === 'asis' }, h('summary', { textContent: `Levantadas (${L.length})` }), h('ul', { className: 'lista' }, L.map(o => h('li', {}, h('p', {}, h('b', { textContent: numObs(o) + '. ' }), o.texto), h('p', { className: 'suave', textContent: o.descartada ? 'Descartada' : o.respuesta ? 'Respuesta: ' + o.respuesta : 'Confirmada' }), fijo() ? null : boton('Reabrir', () => { o.lista = false; o.descartada = false; o.borrador = o.respuesta; revisar(); }, 'texto'))))));
  $('panel').scrollTop = y;
  const f = foco && $(foco[0]); if (f) { f.focus({ preventScroll: true }); try { f.setSelectionRange(foco[1], foco[1]); } catch {} }
};
const formNueva = () => {
  const t = h('textarea', { id: 'nuevaT', rows: 2, value: nueva.texto, placeholder: 'Por ejemplo: falta la validación del RUC' }), q = h('select', { id: 'nuevaP' }, h('option', { value: '', textContent: 'Todo el proceso' }), orden().filter(e => nom(e)).map(e => h('option', { value: e.id, textContent: nom(e) }))), a = h('textarea', { id: 'nuevaR', rows: 2, value: nueva.resp, placeholder: 'Déjalo vacío si aún falta confirmarlo' });
  q.value = nueva.paso; const f = h('form', { className: 'nota' }, h('label', {}, 'Observación', t), h('label', {}, 'Paso (o toca una figura del diagrama)', q), h('label', {}, 'Respuesta, si ya la tienes', a), h('div', { className: 'fila' }, h('button', { type: 'submit', className: 'main', textContent: 'Agregar observación' }), boton('Cancelar', () => { nueva = null; pintarObs(); }, 'texto')));
  const si = f.querySelector('[type=submit]'); si.disabled = !nueva.texto.trim(); t.oninput = () => { nueva.texto = t.value; si.disabled = !t.value.trim(); }; q.onchange = () => { nueva.paso = q.value; }; a.oninput = () => { nueva.resp = a.value; };
  f.onsubmit = e => { e.preventDefault(); if (!nueva.texto.trim()) return; const o = { tipo: 'propia', paso: nueva.paso || null, texto: nueva.texto.trim(), ...(v === 'tobe' ? { v } : {}), citas: [], lista: false, respuesta: '' }; if (nueva.resp.trim()) o.borrador = nueva.resp.trim(); pr.obs.push(o); nueva = null; revisar().then(() => $('p-obs').querySelector('.notas .nota:last-child')?.scrollIntoView({ block: 'nearest' })); };
  return f;
};
/* ---------- Roast: lo escribe el agente en Claude Code; aquí se lee y se pasa a observaciones ---------- */
const GRAVEDAD = { critica: 'Crítica', alta: 'Alta', media: 'Media', baja: 'Baja' };
const anotarNueva = (texto, paso, borrador) => { const k = sinSignos(texto); if (pr.obs.some(o => !o.borrada && sinSignos(o.texto) === k)) return; pr.obs.push({ tipo: 'propia', paso: paso && reg().get(paso) ? paso : null, texto, ...(v === 'tobe' ? { v } : {}), citas: [], lista: false, respuesta: '', ...(borrador ? { borrador } : {}) }); };
const yaEsta = t => pr.obs.some(o => !o.borrada && sinSignos(o.texto) === sinSignos(t));
const verRoast = () => { modo(''); cajon('roast'); };
const anotarRoast = L => { L.forEach(x => anotarNueva(x.sigue || x.problema, x.paso)); if (!panel) mostrarPanel(true); return revisar(); };
const pintarRoast = () => {
  const P = $('p-roast'), R = pr.roast?.[v]; P.replaceChildren(); if (!R) { if (tab === 'roast') cajon(null); return; }
  const angosto = innerWidth <= 820, libre = v === 'asis' && !fijo() ? R.L.filter(x => !yaEsta(x.sigue || x.problema)) : [];
  P.append(...[h('h2', { textContent: `Roast del ${v === 'asis' ? 'AS IS' : 'TO BE'}` }), R.viejo || registro.some(x => x.v === v) ? h('p', { className: 'suave', textContent: 'El proceso cambió después de esta crítica.' }) : null, R.veredicto ? h('p', { className: 'veredicto', textContent: R.veredicto }) : null].filter(Boolean));
  if (libre.length > 1) P.append(boton(`Pasar las ${libre.length} preguntas a observaciones`, () => anotarRoast(libre), 'main'));
  if (R.L.length) P.append(h('ol', {}, R.L.map(x => {
    const e = x.paso && reg().get(x.paso), li = h('li', { className: 'g-' + x.g }, h('p', { className: 'grav', textContent: 'Gravedad ' + GRAVEDAD[x.g].toLowerCase() }));
    if (e) li.append(boton(rotulo(e), () => { if (angosto) cajon(null); elegir(e, true); acercar(e); }, 'ir'));
    li.append(...[h('p', { textContent: x.problema }), x.consecuencia ? h('p', { textContent: x.consecuencia }) : null, x.sigue ? h('p', {}, h('b', { textContent: v === 'asis' ? 'Por confirmar: ' : 'Arreglo: ' }), x.sigue) : null].filter(Boolean));
    if (v === 'asis' && !fijo()) { const ya = yaEsta(x.sigue || x.problema), b = boton(ya ? 'Ya está en observaciones' : 'Pasar a observaciones', () => anotarRoast([x])); b.disabled = ya; li.append(b); }
    if (v === 'tobe' && x.sigue) { const ya = yaEsta(x.problema), b = boton(ya ? 'Pedido' : 'Pedir este arreglo', () => { anotarNueva(x.problema, x.paso, x.sigue); if (!panel) mostrarPanel(true); revisar(); }); b.disabled = ya; li.append(b); }
    return li;
  })));
  if (R.salva) P.append(h('p', {}, h('b', { textContent: 'Lo que se salva: ' }), R.salva));
};
/* dentro de la ficha de una figura */
const obsDe = e => {
  const d = h('div', { className: 'pila' }); if (fijo()) return d;
  const L = abiertas().filter(o => o.paso === e.id); if (L.length) d.append(h('h3', { textContent: 'Observaciones' }), ...L.map(o => { const b = boton('', () => irObs(o), 'mini libre'); b.append(h('b', { textContent: numObs(o) }), h('span', { textContent: o.texto })); return b; }));
  const t = h('input', { type: 'text', id: 'f-obs', placeholder: '¿Qué falta confirmar aquí?' }); const add = () => { const x = t.value.trim(); if (!x) return; pr.obs.push({ tipo: 'propia', paso: e.id, texto: x, ...(v === 'tobe' ? { v } : {}), citas: [], lista: false, respuesta: '' }); revisar(); };
  t.onkeydown = ev => { if (ev.key === 'Enter') add(); }; d.append(h('label', {}, 'Anotar una observación', h('div', { className: 'junto' }, t, boton('Anotar', add)))); return d;
};
/* ---------- Cambios frente a la línea base ---------- */
const pintarCambios = () => {
  const P = $('p-cambios'); P.replaceChildren(); P.hidden = v !== 'tobe'; if (v !== 'tobe') return;
  P.append(h('h3', { textContent: cambios.lista.length ? 'Qué cambia frente al AS IS' : 'Todavía es igual al AS IS' }), h('p', { className: 'suave', textContent: cambios.lista.length ? 'En verde en el diagrama. Toca uno para verlo.' : 'Edítalo aquí a mano o pide el cambio en Claude Code. Aquí se irá armando la lista.' }));
  if (cambios.lista.length) P.append(h('ol', { className: 'lista' }, cambios.lista.map(x => { const e = x.id && reg().get(x.id), b = boton(x.t, () => { elegir(e, true); }); b.disabled = !e; return h('li', {}, b); })));
  if (pr.ideas?.length) P.append(h('h3', { textContent: 'Ideas que salieron en la reunión' }), h('ul', { className: 'lista' }, pr.ideas.map(t => h('li', {}, h('p', { textContent: t }), yaEsta(t) ? h('p', { className: 'suave', textContent: 'Pedida' }) : boton('Pedir a Claude', () => { anotarNueva(t, null, 'Aplica esta idea al TO BE.'); revisar(); }, 'texto')))));
  if (problemas.length) P.append(h('h3', { textContent: 'Por corregir en el flujo' }), h('ul', { className: 'lista' }, problemas.map(r => { const b = boton(r.t, () => { const e = reg().get(r.id); if (e) elegir(e); }); b.disabled = !r.id; return h('li', {}, b); })));
};

/* ---------- Dibujo ---------- */
const ordenar = async vista => { const x = ordenarXml((await mod.saveXML({ format: true })).xml); if (!x) return false; const s = sel; await ponerXml(x, vista); const e = s && reg().get(s); if (e) elegir(e, true); return true; };
const deshacer = async () => {
  const s = g('commandStack'); if (s.canUndo()) return s.undo();
  if (antes.length) { const b = g('canvas').viewbox(), a = antes.pop(); await ponerXml(a.xml, [b.x, b.y, b.width, b.height]); movido = !!a.movido; pr.movido = { ...pr.movido, [v]: movido }; await revisar(); }
};

/* ---------- Barra ---------- */
const decir = (t, k = '') => { $('dicho').hidden = !t; $('dicho').dataset.k = k; $('dichoT').textContent = t; };
const pintarBarra = () => {
  const f = fijo(); $('agregarFig').hidden = f; $('barraFija').hidden = !f; $('verRoast').hidden = !pr.roast?.[v];
  const s = g('commandStack'); $('deshacer').disabled = f || !(s.canUndo() || antes.length); $('rehacer').disabled = f || !s.canRedo(); $('ordenar').disabled = f;
  if (f) $('fijaT').textContent = `Línea base fijada el ${fecha(pr.linea.fecha)}. El AS IS está protegido.`;
};
const modo = () => { abrirCatalogo(false); };
/* la ficha se abre sobre el diagrama solo cuando se pide */
const cajon = t => {
  tab = t || ''; $('cajon').hidden = !t; $('p-ficha').hidden = t !== 'ficha'; $('p-roast').hidden = t !== 'roast'; if (t === 'roast') pintarRoast();
  document.body.classList.toggle('concajon', !!t);
  if (t) { abrirCatalogo(false); $('p-' + t).scrollTop = 0; if (sel && t === 'ficha') enfocar(reg().get(sel)); }
  $('info').setAttribute('aria-expanded', t === 'ficha' && !sel);
};
/* junto a la figura elegida aparece el ícono de más información */
const pintarInfo = e => {
  const O = g('overlays'); O.remove({ type: 'info' }); if (!e || !reg().get(e.id)) return;
  const b = h('button', { type: 'button', className: 'mk info', title: `Más información de «${rotulo(e)}»`, ariaLabel: `Más información de «${rotulo(e)}»`, textContent: 'i' }); b.onclick = () => cajon('ficha');
  const w = e.waypoints, caja = w && { w: Math.max(...w.map(p => p.x)) - Math.min(...w.map(p => p.x)), h: Math.max(...w.map(p => p.y)) - Math.min(...w.map(p => p.y)) };
  O.add(e, 'info', { html: b, scale: { min: .7, max: 1.2 }, position: w ? { top: caja.h / 2 - 13, left: caja.w / 2 - 13 } : es(e, 'Lane') || es(e, 'Participant') ? { top: 8, left: 38 } : { bottom: 14, left: -12 } });
};

/* ---------- Línea base ---------- */
const fijarLinea = async () => { await revisar(); pr.linea = { xml: pr.asis, fecha: new Date().toISOString(), n: (pr.linea?.n || 0) + 1 }; pr.reabierto = false; obsAbierta = nueva = null; $('dlgFijar').close(); abrirCatalogo(false); decir(''); antes = []; guardar(); await revisar(); };
const alTobe = async () => {
  if (!pr.linea) { const k = $('candado'); k.classList.remove('llama'); void k.offsetWidth; k.classList.add('llama'); k.focus(); decir('Cierra el candado del AS IS para fijarlo y empezar el TO BE.', 'nota'); return; }
  if (v === 'tobe') return; guardar(); if (!pr.tobe) { pr.tobe = pr.linea.xml; pr.vista = { ...pr.vista, tobe: pr.vista?.asis }; } await entrar('tobe');
};

/* ---------- Lienzo ---------- */
const crearLienzo = () => {
  mod = new BpmnJS({ container: '#lienzo', textRenderer: { defaultStyle: { fontFamily: 'Lexend, Arial, sans-serif', fontWeight: '500', lineHeight: 1.2 } }, bpmnRenderer: { defaultStrokeColor: '#12235c', defaultLabelColor: '#12235c' }, additionalModules: [{ translate: ['value', traducir] }] });
  g('commandStack').registerHandler('editor.lote', Lote);
  /* margen mínimo para que el texto de decisiones y eventos no se parta de más al dibujarse */
  const T = g('textRenderer'), limites = T.getExternalLabelBounds; T.getExternalLabelBounds = (b, t) => { const r = limites.call(T, b, t); return { ...r, x: r.x - 4, width: r.width + 8 }; };
  const F = g('elementFactory'), medidaBase = F.getDefaultSize; F.getDefaultSize = function (e, di) { const m = medidaBase.call(this, e, di); return grande && m.width === 100 && m.height === 80 ? { width: 150, height: 92 } : m; };
  const R = g('commandStack')._handlerMap?.['lane.updateRefs'], calc = R?._computeUpdates;
  if (calc) R._computeUpdates = function (...a) { const r = calc.apply(this, a), C = reg().filter(l => es(l, 'Lane') && l.parent); for (const u of r) { const f = reg().get(u.flowNode.id); if (!f?.label || !f.parent) continue; const x = f.x + f.width / 2, y = f.y + f.height / 2; u.add = C.filter(l => x > l.x && x < l.x + l.width && y > l.y && y < l.y + l.height).map(l => l.businessObject); } return r; };
  /* con la línea base fijada no se mueve ni se edita nada */
  mod.on(['shape.move.start', 'create.start', 'connect.start', 'global-connect.start', 'resize.start', 'connectionSegment.move.start', 'bendpoint.move.start', 'spaceTool.selection.start', 'element.dblclick', 'directEditing.activate'], 5000, () => fijo() ? false : undefined);
  mod.on('commandStack.canExecute', 5000, () => fijo() ? false : undefined);
  /* solo cuenta como acomodado a mano si la persona arrastró algo; al insertar, el editor abre espacio por su cuenta */
  mod.on(['shape.move.end', 'resize.end', 'connectionSegment.move.end', 'bendpoint.move.end'], () => { movido = true; pr.movido = { ...pr.movido, [v]: true }; pr.arrastro = { ...pr.arrastro, [v]: true }; });
  mod.on('commandStack.changed', () => { clearTimeout(espera); espera = setTimeout(revisar, 120); });
  mod.on('create.cleanup', () => guia(''));
  mod.on('canvas.viewbox.changed', () => { clearTimeout(mod.tv); mod.tv = setTimeout(guardar, 600); });
  mod.on('selection.changed', ({ newSelection: s }) => {
    let e = s.length === 1 ? s[0] : null; if (e?.type === 'label') e = e.labelTarget;
    if (conectando && e && e !== conectando && esNodo(e)) { const a = conectando; guia(''); if (g('rules').allowed('connection.create', { source: a, target: e })) setTimeout(() => { g('modeling').connect(a, e); }, 0); else { guia('No se pueden conectar esas dos figuras'); setTimeout(() => guia(''), 2500); } }
    const id = e?.id || null; if (id === sel) return; sel = id; pintarCatalogo(); pintarFicha(); pintarBarra(); $('p-ficha').scrollTop = 0; pintarInfo(e); if (!e && tab === 'ficha') cajon('ficha'); if (e && nueva && esNodo(e)) { nueva.paso = e.id; pintarObs(); }
  });
};

/* ---------- Botones ---------- */
$('copiar').onclick = async () => { await revisar(); if (texto1) await mostrarCopia(texto1, registro); };
$('copiarOk').onclick = () => $('dlgCopiar').close(); $('copiarOtra').onclick = () => mostrarCopia($('copiarX').value, [...$('copiarL').children].map(x => ({ t: x.textContent })));
$('previosC').onclick = async () => { const t = previos.texto; await mostrarCopia(t, (t.match(/^\d+\. .+$/gm) || []).map(x => ({ t: x.replace(/^\d+\. /, '') }))); $('previosC').textContent = 'Copiar otra vez'; $('previosD').textContent = 'Listo'; };
$('previosD').onclick = () => { previos = null; $('previos').hidden = true; guardar(); };
$('v-asis').onclick = async () => { if (v === 'asis') return candado(false); guardar(); await entrar('asis'); };
$('v-tobe').onclick = $('irTobe').onclick = alTobe;
$('info').onclick = () => { if (tab === 'ficha' && !sel) return cajon(null); g('selection').select(null); cajon('ficha'); };
$('cerrarCajon').onclick = () => cajon(null);
/* el candado del AS IS: cerrarlo fija la línea base, abrirlo la reabre */
const dialogo = (t, d, si, no, al) => { $('tFijar').textContent = t; $('fijarT').textContent = d; $('fijarSi').textContent = si; $('fijarNo').textContent = no; $('fijarSi').onclick = al; $('dlgFijar').showModal(); };
const candado = async directo => {
  if (v !== 'asis') { guardar(); await entrar('asis'); }
  if (fijo()) return dialogo('Abrir el candado del AS IS', 'Podrás editarlo otra vez.' + (pr.tobe ? ' Tu TO BE se conserva y se sigue comparando con la línea base anterior hasta que vuelvas a cerrar el candado.' : ''), 'Abrir y editar', 'Dejarlo cerrado', async () => { $('dlgFijar').close(); pr.reabierto = true; await revisar(); });
  const n = abiertas().length + problemas.length; if (!n && directo) return fijarLinea();
  dialogo('Fijar el AS IS como línea base', n ? [abiertas().length && `${abiertas().length} ${abiertas().length === 1 ? 'observación sin levantar' : 'observaciones sin levantar'}`, problemas.length && `${problemas.length} ${problemas.length === 1 ? 'punto por corregir' : 'puntos por corregir'} en el flujo`].filter(Boolean).join(' y ') + '. ' + (abiertas().some(o => S(o.borrador)) ? 'Hay respuestas que Claude todavía no llevó al diagrama: si fijas ahora, quedan anotadas sin cambiarlo. ' : '') + 'Puedes fijarlo igual y quedarán anotadas como dudas abiertas.' : 'No quedan dudas abiertas. El AS IS quedará protegido de cambios y podrás empezar el TO BE.', 'Cerrar candado y fijar', 'Seguir revisando', fijarLinea);
};
$('candado').onclick = () => candado(true);
$('ocultar').onclick = () => mostrarPanel(false, true); $('verPanel').onclick = () => mostrarPanel(true, true);
$('fijarNo').onclick = () => $('dlgFijar').close(); $('verRoast').onclick = verRoast; $('dichoC').onclick = () => decir('');
const ordenarYa = async () => { menu(false); const x0 = (await mod.saveXML({ format: true })).xml; if (await ordenar()) { antes.push({ xml: x0, movido }); movido = false; pr.movido = { ...pr.movido, [v]: false }; await revisar(); decir('Dibujo ordenado.', 'nota'); } else decir('Este diagrama tiene varios participantes o roles anidados. Ordénalo a mano.', 'nota'); };
$('ordenar').onclick = ordenarYa;
$('agregarFig').onclick = () => { modo(''); abrirCatalogo(true); }; $('cerrarCat').onclick = () => abrirCatalogo(false); $('figura').oninput = pintarCatalogo;
$('deshacer').onclick = deshacer; $('rehacer').onclick = () => g('commandStack').redo();
$('mas').onclick = () => g('zoomScroll').stepZoom(1); $('menos').onclick = () => g('zoomScroll').stepZoom(-1); $('ajustar').onclick = () => encuadrar(.05);
$('guiaNo').onclick = () => { if (g('dragging').context()) g('dragging').cancel(); guia(''); };
const MENUS = [['bDescargar', 'mDescargar'], ['bVer', 'mVer']];
const menu = a => MENUS.forEach(([b, m]) => { $(m).hidden = m !== a; $(b).setAttribute('aria-expanded', m === a); });
for (const [b, m] of MENUS) $(b).onclick = e => { e.stopPropagation(); menu($(m).hidden && m); };
document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { menu(false); if (conectando) guia(''); else if (!$('cajon').hidden) cajon(null); else if (!$('catalogo').hidden) abrirCatalogo(false); } });
for (const [id, k] of [['verTraspasos', 'traspasos'], ['verNumeros', 'numeros']]) $(id).onclick = e => { ver[k] = !ver[k]; e.target.setAttribute('aria-pressed', ver[k]); marcar(); menu(false); };
const archivo = x => `${sinTilde(pr.nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${v === 'asis' ? 'as-is' : 'to-be'}.${x}`;
const bajar = async (n, d) => { menu(false); try { if (dl) await dl.save({ filename: n, data: d }); else { const a = h('a', { href: URL.createObjectURL(d), download: n }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } } catch {} };
$('bajar').onclick = async () => bajar(archivo('bpmn'), new Blob([(await mod.saveXML({ format: true })).xml], { type: 'application/xml' }));
$('bajarPng').onclick = async () => bajar(archivo('png'), await png());
const copiado = async t => { menu(false); decir(await alPortapapeles(t) ? 'Copiado. Pégalo donde lo necesites.' : 'El navegador no dejó copiar.', 'nota'); };
$('copiarTabla').onclick = () => { const l = x => /[\t\n"]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; copiado([COLS, ...filas()].map(f => f.map(l).join('\t')).join('\n')); };
$('copiarObs').onclick = () => copiado(`Observaciones: ${pr.nombre}\n\n` + deV().map(o => { const e = o.paso && reg().get(o.paso); return `${numObs(o)}. ${o.texto}${e ? `\n   Paso: ${rotulo(e)}` : ''}${o.citas.map(c => '\n   ' + c).join('')}\n   ${o.lista ? (o.descartada ? 'Descartada' : 'Respuesta: ' + o.respuesta) : 'Por levantar'}`; }).join('\n\n'));


/* ---------- Arranque ---------- */
addEventListener('pagehide', () => { if (mod) guardar(); });
const arrancar = async () => {
  if (!window.BpmnJS) { $('aviso').hidden = false; $('aviso').textContent = 'No se pudo cargar el editor. Revisa tu conexión y recarga la página.'; return; }
  const d = leerLS(CL), nuevo = !d || d.rev !== DATOS.rev;
  if (d && !nuevo && d.n) { pr = d.pr; b0 = d.b0 || {}; }
  else if (d && nuevo && d.n && d.texto && !d.texto.includes(`"firma":"${DATOS.pegado || '-'}"`)) previos = d;
  if (d && nuevo) pr.vista = {};
  await entrar(pr.v === 'tobe' && pr.tobe ? 'tobe' : 'asis'); guardar();
  if (previos) { $('previos').hidden = false; $('previosT').textContent = `${previos.n === 1 ? 'Quedó 1 cambio' : `Quedaron ${previos.n} cambios`} sin enviar de la versión anterior.`; }
  if (!nuevo && d.n) decir(`Recuperé ${cuantos(d.n, 'cambio', 'cambios')} que no habías enviado.`, 'recuperado'); else if (nuevo && DATOS.que?.length) decir(DATOS.que.slice(-2).join(' '), 'nota');
  $('volver').hidden = false; if (DATOS.roastNuevo === v && nuevo) verRoast();
};
$('volver').onclick = () => { menu(false); if (!registro.length) return decir('No tienes cambios sin enviar.', 'nota'); dialogo('Descartar tus cambios', `Se pierden ${cuantos(registro.length, 'cambio', 'cambios')} sin enviar y vuelves a la versión que te envió Claude.`, 'Descartar y volver', 'Seguir editando', () => { $('dlgFijar').close(); volver(); }); };
/* fuera de claude.ai se descarga con un enlace normal; dentro, solo si la página puede guardar archivos */
if (!window.claude) $('bajar').hidden = $('bajarPng').hidden = false;
else window.claude.use?.('downloads').then(d => { if (d) { dl = d; $('bajar').hidden = $('bajarPng').hidden = false; } }).catch(() => {});
Object.assign(window, { fijo, obsDe, cajon, marcar });
arrancar();
}
