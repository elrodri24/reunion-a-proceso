/* Motor compartido con el editor: lectura del BPMN, comparación, edición y ficha */
const $ = id => document.getElementById(id);
const BPMN = 'http://www.omg.org/spec/BPMN/20100524/MODEL';

/* ---------- Textos del editor en español ---------- */
const ES = {
'Activate hand tool':'Mover el lienzo','Activate lasso tool':'Seleccionar varias figuras','Activate create/remove space tool':'Abrir o cerrar espacio','Activate global connect tool':'Conectar figuras',
'Create start event':'Agregar inicio','Create intermediate/boundary event':'Agregar evento intermedio','Create end event':'Agregar fin','Create gateway':'Agregar decisión','Create task':'Agregar tarea','Create expanded sub-process':'Agregar subproceso','Create data object reference':'Agregar documento','Create data store reference':'Agregar base de datos','Create pool/participant':'Agregar pool','Create group':'Agregar grupo',
'Append end event':'Seguir con un fin','Append gateway':'Seguir con una decisión','Append task':'Seguir con una tarea','Append intermediate/boundary event':'Seguir con un evento','Append receive task':'Seguir con una recepción','Append message intermediate catch event':'Seguir con espera de mensaje','Append timer intermediate catch event':'Seguir con espera de tiempo','Append conditional intermediate catch event':'Seguir con espera de condición','Append signal intermediate catch event':'Seguir con espera de señal','Append compensation activity':'Seguir con compensación',
'Add text annotation':'Agregar nota','Change element':'Cambiar tipo','Delete':'Eliminar','Connect to other element':'Conectar con otra figura','Connect using association':'Conectar con asociación','Connect using data input association':'Conectar documento',
'Add lane above':'Agregar carril arriba','Add lane below':'Agregar carril abajo','Divide into two lanes':'Dividir en dos carriles','Divide into three lanes':'Dividir en tres carriles','Align elements':'Alinear figuras','Align elements ':'Alinear figuras ','Distribute elements horizontally':'Distribuir en horizontal','Distribute elements vertically':'Distribuir en vertical',
'Task':'Tarea','User task':'Tarea de usuario','Manual task':'Tarea manual','Service task':'Tarea automática','Send task':'Envío','Receive task':'Recepción','Script task':'Tarea de script','Business rule task':'Regla de negocio','Call activity':'Llamada a otro proceso','Transaction':'Transacción',
'Sub-process':'Subproceso','Sub-process (collapsed)':'Subproceso (contraído)','Sub-process (expanded)':'Subproceso (expandido)','Event sub-process':'Subproceso de evento','Ad-hoc sub-process':'Subproceso ad hoc','Ad-hoc sub-process (collapsed)':'Subproceso ad hoc (contraído)','Ad-hoc sub-process (expanded)':'Subproceso ad hoc (expandido)',
'Exclusive gateway':'Decisión (un camino)','Parallel gateway':'Paralelo (todos los caminos)','Inclusive gateway':'Inclusiva (uno o más caminos)','Complex gateway':'Compleja','Event-based gateway':'Según evento',
'Start event':'Inicio','End event':'Fin','Intermediate throw event':'Evento intermedio','Message start event':'Inicio por mensaje','Timer start event':'Inicio por tiempo','Conditional start event':'Inicio por condición','Signal start event':'Inicio por señal','Message intermediate catch event':'Espera de mensaje','Message intermediate throw event':'Envío de mensaje','Timer intermediate catch event':'Espera de tiempo','Conditional intermediate catch event':'Espera de condición','Signal intermediate catch event':'Espera de señal','Signal intermediate throw event':'Envío de señal','Link intermediate catch event':'Enlace de entrada','Link intermediate throw event':'Enlace de salida','Escalation intermediate throw event':'Escalamiento','Compensation intermediate throw event':'Compensación','Message end event':'Fin con mensaje','Escalation end event':'Fin con escalamiento','Error end event':'Fin con error','Cancel end event':'Fin con cancelación','Compensation end event':'Fin con compensación','Signal end event':'Fin con señal','Terminate end event':'Fin total del proceso','Message boundary event':'Mensaje en el borde','Timer boundary event':'Tiempo en el borde','Error boundary event':'Error en el borde','Timer boundary event (non-interrupting)':'Tiempo en el borde (no interrumpe)','Message boundary event (non-interrupting)':'Mensaje en el borde (no interrumpe)',
'Sequence flow':'Flecha normal','Default flow':'Camino por defecto','Conditional flow':'Camino con condición','Data object reference':'Documento','Data store reference':'Base de datos','Collection':'Colección','Loop':'Repetición','Parallel multi-instance':'Varias a la vez','Sequential multi-instance':'Varias en secuencia','Empty pool/participant':'Pool vacío','Expanded pool/participant':'Pool con contenido','Empty pool/participant (removes content)':'Pool vacío (borra el contenido)','Participant multiplicity':'Varios participantes','Toggle non-interrupting':'Interrumpe o no interrumpe','Search in diagram':'Buscar en el diagrama','Open {element}':'Abrir {element}',
'element name':'elemento'
};
const traducir = (t, r) => (ES[t] || t).replace(/{([^}]+)}/g, (_, k) => (r && r[k]) || '{' + k + '}');

/* ---------- Lectura del XML ---------- */
const leer = x => new DOMParser().parseFromString(x, 'application/xml');
const CAJAS = new Set(['definitions', 'process', 'collaboration', 'laneSet', 'BPMNDiagram', 'BPMNPlane']);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
const attrs = e => [...e.attributes].filter(a => !/^xmlns(:|$)/.test(a.name));
const escribir = e => {
  const a = attrs(e).map(a => ` ${a.name}="${esc(a.value)}"`).join('');
  const h = e.children.length ? [...e.children].map(escribir).join('') : e.textContent.trim() ? esc(e.textContent) : '';
  return h ? `<${e.tagName}${a}>${h}</${e.tagName}>` : `<${e.tagName}${a}/>`;
};
const esCaja = e => CAJAS.has(e.localName);
const clave = e => /^BPMN(Shape|Edge)$/.test(e.localName) ? '~' + e.getAttribute('bpmnElement')
  : e.id ? e.id : esCaja(e) ? '@' + e.localName : null;
const indexar = doc => {
  const m = new Map();
  const ir = (caja, k) => { for (const h of caja.children) { const c = clave(h); if (!c) continue; m.set(c, { el: h, en: k }); if (esCaja(h)) ir(h, c); } };
  const r = doc.documentElement, k = clave(r);
  m.set(k, { el: r, en: null }); ir(r, k);
  return m;
};

