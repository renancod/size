// Teste geral: correções no orçamento de cliente (Propostas.gs)
//  - etapas com o mesmo nome viram frentes separadas na obra (receita = total aprovado)
//  - número de orçamento excluído não volta; orçamento enviado não se exclui; anexos do excluído saem junto
//  - gerar obra soma insumos de mesma descrição e, se falhar no meio, desfaz a obra criada
//  - nova revisão de orçamento já aceito pelo cliente pede o motivo
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const PDF = { nome: 'contrato-assinado.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' };
function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token;
  const adm = (acao, d = {}) => call(acao, { token: tk, ...d });
  const cliente = (nome, slug, login) => {
    const cid = adm('cli_salvar', { cliente: { nome, empresa: nome, cor: '#2B4C7E', slug } }).id;
    adm('cli_usuario_salvar', { cliente_id: cid, usuario: { nome: 'Pessoa ' + login, login }, senha: 'Cliente#2026x' });
    const s = call('login', { login, senha: 'Cliente#2026x' });
    const f = (acao, d = {}) => call(acao, { token: s.token, ...d });
    f.cid = cid;
    return f;
  };
  return { G, adm, cliente };
}
const IT = [{ tipo: 'E', descricao: 'Obra' }, { descricao: 'Muro', unidade: 'm', qtd: 10, unit_mat: 100, unit_mo: 50 }];

test('gerar obra: etapas com o mesmo nome viram frentes separadas e a receita fecha com o total aprovado', () => {
  const { adm } = preparar();
  const id = adm('prop_salvar', { proposta: { cliente: 'Loteadora', empreendimento: 'Loteamento Mar', bdi_pct: 20, bdi_base: 'total' }, itens: [
    { tipo: 'E', descricao: 'Pavimentação' }, { descricao: 'Paver setor A', unidade: 'm²', qtd: 1000, unit_mat: 60, unit_mo: 20 },
    { tipo: 'E', descricao: 'Drenagem' }, { descricao: 'Tubo', unidade: 'm', qtd: 100, unit_mat: 50, unit_mo: 30 },
    { tipo: 'E', descricao: 'pavimentação' }, { descricao: 'Paver setor B', unidade: 'm²', qtd: 500, unit_mat: 60, unit_mo: 20 }] }).id;
  adm('prop_status', { id, op: 'aprovar' });
  adm('prop_contrato', { id, arquivo: PDF });
  const d = adm('prop_detalhe', { id });
  const r = adm('prop_gerar_obra', { id, nome: 'Loteamento Mar', sigla: 'LM' });
  assert.match(r.msg, /3 frentes gerais/);
  const od = adm('orc_dados', { obra: r.obra_id });
  assert.deepEqual(od.frentes.map(f => f.nome), ['Pavimentação', 'Drenagem', 'pavimentação (2)']);
  assert.deepEqual(od.frentes.map(f => f.itens.length), [1, 1, 1]);
  assert.equal(od.resumo.emp.receita, d.total.preco);
  assert.equal(adm('cc_listar', { obra: r.obra_id }).contratos[0].valor, d.total.preco);
});

test('excluir: orçamento já enviado ao cliente não se exclui; o número de um excluído não volta e os anexos saem junto', () => {
  const { G, adm, cliente } = preparar();
  const A = cliente('Cliente Alfa', 'alfa', 'alfa.dono');
  // enviado e com consideração do cliente: não exclui nem depois de reabrir
  const idA = adm('prop_salvar', { proposta: { cliente: 'Cliente Alfa', empreendimento: 'Casa Alfa' }, itens: IT }).id;
  adm('prop_portal', { id: idA, cliente_id: A.cid });
  adm('prop_status', { id: idA, op: 'enviar' });
  A('cli_orc_comentar', { id: idA, texto: 'Meu orçamento máximo é R$ 1.200', tipo: 'geral' });
  adm('prop_status', { id: idA, op: 'reabrir' });
  assert.throws(() => adm('prop_excluir', { id: idA }), /já foi enviado ao cliente/);
  adm('prop_status', { id: idA, op: 'cancelar' });   // o caminho é cancelar
  // rascunho com anexo, nunca enviado: exclui, o anexo vai junto (arquivo na lixeira) e o número não é reaproveitado
  const idR = adm('prop_salvar', { proposta: { cliente: 'Cliente X', empreendimento: 'Casa X' }, itens: IT }).id;
  const numR = adm('prop_detalhe', { id: idR }).proposta.numero;
  assert.equal(numR, 'ORC-0002');
  adm('prop_anexo_salvar', { id: idR, arquivo: { nome: 'planta-x.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' } });
  const arq = G.rodar("central_('PropostaAnexos').all().find(a => a.numero === 'ORC-0002').arquivo_id");
  adm('prop_excluir', { id: idR });
  assert.equal(G.rodar("central_('PropostaAnexos').all().filter(a => a.numero === 'ORC-0002').length"), 0);
  assert.equal(G.DriveApp.getFileById(arq).lixo, true);
  const idB = adm('prop_salvar', { proposta: { cliente: 'Cliente Beta', empreendimento: 'Casa Beta' }, itens: IT }).id;
  const pB = adm('prop_detalhe', { id: idB });
  assert.equal(pB.proposta.numero, 'ORC-0003');
  assert.equal(pB.comentarios.length, 0);
  assert.equal(pB.anexos.length, 0);
  // "copiar como novo" também não reaproveita
  const c = adm('prop_copiar', { id: idB, novo: true });
  assert.equal(adm('prop_detalhe', { id: c.id }).proposta.numero, 'ORC-0004');
  // erro de validação não gasta número
  assert.throws(() => adm('prop_salvar', { proposta: { cliente: 'Y', empreendimento: 'Z' }, itens: [{ descricao: 'Sem qtd', unidade: 'm', qtd: 0 }] }), /quantidade/);
  assert.equal(adm('prop_detalhe', { id: adm('prop_salvar', { proposta: { cliente: 'Y', empreendimento: 'Z' }, itens: IT }).id }).proposta.numero, 'ORC-0005');
});

