/* Dibujo automático: recibe un BPMN y calcula posiciones, carriles y flechas. No cambia el contenido del proceso. */
const URI = { bpmn: BPMN, bpmndi: 'http://www.omg.org/spec/BPMN/20100524/DI', dc: 'http://www.omg.org/spec/DD/20100524/DC', di: 'http://www.omg.org/spec/DD/20100524/DI' };
const hijos = (e, t) => [...e.children].filter(c => c.localName === t);
const esPaso = e => e.namespaceURI === BPMN && /(^task|Task|Event|Gateway|^subProcess|^transaction|^adHocSubProcess|^callActivity)$/.test(e.localName);
const medida = t => /Event$/.test(t) ? [36, 36] : /Gateway$/.test(t) ? [50, 50] : [150, 92];
const lineas = (t, ancho) => { let n = 1, k = 0; for (const p of t.split(/\s+/)) { const w = p.length * 8.1 + 4; if (k && k + w > ancho) { n++; k = 0; } k += w; } return n; };

/* Lee del XML lo que hace falta para dibujar. Devuelve null si el diagrama no se puede ordenar solo. */
const planoDe = D => {
  const procs = [...D.getElementsByTagNameNS(BPMN, 'process')].filter(p => [...p.children].some(esPaso));
  if (procs.length !== 1 || D.getElementsByTagNameNS(BPMN, 'participant').length > 1) return null;
  const P = procs[0], di = new Map();
  for (const t of ['BPMNShape', 'BPMNEdge']) for (const e of D.getElementsByTagNameNS(URI.bpmndi, t)) di.set(e.getAttribute('bpmnElement'), e);
  const caja = id => { const b = di.get(id) && hijos(di.get(id), 'Bounds')[0]; return b && { x: +b.getAttribute('x'), y: +b.getAttribute('y'), w: +b.getAttribute('width'), h: +b.getAttribute('height') }; };
  const lanes = [...P.getElementsByTagNameNS(BPMN, 'lane')].filter(l => !l.getElementsByTagNameNS(BPMN, 'lane').length);
  if (lanes.length < P.getElementsByTagNameNS(BPMN, 'lane').length) return null;
  lanes.sort((a, b) => (caja(a.id)?.y || 0) - (caja(b.id)?.y || 0));
  const carril = new Map(); lanes.forEach((l, i) => hijos(l, 'flowNodeRef').forEach(r => carril.set(r.textContent.trim(), i)));
  const nodos = [], bordes = [], flechas = [], sueltos = [], asoc = [];
  for (const e of P.children) {
    if (e.namespaceURI !== BPMN) continue;
    if (e.localName === 'boundaryEvent') bordes.push({ id: e.id, en: e.getAttribute('attachedToRef'), nombre: e.getAttribute('name') || '' });
    else if (esPaso(e)) { const c = caja(e.id), m = medida(e.localName), [w, h] = !c?.w ? m : m[0] === 150 && c.w < 200 ? [Math.max(c.w, 150), Math.max(c.h, 92)] : [c.w, c.h]; nodos.push({ id: e.id, t: e.localName, L: carril.get(e.id) ?? 0, w, h, nombre: e.getAttribute('name') || '', antes: c }); }
    else if (e.localName === 'sequenceFlow') flechas.push({ id: e.id, de: e.getAttribute('sourceRef'), a: e.getAttribute('targetRef'), nombre: e.getAttribute('name') || '' });
    else if (/^(dataObjectReference|dataStoreReference)$/.test(e.localName)) sueltos.push(e.id);
  }
  for (const e of D.getElementsByTagNameNS(BPMN, 'textAnnotation')) sueltos.push(e.id);
  for (const e of D.getElementsByTagNameNS(BPMN, 'association')) asoc.push({ id: e.id, x: e.getAttribute('sourceRef'), y: e.getAttribute('targetRef') });
  for (const t of ['dataInputAssociation', 'dataOutputAssociation']) for (const e of D.getElementsByTagNameNS(BPMN, t)) { const r = hijos(e, t[4] === 'I' ? 'sourceRef' : 'targetRef')[0]; if (r) asoc.push({ id: e.id, x: e.parentNode.id, y: r.textContent.trim() }); }
  return { P, di, caja, lanes, nodos, bordes, flechas, sueltos, asoc, pool: D.getElementsByTagNameNS(BPMN, 'participant')[0] };
};

