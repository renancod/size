/**
 * EMPREITEIROS · cadastro único da empresa (vale para todas as obras).
 *
 * Regras combinadas:
 *  - o empreiteiro não tem acesso ao sistema: a Size cadastra, controla e manda links (proposta e assinatura);
 *  - ficha com os dados da empresa, os funcionários e os documentos (da empresa e de cada funcionário) com validade;
 *  - documento vencido ou faltando não bloqueia nada: aparece em vermelho e gera aviso (sino e celular) para quem cuida do setor;
 *  - acesso pelo cadastro do usuário (Usuarios.empreiteiros = Ver | Gerir), como a Topografia; o administrador é Gerir;
 *  - na obra, o empreiteiro continua sendo uma linha da aba Equipes (frentes, diário, contratos e medições usam ela),
 *    ligada ao cadastro único pela coluna emp_central (e pela aba central EmpObras).
 */
const EMP_NIVEIS = ['Ver', 'Gerir'];
const EMP_AVISO_DIAS = 15;
/* documentos padrão: esc = empresa (E) ou funcionário (F); meses = validade sugerida (0 = não vence); obr = obrigatório para trabalhar na obra */
const EMP_DOC_TIPOS_ = [
  { tipo: 'Contrato social / CCMEI', esc: 'E', meses: 0, obr: true },
  { tipo: 'Cartão CNPJ', esc: 'E', meses: 0, obr: true },
  { tipo: 'CND federal (Receita e PGFN)', esc: 'E', meses: 6, obr: false },
  { tipo: 'CRF do FGTS', esc: 'E', meses: 1, obr: false },
  { tipo: 'CND trabalhista (CNDT)', esc: 'E', meses: 6, obr: false },
  { tipo: 'PGR (gerenciamento de riscos)', esc: 'E', meses: 24, obr: true },
  { tipo: 'PCMSO', esc: 'E', meses: 12, obr: true },
  { tipo: 'Seguro de vida em grupo', esc: 'E', meses: 12, obr: false },
  { tipo: 'ASO (atestado de saúde ocupacional)', esc: 'F', meses: 12, obr: true },
  { tipo: 'Ficha de entrega de EPI', esc: 'F', meses: 12, obr: true },
  { tipo: 'Integração / NR-18', esc: 'F', meses: 12, obr: true },
  { tipo: 'Registro (CTPS ou contrato)', esc: 'F', meses: 0, obr: false },
  { tipo: 'NR-35 (trabalho em altura)', esc: 'F', meses: 24, obr: false },
  { tipo: 'NR-33 (espaço confinado)', esc: 'F', meses: 12, obr: false },
  { tipo: 'NR-10 (eletricidade)', esc: 'F', meses: 24, obr: false },
  { tipo: 'NR-12 (máquinas e equipamentos)', esc: 'F', meses: 0, obr: false },
  { tipo: 'NR-11 (operação de equipamentos)', esc: 'F', meses: 0, obr: false },
  { tipo: 'Outro', esc: '*', meses: 0, obr: false }
];

function nivelEmp_(u) {
  if (sim_(u.admin)) return 'Gerir';
  return EMP_NIVEIS.find(n => norm_(n) === norm_(u.empreiteiros)) || '';
}
function exigirEmp_(ctx, nivel) {
  const n = nivelEmp_(ctx.u);
  if (!n || (nivel === 'Gerir' && n !== 'Gerir')) throw new Error(nivel === 'Gerir' ? 'Só quem gerencia o cadastro de empreiteiros pode fazer isso.' : 'Você não tem acesso ao cadastro de empreiteiros.');
}
/* rotas da obra que o setor de empreiteiros também usa: vale a permissão da obra OU o nível Gerir do cadastro */
function exigirObraOuEmp_(ctx, perms) {
  if (pode_(ctx, perms) || nivelEmp_(ctx.u) === 'Gerir') return;
  throw new Error('Você não tem permissão para isso nesta obra (' + [].concat(perms).map(x => PERMISSOES[x] || x).join(' / ') + ').');
}

const empAchar_ = cod => { const e = central_('Empreiteiros').all().find(x => String(x.codigo) === String(cod)); if (!e) throw new Error('Empreiteiro não encontrado.'); return e; };
const empNome_ = e => String(e.nome || e.razao || e.codigo);
const empDig_ = v => String(v || '').replace(/\D/g, '');
function empCpfOk_(v) {
  const d = empDig_(v);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = s * 10 % 11; return r === 10 ? 0 : r; };
  return dv(9) === +d[9] && dv(10) === +d[10];
}
const empCpfFmt_ = v => { const d = empDig_(v); return d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : String(v || '').trim(); };
/* situação de um documento: ok | vence (até 15 dias) | vencido | sem_validade */
function empDocSit_(d) {
  const v = ymd_(d.validade);
  if (!v) return 'ok';
  const h = hojeYmd_();
  if (v < h) return 'vencido';
  return v <= addDias_(h, EMP_AVISO_DIAS) ? 'vence' : 'ok';
}
const EMP_SIT_PESO_ = { ok: 0, vence: 1, pendente: 2, vencido: 3 };
const empPior_ = l => l.reduce((a, b) => EMP_SIT_PESO_[b] > EMP_SIT_PESO_[a] ? b : a, 'ok');

