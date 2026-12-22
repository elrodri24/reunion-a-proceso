/* Revisión de lógica sin IA: recorre el proceso como si se ejecutara y busca bloqueos, repeticiones y ciclos sin salida.
   grafo = { nodos: [{ id, tipo, pegadoA, corta }], flechas: [{ id, de, a }] }; tipo: 'xor', 'and', 'or', 'fin', 'enlace' u otro */
const analizarFlujo = ({ nodos: N, flechas: F }) => {
  const R = [], ya = new Set(), pon = (id, clave) => { const k = clave + id; if (!ya.has(k)) { ya.add(k); R.push({ id, clave }); } };
  const nodo = new Map(N.map(n => [n.id, n])), sale = new Map(N.map(n => [n.id, []])), entra = new Map(N.map(n => [n.id, []])), pegados = new Map();
  for (const f of F) { sale.get(f.de)?.push(f.id); entra.get(f.a)?.push(f.id); }
  for (const n of N) if (n.pegadoA) pegados.set(n.pegadoA, [...(pegados.get(n.pegadoA) || []), n]);
  const flecha = new Map(F.map(f => [f.id, f])), sigue = n => sale.get(n).map(f => flecha.get(f).a);
  const inicios = N.filter(n => !n.pegadoA && !entra.get(n.id).length && sale.get(n.id).length);
  /* ciclos: pasos a los que se llega, pero desde los que ya no se puede terminar */
  const visto = new Set(), cola = inicios.map(n => n.id);
  while (cola.length) { const x = cola.pop(); if (visto.has(x)) continue; visto.add(x); cola.push(...sigue(x), ...(pegados.get(x) || []).map(b => b.id)); }
  const termina = new Set(N.filter(n => n.tipo === 'fin' || !sale.get(n.id).length).map(n => n.id)); let crece = true;
  while (crece) { crece = false; for (const n of N) if (!termina.has(n.id) && [...sigue(n.id), ...(pegados.get(n.id) || []).map(b => b.id)].some(x => termina.has(x))) { termina.add(n.id); crece = true; } }
  const preso = N.find(n => visto.has(n.id) && !termina.has(n.id)); if (preso) pon(preso.id, 'ciclo');
  /* estas figuras necesitan reglas que aquí no se simulan: mejor callar que acusar en falso */
  if (N.some(n => n.tipo === 'or' || n.tipo === 'enlace') || N.length > 120) return R;
  const clave = m => [...m].sort(([a], [b]) => a < b ? -1 : 1).map(([f, c]) => f + c).join(), dobles = new Set(); let pasos = 0;
  for (const i of inicios) {
    const hechos = new Set(), pila = [new Map()]; for (const f of sale.get(i.id)) { pila[0].set(f, 1); if (i.tipo === 'xor') break; }
    while (pila.length && pasos < 6000) {
      const m = pila.pop(), k = clave(m); if (hechos.has(k)) continue; hechos.add(k); pasos++;
      let avanza = false; const da = (quita, pone) => { const x = new Map(m); for (const f of quita) x.get(f) > 1 ? x.set(f, x.get(f) - 1) : x.delete(f); let doble = false; for (const f of pone) { const c = (x.get(f) || 0) + 1; x.set(f, Math.min(c, 2)); if (c > 1) { dobles.add(f); doble = true; } } avanza = true; if (!doble) pila.push(x); };
      const listos = new Set([...m.keys()].map(f => flecha.get(f).a));
      for (const id of listos) {
        const n = nodo.get(id), E = entra.get(id), S = sale.get(id); if (!n) continue;
        if (n.tipo === 'and') { if (E.every(f => m.has(f))) da(E, S); continue; }
        for (const f of E) if (m.has(f)) {
          if (n.tipo === 'xor') { if (S.length) S.forEach(s => da([f], [s])); else da([f], []); } else da([f], n.tipo === 'fin' ? [] : S);
          for (const b of pegados.get(id) || []) da([f], b.corta === false ? [...S, ...sale.get(b.id)] : sale.get(b.id));
        }
      }
      if (!avanza && m.size) for (const f of m.keys()) if (nodo.get(flecha.get(f).a)?.tipo === 'and') pon(flecha.get(f).a, 'bloqueo');
    }
  }
  const culpa = [...dobles].map(f => flecha.get(f).de).filter(id => nodo.get(id).tipo !== 'and' && entra.get(id).length > 1);
  (culpa.length ? culpa : [...dobles].slice(0, 1).map(f => flecha.get(f).de)).forEach(id => pon(id, 'repetido'));
  return R;
};
const AVISO_LOGICA = {
  bloqueo: q => `${q} espera caminos que no siempre llegan juntos: el proceso puede quedarse detenido.`,
  repetido: q => `En ${q} se juntan caminos en paralelo sin esperarse: lo que sigue puede hacerse dos veces.`,
  ciclo: q => `Desde ${q} el proceso da vueltas y no llega a ningún fin.`
};