/* ---------- Cambios exactos (los aplica scripts/aplicar-cambios.py) ---------- */
/* bpmn-js trabaja con posiciones enteras: medio píxel no es un cambio */
const entero = x => x.replace(/ (x|y|width|height)="(-?[\d.]+)"/g, (_, k, n) => ` ${k}="${Math.round(n)}"`);
/* Un cambio de posición viaja solo como números, y uno de conexiones solo como ids */
const nums = e => [...e.children].map(c => c.localName === 'waypoint' ? c.getAttribute('x') + ',' + c.getAttribute('y') : c.localName === 'Bounds' ? ['x', 'y', 'width', 'height'].map(k => c.getAttribute(k)).join(',') : c.localName === 'BPMNLabel' ? `[${nums(c)}]` : '').filter(Boolean).join(' ');
const hueso = (e, quita) => { const c = e.cloneNode(true); for (const x of [...c.getElementsByTagName('*')]) if (quita.test(x.localName)) x.remove(); return escribir(c).replace(/>\s+</g, '><'); };
const refs = (e, t) => [...e.children].filter(c => c.localName === t).map(c => c.textContent.trim()).join(' ');
const compacto = (id, v, h) => {
  if (id[0] === '~') return hueso(v, /^(Bounds|waypoint)$/) === hueso(h, /^(Bounds|waypoint)$/) ? { op: 'posicion', id, n: nums(h) } : null;
  return hueso(v, /^(incoming|outgoing)$/) === hueso(h, /^(incoming|outgoing)$/) ? { op: 'conexiones', id, n: refs(h, 'incoming') + '>' + refs(h, 'outgoing') } : null;
};
const comparar = (A, B) => {
  const a = indexar(A), b = indexar(B), ops = [];
  const antes = e => e.hasAttribute('name') ? { antes: e.getAttribute('name') } : {};
  for (const [k, v] of a) {
    const w = b.get(k);
    if (w && w.en === v.en) continue;
    if (v.en && !b.has(v.en) && a.has(v.en)) continue;
    ops.push({ op: 'quitar', id: k, ...antes(v.el) });
  }
  const ir = (caja, k) => {
    let tras = null;
    for (const h of caja.children) {
      const c = clave(h); if (!c) continue;
      const v = a.get(c);
      if (!v || v.en !== k) ops.push({ op: 'agregar', id: c, en: k, ...(tras ? { tras } : {}), xml: escribir(h) });
      else if (esCaja(h)) {
        const x = {}, p = Object.fromEntries(attrs(v.el).map(t => [t.name, t.value])), q = Object.fromEntries(attrs(h).map(t => [t.name, t.value]));
        for (const n of new Set([...Object.keys(p), ...Object.keys(q)])) if (p[n] !== q[n]) x[n] = q[n] ?? null;
        if (Object.keys(x).length) ops.push({ op: 'atributos', id: c, attrs: x });
        ir(h, c);
      } else { const x = escribir(h); if (entero(x) !== entero(escribir(v.el))) ops.push(compacto(c, v.el, h) || { op: 'cambiar', id: c, ...antes(v.el), xml: x }); }
      tras = c;
    }
  };
  ir(B.documentElement, clave(B.documentElement));
  return ops;
};
const crc = s => {
  let c = -1;
  for (const b of new TextEncoder().encode(s)) { c ^= b; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); }
  return ((c ^ -1) >>> 0).toString(16).padStart(8, '0');
};
const firma = ops => crc(ops.map(o => [o.op, o.id, o.en || '', o.tras || '', o.xml || o.n || '',
  Object.keys(o.attrs || {}).sort().map(k => k + '=' + (o.attrs[k] ?? '')).join(';')].join('|')).join('\n').normalize('NFC'));

/* ---------- Lista de cambios en palabras ---------- */
const TIPO = { task:'tarea', userTask:'tarea de usuario', manualTask:'tarea manual', serviceTask:'tarea automática', sendTask:'tarea de envío', receiveTask:'tarea de recepción', scriptTask:'tarea de script', businessRuleTask:'regla de negocio', callActivity:'llamada a otro proceso', subProcess:'subproceso', transaction:'transacción', adHocSubProcess:'subproceso ad hoc', startEvent:'inicio', endEvent:'fin', intermediateCatchEvent:'espera', intermediateThrowEvent:'evento intermedio', boundaryEvent:'evento en el borde', exclusiveGateway:'decisión', parallelGateway:'compuerta paralela', inclusiveGateway:'compuerta inclusiva', eventBasedGateway:'compuerta según evento', complexGateway:'compuerta compleja', dataObjectReference:'documento', dataStoreReference:'base de datos', textAnnotation:'nota', group:'grupo', lane:'carril', participant:'pool' };
const DEF = { timer:'de tiempo', message:'de mensaje', signal:'de señal', error:'de error', conditional:'de condición', escalation:'de escalamiento', terminate:'total', link:'de enlace', compensate:'de compensación', cancel:'de cancelación' };
const mapa = doc => {
  const m = new Map(), carril = new Map();
  for (const e of doc.getElementsByTagNameNS(BPMN, '*')) if (e.id) m.set(e.id, e);
  for (const r of doc.getElementsByTagNameNS(BPMN, 'flowNodeRef')) carril.set(r.textContent.trim(), r.parentNode.getAttribute('name') || r.parentNode.id);
  const forma = new Map();
  for (const t of ['BPMNShape', 'BPMNEdge']) for (const e of doc.getElementsByTagNameNS('*', t)) {
    const n = [...e.children].find(c => c.localName === 'Bounds');
    forma.set(e.getAttribute('bpmnElement'), { flecha: t === 'BPMNEdge', caja: n ? entero(escribir(n)) : '', todo: entero(escribir(e)) });
  }
  return { m, carril, forma };
};
const tipo = e => {
  const d = [...e.children].find(c => /EventDefinition$/.test(c.localName));
  return (TIPO[e.localName] || e.localName) + (d ? ' ' + (DEF[d.localName.replace('EventDefinition', '')] || '') : '');
};
const texto = e => e.localName === 'textAnnotation' ? (e.textContent.trim() || '') : (e.getAttribute('name') || '');
const describir = (A, B) => {
  const a = mapa(A), b = mapa(B), L = [], nuevos = [], tocados = [];
  const q = (o, id) => { const e = o.m.get(id); if (!e) return '(sin conexión)'; const t = texto(e).replace(/\s+/g, ' '); return t ? `«${t}»` : `${tipo(e)} sin nombre (${id})`; };
  const flecha = e => /^(sequenceFlow|messageFlow|association)$/.test(e.localName);
  const rot = (o, e) => `${q(o, e.getAttribute('sourceRef'))} → ${q(o, e.getAttribute('targetRef'))}`;
  const limpio = e => { const c = e.cloneNode(true); for (const h of [...c.children]) if (/^(incoming|outgoing|flowNodeRef|text|documentation|property|dataInputAssociation|dataOutputAssociation)$/.test(h.localName) || /EventDefinition$/.test(h.localName)) h.remove(); for (const n of ['name', 'default', 'sourceRef', 'targetRef']) c.removeAttribute(n); return escribir(c).replace(/^<[^\s>/]+/, '').replace(/<\/[^>]+>$/, ''); };
  const interesa = e => TIPO[e.localName] || flecha(e);
  for (const [id, e] of b.m) {
    if (!interesa(e)) continue;
    const v = a.m.get(id);
    if (!v) {
      nuevos.push(id);
      if (flecha(e)) {
        const s = e.getAttribute('sourceRef'), t = e.getAttribute('targetRef');
        if (e.localName === 'association' || !a.m.has(s) || !a.m.has(t)) continue;
        L.push({ id, t: `Conecté ${rot(b, e)}${texto(e) ? ` con la etiqueta «${texto(e)}»` : ''}` });
      } else {
        const f = [...b.m.values()].filter(x => x.localName === 'sequenceFlow');
        const de = f.filter(x => x.getAttribute('targetRef') === id).map(x => q(b, x.getAttribute('sourceRef')) + (texto(x) ? ` (${texto(x)})` : ''));
        const a2 = f.filter(x => x.getAttribute('sourceRef') === id).map(x => (texto(x) ? `${texto(x)}: ` : '') + q(b, x.getAttribute('targetRef')));
        L.push({ id, t: `Agregué ${tipo(e)} ${texto(e) ? `«${texto(e)}»` : 'sin nombre'} (${id})${b.carril.get(id) ? ` en ${b.carril.get(id)}` : ''}${de.length ? `, después de ${de.join(' y ')}` : ''}${a2.length ? `, sigue ${a2.join(' y ')}` : ''}` });
      }
      continue;
    }
    const n0 = L.length;
    if (texto(v) !== texto(e)) L.push({ id, t: flecha(e) ? `Cambié la etiqueta de ${rot(b, e)}: «${texto(v)}» por «${texto(e)}»` : `Cambié el nombre de ${tipo(e)}: «${texto(v)}» por «${texto(e)}» (${id})` });
    if (tipo(v) !== tipo(e) && !flecha(e)) L.push({ id, t: `Cambié el tipo de ${q(b, id)}: de ${tipo(v)} a ${tipo(e)} (${id})` });
    if (flecha(e) && (v.getAttribute('sourceRef') !== e.getAttribute('sourceRef') || v.getAttribute('targetRef') !== e.getAttribute('targetRef'))) {
      if (a.m.has(e.getAttribute('sourceRef')) && a.m.has(e.getAttribute('targetRef'))) L.push({ id, t: `Reconecté ${rot(a, v)}; ahora es ${rot(b, e)}` });
      else tocados.push(id);
    }
    if (a.carril.get(id) !== b.carril.get(id) && !flecha(e)) L.push({ id, t: `Pasé ${q(b, id)} de ${a.carril.get(id) || 'ningún carril'} a ${b.carril.get(id) || 'ningún carril'} (${id})` });
    if ((v.getAttribute('default') || '') !== (e.getAttribute('default') || '')) {
      const d = b.m.get(e.getAttribute('default'));
      if (d || a.m.has(id) && b.m.has(v.getAttribute('default'))) L.push({ id, t: d ? `En ${q(b, id)}, el camino por defecto ahora es ${rot(b, d)}` : `Quité el camino por defecto de ${q(b, id)}` });
    }
    const datos = (d, x) => new Set([...x.children].filter(c => /^data(In|Out)putAssociation$/.test(c.localName)).map(c => [...c.children].find(k => k.localName === (c.localName[4] === 'I' ? 'sourceRef' : 'targetRef'))?.textContent.trim()).filter(Boolean));
    const d0 = datos(a, v), d1 = datos(b, e);
    for (const i of d1) if (!d0.has(i)) L.push({ id, t: `Enlacé ${q(b, id)} con ${q(b, i)}` });
    for (const i of d0) if (!d1.has(i)) L.push({ id, t: `Quité el enlace de ${q(b, id)} con ${q(a, i)}` });
    const fa = leerFicha(docDe(v)), fb = leerFicha(docDe(e)), cf = CAMPOS.filter(([k]) => (fa[k] || '') !== (fb[k] || '')).map(c => c[1].toLowerCase());
    if (cf.length) L.push({ id, t: `Actualicé la ficha de ${flecha(e) ? rot(b, e) : q(b, id)}: ${cf.join(', ')} (${id})` });
    if (L.length === n0 && limpio(v) !== limpio(e)) L.push({ id, t: `Cambié otros datos de ${flecha(e) ? rot(b, e) : q(b, id)} (${id})` });
    if (L.length > n0) tocados.push(id);
  }
  for (const [id, e] of a.m) {
    if (!interesa(e) || b.m.has(id)) continue;
    if (flecha(e)) { if (e.localName !== 'association' && b.m.has(e.getAttribute('sourceRef')) && b.m.has(e.getAttribute('targetRef'))) L.push({ t: `Quité la conexión ${rot(a, e)}` }); }
    else L.push({ t: `Quité ${tipo(e)} ${texto(e) ? `«${texto(e)}»` : 'sin nombre'} (${id})` });
  }
  const mov = [], fl = [], tx = [];
  for (const [id, f] of b.forma) {
    const v = a.forma.get(id); if (!v || v.todo === f.todo) continue;
    (f.flecha ? fl : v.caja !== f.caja ? mov : tx).push(id);
  }
  if (mov.length) { const n = mov.map(i => q(b, i)); L.push({ id: mov[0], t: `Moví o cambié de tamaño ${mov.length === 1 ? n[0] : `${mov.length} figuras: ${n.slice(0, 6).join(', ')}${n.length > 6 ? ` y ${n.length - 6} más` : ''}`}` }); }
  if (fl.length) L.push({ id: fl[0], t: fl.length === 1 ? 'Ajusté el recorrido de 1 flecha' : `Ajusté el recorrido de ${fl.length} flechas` });
  if (tx.length) L.push({ id: tx[0], t: tx.length === 1 ? 'Ajusté la posición de 1 texto' : `Ajusté la posición de ${tx.length} textos` });
  return { lista: L, nuevos, tocados: [...tocados, ...mov] };
};