function baseAreia(adm) {
  const ins = (codigo, descricao, unidade, tipo, preco) => adm('base_insumo_salvar', { insumo: { codigo, descricao, unidade, tipo, preco } });
  ins('AREIA-1', 'Areia média', 'm³', 'Material', 120);
  ins('AREIA-2', 'Areia média', 'm³', 'Material', 130);
  ins('SERV', 'Servente', 'h', 'Mão de obra', 21);
  adm('base_composicao_salvar', { composicao: { codigo: 'ATERRO', descricao: 'Aterro com areia', unidade: 'm³' }, itens: [{ ref: 'AREIA-1', coef: 0.6 }, { ref: 'AREIA-2', coef: 0.6 }, { ref: 'SERV', coef: 2 }] });
  const id = adm('prop_salvar', { proposta: { cliente: 'Cliente', empreendimento: 'Galpão Norte' }, itens: [{ tipo: 'E', descricao: 'Terraplenagem' }, { comp_cod: 'ATERRO', qtd: 100, unidade: 'm³' }] }).id;
  adm('prop_status', { id, op: 'aprovar' });
  adm('prop_contrato', { id, arquivo: PDF });
  return id;
}

test('gerar obra: insumos de códigos diferentes com a mesma descrição somam no mesmo material', () => {
  const { G, adm } = preparar();
  const id = baseAreia(adm);
  const r = adm('prop_gerar_obra', { id, nome: 'Galpão Norte', sigla: 'GN' });
  assert.match(r.msg, /1 material/);
  const mats = G.rodar("obraTab_({ ss: SpreadsheetApp.openById(central_('Obras').all().find(o => o.sigla === 'GN').planilha_id) }, 'OrcMateriais').all().map(m => m.descricao + '=' + m.coef)");
  assert.deepEqual(Array.from(mats), ['Areia média=1.2']);
});

test('gerar obra: erro no meio desfaz a obra criada e dá para tentar de novo', () => {
  const { G, adm } = preparar();
  const id = baseAreia(adm);
  const orig = G.orcMaterialSalvar_;
  G.rodar("orcMaterialSalvar_ = function () { throw new Error('Falha simulada.'); }");
  assert.throws(() => adm('prop_gerar_obra', { id, nome: 'Galpão Norte', sigla: 'GN' }), /Não deu para gerar a obra: Falha simulada\. Nada foi criado/);
  assert.equal(adm('sessao').obras.filter(o => o.sigla === 'GN').length, 0);
  assert.equal(adm('prop_detalhe', { id }).proposta.obra_id || '', '');
  G.orcMaterialSalvar_ = orig;
  const r = adm('prop_gerar_obra', { id, nome: 'Galpão Norte', sigla: 'GN' });
  assert.match(r.msg, /Obra Galpão Norte criada/);
  assert.equal(adm('sessao').obras.filter(o => o.sigla === 'GN').length, 1);
});

test('nova revisão de orçamento já aceito pelo cliente exige o motivo e o registra no histórico', () => {
  const { adm, cliente } = preparar();
  const A = cliente('Cliente Alfa', 'alfa', 'alfa.dono');
  const id = adm('prop_salvar', { proposta: { cliente: 'Cliente Alfa', empreendimento: 'Casa Alfa' }, itens: IT }).id;
  adm('prop_portal', { id, cliente_id: A.cid });
  adm('prop_status', { id, op: 'enviar' });
  A('cli_orc_aceitar', { id, nome: 'Alfa da Silva', concordo: true, arquivo: PDF });
  assert.throws(() => adm('prop_copiar', { id }), /já aceitou.*informe o motivo/);
  assert.equal(adm('prop_detalhe', { id }).proposta.status, 'Aprovado');
  const r = adm('prop_copiar', { id, motivo: 'Cliente pediu para trocar o muro por grade' });
  assert.match(r.msg, /rev\.1/);
  const d0 = adm('prop_detalhe', { id });
  assert.equal(d0.proposta.status, 'Revisado');
  assert.match(JSON.stringify(d0), /anula o aceite do cliente · motivo: Cliente pediu para trocar o muro por grade/);
  // orçamento sem aceite: revisão continua direta
  const id2 = adm('prop_salvar', { proposta: { cliente: 'Cliente Alfa', empreendimento: 'Galpão' }, itens: IT }).id;
  adm('prop_status', { id: id2, op: 'enviar' });
  assert.match(adm('prop_copiar', { id: id2 }).msg, /rev\.1/);
});
