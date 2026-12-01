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

  await navegador.close(); servidor.close();
  console.log('\n' + (fallos ? fallos + ' FALLO(S) de ' + total + ':\n - ' + lista.join('\n - ') : 'TODAS LAS PRUEBAS DE LAS WEBS OK (' + total + ')'));
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