/* ---------- Ficha de cada actividad: vive en <bpmn:documentation>, así viaja con el .bpmn ---------- */
const CAMPOS = [['hace','Qué hace'],['entrada','Entrada'],['salida','Salida'],['sistema','Sistema'],['regla','Regla'],['ejemplo','Ejemplo'],['fuente','Fuente'],['origen','Origen'],['pendiente','Pendiente'],['responde','Quién responde']];
const ORIGENES = ['Confirmado', 'Deducido', 'Por definir'];
const leerFicha = t => {
  const f = {}; let k = 'hace';
  for (const l of (t || '').split('\n')) {
    const c = CAMPOS.find(([, n]) => l.toLowerCase().startsWith(n.toLowerCase() + ':'));
    if (c) { k = c[0]; f[k] = l.slice(c[1].length + 1).trim(); } else if (l.trim()) f[k] = f[k] ? f[k] + '\n' + l : l;
  }
  return f;
};
const escribirFicha = f => CAMPOS.filter(([k]) => (f[k] || '').trim()).map(([k, n]) => `${n}: ${f[k].trim()}`).join('\n');
const docDe = e => { const d = [...e.children].find(c => c.localName === 'documentation'); return d ? d.textContent : ''; };

/* ---------- Estado del lienzo ---------- */
let mod = null, sel = null, tab = '', conectando = null, quieto = false, marcas = [];
const ver = { traspasos: false, numeros: false };
const g = n => mod.get(n), reg = () => g('elementRegistry'), bo = e => e.businessObject;
const h = (t, p = {}, ...hs) => { const e = document.createElement(t); for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...hs.flat().filter(x => x !== null && x !== undefined && x !== false)); return e; };

/* ---------- Lectura del proceso ---------- */
const es = (e, t) => !!e && !!bo(e).$instanceOf && bo(e).$instanceOf('bpmn:' + t);
const esNodo = e => es(e, 'FlowNode') && e.type !== 'label' && !!e.parent;
const nodos = () => reg().filter(esNodo);
const flujos = () => reg().filter(e => e.type === 'bpmn:SequenceFlow');
const clase = e => bo(e).$type.slice(5);
const def = e => (bo(e).eventDefinitions || [])[0]?.$type.replace(/^bpmn:|EventDefinition$/g, '').toLowerCase() || '';
const nomTipo = e => { const t = clase(e), k = t[0].toLowerCase() + t.slice(1); return (TIPO[k] || k) + (def(e) ? ' ' + (DEF[def(e)] || '') : ''); };
const nom = e => { if (!e) return ''; const n = (es(e, 'TextAnnotation') ? bo(e).text : bo(e).name) || ''; return n.replace(/\s+/g, ' ').trim(); };
const rotulo = e => nom(e) || (es(e, 'Gateway') && salidas(e).length < 2 && entradas(e).length > 1 ? 'Unión de caminos' : `${nomTipo(e)} sin nombre`);
const ficha = e => leerFicha(bo(e).documentation?.[0]?.text);
const esActividad = e => es(e, 'Activity');
const carriles = () => { const l = reg().filter(e => es(e, 'Lane') && !e.children.some(c => es(c, 'Lane'))); return l.length ? l : reg().filter(e => es(e, 'Participant') && !!bo(e).processRef); };
const rol = e => { const l = carriles().find(c => es(c, 'Lane') ? (bo(c).flowNodeRef || []).includes(bo(e)) : e.parent === c); return l || null; };
const salidas = e => (e.outgoing || []).filter(f => f.type === 'bpmn:SequenceFlow');
const entradas = e => (e.incoming || []).filter(f => f.type === 'bpmn:SequenceFlow');
const traspasos = () => flujos().filter(f => { const a = rol(f.source), b = rol(f.target); return a && b && a !== b; });
const orden = () => {
  const v = new Set(), r = [], cola = nodos().filter(e => es(e, 'StartEvent') && e.parent?.type !== 'bpmn:SubProcess').sort((a, b) => a.y - b.y);
  const ir = e => { if (v.has(e)) return; v.add(e); r.push(e); const s = salidas(e), d = bo(e).default; for (const f of [...s].sort((a, b) => (bo(b) === d) - (bo(a) === d) || a.target.x - b.target.x)) ir(f.target); for (const b of e.attachers || []) ir(b); };
  cola.forEach(ir); nodos().sort((a, b) => a.x - b.x).forEach(ir);
  return r;
};
const numeros = () => new Map(orden().filter(esActividad).map((e, i) => [e.id, i + 1]));

