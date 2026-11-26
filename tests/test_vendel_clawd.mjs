/**
 * tests/test_vendel_clawd.mjs — teste sem navegador do Clawd (web/vendel-clawd.js).
 * Roda todas as atividades 20 s a 60 quadros/s, para várias IAs, com um canvas falso
 * que reprova número inválido. Uso: node tests/test_vendel_clawd.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(raiz, 'web', 'vendel-clawd.js'));

let falhas = 0;
const falha = (m) => { falhas++; if (falhas < 20) console.log('FALHA: ' + m); };
const grad = { addColorStop() {} };
let onde = '';
let alfa = 1;
const ctx = new Proxy({}, {
  get: (t, k) => k === 'globalAlpha' ? alfa : (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => grad
    : (...a) => { for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) falha(`${onde}: ${String(k)}(${a})`); },
  set: (t, k, v) => { if (k === 'globalAlpha') { if (!Number.isFinite(v)) falha(`${onde}: globalAlpha ${v}`); alfa = 1; } return true; },
});

const IAS = { claude: { luz: '#FF8A00' }, agy: { luz: '#2998FF' }, ollama: { luz: '#E2E8F0' }, '': { luz: '#00E676' } };
for (const [cli, cor] of Object.entries(IAS)) {
  for (const k of Object.keys(C.CENA)) {
    const b = C.criar(5);
    try {
      for (let i = 0; i < 60 * 20; i++) {
        onde = `${cli || 'sem cli'}/${k}`;
        C.atualizar(b, k, { t: i / 60, dt: 1 / 60, cor, cli, carinho: i > 300 && i < 360 ? (i - 300) / 60 : -1, susto: i % 400 < 5, cego: i % 500 < 50 });
        C.desenhar(ctx, b, {});
        if (!Number.isFinite(b.corpoX) || Math.abs(b.corpoX) > 60) { falha(`${onde}: corpoX ${b.corpoX}`); break; }
      }
    } catch (e) { falha(`${onde}: exceção ${e && e.message}`); }
    const esperada = cli === 'claude' ? C.COR : cor.luz;
    if (b.corCorpo !== esperada) falha(`${cli}: cor ${b.corCorpo}, esperada ${esperada}`);
  }
}
// a página (web/vendel.js) usa estas funções: se faltar alguma, nada aparece na tela
for (const fn of ['criar', 'chaveCena', 'atualizar', 'desenhar']) if (typeof C[fn] !== 'function') falha(`falta VendelClawd.${fn}`);
if (C.chaveCena && C.chaveCena('executando', null) !== 'academia') falha('chaveCena executando');
if (C.chaveCena && C.chaveCena('lendo', 'bibliotecario') !== 'bibliotecario') falha('chaveCena bibliotecario');
if (C.chaveCena && C.chaveCena('qualquer', null) !== 'ocioso') falha('chaveCena desconhecido');
if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1); }
console.log(`TODOS OS TESTES PASSARAM (${Object.keys(C.CENA).length} atividades x ${Object.keys(IAS).length} IAs)`);
