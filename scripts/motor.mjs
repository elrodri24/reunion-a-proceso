/* Motor sin IA: lee, dibuja, compara y cambia el BPMN con el mismo código que usa el HTML (front/*.js). */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const { DOMParser, XMLSerializer } = createRequire(import.meta.url)('./lib/xmldom/index.js');

/* xmldom trae lo básico del DOM; aquí se agrega lo que el navegador ya tiene */
{
  const d = new DOMParser().parseFromString('<a b="1"><c/></a>', 'application/xml'), a = d.documentElement, E = Object.getPrototypeOf(a);
  const mete = (p, o) => { for (const k of Object.keys(Object.getOwnPropertyDescriptors(o))) if (!(k in p)) Object.defineProperty(p, k, { ...Object.getOwnPropertyDescriptor(o, k), configurable: true }); };
  mete(E, {
    get children() { const r = []; for (let n = this.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) r.push(n); return r; },
    get id() { return this.getAttribute('id') || ''; }, set id(v) { this.setAttribute('id', v); },
    append(...x) { x.forEach(n => this.appendChild(n)); },
    prepend(...x) { const f = this.firstChild; x.forEach(n => this.insertBefore(n, f)); },
    after(...x) { const f = this.nextSibling; x.forEach(n => this.parentNode.insertBefore(n, f)); },
    remove() { this.parentNode?.removeChild(this); },
    replaceWith(n) { this.parentNode.replaceChild(n, this); }
  });
  for (const L of [a.attributes, a.getElementsByTagName('*'), a.childNodes]) {
    const p = Object.getPrototypeOf(L);
    if (!p[Symbol.iterator]) p[Symbol.iterator] = function* () { for (let i = 0; i < this.length; i++) yield this.item(i); };
  }
}

const front = n => readFileSync(fileURLToPath(new URL('../front/' + n, import.meta.url)), 'utf8');
const caja = vm.createContext({ DOMParser, XMLSerializer, TextEncoder, console, structuredClone });
const M = vm.runInContext(`${front('base.js')}\n${front('dibujo.js')}\n${front('logica.js')}
;({ BPMN, URI, leer, hijos, esPaso, medida, lineas, describir, comparar, crc, tipo, texto, CAMPOS, leerFicha, escribirFicha, docDe, ordenarXml, crearXml, TIPOS_IA, analizarFlujo, AVISO_LOGICA, sinTilde })`, caja);
export const nombreTipo = e => M.tipo(e);
export const { BPMN, URI, leer, describir, comparar, crc, CAMPOS, leerFicha, escribirFicha, ordenarXml, crearXml, TIPOS_IA, sinTilde } = M;

const TAREA = /(^task|Task|^callActivity|^subProcess|^transaction|^adHocSubProcess)$/;
const ETIQUETAS = { ...TIPOS_IA, regla: 'businessRuleTask', espera_mensaje: 'intermediateCatchEvent', subproceso: 'subProcess' };
const plano = t => String(t || '').replace(/\s+/g, ' ').trim();
const S = x => String(x ?? '').trim();

