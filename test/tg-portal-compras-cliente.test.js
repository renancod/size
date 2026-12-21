// Teste geral: correções no portal do cliente e nas compras com autorização do cliente
// (valor "8.300", parcelado em 1×, e-mails só para quem pode ver, compra comprada pela Size / cancelada / recebida com falta,
// NF e comprovante no portal, e-mail da OC à vista, aviso de cancelamento, assinaturas e fotos do relatório por área).
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const PDF = { nome: 'doc.pdf', mime: 'application/pdf', b64: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64') };
const FOTO = { b64: Buffer.from('jpeg-falso').toString('base64') };
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

/* cliente Dalpiaz: obra A (Gerenciamento + compras) e B (Execução); logins com acessos diferentes */
function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(acao + ': ' + r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token;
  const adm0 = (acao, d = {}) => call(acao, { token: tk, ...d });
  const nova = (nome, sigla) => adm0('admin_obra_criar', { contrato: { nome: 'c.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome, sigla, endereco: 'Rua ' + sigla }).id;
  const A = nova('Loteamento Sul', 'LS'), B = nova('Condomínio Norte', 'CN');
  const adm = (acao, d = {}) => call(acao, { token: tk, obra: A, ...d });
  const perfis = adm0('admin_dados').perfis;
  const interno = (login, perfil, extras = []) => {
    const p = perfis.find(x => x.perfil === perfil);
    adm0('admin_usuario_salvar', { usuario: { nome: login, login, ativo: true }, senha: 'Obra#Teste26', acessos: [A, B].map(o => ({ obra_id: o, perfil, permissoes: [...p.permissoes, ...extras] })) });
    const s = call('login', { login, senha: 'Obra#Teste26' });
    return (acao, d = {}) => call(acao, { token: s.token, obra: A, ...d });
  };
  const cli = adm0('cli_salvar', { cliente: { nome: 'Dalpiaz', empresa: 'Dalpiaz Inc', razao_social: 'Dalpiaz Ltda', cnpj: '11.222.333/0001-81', email: 'contato@dalpiaz.com', email_fin: 'fin@dalpiaz.com',
    empreendimentos: [{ obra: A, modelo: 'gestao', compras: true }, { obra: B, modelo: 'global' }], cor: '#806A2D', slug: 'dalpiaz' } }).id;
  const loginCli = (login, portal, email) => {
    adm0('cli_usuario_salvar', { cliente_id: cli, usuario: { nome: 'Pessoa ' + login, login, email }, senha: 'Cliente#2026x', portal });
    const s = call('login', { login, senha: 'Cliente#2026x' });
    const f = (acao, d = {}) => call(acao, { token: s.token, obra: A, ...d });
    f.bruto = (acao, d = {}) => G.chamar({ acao, token: s.token, obra: A, ...d });
    return f;
  };
  const dono = loginCli('dono', undefined, 'dono@dalpiaz.com');
  const engcli = loginCli('eng.cli', { obras: [B], orcamentos: false, modulos: ['cronograma', 'diario', 'fvs'] }, 'engcli@dalpiaz.com');
  const visit = loginCli('visitante', { obras: [A], orcamentos: false, modulos: ['cronograma'] }, 'visit@dalpiaz.com');
  ['Casa do Construtor', 'Ferragens Litoral'].forEach((nome, i) => adm('cad_salvar', { tipo: 'fornecedores', dados: { nome, email: 'f' + i + '@x.com', telefone: '5199999000' + i } }));
  const forn = (url, acao, d = {}) => call(acao, { t: url.split('t=')[1], ...d });
  const fornR = (url, acao, d = {}) => G.chamar({ acao, t: url.split('t=')[1], ...d });
  // pedido cotado pelos dois fornecedores (Casa 2.000, Ferragens 2.100), pronto para ir ao cliente
  const novo = (desc, opcoes0) => {
    const n = adm('pedido_criar', { frente: 'Drenagem', itens: [{ descricao: desc, qtd: 10, unidade: 'un' }, { descricao: desc + ' B', qtd: 4, unidade: 'un' }] }).numero;
    const st = adm('pedido_detalhe', { numero: n }).pedido.status;
    if (st === 'Aguardando autorização') adm('pedido_autorizar', { numero: n });
    const links = adm('pedido_cotar', { numeros: [n], fornecedores: ['F001', 'F002'] }).links;
    forn(links[0].url, 'forn_orcamento', { numero: n, prazo_entrega: '7 dias', opcoes: opcoes0 || [{ tipo: 'faturado', dias: 30, valor: '2000,00' }] });
    forn(links[1].url, 'forn_orcamento', { numero: n, prazo_entrega: '7 dias', opcoes: [{ tipo: 'faturado', dias: 30, valor: '2100,00' }] });
    return { n, links };
  };
  // cliente autoriza a opção i do orçamento mais barato
  const autorizar = (n, i = 0) => { const d = dono('cli_compra', { numero: n }); dono('cli_compra_autorizar', { numero: n, nome: 'Dono Dalpiaz', orcamento: d.orcamentos[0].id, opcao: d.orcamentos[0].opcoes[i].i }); };
  const mails = desde => G._enviados.slice(desde);
  return { G, A, B, adm, adm0, interno, dono, engcli, visit, forn, fornR, novo, autorizar, mails };
}

test('#6 e #14: "8.300" do fornecedor vale 8.300,00 e parcelado em 1× é recusado', () => {
  const t = preparar();
  const { n, links } = t.novo('Tubo', [{ tipo: 'avista', valor: '8.300' }, { tipo: 'faturado', dias: 30, valor: '8.450' }]);
  const o = t.adm('pedido_detalhe', { numero: n }).orcamentos.find(x => x.fornecedor_cod === 'F001');
  assert.equal(o.valor, 8300);
  assert.match(o.condicao, /R\$ 8\.450,00/);
  // continua aceitando "8.300,00", "8300" e decimal com ponto ("8.5")
  t.forn(links[0].url, 'forn_orcamento', { numero: n, prazo_entrega: '7 dias', opcoes: [{ tipo: 'avista', valor: '8.5' }, { tipo: 'faturado', dias: 30, valor: '8.300,00' }] });
  assert.equal(t.adm('pedido_detalhe', { numero: n }).orcamentos.find(x => x.fornecedor_cod === 'F001').valor, 8.5);
  const r = t.fornR(links[0].url, 'forn_orcamento', { numero: n, prazo_entrega: '7 dias', opcoes: [{ tipo: 'parcelado', parcelas: 1, valor: '8500' }] });
  assert.ok(!r.ok);
  assert.match(r.erro, /2 parcelas ou mais/);
  t.forn(links[0].url, 'forn_orcamento', { numero: n, prazo_entrega: '7 dias', opcoes: [{ tipo: 'parcelado', parcelas: 3, valor: '8500' }] });
  assert.match(t.adm('pedido_detalhe', { numero: n }).orcamentos.find(x => x.fornecedor_cod === 'F001').condicao, /Parcelado em 3×/);
});

test('#9 e #52: e-mail "Compra para autorizar" só para quem pode autorizar compras desta obra', () => {
  const t = preparar();
  const { n } = t.novo('Tubo');
  const n0 = t.G._enviados.length;
  t.adm('pedido_enviar_cliente', { numero: n });
  const m = t.mails(n0).find(x => /Compra para autorizar/.test(x.assunto));
  assert.ok(m, 'e-mail enviado');
  assert.match(m.para, /fin@dalpiaz\.com/);
  assert.match(m.para, /contato@dalpiaz\.com/);
  assert.match(m.para, /dono@dalpiaz\.com/);
  assert.doesNotMatch(m.para, /engcli@/, 'login só da obra B');
  assert.doesNotMatch(m.para, /visit@/, 'login só com Cronograma');
});

test('#7: compra recusada pelo cliente e comprada pela Size não aparece como autorizada nem soma no total', () => {
  const t = preparar();
  const { n } = t.novo('Tubo');
  t.adm('pedido_enviar_cliente', { numero: n });
  t.dono('cli_compra_recusar', { numero: n, motivo: 'Não quero comprar agora' });
  const o = t.adm('pedido_detalhe', { numero: n }).orcamentos[0];
  t.adm('pedido_definir', { numero: n, orcamento: o.id, condicao: 'Faturado', prazo_fat: 30, aprovar: true });
  assert.equal(t.adm('pedido_detalhe', { numero: n }).pedido.status, 'Aprovado');
  const L = t.dono('cli_compras'), c = L.compras.find(x => x.numero === n);
  assert.equal(c.situacao, 'Comprado pela Size');
  assert.equal(c.valor, 0);
  assert.equal(L.total_autorizado, 0);
});

test('#8 e #15: compra autorizada e cancelada fica no portal como "Cancelada", o cliente é avisado e o perdedor não recebe "desconsiderem a OC"', () => {
  const t = preparar();
  const a = t.novo('Tubo A'), b = t.novo('Tubo B');
  t.adm('pedido_enviar_cliente', { numero: a.n });
  t.adm('pedido_enviar_cliente', { numero: b.n });
  t.autorizar(a.n); t.autorizar(b.n);
  assert.equal(t.dono('cli_compras').total_autorizado, 4000);
  const n0 = t.G._enviados.length;
  t.adm('pedido_cancelar', { numero: a.n, motivo: 'Material comprado em outra obra' });
  const M = t.mails(n0);
  // fornecedor vencedor: desconsiderar a OC; o perdedor (já recebeu "seguimos com outra proposta") não recebe nada
  const venc = M.find(x => x.para === 'f0@x.com');
  assert.ok(venc && /desconsiderem a ordem de compra/.test(venc.html));
  assert.ok(!M.some(x => x.para === 'f1@x.com'), 'perdedor não recebe aviso de cancelamento');
  // cliente avisado por e-mail (só quem pode ver compras desta obra)
  const mc = M.find(x => /Compra cancelada/.test(x.assunto));
  assert.ok(mc, 'cliente recebe e-mail');
  assert.match(mc.para, /fin@dalpiaz\.com/);
  assert.doesNotMatch(mc.para, /engcli@|visit@/);
  // portal: continua na lista como Cancelada, fora do total autorizado
  const L = t.dono('cli_compras'), c = L.compras.find(x => x.numero === a.n);
  assert.ok(c, 'compra cancelada continua na lista');
  assert.equal(c.situacao, 'Cancelada');
  assert.equal(c.valor, 0);
  assert.equal(c.cancelada.valor, 2000);
  assert.equal(c.cancelada.motivo, 'Material comprado em outra obra');
  assert.equal(L.total_autorizado, 2000);
  assert.equal(t.dono('cli_compra', { numero: a.n }).situacao, 'Cancelada');
  // sino do cliente
  assert.ok(t.dono('notificacoes').itens.some(i => i.etapa === 'cli_compra' && /cancelada/i.test(i.texto)));
  // pedido ainda em cotação cancelado: quem orçou recebe "não é mais necessário enviar orçamento"
  const c2 = t.novo('Tubo C'), n1 = t.G._enviados.length;
  t.adm('pedido_cancelar', { numero: c2.n, motivo: 'não precisa' });
  const M2 = t.mails(n1).filter(x => /cancelado/.test(x.assunto));
  assert.equal(M2.length, 2);
  assert.ok(M2.every(x => /Não é mais necessário enviar orçamento/.test(x.html)));
  assert.ok(!t.mails(n1).some(x => /Compra cancelada/.test(x.assunto)), 'cliente não autorizou: não é avisado');
  assert.ok(!t.dono('cli_compras').compras.some(x => x.numero === c2.n));
});

test('#12: OC à vista autorizada pelo cliente diz que a entrega está liberada e leva o link do portal do fornecedor', () => {
  const t = preparar();
  const { n } = t.novo('Cimento', [{ tipo: 'avista', valor: '1900' }, { tipo: 'faturado', dias: 30, valor: '2000' }]);
  t.adm('pedido_enviar_cliente', { numero: n });
  const d = t.dono('cli_compra', { numero: n }), op = d.orcamentos[0].opcoes.find(x => x.tipo === 'avista');
  const n0 = t.G._enviados.length;
  t.dono('cli_compra_autorizar', { numero: n, nome: 'Dono Dalpiaz', orcamento: d.orcamentos[0].id, opcao: op.i });
  const m = t.mails(n0).find(x => /Ordem de compra/.test(x.assunto) || /Ordem de compra/.test(x.html || ''));
  assert.ok(m, 'OC enviada');
  assert.doesNotMatch(m.html, /antes da entrega/);
  assert.match(m.html, /entrega já está <b>liberada<\/b>/);
  assert.match(m.html, /Informar data de entrega e enviar a nota fiscal/);
});

test('#16: recebimento encerrado com falta aparece como "Recebido com falta"', () => {
  const t = preparar();
  const { n } = t.novo('Tubo');
  t.adm('pedido_enviar_cliente', { numero: n });
  t.autorizar(n);
  t.adm('pedido_receber', { numero: n, itens: { 1: 6 }, encerrar: true, obs: 'fornecedor sem estoque' });
  const c = t.dono('cli_compras').compras.find(x => x.numero === n);
  assert.equal(c.situacao, 'Recebido com falta');
  assert.equal(c.falta, true);
  const d = t.dono('cli_compra', { numero: n });
  assert.deepEqual(d.itens.map(i => [i.qtd, i.recebido]), [[10, 6], [4, 0]]);
  // recebimento completo continua "Recebido"
  const b = t.novo('Luva');
  t.adm('pedido_enviar_cliente', { numero: b.n });
  t.autorizar(b.n);
  t.adm('pedido_receber', { numero: b.n, itens: { 1: 10, 2: 4 } });
  assert.equal(t.dono('cli_compras').compras.find(x => x.numero === b.n).situacao, 'Recebido');
});

test('#11: cliente vê e baixa a nota fiscal e manda o comprovante de pagamento', () => {
  const t = preparar();
  const { n, links } = t.novo('Tubo');
  t.adm('pedido_enviar_cliente', { numero: n });
  let d = t.dono('cli_compra', { numero: n });
  assert.ok(!d.nf && !d.nf_numero, 'sem NF antes de autorizar');
  assert.match(t.dono.bruto('cli_compra_arquivo', { numero: n, id: 'nf' }).erro, /ainda não foi autorizada/);
  t.autorizar(n);
  assert.match(t.dono.bruto('cli_compra_arquivo', { numero: n, id: 'nf' }).erro, /ainda não chegou/);
  t.forn(links[0].url, 'forn_nf', { numero: n, nf_numero: '123', nf_data: '2026-12-02', arquivo: PDF });
  d = t.dono('cli_compra', { numero: n });
  assert.equal(d.nf, true);
  assert.equal(d.nf_numero, '123');
  assert.ok(t.dono('cli_compra_arquivo', { numero: n, id: 'nf' }).b64);
  assert.equal(d.comprovante, false);
  assert.match(t.dono.bruto('cli_compra_arquivo', { numero: n, id: 'comprovante' }).erro, /Nenhum comprovante/);
  // a rota cli_compra_comprovante fica em Main.gs: sem ela o portal não mostra o botão
  const temRota = t.G.rodar('!!ROTAS.cli_compra_comprovante');
  if (!temRota) {
    assert.equal(d.pode_comprovante, false);
    t.G.rodar("ROTAS.cli_compra_comprovante = { cli: 'compras', lock: true, fn: cliCompraComprovante_ }");
  }
  assert.equal(t.dono('cli_compra', { numero: n }).pode_comprovante, true);
  assert.match(t.dono.bruto('cli_compra_comprovante', { numero: n }).erro, /Escolha o arquivo/);
  assert.match(t.dono('cli_compra_comprovante', { numero: n, arquivo: PDF }).msg, /Comprovante enviado/);
  d = t.dono('cli_compra', { numero: n });
  assert.equal(d.comprovante, true);
  assert.ok(t.dono('cli_compra_arquivo', { numero: n, id: 'comprovante' }).b64);
  assert.ok(t.adm('pedido_detalhe', { numero: n }).arquivos.some(a => a.tipo === 'COMPROVANTE'));
  // compra ainda com o cliente: não aceita comprovante
  const b = t.novo('Luva');
  t.adm('pedido_enviar_cliente', { numero: b.n });
  assert.match(t.dono.bruto('cli_compra_comprovante', { numero: b.n, arquivo: PDF }).erro, /que você autorizou/);
});

test('#50 e #53: login só de Cronograma não vê, não baixa nem assina contratos; e-mail só para quem acompanha a obra', () => {
  const t = preparar();
  t.adm0('admin_obra_salvar', { id: t.A, nome: 'Loteamento Sul', endereco: 'Rua LS', ativa: true, quem_paga: 'Cliente' });
  const ext = (url, acao, d = {}) => { const r = t.G.chamar({ acao, t: url.split('t=')[1], ...d }); if (!r.ok) throw new Error(acao + ': ' + r.erro); return r.dados; };
  const e1 = t.adm('emp_salvar', { dados: { nome: 'Hidro Reparos', doc: '11444777000161', email: 'hidro@x.com', telefone: '51999990001' } }).codigo;
  const e2 = t.adm('emp_salvar', { dados: { nome: 'Redes do Sul', email: 'redes@x.com' } }).codigo;
  const id = t.adm('ctc_salvar', { titulo: 'Reparos rede', escopo: 'escopo', frente: 'Rede', prazo_txt: '30 dias', prazo_resposta: dia(5), itens: [{ descricao: 'Reparo', unidade: 'un', qtd: 35 }] }).id;
  const L = t.adm('ctc_convidar', { id, empreiteiros: [e1, e2] }).links;
  const u1 = L.find(l => l.nome === 'Hidro Reparos').url, u2 = L.find(l => l.nome === 'Redes do Sul').url;
  const i1 = ext(u1, 'emp_prop_dados').itens[0].id;
  ext(u1, 'emp_prop_enviar', { precos: { [i1]: '100' }, prazo_txt: '25 dias' });
  ext(u2, 'emp_prop_enviar', { precos: { [i1]: '120' }, prazo_txt: '20 dias' });
  t.adm('ctc_enviar_cliente', { id, recomendada: t.adm('ctc_detalhe', { id }).propostas[0].id });
  const C = t.dono('cli_contratacao', { id });
  t.dono('cli_ctc_aprovar', { id, proposta: C.propostas[0].id, nome: 'Dono da Silva', concordo: true });
  t.adm('ctc_aprovar', { id });
  const ct = t.adm('ctc_gerar_contrato', { id }).contrato;
  const { rt_id } = t.adm('contrato_rt_salvar', { id: ct, tipo: 'ART', descricao: 'Execução', numero: '123', profissional: 'Eng. X', registro: 'CREA 1', emissao: dia(-1) });
  t.adm('contrato_rt_arquivo', { id: ct, rt_id, arquivo: PDF });
  const n0 = t.G._enviados.length;
  const AS = t.adm('ass_criar', { tipo: 'contrato_emp', ref: ct, pdf: PDF, partes: [{ papel: 'Contratante', tipo: 'cliente', nome: 'Dalpiaz Ltda', email: 'contato@dalpiaz.com' },
    { papel: 'Contratado', tipo: 'empreiteiro', nome: 'Hidro Reparos', email: 'hidro@x.com' }, { papel: 'Administradora', tipo: 'size', nome: 'Size Engenharia' }] });
  const para = t.mails(n0).filter(m => /Documento para assinar/.test(m.assunto)).map(m => m.para).join(',');
  assert.match(para, /contato@dalpiaz\.com/);
  assert.match(para, /dono@dalpiaz\.com/);
  assert.doesNotMatch(para, /engcli@/);
  assert.doesNotMatch(para, /visit@/);
  // dono vê e tem a vez; visitante (só Cronograma) não
  assert.ok(t.dono('notificacoes').itens.some(i => i.etapa === 'cli_ass'));
  assert.ok(!t.visit('notificacoes').itens.some(i => i.etapa === 'cli_ass'));
  assert.equal(t.dono('cli_assinaturas').assinaturas.length, 1);
  assert.deepEqual(t.visit('cli_assinaturas').assinaturas, []);
  assert.equal(t.visit('cli_inicio').assinaturas, 0);
  assert.ok(!t.visit.bruto('cli_assinatura', { id: AS.id }).ok);
  assert.ok(!t.visit.bruto('cli_ass_pdf', { id: AS.id }).ok);
  const pa = t.dono('cli_assinatura', { id: AS.id });
  const vs = t.visit.bruto('cli_ass_assinar', { id: AS.id, nome: 'Visitante Qualquer', doc: '529.982.247-25', concordo: true, hash: pa.hash, ua: 'teste' });
  assert.ok(!vs.ok);
  assert.match(vs.erro, /não está liberado/);
  assert.ok(!t.visit.bruto('cli_ass_recusar', { id: AS.id, motivo: 'não concordo com isso' }).ok);
  assert.equal(t.adm('ass_detalhe', { id: AS.id }).assinatura.partes.find(p => p.tipo === 'cliente').status, 'aguardando');
});

test('#55: relatório de andamento só traz fotos do diário para quem tem a área Diário', () => {
  const t = preparar();
  const eng = t.interno('eng', 'Engenheiro');
  const cod = eng('exec_etapa_salvar', { contrato_id: '-', sem_contrato_motivo: 'Equipe própria da Size (teste)', nome: 'Pav', local: 'Rua', itens: [{ servico: 'Base', unidade: 'm2', qtd_prevista: 100, inicio: dia(-10), termino: dia(10) }] }).codigo;
  const it = eng('exec_dados').etapas.find(e => e.codigo === cod).itens[0];
  eng('exec_diario_salvar', { data: dia(-1), motivo: 'retro', lancamentos: [{ item_id: it.id, qtd: 10 }], enviar: true });
  eng('exec_foto', { data: dia(-1), etapa: cod, legenda: 'Foto do diário', foto: FOTO });
  eng('exec_cliente', { data: dia(-1), mostrar: true });
  const q = { de: dia(-7), ate: dia(0) };
  assert.deepEqual(t.dono('cli_rel_andamento', q).fotos.map(f => f.legenda), ['Foto do diário']);
  assert.deepEqual(t.visit('cli_rel_andamento', q).fotos, []);
});
