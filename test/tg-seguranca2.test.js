// Segunda rodada de segurança: fórmula de planilha nos textos, números infinitos, tipo de arquivo, sair, senha provisória
// e pré-visualização do portal pelo administrador. (Os fluxos de assinatura e contrato estão em empreiteiros.test.js.)
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const raw = (acao, d = {}) => G.chamar({ acao, ...d });
  const call = (acao, d = {}) => { const r = raw(acao, d); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const login = call('login', { login: 'admin', senha });
  return { G, raw, call, senha, tk: login.token };
}

test('texto que começa com = + - @ vai para a planilha como texto, não como fórmula', () => {
  const t = preparar();
  const linha = JSON.parse(t.G.rodar(`JSON.stringify(central_('Usuarios').linha_({ nome: '=IMPORTRANGE("x";"A1")', login: '+5', email: '@x', id: '-1' }))`));
  assert.ok(linha.includes(`'=IMPORTRANGE("x";"A1")`));
  assert.ok(linha.includes(`'+5`) && linha.includes(`'@x`) && linha.includes(`'-1`));
  // o apóstrofo não aparece na leitura
  t.G.rodar(`(() => { const T = central_('Usuarios'), u = T.all().find(x => x.login === 'admin'); u.nome = '=1+1'; T.update(u); })()`);
  assert.equal(t.G.rodar(`central_('Usuarios').all().find(x => x.login === 'admin').nome`), '=1+1');
});

test('Infinity e 1e400 não viram preço nem quantidade', () => {
  const t = preparar();
  for (const v of ["'Infinity'", "'1e400'", 'Infinity', '-Infinity', "'-1e999'"]) assert.equal(t.G.rodar(`num_(${v})`), 0, v);
  assert.equal(t.G.rodar(`num_('-29.746')`), -29.746);   // coordenada e número do campo numérico: ponto é decimal
  assert.equal(t.G.rodar(`valorDigitado_('8.300')`), 8300);   // preço digitado com ponto de milhar
  assert.equal(t.G.rodar(`num_('1.234,56')`), 1234.56);
});

test('tipo do arquivo vem dos bytes: HTML/SVG nunca abre no navegador', () => {
  const t = preparar();
  const m = (bytes, mime) => t.G.rodar(`mimeSeguro_(${JSON.stringify(bytes)}, ${JSON.stringify(mime)})`);
  const txt = s => [...Buffer.from(s)];
  assert.equal(m(txt('%PDF-1.4'), 'text/html'), 'application/pdf');
  assert.equal(m([0xFF, 0xD8, 0xFF, 0xE0], ''), 'image/jpeg');
  assert.equal(m([0x89, 0x50, 0x4E, 0x47], 'image/png'), 'image/png');
  assert.equal(m(txt('<script>alert(1)</script>'), 'text/html'), 'application/octet-stream');
  assert.equal(m(txt('<svg onload=alert(1)>'), 'image/svg+xml'), 'application/octet-stream');
  assert.equal(m(txt('<html>'), 'application/pdf'), 'application/octet-stream');   // diz que é PDF mas não é
});

test('sair encerra o token no servidor', () => {
  const t = preparar();
  assert.ok(t.raw('sessao', { token: t.tk }).ok);
  assert.ok(t.raw('sair', { token: t.tk }).ok);
  assert.match(t.raw('sessao', { token: t.tk }).erro, /Sessão encerrada/);
  // outro aparelho (outro token) continua entrando
  assert.ok(t.raw('sessao', { token: t.call('login', { login: 'admin', senha: t.senha }).token }).ok);
});

test('senha provisória: no servidor real só deixa trocar a senha', () => {
  const t = preparar();
  t.G.rodar('delete globalThis.TESTE_SEM_TROCA_');
  assert.match(t.raw('notificacoes', { token: t.tk }).erro, /Troque a senha provisória/);
  assert.ok(t.raw('sessao', { token: t.tk }).ok);
  const r = t.call('trocarSenha', { token: t.tk, atual: t.senha, nova: 'Senha-Nova-2026x' });
  const tk = r.token || t.call('login', { login: 'admin', senha: 'Senha-Nova-2026x' }).token;
  assert.ok(t.raw('notificacoes', { token: tk }).ok);
});

test('administrador pré-visualizando o portal não assina, autoriza nem aceita em nome do cliente', () => {
  const t = preparar();
  for (const acao of ['cli_orc_aceitar', 'cli_ass_assinar', 'cli_compra_autorizar', 'cli_ctc_aprovar', 'cli_envio'])
    assert.match(t.raw(acao, { token: t.tk, cliente: 'CL-0001', id: 'x', numero: 'x' }).erro, /Pré-visualização do administrador: só leitura/, acao);
});