/* ---------- Revisión ---------- */
const revision = () => {
  const r = [], p = (e, t, k) => r.push({ id: e?.id, t, k }), N = nodos();
  if (!N.some(e => es(e, 'StartEvent'))) p(null, 'El proceso no tiene inicio.', 'flujo');
  if (!N.some(e => es(e, 'EndEvent'))) p(null, 'El proceso no tiene fin.', 'flujo');
  const hayRoles = carriles().length > 0;
  for (const e of N) {
    const q = `«${rotulo(e)}»`, s = salidas(e), i = entradas(e), interno = es(e.parent, 'SubProcess');
    if (!nom(e) && (esActividad(e) || es(e, 'EndEvent') || (es(e, 'ExclusiveGateway') || es(e, 'InclusiveGateway')) && s.length > 1)) p(e, `Falta el nombre de ${nomTipo(e)}.`, 'flujo');
    if (es(e, 'ExclusiveGateway') || es(e, 'InclusiveGateway')) {
      if (s.length > 1) { const sin = s.filter(f => !nom(f)); if (sin.length) p(e, `${q} tiene ${sin.length === 1 ? 'una salida' : sin.length + ' salidas'} sin condición.`, 'flujo'); }
      else if (i.length < 2) p(e, `${q} tiene un solo camino: agrega otra salida o quítala.`, 'flujo');
    }
    const suelto = bo(e).triggeredByEvent, enlace = def(e) === 'link';
    if (!s.length && !es(e, 'EndEvent') && !interno && !suelto && !(enlace && es(e, 'IntermediateThrowEvent'))) p(e, `${q} no lleva a ningún paso.`, 'flujo');
    if (!i.length && !es(e, 'StartEvent') && !es(e, 'BoundaryEvent') && !interno && !suelto && !(enlace && es(e, 'IntermediateCatchEvent'))) p(e, `A ${q} no llega ninguna flecha.`, 'flujo');
    if (hayRoles && !rol(e) && !interno && !es(e, 'BoundaryEvent')) p(e, `${q} no está en ningún rol.`, 'flujo');
  }
  /* bloqueos, repeticiones y ciclos: logica.js */
  const T = N.filter(e => !es(e.parent, 'SubProcess')), ids = new Set(T.map(e => e.id)), tipo = e => es(e, 'ParallelGateway') ? 'and' : es(e, 'InclusiveGateway') || es(e, 'ComplexGateway') ? 'or' : es(e, 'Gateway') ? 'xor' : es(e, 'EndEvent') ? 'fin' : def(e) === 'link' ? 'enlace' : 'otro';
  const G = { nodos: T.map(e => ({ id: e.id, tipo: tipo(e), pegadoA: es(e, 'BoundaryEvent') ? e.host?.id : undefined, corta: bo(e).cancelActivity !== false })), flechas: flujos().filter(f => ids.has(f.source?.id) && ids.has(f.target?.id)).map(f => ({ id: f.id, de: f.source.id, a: f.target.id })) };
  for (const x of analizarFlujo(G)) { const e = reg().get(x.id); p(e, AVISO_LOGICA[x.clave](nom(e) ? `«${nom(e)}»` : es(e, 'ParallelGateway') ? 'la unión en paralelo' : `«${rotulo(e)}»`).replace(/^./, c => c.toUpperCase()), 'logica'); }
  return r;
};

