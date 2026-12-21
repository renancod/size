// Teste geral: recebimento, nota fiscal, estoque e devolução do pedido (falhas 17–23 e 77).
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const PDF = { nome: 'x.pdf', mime: 'application/pdf', b64: Buffer.from('%PDF-1.4 teste').toString('base64') };
const dia = s => String(s).slice(0, 10);

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token, adm = (acao, d = {}) => call(acao, { token: tk, ...d });
  adm('admin_config_salvar', { config: { MIN_ORCAMENTOS: 1, REGRAS_ORCAMENTO: '' } });
  const obra = adm('admin_obra_criar', { contrato: { nome: 'c.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Obra Teste', sigla: 'OT', email_financeiro: 'fin.ot@size.com' }).id;
  const t = { G, obra };
  t.a = (acao, d = {}) => adm(acao, { obra, ...d });
  t.user = (login, perfil) => {
    const p = adm('admin_dados').perfis.find(x => x.perfil === perfil);
    adm('admin_usuario_salvar', { usuario: { nome: login, login, ativo: true, email: login + '@size.com' }, senha: 'Obra#Teste26', acessos: [{ obra_id: obra, perfil, permissoes: p.permissoes }] });
    const s = call('login', { login, senha: 'Obra#Teste26' });
    return (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
  };
  t.a('cad_salvar', { tipo: 'fornecedores', dados: { nome: 'Casa do Construtor', email: 'casa@x.com', cnpj: '11.222.333/0001-81' } });
  return t;
}
// pedido aprovado (e liberado) com itens [{ descricao, qtd, unidade, valor }]
function pedido(t, itens, { prazo = 30, liberar = true, aprovar = true } = {}) {
  const { numero } = t.a('pedido_criar', { itens: itens.map(i => ({ descricao: i.descricao, qtd: i.qtd, unidade: i.unidade })) });
  t.a('orcamento_salvar', { pedido: numero, fornecedor_cod: 'F001', valor: itens.reduce((s, i) => s + i.qtd * i.valor, 0), arquivo: PDF });
  const orc = t.a('pedido_detalhe', { numero }).orcamentos[0].id;
  const valores = {}; itens.forEach((i, k) => { valores[k + 1] = i.valor; });
  t.a('pedido_definir', { numero, orcamento: orc, condicao: 'Faturado', prazo_fat: prazo, valores, aprovar });
  if (aprovar && liberar) t.a('pedido_liberar', { numero });
  return numero;
}
function chave(nnf) {
  const d = new Date(), aamm = String(d.getFullYear()).slice(2) + ('0' + (d.getMonth() + 1)).slice(-2);
  const c = '43' + aamm + '11222333000181' + '55' + '001' + String(nnf).padStart(9, '0') + '1' + '12345678';
  let s = 0;
  for (let i = 42, p = 2; i >= 0; i--, p = p === 9 ? 2 : p + 1) s += Number(c[i]) * p;
  const r = s % 11;
  return c + (r < 2 ? 0 : 11 - r);
}
const saldoDe = (est, desc) => est('estoque_saldo').itens.filter(i => i.descricao === desc);

test('17: erro de quantidade em um item não grava nada dos outros itens', () => {
  const t = preparar(), est = t.user('almox', 'Estoque');
  const n = pedido(t, [{ descricao: 'Cimento', qtd: 100, unidade: 'sc', valor: 40 }, { descricao: 'Areia', qtd: 12.5, unidade: 'm³', valor: 150 }]);
  est('pedido_receber', { numero: n, itens: { 1: 40, 2: '5,5' } });
  assert.throws(() => est('pedido_receber', { numero: n, itens: { 1: 10, 2: 999 } }), /faltam só 7\./);
  const d = t.a('pedido_detalhe', { numero: n });
  assert.equal(d.itens[0].qtd_recebida, 40);
  assert.equal(d.itens[1].qtd_recebida, 5.5);
  assert.equal(d.recebimentos.length, 2);
  assert.equal(saldoDe(est, 'Cimento')[0].saldo, 40);
  // a entrega final recebe os 60 que faltam
  est('pedido_receber', { numero: n, itens: { 1: 60, 2: 7 } });
  assert.equal(t.a('pedido_detalhe', { numero: n }).pedido.entrega, 'Recebido');
  assert.equal(saldoDe(est, 'Cimento')[0].saldo, 100);
});

test('18: segunda NF de entrega parcial soma o número e volta o pedido pago para "a pagar"', () => {
  const t = preparar(), est = t.user('almox', 'Estoque'), fin = t.user('fin', 'Financeiro');
  const n = pedido(t, [{ descricao: 'Bloco', qtd: 2000, unidade: 'un', valor: 3 }]);
  est('pedido_receber', { numero: n, itens: { 1: 1000 }, nf_numero: '1001', nf_data: '2026-12-01' });
  fin('pedido_pagar', { numero: n, forma: 'Boleto', data: '2026-12-20', comprovante: PDF });
  assert.equal(fin('pedido_detalhe', { numero: n }).pedido.fin, 'Pago');
  const antes = t.G._enviados.length;
  est('pedido_receber', { numero: n, itens: { 1: 1000 }, nf_numero: '1002', nf_data: '2026-12-10' });
  const p = fin('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.nf_numero, '1001, 1002');
  assert.equal(p.fin, 'A pagar');
  assert.equal(p.status, 'Aprovado');   // não conclui sem pagar a 2ª nota
  assert.equal(dia(p.vencimento), '2027-01-09');
  assert.ok(t.G._enviados.slice(antes).some(e => /Financeiro/.test(e.assunto) && /Nova nota fiscal 1002/.test(e.html)));
  assert.ok(fin('notificacoes').itens.some(i => i.etapa === 'pagar' && i.numero === n));
  fin('pedido_pagar', { numero: n, forma: 'Boleto', comprovante: PDF });
  assert.equal(fin('pedido_detalhe', { numero: n }).pedido.status, 'Concluído');
});

test('18: duas NFs antes de pagar ficam juntas e vale o vencimento mais cedo; mesma NF não duplica', () => {
  const t = preparar(), est = t.user('almox', 'Estoque');
  const n = pedido(t, [{ descricao: 'Bloco', qtd: 2000, unidade: 'un', valor: 3 }]);
  est('pedido_receber', { numero: n, itens: { 1: 500 }, nf_numero: '1001', nf_data: '2026-12-01' });
  est('pedido_receber', { numero: n, itens: { 1: 500 }, nf_numero: '1002', nf_data: '2026-12-10' });
  est('pedido_receber', { numero: n, itens: { 1: 500 }, nf_numero: '1002', nf_data: '2026-12-10' });
  const p = t.a('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.nf_numero, '1001, 1002');
  assert.equal(p.fin, 'A pagar');
  assert.equal(dia(p.vencimento), '2026-12-31');
});

test('18: corrigir a NF de pedido concluído continua substituindo e não reabre o financeiro', () => {
  const t = preparar(), est = t.user('almox', 'Estoque'), fin = t.user('fin', 'Financeiro');
  const n = pedido(t, [{ descricao: 'Tinta', qtd: 5, unidade: 'lata', valor: 200 }]);
  est('pedido_receber', { numero: n, itens: { 1: 5 }, nf_numero: '77', nf_data: '2026-12-01' });
  fin('pedido_pagar', { numero: n, forma: 'PIX', comprovante: PDF });
  fin('pedido_nf', { numero: n, nf_numero: '78', nf_data: '2026-12-05' });
  const p = fin('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.nf_numero, '78');
  assert.equal(p.status, 'Concluído');
  assert.equal(p.fin, 'Pago');
});

test('19: material recebido fora do cadastro e cadastrado depois vira uma linha só e aceita saída', () => {
  const t = preparar(), est = t.user('almox', 'Estoque');
  t.a('cad_salvar', { tipo: 'frentes', dados: { nome: 'Bloco A' } });
  const n = pedido(t, [{ descricao: 'Brita 1', qtd: 15, unidade: 'm³', valor: 100 }]);
  est('pedido_receber', { numero: n, itens: { 1: 15 } });
  // ainda sem cadastro: aparece pela chave "#descrição" e a tela manda essa chave na saída
  let l = saldoDe(est, 'Brita 1');
  assert.equal(l.length, 1);
  assert.equal(l[0].chave, '#brita 1');
  const r = est('estoque_movimentar', { tipo: 'Saída', material_cod: '', chave: '#brita 1', qtd: 2, frente: 'Bloco A' });
  assert.match(r.msg, /Saldo: 13\./);
  assert.throws(() => est('estoque_movimentar', { tipo: 'Saída', chave: '#nao existe', qtd: 1, frente: 'Bloco A' }), /não encontrado/);
  // cadastrado depois: uma linha só, no código novo, com o saldo de antes
  const cod = t.a('cad_salvar', { tipo: 'materiais', dados: { descricao: 'Brita 1', unidade: 'm³', estoque_min: 5 } }).item.codigo;
  l = saldoDe(est, 'Brita 1');
  assert.equal(l.length, 1);
  assert.equal(l[0].chave, cod);
  assert.equal(l[0].material_cod, cod);
  assert.equal(l[0].saldo, 13);
  est('estoque_movimentar', { tipo: 'Saída', material_cod: cod, qtd: 5, frente: 'Bloco A' });
  assert.equal(saldoDe(est, 'Brita 1')[0].saldo, 8);
  assert.equal(est('estoque_extrato', { chave: cod }).movimentos.length, 3);
});

test('20: encerrar com falta ajusta o valor a pagar ao que foi entregue', () => {
  const t = preparar(), est = t.user('almox', 'Estoque'), fin = t.user('fin', 'Financeiro');
  const n = pedido(t, [{ descricao: 'Tijolo', qtd: 1000, unidade: 'un', valor: 0.85 }]);
  est('pedido_receber', { numero: n, itens: { 1: 800 }, nf_numero: '50', nf_data: '2026-12-01' });
  est('pedido_receber', { numero: n, itens: {}, encerrar: true, obs: 'fornecedor sem estoque' });
  const p = fin('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.valor_total, 680);
  assert.match(p.historico, /ajustado de R\$\s?850,00 para R\$\s?680,00/);
  assert.ok(fin('notificacoes').itens.some(i => i.etapa === 'pagar' && i.numero === n && /680,00/.test(i.texto)));
});

test('20: encerrar com falta depois de pago não mexe no valor e avisa o financeiro', () => {
  const t = preparar(), est = t.user('almox', 'Estoque'), fin = t.user('fin', 'Financeiro');
  const n = pedido(t, [{ descricao: 'Tijolo', qtd: 1000, unidade: 'un', valor: 0.85 }]);
  est('pedido_receber', { numero: n, itens: { 1: 800 }, nf_numero: '50', nf_data: '2026-12-01' });
  fin('pedido_pagar', { numero: n, forma: 'PIX', comprovante: PDF });
  const antes = t.G._enviados.length;
  est('pedido_receber', { numero: n, itens: {}, encerrar: true, obs: 'fornecedor sem estoque' });
  const p = fin('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.valor_total, 850);
  assert.match(p.historico, /já pago/);
  assert.ok(t.G._enviados.slice(antes).some(e => /após o pagamento/.test(e.html)));
});

test('21: prazo de faturamento 0 dias vence na emissão da nota', () => {
  const t = preparar(), est = t.user('almox', 'Estoque');
  const n = pedido(t, [{ descricao: 'Cal', qtd: 10, unidade: 'sc', valor: 20 }], { prazo: 0 });
  est('pedido_receber', { numero: n, itens: { 1: 10 }, nf_numero: '100', nf_data: '2026-03-01' });
  const p = t.a('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.prazo_fat, 0);
  assert.equal(dia(p.vencimento), '2026-03-01');
  // vazio continua usando o padrão
  const m = pedido(t, [{ descricao: 'Cal', qtd: 10, unidade: 'sc', valor: 20 }], { prazo: '' });
  assert.equal(t.a('pedido_detalhe', { numero: m }).pedido.prazo_fat, 30);
});

test('22: valor da nota "1.234" é lido como mil duzentos e trinta e quatro', () => {
  const t = preparar(), est = t.user('almox', 'Estoque');
  const n = pedido(t, [{ descricao: 'Cimento', qtd: 1, unidade: 'lote', valor: 1234 }]);
  const r = est('pedido_receber', { numero: n, itens: { 1: 1 }, nf_chave: chave(321), nf_valor: '1.234' });
  assert.deepEqual(r.alertas, []);
  assert.equal(t.a('pedido_detalhe', { numero: n }).pedido.nf_valor, 1234);
});

test('23: mensagens e saldos sem números quebrados de ponto flutuante', () => {
  const t = preparar(), est = t.user('almox', 'Estoque');
  t.a('cad_salvar', { tipo: 'frentes', dados: { nome: 'Bloco A' } });
  const n = pedido(t, [{ descricao: 'Arame', qtd: 1, unidade: 'kg', valor: 22 }]);
  est('pedido_receber', { numero: n, itens: { 1: 0.7 } });
  assert.throws(() => est('pedido_receber', { numero: n, itens: { 1: 0.5 } }), e => /faltam só 0,3\.$/.test(e.message));
  const cod = t.a('cad_salvar', { tipo: 'materiais', dados: { descricao: 'Prego', unidade: 'kg' } }).item.codigo;
  est('estoque_movimentar', { tipo: 'Entrada', material_cod: cod, qtd: 0.1 });
  const r = est('estoque_movimentar', { tipo: 'Entrada', material_cod: cod, qtd: 0.2 });
  assert.equal(r.msg, 'Entrada registrada. Saldo: 0,3.');
  assert.equal(saldoDe(est, 'Prego')[0].saldo, 0.3);
  assert.throws(() => est('estoque_movimentar', { tipo: 'Saída', material_cod: cod, qtd: 1, frente: 'Bloco A' }), e => e.message === 'Saldo insuficiente: há 0,3 em estoque.');
});

test('77: devolver a compra guarda o motivo e avisa o Compras por e-mail', () => {
  const t = preparar(), com = t.user('compras', 'Compras'), apr = t.user('gestor', 'Aprovador');
  const n = pedido(t, [{ descricao: 'Cimento', qtd: 10, unidade: 'sc', valor: 40 }], { aprovar: false });
  const antes = t.G._enviados.length;
  const r = apr('pedido_devolver', { numero: n, motivo: 'Preço alto, renegociar' });
  assert.match(r.msg, /Compras foi avisado/);
  const e = t.G._enviados.slice(antes).find(x => /Devolvido/.test(x.assunto));
  assert.ok(e, 'e-mail de devolução enviado');
  assert.match(e.para, /compras@size\.com/);
  assert.doesNotMatch(e.para, /gestor@size\.com/);
  assert.match(e.html, /Preço alto, renegociar/);
  const p = com('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.situacao, 'Em cotação');
  assert.match(p.historico, /Devolvido para cotação: Preço alto, renegociar/);
});
