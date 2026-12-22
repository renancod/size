// Controle da obra (só quantidades): obra que entra em andamento, feito / em aberto / refazer: node --test test/controle.test.js
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');
const PDF = { nome: 'Contrato.pdf', mime: 'application/pdf', b64: Buffer.from('%PDF-1.4 teste').toString('base64') };
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

function preparar() {
  const G = criarGAS(); G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token, raiz = (a, d = {}) => call(a, { token: tk, ...d });
  const obra = raiz('admin_obra_criar', { contrato: PDF, nome: 'Obra Andando', sigla: 'OA', endereco: 'Rua X', frentes: ['Rede de Esgoto'] }).id;
  const adm = (a, d = {}) => raiz(a, { obra, ...d });
  const usuario = (login, perfil) => {
    const p = raiz('admin_dados').perfis.find(x => x.perfil === perfil);
    raiz('admin_usuario_salvar', { usuario: { nome: login, login, ativo: true }, senha: 'Senha-Forte-26', acessos: [{ obra_id: obra, perfil, permissoes: p.permissoes }] });
    const s = call('login', { login, senha: 'Senha-Forte-26' });
    return (a, d = {}) => call(a, { token: s.token, obra, ...d });
  };
  adm('orc_itens_salvar', { frente: 'FR01', itens: [{ servico: 'Rede DN 150', unidade: 'm', qtd: 300 }, { servico: 'Poço de visita', unidade: 'un', qtd: 10 }] });
  const item = n => adm('ctl_dados').frentes[0].itens.find(i => i.servico === n);
  return { adm, usuario, item, rede: item('Rede DN 150').id, pv: item('Poço de visita').id };
}
const dividir = t => t.adm('ctl_trechos_salvar', { orc_item: t.rede, trechos: [{ nome: 'PV 01 → PV 02', qtd: '100,5' }, { nome: 'PV 02 → PV 03', qtd: 99.5 }, { nome: 'PV 03 → PV 04', qtd: 80 }] });

test('sobe o total, divide em trechos e marca tudo como feito; o que não tem trecho fica em aberto', () => {
  const t = preparar();
  assert.match(dividir(t).msg, /3 trechos incluídos.*Faltam 20 m/);
  t.adm('ctl_marcar', { orc_item: t.rede, todos: true, situacao: 'feito' });
  const i = t.item('Rede DN 150');
  assert.deepStrictEqual([i.qtd, i.feito, i.aberto, i.refazer, i.sem_trecho, i.a_contratar], [300, 280, 20, 0, 20, 20]);
  assert.strictEqual(t.adm('exec_dados').diarios.length, 0);
  assert.throws(() => t.adm('ctl_trechos_salvar', { orc_item: t.rede, trechos: [{ nome: 'x', qtd: 21 }] }), /somam 301/);
  assert.throws(() => t.adm('ctl_trechos_salvar', { orc_item: t.rede, trechos: [{ nome: 'pv 01 → pv 02', qtd: 1 }] }), /repetido/);
});

test('refazer parcial sai do feito, só volta quando corrigido; sem custo não entra no que falta contratar', () => {
  const t = preparar(); dividir(t);
  t.adm('ctl_marcar', { orc_item: t.rede, todos: true, situacao: 'feito' });
  const id = t.item('Rede DN 150').trechos[0].id, m = x => t.adm('ctl_marcar', { orc_item: t.rede, ids: [id], ...x });
  assert.throws(() => m({ situacao: 'refazer', qtd: 12 }), /o que precisa refazer/);
  assert.throws(() => m({ situacao: 'refazer', qtd: 200, motivo: 'x' }), /não dá para refazer mais/);
  m({ situacao: 'refazer', qtd: 12, motivo: 'Caimento invertido', foto: { b64: Buffer.from('jpg').toString('base64') } });
  let i = t.item('Rede DN 150');
  assert.deepStrictEqual([i.feito, i.refazer, i.aberto, i.a_contratar], [268, 12, 20, 20]);
  assert.strictEqual(i.trechos[0].motivo, 'Caimento invertido');
  assert.strictEqual(Buffer.from(t.adm('ctl_foto', { id }).b64, 'base64').toString(), 'jpg');
  // marcar tudo como feito de novo não apaga o refazer
  t.adm('ctl_marcar', { orc_item: t.rede, todos: true, situacao: 'feito' });
  assert.strictEqual(t.item('Rede DN 150').refazer, 12);
  // outra pessoa vai refazer: aí entra no que falta contratar, e continua entrando depois de corrigido
  m({ situacao: 'refazer', qtd: 12, motivo: 'Caimento invertido', custo: 'contratar' });
  assert.strictEqual(t.item('Rede DN 150').a_contratar, 32);
  m({ situacao: 'corrigido', qtd: 5 });
  i = t.item('Rede DN 150');
  assert.deepStrictEqual([i.feito, i.refazer, i.a_contratar], [273, 7, 32]);
  assert.throws(() => m({ situacao: 'corrigido', qtd: 8 }), /tem 7 m para refazer/);
  m({ situacao: 'corrigido' });
  i = t.item('Rede DN 150');
  assert.deepStrictEqual([i.feito, i.refazer, i.trechos[0].motivo, i.trechos[0].foto], [280, 0, '', false]);
  assert.ok(i.trechos[0].historico.length >= 4);
});