const distribuir = p => {
  const N = new Map(p.nodos.map(n => [n.id, n])), host = new Map(p.bordes.map(b => [b.id, b.en])), real = id => host.get(id) || id;
  const F = p.flechas.map((f, i) => ({ ...f, i, s: real(f.de), t: real(f.a) })).filter(f => N.has(f.s) && N.has(f.t));
  const sal = id => F.filter(f => f.s === id), ent = id => F.filter(f => f.t === id);
  /* columnas: el paso más largo desde el inicio, sin contar los retornos */
  const estado = new Map(), topo = [];
  const visitar = id => { estado.set(id, 1); for (const f of sal(id)) { if (estado.get(f.t) === 1) f.vuelve = true; else if (!estado.has(f.t)) visitar(f.t); } estado.set(id, 2); topo.unshift(id); };
  const raices = p.nodos.filter(n => n.t === 'startEvent' || !ent(n.id).length);
  for (const n of [...raices].reverse()) if (!estado.has(n.id)) visitar(n.id);
  for (const n of p.nodos) if (!estado.has(n.id)) visitar(n.id);
  const col = new Map(topo.map(i => [i, 0]));
  for (const i of topo) for (const f of sal(i)) if (!f.vuelve) col.set(f.t, Math.max(col.get(f.t), col.get(i) + 1));
  /* filas dentro de cada carril: el camino principal queda recto y las alternativas, debajo */
  const L = Math.max(1, p.lanes.length), ocupa = Array.from({ length: L }, () => new Map()), fila = new Map(), pral = new Set();
  let q = raices.find(n => n.t === 'startEvent')?.id; while (q && !pral.has(q)) { pral.add(q); q = sal(q).find(f => !f.vuelve)?.t; }
  const ord = [...topo].sort((a, b) => col.get(a) - col.get(b) || pral.has(b) - pral.has(a));
  for (const i of ord) {
    const n = N.get(i), c = col.get(i), O = ocupa[n.L], prev = ent(i).filter(f => !f.vuelve && N.get(f.s).L === n.L);
    let r = 0;
    if (!pral.has(i) && prev.length) { const f = prev[0], hermanas = sal(f.s).filter(x => !x.vuelve); r = fila.get(f.s) + (hermanas.length > 1 && hermanas[0] !== f ? 1 : 0); }
    else if (!pral.has(i) && ent(i).some(f => N.get(f.s).L < n.L)) r = 0;
    while (O.has(r + ',' + c)) r++;
    O.set(r + ',' + c, i); fila.set(i, r);
  }
  const C = Math.max(...col.values()) + 1, GAP = 70, ALTO = 140, X0 = 200, Y0 = 80;
  const anchos = Array.from({ length: C }, (_, c) => Math.max(76, ...p.nodos.filter(n => col.get(n.id) === c).map(n => n.w)));
  const cx = [], bordeX = []; let x = X0 + 30 + 20; for (let c = 0; c < C; c++) { bordeX.push(x); x += GAP; cx.push(x + anchos[c] / 2); x += anchos[c]; } bordeX.push(x);
  const finX = x + 50, carr = [], cy = []; let y = Y0;
  for (let l = 0; l < L; l++) {
    const R = Math.max(1, ...[...ocupa[l].keys()].map(k => +k.split(',')[0] + 1)), altos = [], y0 = y; y += 14; cy[l] = [];
    for (let r = 0; r < R; r++) { const a = Math.max(ALTO, ...p.nodos.filter(n => n.L === l && fila.get(n.id) === r).map(n => Math.max(n.h + 50, /(Event|Gateway)$/.test(n.t) && n.nombre ? n.h + 2 * (lineas(n.nombre, 156) * 17 + 10) : 0))); altos.push([y, a]); cy[l][r] = y + a / 2; y += a; }
    y += 14; carr.push({ x: X0 + 30, y: y0, w: finX - X0 - 30, h: y - y0, altos });
  }
  const pos = new Map(p.nodos.map(n => { const X = cx[col.get(n.id)], Y = cy[n.L][fila.get(n.id)]; return [n.id, { x: Math.round(X - n.w / 2), y: Math.round(Y - n.h / 2), w: n.w, h: n.h, cx: Math.round(X), cy: Math.round(Y) }]; }));

  /* textos fuera de la figura: decisiones arriba, eventos abajo */
  const texto = new Map(), alto = n => lineas(n.nombre, 156) * 17;
  for (const n of p.nodos) { if (!n.nombre || !/(Event|Gateway)$/.test(n.t)) continue; const b = pos.get(n.id), a = alto(n); texto.set(n.id, /Gateway$/.test(n.t) ? { x: b.cx - 78, y: b.y - a - 4, w: 156, h: a } : { x: b.cx - 78, y: b.y + b.h + 4, w: 156, h: a }); }

  /* flechas: camino más corto en una rejilla, evitando figuras, cruces y tramos compartidos */
  const xs = [...new Set([...cx.map(Math.round), ...bordeX.flatMap((b, c) => { const m = b + GAP / 2; return [m - 18, m - 6, m + 6, m + 18].map(Math.round); })])].sort((a, b) => a - b);
  const ys = [...new Set(carr.flatMap((l, i) => [l.y + 7, ...cy[i].map(Math.round), ...l.altos.slice(1).flatMap(([t]) => [t - 9, t, t + 9]), l.y + l.h - 7]))].sort((a, b) => a - b);
  const ix = new Map(xs.map((v, i) => [v, i])), iy = new Map(ys.map((v, i) => [v, i])), W = xs.length, H = ys.length, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const cajas = [...pos].map(([id, b]) => ({ id, ...b })), uso = new Map(), puerto = new Map();
  const choca = (b, x1, y1, x2, y2, m) => Math.max(x1, x2) > b.x - m && Math.min(x1, x2) < b.x + b.w + m && Math.max(y1, y2) > b.y - m && Math.min(y1, y2) < b.y + b.h + m;
  const rutas = new Map();
  const orden2 = [...F].sort((a, b) => (pral.has(b.s) && pral.has(b.t)) - (pral.has(a.s) && pral.has(a.t)) || Math.abs(col.get(a.t) - col.get(a.s)) - Math.abs(col.get(b.t) - col.get(b.s)) || a.i - b.i);
  for (const f of orden2) {
    const a = pos.get(f.s), b = pos.get(f.t), ta = N.get(f.s).t, tb = N.get(f.t).t, borde = host.has(f.de), G = /Gateway$/;
    if (f.s === f.t) { rutas.set(f.id, [[a.x + a.w, a.cy], [a.x + a.w + 20, a.cy], [a.x + a.w + 20, a.y + a.h + 16], [a.cx, a.y + a.h + 16], [a.cx, a.y + a.h]]); continue; }
    const salir = d => borde ? (d === 1 ? 0 : 9e5) : [0, G.test(ta) ? 20 : 110, 420, G.test(ta) ? 34 : 130][d] + (puerto.get(f.s + 's' + d) ? (G.test(ta) ? 260 : 60) : 0) + (puerto.get(f.s + 'e' + d) ? 320 : 0);
    const llegar = d => [0, G.test(tb) ? 24 : 70, 240, G.test(tb) ? 24 : 80][d] + (puerto.get(f.t + 's' + (d + 2) % 4) ? 320 : 0) + (puerto.get(f.t + 'e' + (d + 2) % 4) ? 24 : 0);
    const ini = iy.get(a.cy) * W + ix.get(a.cx), fin = iy.get(b.cy) * W + ix.get(b.cx), dist = new Float64Array(W * H * 4).fill(Infinity), de = new Int32Array(W * H * 4).fill(-1), cola = [];
    const mete = (c, s) => { let i = cola.push([c, s]) - 1; while (i) { const j = (i - 1) >> 1; if (cola[j][0] <= cola[i][0]) break; [cola[i], cola[j]] = [cola[j], cola[i]]; i = j; } };
    const saca = () => { const r = cola[0], u = cola.pop(); if (cola.length) { cola[0] = u; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= cola.length) break; if (k + 1 < cola.length && cola[k + 1][0] < cola[k][0]) k++; if (cola[i][0] <= cola[k][0]) break; [cola[i], cola[k]] = [cola[k], cola[i]]; i = k; } } return r; };
    for (let d = 0; d < 4; d++) { dist[ini * 4 + d] = salir(d); mete(salir(d), ini * 4 + d); }
    let meta = -1, mejor = Infinity;
    while (cola.length) {
      const [c, s] = saca(); if (c > dist[s] || c >= mejor) continue;
      const u = s >> 2, d = s & 3, X = u % W, Y = (u / W) | 0;
      if (u === fin) { const t = c + llegar(d); if (t < mejor) { mejor = t; meta = s; } continue; }
      for (let e = 0; e < 4; e++) {
        if ((e + 2) % 4 === d || u === ini && e !== d) continue;
        const X2 = X + DX[e], Y2 = Y + DY[e]; if (X2 < 0 || Y2 < 0 || X2 >= W || Y2 >= H) continue;
        const x1 = xs[X], y1 = ys[Y], x2 = xs[X2], y2 = ys[Y2], v = Y2 * W + X2;
        let k = Math.abs(x2 - x1) + Math.abs(y2 - y1) + (e !== d ? 55 : 0), mal = false;
        for (const o of cajas) if (choca(o, x1, y1, x2, y2, 5) && !(o.id === f.s && u === ini) && !(o.id === f.t && v === fin)) { mal = true; break; }
        if (mal) continue;
        for (const [id, o] of texto) if (choca(o, x1, y1, x2, y2, 0)) k += id === f.s || id === f.t ? 30 : 90;
        const t = uso.get(Math.min(u, v) + ':' + Math.max(u, v)); if (t) k += t.some(o => o.t !== f.t) ? 420 : 6;
        const cruz = uso.get('n' + v); if (cruz && v !== fin && cruz.some(o => o.e % 2 !== e % 2 && o.t !== f.t)) k += 45;
        if (c + k < dist[v * 4 + e]) { dist[v * 4 + e] = c + k; de[v * 4 + e] = s; mete(c + k, v * 4 + e); }
      }
    }
    if (meta < 0) { rutas.set(f.id, [[a.x + a.w, a.cy], [b.x, b.cy]]); continue; }
    const cam = []; for (let s = meta; s >= 0; s = de[s]) cam.unshift(s);
    puerto.set(f.s + 's' + (cam[1] & 3), 1); puerto.set(f.t + 'e' + ((meta & 3) + 2) % 4, 1);
    for (let i = 1; i < cam.length; i++) { const u = cam[i - 1] >> 2, v = cam[i] >> 2, e = cam[i] & 3, o = { t: f.t, e }; for (const k of [Math.min(u, v) + ':' + Math.max(u, v), 'n' + u, 'n' + v]) uso.set(k, [...(uso.get(k) || []), o]); }
    let pts = cam.map(s => [xs[(s >> 2) % W], ys[((s >> 2) / W) | 0]]).filter((p, i, A) => !i || i === A.length - 1 || !(A[i - 1][0] === p[0] && A[i + 1][0] === p[0] || A[i - 1][1] === p[1] && A[i + 1][1] === p[1]));
    const orilla = (c, [px, py]) => px > c.cx ? [c.x + c.w, c.cy] : px < c.cx ? [c.x, c.cy] : py > c.cy ? [c.cx, c.y + c.h] : [c.cx, c.y];
    const p0 = orilla(a, pts[1]), p1 = orilla(b, pts[pts.length - 2]); pts[0] = p0; pts[pts.length - 1] = p1;
    rutas.set(f.id, pts);
  }
  /* eventos en el borde de una tarea */
  const cuenta = new Map();
  for (const b of p.bordes) { const o = pos.get(b.en); if (!o) continue; const k = cuenta.get(b.en) || 0; cuenta.set(b.en, k + 1); const X = Math.round(o.x + o.w * [.82, .18, .5][k % 3]), Y = o.y + o.h; pos.set(b.id, { x: X - 18, y: Y - 18, w: 36, h: 36, cx: X, cy: Y }); if (b.nombre) texto.set(b.id, { x: X + 20, y: Y + 6, w: 110, h: lineas(b.nombre, 110) * 17 });
    for (const f of F.filter(f => f.de === b.id)) { const r = rutas.get(f.id); if (!r || r.length < 2) continue; if (r.length === 2) { const m = Math.round((Y + 18 + r[1][1]) / 2); rutas.set(f.id, [[X, Y + 18], [X, m], [r[1][0], m], r[1]]); } else { r[0] = [X, Y + 18]; r[1] = [X, r[1][1]]; } } }
  /* si una flecha usa el lado del texto, el texto se corre a la izquierda */
  for (const n of p.nodos) { const t = texto.get(n.id), b = pos.get(n.id); if (!t) continue; const lado = /Gateway$/.test(n.t) ? 3 : 1; if (puerto.get(n.id + 's' + lado) || puerto.get(n.id + 'e' + lado)) t.x = b.cx - 162; }
  const etiqueta = new Map();
  for (const f of F) { if (!f.nombre) continue; const [a, b] = rutas.get(f.id), w = Math.min(110, f.nombre.length * 8 + 6), hh = lineas(f.nombre, 110) * 17; etiqueta.set(f.id, a[1] === b[1] ? { x: b[0] > a[0] ? a[0] + 5 : a[0] - w - 5, y: a[1] - hh - 4, w, h: hh } : { x: a[0] + 6, y: b[1] > a[1] ? a[1] + 6 : a[1] - hh - 6, w, h: hh }); }
  return { pos, carr, rutas, texto, etiqueta, pool: { x: X0, y: Y0, w: finX - X0, h: y - Y0 } };
};