/* Un BPMN abierto para leerlo o cambiarlo */
export class Diagrama {
  constructor(xml) {
    this.D = leer(xml);
    if (this.D.documentElement?.localName !== 'definitions') throw new Error('Ese archivo no es un BPMN 2.0 válido.');
    this.pre = this.D.documentElement.prefix ? this.D.documentElement.prefix + ':' : '';
    this.di = new Map(); this.plano = this.D.getElementsByTagNameNS('*', 'BPMNPlane')[0];
    if (!this.plano) throw new Error('Ese BPMN no tiene dibujo, solo datos. Expórtalo otra vez con el diagrama.');
    for (const e of this.plano.children) this.di.set(e.getAttribute('bpmnElement'), e);
  }
  get xml() { return new XMLSerializer().serializeToString(this.D); }
  todos(t) { return [...this.D.getElementsByTagNameNS(BPMN, t)]; }
  el(id) { return [...this.D.getElementsByTagNameNS(BPMN, '*')].find(e => e.id === id); }
  get pasos() { return [...this.D.getElementsByTagNameNS(BPMN, '*')].filter(M.esPaso); }
  get flechas() { return this.todos('sequenceFlow').map(e => ({ e, id: e.id, de: e.getAttribute('sourceRef'), a: e.getAttribute('targetRef'), nombre: plano(e.getAttribute('name')) })); }
  get carriles() { return this.todos('lane').filter(l => !l.getElementsByTagNameNS(BPMN, 'lane').length); }
  get roles() { const l = this.carriles; return l.length ? l : this.todos('participant').filter(p => p.getAttribute('processRef')); }
  get nombre() { return plano((this.todos('participant')[0] || this.todos('process')[0])?.getAttribute('name')) || 'Proceso sin nombre'; }
  rol(id) { return this.carriles.find(l => M.hijos(l, 'flowNodeRef').some(r => r.textContent.trim() === id)) || (this.carriles.length ? null : this.roles[0]) || null; }
  salen(id) { return this.flechas.filter(f => f.de === id); }
  llegan(id) { return this.flechas.filter(f => f.a === id); }
  ficha(e) { return leerFicha(M.docDe(e)); }
  caja(id) { const b = this.di.get(id) && M.hijos(this.di.get(id), 'Bounds')[0]; if (!b) return null; const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(k => +b.getAttribute(k)); return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }; }
  rotulo(e) { const n = plano(M.texto(e)); return n || (/Gateway$/.test(e.localName) && this.salen(e.id).length < 2 && this.llegan(e.id).length > 1 ? 'Unión de caminos' : `${M.tipo(e)} sin nombre`); }

  orden() {
    const v = new Set(), r = [], P = new Map(this.pasos.map(e => [e.id, e])), x = id => this.caja(id)?.x || 0, y = id => this.caja(id)?.y || 0;
    const ir = id => { if (v.has(id) || !P.has(id)) return; v.add(id); r.push(P.get(id)); const d = P.get(id).getAttribute('default'); this.salen(id).sort((a, b) => (b.id === d) - (a.id === d) || x(a.a) - x(b.a)).forEach(f => ir(f.a)); for (const b of this.pasos) if (b.getAttribute('attachedToRef') === id) ir(b.id); };
    [...P.values()].filter(e => e.localName === 'startEvent' && e.parentNode.localName === 'process').sort((a, b) => y(a.id) - y(b.id)).forEach(e => ir(e.id));
    [...P.keys()].sort((a, b) => x(a) - x(b)).forEach(ir); return r;
  }
  /* lo que Claude lee del proceso: los mismos datos que enviaba la página */
  retrato() {
    return JSON.stringify({ roles: this.roles.map(l => ({ id: l.id, nombre: plano(l.getAttribute('name')) })),
      pasos: this.orden().map(e => { const f = this.ficha(e); return { id: e.id, tipo: M.tipo(e), nombre: plano(M.texto(e)), rol: this.rol(e.id)?.id, ...(f.sistema ? { sistema: f.sistema } : {}), ...(f.regla ? { regla: f.regla } : {}) }; }),
      flechas: this.flechas.map(f => ({ de: f.de, a: f.a, ...(f.nombre ? { condicion: f.nombre } : {}) })) });
  }
  avisos() {
    const r = [], N = this.pasos, hay = t => N.some(e => e.localName === t), dentro = e => e.parentNode.localName !== 'process', enlace = e => e.children.some(c => c.localName === 'linkEventDefinition');
    if (!hay('startEvent')) r.push('El proceso no tiene inicio.'); if (!hay('endEvent')) r.push('El proceso no tiene fin.');
    for (const e of N) {
      const q = `«${this.rotulo(e)}»`, s = this.salen(e.id), i = this.llegan(e.id), g = /^(exclusive|inclusive)Gateway$/.test(e.localName), aparte = dentro(e) || e.getAttribute('triggeredByEvent') === 'true';
      if (!plano(M.texto(e)) && (TAREA.test(e.localName) || e.localName === 'endEvent' || g && s.length > 1)) r.push(`Falta el nombre de ${M.tipo(e)}.`);
      if (g && s.length > 1) { const sin = s.filter(f => !f.nombre).length; if (sin) r.push(`${q} tiene ${sin === 1 ? 'una salida' : sin + ' salidas'} sin condición.`); } else if (g && i.length < 2) r.push(`${q} tiene un solo camino: agrega otra salida o quítala.`);
      if (!s.length && e.localName !== 'endEvent' && !aparte && !enlace(e)) r.push(`${q} no lleva a ningún paso.`);
      if (!i.length && !/^(startEvent|boundaryEvent)$/.test(e.localName) && !aparte && !enlace(e)) r.push(`A ${q} no llega ninguna flecha.`);
    }
    const T = N.filter(e => !dentro(e)), ids = new Set(T.map(e => e.id)), tp = e => ({ parallelGateway: 'and', inclusiveGateway: 'or', complexGateway: 'or', endEvent: 'fin' })[e.localName] || (enlace(e) ? 'enlace' : /Gateway$/.test(e.localName) ? 'xor' : 'otro');
    for (const x of M.analizarFlujo({ nodos: T.map(e => ({ id: e.id, tipo: tp(e), pegadoA: e.getAttribute('attachedToRef') || undefined, corta: e.getAttribute('cancelActivity') !== 'false' })), flechas: this.flechas.filter(f => ids.has(f.de) && ids.has(f.a)) }))
      r.push(M.AVISO_LOGICA[x.clave](`«${this.rotulo(this.el(x.id))}»`).replace(/^./, c => c.toUpperCase()));
    return r;
  }

  /* ---------- Cambios ---------- */
  crear(t, ns = BPMN) { return this.D.createElementNS(ns, ns === BPMN ? this.pre + t : `${Object.keys(URI).find(k => URI[k] === ns)}:${t}`); }
  libre(base) { const hay = new Set([...this.D.getElementsByTagName('*')].map(e => e.id)); let i = base, n = 1; while (hay.has(i)) i = `${base}_${++n}`; return i; }
  nuevoId() { const n = Math.max(0, ...this.pasos.map(e => +(e.id.match(/^p(\d+)$/)?.[1] || 0))); return this.libre('p' + (n + 1)); }
  poner(e, hijo) { const k = [...e.children].filter(c => /^(documentation|extensionElements)$/.test(c.localName)).at(-1); k && hijo.localName !== 'documentation' ? k.after(hijo) : e.prepend(hijo); }
  guardarFicha(e, f) { M.hijos(e, 'documentation').forEach(d => d.remove()); const t = escribirFicha(f); if (t) { const d = this.crear('documentation'); d.append(this.D.createTextNode(t)); this.poner(e, d); } }
  aRol(id, lane) { for (const l of this.carriles) M.hijos(l, 'flowNodeRef').filter(r => r.textContent.trim() === id).forEach(r => r.remove()); if (!lane) return; const r = this.crear('flowNodeRef'); r.append(this.D.createTextNode(id)); lane.append(r); }
  definicion(e, t) { const d = { espera: 'timerEventDefinition', espera_mensaje: 'messageEventDefinition' }[t]; if (!d) return; const x = this.crear(d); x.id = this.libre('def_' + e.id); e.append(x); }
  figura(id, c = { x: 0, y: 0, w: 0, h: 0 }, horizontal) { const s = this.crear('BPMNShape', URI.bpmndi), b = this.crear('Bounds', URI.dc); s.id = this.libre(id + '_di'); s.setAttribute('bpmnElement', id); if (horizontal) s.setAttribute('isHorizontal', 'true'); s.append(b); this.plano.append(s); this.di.set(id, s); this.ubicar(id, c); }
  ubicar(id, c) { const b = M.hijos(this.di.get(id), 'Bounds')[0]; for (const [k, v] of [['x', c.x], ['y', c.y], ['width', c.w], ['height', c.h]]) b.setAttribute(k, String(Math.round(v))); }
  paso(t, nombre, cerca, lane) {
    const tag = ETIQUETAS[t] || 'task', e = this.crear(tag), id = this.nuevoId(); e.id = id; if (nombre) e.setAttribute('name', nombre); this.definicion(e, t);
    cerca.parentNode.append(e); this.aRol(id, lane || this.rolDe(cerca)); this.figura(id); this.nuevos.push({ id, de: cerca.id }); return e;
  }
  rolDe(e) { return this.carriles.length ? this.rol(e.getAttribute('attachedToRef') || e.id) : null; }
  unir(a, b, cond) {
    if (a.localName === 'endEvent' || b.localName === 'startEvent' || b.localName === 'boundaryEvent' || a.parentNode !== b.parentNode) throw new Error(`No se puede conectar «${this.rotulo(a)}» con «${this.rotulo(b)}» en BPMN.`);
    const e = this.crear('sequenceFlow'); e.id = this.libre(`f_${a.id}_${b.id}`); if (cond) e.setAttribute('name', cond); e.setAttribute('sourceRef', a.id); e.setAttribute('targetRef', b.id); a.parentNode.append(e);
    const s = this.crear('BPMNEdge', URI.bpmndi); s.id = this.libre(e.id + '_di'); s.setAttribute('bpmnElement', e.id); for (let i = 0; i < 2; i++) { const w = this.crear('waypoint', URI.di); w.setAttribute('x', '0'); w.setAttribute('y', '0'); s.append(w); } this.plano.append(s); this.di.set(e.id, s); this.rehacer.add(e.id); return e;
  }
  sinFlecha(f) { for (const p of this.pasos) if (p.getAttribute('default') === f.id) p.removeAttribute('default'); f.e.remove(); this.di.get(f.id)?.remove(); this.di.delete(f.id); this.rehacer.delete(f.id); }
  quitar(e) {
    const id = e.id;
    if (e.localName === 'lane') { if (M.hijos(e, 'flowNodeRef').length) throw new Error(`El rol «${this.rotulo(e)}» todavía tiene pasos. Pásalos antes a otro rol.`); e.remove(); this.di.get(id)?.remove(); this.di.delete(id); return; }
    this.pasos.filter(b => b.getAttribute('attachedToRef') === id).forEach(b => this.quitar(b));
    for (const h of [...e.getElementsByTagNameNS(BPMN, '*')]) if (h.id && this.di.has(h.id)) { this.di.get(h.id).remove(); this.di.delete(h.id); }
    const i = this.llegan(id), s = this.salen(id);
    if (i.length === 1 && s.length === 1 && i[0].de !== s[0].a) { i[0].e.setAttribute('targetRef', s[0].a); this.rehacer.add(i[0].id); this.sinFlecha(s[0]); } else [...i, ...s].forEach(f => this.sinFlecha(f));
    for (const a of this.todos('association')) if ([a.getAttribute('sourceRef'), a.getAttribute('targetRef')].includes(id)) { a.remove(); this.di.get(a.id)?.remove(); this.di.delete(a.id); }
    this.aRol(id, null); e.remove(); this.di.get(id)?.remove(); this.di.delete(id); this.nuevos = this.nuevos.filter(n => n.id !== id);
  }
  cambiarTipo(e, t) {
    const tag = ETIQUETAS[t] || 'task', n = this.crear(tag);
    for (const a of e.attributes) if (!/^(xmlns|cancelActivity|isExpanded)/.test(a.name) && !(a.name === 'default' && !/Gateway|ask$/.test(tag))) n.setAttribute(a.name, a.value);
    for (const c of [...e.children]) if (!/EventDefinition$/.test(c.localName)) n.append(c);
    this.definicion(n, t); e.replaceWith(n);
    const c = this.caja(n.id), [w, h] = M.medida(tag), antes = M.medida(e.localName);
    if (w !== antes[0] || h !== antes[1]) { this.ubicar(n.id, { x: c.cx - w / 2, y: c.cy - h / 2, w, h }); [...this.salen(n.id), ...this.llegan(n.id)].forEach(f => this.rehacer.add(f.id)); } return n;
  }

  /* las mismas acciones que entiende la página; si una no se puede, no se escribe nada */
  aplicar(L, conservar) {
    this.nuevos = []; this.rehacer = new Set(); this.movidos = new Set(); const ref = new Map();
    const R = x => { const e = this.el(ref.get(S(x)) || S(x)); if (!e) throw new Error(`No pude aplicar el cambio: menciona «${S(x)}», que no está en el diagrama. No modifiqué nada.`); return e; };
    const flecha = (a, b) => { const x = R(a).id, y = R(b).id; return this.salen(x).find(f => f.a === y); };
    const alRol = (e, r) => { if (!S(r)) return; const l = R(r); if (l.localName === 'lane' && this.rol(e.id) !== l) { this.aRol(e.id, l); this.movidos.add(e.id); } };
    const entre = (f, t, nombre) => { const a = this.el(f.de), b = this.el(f.a), n = this.paso(t, nombre, a); f.e.setAttribute('targetRef', n.id); this.rehacer.add(f.id); this.nuevos.at(-1).a = b.id; if (n.localName !== 'endEvent') this.unir(n, b); return n; };
    const rama = (o, t, nombre, c) => { const n = this.paso(t, nombre, o); this.unir(o, n, c); return n; };
    for (const a of L) {
      if (a.accion === 'insertar') {
        const o = R(a.despues_de), s = this.salen(o.id), f = S(a.antes_de) ? flecha(a.despues_de, a.antes_de) : null; let n;
        if (f) n = entre(f, a.tipo, S(a.nombre)); else if (s.length === 1 && a.tipo !== 'fin' && !/Gateway$/.test(o.localName) && !S(a.antes_de)) n = entre(s[0], a.tipo, S(a.nombre)); else { n = rama(o, a.tipo, S(a.nombre)); if (S(a.antes_de)) this.unir(n, R(a.antes_de)); }
        if (S(a.ref)) ref.set(S(a.ref), n.id); alRol(n, a.rol);
      } else if (a.accion === 'rama') { const n = rama(R(a.despues_de), a.tipo, S(a.nombre), S(a.condicion)); if (S(a.ref)) ref.set(S(a.ref), n.id); alRol(n, a.rol); }
      else if (a.accion === 'conectar') { const f = flecha(a.de, a.a); if (f) { if (S(a.condicion)) f.e.setAttribute('name', S(a.condicion)); } else this.unir(R(a.de), R(a.a), S(a.condicion)); }
      else if (a.accion === 'desconectar') { const f = flecha(a.de, a.a); if (f) this.sinFlecha(f); }
      else if (a.accion === 'condicion') { const f = flecha(a.de, a.a); if (!f) throw new Error('No pude cambiar la condición: esa flecha no existe. No modifiqué nada.'); f.e.setAttribute('name', S(a.condicion)); this.rehacer.add(f.id); }
      else if (a.accion === 'renombrar') R(a.id).setAttribute('name', S(a.nombre));
      else if (a.accion === 'tipo') this.cambiarTipo(R(a.id), a.tipo);
      else if (a.accion === 'mover_a_rol') alRol(R(a.id), a.rol);
      else if (a.accion === 'crear_rol') { const u = this.todos('lane').at(-1); if (!u) throw new Error('Este diagrama no tiene roles.'); const l = this.crear('lane'); l.id = this.libre('rol_' + (this.carriles.length + 1)); l.setAttribute('name', S(a.nombre)); u.after(l); const c = [...this.carriles].map(x => this.caja(x.id)).filter(Boolean).sort((x, y) => y.y + y.h - x.y - x.h)[0]; this.figura(l.id, { x: c.x, y: c.y + c.h, w: c.w, h: 168 }, true); const p = this.todos('participant')[0], q = p && this.caja(p.id); if (q) this.ubicar(p.id, { ...q, h: q.h + 168 }); if (S(a.ref)) ref.set(S(a.ref), l.id); }
      else if (a.accion === 'eliminar') this.quitar(R(a.id));
      else if (a.accion === 'ficha') { if (!CAMPOS.some(c => c[0] === a.campo)) throw new Error(`La ficha no tiene el dato «${S(a.campo)}». No modifiqué nada.`); const e = R(a.id); this.guardarFicha(e, { ...this.ficha(e), [a.campo]: S(a.valor) }); }
      else throw new Error(`No conozco la acción «${S(a.accion)}». No modifiqué nada.`);
    }
    this.enlaces();
    const x = conservar ? null : ordenarXml(this.xml); if (x) return x;
    this.acomodar(); return this.xml;
  }
  /* incoming y outgoing de cada paso, según las flechas que quedaron */
  enlaces() {
    const F = this.flechas;
    for (const e of this.pasos) {
      const q = [['incoming', F.filter(f => f.a === e.id)], ['outgoing', F.filter(f => f.de === e.id)]];
      if (q.every(([t, L]) => M.hijos(e, t).map(x => x.textContent.trim()).sort().join() === L.map(f => f.id).sort().join())) continue;
      e.children.filter(c => /^(incoming|outgoing)$/.test(c.localName)).forEach(c => c.remove());
      for (const [t, L] of [...q].reverse()) for (const f of [...L].reverse()) { const x = this.crear(t); x.append(this.D.createTextNode(f.id)); this.poner(e, x); }
    }
  }
  /* cuando la persona acomodó el dibujo a mano: ubica solo lo nuevo y abre espacio */
  acomodar() {
    const nodos = () => this.pasos.filter(e => e.localName !== 'boundaryEvent' && e.parentNode.localName === 'process'), contiene = id => /^(lane|participant)$/.test(this.el(id)?.localName || '');
    const correr = (eje, corte, d) => { const [p, l] = eje === 'x' ? ['x', 'width'] : ['y', 'height']; for (const [id, s] of this.di) for (const b of [...s.getElementsByTagName('*')]) { if (!/^(Bounds|waypoint)$/.test(b.localName)) continue; const v = +b.getAttribute(p), t = +b.getAttribute(l) || 0; if (v >= corte) b.setAttribute(p, String(v + d)); else if (contiene(id) && b.parentNode === s && v + t > corte) b.setAttribute(l, String(t + d)); } };
    const choca = (c, menos) => nodos().some(o => { const q = this.caja(o.id); return o.id !== menos && q?.w && c.x < q.x + q.w + 16 && c.x + c.w + 16 > q.x && c.y < q.y + q.h + 34 && c.y + c.h + 34 > q.y; });
    const colocar = (id, x, cy, w, h) => {
      const l = this.rol(id), L = l && this.caja(l.id); let y = cy - h / 2;
      if (L && (cy < L.y + 10 || cy > L.y + L.h - 10)) y = L.y + L.h / 2 - h / 2;
      while (choca({ x, y, w, h }, id)) y += 20;
      if (L && y + h + 20 > L.y + L.h) correr('y', L.y + L.h, Math.ceil(y + h + 24 - L.y - L.h)), this.estirar(l.id, y + h + 24);
      this.ubicar(id, { x, y, w, h });
    };
    for (const n of this.nuevos) {
      const e = this.el(n.id); if (!e) continue; const [w, h] = M.medida(e.localName), a = this.caja(n.de);
      if (n.a) { const b = this.caja(n.a), hueco = b.x - a.x - a.w, falta = w + 100 - hueco; if (b.x > a.x && falta > 0) correr('x', b.x - 5, Math.ceil(falta / 10) * 10); const c = this.caja(n.a); colocar(n.id, b.x > a.x ? c.x - 50 - w : a.x + a.w + 50, a.cy, w, h); }
      else { const x = a.x + a.w + 70, tope = Math.max(...this.roles.map(l => { const c = this.caja(l.id); return c ? c.x + c.w : 0; })); if (tope && x + w + 40 > tope) correr('x', tope - 5, x + w + 45 - tope); colocar(n.id, x, this.salen(n.de).length > 1 ? Math.max(...this.salen(n.de).filter(f => f.a !== n.id).map(f => { const c = this.caja(f.a); return c.x < x + w + 200 ? c.cy : a.cy; }), a.cy) + 120 : a.cy, w, h); }
      [...this.salen(n.id), ...this.llegan(n.id)].forEach(f => this.rehacer.add(f.id)); this.movidos.delete(n.id);
      const t = plano(M.texto(e)); if (t && /(Event|Gateway)$/.test(e.localName)) { const c = this.caja(n.id), al = M.lineas(t, 156) * 17; this.etiqueta(n.id, { x: c.cx - 78, y: /Gateway$/.test(e.localName) ? c.y - al - 4 : c.y + c.h + 4, w: 156, h: al }); }
    }
    for (const id of this.movidos) { const c = this.caja(id), l = this.rol(id); if (!c || !l) continue; this.ubicar(id, { x: 0, y: 0, w: 0, h: 0 }); M.hijos(this.di.get(id), 'BPMNLabel').forEach(x => x.remove()); colocar(id, c.x, this.caja(l.id).cy, c.w, c.h); [...this.salen(id), ...this.llegan(id)].forEach(f => this.rehacer.add(f.id)); }
    const baja = Math.max(0, ...nodos().map(e => { const c = this.caja(e.id); return c ? c.y + c.h : 0; }));
    for (const id of this.rehacer) {
      const f = this.flechas.find(x => x.id === id), a = f && this.caja(f.de), b = f && this.caja(f.a); if (!a || !b) continue;
      const m = Math.min(a.x + a.w + 26, (a.x + a.w + b.x) / 2), y = Math.max(a.y + a.h, b.y + b.h) + 26;
      const baja2 = /Gateway$/.test(this.el(f.de).localName) && b.x > a.cx + 30 && b.cy > a.y + a.h + 20;
      const P = baja2 ? [[a.cx, a.y + a.h], [a.cx, b.cy], [b.x, b.cy]] : b.x < a.x + a.w + 10 ? (Math.abs(a.cx - b.cx) < 30 && b.y > a.y + a.h ? [[a.cx, a.y + a.h], [a.cx, b.y]] : [[a.cx, a.y + a.h], [a.cx, Math.min(y, baja + 26)], [b.cx, Math.min(y, baja + 26)], [b.cx, b.y + b.h]]) : Math.abs(a.cy - b.cy) < 3 ? [[a.x + a.w, a.cy], [b.x, a.cy]] : [[a.x + a.w, a.cy], [m, a.cy], [m, b.cy], [b.x, b.cy]];
      const s = this.di.get(id); s.children.filter(c => /^(waypoint|BPMNLabel)$/.test(c.localName)).forEach(c => c.remove());
      for (const [x, z] of P) { const w = this.crear('waypoint', URI.di); w.setAttribute('x', String(Math.round(x))); w.setAttribute('y', String(Math.round(z))); s.append(w); }
      if (f.nombre) { const w = Math.min(110, f.nombre.length * 8 + 6), al = M.lineas(f.nombre, 110) * 17; this.etiqueta(id, baja2 ? { x: b.x - w - 14, y: b.cy - al - 4, w, h: al } : P[0][1] === P[1][1] ? { x: P[0][0] + 5, y: P[0][1] - al - 4, w, h: al } : { x: P[0][0] + 6, y: P[0][1] + 6, w, h: al }); }
    }
  }
  estirar(id, hasta) { const c = this.caja(id); if (c.y + c.h < hasta) this.ubicar(id, { ...c, h: hasta - c.y }); }
  etiqueta(id, c) { const s = this.di.get(id); M.hijos(s, 'BPMNLabel').forEach(l => l.remove()); const l = this.crear('BPMNLabel', URI.bpmndi), b = this.crear('Bounds', URI.dc); for (const [k, v] of [['x', c.x], ['y', c.y], ['width', c.w], ['height', c.h]]) b.setAttribute(k, String(Math.round(v))); l.append(b); s.append(l); }
}