test('serviço sem divisão é marcado inteiro e acompanha o total; erro em um trecho não grava nenhum', () => {
  const t = preparar();
  t.adm('ctl_marcar', { orc_item: t.pv, situacao: 'feito', qtd: 8 });
  assert.deepStrictEqual([t.item('Poço de visita').feito, t.item('Poço de visita').aberto], [8, 2]);
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ id: t.pv, servico: 'Poço de visita', unidade: 'un', qtd: 12 }] });
  assert.strictEqual(t.item('Poço de visita').aberto, 4);
  assert.throws(() => t.adm('ctl_trechos_salvar', { orc_item: t.pv, trechos: [{ nome: 'PV 01', qtd: 1 }] }), /marcado inteiro/);
  t.adm('ctl_marcar', { orc_item: t.pv, todos: true, situacao: 'aberto' });
  t.adm('ctl_trechos_salvar', { orc_item: t.pv, trechos: [{ nome: 'PV 01', qtd: 1 }] });
  const tr = t.item('Poço de visita').trechos;
  assert.strictEqual(tr.length, 1);
  assert.throws(() => t.adm('ctl_marcar', { orc_item: t.pv, ids: [tr[0].id, 'CT-nada'], situacao: 'feito' }), /Escolha o trecho/);
  assert.throws(() => t.adm('ctl_marcar', { orc_item: t.rede, ids: [tr[0].id], situacao: 'feito' }));   // trecho de outro serviço
  assert.strictEqual(t.item('Poço de visita').feito, 0);
});

test('acesso: engenheiro marca mas não divide; almoxarife não vê; nenhum valor em R$ sai na resposta', () => {
  const t = preparar(), eng = t.usuario('eng', 'Engenheiro'), est = t.usuario('est', 'Estoque');
  eng('ctl_marcar', { orc_item: t.pv, situacao: 'feito', qtd: 3 });
  assert.throws(() => eng('ctl_trechos_salvar', { orc_item: t.rede, trechos: [{ nome: 'a', qtd: 1 }] }));
  assert.throws(() => est('ctl_dados'));
  assert.throws(() => est('ctl_marcar', { orc_item: t.pv, situacao: 'feito' }));
  assert.doesNotMatch(JSON.stringify(eng('ctl_dados')), /unit_|valor|preco|v_total/);
});

test('depois do contrato: a medição desconta do saldo do contrato', () => {
  const t = preparar(); dividir(t);
  t.adm('ctl_marcar', { orc_item: t.rede, todos: true, situacao: 'feito' });
  const emp = t.adm('exec_equipe_salvar', { nome: 'Equipe R', pessoas: 4, empresa: 'Redes Ltda' }).codigo;
  const { id } = t.adm('contrato_salvar', { empreiteiro: emp, objeto: 'Fechar a rede', vigencia_ini: dia(-20), vigencia_fim: dia(60), itens: [{ servico: 'Rede DN 150', unidade: 'm', qtd: 20, unitario: 50, orc_item: t.rede }] });
  const { rt_id } = t.adm('contrato_rt_salvar', { id, tipo: 'ART', descricao: 'Execução da rede', numero: '1', profissional: 'Eng', registro: 'CREA 1', emissao: dia(-3) });
  t.adm('contrato_rt_arquivo', { id, rt_id, arquivo: PDF }); t.adm('contrato_anexo', { id, arquivo: PDF }); t.adm('contrato_status', { id, op: 'ativar' });
  const i = t.item('Rede DN 150');
  assert.deepStrictEqual([i.contratado, i.medido, i.saldo_contrato, i.a_contratar], [20, 0, 20, 0]);
  const ci = t.adm('exec_dados').contratos.find(c => c.id === id).itens[0];
  const et = t.adm('exec_etapa_salvar', { nome: 'Fechamento', empreiteiro: emp, contrato_id: id, itens: [{ contrato_item: ci.id, qtd_prevista: 12, inicio: dia(-15), termino: dia(5), fvs_modelo: 'FVS.03' }] }).codigo;
  const it = t.adm('exec_dados').etapas.find(x => x.codigo === et).itens[0].id;
  t.adm('exec_diario_salvar', { data: dia(-10), motivo: 'retroativo do teste', lancamentos: [{ item_id: it, qtd: 12 }] });
  const fv = t.adm('fvs_listar').fvs.find(f => f.item_id === it).id, chk = {};
  t.adm('fvs_detalhe', { id: fv }).blocos.forEach((b, bi) => b.itens.forEach((x, ii) => { chk[bi + '.' + ii] = { r: 'O' }; }));
  t.adm('fvs_salvar', { id: fv, checklist: chk, alteracao_sim: 'Não' });
  ['base', 'exec'].forEach(tipo => t.adm('fvs_anexo', { id: fv, tipo, arquivo: { nome: tipo + '.png', mime: 'image/png', b64: 'cG5n' } }));
  t.adm('fvs_enviar', { id: fv }); 
  if (t.adm('fvs_detalhe', { id: fv }).status !== 'Aprovada') t.adm('fvs_aprovar', { id: fv, pdf: PDF });
  const md = t.adm('medicao_criar', { empreiteiro: emp, de: dia(-15), ate: dia(-5), itens: [it] }).id;
  t.adm('medicao_enviar', { id: md });
  const j = t.item('Rede DN 150');
  assert.deepStrictEqual([j.contratado, j.medido, j.saldo_contrato, j.diario], [20, 12, 8, 12]);
  // a contratação puxa só o que falta contratar do serviço controlado (nada: tudo coberto → oferece o total)
  t.adm('ctl_marcar', { orc_item: t.pv, situacao: 'feito', qtd: 7 });
  assert.strictEqual(t.adm('ctc_do_orcamento').itens.find(x => x.id === t.pv).qtd, 3);
});
