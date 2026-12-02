// Genera demo.html y demo-gestores.html a partir de las páginas reales (index.html y gestores.html).
// La demo usa datos INVENTADOS (demo.js contesta en el navegador en lugar del servidor de Google).
// Uso: node tests/hacer_demo.js        -> reescribe las dos páginas de la demo
//      node tests/hacer_demo.js --comprobar -> falla si la demo no está al día con las páginas reales
'use strict';
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '..');

function demoDe(html, memo) {
  let s = html;
  const cambia = (a, b) => { if (s.indexOf(a) === -1) throw new Error('No encuentro en la página: ' + a.slice(0, 60)); s = s.replace(a, b); };
  cambia('<meta charset="utf-8">', '<meta charset="utf-8"><script src="demo.js"></script>');
  // La demo no se instala como app (eso es para el enlace personal de verdad)
  s = s.replace(/<script>\/\* Instalable en el móvil[\s\S]*?<\/script>\n?/, '');
  s = s.replace(/<link rel="apple-touch-icon"[^>]*>/, '').replace(/<meta name="(apple-)?mobile-web-app-capable"[^>]*>/g, '');
  cambia("var MEMO='" + memo + "'", "var MEMO='" + memo.replace('salientes-', 'salientes-demo-') + "'");
  s = s.replace(/<title>/, '<title>DEMO · ');
  return s.replace(/^(<!DOCTYPE html>\n?)/i, '$1<!-- GENERADO por tests/hacer_demo.js: no editar a mano -->\n');
}

const pares = [['index.html', 'demo.html', 'salientes-personal'], ['gestores.html', 'demo-gestores.html', 'salientes-gestor']];
let desfasadas = 0;
for (const [origen, destino, memo] of pares) {
  const nuevo = demoDe(fs.readFileSync(path.join(RAIZ, origen), 'utf8'), memo);
  const f = path.join(RAIZ, destino);
  if (process.argv.includes('--comprobar')) {
    if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== nuevo) { console.log('DESFASADA ' + destino + ': ejecuta node tests/hacer_demo.js'); desfasadas++; }
  } else {
    fs.writeFileSync(f, nuevo);
    console.log('Escrita ' + destino);
  }
}
process.exit(desfasadas ? 1 : 0);
