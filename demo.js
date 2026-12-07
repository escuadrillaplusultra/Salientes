/* DEMO del Gestor de Salientes con datos INVENTADOS.
 * Se carga solo en demo.html y demo-gestores.html (las genera tests/hacer_demo.js a partir de las páginas reales).
 * Contesta aquí mismo, en el navegador, a las llamadas que las páginas hacen al servidor: no se envía nada a
 * Google y no se toca ninguna hoja real. Los cambios se guardan solo en este navegador (botón "Reiniciar demo"). */
(function () {
  'use strict';
  var GUARDADO = 'salientes_demo_v2';
  var CLAVE = 'd'.repeat(32);
  var GESTORES = /gestores/.test(location.pathname);
  var YO = 'LAURA MARTÍN';

  // El enlace personal de la demo lleva su clave inventada, como los de verdad
  if (!/[#&?](k|g)=/.test(location.href)) {
    try { history.replaceState(null, '', location.pathname + location.search + '#' + (GESTORES ? 'g' : 'k') + '=' + CLAVE); } catch (e) { /* sin historial */ }
  }

  // ---------- Fechas ----------
  var DIA = 864e5;
  function hoy0() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); }
  function es(d) { return dos(d.getDate()) + '/' + dos(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function deIso(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function laborable(desde, n) { // n-ésimo día laborable desde hoy (n<0 hacia atrás)
    var d = new Date(desde.getTime()), paso = n < 0 ? -1 : 1, k = Math.abs(n);
    while (k > 0) { d = new Date(d.getTime() + paso * DIA); if (d.getDay() % 6) k--; }
    return d;
  }

  // ---------- Datos inventados (siempre los mismos) ----------
  var SECC = ['1ª sección', '2ª sección', '3ª sección'];
  var GENTE = [
    ['LAURA MARTÍN', 0, true], ['PABLO RUIZ', 0], ['MARÍA LÓPEZ', 0], ['JORGE SANZ', 0], ['ELENA GIL', 0], ['DAVID MORENO', 0], ['SARA NAVARRO', 0],
    ['ÁLVARO DÍAZ', 1, true], ['LUCÍA ROMERO', 1], ['IVÁN TORRES', 1], ['CARMEN VEGA', 1], ['RUBÉN CASTRO', 1], ['NURIA ORTIZ', 1],
    ['SERGIO RAMOS', 2, true], ['PAULA DELGADO', 2], ['ADRIÁN MOLINA', 2], ['MARTA SUÁREZ', 2], ['HUGO BLANCO', 2], ['ANA IGLESIAS', 2], ['RAÚL PRIETO', 2]
  ];
  var MOTIVOS = ['Guardia en Palacio', 'Servicio de honores', 'Escolta', 'Guardia de fin de semana', 'Relevo solemne', 'Servicio nocturno'];
  var ESTADOS = ['Pendiente', 'Autorizado', 'Aprobado', 'Rechazado'];

  function generar() {
    var h = hoy0(), sal = [], sol = [], n = 0, s = 7;
    function azar(m) { s = (s * 9301 + 49297) % 233280; return Math.floor(s / 233280 * m); }
    GENTE.forEach(function (g, i) {
      var cuantos = 1 + azar(3);
      for (var j = 0; j < cuantos; j++) {
        n++;
        var f = laborable(h, -(5 + azar(80)));
        sal.push({ codigo: 'S' + (n < 10 ? '00' : '0') + n, nombre: g[0], fecha: iso(f), motivo: MOTIVOS[azar(MOTIVOS.length)], dias: 1 + azar(3), seccion: SECC[g[1]], estado: 'Activo', fila: n + 1 });
      }
      if (i % 2 === 0 || g[2]) {
        var mio = sal.filter(function (x) { return x.nombre === g[0]; });
        var pedidos = 1 + azar(2);
        for (var k = 0; k < pedidos && k < mio.length; k++) {
          var est = ESTADOS[azar(4)];
          var dia = est === 'Aprobado' && azar(2) ? laborable(h, -(1 + azar(15))) : laborable(h, 2 + azar(20));
          sol.push({ id: String(1700000000000 + sol.length), nombre: g[0], seccion: SECC[g[1]], dia: iso(dia), saliente: mio[k].codigo, estado: est,
            obs: est === 'Rechazado' ? 'Coincide con un servicio' : '' });
        }
      }
    });
    // Algunas pendientes de hoy para que haya trabajo en "Por autorizar"
    ['PABLO RUIZ', 'LUCÍA ROMERO', 'HUGO BLANCO'].forEach(function (nom, i) {
      var su = sal.find(function (x) { return x.nombre === nom; });
      sol.push({ id: String(1800000000000 + i), nombre: nom, seccion: su.seccion, dia: iso(laborable(h, 3 + i)), saliente: su.codigo, estado: i === 2 ? 'Autorizado' : 'Pendiente', obs: '' });
    });
    // Anulaciones: una pedida (aprobada, de otra persona) y una ya anulada
    var hoyTxt = es(h), otra = sol.find(function (x) { return x.nombre !== YO && x.estado === 'Aprobado' && x.dia >= iso(h); });
    if (otra) otra.obs = 'Anulación pedida (' + hoyTxt + '): me cambian el servicio';
    var mi = sal.find(function (x) { return x.nombre === YO; });
    if (mi) {
      sol.push({ id: String(1800000000010), nombre: YO, seccion: mi.seccion, dia: iso(laborable(h, 6)), saliente: mi.codigo, estado: 'Aprobado', obs: '' });
      sol.push({ id: String(1800000000011), nombre: YO, seccion: mi.seccion, dia: iso(laborable(h, 9)), saliente: mi.codigo, estado: 'Pendiente', obs: '' });
    }
    return { sal: sal, sol: sol, siguiente: n + 1 };
  }

  var BD;
  function cargarBD() {
    try { BD = JSON.parse(localStorage.getItem(GUARDADO) || 'null'); } catch (e) { BD = null; }
    if (!BD || !BD.sal) BD = generar();
  }
  function guardarBD() { try { localStorage.setItem(GUARDADO, JSON.stringify(BD)); } catch (e) { /* sin almacenamiento: solo dura esta visita */ } }
  cargarBD();

  // ---------- Cálculos (como la hoja) ----------
  function usados(cod) { return BD.sol.filter(function (x) { return x.saliente === cod && x.estado !== 'Rechazado'; }).length; }
  function saldo(nom) {
    var gen = 0, apr = 0, pen = 0;
    BD.sal.forEach(function (x) { if (x.nombre === nom && x.estado === 'Activo') gen += x.dias; });
    BD.sol.forEach(function (x) { if (x.nombre !== nom) return; if (x.estado === 'Aprobado') apr++; else if (x.estado !== 'Rechazado') pen++; });
    return { generados: String(gen), aprobados: String(apr), pendientes: String(pen), disponibles: String(gen - apr - pen) };
  }
  function filaSaldo(g) { var s = saldo(g[0]); s.nombre = g[0]; return s; }
  function filaSaldoSec(g) { var s = saldo(g[0]); return { nombre: g[0], seccion: SECC[g[1]], generados: s.generados, aprobados: s.aprobados, pendientes: s.pendientes, disponibles: s.disponibles }; }
  var PRIV_DEMO=[["Responsable", "Unidad de ejemplo (demo)."], ["Para qué", "Llevar la cuenta de los días de saliente: los que se generan, las solicitudes y su autorización y aprobación."], ["Qué datos", "Nombre y apellidos, sección, correo electrónico, los días y lo que se escribe en los formularios. No escribas datos de salud ni motivos personales."], ["Base jurídica", "Base de ejemplo."], ["Quién los ve", "Los gestores de los salientes de la unidad. El cabo de tu sección ve los saldos y los días pedidos de su sección. Se guardan en servicios de Google (Hojas de cálculo, Formularios y Gmail)."], ["Cuánto tiempo", "Mientras estés en la unidad y 12 meses más; después se anonimizan. Lo archivado se borra a los 2 años. Las copias de seguridad semanales se borran solas a las 12 semanas."], ["Tus derechos", "Puedes pedir una copia de tus datos, corregirlos, borrarlos u oponerte, escribiendo a derechos@ejemplo.es. Delegado de Protección de Datos: dpd@ejemplo.es. Si no te atienden, puedes reclamar ante la Agencia Española de Protección de Datos (www.aepd.es)."]];
  // Recorrido de ejemplo (la web real lo saca del registro de Actividad)
  function recorridoDemo(p) {
    var hoy = new Date(), f = function (dias, h) { var d = new Date(hoy.getTime() - dias * 864e5); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear() + ' ' + h; };
    if (p.tipo === 'saliente') return { total: 1, lineas: [{ cuando: f(20, '08:12'), que: 'Cargado por el cabo desde su web', quien: 'Cabo de ejemplo', detalle: '1 día(s) · 1ª sección' }] };
    return { total: 3, lineas: [
      { cuando: f(3, '10:14'), que: 'Pedida', quien: p.nombre || '', detalle: '' },
      { cuando: f(3, '11:30'), que: 'Autorizada', quien: 'Gestor de ejemplo', detalle: '' },
      { cuando: f(2, '09:05'), que: 'Aprobada', quien: 'Jefe de ejemplo', detalle: '' }] };
  }
  var FESTIVOS = [['2026-12-08', 'Inmaculada Concepción'], ['2026-12-25', 'Natividad del Señor'], ['2027-01-01', 'Año Nuevo'], ['2027-01-06', 'Epifanía del Señor'], ['2027-03-19', 'San José'], ['2027-03-25', 'Jueves Santo'], ['2027-03-26', 'Viernes Santo'], ['2027-05-01', 'Fiesta del Trabajo'], ['2027-08-16', 'Lunes siguiente a la Asunción'], ['2027-10-12', 'Fiesta Nacional de España'], ['2027-11-01', 'Todos los Santos'], ['2027-12-06', 'Día de la Constitución'], ['2027-12-08', 'Inmaculada Concepción'], ['2027-12-25', 'Natividad del Señor']].map(function (f) { return { iso: f[0], nombre: f[1] }; });
  function proximosFestivos() { var h = iso(hoy0()), fin = iso(new Date(hoy0().getTime() + 120 * DIA)); return FESTIVOS.filter(function (f) { return f.iso >= h && f.iso <= fin; }).slice(0, 4); }
  function ahora() { var d = new Date(); return es(d) + ' ' + dos(d.getHours()) + ':' + dos(d.getMinutes()); }
  function persona(nom) { return GENTE.find(function (g) { return g[0] === nom; }); }
  var porDiaDesc = function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0; };

  function datosPersonal() {
    var g = persona(YO), sec = SECC[g[1]];
    var mios = BD.sol.filter(function (x) { return x.nombre === YO; }).sort(porDiaDesc);
    var cabo = null;
    if (g[2]) {
      var gente = GENTE.filter(function (p) { return SECC[p[1]] === sec; });
      cabo = {
        seccion: sec,
        personas: gente.map(filaSaldo),
        solicitudes: BD.sol.filter(function (x) { return x.seccion === sec; }).sort(porDiaDesc).map(function (x) {
          var su = BD.sal.find(function (y) { return y.codigo === x.saliente; }) || {};
          return { nombre: x.nombre, dia: es(deIso(x.dia)), iso: x.dia, saliente: '', generado: su.fecha ? es(deIso(su.fecha)) : '', servicio: su.motivo || '', estado: x.estado };
        })
      };
    }
    return {
      nombre: YO,
      solicitudes: mios.map(function (x) {
        var anulada = x.estado === 'Rechazado' && /^Anulada/.test(x.obs);
        return { hoja: 'Disfrute ' + x.seccion, fila: Number(x.id), id: x.id, dia: es(deIso(x.dia)), iso: x.dia, saliente: x.saliente, estado: x.estado,
          anulada: anulada, anulacionPedida: x.estado !== 'Rechazado' && /^Anulación pedida/.test(x.obs), motivo: x.estado === 'Rechazado' && !anulada ? x.obs : '' };
      }),
      saldo: saldo(YO),
      salientes: BD.sal.filter(function (x) { return x.nombre === YO && x.estado === 'Activo' && x.dias - usados(x.codigo) > 0; }).map(function (x) {
        return { codigo: x.codigo, fecha: es(deIso(x.fecha)), motivo: x.motivo, dias: String(x.dias), quedan: String(x.dias - usados(x.codigo)) };
      }),
      cabo: cabo, festivos: proximosFestivos(), privacidad: PRIV_DEMO, hoy: iso(hoy0()), actualizado: ahora()
    };
  }

  function datosGestor() {
    return {
      yo: 'Gestor de la demo', puede: { autorizar: true, aprobar: true, texto: 'Ambas' },
      solicitudes: BD.sol.slice().sort(porDiaDesc).map(function (x) {
        return { hoja: 'Disfrute ' + x.seccion, seccion: x.seccion, fila: Number(x.id), id: x.id, nombre: x.nombre, dia: es(deIso(x.dia)), iso: x.dia, saliente: x.saliente, estado: x.estado, obs: x.obs };
      }),
      saldo: GENTE.map(filaSaldoSec),
      salientes: BD.sal.slice().reverse().map(function (x) {
        return { fila: x.fila, codigo: x.codigo, nombre: x.nombre, fecha: es(deIso(x.fecha)), iso: x.fecha, motivo: x.motivo, dias: String(x.dias),
          restantes: String(x.estado === 'Activo' ? Math.max(0, x.dias - usados(x.codigo)) : 0), seccion: x.seccion, estado: x.estado };
      }),
      secciones: SECC.slice(), estados: ESTADOS.slice(), festivos: FESTIVOS, privacidad: PRIV_DEMO, hoy: iso(hoy0()), actualizado: ahora()
    };
  }

  function cambiarEstado(p) {
    var s = BD.sol.find(function (x) { return x.id === String(p.id); });
    if (!s) return { ok: false, mensaje: 'No se encuentra la solicitud. Recarga la página.' };
    if (s.estado !== p.antes) return { ok: false, mensaje: 'Otra persona la ha cambiado mientras tanto. Recarga la página.' };
    s.estado = p.estado; s.obs = String(p.obs || '').slice(0, 150); guardarBD();
    return { ok: true, mensaje: 'Guardado: ' + s.nombre + ' · ' + es(deIso(s.dia)) + ' → ' + s.estado + '. (En la demo no se envía ningún correo.)' };
  }
  function anular(p) {
    var s = BD.sol.find(function (x) { return x.id === String(p.id) && x.nombre === YO; });
    if (!s) return { ok: false, mensaje: 'Esa solicitud ya no está. Recarga la página.' };
    if (s.estado === 'Rechazado') return { ok: false, mensaje: 'Esa solicitud ya está anulada o rechazada.' };
    if (/^Anulación pedida/.test(s.obs)) return { ok: false, mensaje: 'Ya has pedido anularla.' };
    var m = String(p.motivo || '').trim().slice(0, 150), extra = m ? ': ' + m : '';
    if (s.estado === 'Pendiente') { s.estado = 'Rechazado'; s.obs = 'Anulada por la persona (' + es(hoy0()) + ')' + extra; guardarBD();
      return { ok: true, estado: 'Anulada', mensaje: 'Solicitud anulada. Los días vuelven a tu saldo. (En la demo no se envía ningún correo.)' }; }
    s.obs = 'Anulación pedida (' + es(hoy0()) + ')' + extra + (s.obs ? ' · ' + s.obs : ''); guardarBD();
    return { ok: true, estado: 'Anulación pedida', mensaje: 'Anulación pedida. Te avisaremos por correo cuando un gestor la revise. (En la demo no se envía ningún correo.)' };
  }
  function anulacion(p) {
    var s = BD.sol.find(function (x) { return x.id === String(p.id); });
    if (!s || s.estado === 'Rechazado' || !/^Anulación pedida/.test(s.obs)) return { ok: false, mensaje: 'Esa solicitud ya no tiene la anulación pedida. Pulsa Actualizar.' };
    var m = String(p.motivo || '').trim().slice(0, 150);
    if (p.confirmar) { s.estado = 'Rechazado'; s.obs = 'Anulada a petición de la persona (' + es(hoy0()) + ')' + (m ? ': ' + m : ''); }
    else { var k = s.obs.indexOf(' · '); s.obs = k === -1 ? '' : s.obs.slice(k + 3); }
    guardarBD();
    return { ok: true, mensaje: s.nombre + ', ' + es(deIso(s.dia)) + ': ' + (p.confirmar ? 'anulación confirmada.' : 'se mantiene ' + s.estado.toLowerCase() + '.') + ' (En la demo no se envía ningún correo.)' };
  }
  function cambiarVarias(p, estado) {
    var obs = String(p.obs || '').trim(), res = (p.lista || []).map(function (x) {
      var s = BD.sol.find(function (y) { return y.id === String(x.id); });
      if (!s) return { id: x.id, ok: false, mensaje: 'No se encuentra la solicitud. Recarga la página.' };
      if (s.estado !== x.antes) return { id: x.id, ok: false, mensaje: 'Otra persona la ha cambiado mientras tanto. Recarga la página.' };
      s.estado = estado; if (obs) s.obs = obs.slice(0, 150);
      return { id: x.id, ok: true };
    });
    guardarBD();
    var bien = res.filter(function (r) { return r.ok; }).length;
    return { ok: bien > 0, resultados: res, mensaje: bien + (bien === 1 ? ' solicitud ' : ' solicitudes ') + (estado === 'Rechazado' ? 'rechazada' : 'autorizada') + (bien === 1 ? '.' : 's.') + ' (En la demo no se envía ningún correo.)' };
  }
  function cambiarSaliente(p) {
    var s = BD.sal.find(function (x) { return x.codigo === p.codigo; });
    if (!s) return { ok: false, mensaje: 'No se encuentra el saliente. Recarga la página.' };
    s.estado = p.estado; guardarBD();
    return { ok: true, mensaje: 'Saliente ' + s.codigo + ' de ' + s.nombre + ': ' + s.estado + '.' };
  }
  function cargar(p) {
    var g = persona(p.nombre), yo = persona(YO);
    if (!g || g[1] !== yo[1]) throw new Error('Solo puedes cargar salientes de la gente de ' + SECC[yo[1]] + '.');
    var dias = Number(p.dias);
    if (!(dias >= 1 && dias <= 10 && dias % 1 === 0)) throw new Error('El nº de días tiene que ser un número entero del 1 al 10.');
    if (!p.fecha || deIso(p.fecha) > hoy0()) throw new Error('La fecha en que se genera no puede ser posterior a hoy.');
    if (!String(p.motivo || '').trim()) throw new Error('Escribe el motivo o servicio.');
    var n = BD.siguiente++, cod = 'S' + (n < 10 ? '00' : n < 100 ? '0' : '') + n;
    BD.sal.push({ codigo: cod, nombre: g[0], fecha: p.fecha, motivo: String(p.motivo).trim().slice(0, 150), dias: dias, seccion: SECC[g[1]], estado: 'Activo', fila: n + 1 });
    guardarBD();
    return { codigo: cod, nombre: g[0], fecha: es(deIso(p.fecha)), dias: dias, motivo: String(p.motivo).trim() };
  }

  function responder(q) {
    try {
      if (!q.accion) return { ok: true, datos: datosPersonal() };
      if (q.accion === 'datos') return { ok: true, datos: datosGestor() };
      if (q.accion === 'estado') return { ok: true, datos: cambiarEstado(q.p || {}) };
      if (q.accion === 'rechazar') return { ok: true, datos: cambiarVarias(q.p || {}, 'Rechazado') };
      if (q.accion === 'autorizar') return { ok: true, datos: cambiarVarias(q.p || {}, 'Autorizado') };
      if (q.accion === 'saliente') return { ok: true, datos: cambiarSaliente(q.p || {}) };
      if (q.accion === 'anular') return { ok: true, datos: anular(q.p || {}) };
      if (q.accion === 'anulacion') return { ok: true, datos: anulacion(q.p || {}) };
      if (q.accion === 'cargar') return { ok: true, datos: cargar(q.p || {}) };
      if (q.accion === 'historial') return { ok: true, datos: recorridoDemo(q.p || {}) };
      return { ok: false, error: 'Petición no válida.' };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  // Las llamadas a la API de Google se contestan aquí; el resto va a la red como siempre
  var fetchReal = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (url, op) {
    if (/script\.google\.com/.test(String(url))) {
      var q = {};
      try { q = JSON.parse((op && op.body) || '{}'); } catch (e) { q = {}; }
      var r = responder(q);
      r.version = 'demo';
      return new Promise(function (ok) {
        setTimeout(function () { ok({ ok: true, status: 200, json: function () { return Promise.resolve(JSON.parse(JSON.stringify(r))); } }); }, 250);
      });
    }
    return fetchReal(url, op);
  };

  // Franja de la demo y enlaces a formularios reales desactivados
  function franja() {
    var b = document.createElement('div');
    b.id = 'franja-demo';
    b.setAttribute('role', 'note');
    b.style.cssText = 'position:sticky;top:0;z-index:2000;background:#FFD54F;color:#222;font:600 14px/1.35 system-ui,sans-serif;padding:8px 12px;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.25)';
    var otra = GESTORES ? 'demo.html' : 'demo-gestores.html';
    b.innerHTML = '<span id="franja-msg">DEMO con datos inventados: nada es real y no se envía ningún correo.</span> ' +
      '<a href="' + otra + '" style="color:#0B1087">' + (GESTORES ? 'Ver como persona (cabo)' : 'Ver como gestor') + '</a> · ' +
      '<a href="#" id="reiniciar-demo" style="color:#0B1087">Reiniciar demo</a>';
    document.body.insertBefore(b, document.body.firstChild);
    document.getElementById('reiniciar-demo').onclick = function (e) {
      e.preventDefault();
      try { [GUARDADO, 'salientes-demo-personal', 'salientes-demo-gestor'].forEach(function (k) { localStorage.removeItem(k); }); } catch (x) { /* nada */ }
      location.reload();
    };
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href*="docs.google.com"]') : null;
    if (!a) return;
    e.preventDefault();
    var n = document.getElementById('franja-demo');
    var m = document.getElementById('franja-msg');
    if (m) { m.textContent = 'En la demo no se abre el formulario de Google (en la real, este botón lo abre).'; n.style.background = '#FFB74D'; }
  }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', franja); else franja();
})();
