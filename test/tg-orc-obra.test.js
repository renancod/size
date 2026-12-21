// Teste geral · correções do Orçamento e do Relatório da obra (falhas 63, 65, 66, 69): node --test test/tg-orc-obra.test.js
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const login = call('login', { login: 'admin', senha });
  const raiz = (acao, d = {}) => call(acao, { token: login.token, ...d });
  const obra = raiz('admin_obra_criar', { contrato: { nome: 'contrato-assinado.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Loteamento Sul', sigla: 'LS', endereco: 'Rua X', frentes: ['Rede de Esgoto', 'Rede de Água'] }).id;
  const adm = (acao, d = {}) => raiz(acao, { obra, ...d });
  const p = raiz('admin_dados').perfis.find(x => x.perfil === 'Engenheiro');
  raiz('admin_usuario_salvar', { usuario: { nome: 'eng', login: 'eng', ativo: true }, senha: 'Senha-Forte-26', acessos: [{ obra_id: obra, perfil: 'Engenheiro', permissoes: p.permissoes }] });
  const s = call('login', { login: 'eng', senha: 'Senha-Forte-26' });
  const eng = (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
  return { adm, eng };
}
const etapa = (t, nome, orcItem, qtd, ini, fim) => t.eng('exec_etapa_salvar', { nome, local: nome, contrato_id: '-', sem_contrato_motivo: 'Equipe própria da Size (teste)', itens: [{ orc_item: orcItem, servico: 'x', qtd_prevista: qtd, inicio: ini, termino: fim, fvs_modelo: 'FVS.03' }] });
const itemDe = (t, cod) => t.eng('exec_dados').etapas.find(e => e.codigo === cod).itens[0];

test('63: frente sem preço de venda entra no avanço (painel, relatório e cronograma iguais)', () => {
  const t = preparar();
  // esgoto com preço de venda; água só com material + MO
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ codigo: '1.1', servico: 'Rede coletora', unidade: 'm', qtd: 1000, unit_material: 40, unit_mo: 15, unit_venda: 120 }] });
  t.adm('orc_itens_salvar', { frente: 'FR02', itens: [{ codigo: '2.1', servico: 'Rede água', unidade: 'm', qtd: 500, unit_material: 30, unit_mo: 10 }] });
  let d = t.adm('orc_dados');
  const a = etapa(t, 'Esgoto A', d.frentes[0].itens[0].id, 1000, dia(-10), dia(20));
  const b = etapa(t, 'Água B', d.frentes[1].itens[0].id, 500, dia(-10), dia(20));
  t.eng('exec_diario_salvar', { data: dia(0), lancamentos: [{ item_id: itemDe(t, a.codigo).id, qtd: 100 }, { item_id: itemDe(t, b.codigo).id, qtd: 400 }] });
  d = t.adm('orc_dados');
  assert.equal(d.frentes[1].resumo.pct_exec, 80);
  // esgoto pesa a receita (120.000) e água o material + MO (20.000): (120000×10% + 20000×80%) / 140000 = 20%
  assert.equal(d.resumo.pct_exec, 20);
  assert.equal(d.resumo.emp.receita, 120000);                       // a receita (R$) continua só a do preço de venda
  const r = t.eng('obra_relatorio', { modelo: 'andamento' });
  assert.equal(r.frentes.find(f => f.codigo === 'FR02').pct, 80);
  assert.equal(r.geral.pct, d.resumo.pct_exec);
  const C = t.adm('crono_obra'), ag = C.frentes.find(f => f.codigo === 'FR02');
  assert.equal(ag.valor, 20000);
  assert.equal(ag.pct_exec, 80);
  assert.equal(C.geral.pct_exec, 20);
});

test('63: com preço em todas as frentes o % da obra não muda (receita executada sobre a receita)', () => {
  const t = preparar();
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ codigo: '1.1', servico: 'Rede coletora', unidade: 'm', qtd: 1000, unit_venda: 100 }] });
  t.adm('orc_itens_salvar', { frente: 'FR02', itens: [{ codigo: '2.1', servico: 'Rede água', unidade: 'm', qtd: 500, unit_venda: 100 }] });
  let d = t.adm('orc_dados');
  const a = etapa(t, 'Esgoto A', d.frentes[0].itens[0].id, 1000, dia(-10), dia(20));
  t.eng('exec_diario_salvar', { data: dia(0), lancamentos: [{ item_id: itemDe(t, a.codigo).id, qtd: 300 }] });
  d = t.adm('orc_dados');
  assert.equal(d.resumo.pct_exec, 20);                              // 30.000 de 150.000
  assert.equal(d.resumo.pct_exec, Math.round(d.resumo.emp.receita_exec / d.resumo.emp.receita * 10000) / 100);
});