/* documentos atuais (sem os substituídos) e a situação de cada empreiteiro: o que falta, o que vence, o que venceu */
function empQuadro_(cod, funcs, docs) {
  const atuais = docs.filter(d => String(d.empreiteiro) === String(cod) && !sim_(d.substituido));
  const fs = funcs.filter(f => String(f.empreiteiro) === String(cod) && !/^n/i.test(String(f.ativo)));
  const tem = (func, tipo) => atuais.some(d => String(d.funcionario || '') === String(func || '') && d.tipo === tipo);
  const faltam = [];
  EMP_DOC_TIPOS_.filter(t => t.obr && t.esc === 'E').forEach(t => { if (!tem('', t.tipo)) faltam.push({ funcionario: '', nome: 'Empresa', tipo: t.tipo }); });
  fs.forEach(f => EMP_DOC_TIPOS_.filter(t => t.obr && t.esc === 'F').forEach(t => { if (!tem(f.id, t.tipo)) faltam.push({ funcionario: String(f.id), nome: f.nome, tipo: t.tipo }); }));
  const sits = atuais.map(empDocSit_);
  const n = k => sits.filter(s => s === k).length;
  const situacao = empPior_(sits.concat(faltam.length ? ['pendente'] : []));
  return { atuais: atuais, funcionarios: fs, faltam: faltam, vencidos: n('vencido'), vencendo: n('vence'), em_dia: n('ok'), situacao: situacao };
}
const EMP_SIT_TXT_ = { ok: 'Em dia', vence: 'Vencendo', pendente: 'Falta documento', vencido: 'Documento vencido' };

function empPub_(e) {
  return {
    codigo: String(e.codigo), nome: String(e.nome || ''), razao: String(e.razao || ''), doc: String(e.doc || ''), responsavel: String(e.responsavel || ''), telefone: String(e.telefone || ''),
    email: String(e.email || ''), endereco: String(e.endereco || ''), cidade: String(e.cidade || ''), especialidades: String(e.especialidades || ''), pix: String(e.pix || ''), banco: String(e.banco || ''),
    obs: String(e.obs || ''), nota: String(e.nota || ''), ativo: !/^n/i.test(String(e.ativo)), atualizado_em: fmtVal_(e.atualizado_em), atualizado_por: String(e.atualizado_por || '')
  };
}
function empDocPub_(d, funcs) {
  const f = d.funcionario ? funcs.find(x => String(x.id) === String(d.funcionario)) : null;
  return { id: String(d.id), funcionario: String(d.funcionario || ''), funcionario_nome: f ? f.nome : '', tipo: d.tipo, descricao: String(d.descricao || ''), emissao: ymd_(d.emissao), validade: ymd_(d.validade),
    arquivo: !!d.arquivo_id, arquivo_nome: String(d.arquivo_nome || ''), substituido: sim_(d.substituido), situacao: empDocSit_(d), criado_em: fmtVal_(d.criado_em), criado_por: String(d.criado_por || '') };
}

/* ---------- lista (painel do setor) ---------- */
function empLista_(q, ctx) {
  const E = central_('Empreiteiros').all(), F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all(), O = central_('EmpObras').all();
  const obras = {};
  central_('Obras').all().forEach(o => { obras[String(o.id)] = o; });
  const lista = E.map(e => {
    const qd = empQuadro_(e.codigo, F, D);
    const ob = O.filter(x => String(x.empreiteiro) === String(e.codigo) && obras[String(x.obra_id)]).map(x => ({ id: String(x.obra_id), nome: obras[String(x.obra_id)].nome, sigla: obras[String(x.obra_id)].sigla }));
    return Object.assign(empPub_(e), { funcionarios: qd.funcionarios.length, faltam: qd.faltam.length, vencidos: qd.vencidos, vencendo: qd.vencendo, situacao: qd.situacao, obras: ob });
  }).sort((a, b) => (b.ativo - a.ativo) || a.nome.localeCompare(b.nome));
  // documentos que vencem nos próximos 30 dias ou já venceram (fila de trabalho do setor)
  const nomes = {}, fn = {};
  E.forEach(e => { nomes[String(e.codigo)] = empNome_(e); });
  F.forEach(f => { fn[String(f.id)] = f.nome; });
  const lim = addDias_(hojeYmd_(), 30);
  const fila = D.filter(d => !sim_(d.substituido) && ymd_(d.validade) && ymd_(d.validade) <= lim && nomes[String(d.empreiteiro)])
    .map(d => ({ id: String(d.id), empreiteiro: String(d.empreiteiro), empreiteiro_nome: nomes[String(d.empreiteiro)], funcionario_nome: d.funcionario ? fn[String(d.funcionario)] || '' : '', tipo: d.tipo, validade: ymd_(d.validade), situacao: empDocSit_(d) }))
    .sort((a, b) => a.validade.localeCompare(b.validade));
  return { empreiteiros: lista, fila: fila, tipos: EMP_DOC_TIPOS_, nivel: nivelEmp_(ctx.u), aviso_dias: EMP_AVISO_DIAS };
}

/* ---------- ficha ---------- */
function empFicha_(q, ctx) {
  const e = empAchar_(q.codigo), F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all();
  const qd = empQuadro_(e.codigo, F, D), funcs = F.filter(f => String(f.empreiteiro) === String(e.codigo));
  const obras = {};
  central_('Obras').all().forEach(o => { obras[String(o.id)] = o; });
  const docs = D.filter(d => String(d.empreiteiro) === String(e.codigo));
  return Object.assign(empPub_(e), {
    situacao: qd.situacao, faltam: qd.faltam, vencidos: qd.vencidos, vencendo: qd.vencendo,
    funcionarios: funcs.map(f => {
      const meus = qd.atuais.filter(d => String(d.funcionario) === String(f.id));
      return { id: String(f.id), nome: f.nome, cpf: String(f.cpf || ''), funcao: String(f.funcao || ''), telefone: String(f.telefone || ''), admissao: ymd_(f.admissao), ativo: !/^n/i.test(String(f.ativo)),
        situacao: !/^n/i.test(String(f.ativo)) ? empPior_(meus.map(empDocSit_).concat(qd.faltam.some(x => x.funcionario === String(f.id)) ? ['pendente'] : [])) : 'ok', docs: meus.length };
    }).sort((a, b) => (b.ativo - a.ativo) || a.nome.localeCompare(b.nome)),
    documentos: docs.map(d => empDocPub_(d, funcs)).sort((a, b) => (a.substituido - b.substituido) || (a.funcionario_nome || '').localeCompare(b.funcionario_nome || '') || a.tipo.localeCompare(b.tipo)),
    obras: central_('EmpObras').all().filter(x => String(x.empreiteiro) === String(e.codigo) && obras[String(x.obra_id)]).map(x => ({ id: String(x.obra_id), nome: obras[String(x.obra_id)].nome, sigla: obras[String(x.obra_id)].sigla, equipe: String(x.equipe), ativa: sim_(obras[String(x.obra_id)].ativa) })),
    tipos: EMP_DOC_TIPOS_, nivel: nivelEmp_(ctx.u), aviso_dias: EMP_AVISO_DIAS
  });
}

