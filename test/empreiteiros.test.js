// Cadastro único de empreiteiros (funcionários e documentos com validade), concorrência de empreiteiros na obra
// (link → preço por item → cliente aprova no portal → OK da Size → contrato) e assinatura eletrônica (cliente → empreiteiro → Size).
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const PDF = { nome: 'doc.pdf', mime: 'application/pdf', b64: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64') };
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token;
  const adm0 = (acao, d = {}) => call(acao, { token: tk, ...d });
  const obra = adm0('admin_obra_criar', { contrato: { nome: 'c.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Marina', sigla: 'MA', endereco: 'Av. da Marina', quem_paga: 'Cliente' }).id;
  const adm = (acao, d = {}) => call(acao, { token: tk, obra, ...d });
  // pessoa do setor de empreiteiros: nível Gerir no cadastro e perfil Empreiteiros na obra
  const perfis = adm('admin_dados').perfis, pe = perfis.find(p => p.perfil === 'Empreiteiros');
  assert.ok(pe, 'perfil Empreiteiros criado');
  adm('admin_usuario_salvar', { usuario: { nome: 'Sara Setor', login: 'sara', ativo: true, empreiteiros: 'Gerir' }, senha: 'Obra#Teste26', acessos: [{ obra_id: obra, perfil: 'Empreiteiros', permissoes: pe.permissoes }] });
  const ss = call('login', { login: 'sara', senha: 'Obra#Teste26' });
  assert.equal(ss.usuario.empreiteiros, 'Gerir');
  const sara = (acao, d = {}) => call(acao, { token: ss.token, obra, ...d });
  const cli = adm('cli_salvar', { cliente: { nome: 'Marina Incorporadora', empresa: 'Marina', razao_social: 'Marina Incorporadora Ltda', cnpj: '11.222.333/0001-81', email: 'dono@marina.com', empreendimentos: [{ obra, modelo: 'gestao' }], cor: '#1D6F5F', slug: 'marina' } }).id;
  adm('cli_usuario_salvar', { cliente_id: cli, usuario: { nome: 'Paulo Dono', login: 'paulo' }, senha: 'Cliente#2026x' });
  const sc = call('login', { login: 'paulo', senha: 'Cliente#2026x' });
  const cliente = (acao, d = {}) => call(acao, { token: sc.token, obra, ...d });
  const ext = (url, acao, d = {}) => { const r = G.chamar({ acao, t: url.split('t=')[1], ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const pub = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  return { G, adm, sara, cliente, ext, pub, obra, call };
}

test('cadastro único: ficha, funcionários, documentos com validade e avisos de vencimento', () => {
  const t = preparar();
  const cod = t.sara('emp_salvar', { dados: { nome: 'Hidro Reparos', razao: 'Hidro Reparos Ltda', doc: '11444777000161', telefone: '51999990001', email: 'hidro@x.com', especialidades: 'Hidráulica, redes' } }).codigo;
  assert.throws(() => t.sara('emp_salvar', { dados: { nome: 'Outra', doc: '11.444.777/0001-61' } }), /mesmo CNPJ|com esse CNPJ/);
  assert.throws(() => t.sara('emp_func_salvar', { empreiteiro: cod, nome: 'João', cpf: '111.111.111-11' }), /CPF inválido/);
  t.sara('emp_func_salvar', { empreiteiro: cod, lista: [{ nome: 'João Silva', cpf: '529.982.247-25', funcao: 'Encanador' }, { nome: 'Pedro Souza', funcao: 'Servente' }] });
  let f = t.sara('emp_ficha', { codigo: cod });
  assert.equal(f.funcionarios.length, 2);
  assert.equal(f.situacao, 'pendente');
  assert.ok(f.faltam.some(x => x.tipo === 'PGR (gerenciamento de riscos)'));
  const joao = f.funcionarios.find(x => x.nome === 'João Silva').id;
  // documento de funcionário exige o funcionário
  assert.throws(() => t.sara('emp_doc_salvar', { empreiteiro: cod, tipo: 'ASO (atestado de saúde ocupacional)', validade: dia(200) }), /funcionário/);
  t.sara('emp_doc_salvar', { empreiteiro: cod, funcionario: joao, tipo: 'ASO (atestado de saúde ocupacional)', emissao: dia(-360), validade: dia(5), arquivo: PDF });
  t.sara('emp_doc_salvar', { empreiteiro: cod, tipo: 'PCMSO', emissao: dia(-400), validade: dia(-2) });
  f = t.sara('emp_ficha', { codigo: cod });
  assert.equal(f.vencidos, 1); assert.equal(f.vencendo, 1); assert.equal(f.situacao, 'vencido');
  const n = t.sara('notificacoes').itens;
  assert.ok(n.some(i => i.etapa === 'emp_vencido' && /PCMSO/.test(i.texto)));
  assert.ok(n.some(i => i.etapa === 'emp_vence' && /ASO/.test(i.texto) && /João/.test(i.texto)));
  // documento novo do mesmo tipo substitui o antigo (que fica no histórico)
  t.sara('emp_doc_salvar', { empreiteiro: cod, tipo: 'PCMSO', emissao: dia(0), validade: dia(365) });
  f = t.sara('emp_ficha', { codigo: cod });
  assert.equal(f.documentos.filter(d => d.tipo === 'PCMSO').length, 2);
  assert.equal(f.documentos.filter(d => d.tipo === 'PCMSO' && !d.substituido)[0].situacao, 'ok');
  assert.equal(f.vencidos, 0);
  // quem não tem o nível não vê o cadastro
  assert.throws(() => t.cliente('emp_lista'), /Acesso de cliente/);
  // lista do setor com a fila de vencimentos
  const L = t.sara('emp_lista');
  assert.equal(L.empreiteiros[0].nome, 'Hidro Reparos');
  assert.ok(L.fila.some(x => /ASO/.test(x.tipo)));
});

test('concorrência: empreiteiros pelo link, cliente aprova no portal, Size dá o OK e gera o contrato; assinatura cliente → empreiteiro → Size', () => {
  const t = preparar();
  const e1 = t.sara('emp_salvar', { dados: { nome: 'Hidro Reparos', doc: '11444777000161', email: 'hidro@x.com', telefone: '51999990001' } }).codigo;
  const e2 = t.sara('emp_salvar', { dados: { nome: 'Redes do Sul', email: 'redes@x.com' } }).codigo;
  const id = t.sara('ctc_salvar', { titulo: 'Execução de reparos na rede local', escopo: 'Reparos de tubos com escavação e reaterro', frente: 'Rede de água', prazo_txt: '30 dias', prazo_resposta: dia(5),
    itens: [{ descricao: 'Reparo de tubo DN 50', unidade: 'un', qtd: 35 }, { descricao: 'Limpeza de canteiro', unidade: 'vb', qtd: 1, tipo: 'indireto' }] }).id;
  const r = t.sara('ctc_convidar', { id, empreiteiros: [e1, e2] });
  assert.equal(r.links.length, 2);
  assert.ok(r.links.every(l => /empreiteiro\.html\?t=/.test(l.url)));
  assert.ok(t.G._enviados.some(m => m.para === 'hidro@x.com' && /Pedido de proposta/.test(m.assunto)));
  const u1 = r.links.find(l => l.nome === 'Hidro Reparos').url, u2 = r.links.find(l => l.nome === 'Redes do Sul').url;
  let D = t.ext(u1, 'emp_prop_dados');
  assert.equal(D.fase, 'aberta'); assert.equal(D.itens.length, 2);
  const [i1, i2] = D.itens.map(i => i.id);
  assert.throws(() => t.ext(u1, 'emp_prop_enviar', { precos: { [i1]: '650' }, prazo_txt: '25 dias' }), /Falta o preço/);
  t.ext(u1, 'emp_prop_enviar', { precos: { [i1]: '650,00', [i2]: '2.250,00' }, prazo_txt: '25 dias', pagamento_txt: 'Medição quinzenal' });
  t.ext(u2, 'emp_prop_enviar', { precos: { [i1]: '700', [i2]: '1500' }, prazo_txt: '20 dias' });
  // pacote travado depois da primeira proposta
  assert.throws(() => t.sara('ctc_salvar', { id, titulo: 'Execução de reparos na rede local', itens: [{ descricao: 'Reparo de tubo DN 50', unidade: 'un', qtd: 40 }] }), /já há proposta|Já há proposta/i);
  let d = t.sara('ctc_detalhe', { id });
  assert.deepEqual(d.propostas.map(p => p.total), [25000, 26000]);
  assert.ok(t.sara('notificacoes').itens.some(i => i.etapa === 'ctc_proposta'));
  // obra paga pelo cliente: a Size não aprova sozinha
  assert.throws(() => t.sara('ctc_aprovar', { id, proposta: d.propostas[0].id }), /para ele aprovar primeiro/);
  t.sara('ctc_enviar_cliente', { id, recomendada: d.propostas[0].id, nota: 'Recomendo a Hidro: menor preço.' });
  assert.equal(t.ext(u1, 'emp_prop_dados').fase, 'analise');
  assert.throws(() => t.ext(u1, 'emp_prop_enviar', { precos: { [i1]: '600', [i2]: '2000' }, prazo_txt: '25 dias' }), /fechada/);
  // portal
  assert.ok(t.cliente('notificacoes').itens.some(i => i.etapa === 'cli_ctc'));
  assert.equal(t.cliente('cli_inicio', { obra: t.obra }).contratacoes, 1);
  const C = t.cliente('cli_contratacao', { id });
  assert.equal(C.propostas.length, 2); assert.ok(C.propostas[0].recomendada); assert.ok(C.pode_decidir);
  t.cliente('cli_ctc_aprovar', { id, proposta: C.propostas[0].id, nome: 'Paulo Dono da Silva', concordo: true });
  assert.ok(t.sara('notificacoes').itens.some(i => i.etapa === 'ctc_cliente' && /aprovou/.test(i.texto)));
  assert.throws(() => t.sara('ctc_aprovar', { id, proposta: C.propostas[1].id }), /aprovou outra/);
  t.sara('ctc_aprovar', { id });
  assert.equal(t.ext(u1, 'emp_prop_dados').fase, 'escolhida');
  assert.equal(t.ext(u2, 'emp_prop_dados').fase, 'nao_escolhida');
  const ct = t.sara('ctc_gerar_contrato', { id }).contrato;
  const det = t.adm('contrato_detalhe', { id: ct });
  assert.equal(det.status, 'Rascunho');
  assert.equal(det.itens.length, 2); assert.equal(det.resumo.contratado, 25000);
  assert.equal(det.contratante_nome, 'Marina Incorporadora Ltda');
  assert.equal(det.emp.nome, 'Hidro Reparos');
  // o empreiteiro entrou na obra ligado ao cadastro único
  assert.ok(t.sara('emp_ficha', { codigo: e1 }).obras.some(o => o.id === t.obra));

  // assinatura: sem ART o contrato não vai para assinatura
  const partes = [{ papel: 'Contratante', tipo: 'cliente', nome: 'Marina Incorporadora Ltda', email: 'dono@marina.com' },
    { papel: 'Contratado', tipo: 'empreiteiro', nome: 'Hidro Reparos', email: 'hidro@x.com', telefone: '51999990001' },
    { papel: 'Administradora', tipo: 'size', nome: 'Size Engenharia Ambiental' }];
  assert.throws(() => t.sara('ass_criar', { tipo: 'contrato_emp', ref: ct, pdf: PDF, partes }), /bloqueado para assinatura/);
  const { rt_id } = t.adm('contrato_rt_salvar', { id: ct, tipo: 'ART', descricao: 'Execução', numero: '123', profissional: 'Eng. X', registro: 'CREA 1', emissao: dia(-1) });
  t.adm('contrato_rt_arquivo', { id: ct, rt_id, arquivo: PDF });
  assert.throws(() => t.sara('ass_criar', { tipo: 'contrato_emp', ref: ct, pdf: { b64: Buffer.from('oi').toString('base64') }, partes }), /não é um PDF/);
  const A = t.sara('ass_criar', { tipo: 'contrato_emp', ref: ct, pdf: PDF, partes });
  assert.equal(A.links.length, 0, 'empreiteiro ainda não é a vez (cliente primeiro)');
  let a = t.sara('ass_detalhe', { id: A.id }).assinatura;
  assert.equal(a.hash.length, 64);
  assert.equal(a.partes.find(p => p.tipo === 'cliente').canal, 'portal');
  assert.ok(t.G._enviados.some(m => /Documento para assinar/.test(m.assunto) && /dono@marina/.test(m.para)));
  // Size não pode assinar antes do cliente e do empreiteiro
  assert.throws(() => t.sara('ass_assinar', { id: A.id, parte: 'P3', nome: 'Renan Size Teste', doc: '529.982.247-25', concordo: true }), /Ainda não é a sua vez/);
  // cliente assina no portal
  assert.ok(t.cliente('notificacoes').itens.some(i => i.etapa === 'cli_ass'));
  const pa = t.cliente('cli_assinatura', { id: A.id });
  assert.ok(pa.minha_vez);
  assert.throws(() => t.cliente('cli_ass_assinar', { id: A.id, nome: 'Paulo Dono', doc: '123', concordo: true }), /CPF/);
  t.cliente('cli_ass_assinar', { id: A.id, nome: 'Paulo Dono da Silva', doc: '529.982.247-25', concordo: true, hash: pa.hash, ua: 'teste' });
  // agora o link do empreiteiro
  const lk = t.sara('ass_detalhe', { id: A.id }).assinatura.links;
  assert.equal(lk.length, 1);
  assert.ok(t.G._enviados.some(m => m.para === 'hidro@x.com' && /Documento para assinar/.test(m.assunto)));
  const ed = t.ext(lk[0].url, 'ass_ext_dados');
  assert.ok(ed.eu.vez);
  assert.ok(t.ext(lk[0].url, 'ass_ext_pdf').b64);
  t.ext(lk[0].url, 'ass_ext_assinar', { nome: 'Carlos Hidro Reparos', doc: '529.982.247-25', concordo: true });
  assert.throws(() => t.ext(lk[0].url, 'ass_ext_assinar', { nome: 'Carlos Hidro Reparos', doc: '529.982.247-25', concordo: true }), /já assinou/);
  // vez da Size
  assert.ok(t.sara('notificacoes').itens.some(i => i.etapa === 'ass_size'));
  const fim = t.sara('ass_assinar', { id: A.id, parte: 'P3', nome: 'Sara Setor Size', doc: '529.982.247-25', concordo: true });
  assert.ok(fim.concluido);
  const det2 = t.adm('contrato_detalhe', { id: ct });
  assert.equal(det2.status, 'Vigente', 'com as três assinaturas o contrato vira vigente sozinho');
  assert.ok(det2.tem_pdf);
  // verificação pública
  const v = t.pub('ass_verificar', { v: a.codigo });
  assert.equal(v.status, 'Assinado');
  assert.equal(v.partes.length, 3);
  assert.ok(v.partes.every(p => p.assinado_em));
  assert.ok(v.partes[0].doc.startsWith('***'), 'CPF mascarado na verificação');
  // PDF final montado no app
  t.sara('ass_final', { id: A.id, pdf: { nome: 'assinado.pdf', b64: Buffer.concat([Buffer.from(PDF.b64, 'base64'), Buffer.from('\n% página de assinaturas')]).toString('base64') } });   // original + página de assinaturas
  a = t.sara('ass_detalhe', { id: A.id }).assinatura;
  assert.ok(a.final);
  assert.equal(t.cliente('cli_contratacao', { id }).assinatura.status, 'Assinado');
  // relatório do empreiteiro
  const R = t.sara('emp_relatorio', { codigo: e1 });
  assert.equal(R.obras.length, 1);
  assert.equal(R.obras[0].totais.contratado, 25000);
  assert.equal(R.obras[0].obra.quem_paga, 'Cliente');
});

test('obra paga pela Size: aprovação só interna; empreiteiro recusa pelo link', () => {
  const t = preparar();
  t.adm('admin_obra_salvar', { id: t.obra, nome: 'Marina', endereco: 'Av. da Marina', ativa: true, quem_paga: 'Size' });
  const e1 = t.sara('emp_salvar', { dados: { nome: 'Hidro Reparos' } }).codigo, e2 = t.sara('emp_salvar', { dados: { nome: 'Redes do Sul' } }).codigo;
  const id = t.sara('ctc_salvar', { titulo: 'Limpeza de canteiro', itens: [{ descricao: 'Limpeza mensal', unidade: 'mês', qtd: 3, tipo: 'indireto' }] }).id;
  const L = t.sara('ctc_convidar', { id, empreiteiros: [e1, e2] }).links;
  assert.throws(() => t.sara('ctc_enviar_cliente', { id }), /quem paga é a Size/);
  const i1 = t.ext(L[0].url, 'emp_prop_dados').itens[0].id;
  t.ext(L[0].url, 'emp_prop_enviar', { precos: { [i1]: '3000' }, prazo_txt: '3 meses' });
  t.ext(L[1].url, 'emp_prop_recusar', { motivo: 'Sem equipe disponível' });
  const d = t.sara('ctc_detalhe', { id });
  assert.equal(d.propostas.find(p => p.empreiteiro_nome === 'Redes do Sul').status, 'Desistiu');
  t.sara('ctc_aprovar', { id, proposta: d.propostas[0].id });
  const ct = t.sara('ctc_gerar_contrato', { id }).contrato;
  assert.equal(t.adm('contrato_detalhe', { id: ct }).resumo.contratado, 9000);
});

test('técnico de segurança da obra: só a documentação dos empreiteiros da obra dele, sem contratos nem valores', () => {
  const t = preparar();
  const perfis = t.adm('admin_dados').perfis, ps = perfis.find(p => p.perfil === 'Segurança do trabalho');
  assert.ok(ps, 'perfil Segurança do trabalho criado');
  assert.equal(ps.permissoes, 'emp_docs');
  t.adm('admin_usuario_salvar', { usuario: { nome: 'Tiago Técnico', login: 'tiago', ativo: true }, senha: 'Obra#Teste26', acessos: [{ obra_id: t.obra, perfil: 'Segurança do trabalho', permissoes: ps.permissoes }] });
  const st = t.call('login', { login: 'tiago', senha: 'Obra#Teste26' });
  const tec = (acao, d = {}) => t.call(acao, { token: st.token, obra: t.obra, ...d });
  const naObra = t.sara('emp_salvar', { dados: { nome: 'Hidro Reparos', doc: '11444777000161' } }).codigo;
  const fora = t.sara('emp_salvar', { dados: { nome: 'Outra Obra Ltda' } }).codigo;
  t.sara('emp_ligar_obra', { empreiteiro: naObra });
  // vê só quem está na obra, sem dados bancários
  let L = tec('seg_lista').empreiteiros;
  assert.deepEqual(L.map(e => e.codigo), [naObra]);
  assert.equal(L[0].pix, undefined);
  // cadastra funcionário e guarda documento só dos empreiteiros desta obra
  tec('seg_func_salvar', { empreiteiro: naObra, nome: 'João Silva', cpf: '529.982.247-25', funcao: 'Encanador' });
  assert.throws(() => tec('seg_func_salvar', { empreiteiro: fora, nome: 'Fulano' }), /não está nesta obra/);
  const joao = tec('seg_lista').empreiteiros[0].funcionarios[0].id;
  const doc = tec('seg_doc_salvar', { empreiteiro: naObra, funcionario: joao, tipo: 'ASO (atestado de saúde ocupacional)', emissao: dia(-360), validade: dia(5), arquivo: PDF }).id;
  assert.ok(tec('seg_doc_ver', { id: doc }).b64);
  L = tec('seg_lista').empreiteiros;
  assert.equal(L[0].vencendo, 1);
  // não entra no cadastro geral, relatório, contratos nem contratações
  assert.throws(() => tec('emp_lista'), /acesso/);
  assert.throws(() => tec('emp_relatorio', { codigo: naObra }), /acesso/);
  assert.throws(() => tec('contrato_detalhe', { id: 'CT-001' }), /permiss/);
  assert.throws(() => tec('ctc_listar'), /permiss/);
  // avisos: só os empreiteiros da obra dele, abrindo a página de documentação
  const n = tec('notificacoes').itens.filter(i => /^emp_/.test(i.etapa));
  assert.ok(n.length >= 1);
  assert.ok(n.every(i => i.obra === t.obra && /^#\/seg/.test(i.rota)));
  // quem não tem o perfil não usa as rotas
  assert.throws(() => t.cliente('seg_lista'), /./);
});
