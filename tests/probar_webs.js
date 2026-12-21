// Prueba automática de las dos páginas (personal y gestores) con datos INVENTADOS.
// Abre cada página en Chromium, en móvil y en ordenador, sin tocar Google: las llamadas
// a la API se contestan aquí con los archivos de tests/datos. Uso: node tests/probar_webs.js
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const RAIZ = path.join(__dirname, '..');
const DATOS = n => JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', n + '.json'), 'utf8'));
const API_ESPERADA = 'https://script.google.com/macros/s/AKfycbzjyncu66LTYsWSUendF1XraUZ4619lJyGHaRH3suSt1P5mk7BIcwrnSxKHAGsxXt1v5A/exec';
const CAPTURAS = path.join(RAIZ, 'capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });

let total = 0, fallos = 0; const lista = [];
function ok(c, t) { total++; console.log((c ? 'OK    ' : 'FALLO ') + t); if (!c) { fallos++; lista.push(t); } }

// Servidor local con los archivos de la página, como GitHub Pages
const tipos = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.js': 'text/javascript' };
const servidor = http.createServer((req, res) => {
  const ruta = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  const f = path.join(RAIZ, ruta);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const CLAVE = 'a'.repeat(32);
const NO_VALE = { ok: true, datos: { error: 'Este enlace no es válido o ha caducado. Pide al responsable que te envíe uno nuevo.' } };
const NO_VALE_G = { ok: false, error: 'Este enlace de gestor no es válido o ha caducado. Pide al responsable uno nuevo.' };

async function abrir(navegador, base, pagina, clave, api, ancho) {
  const ctx = await navegador.newContext({ viewport: ancho === 'movil' ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push('JS: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errores.push('consola: ' + m.text()); });
  await p.route('https://script.google.com/**', r => {
    if (api === 'caida') return r.abort('internetdisconnected');
    if (api === 'error500') return r.fulfill({ status: 500, body: 'Error' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api) });
  });
  await p.goto(base + '/' + pagina + (clave ? '#' + (pagina === 'gestores.html' ? 'g' : 'k') + '=' + clave : ''), { waitUntil: 'load' });
  await p.waitForFunction(() => !/Cargando|Actualizando datos/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(300);
  const texto = await p.evaluate(() => document.body.innerText);
  const disenio = await p.evaluate(() => !/Times/i.test(getComputedStyle(document.body).fontFamily));
  const scrollLateral = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  return { p, ctx, errores, texto, scrollLateral, disenio };
}

(async () => {
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + servidor.address().port;
  const navegador = await chromium.launch();

  console.log('\n=== Comprobaciones de los archivos ===');
  for (const pagina of ['index.html', 'gestores.html']) {
    const html = fs.readFileSync(path.join(RAIZ, pagina), 'utf8');
    ok(html.indexOf("var API='" + API_ESPERADA + "'") > -1, pagina + ': usa la API de siempre (implementación "API webs carga rapida")');
    ok(/<meta name="robots" content="noindex">/.test(html), pagina + ': los buscadores no la indexan');
    ok(/<meta name="referrer" content="no-referrer">/.test(html), pagina + ': no pasa el enlace con la clave a otras webs');
    const externos = (html.match(/(?:src|href)="(https?:[^"]+)"/g) || []).map(x => x.replace(/^(?:src|href)="/, '').replace(/"$/, ''));
    ok(externos.every(u => /^https:\/\/(script\.google\.com|script\.googleusercontent\.com|cdn\.jsdelivr\.net)\//.test(u) || /^https:\/\/script\.google(usercontent)?\.com$/.test(u)), pagina + ': solo carga cosas de Google y jsDelivr');
  }
  ok(fs.existsSync(path.join(RAIZ, 'encabezado.png')), 'Existe la imagen de cabecera');

  const casos = [
    { n: 'Personal', pag: 'index.html', api: DATOS('personal'), ver: t => /ANA/.test(t) && /Mis próximas solicitudes|Salientes con días por disfrutar/i.test(t) && !/Saldo de cada persona/i.test(t), que: 've su nombre y sus solicitudes, y no ve la parte de cabo' },
    { n: 'Cabo', pag: 'index.html', api: DATOS('cabo'), ver: t => /BEA/.test(t) && /Saldo de cada persona/i.test(t), que: 've su nombre y el saldo de su sección' },
    { n: 'Personal, enlace no válido', pag: 'index.html', api: NO_VALE, ver: t => /no es válido/.test(t), que: 'dice que el enlace no vale' },
    { n: 'Personal, sin clave', pag: 'index.html', sinClave: true, api: NO_VALE, ver: t => /no es válido/.test(t), que: 'dice que el enlace no vale' },
    { n: 'Personal, sin conexión', pag: 'index.html', api: 'caida', ver: t => /No se pudo conectar|conexión/i.test(t), que: 'avisa de que no hay conexión' },
    { n: 'Personal, Google da error', pag: 'index.html', api: 'error500', ver: t => /No se pudo conectar|conexión|inténtalo/i.test(t), que: 'avisa sin romperse' },
    { n: 'Gestor (Ambas)', pag: 'gestores.html', api: DATOS('gestor_ambas'), ver: t => /Hace Ambas/.test(t) && /Pendiente/.test(t), que: 've su nombre y las pendientes' },
    { n: 'Gestor (Aprobar)', pag: 'gestores.html', api: DATOS('gestor_aprobar'), ver: t => /Solo Aprueba/.test(t), que: 've su nombre' },
    { n: 'Gestor (Autorizar)', pag: 'gestores.html', api: DATOS('gestor_autorizar'), ver: t => /Solo Autoriza/.test(t), que: 've su nombre' },
    { n: 'Gestor, enlace no válido', pag: 'gestores.html', api: NO_VALE_G, ver: t => /no es válido/.test(t), que: 'dice que el enlace no vale' },
    { n: 'Gestor, sin clave', pag: 'gestores.html', sinClave: true, api: NO_VALE_G, ver: t => /no es válido/.test(t), que: 'dice que el enlace no vale' },
    { n: 'Gestor, sin conexión', pag: 'gestores.html', api: 'caida', ver: t => /No se pudo conectar|conexión/i.test(t), que: 'avisa de que no hay conexión' }
  ];
  for (const c of casos) {
    console.log('\n=== ' + c.n + ' ===');
    for (const ancho of ['movil', 'ordenador']) {
      const r = await abrir(navegador, base, c.pag, c.sinClave ? '' : CLAVE, c.api, ancho);
      ok(c.ver(r.texto), c.n + ' (' + ancho + '): ' + c.que + (c.ver(r.texto) ? '' : ' -> se ve: ' + r.texto.replace(/\s+/g, ' ').slice(0, 400)));
      ok(r.errores.length === 0, c.n + ' (' + ancho + '): sin errores en la página' + (r.errores.length ? ' -> ' + r.errores.join(' | ') : ''));
      if (process.env.CI) ok(r.disenio, c.n + ' (' + ancho + '): carga el diseño (Bootstrap)');
      ok(!r.scrollLateral, c.n + ' (' + ancho + '): no se sale de la pantalla por los lados');
      if (c.n === 'Gestor (Aprobar)') {
        const pend = await r.p.evaluate(() => {
          const o = [...document.querySelectorAll('#fe option')].find(x => x.value === 'Pendiente');
          return { opcionVisible: !!o && !o.hidden && !o.disabled, enTabla: document.querySelectorAll('.est-Pendiente').length };
        });
        ok(!pend.opcionVisible && pend.enTabla === 0, c.n + ' (' + ancho + '): no ve solicitudes en Pendiente ni el filtro "Pendiente"');
      }
      await r.p.screenshot({ path: path.join(CAPTURAS, c.n.replace(/[^\wáéíóúñ]+/gi, '_') + '_' + ancho + '.png'), fullPage: true });
      await r.ctx.close();
    }
  }
  // Segunda visita: la página enseña al momento lo último que vio y luego lo actualiza
  {
    console.log('\n=== Segunda visita (lo último visto) ===');
    const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage(); const errores = []; p.on('pageerror', e => errores.push(e.message));
    let lenta = false;
    await p.route('https://script.google.com/**', async r => { if (lenta) await new Promise(x => setTimeout(x, 3000)); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATOS('personal')) }); });
    await p.goto(base + '/index.html#k=' + CLAVE); await p.waitForFunction(() => /ANA/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
    lenta = true; await p.reload(); await p.waitForTimeout(800);
    const t = await p.evaluate(() => document.body.innerText);
    ok(/ANA/.test(t), 'Con la API lenta, la segunda visita ya enseña los datos guardados mientras actualiza');
    ok(errores.length === 0, 'Segunda visita: sin errores en la página');
    await ctx.close();
  }

  // Cabo: cargar un saliente generado desde su web (una persona por carga)
  for (const ancho of ['movil', 'ordenador']) {
    console.log('\n=== Cabo: cargar salientes (' + ancho + ') ===');
    const ctx = await navegador.newContext({ viewport: ancho === 'movil' ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
    const p = await ctx.newPage(); const errores = []; p.on('pageerror', e => errores.push(e.message));
    const cabo = DATOS('cabo'); const enviados = []; let respuesta = 'bien';
    await p.route('https://script.google.com/**', r => {
      const q = JSON.parse(r.request().postData() || '{}');
      if (q.accion !== 'cargar') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cabo) });
      enviados.push(q);
      if (respuesta === 'caida') return r.abort('internetdisconnected');
      const body = respuesta === 'bien'
        ? { ok: true, datos: { codigo: 'S123', nombre: q.p.nombre, fecha: '30/11/2026', dias: q.p.dias, motivo: q.p.motivo } }
        : { ok: false, error: 'Solo puedes cargar salientes de la gente de 2ª sección.' };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await p.goto(base + '/index.html#k=' + CLAVE); await p.waitForSelector('text=Cargar salientes generados');
    const boton = p.locator('button', { hasText: 'Cargar salientes generados' });
    ok(await boton.count() === 1 && !(await p.locator('a[href*="docs.google.com/forms"]', { hasText: 'Cargar' }).count()), 'El botón abre la pantalla de la web, no el formulario');
    await boton.click();
    const nombres = await p.locator('.lista-carga label').allInnerTexts();
    const gente = cabo.datos.cabo.personas.map(x => x.nombre);
    ok(nombres.length === gente.length && gente.every(n => nombres.some(t => t.indexOf(n) === 0)), 'Solo salen las personas de su sección: ' + gente.join(', '));
    ok(await p.locator('.lista-carga input[type=radio]').count() === gente.length && await p.locator('.lista-carga input[type=checkbox]').count() === 0, 'Se elige una sola persona');
    await p.click('button:has-text("Cargar saliente")');
    ok(/Elige a la persona/.test(await p.locator('.alert-danger').innerText()) && enviados.length === 0, 'Sin persona: avisa y no envía nada');
    await p.locator('.lista-carga label', { hasText: gente[1] }).click();
    await p.fill('#c-fecha', '2026-11-30'); await p.selectOption('#c-dias', '2');
    await p.click('button:has-text("Cargar saliente")');
    ok(/motivo/.test(await p.locator('.alert-danger').innerText()) && enviados.length === 0, 'Sin motivo: avisa y no envía nada');
    await p.fill('#c-motivo', 'Guardia en Palacio');
    await p.click('button:has-text("Cargar saliente")'); await p.waitForSelector('.alert-success');
    const e1 = enviados[0] || {};
    ok(e1.accion === 'cargar' && e1.clave === CLAVE && e1.p && e1.p.nombre === gente[1] && e1.p.fecha === '2026-11-30' && e1.p.dias === 2 && e1.p.motivo === 'Guardia en Palacio', 'Envía al servidor la persona, fecha, días y motivo con su clave');
    const okTxt = await p.locator('.alert-success').innerText();
    ok(/Cargado: S123/.test(okTxt) && okTxt.indexOf(gente[1]) > -1, 'Dice que se ha cargado y con qué código');
    ok(await p.inputValue('#c-motivo') === 'Guardia en Palacio' && await p.inputValue('#c-fecha') === '2026-11-30' && !(await p.locator('.lista-carga input:checked').count()), 'Para cargar otro: mantiene fecha, días y motivo, y hay que volver a elegir persona');
    if (ancho === 'movil') await p.screenshot({ path: path.join(CAPTURAS, 'Cabo_cargado_movil.png'), fullPage: true });
    respuesta = 'mal'; await p.locator('.lista-carga label', { hasText: gente[0] }).click();
    await p.click('button:has-text("Cargar saliente")'); await p.waitForSelector('.alert-danger:not([hidden])');
    ok(/Solo puedes cargar/.test(await p.locator('.alert-danger').innerText()) && await p.locator('button:has-text("Cargar saliente")').isEnabled(), 'Si el servidor lo rechaza, enseña el motivo y deja reintentar');
    respuesta = 'caida'; await p.click('button:has-text("Cargar saliente")'); await p.waitForFunction(() => /confirmar la carga/.test(document.body.innerText));
    ok(true, 'Sin conexión: avisa de que no se pudo confirmar');
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)), 'No se sale de la pantalla por los lados');
    await p.click('text=← Volver a mis salientes');
    ok(/Saldo de cada persona/i.test(await p.evaluate(() => document.body.innerText)), 'Volver: regresa a su página');
    ok(errores.length === 0, 'Sin errores en la página' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }
  // El personal que no es cabo no ve el botón
  {
    const r = await abrir(navegador, base, 'index.html', CLAVE, DATOS('personal'), 'movil');
    ok(!/Cargar salientes generados/.test(r.texto), 'Quien no es cabo no ve el botón de cargar');
    await r.ctx.close();
  }

  // Versión al pie de las dos webs (web y servidor)
  for (const [pag, datos, nombre] of [['index.html', DATOS('personal'), 'Personal'], ['gestores.html', DATOS('gestor_ambas'), 'Gestores']]) {
    for (const ancho of ['movil', 'ordenador']) {
      const r = await abrir(navegador, base, pag, CLAVE, Object.assign({}, datos, { version: '10 (2/12/2026)' }), ancho);
      const pie = await r.p.locator('#version').innerText();
      ok(/Versión web .+ · servidor 10 \(2\/12\/2026\)/.test(pie), nombre + ' (' + ancho + '): versión de la web y del servidor al pie');
      ok(r.errores.length === 0 && !r.scrollLateral, nombre + ' (' + ancho + '): sin errores ni scroll lateral con el pie');
      await r.p.screenshot({ path: path.join(CAPTURAS, 'Version_' + nombre + '_' + ancho + '.png'), fullPage: true });
      await r.ctx.close();
    }
  }
  {
    const r = await abrir(navegador, base, 'index.html', CLAVE, DATOS('personal'), 'movil');
    ok(/^Versión web [^·]+$/.test((await r.p.locator('#version').innerText()).trim()), 'Con un servidor antiguo (sin versión) solo sale la de la web');
    await r.ctx.close();
  }

  // Instalable en el móvil: manifiesto válido cuyo inicio es el enlace personal (con la clave)
  for (const [pag, datos, nombre, letra] of [['index.html', DATOS('personal'), 'Personal', 'k'], ['gestores.html', DATOS('gestor_ambas'), 'Gestores', 'g']]) {
    const r = await abrir(navegador, base, pag, CLAVE, datos, 'movil');
    const cdp = await r.ctx.newCDPSession(r.p);
    const man = await cdp.send('Page.getAppManifest');
    let m = {}; try { m = JSON.parse(man.data || '{}'); } catch (e) { /* vacío */ }
    const graves = (man.errors || []).filter(e => e.critical);
    ok(!graves.length && m.display === 'standalone' && m.icons && m.icons.length === 2, nombre + ': manifiesto de instalación válido' + (graves.length ? ' -> ' + JSON.stringify(graves) : ''));
    ok(String(m.start_url).endsWith(pag + '#' + letra + '=' + CLAVE), nombre + ': el icono abre el enlace con su clave');
    ok(!!(man.manifest && String(man.manifest.startUrl).endsWith('#' + letra + '=' + CLAVE)), nombre + ': Chrome conserva la clave al instalar');
    for (const ic of m.icons || []) {
      const st = await r.p.evaluate(u => fetch(u).then(x => x.status + ' ' + x.headers.get('content-type')), ic.src);
      ok(/^200 image\/png/.test(st), nombre + ': icono ' + ic.sizes + ' disponible');
    }
    ok(await r.p.evaluate(() => !!document.querySelector('link[rel=apple-touch-icon]') && !!document.querySelector('meta[name=apple-mobile-web-app-capable]')), nombre + ': preparada también para iPhone');
    ok(r.errores.length === 0, nombre + ': sin errores en la página');
    await r.ctx.close();
  }

  // Autorizar/aprobar: la pantalla cambia al momento y se guarda por detrás; si el servidor dice que no, vuelve atrás
  console.log('\n=== Cambio de estado al instante ===');
  for (const [caso, respuesta] of [['ok', { ok: true, datos: { ok: true, mensaje: 'Guardado.' } }], ['no', { ok: true, datos: { ok: false, mensaje: 'Otro gestor la ha cambiado a "Rechazado" mientras tanto. Pulsa Actualizar.' } }], ['caida', null]]) {
    const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage(); const errores = []; const pedidos = []; let guardado = null;
    p.on('pageerror', e => errores.push(e.message));
    await p.route('https://script.google.com/**', async r => {
      const q = JSON.parse(r.request().postData() || '{}'); pedidos.push(q.accion);
      if (q.accion !== 'estado') {
        const d = DATOS('gestor_ambas'); // como el servidor de verdad: tras guardar, la hoja ya tiene el cambio
        if (guardado) d.datos.solicitudes.forEach(x => { if (x.id === guardado.id) x.estado = guardado.estado; });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
      }
      await new Promise(f => setTimeout(f, 2500)); // el servidor tarda
      if (respuesta && respuesta.datos.ok) guardado = q.p;
      if (!respuesta) return r.abort('internetdisconnected');
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(respuesta) });
    });
    await p.goto(base + '/gestores.html#g=' + CLAVE); await p.waitForFunction(() => /Por autorizar \d+/.test(document.body.innerText) && !/Cargando/.test(document.body.innerText));
    const n = async () => Number(await p.locator('#npr').innerText());
    const antes = await n();
    await p.locator('button:text-is("Autorizar") >> visible=true').first().click();
    const t0 = Date.now(); await p.click('#dsi');
    await p.waitForFunction(k => Number(document.getElementById('npr').textContent) === k - 1, antes, { timeout: 1000 }).catch(() => {});
    const ms = Date.now() - t0, ya = await n();
    ok(ya === antes - 1 && ms < 1000, 'Al instante (' + caso + '): la solicitud sale de "Por autorizar" sin esperar al servidor (' + ms + ' ms)');
    ok(await p.evaluate(() => !document.getElementById('zona').inert && document.getElementById('velo').hidden), 'Al instante (' + caso + '): la pantalla no se bloquea y se puede seguir');
    if (caso === 'ok') await p.screenshot({ path: path.join(CAPTURAS, 'Cambio_al_instante_movil.png') });
    await p.waitForTimeout(3200);
    const fin = await n(), aviso = await p.locator('#avisot').innerText();
    if (caso === 'ok') ok(fin === antes - 1 && pedidos.filter(x => x === 'datos').length >= 2 && !/Actualizando/.test(await p.evaluate(() => document.body.innerText)), 'Al instante (ok): se queda así y los datos se ponen al día por detrás');
    else ok(fin === antes && (caso === 'no' ? /Otro gestor/.test(aviso) : /Sigue como estaba/.test(aviso)), 'Al instante (' + caso + '): vuelve a como estaba y avisa (' + aviso.slice(0, 60) + ')');
    if (caso === 'no') await p.screenshot({ path: path.join(CAPTURAS, 'Cambio_rechazado_por_servidor_movil.png') });
    ok(errores.length === 0, 'Al instante (' + caso + '): sin errores' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }

  // Rechazar varias a la vez (v16): marcar las de un día, un motivo para todas, al instante; si alguna falla, vuelve
  console.log('\n=== Rechazar varias a la vez ===');
  for (const ancho of ['movil', 'ordenador']) {
    const ctx = await navegador.newContext({ viewport: ancho === 'movil' ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
    const p = await ctx.newPage(); const errores = []; let pedido = null;
    p.on('pageerror', e => errores.push(e.message));
    await p.route('https://script.google.com/**', async r => {
      const q = JSON.parse(r.request().postData() || '{}');
      if (q.accion !== 'rechazar') { const d = DATOS('gestor_ambas'); if (pedido) d.datos.solicitudes.forEach(x => { if (x.id === pedido.p.lista[0].id) x.estado = 'Rechazado'; }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }); }
      pedido = q; await new Promise(f => setTimeout(f, 1500));
      const res = q.p.lista.map((x, i) => ({ id: x.id, ok: i === 0, mensaje: i === 0 ? '' : 'Otro gestor la ha cambiado a "Autorizado" mientras tanto. Pulsa Actualizar.' }));
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, datos: { ok: true, resultados: res, mensaje: '1 solicitud rechazada. 1 no se ha podido rechazar: Otro gestor la ha cambiado a "Autorizado" mientras tanto. Pulsa Actualizar.' } }) });
    });
    await p.goto(base + '/gestores.html#g=' + CLAVE); await p.waitForFunction(() => /Por autorizar \d+/.test(document.body.innerText) && !/Cargando/.test(document.body.innerText));
    const cab = p.locator('#c0 .cab-dia', { hasText: '11/12/2026' });
    ok(/Viernes 11\/12\/2026 · 2 solicitudes/.test(await cab.innerText()), 'Varias (' + ancho + '): "Por autorizar" agrupa por día y dice cuántas hay');
    ok(await p.locator('#barraSel').isHidden(), 'Varias (' + ancho + '): sin marcas no sale la barra');
    await cab.locator('button', { hasText: 'Marcar las 2' }).click();
    ok(await p.locator('#barraSel').isVisible() && /2 marcadas · Viernes 11\/12\/2026/.test(await p.locator('#selTxt').innerText()) && await p.locator('#c0 .tarjeta-sol.marcada').count() === 2, 'Varias (' + ancho + '): "Marcar las 2" marca las dos y sale la barra');
    await p.click('#pestanas .nav-link[data-v="v5"]'); await p.click('#cal .d[data-iso="2026-12-11"]');
    ok(await p.locator('#calDia input.marca:checked').count() === 2, 'Varias (' + ancho + '): en el Calendario se ven las mismas marcas');
    await p.locator('#calDia').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(CAPTURAS, 'Varias_calendario_' + ancho + '.png') });
    await p.click('#pestanas .nav-link[data-v="v0"]');
    await p.evaluate(() => { const c = [...document.querySelectorAll('#c0 .cab-dia')].find(x => /11\/12/.test(x.textContent)); c.scrollIntoView({ block: 'center' }); });
    await p.screenshot({ path: path.join(CAPTURAS, 'Varias_marcadas_' + ancho + '.png'), fullPage: true });
    await p.click('#selRechazar');
    ok(/Rechazar 2 solicitudes/.test(await p.locator('#dt').innerText()) && await p.locator('#dsi').innerText() === 'Rechazar 2', 'Varias (' + ancho + '): pide confirmación con la lista');
    await p.fill('#dob', 'Demasiada gente de la sección ese día');
    await p.screenshot({ path: path.join(CAPTURAS, 'Varias_confirmar_' + ancho + '.png') });
    const antes = Number(await p.locator('#npr').innerText());
    const t0 = Date.now(); await p.click('#dsi');
    await p.waitForFunction(k => Number(document.getElementById('npr').textContent) === k - 2, antes, { timeout: 1000 }).catch(() => {});
    ok(Number(await p.locator('#npr').innerText()) === antes - 2 && Date.now() - t0 < 1000 && await p.locator('#barraSel').isHidden(), 'Varias (' + ancho + '): salen las dos al instante y se quitan las marcas');
    await p.waitForTimeout(2000);
    ok(pedido && pedido.accion === 'rechazar' && pedido.p.lista.length === 2 && pedido.p.obs === 'Demasiada gente de la sección ese día' && pedido.p.lista.every(x => x.antes === 'Pendiente' && x.hoja && x.id), 'Varias (' + ancho + '): manda al servidor las dos y el motivo en una sola petición');
    ok(Number(await p.locator('#npr').innerText()) === antes - 1 && /no se ha podido/.test(await p.locator('#avisot').innerText()), 'Varias (' + ancho + '): la que el servidor no rechaza vuelve a su sitio y se avisa');
    // La de un día solo con una: no sale "Marcar las", pero sí su casilla
    ok(await p.locator('#c0 input.marca').count() >= 1, 'Varias (' + ancho + '): cada tarjeta tiene su casilla');
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)), 'Varias (' + ancho + '): no se sale por los lados');
    ok(errores.length === 0, 'Varias (' + ancho + '): sin errores' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }
  // Quien solo aprueba no ve pendientes: no puede marcarlas
  {
    const r = await abrir(navegador, base, 'gestores.html', CLAVE, DATOS('gestor_aprobar'), 'movil');
    ok(await r.p.evaluate(() => [...document.querySelectorAll('input.marca')].every(c => !/Pendiente/.test(c.closest('.tarjeta-sol,.border-bottom').innerText))), 'Varias: quien solo aprueba no tiene casillas en pendientes');
    await r.ctx.close();
  }

  // Autorizar varias a la vez (v17)
  console.log('\n=== Recorrido de una solicitud o un saliente ===');
  for (const ancho of ['movil', 'ordenador']) {
    const ctx = await navegador.newContext({ viewport: ancho === 'movil' ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
    const p = await ctx.newPage(); const errores = []; const pedidos = [];
    p.on('pageerror', e => errores.push(e.message));
    await p.route('https://script.google.com/**', async r => {
      const q = JSON.parse(r.request().postData() || '{}');
      if (q.accion !== 'historial') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATOS('gestor_ambas')) });
      pedidos.push(q.p); await new Promise(f => setTimeout(f, 300));
      const lineas = q.p.tipo === 'saliente'
        ? [{ cuando: '20/11/2026 08:12', que: 'Cargado por el cabo desde su web', quien: 'BEA', detalle: '1 día(s) · 1ª sección' }]
        : [{ cuando: '02/12/2026 10:14', que: 'Pedida', quien: q.p.nombre, detalle: '' }, { cuando: '02/12/2026 11:30', que: 'Autorizada', quien: 'Gestor Uno', detalle: 'Cubre la guardia Pérez' }, { cuando: '03/12/2026 09:05', que: 'Aprobada', quien: 'Jefe', detalle: '' }];
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, datos: { lineas, total: lineas.length } }) });
    });
    await p.goto(base + '/gestores.html#g=' + CLAVE); await p.waitForFunction(() => /Por autorizar \d+/.test(document.body.innerText) && !/Cargando/.test(document.body.innerText));
    await p.click('button.nav-link[data-v="v1"]');
    const fila = p.locator('#c1 tr.desplegable').first();
    const nombre = (await fila.locator('td').nth(1).locator('div').first().innerText()).trim();
    await fila.locator('td').first().click();
    await p.waitForSelector('#c1 tr.fila-hist .recorrido');
    const txt = await p.locator('#c1 tr.fila-hist').innerText();
    ok(/Pedida/.test(txt) && /Autorizada · Gestor Uno/.test(txt) && /Cubre la guardia Pérez/.test(txt) && /Aprobada · Jefe/.test(txt), 'Recorrido (' + ancho + '): al tocar una solicitud se despliega su recorrido');
    ok(pedidos[0] && pedidos[0].tipo === 'solicitud' && pedidos[0].nombre === nombre && pedidos[0].dia && pedidos[0].saliente, 'Recorrido (' + ancho + '): pide el de esa solicitud (' + JSON.stringify(pedidos[0]) + ')');
    if (ancho === 'movil') await p.screenshot({ path: path.join(CAPTURAS, 'Recorrido_solicitud_movil.png') });
    else await p.screenshot({ path: path.join(CAPTURAS, 'Recorrido_solicitud_ordenador.png') });
    await fila.locator('td').first().click();
    ok(await p.locator('#c1 tr.fila-hist').count() === 0, 'Recorrido (' + ancho + '): al volver a tocar se pliega');
    await fila.locator('td').first().click(); await p.waitForSelector('#c1 tr.fila-hist .recorrido');
    ok(pedidos.length === 1, 'Recorrido (' + ancho + '): la segunda vez no vuelve a pedirlo');
    await fila.locator('button', { hasText: 'Cambiar' }).click();
    ok(!(await p.isVisible('#dh')) && await p.isVisible('#dhb'), 'Recorrido (' + ancho + '): en la ventana de cambiar hay "Ver recorrido"');
    await p.click('#dhb'); await p.waitForSelector('#dh .recorrido');
    ok(/Pedida/.test(await p.locator('#dh').innerText()), 'Recorrido (' + ancho + '): y se ve dentro de la ventana');
    await p.click('#dno');
    await p.click('button.nav-link[data-v="v3"]');
    const fs = p.locator('#c3 tr.desplegable').first();
    await fs.locator('td').first().click(); await p.waitForSelector('#c3 tr.fila-hist .recorrido');
    ok(/Cargado por el cabo desde su web · BEA/.test(await p.locator('#c3 tr.fila-hist').innerText()) && pedidos[pedidos.length - 1].tipo === 'saliente', 'Recorrido (' + ancho + '): en Salientes, quién lo cargó');
    if (ancho === 'movil') await p.screenshot({ path: path.join(CAPTURAS, 'Recorrido_saliente_movil.png') });
    ok(errores.length === 0, 'Recorrido (' + ancho + '): sin errores' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }

  console.log('\n=== Autorizar varias a la vez ===');
  for (const ancho of ['movil', 'ordenador']) {
    const ctx = await navegador.newContext({ viewport: ancho === 'movil' ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
    const p = await ctx.newPage(); const errores = []; let pedido = null;
    p.on('pageerror', e => errores.push(e.message));
    await p.route('https://script.google.com/**', async r => {
      const q = JSON.parse(r.request().postData() || '{}');
      if (q.accion !== 'autorizar') { const d = DATOS('gestor_ambas'); if (pedido) d.datos.solicitudes.forEach(x => { if (pedido.p.lista.some(y => y.id === x.id)) x.estado = 'Autorizado'; }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }); }
      pedido = q; await new Promise(f => setTimeout(f, 1500));
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, datos: { ok: true, resultados: q.p.lista.map(x => ({ id: x.id, ok: true })), mensaje: q.p.lista.length + ' solicitudes autorizadas.' } }) });
    });
    await p.goto(base + '/gestores.html#g=' + CLAVE); await p.waitForFunction(() => /Por autorizar \d+/.test(document.body.innerText) && !/Cargando/.test(document.body.innerText));
    await p.locator('#c0 .cab-dia', { hasText: '11/12/2026' }).locator('button', { hasText: 'Marcar las 2' }).click();
    ok(await p.locator('#selAutorizar').isVisible() && await p.locator('#selAutorizar').innerText() === 'Autorizar 2', 'Autorizar varias (' + ancho + '): con pendientes marcadas sale "Autorizar 2"');
    await p.click('#selAutorizar');
    ok(/Autorizar 2 solicitudes/.test(await p.locator('#dt').innerText()) && await p.locator('#dsi').innerText() === 'Autorizar 2', 'Autorizar varias (' + ancho + '): pide confirmación');
    if (ancho === 'movil') await p.screenshot({ path: path.join(CAPTURAS, 'Autorizar_varias_confirmar_movil.png') });
    const npr = Number(await p.locator('#npr').innerText()), npa = Number(await p.locator('#npa').innerText());
    const t0 = Date.now(); await p.click('#dsi');
    await p.waitForFunction(k => Number(document.getElementById('npr').textContent) === k - 2, npr, { timeout: 1000 }).catch(() => {});
    ok(Number(await p.locator('#npr').innerText()) === npr - 2 && Number(await p.locator('#npa').innerText()) === npa + 2 && Date.now() - t0 < 1000, 'Autorizar varias (' + ancho + '): pasan de Por autorizar a Por aprobar al instante');
    await p.waitForTimeout(2000);
    ok(pedido && pedido.accion === 'autorizar' && pedido.p.lista.length === 2 && pedido.p.lista.every(x => x.antes === 'Pendiente'), 'Autorizar varias (' + ancho + '): una sola petición "autorizar" con las dos');
    ok(Number(await p.locator('#npa').innerText()) === npa + 2, 'Autorizar varias (' + ancho + '): siguen autorizadas tras ponerse al día');
    // Si se marca alguna que no está pendiente, no se ofrece autorizar
    await p.click('#pestanas .nav-link[data-v="v4"]');
    await p.locator('#c4 input.marca').first().check();
    ok(await p.locator('#selAutorizar').isHidden() && await p.locator('#selRechazar').isVisible(), 'Autorizar varias (' + ancho + '): con una ya autorizada marcada, solo se ofrece rechazar');
    ok(errores.length === 0, 'Autorizar varias (' + ancho + '): sin errores' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }
  // Saldo: por defecto, más disponibles arriba; filtro por sección
  for (const ancho of ['movil', 'ordenador']) {
    const r = await abrir(navegador, base, 'gestores.html', CLAVE, DATOS('gestor_ambas'), ancho);
    const p = r.p; await p.click('#pestanas .nav-link[data-v="v2"]');
    const nombres = async () => (await p.locator('#c2 tbody tr td:first-child > div:first-child').allInnerTexts());
    const n0 = await nombres();
    ok(n0.slice(0, 3).join(',') === 'FRAN,ANA,DANI', 'Saldo (' + ancho + '): por defecto, quien más tiene disponible arriba (' + n0.slice(0, 3).join(',') + ')');
    if (ancho === 'movil') await p.screenshot({ path: path.join(CAPTURAS, 'Saldo_orden_movil.png') });
    await p.selectOption('#fs2', '2ª sección');
    ok((await nombres()).join(',') === 'FRAN,HUGO', 'Saldo (' + ancho + '): filtra por sección');
    if (ancho === 'ordenador') await p.screenshot({ path: path.join(CAPTURAS, 'Saldo_seccion_ordenador.png') });
    await p.selectOption('#fs2', '-');
    ok((await nombres()).join(',') === 'JUAN', 'Saldo (' + ancho + '): "Sin sección en la Plantilla" enseña a quien no la tiene');
    await p.selectOption('#fs2', ''); await p.selectOption('#or2', 'nombre');
    ok((await nombres())[0] === 'ANA', 'Saldo (' + ancho + '): también se puede ordenar por nombre');
    ok(r.errores.length === 0, 'Saldo (' + ancho + '): sin errores');
    await r.ctx.close();
  }

  // Calendario e informes (v15)
  console.log('\n=== Calendario e informes ===');
  for (const ancho of ['movil', 'ordenador']) {
    const r = await abrir(navegador, base, 'gestores.html', CLAVE, DATOS('gestor_ambas'), ancho);
    const p = r.p;
    await p.click('#pestanas .nav-link[data-v="v5"]');
    const cal = await p.evaluate(() => ({
      mes: document.getElementById('calMes').textContent,
      celdas: document.querySelectorAll('#cal .d').length,
      fest: [...document.querySelectorAll('#cal .d.fest')].map(x => x.dataset.iso),
      hoy: (document.querySelector('#cal .d.hoy') || {}).dataset
    }));
    ok(cal.mes === 'Diciembre 2026' && cal.celdas % 7 === 0 && cal.celdas >= 28, 'Calendario (' + ancho + '): mes actual en semanas completas (' + cal.celdas + ' días)');
    ok(cal.fest.indexOf('2026-12-08') > -1 && cal.fest.indexOf('2026-12-25') > -1, 'Calendario (' + ancho + '): marca los festivos');
    const d = DATOS('gestor_ambas').datos;
    const unDia = d.solicitudes.find(x => x.estado === 'Aprobado' && x.iso.slice(0, 7) === '2026-12');
    await p.click('#cal .d[data-iso="' + unDia.iso + '"]');
    const det = await p.locator('#calDia').innerText();
    ok(det.indexOf(unDia.nombre) > -1 && /libra/.test(det), 'Calendario (' + ancho + '): al pulsar un día dice quién libra por sección');
    await p.click('#cal .d[data-iso="2026-12-08"]');
    ok(/Festivo: Inmaculada/.test(await p.locator('#calDia').innerText()), 'Calendario (' + ancho + '): el detalle dice que es festivo');
    const rech = d.solicitudes.find(x => x.estado === 'Rechazado' && x.iso.slice(0, 7) === '2026-12');
    if (rech) { await p.click('#cal .d[data-iso="' + rech.iso + '"]'); const t = await p.locator('#calDia').innerText(); ok(!d.solicitudes.filter(x => x.iso === rech.iso && x.estado !== 'Rechazado').length ? t.indexOf(rech.nombre) === -1 : true, 'Calendario (' + ancho + '): las rechazadas no salen'); }
    await p.click('#cal .d[data-iso="' + unDia.iso + '"]');
    ok(!(await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)), 'Calendario (' + ancho + '): no se sale por los lados');
    await p.screenshot({ path: path.join(CAPTURAS, 'Calendario_' + ancho + '.png'), fullPage: true });
    await p.click('#calSig'); ok(await p.locator('#calMes').innerText() === 'Enero 2027', 'Calendario (' + ancho + '): pasa de mes');
    await p.click('#calAnt'); await p.click('#calAnt'); ok(await p.locator('#calMes').innerText() === 'Noviembre 2026', 'Calendario (' + ancho + '): vuelve atrás');
    // Informes
    await p.click('#pestanas .nav-link[data-v="v6"]');
    const inf = await p.locator('#informe').innerText();
    ok(/Saldo a hoy/.test(inf) && /Días disfrutados/.test(inf) && inf.indexOf('ANA') > -1, 'Informes (' + ancho + '): saldo y días disfrutados');
    await p.selectOption('#inSec', '2ª sección');
    const inf2 = await p.locator('#informe').innerText();
    ok(inf2.indexOf('FRAN') > -1 && inf2.indexOf('ANA') === -1, 'Informes (' + ancho + '): filtra por sección');
    ok((await p.locator('#inPer option').allInnerTexts()).join('|') === 'Todas|FRAN|HUGO', 'Informes (' + ancho + '): la lista de personas es la de la sección');
    await p.selectOption('#inSec', '');
    await p.screenshot({ path: path.join(CAPTURAS, 'Informes_' + ancho + '.png'), fullPage: true });
    const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('#inExcel')]);
    const destino = path.join(CAPTURAS, 'informe_' + ancho + '.xlsx');
    await descarga.saveAs(destino);
    ok(/\.xlsx$/.test(descarga.suggestedFilename()) && fs.statSync(destino).size > 1000, 'Informes (' + ancho + '): descarga el Excel ' + descarga.suggestedFilename());
    // Imprimir/PDF: solo se ve el informe
    await p.emulateMedia({ media: 'print' });
    const imp = await p.evaluate(() => ({ cab: getComputedStyle(document.querySelector('.cabecera')).display, nav: getComputedStyle(document.querySelector('.barra')).display, tit: getComputedStyle(document.querySelector('#informe .solo-imp')).display }));
    ok(imp.cab === 'none' && imp.nav === 'none' && imp.tit !== 'none', 'Informes (' + ancho + '): al imprimir solo sale el informe, con título');
    if (ancho === 'ordenador') await p.pdf({ path: path.join(CAPTURAS, 'informe.pdf'), format: 'A4', margin: { top: '15mm', bottom: '15mm', left: '12mm', right: '12mm' } });
    await p.emulateMedia({ media: 'screen' });
    ok(r.errores.length === 0, 'Calendario e informes (' + ancho + '): sin errores' + (r.errores.length ? ' -> ' + r.errores.join(' | ') : ''));
    await r.ctx.close();
  }
  {
    const r = await abrir(navegador, base, 'index.html', CLAVE, DATOS('personal'), 'movil');
    ok(/ni festivos\. Próximos festivos: 08\/12 Inmaculada/.test(r.texto), 'Personal: avisa de los próximos festivos bajo "Pedir un saliente"');
    await r.p.screenshot({ path: path.join(CAPTURAS, 'Personal_festivos_movil.png') });
    await r.ctx.close();
    const r2 = await abrir(navegador, base, 'index.html', CLAVE, (() => { const x = DATOS('personal'); delete x.datos.festivos; return x; })(), 'movil');
    ok(!/festivos/.test(r2.texto) && r2.errores.length === 0, 'Personal: con un servidor antiguo (sin festivos) no sale nada y no falla');
    await r2.ctx.close();
    const r3 = await abrir(navegador, base, 'gestores.html', CLAVE, (() => { const x = DATOS('gestor_ambas'); delete x.datos.festivos; x.datos.saldo.forEach(s => delete s.seccion); return x; })(), 'movil');
    await r3.p.click('#pestanas .nav-link[data-v="v5"]'); await r3.p.click('#pestanas .nav-link[data-v="v6"]');
    ok(r3.errores.length === 0, 'Gestores: con un servidor antiguo (sin festivos ni secciones) calendario e informes no fallan');
    await r3.ctx.close();
  }

  // DEMO con datos inventados: al día con las páginas reales, sin llamadas a Google y con los botones funcionando
  console.log('\n=== Aviso de privacidad ===');
  for (const ancho of ['movil', 'ordenador']) {
    const r = await abrir(navegador, base, 'index.html', CLAVE, DATOS('personal'), ancho);
    ok(/Tus datos .* solo se usan para gestionar tus salientes/.test(r.texto), 'Personal (' + ancho + '): la primera vez sale el aviso corto de privacidad');
    ok(await r.p.isVisible('#enlace-priv'), 'Personal (' + ancho + '): enlace "Privacidad" al pie');
    await r.p.screenshot({ path: path.join(CAPTURAS, 'Privacidad_aviso_' + ancho + '.png') });
    await r.p.click('button:has-text("Leer el aviso")');
    const modal = await r.p.locator('[role=dialog][aria-labelledby=priv-t]').innerText();
    ok(/Protección de datos/.test(modal) && /Responsable/.test(modal) && /Tus derechos/.test(modal) && /aepd\.es/.test(modal), 'Personal (' + ancho + '): el aviso completo se abre con todos los apartados');
    await r.p.screenshot({ path: path.join(CAPTURAS, 'Privacidad_completo_' + ancho + '.png') });
    await r.p.keyboard.press('Escape');
    ok(await r.p.locator('[aria-labelledby=priv-t]').count() === 0, 'Personal (' + ancho + '): se cierra con Escape');
    await r.p.click('button:has-text("Entendido")');
    await r.p.reload(); await r.p.waitForFunction(() => /ANA/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
    ok(!/solo se usan para gestionar tus salientes/.test(await r.p.evaluate(() => document.body.innerText)) && await r.p.isVisible('#enlace-priv'), 'Personal (' + ancho + '): tras "Entendido" ya no sale el aviso corto, pero el enlace sigue');
    ok(r.errores.length === 0 && !r.scrollLateral, 'Personal (' + ancho + '): sin errores ni scroll lateral' + (r.errores.length ? ' -> ' + r.errores.join(' | ') : ''));
    await r.ctx.close();
    const g = await abrir(navegador, base, 'gestores.html', CLAVE, DATOS('gestor_ambas'), ancho);
    ok(await g.p.isVisible('#enlace-priv'), 'Gestores (' + ancho + '): enlace "Privacidad" al pie');
    await g.p.click('#enlace-priv');
    ok(/Tus derechos/.test(await g.p.locator('[aria-labelledby=priv-t]').innerText()), 'Gestores (' + ancho + '): abre el aviso');
    await g.p.click('[aria-labelledby=priv-t] button:has-text("Entendido")');
    ok(await g.p.locator('[aria-labelledby=priv-t]').count() === 0 && g.errores.length === 0, 'Gestores (' + ancho + '): se cierra, sin errores');
    await g.ctx.close();
    // Servidor antiguo (sin aviso): ni enlace ni aviso, y nada se rompe
    const viejo = DATOS('personal'); delete viejo.datos.privacidad;
    const v = await abrir(navegador, base, 'index.html', CLAVE, viejo, ancho);
    ok(!(await v.p.isVisible('#enlace-priv')) && !/solo se usan para gestionar/.test(v.texto) && v.errores.length === 0, 'Personal (' + ancho + '): con el servidor de antes no sale nada y funciona igual');
    await v.ctx.close();
  }
  {
    const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.route('https://script.google.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DATOS('gestor_ambas')) }));
    await p.goto(base + '/gestores.html#g=' + CLAVE); await p.waitForTimeout(1200);
    const ayuda = await p.evaluate(() => { const d = document.querySelector('#dob'); return d && d.parentElement.innerText; });
    ok(/Sin datos de salud ni motivos personales/.test(ayuda || ''), 'Gestores: al rechazar o anotar, avisa de no poner datos de salud ni motivos personales');
    await ctx.close();
  }

  {
    // Botón "PDF para firma": solo para gestores con "Sí" en la columna PDF firma
    const sinPdf = await abrir(navegador, base, 'gestores.html', CLAVE, DATOS('gestor_ambas'), 'movil');
    await sinPdf.p.click('#pestanas .nav-link[data-v="v6"]');
    ok(await sinPdf.p.locator('#pdfFirma').isHidden(), 'PDF firma: sin permiso no se ve el botón');
    await sinPdf.ctx.close();
    const conPdf = JSON.parse(JSON.stringify(DATOS('gestor_ambas'))); conPdf.datos.puede.pdf = true;
    const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    const p = await ctx.newPage(); const errores = []; let pedido = null;
    p.on('pageerror', e => errores.push('JS: ' + e.message));
    await p.route('https://script.google.com/**', async r => {
      const q = JSON.parse(r.request().postData() || '{}');
      if (q.accion === 'pdf') { pedido = q; await new Promise(x => setTimeout(x, 600));
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, datos: { ok: true, total: 6, nombre: 'Disfrute para firma · 2026-12-21 20-30.pdf',
          mensaje: 'PDF creado con 6 solicitudes aprobadas pendientes de disfrutar. Guardado en Drive. Enviado por correo a: escuadrillaplusultragr@gmail.com', pdf: Buffer.from('%PDF-1.4 prueba').toString('base64') } }) }); }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(conPdf) });
    });
    await p.goto(base + '/gestores.html#g=' + CLAVE); await p.waitForTimeout(1200);
    await p.click('#pestanas .nav-link[data-v="v6"]');
    ok(await p.locator('#pdfFirma').isVisible(), 'PDF firma: con permiso se ve el botón en Informes');
    await p.screenshot({ path: path.join(CAPTURAS, 'PDF_firma_movil.png') });
    const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('#pdfFirmaBtn')]);
    ok(pedido && pedido.accion === 'pdf' && pedido.clave === CLAVE, 'PDF firma: pide el PDF al servidor con su clave');
    ok(/\.pdf$/.test(descarga.suggestedFilename()), 'PDF firma: se descarga ' + descarga.suggestedFilename());
    await p.waitForTimeout(200);
    ok(/Enviado por correo a: escuadrillaplusultragr@gmail\.com/.test(await p.locator('#pdfFirmaMsg').innerText()), 'PDF firma: dice a quién se ha enviado');
    await p.screenshot({ path: path.join(CAPTURAS, 'PDF_firma_hecho_movil.png') });
    ok(errores.length === 0, 'PDF firma: sin errores' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }

  console.log('\n=== Demo ===');
  ok(require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'hacer_demo.js'), '--comprobar']).status === 0, 'La demo está al día con las páginas reales (si no: node tests/hacer_demo.js)');
  for (const ancho of ['movil', 'ordenador']) {
    const ctx = await navegador.newContext({ viewport: ancho === 'movil' ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
    const p = await ctx.newPage(); const errores = []; let aGoogle = 0;
    p.on('pageerror', e => errores.push(e.message));
    await p.route('https://script.google.com/**', r => { aGoogle++; r.abort(); });
    await p.goto(base + '/demo-gestores.html'); await p.waitForSelector('text=Gestor de la demo');
    ok(/DEMO con datos inventados/.test(await p.locator('#franja-demo').innerText()), 'Demo gestores (' + ancho + '): franja de demo visible');
    const antes = Number((await p.locator('text=/Por autorizar \\d+/').first().innerText()).match(/\d+/)[0]);
    await p.locator('button:text-is("Autorizar") >> visible=true').first().click();
    await p.click('#dsi'); await p.waitForTimeout(800);
    await p.waitForFunction(n => { const m = document.body.innerText.match(/Por autorizar (\d+)/); return m && Number(m[1]) === n - 1; }, antes, { timeout: 5000 }).catch(() => {});
    const despues = Number((await p.locator('text=/Por autorizar \\d+/').first().innerText()).match(/\d+/)[0]);
    ok(despues === antes - 1, 'Demo gestores (' + ancho + '): autorizar funciona (' + antes + ' → ' + despues + ')');
    await p.screenshot({ path: path.join(CAPTURAS, 'Demo_gestores_' + ancho + '.png') });
    await p.goto(base + '/demo.html'); await p.waitForSelector('text=Hola, LAURA MARTÍN');
    await p.click('a:has-text("Pedir un saliente")').catch(() => {});
    ok(/no se abre el formulario/.test(await p.locator('#franja-demo').innerText()), 'Demo personal (' + ancho + '): no abre el formulario real');
    await p.screenshot({ path: path.join(CAPTURAS, 'Demo_personal_' + ancho + '.png') });
    await p.click('#reiniciar-demo'); await p.waitForSelector('text=Hola, LAURA MARTÍN');
    ok(aGoogle === 0, 'Demo (' + ancho + '): ninguna llamada a Google');
    ok(errores.length === 0, 'Demo (' + ancho + '): sin errores' + (errores.length ? ' -> ' + errores.join(' | ') : ''));
    await ctx.close();
  }

  await navegador.close(); servidor.close();
  console.log('\n' + (fallos ? fallos + ' FALLO(S) de ' + total + ':\n - ' + lista.join('\n - ') : 'TODAS LAS PRUEBAS DE LAS WEBS OK (' + total + ')'));
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
