// Teste geral · Acessos: correções das falhas 59, 60 e 62 (emp_escolha sem trava, bloqueio de login furado pelo e-mail,
// acesso gravado para obra inexistente e permissões herdadas do objeto). node --test test/tg-acessos.test.js
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const raw = (acao, d = {}) => G.chamar({ acao, ...d });
  const call = (acao, d = {}) => { const r = raw(acao, d); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token;
  const adm = (acao, d = {}) => call(acao, { token: tk, ...d });
  const obra = adm('admin_obra_criar', { nome: 'Obra A', sigla: 'OA' }).id;
  const usuario = (nome, permissoes, extra = {}) => {
    adm('admin_usuario_salvar', { usuario: Object.assign({ nome, login: nome, ativo: true }, extra), senha: 'Senha-Forte-26', acessos: permissoes ? [{ obra_id: obra, perfil: 'X', permissoes }] : [] });
    const s = call('login', { login: nome, senha: 'Senha-Forte-26' });
    const f = (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
    f.raw = (acao, d = {}) => raw(acao, { token: s.token, obra, ...d });
    f.semObra = (acao, d = {}) => raw(acao, { token: s.token, ...d });
    return f;
  };
  return { G, raw, call, adm, obra, senha, usuario };
}

test('59 · emp_escolha: só quem contrata/lança na obra ou tem nível de empreiteiros', () => {
  const t = preparar();
  t.adm('emp_salvar', { dados: { nome: 'Hidro Reparos', razao: 'Hidro Reparos Ltda', doc: '11444777000161', telefone: '51999990001', email: 'hidro@x.com' } });
  const semnada = t.usuario('semnada', null);
  assert.match(semnada.semObra('emp_escolha').erro, /não tem acesso ao cadastro/);
  assert.ok(!semnada.raw('emp_escolha').ok, 'sem acesso à obra também é barrado');
  const sol = t.usuario('sol', ['pedido_abrir']);
  assert.match(sol.raw('emp_escolha').erro, /permissão/);
  const ctr = t.usuario('ctr', ['contrato_gerir']);
  assert.strictEqual(ctr('emp_escolha').empreiteiros.length, 1);
  const lan = t.usuario('lan', ['exec_lancar']);
  assert.strictEqual(lan('emp_escolha').empreiteiros.length, 1);
  const ver = t.usuario('ver', null, { empreiteiros: 'Ver' });
  const r = ver.semObra('emp_escolha');
  assert.ok(r.ok, r.erro);
  assert.strictEqual(r.dados.empreiteiros[0].nome, 'Hidro Reparos');
  assert.ok(t.adm('emp_escolha').empreiteiros.length === 1, 'admin continua vendo');
});

test('60 · bloqueio de login vale para a conta, digitando login ou e-mail', () => {
  const t = preparar();
  t.G.rodar(`(() => { const T = central_('Usuarios'), u = T.all().find(x => x.login === 'admin'); u.email = 'Chefe@Size.com'; T.update(u); })()`);
  for (let i = 0; i < 5; i++) t.raw('login', { login: 'admin', senha: 'errada' + i });
  assert.match(t.raw('login', { login: 'admin', senha: t.senha }).erro, /Muitas tentativas/);
  // pelo e-mail, nem a senha certa entra
  const e = t.raw('login', { login: 'chefe@size.com', senha: t.senha });
  assert.ok(!e.ok);
  assert.match(e.erro, /Muitas tentativas/);
  // o contrário: travando pelo e-mail, o login também fica bloqueado
  const t2 = preparar();
  t2.G.rodar(`(() => { const T = central_('Usuarios'), u = T.all().find(x => x.login === 'admin'); u.email = 'chefe@size.com'; T.update(u); })()`);
  for (let i = 0; i < 5; i++) t2.raw('login', { login: 'chefe@size.com', senha: 'x' + i });
  assert.match(t2.raw('login', { login: 'admin', senha: t2.senha }).erro, /Muitas tentativas/);
});

test('60 · login certo zera o contador da conta (pelo e-mail ou pelo login)', () => {
  const t = preparar();
  t.G.rodar(`(() => { const T = central_('Usuarios'), u = T.all().find(x => x.login === 'admin'); u.email = 'chefe@size.com'; T.update(u); })()`);
  for (let i = 0; i < 4; i++) t.raw('login', { login: 'chefe@size.com', senha: 'x' + i });
  assert.ok(t.raw('login', { login: 'admin', senha: t.senha }).ok);
  for (let i = 0; i < 4; i++) t.raw('login', { login: 'chefe@size.com', senha: 'y' + i });
  assert.ok(t.raw('login', { login: 'chefe@size.com', senha: t.senha }).ok, 'contador foi zerado no acesso anterior');
  // usuário inexistente continua com a mesma mensagem (não revela quem tem conta)
  assert.match(t.raw('login', { login: 'ninguem', senha: 'x' }).erro, /Usuário ou senha incorretos/);
});

test('62 · acesso para obra inexistente é recusado e permissões herdadas não são gravadas', () => {
  const t = preparar();
  const id = t.adm('admin_usuario_salvar', { usuario: { nome: 'est', login: 'est', ativo: true }, senha: 'Senha-Forte-26', acessos: [{ obra_id: t.obra, perfil: 'X', permissoes: ['estoque_ver'] }] }).id;
  const r = t.raw('admin_usuario_salvar', { token: t.call('login', { login: 'admin', senha: t.senha }).token, usuario: { id, nome: 'est', login: 'est', ativo: true }, acessos: [{ obra_id: 'OBRA-FANTASMA', permissoes: ['estoque_ver'] }] });
  assert.ok(!r.ok);
  assert.match(r.erro, /Obra não encontrada/);
  // nada foi apagado: o acesso anterior continua
  assert.deepStrictEqual(t.adm('admin_dados').acessos.filter(a => a.usuario_id === id).map(a => a.obra_id), [t.obra]);

  t.adm('admin_usuario_salvar', { usuario: { id, nome: 'est', login: 'est', ativo: true }, acessos: [{ obra_id: t.obra, perfil: 'X', permissoes: ['estoque_ver', 'superpoder', '__proto__', 'constructor', 'toString', 'hasOwnProperty'] }] });
  const a = t.adm('admin_dados').acessos.filter(x => x.usuario_id === id);
  assert.strictEqual(a.length, 1);
  assert.deepStrictEqual(a[0].permissoes, ['estoque_ver']);
  assert.strictEqual(a[0].obra, 'Obra A');
  // só permissões inválidas: a linha não é gravada
  t.adm('admin_usuario_salvar', { usuario: { id, nome: 'est', login: 'est', ativo: true }, acessos: [{ obra_id: t.obra, permissoes: ['__proto__', 'toString'] }] });
  assert.strictEqual(t.adm('admin_dados').acessos.filter(x => x.usuario_id === id).length, 0);

  t.adm('admin_perfil_salvar', { perfil: 'Teste', permissoes: ['estoque_ver', 'constructor', 'toString', '__proto__'] });
  assert.deepStrictEqual(t.adm('admin_dados').perfis.find(p => p.perfil === 'Teste').permissoes, ['estoque_ver']);
});