/* ---------- Acciones de edición ---------- */
class Lote { preExecute(c) { c.hacer(); } execute() { return []; } revert() { return []; } }
const lote = f => { let r; g('commandStack').execute('editor.lote', { hacer: () => { r = f(); } }); return r; };
/* Catálogo de figuras: [grupo, [[figura, ícono, nombre, texto inicial, término BPMN]]]. +X es el tipo de evento; !x, una variante */
const CATALOGO = [
  ['Tareas', [
    ['Task', 'task', 'Tarea', 'Nueva tarea', 'task abstracta'],
    ['UserTask', 'user', 'Tarea de usuario', 'Nueva tarea', 'user task persona sistema'],
    ['ManualTask', 'manual', 'Tarea manual', 'Nueva tarea', 'manual task sin sistema'],
    ['ServiceTask', 'service', 'Tarea automática', 'Nueva tarea', 'service task servicio sistema robot'],
    ['SendTask', 'send', 'Envío', 'Enviar', 'send task mensaje correo'],
    ['ReceiveTask', 'receive', 'Recepción', 'Recibir', 'receive task mensaje'],
    ['BusinessRuleTask', 'business-rule', 'Regla de negocio', 'Aplicar regla', 'business rule task'],
    ['ScriptTask', 'script', 'Script', 'Ejecutar script', 'script task codigo'],
    ['CallActivity', 'call-activity', 'Llamar a otro proceso', 'Otro proceso', 'call activity reutilizar']]],
  ['Compuertas', [
    ['ExclusiveGateway', 'gateway-xor', 'Decisión', '¿Decisión?', 'exclusive gateway xor exclusiva'],
    ['ParallelGateway', 'gateway-parallel', 'Paralelo', '', 'parallel gateway and paralela'],
    ['InclusiveGateway', 'gateway-or', 'Inclusiva', '¿Qué aplica?', 'inclusive gateway or uno o mas'],
    ['EventBasedGateway', 'gateway-eventbased', 'Según evento', '', 'event based gateway'],
    ['ComplexGateway', 'gateway-complex', 'Compleja', '¿Condición?', 'complex gateway']]],
  ['Inicio', [
    ['StartEvent', 'start-event-none', 'Inicio', 'Inicio', 'start event'],
    ['StartEvent+Message', 'start-event-message', 'Al llegar un mensaje', 'Mensaje recibido', 'message start event correo'],
    ['StartEvent+Timer', 'start-event-timer', 'En una fecha u hora', 'Fecha programada', 'timer start event tiempo'],
    ['StartEvent+Conditional', 'start-event-condition', 'Al cumplirse una condición', 'Condición cumplida', 'conditional start event'],
    ['StartEvent+Signal', 'start-event-signal', 'Al recibir una señal', 'Señal recibida', 'signal start event']]],
  ['Intermedios', [
    ['IntermediateThrowEvent', 'intermediate-event-none', 'Hito', 'Hito', 'intermediate event'],
    ['IntermediateCatchEvent+Timer', 'intermediate-event-catch-timer', 'Espera de tiempo', 'Espera', 'timer intermediate event'],
    ['IntermediateCatchEvent+Message', 'intermediate-event-catch-message', 'Espera de mensaje', 'Mensaje recibido', 'message catch event'],
    ['IntermediateThrowEvent+Message', 'intermediate-event-throw-message', 'Envío de mensaje', 'Mensaje enviado', 'message throw event'],
    ['IntermediateCatchEvent+Conditional', 'intermediate-event-catch-condition', 'Espera de condición', 'Condición cumplida', 'conditional event'],
    ['IntermediateCatchEvent+Signal', 'intermediate-event-catch-signal', 'Espera de señal', 'Señal recibida', 'signal catch event'],
    ['IntermediateThrowEvent+Signal', 'intermediate-event-throw-signal', 'Emisión de señal', 'Señal emitida', 'signal throw event'],
    ['IntermediateThrowEvent+Escalation', 'intermediate-event-throw-escalation', 'Escalamiento', 'Escalar', 'escalation event'],
    ['IntermediateThrowEvent+Compensate', 'intermediate-event-throw-compensation', 'Compensación', 'Compensar', 'compensation event'],
    ['IntermediateCatchEvent+Link', 'intermediate-event-catch-link', 'Enlace: llega', 'A', 'link catch event conector pagina'],
    ['IntermediateThrowEvent+Link', 'intermediate-event-throw-link', 'Enlace: sale', 'A', 'link throw event conector pagina']]],
  ['En el borde de una tarea', [
    ['BoundaryEvent+Timer', 'intermediate-event-catch-timer', 'Se vence el plazo', 'Plazo vencido', 'boundary timer borde'],
    ['BoundaryEvent+Timer!n', 'intermediate-event-catch-non-interrupting-timer', 'Aviso de plazo (sin detener)', 'Aviso de plazo', 'boundary timer non interrupting borde'],
    ['BoundaryEvent+Error', 'intermediate-event-catch-error', 'Ocurre un error', 'Error', 'boundary error borde'],
    ['BoundaryEvent+Message', 'intermediate-event-catch-message', 'Llega un mensaje', 'Mensaje recibido', 'boundary message borde'],
    ['BoundaryEvent+Escalation', 'intermediate-event-catch-escalation', 'Se escala', 'Escalado', 'boundary escalation borde'],
    ['BoundaryEvent+Conditional', 'intermediate-event-catch-condition', 'Se cumple una condición', 'Condición cumplida', 'boundary conditional borde'],
    ['BoundaryEvent+Signal', 'intermediate-event-catch-signal', 'Llega una señal', 'Señal recibida', 'boundary signal borde']]],
  ['Fin', [
    ['EndEvent', 'end-event-none', 'Fin', 'Fin', 'end event'],
    ['EndEvent+Message', 'end-event-message', 'Fin con mensaje', 'Mensaje enviado', 'message end event'],
    ['EndEvent+Error', 'end-event-error', 'Fin con error', 'Error', 'error end event'],
    ['EndEvent+Terminate', 'end-event-terminate', 'Fin que detiene todo', 'Proceso detenido', 'terminate end event'],
    ['EndEvent+Escalation', 'end-event-escalation', 'Fin con escalamiento', 'Escalado', 'escalation end event'],
    ['EndEvent+Signal', 'end-event-signal', 'Fin con señal', 'Señal emitida', 'signal end event'],
    ['EndEvent+Compensate', 'end-event-compensation', 'Fin con compen\u00adsación', 'Compensar', 'compensation end event']]],
  ['Subprocesos', [
    ['SubProcess!c', 'subprocess-collapsed', 'Subproceso cerrado', 'Subproceso', 'collapsed subprocess'],
    ['SubProcess!e', 'subprocess-expanded', 'Subproceso abierto', 'Subproceso', 'expanded subprocess'],
    ['SubProcess!v', 'event-subprocess-expanded', 'Subproceso de evento', 'Subproceso de evento', 'event subprocess'],
    ['Transaction!e', 'transaction', 'Transacción', 'Transacción', 'transaction']]],
  ['Datos y notas', [
    ['DataObjectReference', 'data-object', 'Documento', 'Documento', 'data object dato archivo'],
    ['DataStoreReference', 'data-store', 'Base de datos', 'Sistema', 'data store sistema almacen'],
    ['TextAnnotation', 'text-annotation', 'Nota', 'Nota', 'text annotation comentario'],
    ['Group', 'group', 'Grupo', 'Grupo', 'group agrupar']]],
  ['Participantes', [
    ['Participant', 'participant', 'Otro proceso o empresa', 'Participante', 'pool participant piscina'],
    ['Lane', 'lane', 'Rol', 'Nuevo rol', 'lane carril area']]]
];
const FIGURA = new Map(CATALOGO.flatMap(([, L]) => L.map(f => [f[0], f])));
const icono = t => h('i', { className: 'bpmn-icon-' + (FIGURA.get(t)?.[1] || 'task'), ariaHidden: 'true' });
const forma = t => {
  const [, type, , d, , v] = /^(\w+)(\+(\w+))?(!(\w))?$/.exec(t);
  return { type: 'bpmn:' + type, ...(d ? { eventDefinitionType: `bpmn:${d}EventDefinition`, ...(d === 'Link' ? { eventDefinitionAttrs: { name: 'A' } } : {}) } : {}),
    ...(type === 'BoundaryEvent' ? { cancelActivity: v !== 'n' } : v ? { isExpanded: v !== 'c' } : {}), ...(v === 'v' ? { triggeredByEvent: true } : {}) };
};
const NUEVOS = ['Task', 'UserTask', 'ExclusiveGateway', 'IntermediateCatchEvent+Timer', 'SendTask', 'EndEvent'].map(t => { const f = FIGURA.get(t); return [t, f[2], f[3]]; });
/* figuras que se pueden encadenar con una flecha, y las que se enlazan con una línea de puntos */
const encadena = t => /^(\w*Task|CallActivity|\w+Gateway|Intermediate\w+|EndEvent)/.test(t) && t !== 'IntermediateCatchEvent+Link' || t === 'SubProcess!c';
const acompana = t => /^(DataObjectReference|DataStoreReference|TextAnnotation)$/.test(t);
const enBorde = (e, t, nombre) => lote(() => {
  const n = (e.attachers || []).filter(a => a.type !== 'label').length, s = g('elementFactory').createShape(forma(t));
  const b = g('modeling').createShape(s, { x: Math.round(e.x + e.width * [.82, .18, .5][n % 3]), y: Math.round(e.y + e.height) }, e, { attach: true });
  if (nombre) g('modeling').updateLabel(b, nombre);
  return b;
});
const acompanar = (e, t, nombre) => lote(() => { const n = g('autoPlace').append(e, g('elementFactory').createShape(forma(t))); g('modeling').updateLabel(n, nombre, t === 'TextAnnotation' ? { x: n.x, y: n.y, width: 100, height: 30 } : undefined); return n; });
/* qué hará un clic en el catálogo según lo que esté seleccionado */
const destino = t => {
  const e = sel && reg().get(sel); if (!e) return null;
  if (t === 'Lane') return es(e, 'Participant') || es(e, 'Lane') ? () => g('modeling').addLane(e, 'bottom') : null;
  if (e.waypoints) return es(e, 'SequenceFlow') && encadena(t) && !/^EndEvent|Link$/.test(t) ? n => insertar(e, t, n) : null;
  if (!esNodo(e)) return null;
  if (t.startsWith('BoundaryEvent')) return esActividad(e) ? n => enBorde(e, t, n) : null;
  if (acompana(t)) return n => acompanar(e, t, n);
  return encadena(t) && !es(e, 'EndEvent') && !(es(e, 'IntermediateThrowEvent') && def(e) === 'link') ? n => agregar(e, t, n) : null;
};
/* deja la figura en el cursor para soltarla donde la persona quiera */
const llevar = (ev, t) => {
  guia(t.startsWith('BoundaryEvent') ? 'Suéltala sobre el borde de una tarea (Esc para cancelar)' : /^(Participant|Group|TextAnnotation|Data)/.test(t) ? 'Haz clic donde va (Esc para cancelar)' : 'Suéltala dentro de un rol (Esc para cancelar)');
  const f = FIGURA.get(t), F = g('elementFactory'), s = t === 'Participant' ? F.createParticipantShape() : F.createShape(forma(t));
  if (f[3] && !/^(Group|TextAnnotation|Participant)$/.test(t)) bo(s).name = f[3];
  if (/^(SubProcess|Transaction)!(e|v)$/.test(t)) {
    const i = F.createShape({ type: 'bpmn:StartEvent', x: 40, y: 82, parent: s, ...(t.endsWith('v') ? { eventDefinitionType: 'bpmn:MessageEventDefinition' } : {}) });
    return g('create').start(ev, [s, i], { hints: { autoSelect: [s] } });
  }
  g('create').start(ev, s);
};
const usarFigura = (ev, t) => {
  const f = FIGURA.get(t), d = destino(t);
  if (d) { const n = d(f[3]); if (n) elegir(n); return; }
  if (t === 'Lane') { const l = carriles().at(-1), p = l || reg().find(e => es(e, 'Participant')); if (p) elegir(g('modeling').addLane(p, 'bottom')); return; }
  llevar(ev, t); if (innerWidth <= 820) abrirCatalogo(false);
};
const sinTilde = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const pintarCatalogo = () => {
  if ($('catalogo').hidden) return;
  const q = sinTilde($('figura').value.trim()), e = sel && reg().get(sel);
  $('ayudaCat').textContent = e && esNodo(e) && !es(e, 'EndEvent') ? `Un clic la agrega a «${rotulo(e)}». Arrástrala para ponerla en otro lugar.`
    : e && es(e, 'SequenceFlow') ? 'Un clic la inserta en la flecha elegida. Arrástrala para ponerla en otro lugar.' : 'Arrastra una figura al diagrama, o haz clic en ella y luego donde va.';
  const G = CATALOGO.map(([n, L]) => [n, L.filter(f => !q || sinTilde([n, f[2], f[4]].join(' ')).includes(q))]).filter(x => x[1].length);
  $('figuras').replaceChildren(...(G.length ? G.map(([n, L]) => h('section', {}, h('h3', { textContent: n }), h('div', { className: 'rejilla' }, L.map(([t, , nombre, , bpmn]) => {
    const b = h('button', { type: 'button', draggable: t !== 'Lane', title: nombre }, icono(t), h('span', { textContent: nombre }));
    b.onclick = ev => usarFigura(ev, t);
    b.ondragstart = ev => { ev.preventDefault(); llevar(ev, t); };
    return b;
  })))) : [h('p', { className: 'suave', textContent: 'No hay figuras con ese nombre.' })]));
};
const abrirCatalogo = a => {
  $('catalogo').hidden = !a; $('agregarFig').setAttribute('aria-expanded', a); document.body.classList.toggle('concatalogo', a);
  if (a) { cajon(null); pintarCatalogo(); enfocar(sel ? reg().get(sel) : null); if (innerWidth > 820) $('figura').focus(); }
};
const margen = w => w > 640 && !($('catalogo').hidden && $('cajon').hidden) ? 372 : 88;
const enfocar = e => {
  if (!e) return;
  /* lleva la figura al centro solo si está tapada o cerca del borde */
  const c = g('canvas'), v = c.viewbox(), z = v.scale, p = margen(v.outer.width);
  const f = e.waypoints ? { x: (e.waypoints[0].x + e.waypoints.at(-1).x) / 2, y: (e.waypoints[0].y + e.waypoints.at(-1).y) / 2, width: 0, height: 0 } : e;
  if (f.width * z > v.outer.width * .8) return;
  const x = (f.x - v.x) * z, y = (f.y - v.y) * z, w = f.width * z, h = f.height * z;
  if (x > p && x + w + 130 < v.outer.width && y > 20 && y + h + 150 < v.outer.height) return;
  const i = v.inner, tope = (q, ini, fin) => Math.max(ini, Math.min(q, Math.max(ini, fin)));
  c.viewbox({
    x: tope(f.x + f.width / 2 - v.width / 2, i.x - p / z, i.x + i.width + 140 / z - v.width),
    y: tope(f.y + f.height / 2 - v.height * .42, i.y - 76 / z, i.y + i.height + 170 / z - v.height), width: v.width, height: v.height });
};
const elegir = (e, silencio) => { if (!e) return; quieto = !!silencio; g('selection').select(e); quieto = false; enfocar(e); };
const insertar = (flecha, t, nombre) => lote(() => {
  const M = g('modeling'), s = forma(t), n = g('elementFactory').createShape(s), a = flecha.source, b = flecha.target;
  const ini = a.x + a.width, falta = n.width + 100 - (b.x - ini);
  if (falta > 0 && b.x > a.x) {
    let raiz = flecha.parent; while (raiz.parent && raiz.parent.parent) raiz = raiz.parent;
    const todos = []; const junta = e => { todos.push(e); (e.children || []).forEach(junta); }; junta(raiz);
    const corte = b.x - 5, d = Math.ceil(falta / 10) * 10, x = g('spaceTool').calculateAdjustments(todos, 'x', d, corte);
    M.createSpace(x.movingShapes, x.resizingShapes, { x: d, y: 0 }, 'e', corte);
  }
  const derecha = b.x > a.x, cx = derecha ? b.x - 50 - n.width / 2 : (ini + b.x) / 2, cy = b.y + b.height / 2;
  const nuevo = M.createShape(n, { x: Math.round(cx), y: Math.round(cy) }, flecha.parent), fin = flecha.target;
  if (!flecha.parent) return nuevo;
  M.reconnectEnd(flecha, nuevo, { x: nuevo.x + nuevo.width / 2, y: nuevo.y + nuevo.height / 2 });
  if (!es(nuevo, 'EndEvent') && !salidas(nuevo).length) M.connect(nuevo, fin);
  if (nombre) M.updateLabel(nuevo, nombre);
  return nuevo;
});
const agregar = (origen, t, nombre) => {
  const s = salidas(origen);
  if (s.length === 1 && !/^EndEvent|^IntermediateThrowEvent\+Link/.test(t)) return insertar(s[0], t, nombre);
  return lote(() => { const n = g('autoPlace').append(origen, g('elementFactory').createShape(forma(t))); if (nombre) g('modeling').updateLabel(n, nombre); return n; });
};
const pasarA = (e, c) => {
  const libre = y => !nodos().some(o => o !== e && o.x < e.x + e.width + 20 && o.x + o.width + 20 > e.x && o.y < y + e.height + 10 && o.y + o.height + 10 > y);
  const medio = c.y + (c.height - e.height) / 2, tope = Math.max(0, (c.height - e.height) / 2 - 10);
  let y = medio; for (let d = 0; d <= tope; d += 10) { if (libre(medio - d)) { y = medio - d; break; } if (libre(medio + d)) { y = medio + d; break; } }
  g('modeling').moveElements([e], { x: 0, y: Math.round(y - e.y) }, e.parent);
};
const cambiarFicha = (e, k, v) => {
  const f = { ...ficha(e), [k]: v }, t = escribirFicha(f);
  g('modeling').updateProperties(e, { documentation: t ? [g('moddle').create('bpmn:Documentation', { text: t })] : [] });
};

