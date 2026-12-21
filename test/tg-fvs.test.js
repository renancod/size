// Teste geral · FVS: correções das falhas 33, 34, 35, 39 e 40 (ficha aprovada trava os RDOs, sino pede nova verificação,
// cancelar FVS já usada em medição, ⊗ só para item reprovado, modelo desativado na frente nova). node --test test/tg-fvs.test.js
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const PDF = { nome: 'FVS.pdf', b64: Buffer.from('%PDF-1.4 teste').toString('base64') };
const IMG = n => ({ nome: n, mime: 'image/png', b64: Buffer.from('png-falso-' + n).toString('base64') });

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const raw = (acao, d = {}) => G.chamar({ acao, ...d });
  const call = (acao, d = {}) => { const r = raw(acao, d); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const login = call('login', { login: 'admin', senha });
  const adm = (acao, d = {}) => call(acao, { token: login.token, ...d });
  const obra = adm('admin_obra_criar', { contrato: { nome: 'c.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Loteamento Sul', sigla: 'LS', endereco: 'Rua X' }).id;
  const usuario = (nome, perfil, extras = []) => {
    const p = adm('admin_dados').perfis.find(x => x.perfil === perfil);
    adm('admin_usuario_salvar', { usuario: { nome, login: nome, ativo: true }, senha: 'Senha-Forte-26', acessos: [{ obra_id: obra, perfil, permissoes: [...p.permissoes, ...extras] }] });
    const s = call('login', { login: nome, senha: 'Senha-Forte-26' });
    const f = (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
    f.raw = (acao, d = {}) => raw(acao, { token: s.token, obra, ...d });
    return f;
  };
  return { G, adm, obra, eng: usuario('eng', 'Engenheiro', ['medicao_lancar', 'medicao_ver']), eng2: usuario('fabiano', 'Engenheiro', ['medicao_aprovar', 'medicao_ver']) };
}
function cenario(t) {
  const emp = t.eng('exec_equipe_salvar', { nome: 'Equipe Alas', pessoas: 5, empresa: 'Alas Ltda' }).codigo;
  const r = t.eng('exec_etapa_salvar', {
    nome: 'Esgoto · Rua A', local: 'Rua A', empreiteiro: emp, contrato_tipo: 'Sem contrato', sem_contrato_motivo: 'Equipe própria da Size (teste)',
    itens: [
      { servico: 'Rede coletora PVC DN 150', unidade: 'm', qtd_prevista: 100, inicio: dia(-10), termino: dia(10), fvs_modelo: 'FVS.04' },
      { servico: 'Poço de visita', unidade: 'un', qtd_prevista: 4, inicio: dia(-10), termino: dia(10), fvs_modelo: 'FVS.04' }
    ]
  });
  const e = t.eng('exec_dados').etapas.find(x => x.codigo === r.codigo);
  return { emp, rede: e.itens[0], pv: e.itens[1] };
}
const fvsDe = (t, itemId) => t.eng('fvs_listar').fvs.find(f => f.item_id === itemId && f.status !== 'Cancelada').id;
function preencher(t, id) {
  const d = t.eng('fvs_detalhe', { id }), chk = {};
  d.blocos.forEach((b, bi) => b.itens.forEach((x, ii) => { chk[bi + '.' + ii] = { r: 'O' }; }));
  t.eng('fvs_salvar', { id, checklist: chk, alteracao_sim: 'Não' });
  t.eng('fvs_anexo', { id, tipo: 'base', arquivo: IMG('base.png') });
  t.eng('fvs_anexo', { id, tipo: 'exec', arquivo: IMG('exec.png') });
}
const lancar = (t, item, data, qtd) => t.eng('exec_diario_salvar', { data, motivo: 'retroativo do teste', lancamentos: [{ item_id: item.id, qtd }] });

test('falha 34: FVS aprovada mostra só os RDOs travados na aprovação; os posteriores vão à parte', () => {
  const t = preparar();
  const { rede } = cenario(t);
  const id = fvsDe(t, rede.id);
  lancar(t, rede, dia(-5), 30);
  preencher(t, id);
  t.eng('fvs_enviar', { id });
  const a = t.eng2('fvs_aprovar', { id, pdf: PDF });
  lancar(t, rede, dia(-1), 40);
  lancar(t, rede, dia(0), 30);
  const d = t.eng('fvs_detalhe', { id });
  assert.deepEqual(d.rdo_lista.map(r => r.numero), [1]);
  assert.equal(d.rdos, 1);
  assert.deepEqual(d.rdos_depois.map(r => r.numero), [2, 3]);
  assert.equal(d.hash, a.hash);
  assert.equal(t.eng('fvs_listar').fvs.find(f => f.id === id).rdo_ate, 1);
  // reaberta: volta a ver a lista ao vivo; reaprovada: trava a nova lista
  t.eng2('fvs_reabrir', { id, motivo: 'Verificar o trecho novo' });
  assert.equal(t.eng('fvs_detalhe', { id }).rdo_lista.length, 3);
  t.eng('fvs_enviar', { id });
  t.eng2('fvs_aprovar', { id, pdf: PDF });
  const d2 = t.eng('fvs_detalhe', { id });
  assert.equal(d2.rdo_lista.length, 3);
  assert.equal(d2.rdos_depois.length, 0);
});

test('falha 33: sino avisa produção depois da aprovação e o envio avisa serviço não concluído', () => {
  const t = preparar();
  const { rede } = cenario(t);
  const id = fvsDe(t, rede.id);
  lancar(t, rede, dia(-5), 30);
  preencher(t, id);
  const env = t.eng('fvs_enviar', { id });
  assert.equal(env.msg, 'FVS enviada para aprovação.');
  assert.match(env.aviso, /30%/);
  t.eng2('fvs_aprovar', { id, pdf: PDF });
  assert.ok(!t.eng('notificacoes').itens.some(i => i.etapa === 'fvs_reverificar'));
  lancar(t, rede, dia(-1), 70);
  const n = t.eng('notificacoes').itens.find(i => i.etapa === 'fvs_reverificar');
  assert.ok(n, 'sem aviso de nova verificação');
  assert.match(n.texto, /FVS 001.*RDO 2.*reabra e verifique/);
});

test('falha 35: não cancela FVS usada numa medição aprovada', () => {
  const t = preparar();
  const { emp, pv } = cenario(t);
  const id = fvsDe(t, pv.id);
  lancar(t, pv, dia(-3), 4);
  preencher(t, id);
  t.eng('fvs_enviar', { id });
  t.eng2('fvs_aprovar', { id, pdf: PDF });
  const m = t.eng('medicao_criar', { empreiteiro: emp, de: dia(-30), ate: dia(0), itens: [pv.id] });
  t.eng('medicao_enviar', { id: m.id });
  t.eng2('medicao_aprovar', { id: m.id, pdf: PDF });
  t.eng2('fvs_reabrir', { id, motivo: 'Revisão pós-medição' });
  assert.throws(() => t.eng2('fvs_cancelar', { id, motivo: 'Cancelando depois de medida' }), /Medição 001 \(aprovada\).*devolva a medição/);
  assert.equal(t.eng('fvs_detalhe', { id }).status, 'Em preenchimento');
});

test('falha 35: FVS sem número (nunca aprovada) continua podendo ser cancelada', () => {
  const t = preparar();
  const { rede } = cenario(t);
  const id = fvsDe(t, rede.id);
  assert.equal(t.eng('fvs_cancelar', { id, motivo: 'Modelo errado escolhido' }).msg, 'FVS cancelada.');
});

test('falha 39: ⊗ só vale para item reprovado numa vistoria anterior', () => {
  const t = preparar();
  const { rede } = cenario(t);
  const id = fvsDe(t, rede.id);
  preencher(t, id);
  t.eng('fvs_salvar', { id, checklist: { '0.4': { r: 'X', obs: 'Tubo desalinhado' } } });
  t.eng('fvs_nova_vistoria', { id });
  assert.throws(() => t.eng('fvs_salvar', { id, checklist: { '0.0': { r: 'S' } } }), /item reprovado \(X\)/);
  t.eng('fvs_salvar', { id, checklist: { '0.4': { r: 'S' } } });
  const d = t.eng('fvs_detalhe', { id });
  assert.equal(d.checklist['0.4'].r2, 'S');
  assert.notEqual(d.checklist['0.0'].r2, 'S');
  // na 3ª vistoria vale para item reprovado na 1ª ou na 2ª
  t.eng('fvs_salvar', { id, checklist: { '0.6': { r: 'X' } } });
  t.eng('fvs_nova_vistoria', { id });
  t.eng('fvs_salvar', { id, checklist: { '0.6': { r: 'S' }, '0.4': { r: 'S' } } });
  assert.throws(() => t.eng('fvs_salvar', { id, checklist: { '0.1': { r: 'S' } } }), /reprovado/);
});

test('falha 40: frente nova não abre FVS com modelo desativado; fvsChecarModelos_ recusa desativado e inexistente', () => {
  const t = preparar();
  const novo = { codigo: 'FVS.90', nome: 'Meio-fio', categoria: 'Infraestrutura', tipo: 'Pavimentação', blocos: [{ titulo: '', itens: ['Alinhamento?'] }] };
  t.eng('fvs_modelo_salvar', novo);
  t.eng('fvs_modelo_salvar', Object.assign({}, novo, { ativo: false }));
  // a frente é recusada inteira (nada fica gravado pela metade)
  assert.throws(() => t.eng('exec_etapa_salvar', { nome: 'Pav · Rua B', local: 'Rua B', contrato_tipo: 'Sem contrato', sem_contrato_motivo: 'Equipe própria da Size (teste)',
    itens: [{ servico: 'Meio-fio pré-moldado', unidade: 'm', qtd_prevista: 50, inicio: dia(-1), termino: dia(5), fvs_modelo: 'FVS.90' }] }), /FVS\.90 não existe ou foi desativado/);
  assert.ok(!t.eng('fvs_listar').fvs.some(f => f.modelo === 'FVS.90'));
  // validação disponível para a tela de frente (Execucao.gs) usar antes de gravar
  assert.throws(() => t.G.fvsChecarModelos_(['FVS.90']), /FVS\.90 não existe ou foi desativado/);
  assert.throws(() => t.G.fvsChecarModelos_(['FVS.404']), /FVS\.404 não existe/);
  t.G.fvsChecarModelos_(['FVS.04', '-', '']);
});
