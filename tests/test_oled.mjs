/**
 * tests/test_oled.mjs — teste sem navegador do Guarda-OLED (web/oled.js).
 * Uso: node tests/test_oled.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const O = require(path.join(raiz, 'web', 'oled.js'));

let falhas = 0;
const confere = (ok, msg) => { if (!ok) { falhas++; console.log('FALHA: ' + msg); } };
const N = O.calcularNivel;

// niveis
confere(N(0, Infinity) === 0, 'acabou de tocar: brilho cheio');
confere(N(119, Infinity) === 0, 'tocou ha 119 s: brilho cheio');
confere(N(200, 5) === 1, 'painel parado, PC em uso: meia luz leve');
confere(N(4000, 10) === 1, 'painel parado ha muito, PC em uso: segue legivel');
confere(N(400, 400) === 2, 'ninguem ha 400 s: escuro');
confere(N(700, 700) === 3, 'ninguem ha 700 s: protetor');
confere(N(700, Infinity) === 3, 'PC desligado e painel parado: protetor');
confere(N(30, 9999) === 0, 'toque recente vence PC parado');
confere(N(5, 0, 5) === 0, 'PC acabou de bloquear: ainda aceso');
confere(N(300, 0, 25) === 4, 'PC bloqueado ha 25 s: preto total');
confere(N(3, 9999, 600) === 0, 'tocou com o PC fora: mostra o painel');
confere(N(25, 9999, 600) === 4, '20 s depois do toque com o PC fora: preto de novo');
confere(N(25, 9999, undefined) === 0, 'PC ativo: sem preto total');

// orbita: limite, passos pequenos e tempo igual em cada lado
let max = 0, pior = 0, esq = 0, dir = 0;
let ant = O.posicaoOrbita(0);
for (let t = 5; t < 86400; t += 5) {
  const p = O.posicaoOrbita(t);
  max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
  pior = Math.max(pior, Math.abs(p.x - ant.x), Math.abs(p.y - ant.y));
  if (p.x < 0) esq++; else if (p.x > 0) dir++;
  ant = p;
}
confere(max === O.CFG.ORBITA_PX, `orbita chega ate ${O.CFG.ORBITA_PX}px e nao passa (max ${max})`);
confere(pior <= 1, `cada passo de 5 s anda no maximo 1 px (andou ${pior})`);
confere(Math.abs(esq - dir) / (esq + dir) < 0.02, `tempo igual dos dois lados (${esq} x ${dir})`);

console.log(falhas ? `${falhas} falha(s)` : 'OK: Guarda-OLED');
process.exit(falhas ? 1 : 0);
