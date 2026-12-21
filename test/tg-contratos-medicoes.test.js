// Teste geral — contratos de empreiteiro e medições: preço e quantidade de item já medido, sinal dos aditivos,
// data do pagamento e produção depois da rescisão do contrato.
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const PDF = { nome: 'Contrato.pdf', mime: 'application/pdf', b64: Buffer.from('%PDF-1.4 teste').toString('base64') };
const IMG = n => ({ nome: n, mime: 'image/png', b64: Buffer.from('png-' + n).toString('base64') });

function preparar() {
  const G = criarGAS(); G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const login = call('login', { login: 'admin', senha });
  const adm = (acao, d = {}) => call(acao, { token: login.token, ...d });
  const obra = adm('admin_obra_criar', { contrato: PDF, nome: 'Loteamento Sul', sigla: 'LS', endereco: 'Rua X' }).id;
  const usuario = (nome, perfil, extras = []) => {
    const p = adm('admin_dados').perfis.find(x => x.perfil === perfil);
    adm('admin_usuario_salvar', { usuario: { nome, login: nome, ativo: true }, senha: 'Senha-Forte-26', acessos: [{ obra_id: obra, perfil, permissoes: [...p.permissoes, ...extras] }] });
    const s = call('login', { login: nome, senha: 'Senha-Forte-26' });
    return (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
  };
  return {
    G,
    eng: usuario('eng', 'Engenheiro'),
    ctr: usuario('renan', 'Engenheiro', ['contrato_gerir', 'contrato_ver', 'medicao_lancar', 'medicao_ver']),
    apr: usuario('fabiano', 'Engenheiro', ['medicao_aprovar', 'medicao_ver'])
  };
}
function aprovarFvs(t, itemId) {
  const id = t.eng('fvs_listar').fvs.find(f => f.item_id === itemId && f.status !== 'Aprovada').id;
  const d = t.eng('fvs_detalhe', { id }), chk = {};
  d.blocos.forEach((b, bi) => b.itens.forEach((x, ii) => { chk[bi + '.' + ii] = { r: 'O' }; }));
  t.eng('fvs_salvar', { id, checklist: chk, alteracao_sim: 'Não' });
  t.eng('fvs_anexo', { id, tipo: 'base', arquivo: IMG('b') }); t.eng('fvs_anexo', { id, tipo: 'exec', arquivo: IMG('e') });
  t.eng('fvs_enviar', { id });
  return t.apr('fvs_aprovar', { id, pdf: PDF });
}
/* contrato vigente com Registro (10 UN × 322,33) e Tubo (100 m × 50), frente ligada a ele */
function cenario() {
  const t = preparar();
  const emp = t.eng('exec_equipe_salvar', { nome: 'Equipe VN', pessoas: 6, empresa: 'VN Ltda' }).codigo;
  const ITENS = [{ servico: 'Registro', unidade: 'UN', qtd: 10, unitario: 322.33 }, { servico: 'Tubo', unidade: 'm', qtd: 100, unitario: 50 }];
  const { id } = t.ctr('contrato_salvar', { empreiteiro: emp, objeto: 'Rede de água', vigencia_ini: dia(-40), vigencia_fim: dia(100), valor_global: 20000, itens: ITENS });
  const { rt_id } = t.ctr('contrato_rt_salvar', { id, tipo: 'ART', descricao: 'Execução da rede', numero: '1234567', profissional: 'Eng. X', registro: 'CREA 1', emissao: dia(-3) });
  t.ctr('contrato_rt_arquivo', { id, rt_id, arquivo: PDF });
  t.ctr('contrato_anexo', { id, arquivo: PDF });
  t.ctr('contrato_status', { id, op: 'ativar' });
  const ci = t.eng('exec_dados').contratos.find(c => c.id === id).itens;
  const r = t.eng('exec_etapa_salvar', { nome: 'Rede Rua A', empreiteiro: emp, contrato_id: id,
    itens: ci.map(c => ({ contrato_item: c.id, qtd_prevista: c.qtd, inicio: dia(-30), termino: dia(10), fvs_modelo: 'FVS.03' })) });
  const [reg, tubo] = t.eng('exec_dados').etapas.find(x => x.codigo === r.codigo).itens;
  const lanca = (data, l) => t.eng('exec_diario_salvar', { data, motivo: 'retroativo do teste', lancamentos: l });
  return { t, emp, id, reg, tubo, lanca };
}
/* medição do Registro (10 UN), aprovada hoje */
function medirRegistro(c) {
  c.lanca(dia(-10), [{ item_id: c.reg.id, qtd: 10 }]);
  aprovarFvs(c.t, c.reg.id);
  const m = c.t.ctr('medicao_criar', { empreiteiro: c.emp, de: dia(-15), ate: dia(-5), itens: [c.reg.id] }).id;
  c.t.ctr('medicao_enviar', { id: m });
  c.t.apr('medicao_aprovar', { id: m, pdf: PDF });
  return m;
}
const editar = (c, muda, motivo = 'ajuste da planilha') => {
  const d = c.t.ctr('contrato_detalhe', { id: c.id });
  return c.t.ctr('contrato_salvar', { id: c.id, empreiteiro: c.emp, objeto: 'Rede de água', motivo,
    itens: d.itens.map(x => Object.assign({ id: x.id, servico: x.servico, unidade: x.unidade, qtd: x.qtd, unitario: x.unitario }, muda[x.servico] || {})) });
};

test('#41 preço de item já medido e pago não muda (o valor pago não é reescrito)', () => {
  const c = cenario(), m = medirRegistro(c);
  c.t.apr('medicao_pagar', { id: m, pago_em: dia(0) });
  const antes = c.t.ctr('contrato_detalhe', { id: c.id }).resumo;
  assert.equal(antes.pago, 3223.3);
  assert.throws(() => editar(c, { Registro: { unitario: 400 } }, 'reajuste do registro'), /já tem medição com o preço de R\$ 322,33/);
  const depois = c.t.ctr('contrato_detalhe', { id: c.id }).resumo;
  assert.equal(depois.pago, antes.pago);
  assert.equal(depois.medido, antes.medido);
  // item ainda não medido continua podendo mudar de preço
  editar(c, { Tubo: { unitario: 55 } }, 'reajuste do tubo');
  assert.equal(c.t.ctr('contrato_detalhe', { id: c.id }).itens.find(x => x.servico === 'Tubo').unitario, 55);
});

test('#43 quantidade contratada não fica abaixo do já medido', () => {
  const c = cenario();
  medirRegistro(c);
  assert.throws(() => editar(c, { Registro: { qtd: 5 } }, 'reduz registro'), /"Registro": já foram medidos 10 UN; a quantidade não pode ficar abaixo disso/);
  assert.equal(c.t.ctr('contrato_detalhe', { id: c.id }).itens.find(x => x.servico === 'Registro').saldo, 0);
  // igual ao medido ou acima é aceito; item sem medição pode reduzir
  editar(c, { Registro: { qtd: 12 }, Tubo: { qtd: 40 } }, 'mais registros, menos tubo');
  const d = c.t.ctr('contrato_detalhe', { id: c.id });
  assert.equal(d.itens.find(x => x.servico === 'Registro').saldo, 2);
  assert.equal(d.itens.find(x => x.servico === 'Tubo').qtd, 40);
});

test('#42 supressão sempre reduz o contrato e acréscimo negativo é recusado', () => {
  const c = cenario();
  const base = c.t.ctr('contrato_detalhe', { id: c.id }).resumo.contratado;
  assert.equal(base, 20000);
  c.t.ctr('contrato_aditivo', { id: c.id, tipo: 'Supressão de serviços', descricao: 'Tira 1 registro', valor: '322,33', arquivo: PDF });
  let d = c.t.ctr('contrato_detalhe', { id: c.id });
  assert.equal(d.resumo.contratado, 19677.67);
  assert.equal(d.aditivos[0].valor, -322.33);
  c.t.ctr('contrato_aditivo', { id: c.id, tipo: 'Supressão de serviços', descricao: 'Tira hidrante', valor: '-500', arquivo: PDF });
  assert.equal(c.t.ctr('contrato_detalhe', { id: c.id }).resumo.contratado, 19177.67);
  assert.throws(() => c.t.ctr('contrato_aditivo', { id: c.id, tipo: 'Acréscimo de serviços', descricao: 'acréscimo negativo', valor: -1000, arquivo: PDF }), /Acréscimo não pode ter valor negativo/);
  c.t.ctr('contrato_aditivo', { id: c.id, tipo: 'Acréscimo de serviços', descricao: 'Mais registros', valor: '1.000,50', arquivo: PDF });
  d = c.t.ctr('contrato_detalhe', { id: c.id });
  assert.equal(d.resumo.contratado, 20178.17);
  assert.equal(d.aditivos.length, 3);
});

test('#44 pagamento: não aceita data antes da aprovação, data futura nem data inexistente', () => {
  const c = cenario(), m = medirRegistro(c);
  assert.throws(() => c.t.apr('medicao_pagar', { id: m, pago_em: dia(-60) }), /não pode ser antes da aprovação/);
  assert.throws(() => c.t.apr('medicao_pagar', { id: m, pago_em: dia(30) }), /não pode ser no futuro/);
  assert.throws(() => c.t.apr('medicao_pagar', { id: m, pago_em: '2026-02-30' }), /Data do pagamento inválida/);
  assert.equal(c.t.apr('medicao_detalhe', { id: m }).status, 'Aprovada');
  assert.match(c.t.apr('medicao_pagar', { id: m, pago_em: dia(0) }).msg, /paga em/);
  const det = c.t.apr('medicao_detalhe', { id: m });
  assert.equal(det.status, 'Paga');
  assert.equal(det.pago_em, dia(0));
});

test('#45 produção lançada depois da rescisão do contrato não é medida contra ele', () => {
  const c = cenario();
  c.lanca(dia(-10), [{ item_id: c.reg.id, qtd: 10 }]);
  aprovarFvs(c.t, c.reg.id);
  c.t.ctr('contrato_status', { id: c.id, op: 'rescindir', motivo: 'empreiteiro abandonou a obra' });
  // a rescisão foi há 3 dias (o histórico guarda o dia em que o contrato foi rescindido)
  c.t.G.rodar(`(() => { const k = Object.keys(_tabs).find(x => /\\|Contratos$/.test(x)), T = _tabs[k], ct = T.all().find(x => x.id === '${c.id}');
    const h = JSON.parse(ct.historico_json); h.filter(x => x.acao === 'Contrato rescindido').forEach(x => { x.q = '${dia(-3)} 10:00'; });
    ct.historico_json = JSON.stringify(h); T.update(ct); })()`);
  // o diário não aceita produção depois da rescisão
  assert.throws(() => c.lanca(dia(-1), [{ item_id: c.tubo.id, qtd: 100 }]), /rescindido desde/);
  const p = c.t.ctr('medicao_prever', { empreiteiro: c.emp, de: dia(-15), ate: dia(0) });
  assert.deepEqual(p.elegiveis.map(x => x.servico), ['Registro']);            // feito antes da rescisão: mede normalmente
  assert.throws(() => c.t.ctr('medicao_criar', { empreiteiro: c.emp, de: dia(-2), ate: dia(0) }), /Nenhum serviço pronto/);
  // reaberto o contrato, volta a lançar e medir
  c.t.ctr('contrato_status', { id: c.id, op: 'reabrir', motivo: 'acordo com o empreiteiro' });
  c.lanca(dia(-1), [{ item_id: c.tubo.id, qtd: 100 }]);
  aprovarFvs(c.t, c.tubo.id);
  assert.deepEqual(c.t.ctr('medicao_prever', { empreiteiro: c.emp, de: dia(-15), ate: dia(0) }).elegiveis.map(x => x.servico).sort(), ['Registro', 'Tubo']);
});