const aplicarDibujo = (D, p) => {
  const R = distribuir(p), nodo = (ns, t) => D.createElementNS(URI[ns], ns + ':' + t);
  const bounds = (b, c) => { for (const [k, v] of [['x', c.x], ['y', c.y], ['width', c.w], ['height', c.h]]) b.setAttribute(k, Math.round(v)); };
  const poner = (id, c) => { const s = p.di.get(id); if (s) bounds(hijos(s, 'Bounds')[0], c); };
  const rotulo2 = (id, c) => { const s = p.di.get(id); if (!s) return; hijos(s, 'BPMNLabel').forEach(l => l.remove()); if (!c) return; const l = nodo('bpmndi', 'BPMNLabel'), b = nodo('dc', 'Bounds'); bounds(b, c); l.append(b); s.append(l); };
  const puntos = (id, P) => { const s = p.di.get(id); if (!s) return; hijos(s, 'waypoint').forEach(w => w.remove()); s.prepend(...P.map(([x, y]) => { const w = nodo('di', 'waypoint'); w.setAttribute('x', Math.round(x)); w.setAttribute('y', Math.round(y)); return w; })); };
  if (p.pool) poner(p.pool.id, R.pool);
  p.lanes.forEach((l, i) => poner(l.id, R.carr[i]));
  /* lo que está dentro de un subproceso abierto y los documentos se mueven con su figura */
  const mover = (id, dx, dy) => { const s = p.di.get(id); if (!s) return; for (const e of s.getElementsByTagName('*')) if (/^(Bounds|waypoint)$/.test(e.localName)) { e.setAttribute('x', +e.getAttribute('x') + dx); e.setAttribute('y', +e.getAttribute('y') + dy); } };
  for (const n of p.nodos) if (n.antes?.w && /subProcess|transaction/i.test(n.t)) { const c = R.pos.get(n.id), e = [...p.P.children].find(x => x.id === n.id); for (const x of e.getElementsByTagNameNS(BPMN, '*')) if (x.id) mover(x.id, c.x - n.antes.x, c.y - n.antes.y); }
  for (const id of p.sueltos) { const a = p.asoc.find(a => (a.x === id || a.y === id) && R.pos.has(a.x === id ? a.y : a.x)); if (!a) continue; const o = a.x === id ? a.y : a.x, v = p.nodos.find(n => n.id === o)?.antes, c = R.pos.get(o); if (!v) continue; mover(id, c.x - v.x, c.y - v.y); mover(a.id, c.x - v.x, c.y - v.y); }
  for (const [id, c] of R.pos) { poner(id, c); if (R.texto.has(id) || p.nodos.some(n => n.id === id && /(Event|Gateway)$/.test(n.t))) rotulo2(id, R.texto.get(id)); }
  for (const [id, P] of R.rutas) { puntos(id, P); rotulo2(id, R.etiqueta.get(id)); }
  return new XMLSerializer().serializeToString(D);
};
const ordenarXml = xml => { const D = leer(xml), p = planoDe(D); return p && p.nodos.length ? aplicarDibujo(D, p) : null; };

