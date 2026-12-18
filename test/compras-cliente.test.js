// Compras com autorização do cliente (obra de Gerenciamento): requisição do almoxarifado → autorização da Size →
// cotação com condições do fornecedor → enviado ao cliente → cliente escolhe fornecedor + condição e autoriza no portal
// → ordem de compra em nome do cliente, entrega liberada, fora do financeiro da Size → recebido → concluído.
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

function preparar(modelo) {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token;
  const adm0 = (acao, d = {}) => call(acao, { token: tk, ...d });
  const obra = adm0('admin_obra_criar', { contrato: { nome: 'c.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Loteamento Sul', sigla: 'LS', endereco: 'Rua X' }).id;
  const adm = (acao, d = {}) => call(acao, { token: tk, obra, ...d });
  const perfis = adm('admin_dados').perfis;
  const usuario = (login, perfil) => {
    const p = perfis.find(x => x.perfil === perfil);
    adm('admin_usuario_salvar', { usuario: { nome: login, login, ativo: true }, senha: 'Obra#Teste26', acessos: [{ obra_id: obra, perfil, permissoes: p.permissoes }] });
    const s = call('login', { login, senha: 'Obra#Teste26' });
    return (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
  };
  const almox = usuario('almox', 'Estoque');
  const cli = adm('cli_salvar', { cliente: { nome: 'Dalpiaz', empresa: 'Dalpiaz Incorporadora', razao_social: 'Dalpiaz Incorporadora Ltda', cnpj: '11.222.333/0001-81', email_fin: 'fin@dalpiaz.com', empreendimentos: [{ obra, modelo: modelo || 'gestao', compras: modelo !== 'global' }], cor: '#806A2D', cor2: '#141414', slug: 'dalpiaz' } }).id;
  adm('cli_usuario_salvar', { cliente_id: cli, usuario: { nome: 'Andressa', login: 'andressa' }, senha: 'Cliente#2026x' });
  const sc = call('login', { login: 'andressa', senha: 'Cliente#2026x' });
  const cliente = (acao, d = {}) => call(acao, { token: sc.token, obra, ...d });
  const bruto = (acao, d = {}) => G.chamar({ acao, token: sc.token, obra, ...d });
  ['Casa do Construtor', 'Ferragens Litoral'].forEach((nome, i) => adm('cad_salvar', { tipo: 'fornecedores', dados: { nome, email: 'f' + i + '@x.com', telefone: '5199999000' + i } }));
  const forn = (url, acao, d = {}) => { const r = G.chamar({ acao, t: url.split('t=')[1], ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  return { G, adm, almox, cli, obra, cliente, bruto, forn, sessao: sc };
}

test('obra gerenciada: almoxarifado pede, Size autoriza e cota, cliente escolhe e autoriza no portal', () => {
  const t = preparar();
  assert.ok(t.adm('obra_dados').gerenciada, 'obra com cliente de Gerenciamento tem compras pelo cliente');
  assert.equal(t.sessao.cliente.cor2, '#141414');
  const n = t.almox('pedido_criar', { frente: 'Rede de Água', motivo: 'Início da rede na quadra 3', itens: [{ descricao: 'Tubo PEAD DN 63', qtd: 300, unidade: 'm' }] }).numero;
  assert.equal(t.adm('pedido_detalhe', { numero: n }).pedido.status, 'Aguardando autorização');
  assert.ok(t.adm('notificacoes').itens.some(i => i.etapa === 'autorizar' && i.numero === n));
  assert.throws(() => t.adm('pedido_cotar', { numeros: [n], fornecedores: ['F001'] }), /não dá para pedir cotação/);
  t.adm('pedido_autorizar', { numero: n });
  const links = t.adm('pedido_cotar', { numeros: [n], fornecedores: ['F001', 'F002'] }).links;
  // fornecedor 1 oferece três condições; o 2, só faturado
  t.forn(links[0].url, 'forn_orcamento', { numero: n, prazo_entrega: '7 dias', opcoes: [{ tipo: 'avista', valor: '8.300,00' }, { tipo: 'faturado', dias: 30, valor: '8450' }, { tipo: 'parcelado', parcelas: 3, dias: 30, valor: '8700' }] });
  t.forn(links[1].url, 'forn_orcamento', { numero: n, prazo_entrega: '10 dias', opcoes: [{ tipo: 'faturado', dias: 28, valor: '8120' }] });
  assert.equal(t.forn(links[0].url, 'forn_dados').pedidos[0].orcamento.opcoes.length, 3);
  // cliente ainda não vê (Size não enviou)
  assert.deepEqual(t.cliente('cli_compras').compras, []);
  const orcs = t.adm('pedido_detalhe', { numero: n }).orcamentos;
  assert.equal(orcs.find(o => o.fornecedor_cod === 'F001').valor, 8300);   // o valor do orçamento é a condição mais barata
  t.adm('pedido_enviar_cliente', { numero: n, recomendado: orcs.find(o => o.fornecedor_cod === 'F002').id, nota: 'Recomendo a Ferragens: preço e prazo bons.' });
  assert.equal(t.forn(links[0].url, 'forn_dados').pedidos[0].etapa, 'analise');
  // portal: lista e detalhe com os orçamentos do mais barato para o mais caro
  const L = t.cliente('cli_compras').compras;
  assert.equal(L[0].situacao, 'Para autorizar');
  assert.equal(L[0].menor, 8120);
  const d = t.cliente('cli_compra', { numero: n });
  assert.deepEqual(d.orcamentos.map(o => o.fornecedor), ['Ferragens Litoral', 'Casa do Construtor']);
  assert.ok(d.orcamentos[0].recomendado);
  assert.deepEqual(d.orcamentos[1].opcoes.map(o => o.valor), [8300, 8450, 8700]);
  assert.equal(d.motivo, 'Início da rede na quadra 3');
  assert.ok(t.cliente('notificacoes').itens.some(i => i.etapa === 'cli_compra'));
  // cliente escolhe a Casa do Construtor parcelado (diferente da recomendação)
  assert.match(t.bruto('cli_compra_autorizar', { numero: n, nome: 'An', orcamento: d.orcamentos[1].id, opcao: 2 }).erro, /nome completo/);
  const casa = d.orcamentos[1], parc = casa.opcoes.find(o => o.tipo === 'parcelado');
  assert.match(t.cliente('cli_compra_autorizar', { numero: n, nome: 'Andressa Dalpiaz', orcamento: casa.id, opcao: parc.i }).msg, /autorizada/);
  const p = t.adm('pedido_detalhe', { numero: n }).pedido;
  assert.deepEqual([p.status, p.fornecedor, p.valor_total, p.condicao, p.fin, p.entrega], ['Aprovado', 'Casa do Construtor', 8700, 'Parcelado', 'Cliente', 'Entrega liberada']);
  assert.match(p.parcelas, /^3×/);
  assert.match(p.historico, /diferente da recomendação/);
  assert.ok(t.adm('pedido_detalhe', { numero: n }).arquivos.some(a => a.tipo === 'OC'), 'ordem de compra gerada');
  assert.equal(t.cliente('cli_compra', { numero: n }).oc, true, 'cliente vê a ordem de compra');
  assert.match(t.cliente('cli_compra_arquivo', { numero: n, id: 'oc' }).nome, /Ordem de compra/);
  assert.ok(t.adm('notificacoes').itens.some(i => i.etapa === 'cli_ok' && i.numero === n));
  assert.ok(!t.adm('notificacoes').itens.some(i => i.etapa === 'pagar' && i.numero === n), 'pagamento é do cliente: fora do financeiro da Size');
  // fornecedor vê os dados de faturamento do cliente e confirma
  const c = t.forn(links[0].url, 'forn_dados').pedidos[0].compra;
  assert.equal(c.faturar.cnpj, '11.222.333/0001-81');
  t.forn(links[0].url, 'forn_ciente', { numero: n });
  assert.ok(!t.adm('notificacoes').itens.some(i => i.etapa === 'cli_ok' && i.numero === n));
  // recebe tudo: concluído sem passar pelo pagamento da Size
  t.adm('pedido_receber', { numero: n, itens: { 1: 300 } });
  assert.equal(t.adm('pedido_detalhe', { numero: n }).pedido.status, 'Concluído');
  assert.equal(t.cliente('cli_compras').compras[0].situacao, 'Recebido');
});

test('cliente recusa: volta para cotação com o motivo; obra de Execução não tem compras pelo cliente', () => {
  const t = preparar();
  const n = t.adm('pedido_criar', { frente: 'Pavimentação', itens: [{ descricao: 'Brita 1', qtd: 10, unidade: 'm³' }] }).numero;
  assert.equal(t.adm('pedido_detalhe', { numero: n }).pedido.status, 'Aberto');   // quem aprova abre direto
  assert.throws(() => t.adm('pedido_enviar_cliente', { numero: n }), /pelo menos um orçamento/);
  t.adm('orcamento_salvar', { pedido: n, fornecedor_cod: 'F001', prazo_entrega: '3 dias', opcoes: [{ tipo: 'avista', valor: '950' }], arquivo: { nome: 'o.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' } });
  t.adm('pedido_enviar_cliente', { numero: n });
  assert.match(t.bruto('cli_compra_recusar', { numero: n, motivo: '' }).erro, /motivo/);
  t.cliente('cli_compra_recusar', { numero: n, motivo: 'Pedir mais um orçamento' });
  const p = t.adm('pedido_detalhe', { numero: n }).pedido;
  assert.equal(p.status, 'Em cotação');
  assert.ok(t.adm('notificacoes').itens.some(i => i.etapa === 'cli_recusa' && i.numero === n));
  const x = preparar('global');
  assert.equal(x.adm('obra_dados').gerenciada, null);
  assert.equal(x.almox('pedido_criar', { itens: [{ descricao: 'Areia', qtd: 1, unidade: 'm³' }] }).msg.includes('Aguarda'), false);
  assert.match(x.bruto('cli_compras').erro, /não está liberada/);
});