test('65: erro numa linha não grava as linhas anteriores', () => {
  const t = preparar();
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ codigo: '1.1', servico: 'Rede PVC 150', unidade: 'm', qtd: 49.6 }] });
  const it = t.adm('orc_dados').frentes[0].itens[0];
  assert.throws(() => t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ id: it.id, codigo: '1.1', servico: 'Rede PVC 150', unidade: 'm', qtd: 999 }, { servico: 'Ruim', unidade: 'm', qtd: 0 }] }), /quantidade total de Ruim/);
  const d = t.adm('orc_dados').frentes[0].itens;
  assert.equal(d.length, 1);
  assert.equal(d[0].qtd, 49.6);
  // sem erro, grava as duas
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ id: it.id, codigo: '1.1', servico: 'Rede PVC 150', unidade: 'm', qtd: 999 }, { codigo: '1.2', servico: 'Poço', unidade: 'un', qtd: 3 }] });
  const d2 = t.adm('orc_dados').frentes[0].itens;
  assert.deepStrictEqual(d2.map(i => i.qtd), [999, 3]);
});

test('66: editar um serviço para o código e nome de outro da frente é recusado', () => {
  const t = preparar();
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ codigo: '1.1', servico: 'Rede PVC 150', unidade: 'm', qtd: 10 }, { codigo: '1.4', servico: 'Rede PVC 200', unidade: 'm', qtd: 20 }] });
  const [a, b] = t.adm('orc_dados').frentes[0].itens;
  assert.throws(() => t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ id: b.id, codigo: '1.1', servico: 'Rede PVC 150', unidade: 'm', qtd: 20 }] }), /já está no orçamento desta frente/);
  assert.equal(t.adm('orc_dados').frentes[0].itens.filter(i => i.codigo === '1.1').length, 1);
  // trocar os dois de lugar na mesma gravação é permitido (o resultado não repete)
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ id: a.id, codigo: '1.4', servico: 'Rede PVC 200', unidade: 'm', qtd: 10 }, { id: b.id, codigo: '1.1', servico: 'Rede PVC 150', unidade: 'm', qtd: 20 }] });
  // editar só a quantidade continua funcionando, e serviço novo repetido continua recusado
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ id: a.id, codigo: '1.4', servico: 'Rede PVC 200', unidade: 'm', qtd: 15 }] });
  assert.throws(() => t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ codigo: '1.4', servico: 'Rede PVC 200', unidade: 'm', qtd: 1 }] }), /já está no orçamento/);
});

test('69: relatório recusa data inicial no futuro e data em formato errado', () => {
  const t = preparar();
  t.adm('orc_itens_salvar', { frente: 'FR01', itens: [{ codigo: '1.1', servico: 'Rede coletora', unidade: 'm', qtd: 100, unit_venda: 10 }] });
  assert.throws(() => t.eng('obra_relatorio', { modelo: 'andamento', de: dia(10), ate: dia(30) }), /data inicial está no futuro/);
  assert.throws(() => t.eng('obra_relatorio', { modelo: 'andamento', de: '31/12/2026', ate: 'ontem' }), /Data inválida/);
  assert.throws(() => t.eng('obra_relatorio', { modelo: 'andamento', ate: 'ontem' }), /Data inválida/);
  // continua valendo: sem datas = últimos 30 dias; data final no futuro vira hoje; final antes da inicial
  const r = t.eng('obra_relatorio', { modelo: 'andamento' });
  assert.ok(r);
  t.eng('obra_relatorio', { modelo: 'andamento', de: dia(-5), ate: dia(10) });
  assert.throws(() => t.eng('obra_relatorio', { modelo: 'andamento', de: dia(-5), ate: dia(-10) }), /data final está antes da inicial/);
});