/* ---------- Dibujo: marcas sobre el lienzo ---------- */
const encuadrar = (minimo = .6) => {
  const c = g('canvas'), v = c.viewbox(), i = v.inner, w = v.outer.width, H = v.outer.height, p = margen(w);
  if (!w || !i.width) return;
  const z = Math.min(1, Math.max(minimo, Math.min((w - p - 20) / i.width, (H - 136) / i.height)));
  c.viewbox({ x: i.x - p / z, y: i.y - 52 / z, width: w / z, height: H / z });
};
const campo = (id, et, v, al, op = {}) => { const x = h(op.linea ? 'input' : 'textarea', { id, value: v || '', placeholder: op.ej || '', ...(op.linea ? { type: 'text' } : { rows: op.filas || 2 }) }); x.onchange = () => al(x.value); return h('label', {}, et, x); };
const lista1 = (id, et, ops, v, al) => { const x = h('select', { id }, ops.map(([k, t]) => h('option', { value: k, textContent: t }))); x.value = v; x.onchange = () => al(x.value); return h('label', {}, et, x); };
const boton = (t, al, c = '') => { const b = h('button', { type: 'button', textContent: t, className: c }); b.onclick = al; return b; };
const conIcono = (t, n, al) => { const b = boton(n, al); b.prepend(icono(t)); return b; };
const TIPOS = {
  Activity: [['Task', 'Tarea'], ['UserTask', 'Tarea de usuario (persona con sistema)'], ['ManualTask', 'Tarea manual (sin sistema)'], ['ServiceTask', 'Tarea automática'], ['SendTask', 'Envío'], ['ReceiveTask', 'Recepción'], ['BusinessRuleTask', 'Regla de negocio'], ['ScriptTask', 'Script'], ['CallActivity', 'Llamar a otro proceso']],
  Gateway: [['ExclusiveGateway', 'Decisión: un solo camino'], ['ParallelGateway', 'Paralelo: todos los caminos'], ['InclusiveGateway', 'Inclusiva: uno o más caminos'], ['EventBasedGateway', 'Según el evento que ocurra'], ['ComplexGateway', 'Compleja']],
  StartEvent: [['StartEvent', 'Inicio'], ['StartEvent+Message', 'Inicio al llegar un mensaje'], ['StartEvent+Timer', 'Inicio en una fecha u hora'], ['StartEvent+Conditional', 'Inicio al cumplirse una condición'], ['StartEvent+Signal', 'Inicio al recibir una señal']],
  EndEvent: [['EndEvent', 'Fin'], ['EndEvent+Message', 'Fin que envía un mensaje'], ['EndEvent+Error', 'Fin con error'], ['EndEvent+Terminate', 'Fin que detiene todo'], ['EndEvent+Escalation', 'Fin con escalamiento'], ['EndEvent+Signal', 'Fin con señal'], ['EndEvent+Compensate', 'Fin con compensación']],
  Event: [['IntermediateThrowEvent', 'Evento intermedio'], ['IntermediateCatchEvent+Timer', 'Espera de tiempo'], ['IntermediateCatchEvent+Message', 'Espera de mensaje'], ['IntermediateCatchEvent+Conditional', 'Espera de condición'], ['IntermediateThrowEvent+Message', 'Envío de mensaje'], ['IntermediateCatchEvent+Signal', 'Espera de señal'], ['IntermediateThrowEvent+Signal', 'Emisión de señal'], ['IntermediateThrowEvent+Escalation', 'Escalamiento'], ['IntermediateThrowEvent+Compensate', 'Compensación']]
};
const resumen = P => {
  const N = nodos(), A = N.filter(esActividad), T = traspasos();
  const org = ORIGENES.map(o => [o, A.filter(e => ficha(e).origen === o).length]).filter(x => x[1]);
  const pool = reg().find(e => es(e, 'Participant'));
  P.append(h('h2', { textContent: 'Todo el proceso' }), h('p', { className: 'suave', textContent: 'Haz clic en una figura para ver y completar su ficha.' }),
    h('dl', { className: 'cifras' }, [['Actividades', A.length], ['Decisiones', N.filter(e => es(e, 'Gateway') && salidas(e).length > 1).length], ['Roles', carriles().length], ['Traspasos', T.length]].map(([t, v]) => h('div', {}, h('dt', { textContent: t }), h('dd', { textContent: v })))));
  if (org.length) P.append(h('p', { className: 'suave', textContent: 'Origen de las actividades: ' + org.map(([o, n]) => `${n} ${o.toLowerCase()}`).join(', ') + '.' }));
  if (pool) P.append(campo('f-proceso', 'Nombre del proceso', nom(pool), v => g('modeling').updateLabel(pool, v), { linea: 1 }));
  const L = carriles();
  if (L.length && es(L[0], 'Lane')) P.append(h('h3', { textContent: 'Roles' }), ...L.map((l, i) => campo('f-rol-' + l.id, 'Rol ' + (i + 1), nom(l), v => g('modeling').updateLabel(l, v), { linea: 1 })));
  if (pool) P.append(boton('Agregar un rol', () => { const n = lote(() => { const x = g('modeling').addLane(pool, 'bottom'); g('modeling').updateLabel(x, 'Nuevo rol'); return x; }); elegir(n); }));
};
const conexiones = e => {
  const s = salidas(e), r = [h('h3', { textContent: 'Qué sigue' })];
  if (!s.length) r.push(h('p', { className: 'suave', textContent: 'Todavía no lleva a ningún paso.' }));
  for (const f of s) {
    const c = h('input', { type: 'text', id: 'f-lab-' + f.id, value: nom(f), placeholder: 'Sí, No…', ariaLabel: 'Condición hacia ' + rotulo(f.target) }); c.onchange = () => g('modeling').updateLabel(f, c.value);
    const q = boton('×', () => g('modeling').removeElements([f]), 'peligro'); q.title = 'Quitar esta conexión'; q.ariaLabel = 'Quitar la conexión hacia ' + rotulo(f.target);
    r.push(h('div', { className: 'salida' + (es(e, 'Gateway') || nom(f) ? '' : ' sola') }, ...(es(e, 'Gateway') || nom(f) ? [c] : []), boton(rotulo(f.target), () => elegir(f.target), 'enlace'), q));
  }
  if (s.length > 1 && (es(e, 'ExclusiveGateway') || es(e, 'InclusiveGateway'))) r.push(lista1('f-defecto', 'Camino por defecto', [['', 'Ninguno'], ...s.map(f => [f.id, (nom(f) ? nom(f) + ': ' : '') + rotulo(f.target)])], bo(e).default?.id || '', v => g('modeling').updateProperties(e, { default: v ? bo(reg().get(v)) : undefined })));
  r.push(boton('Conectar con otra figura', () => { conectando = e; guia(`Haz clic en la figura que sigue a «${rotulo(e)}»`); }));
  return r;
};
const fichaNodo = (P, e) => {
  const M = g('modeling'), f = ficha(e), r = rol(e), L = carriles(), act = esActividad(e);
  const grupo = act ? 'Activity' : es(e, 'Gateway') ? 'Gateway' : es(e, 'StartEvent') ? 'StartEvent' : es(e, 'EndEvent') ? 'EndEvent' : es(e, 'BoundaryEvent') ? '' : 'Event';
  const k = clase(e) + (def(e) ? '+' + def(e)[0].toUpperCase() + def(e).slice(1) : '');
  let T = TIPOS[grupo] || []; if (T.length && !T.some(t => t[0] === k)) T = [[k, nomTipo(e)[0].toUpperCase() + nomTipo(e).slice(1)], ...T];
  const c = (id, et, o) => campo('f-' + id, et, f[id], v => cambiarFicha(e, id, v), o);
  P.append(h('h2', { textContent: rotulo(e) }), campo('f-nombre', 'Nombre', nom(e), v => M.updateLabel(e, v)));
  const par = h('div', { className: 'dos' }); P.append(par);
  if (T.length) par.append(lista1('f-tipo', 'Tipo', T, k, v => { const d = bo(e).documentation; const n = g('bpmnReplace').replaceElement(e, { ...forma(v) }); if (d?.length && !bo(n).documentation?.length) g('modeling').updateProperties(n, { documentation: d }); elegir(n); }));
  if (L.length && !es(e, 'BoundaryEvent') && !es(e.parent, 'SubProcess')) par.append(lista1('f-rol', 'Rol', [...(r ? [] : [['', 'Sin rol']]), ...L.map(l => [l.id, nom(l) || l.id])], r?.id || '', v => { pasarA(e, reg().get(v)); enfocar(e); }));
  if (!es(e, 'EndEvent')) P.append(h('div', {}, h('h3', { textContent: 'Agregar después' }), h('div', { className: 'fila chicos' }, [...NUEVOS.map(([t, n, x]) => conIcono(t, n, () => { elegir(agregar(e, t, x)); const f = $('f-nombre'); f?.focus(); f?.select(); })), boton('Más figuras', () => abrirCatalogo(true))])));
  P.append(obsDe(e));
  if (act) P.append(c('hace', 'Qué hace', { filas: 3 }), h('div', { className: 'dos' }, c('entrada', 'Entrada'), c('salida', 'Salida')), c('sistema', 'Sistema', { linea: 1 }));
  const mas = h('details', { id: 'd-mas', open: !!detalles }, h('summary', { textContent: 'Regla, ejemplo, fuente y origen' }), c('regla', 'Regla'), c('ejemplo', 'Ejemplo'), c('fuente', 'Fuente'), lista1('f-origen', 'Origen', [['', 'Sin indicar'], ...ORIGENES.map(o => [o, o])], ORIGENES.includes(f.origen) ? f.origen : '', v => cambiarFicha(e, 'origen', v)));
  mas.ontoggle = () => { detalles = mas.open; }; P.append(mas);
  if (!es(e, 'EndEvent')) P.append(...conexiones(e));
  P.append(boton('Eliminar', () => { M.removeElements([e]); }, 'peligro'));
};
let detalles = false;
const pintarFicha = () => {
  const P = $('p-ficha'), a = document.activeElement, fo = P.contains(a) && a.id ? { id: a.id, v: a.value, i: a.selectionStart, j: a.selectionEnd } : null, y = P.scrollTop;
  P.replaceChildren();
  const e = sel && reg().get(sel);
  if (!e) resumen(P);
  else if (esNodo(e)) fichaNodo(P, e);
  else if (e.type === 'bpmn:SequenceFlow') {
    P.append(h('h2', { textContent: `${rotulo(e.source)} → ${rotulo(e.target)}` }), campo('f-nombre', 'Condición o etiqueta', nom(e), v => g('modeling').updateLabel(e, v), { linea: 1 }),
      h('h3', { textContent: 'Insertar en esta flecha' }), h('div', { className: 'fila chicos' }, [...NUEVOS.filter(n => n[0] !== 'EndEvent').map(([t, n, x]) => conIcono(t, n, () => elegir(insertar(e, t, x)))), boton('Más figuras', () => abrirCatalogo(true))]),
      boton('Eliminar flecha', () => g('modeling').removeElements([e]), 'peligro'));
  } else {
    const M = g('modeling'), rolS = es(e, 'Lane');
    P.append(h('h2', { textContent: rotulo(e) }), campo('f-nombre', rolS ? 'Nombre del rol' : es(e, 'Participant') ? 'Nombre del proceso' : 'Texto', nom(e), v => M.updateLabel(e, v)));
    if (rolS) P.append(h('p', { className: 'suave', textContent: `${(bo(e).flowNodeRef || []).filter(b => b.$instanceOf('bpmn:Activity')).length} actividades en este rol.` }));
    if (rolS || es(e, 'Participant')) P.append(h('div', { className: 'fila' }, ...(rolS ? [['Agregar rol arriba', 'top'], ['Agregar rol abajo', 'bottom']] : [['Agregar un rol', 'bottom']]).map(([t, d]) => boton(t, () => elegir(lote(() => { const x = M.addLane(e, d); M.updateLabel(x, 'Nuevo rol'); return x; }))))));
    if (!es(e, 'Participant')) P.append(boton('Eliminar', () => M.removeElements([e]), 'peligro'));
  }
  if (e) P.append(boton('Ver todo el proceso', () => g('selection').select(null), 'libre'));
  if (fijo()) { P.querySelectorAll('input,textarea,select').forEach(x => { x.disabled = true; }); P.querySelectorAll('button:not(.enlace):not(.libre)').forEach(b => b.remove()); P.querySelectorAll('h3').forEach(t => { if (/^(Agregar|Insertar)/.test(t.textContent)) t.remove(); }); }
  P.scrollTop = y;
  const x = fo && $(fo.id); if (x) { if (x.value !== fo.v && x.tagName !== 'SELECT') x.value = fo.v; x.focus({ preventScroll: true }); try { x.setSelectionRange(fo.i, fo.j); } catch {} }
};
const alPortapapeles = async (t, caja) => {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  const x = caja || document.body.appendChild(h('textarea', { value: t })); let ok = false;
  x.focus(); x.select(); try { ok = document.execCommand('copy'); } catch {}
  if (!caja) x.remove(); return ok;
};
/* ---------- Tabla del proceso ---------- */
const COLS = ['N.º', 'Rol', 'Tipo', 'Paso', 'Qué hace', 'Entrada', 'Salida', 'Sistema', 'Regla', 'Sigue a', 'Fuente', 'Origen', 'Pendiente'];
const filas = () => { const n = numeros(); return orden().map(e => { const f = ficha(e), t = nomTipo(e); return [n.get(e.id) || '', nom(rol(e)), t[0].toUpperCase() + t.slice(1), nom(e) || (es(e, 'Gateway') ? '(unión)' : ''), f.hace, f.entrada, f.salida, f.sistema, f.regla, salidas(e).map(s => (nom(s) ? nom(s) + ': ' : '') + (n.get(s.target.id) ? n.get(s.target.id) + '. ' : '') + rotulo(s.target)).join(' / '), f.fuente, f.origen, f.pendiente].map(x => String(x ?? '')); }); };

const png = async () => {
  const { svg } = await mod.saveSVG(), i = new Image(), u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/<svg[^>]*>/, m => m + `<style>${[...document.styleSheets].flatMap(h => { try { return [...h.cssRules]; } catch { return []; } }).map(c => c.cssText).filter(c => /^#lienzo \.(l\d|r\d|ini|ter|nuevo|cambiado)/.test(c)).join('').replaceAll('#lienzo ', '')}</style>`));
  await new Promise((r, x) => { i.onload = r; i.onerror = x; i.src = u; });
  const z = Math.min(2, 8000 / i.width), c = h('canvas', { width: Math.round(i.width * z) + 40, height: Math.round(i.height * z) + 40 }), k = c.getContext('2d');
  k.fillStyle = '#fff'; k.fillRect(0, 0, c.width, c.height); k.drawImage(i, 20, 20, c.width - 40, c.height - 40);
  return new Promise(r => c.toBlob(r, 'image/png'));
};

const guia = t => { $('guia').hidden = !t; $('guia').firstElementChild.textContent = t || ''; if (!t) conectando = null; };