/* ---------- gravação ---------- */
function empSalvar_(q, ctx) {
  const T = central_('Empreiteiros'), d = q.dados || q;
  let e = d.codigo ? empAchar_(d.codigo) : null;
  const nome = String(d.nome || '').trim();
  if (!nome) throw new Error('Informe o nome do empreiteiro (como vocês chamam a empresa).');
  const doc = String(d.doc || '').trim();
  if (doc) {
    const dg = empDig_(doc);
    if (dg.length === 11 && !empCpfOk_(dg)) throw new Error('CPF inválido.');
    if (dg.length === 14) cliCnpj_(doc);   // confere os dígitos (erro com a mensagem certa)
    if (dg.length !== 11 && dg.length !== 14) throw new Error('CNPJ (14 dígitos) ou CPF (11 dígitos) inválido.');
    if (T.all().some(x => x !== e && empDig_(x.doc) === dg)) throw new Error('Já existe um empreiteiro com esse CNPJ/CPF.');
  }
  if (T.all().some(x => x !== e && norm_(x.nome) === norm_(nome))) throw new Error('Já existe um empreiteiro com esse nome.');
  const email = String(d.email || '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
  const novo = !e;
  if (novo) e = { codigo: T.proxCodigo('codigo', 'EMP-', 3), criado_em: new Date(), criado_por: ctx.u.nome, ativo: 'Sim' };
  e.nome = nome.slice(0, 120);
  const L = { razao: 160, responsavel: 120, telefone: 40, endereco: 250, cidade: 80, especialidades: 250, pix: 120, banco: 200, obs: 1500, nota: 600 };
  Object.keys(L).forEach(k => { if (d[k] !== undefined) e[k] = String(d[k] || '').trim().slice(0, L[k]); });
  e.email = email;
  if (doc) { const dg = empDig_(doc); e.doc = dg.length === 11 ? empCpfFmt_(dg) : (cliCnpj_(doc) || doc); } else e.doc = '';
  if (d.ativo !== undefined) e.ativo = d.ativo === false || /^n/i.test(String(d.ativo)) ? 'Não' : 'Sim';
  e.atualizado_em = new Date(); e.atualizado_por = ctx.u.nome;
  if (novo) T.insert(e); else T.update(e);
  // a ficha da obra (aba Equipes) acompanha os dados da empresa
  if (!novo) empPropagar_(e);
  log_(ctx, novo ? 'emp_criar' : 'emp_editar', e.codigo + ' ' + e.nome);
  return { msg: novo ? 'Empreiteiro cadastrado. Agora inclua os funcionários e os documentos.' : 'Cadastro salvo.', codigo: e.codigo };
}
/* copia os dados da empresa para a aba Equipes de cada obra em que ele está (é de lá que saem o contrato e a medição) */
function empPropagar_(e) {
  central_('EmpObras').all().filter(x => String(x.empreiteiro) === String(e.codigo)).forEach(x => {
    try {
      const o = central_('Obras').all().find(y => String(y.id) === String(x.obra_id));
      if (!o || !o.planilha_id) return;
      const T = tabela_(SpreadsheetApp.openById(o.planilha_id), 'Equipes', SCHEMA_OBRA.Equipes), q = T.all().find(y => String(y.codigo) === String(x.equipe));
      if (!q) return;
      Object.assign(q, empParaEquipe_(e));
      T.update(q);
    } catch (err) { /* obra com problema não impede salvar o cadastro */ }
  });
}
const empParaEquipe_ = e => ({ empresa: String(e.razao || e.nome).slice(0, 120), responsavel: String(e.responsavel || '').slice(0, 120), telefone: String(e.telefone || '').slice(0, 120),
  email: String(e.email || '').slice(0, 120), documento: String(e.doc || '').slice(0, 120), endereco: String(e.endereco || '').slice(0, 250), emp_central: String(e.codigo) });

function empFuncSalvar_(q, ctx) {
  const e = empAchar_(q.empreiteiro), T = central_('EmpFuncionarios');
  // vários de uma vez (lista colada: um por linha, "nome; CPF; função")
  const lista = Array.isArray(q.lista) ? q.lista : [q];
  let n = 0;
  lista.forEach(d => {
    const nome = String(d.nome || '').trim();
    if (!nome) { if (lista.length === 1) throw new Error('Informe o nome do funcionário.'); return; }
    const cpf = String(d.cpf || '').trim();
    if (cpf && !empCpfOk_(cpf)) throw new Error('CPF inválido: ' + nome + '.');
    let f = d.id ? T.all().find(x => String(x.id) === String(d.id) && String(x.empreiteiro) === String(e.codigo)) : null;
    if (d.id && !f) throw new Error('Funcionário não encontrado.');
    if (cpf && T.all().some(x => x !== f && String(x.empreiteiro) === String(e.codigo) && empDig_(x.cpf) === empDig_(cpf))) throw new Error('Já existe um funcionário com o CPF ' + empCpfFmt_(cpf) + '.');
    const novo = !f;
    if (novo) f = { id: 'FU-' + Utilities.getUuid().slice(0, 8), empreiteiro: e.codigo, criado_em: new Date(), criado_por: ctx.u.nome, ativo: 'Sim' };
    f.nome = nome.slice(0, 120); f.cpf = cpf ? empCpfFmt_(cpf) : ''; f.funcao = String(d.funcao || '').trim().slice(0, 80); f.telefone = String(d.telefone || '').trim().slice(0, 40);
    f.admissao = dataDe_(d.admissao) || '';
    if (d.ativo !== undefined) f.ativo = d.ativo === false ? 'Não' : 'Sim';
    if (novo) T.insert(f); else T.update(f);
    n++;
  });
  log_(ctx, 'emp_funcionario', e.codigo + ' · ' + n);
  return { msg: n === 1 ? 'Funcionário salvo.' : n + ' funcionários salvos.' };
}

function empPasta_(e) {
  return subpasta_(subpasta_(raizPasta_(), 'Empreiteiros'), nomeArq_(e.codigo + ' · ' + empNome_(e)));
}
function empDocSalvar_(q, ctx) {
  const e = empAchar_(q.empreiteiro), T = central_('EmpDocumentos');
  const tipo = String(q.tipo || '').trim(), def = EMP_DOC_TIPOS_.find(t => t.tipo === tipo);
  if (!def) throw new Error('Escolha o tipo de documento.');
  const desc = String(q.descricao || '').trim();
  if (tipo === 'Outro' && desc.length < 3) throw new Error('Diga que documento é (campo descrição).');
  let func = String(q.funcionario || '');
  if (def.esc === 'F' && !func) throw new Error('Este documento é de um funcionário: escolha quem.');
  if (def.esc === 'E') func = '';
  if (func && !central_('EmpFuncionarios').all().some(f => String(f.id) === func && String(f.empreiteiro) === String(e.codigo))) throw new Error('Funcionário não encontrado.');
  const val = q.validade ? dataDe_(q.validade) : '', em = q.emissao ? dataDe_(q.emissao) : '';
  if (val && em && ymd_(val) < ymd_(em)) throw new Error('A validade está antes da emissão.');
  const d = { id: 'DOC-' + Utilities.getUuid().slice(0, 8), empreiteiro: e.codigo, funcionario: func, tipo: tipo, descricao: desc.slice(0, 200), emissao: em, validade: val, substituido: 'Não', criado_em: new Date(), criado_por: ctx.u.nome };
  if (q.arquivo && q.arquivo.b64) {
    const pref = (func ? (central_('EmpFuncionarios').all().find(f => String(f.id) === func) || {}).nome + ' - ' : '') + (tipo === 'Outro' ? desc : tipo);
    const f = cliArquivoSalvar_(q.arquivo, empPasta_(e), nomeArq_(pref));
    d.arquivo_id = f.id; d.arquivo_nome = f.nome;
  }
  // o documento novo do mesmo tipo (e da mesma pessoa) passa a valer; o anterior fica no histórico
  T.all().filter(x => String(x.empreiteiro) === String(e.codigo) && String(x.funcionario || '') === func && x.tipo === tipo && (tipo !== 'Outro' || norm_(x.descricao) === norm_(desc)) && !sim_(x.substituido))
    .forEach(x => { x.substituido = 'Sim'; T.update(x); });
  T.insert(d);
  log_(ctx, 'emp_documento', e.codigo + ' · ' + tipo);
  return { msg: 'Documento guardado' + (val ? ' (vale até ' + dataTxt_(ymd_(val)) + ')' : '') + '.', id: d.id };
}
function empDocAchar_(q) {
  const d = central_('EmpDocumentos').all().find(x => String(x.id) === String(q.id));
  if (!d) throw new Error('Documento não encontrado.');
  return d;
}
function empDocVer_(q, ctx) {
  const d = empDocAchar_(q);
  if (!d.arquivo_id) throw new Error('Este documento não tem arquivo anexado.');
  const f = DriveApp.getFileById(d.arquivo_id);
  return { nome: d.arquivo_nome || f.getName(), mime: f.getMimeType(), b64: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function empDocRemover_(q, ctx) {
  const T = central_('EmpDocumentos'), d = empDocAchar_(q);
  if (d.arquivo_id) { try { DriveApp.getFileById(d.arquivo_id).setTrashed(true); } catch (e) { /* já não existia */ } }
  T.removeWhere(x => x === d);
  // o anterior do mesmo tipo volta a valer
  const ant = T.all().filter(x => String(x.empreiteiro) === String(d.empreiteiro) && String(x.funcionario || '') === String(d.funcionario || '') && x.tipo === d.tipo && sim_(x.substituido))
    .sort((a, b) => String(fmtVal_(b.criado_em)).localeCompare(String(fmtVal_(a.criado_em))))[0];
  if (ant && sim_(d.substituido) === false) { ant.substituido = 'Não'; T.update(ant); }
  log_(ctx, 'emp_documento_excluir', d.empreiteiro + ' · ' + d.tipo);
  return { msg: 'Documento excluído.' };
}

/* ---------- ligação com as obras ---------- */
/* empreiteiro do cadastro único dentro de uma obra: devolve o código da linha em Equipes (cria se ainda não existir) */
function empNaObra_(ctx, cod) {
  const e = empAchar_(cod), T = obraTab_(ctx, 'Equipes'), L = central_('EmpObras');
  let q = T.all().find(x => String(x.emp_central) === String(e.codigo));
  const dg = empDig_(e.doc);
  if (!q && dg) q = T.all().find(x => !x.emp_central && empDig_(x.documento) === dg);
  if (!q) q = T.all().find(x => !x.emp_central && (norm_(x.empresa) === norm_(e.nome) || norm_(x.empresa) === norm_(e.razao)));
  if (!q) {
    let nome = empNome_(e);
    if (T.all().some(x => norm_(x.nome) === norm_(nome))) nome = nome + ' (' + e.codigo + ')';
    q = Object.assign({ codigo: T.proxCodigo('codigo', 'EQ', 2), nome: nome.slice(0, 120), pessoas: 0, encarregado: '', ativa: 'Sim' }, empParaEquipe_(e));
    T.insert(q);
  } else if (String(q.emp_central) !== String(e.codigo)) { Object.assign(q, empParaEquipe_(e)); T.update(q); }
  if (!L.all().some(x => String(x.empreiteiro) === String(e.codigo) && String(x.obra_id) === String(ctx.obra.id)))
    L.insert({ empreiteiro: e.codigo, obra_id: String(ctx.obra.id), equipe: q.codigo, criado_em: new Date() });
  return q;
}
/* tela Equipes da obra: liga uma equipe existente ao cadastro único (ou traz um do cadastro para a obra) */
function empLigarObra_(q, ctx) {
  exigirObraOuEmp_(ctx, ['exec_lancar', 'exec_planejar', 'contrato_gerir']);
  const e = empAchar_(q.empreiteiro), T = obraTab_(ctx, 'Equipes'), L = central_('EmpObras');
  const jaNaObra = L.all().some(x => String(x.empreiteiro) === String(e.codigo) && String(x.obra_id) === String(ctx.obra.id));
  if (!jaNaObra && !ctx.admin && nivelEmp_(ctx.u) !== 'Gerir' && !pode_(ctx, ['contrato_gerir', 'exec_planejar'])) throw new Error('Trazer um empreiteiro novo para a obra é com o engenheiro ou com quem contrata.');
  if (q.equipe) {
    const eq = T.all().find(x => String(x.codigo) === String(q.equipe));
    if (!eq) throw new Error('Equipe não encontrada nesta obra.');
    if (T.all().some(x => x !== eq && String(x.emp_central) === String(e.codigo))) throw new Error('Este empreiteiro já está ligado a outra equipe desta obra.');
    Object.assign(eq, empParaEquipe_(e)); T.update(eq);
    L.removeWhere(x => String(x.obra_id) === String(ctx.obra.id) && String(x.equipe) === String(eq.codigo));
    L.insert({ empreiteiro: e.codigo, obra_id: String(ctx.obra.id), equipe: eq.codigo, criado_em: new Date() });
    return { msg: eq.nome + ' ligado ao cadastro de ' + empNome_(e) + '.', codigo: eq.codigo };
  }
  const eq = empNaObra_(ctx, e.codigo);
  return { msg: empNome_(e) + ' incluído nesta obra.', codigo: eq.codigo };
}
/* lista curta do cadastro (escolher empreiteiro na obra, convidar para proposta) com a situação dos documentos */
function empEscolha_(q, ctx) {
  // quem tem nível no cadastro de empreiteiros vê direto; os outros só dentro de uma obra onde contratam ou lançam equipes
  if (!nivelEmp_(ctx.u)) {
    if (!q.obra) throw new Error('Você não tem acesso ao cadastro de empreiteiros.');
    abrirObra_(ctx, q.obra);
    exigir_(ctx, ['contrato_gerir', 'exec_planejar', 'exec_lancar']);
  }
  const F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all(), contatos = ctx.admin || !!nivelEmp_(ctx.u);
  return { empreiteiros: central_('Empreiteiros').all().filter(e => !/^n/i.test(String(e.ativo))).map(e => {
    const qd = empQuadro_(e.codigo, F, D);
    return { codigo: String(e.codigo), nome: empNome_(e), razao: contatos ? String(e.razao || '') : '', doc: contatos ? String(e.doc || '') : '', email: contatos ? String(e.email || '') : '', telefone: contatos ? String(e.telefone || '') : '', especialidades: String(e.especialidades || ''), situacao: qd.situacao, faltam: qd.faltam.length, vencidos: qd.vencidos };
  }).sort((a, b) => a.nome.localeCompare(b.nome)) };
}

/* ---------- trazer os empreiteiros que já estão nas obras para o cadastro único ---------- */
function empImportarPrever_(q, ctx) {
  const E = central_('Empreiteiros').all(), achados = [];
  central_('Obras').all().filter(o => o.planilha_id).forEach(o => {
    let T;
    try { T = tabela_(SpreadsheetApp.openById(o.planilha_id), 'Equipes', SCHEMA_OBRA.Equipes); } catch (e) { return; }
    T.all().filter(x => !x.emp_central && (x.empresa || x.documento)).forEach(x => {
      const dg = empDig_(x.documento);
      const igual = E.find(e => (dg && empDig_(e.doc) === dg) || norm_(e.nome) === norm_(x.empresa) || (e.razao && norm_(e.razao) === norm_(x.empresa)));
      // mesma empresa em duas obras: entra uma vez só
      const ja = achados.find(a => !a.codigo && ((dg && empDig_(a.documento) === dg) || norm_(a.empresa) === norm_(x.empresa)));
      const it = { obra_id: String(o.id), obra: o.nome, equipe: x.codigo, equipe_nome: x.nome, empresa: x.empresa || x.nome, documento: x.documento || '', responsavel: x.responsavel || '', telefone: x.telefone || '', email: x.email || '', endereco: x.endereco || '',
        codigo: igual ? String(igual.codigo) : '', codigo_nome: igual ? empNome_(igual) : '', junto: ja ? ja.obra + ' · ' + ja.equipe_nome : '' };
      achados.push(it);
    });
  });
  return { itens: achados };
}
function empImportar_(q, ctx) {
  const itens = [].concat(q.itens || []).filter(i => i && i.obra_id && i.equipe);
  if (!itens.length) throw new Error('Nada marcado para trazer.');
  const T = central_('Empreiteiros'), L = central_('EmpObras');
  let novos = 0, ligados = 0;
  itens.forEach(i => {
    const o = central_('Obras').all().find(x => String(x.id) === String(i.obra_id));
    if (!o) return;
    const EQ = tabela_(SpreadsheetApp.openById(o.planilha_id), 'Equipes', SCHEMA_OBRA.Equipes), eq = EQ.all().find(x => String(x.codigo) === String(i.equipe));
    if (!eq || eq.emp_central) return;
    const dg = empDig_(eq.documento);
    let e = i.codigo ? T.all().find(x => String(x.codigo) === String(i.codigo)) : null;
    if (!e) e = T.all().find(x => (dg && empDig_(x.doc) === dg) || norm_(x.nome) === norm_(eq.empresa || eq.nome));
    if (!e) {
      let doc = String(eq.documento || '').trim();
      if (doc && empDig_(doc).length === 14) { try { doc = cliCnpj_(doc); } catch (x) { /* fica como estava na obra */ } }
      else if (doc && empDig_(doc).length === 11) doc = empCpfFmt_(doc);
      e = { codigo: T.proxCodigo('codigo', 'EMP-', 3), nome: String(eq.empresa || eq.nome).slice(0, 120), razao: '', doc: doc, responsavel: eq.responsavel || '', telefone: eq.telefone || '', email: eq.email || '', endereco: eq.endereco || '',
        ativo: 'Sim', criado_em: new Date(), criado_por: ctx.u.nome, atualizado_em: new Date(), atualizado_por: ctx.u.nome, obs: 'Trazido da obra ' + o.nome + ' (' + eq.nome + ')' };
      T.insert(e); novos++;
    }
    eq.emp_central = e.codigo; EQ.update(eq);
    if (!L.all().some(x => String(x.empreiteiro) === String(e.codigo) && String(x.obra_id) === String(o.id) && String(x.equipe) === String(eq.codigo)))
      L.insert({ empreiteiro: e.codigo, obra_id: String(o.id), equipe: eq.codigo, criado_em: new Date() });
    ligados++;
  });
  log_(ctx, 'emp_importar', novos + ' novos · ' + ligados + ' ligados');
  return { msg: plural_(ligados, 'equipe ligada', 'equipes ligadas') + ' ao cadastro' + (novos ? ' (' + plural_(novos, 'empreiteiro novo', 'empreiteiros novos') + ')' : '') + '.' };
}

/* ---------- relatório do empreiteiro: o que ele contratou, executou, mediu e recebeu em cada obra ---------- */
function empRelatorio_(q, ctx) {
  const e = empAchar_(q.codigo), F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all(), qd = empQuadro_(e.codigo, F, D);
  const links = central_('EmpObras').all().filter(x => String(x.empreiteiro) === String(e.codigo) && (!q.obra || String(x.obra_id) === String(q.obra)));
  const obras = [];
  links.forEach(l => {
    const o = central_('Obras').all().find(x => String(x.id) === String(l.obra_id));
    if (!o || !o.planilha_id) return;
    if (!ctx.admin && nivelEmp_(ctx.u) !== 'Gerir' && !(permsDe_(ctx.u, o.id) || []).some(p => ['contrato_ver', 'contrato_gerir', 'medicao_ver'].indexOf(p) >= 0)) { obras.push({ obra: { id: String(o.id), nome: o.nome }, oculto: true }); return; }
    try { obras.push(empRelObra_(Object.assign({}, ctx, { obra: o, ss: SpreadsheetApp.openById(o.planilha_id), perms: Object.keys(PERMISSOES), admin: true }), l.equipe)); }
    catch (err) { obras.push({ obra: { id: String(o.id), nome: o.nome }, erro: err.message }); }
  });
  const soma = k => r2_(obras.reduce((t, o) => t + (num_(o.totais && o.totais[k]) || 0), 0));
  return {
    empreiteiro: empPub_(e), situacao: qd.situacao, faltam: qd.faltam, vencidos: qd.vencidos, vencendo: qd.vencendo,
    funcionarios: qd.funcionarios.map(f => ({ nome: f.nome, funcao: String(f.funcao || ''), situacao: empPior_(qd.atuais.filter(d => String(d.funcionario) === String(f.id)).map(empDocSit_).concat(qd.faltam.some(x => x.funcionario === String(f.id)) ? ['pendente'] : [])) })),
    documentos: qd.atuais.map(d => empDocPub_(d, F)),
    obras: obras, totais: { contratado: soma('contratado'), medido: soma('medido'), pago: soma('pago'), pago_cliente: soma('pago_cliente'), a_pagar: soma('a_pagar'), saldo: soma('saldo'), dias: soma('dias') },
    gerado_em: agora_(), gerado_por: ctx.u.nome, empresa: empresa_()
  };
}
function empRelObra_(c, equipe) {
  const calc = calcExec_(c), met = ctrMetricas_(c, calc), I = ctrAtivos_(c), A = obraTab_(c, 'ContratoAditivos').all();
  const cliente = obraPagaCliente_(c.obra);
  const contratos = obraTab_(c, 'Contratos').all().filter(x => String(x.empreiteiro) === String(equipe) && x.status !== CTR_ST_.canc).map(x => {
    const linhas = ctrLinhas_(I.filter(i => String(i.contrato) === String(x.id)), met), r = ctrResumo_(x, linhas, A.filter(a => String(a.contrato) === String(x.id)));
    return { id: x.id, numero: ctrRotulo_(x), objeto: String(x.objeto || ''), status: x.status, vigencia_ini: ymd_(x.vigencia_ini), vigencia_fim: ymd_(x.vigencia_fim),
      contratado: r.contratado, executado: r.executado, medido: r.medido, pago: r.pago, saldo: r.saldo, pct_exec: r.pct_exec, pct_med: r.pct_med,
      itens: linhas.map(l => ({ servico: l.servico, unidade: l.unidade, qtd: l.qtd, unitario: l.unitario, executado: l.executado, medido: l.medido, pct: l.qtd ? r2_(l.executado / l.qtd * 100) : 0 })) };
  });
  // valor das medições: quantidade medida × preço do item do contrato
  const itemCi = {}, unit = {}, val = {};
  calc.etapas.forEach(et => et.itens.forEach(i => { if (i.contrato_item) itemCi[i.id] = i.contrato_item; }));
  I.forEach(i => { unit[String(i.id)] = num_(i.unitario); });
  obraTab_(c, 'MedicaoItens').all().forEach(mi => { const ci = itemCi[mi.item_id]; if (ci) val[mi.medicao] = (val[mi.medicao] || 0) + num_(mi.qtd) * (unit[String(ci)] || 0); });
  const medicoes = obraTab_(c, 'Medicoes').all().filter(m => String(m.empreiteiro) === String(equipe) && m.status !== MED_ST_.canc).map(m => ({
    numero: m.numero, de: ymd_(m.de), ate: ymd_(m.ate), status: m.status, valor: r2_(val[m.id] || 0), aprovado_em: fmtVal_(m.aprovado_em), pago_em: fmtVal_(m.pago_em)
  })).sort((a, b) => String(a.ate).localeCompare(String(b.ate)));
  const dias = {}, pessoas = [];
  obraTab_(c, 'EquipesDia').all().filter(x => String(x.equipe) === String(equipe)).forEach(x => { const d = ymd_(x.data); if (!dias[d]) dias[d] = 0; dias[d] += num_(x.pessoas); });
  Object.keys(dias).forEach(d => pessoas.push(dias[d]));
  const etapas = calc.etapas.filter(et => String(et.empreiteiro) === String(equipe)).map(et => et.codigo);
  const fvs = obraTab_(c, 'Fvs').all().filter(f => etapas.indexOf(String(f.etapa)) >= 0);
  const pago = r2_(medicoes.filter(m => m.status === MED_ST_.paga).reduce((t, m) => t + m.valor, 0));
  const aPagar = r2_(medicoes.filter(m => m.status === MED_ST_.ok).reduce((t, m) => t + m.valor, 0));
  const sum = k => r2_(contratos.reduce((t, x) => t + num_(x[k]), 0));
  return {
    obra: { id: String(c.obra.id), nome: c.obra.nome, sigla: c.obra.sigla, quem_paga: cliente ? 'Cliente' : 'Size' },
    contratos: contratos, medicoes: medicoes,
    frentes: calc.etapas.filter(et => String(et.empreiteiro) === String(equipe)).map(et => ({ nome: et.nome, pct: et.pct, situacao: et.situacao })),
    producao: { dias: pessoas.length, pessoas_media: pessoas.length ? Math.round(pessoas.reduce((a, b) => a + b, 0) / pessoas.length * 10) / 10 : 0, primeiro: Object.keys(dias).sort()[0] || '', ultimo: Object.keys(dias).sort().pop() || '' },
    qualidade: { total: fvs.length, aprovadas: fvs.filter(f => f.status === FVS_ST_.ok).length, abertas: fvs.filter(f => f.status !== FVS_ST_.ok && f.status !== 'Cancelada').length },
    totais: { contratado: sum('contratado'), executado: sum('executado'), medido: sum('medido'), pago: pago, pago_cliente: cliente ? pago : 0, a_pagar: aPagar, saldo: sum('saldo'), dias: pessoas.length }
  };
}

/* ---------- quem paga a obra: Size (vai para o financeiro da Size) ou Cliente (vai para o portal / financeiro do cliente) ---------- */
function obraPagaCliente_(o) { return norm_(o && o.quem_paga) === 'cliente'; }

/* ---------- avisos do setor: documentos vencendo, vencidos e faltando ---------- */
function empNotif_(ctx) {
  // quem cuida do setor vê todos; o técnico de segurança (perfil da obra com emp_docs) vê só os das obras dele
  const setor = !!nivelEmp_(ctx.u), obraDe = {};
  if (!setor) {
    const minhas = {}, nomes = {};
    central_('Acessos').all().filter(a => String(a.usuario_id) === String(ctx.u.id) && String(a.permissoes || '').split(',').map(s => s.trim()).indexOf('emp_docs') >= 0).forEach(a => { minhas[String(a.obra_id)] = 1; });
    central_('Obras').all().forEach(o => { if (minhas[String(o.id)] && sim_(o.ativa)) nomes[String(o.id)] = String(o.nome); });
    central_('EmpObras').all().forEach(x => { if (nomes[String(x.obra_id)] && !obraDe[String(x.empreiteiro)]) obraDe[String(x.empreiteiro)] = { id: String(x.obra_id), nome: nomes[String(x.obra_id)] }; });
    if (!Object.keys(obraDe).length) return [];
  }
  const E = central_('Empreiteiros').all().filter(e => !/^n/i.test(String(e.ativo)) && (setor || obraDe[String(e.codigo)])), F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all(), itens = [];
  const fn = {};
  F.forEach(f => { fn[String(f.id)] = f; });
  E.forEach(e => {
    const qd = empQuadro_(e.codigo, F, D), ob = setor ? null : obraDe[String(e.codigo)], rota = ob ? '#/seg?e=' + encodeURIComponent(e.codigo) : '#/emp/' + encodeURIComponent(e.codigo), oid = ob ? ob.id : '';
    qd.atuais.forEach(d => {
      const s = empDocSit_(d);
      if (s === 'ok') return;
      const quem = d.funcionario ? (fn[String(d.funcionario)] || {}).nome || 'funcionário' : 'empresa';
      if (d.funcionario && fn[String(d.funcionario)] && /^n/i.test(String(fn[String(d.funcionario)].ativo))) return;
      itens.push({ id: 'emp|' + d.id + '|' + s, obra: oid, obra_nome: ob ? ob.nome : empNome_(e), numero: '', etapa: s === 'vencido' ? 'emp_vencido' : 'emp_vence', rota: rota,
        texto: (s === 'vencido' ? 'Venceu: ' : 'Vence em ' + dataTxt_(ymd_(d.validade)) + ': ') + d.tipo + ' · ' + quem, resumo: empNome_(e), situacao: '', prioridade: s === 'vencido' ? 'Alta' : '', quando: fmtVal_(d.validade) });
    });
    if (qd.faltam.length) itens.push({ id: 'emp|falta|' + e.codigo + '|' + qd.faltam.length, obra: oid, obra_nome: ob ? ob.nome : empNome_(e), numero: '', etapa: 'emp_falta', rota: rota,
      texto: 'Faltam ' + plural_(qd.faltam.length, 'documento', 'documentos') + ': ' + qd.faltam.slice(0, 2).map(x => x.tipo + (x.funcionario ? ' (' + x.nome + ')' : '')).join('; ') + (qd.faltam.length > 2 ? '…' : ''), resumo: empNome_(e), situacao: '', prioridade: '', quando: fmtVal_(e.atualizado_em) });
  });
  return itens;
}

/* ---------- técnico de segurança da obra: só a documentação dos empreiteiros desta obra (sem contratos, valores ou dados bancários) ---------- */
function segExigir_(ctx) {
  if (pode_(ctx, 'emp_docs') || nivelEmp_(ctx.u) === 'Gerir') return;
  throw new Error('Você não tem acesso à documentação dos empreiteiros desta obra.');
}
function segDaObra_(ctx, cod) {
  if (!central_('EmpObras').all().some(x => String(x.empreiteiro) === String(cod) && String(x.obra_id) === String(ctx.obra.id))) throw new Error('Este empreiteiro não está nesta obra.');
}
function segLista_(q, ctx) {
  segExigir_(ctx);
  const ids = {}, F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all();
  central_('EmpObras').all().forEach(x => { if (String(x.obra_id) === String(ctx.obra.id)) ids[String(x.empreiteiro)] = 1; });
  const lista = central_('Empreiteiros').all().filter(e => ids[String(e.codigo)] && !/^n/i.test(String(e.ativo))).map(e => {
    const qd = empQuadro_(e.codigo, F, D), funcs = F.filter(f => String(f.empreiteiro) === String(e.codigo));
    return {
      codigo: String(e.codigo), nome: empNome_(e), responsavel: String(e.responsavel || ''), telefone: String(e.telefone || ''),
      situacao: qd.situacao, faltam: qd.faltam, vencidos: qd.vencidos, vencendo: qd.vencendo,
      funcionarios: funcs.map(f => {
        const meus = qd.atuais.filter(d => String(d.funcionario) === String(f.id)), ativo = !/^n/i.test(String(f.ativo));
        return { id: String(f.id), nome: f.nome, cpf: String(f.cpf || ''), funcao: String(f.funcao || ''), ativo: ativo,
          situacao: ativo ? empPior_(meus.map(empDocSit_).concat(qd.faltam.some(x => x.funcionario === String(f.id)) ? ['pendente'] : [])) : 'ok' };
      }).sort((a, b) => (b.ativo - a.ativo) || a.nome.localeCompare(b.nome)),
      documentos: qd.atuais.map(d => empDocPub_(d, funcs))
    };
  }).sort((a, b) => EMP_SIT_PESO_[b.situacao] - EMP_SIT_PESO_[a.situacao] || a.nome.localeCompare(b.nome));
  return { empreiteiros: lista, tipos: EMP_DOC_TIPOS_, aviso_dias: EMP_AVISO_DIAS };
}
function segFuncSalvar_(q, ctx) { segExigir_(ctx); segDaObra_(ctx, q.empreiteiro); return empFuncSalvar_(q, ctx); }
function segDocSalvar_(q, ctx) { segExigir_(ctx); segDaObra_(ctx, q.empreiteiro); return empDocSalvar_(q, ctx); }
function segDocVer_(q, ctx) { segExigir_(ctx); segDaObra_(ctx, empDocAchar_(q).empreiteiro); return empDocVer_(q, ctx); }

/* ---------- perfil novo nas obras: setor de empreiteiros (contratações, contratos e medições) ---------- */
function atualizarPerfisEmp_() {
  const C = central_('Config');
  if (C.all().some(r => r.chave === 'PERFIS_EMP_V1')) return;
  const P = central_('Perfis');
  if (!P.all().some(p => norm_(p.perfil) === 'empreiteiros')) P.insert({ perfil: 'Empreiteiros', permissoes: 'contrato_ver,contrato_gerir,medicao_ver,exec_ver,fvs_ver,orc_ver', descricao: 'Setor de empreiteiros: concorrências, contratos, assinaturas e acompanhamento das medições' });
  C.insert({ chave: 'PERFIS_EMP_V1', valor: 'Sim', descricao: 'Ajuste automático: perfil Empreiteiros nas obras' });
}
/* perfil do técnico de segurança: só a documentação dos empreiteiros da obra */
function atualizarPerfisSeg_() {
  const C = central_('Config');
  if (C.all().some(r => r.chave === 'PERFIS_SEG_V1')) return;
  const P = central_('Perfis');
  if (!P.all().some(p => norm_(p.perfil) === norm_('Segurança do trabalho'))) P.insert({ perfil: 'Segurança do trabalho', permissoes: 'emp_docs', descricao: 'Técnico de segurança: funcionários e documentos dos empreiteiros desta obra (não vê contratos nem valores)' });
  C.insert({ chave: 'PERFIS_SEG_V1', valor: 'Sim', descricao: 'Ajuste automático: perfil Segurança do trabalho nas obras' });
}