/* Del proceso en datos (lo que responde Claude) a un BPMN dibujado */
const TIPOS_IA = { inicio: 'startEvent', fin: 'endEvent', tarea: 'task', usuario: 'userTask', manual: 'manualTask', automatica: 'serviceTask', envio: 'sendTask', recepcion: 'receiveTask', espera: 'intermediateCatchEvent', decision: 'exclusiveGateway', paralelo: 'parallelGateway' };
const crearXml = M => {
  const f = M.flechas.map((e, i) => ({ ...e, id: `f_${e.de}_${e.a}_${i}` })), lane = i => 'rol_' + (i + 1);
  const doc = n => { const t = escribirFicha({ sistema: n.sistema, fuente: n.fuente, origen: n.origen }); return t ? `<bpmn:documentation>${esc(t).replace(/&#10;/g, '\n')}</bpmn:documentation>` : ''; };
  const paso = n => { const t = TIPOS_IA[n.tipo] || 'task'; return `<bpmn:${t} id="${n.id}"${n.nombre ? ` name="${esc(n.nombre)}"` : ''}>${doc(n)}${f.filter(e => e.a === n.id).map(e => `<bpmn:incoming>${e.id}</bpmn:incoming>`).join('')}${f.filter(e => e.de === n.id).map(e => `<bpmn:outgoing>${e.id}</bpmn:outgoing>`).join('')}${n.tipo === 'espera' ? `<bpmn:timerEventDefinition id="t_${n.id}"/>` : ''}</bpmn:${t}>`; };
  const forma = (i, x = '') => `<bpmndi:BPMNShape id="${i}_di" bpmnElement="${i}"${x}><dc:Bounds x="0" y="0" width="0" height="0"/></bpmndi:BPMNShape>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions ${Object.entries(URI).map(([k, v]) => `xmlns:${k}="${v}"`).join(' ')} id="Definiciones" targetNamespace="http://bpmn.io/schema/bpmn">
<bpmn:collaboration id="Colaboracion"><bpmn:participant id="Participante" name="${esc(M.proceso)}" processRef="Proceso"/></bpmn:collaboration>
<bpmn:process id="Proceso" name="${esc(M.proceso)}" isExecutable="false"><bpmn:laneSet id="Roles">${M.roles.map((r, i) => `<bpmn:lane id="${lane(i)}" name="${esc(r)}">${M.pasos.filter(n => n.rol === i).map(n => `<bpmn:flowNodeRef>${n.id}</bpmn:flowNodeRef>`).join('')}</bpmn:lane>`).join('')}</bpmn:laneSet>
${M.pasos.map(paso).join('\n')}
${f.map(e => `<bpmn:sequenceFlow id="${e.id}"${e.condicion ? ` name="${esc(e.condicion)}"` : ''} sourceRef="${e.de}" targetRef="${e.a}"/>`).join('\n')}</bpmn:process>
<bpmndi:BPMNDiagram id="Diagrama"><bpmndi:BPMNPlane id="Plano" bpmnElement="Colaboracion">${forma('Participante', ' isHorizontal="true"')}${M.roles.map((_, i) => forma(lane(i), ' isHorizontal="true"')).join('')}${M.pasos.map(n => forma(n.id)).join('')}${f.map(e => `<bpmndi:BPMNEdge id="${e.id}_di" bpmnElement="${e.id}"><di:waypoint x="0" y="0"/><di:waypoint x="0" y="0"/></bpmndi:BPMNEdge>`).join('')}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`;
  return ordenarXml(xml);
};
