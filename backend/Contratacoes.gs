/**
 * CONTRATAÇÕES · concorrência de empreiteiros dentro da obra.
 *
 *  1. A Size monta o pacote "o que executar": itens com quantidade (do orçamento da obra ou livres/indiretos, ex.: limpeza de canteiro · vb).
 *  2. Convida um ou mais empreiteiros do cadastro único: cada um recebe um link (e-mail ou WhatsApp) e põe o PREÇO de cada item,
 *     o prazo e a forma de pagamento. As quantidades ele não muda.
 *  3. A Size compara as propostas (mapa item a item) e, quando o cliente participa (obra paga pelo cliente, com portal),
 *     manda para o cliente aprovar no portal. O cliente aprova uma proposta ou pede ajuste.
 *  4. A Size dá o OK final: a concorrência fecha (a escolhida fica "Escolhida", as outras "Não escolhida").
 *  5. "Gerar contrato": vira o rascunho do contrato de empreiteiro (Contratos.gs) com os itens e preços da proposta,
 *     o cliente como contratante (quando é ele quem paga) e a Size como administradora. Daí seguem as assinaturas (Assinaturas.gs).
 */
const CTC_ST_ = { rasc: 'Rascunho', cot: 'Em cotação', cli: 'Com o cliente', cliok: 'Aprovada pelo cliente', ok: 'Aprovada', ctr: 'Contratada', canc: 'Cancelada' };
const PE_ST_ = { conv: 'Convidado', env: 'Enviada', esc: 'Escolhida', nao: 'Não escolhida', des: 'Desistiu' };
const CTC_LINK_DIAS = 60;

const ctcAchar_ = (ctx, id) => { const c = obraTab_(ctx, 'Contratacoes').all().find(x => String(x.id) === String(id)); if (!c) throw new Error('Contratação não encontrada.'); return c; };
const ctcItens_ = (ctx, id) => obraTab_(ctx, 'ContratacaoItens').all().filter(i => String(i.contratacao) === String(id) && !/^n/i.test(String(i.ativo))).sort((a, b) => num_(a.ordem) - num_(b.ordem));
const ctcProps_ = (ctx, id) => obraTab_(ctx, 'PropostasEmp').all().filter(p => String(p.contratacao) === String(id));
const ctcPrecos_ = p => json_(p.precos_json, {});
function ctcHist_(c, ctx, acao, nota) {
  const h = json_(c.historico_json, []);
  h.push({ q: Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), por: ctx.u.nome, acao: acao, nota: String(nota || '').slice(0, 400) });
  c.historico_json = JSON.stringify(h); c.atualizado_em = new Date();
}
function peHist_(p, quem, acao, nota) {
  const h = json_(p.historico_json, []);
  h.push({ q: Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), por: quem, acao: acao, nota: String(nota || '').slice(0, 300) });
  p.historico_json = JSON.stringify(h);
}
/* total da proposta: soma de quantidade × preço de cada item (todos os itens precisam de preço) */
function ctcTotal_(itens, precos) {
  let t = 0, falta = 0;
  itens.forEach(i => { const v = precos[String(i.id)]; if (v === undefined || v === '' || v === null) falta++; else t += num_(i.qtd) * num_(v); });
  return { total: r2_(t), falta: falta };
}
/* cliente do portal que participa desta obra (precisa da área Contratações liberada) */
function ctcCliente_(obraId) {
  const id = String(obraId);
  const c = central_('Clientes').all().find(x => sim_(x.ativo) && cliEmps_(x).some(e => e.obra === id && e.modulos.indexOf('contratacoes') >= 0));
  return c || null;
}
const ctcComCliente_ = ctx => obraPagaCliente_(ctx.obra) && !!ctcCliente_(ctx.obra.id);

/* ---------- link do empreiteiro (sem login) ---------- */
function ctcLink_(ctx, p) {
  const c = Utilities.base64EncodeWebSafe(JSON.stringify({ o: String(ctx.obra.id), p: String(p.id), e: Date.now() + CTC_LINK_DIAS * 864e5 }), Utilities.Charset.UTF_8);
  return String(config_().APP_URL || APP_URL_PADRAO).replace(/\/?$/, '/') + 'empreiteiro.html?t=' + c + '.' + assinar_('emp' + c);
}
function ctcCtxLink_(t) {
  const a = String(t || '').split('.');
  if (a.length !== 2 || assinar_('emp' + a[0]) !== a[1]) throw new Error('Link inválido. Peça um novo link à Size Engenharia.');
  const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(a[0])).getDataAsString());
  if (d.e < Date.now()) throw new Error('Link expirado. Peça um novo link à Size Engenharia.');
  const o = central_('Obras').all().find(x => String(x.id) === d.o);
  if (!o || !sim_(o.ativa)) throw new Error('Obra indisponível.');
  const ctx = { obra: o, ss: SpreadsheetApp.openById(o.planilha_id), perms: [], admin: false };
  const p = obraTab_(ctx, 'PropostasEmp').all().find(x => String(x.id) === d.p);
  if (!p) throw new Error('Esta proposta não existe mais. Fale com a Size Engenharia.');
  ctx.prop = p; ctx.ctc = ctcAchar_(ctx, p.contratacao);
  ctx.u = { id: '', nome: 'Empreiteiro ' + p.empreiteiro_nome };
  return ctx;
}

/* ---------- leitura (Size) ---------- */
function ctcResumo_(ctx, c, itens, props) {
  const env = props.filter(p => [PE_ST_.env, PE_ST_.esc, PE_ST_.nao].indexOf(p.status) >= 0);
  const tots = env.map(p => ctcTotal_(itens, ctcPrecos_(p))).filter(t => !t.falta).map(t => t.total);
  return {
    id: String(c.id), numero: String(c.numero || ''), titulo: String(c.titulo || ''), frente: String(c.frente || ''), local: String(c.local || ''), status: c.status, quem_paga: c.quem_paga || 'Size',
    itens: itens.length, convidados: props.filter(p => p.status !== PE_ST_.des).length, recebidas: env.length, menor: tots.length ? Math.min.apply(null, tots) : null,
    prazo_resposta: ymd_(c.prazo_resposta), contrato_id: String(c.contrato_id || ''), criado_em: fmtVal_(c.criado_em), atualizado_em: fmtVal_(c.atualizado_em),
    escolhida: (props.find(p => p.status === PE_ST_.esc) || {}).empreiteiro_nome || ''
  };
}
function ctcListar_(q, ctx) {
  exigirObraOuEmp_(ctx, ['contrato_ver', 'contrato_gerir']);
  const C = obraTab_(ctx, 'Contratacoes').all(), I = obraTab_(ctx, 'ContratacaoItens').all().filter(i => !/^n/i.test(String(i.ativo))), P = obraTab_(ctx, 'PropostasEmp').all();
  return {
    contratacoes: C.map(c => ctcResumo_(ctx, c, I.filter(i => String(i.contratacao) === String(c.id)), P.filter(p => String(p.contratacao) === String(c.id))))
      .sort((a, b) => String(b.atualizado_em || b.criado_em).localeCompare(String(a.atualizado_em || a.criado_em))),
    pode_gerir: pode_(ctx, 'contrato_gerir') || nivelEmp_(ctx.u) === 'Gerir', quem_paga: obraPagaCliente_(ctx.obra) ? 'Cliente' : 'Size', cliente: !!ctcCliente_(ctx.obra.id)
  };
}
function ctcPropPub_(p, itens, comLink, ctx) {
  const pr = ctcPrecos_(p), t = ctcTotal_(itens, pr);
  const r = {
    id: String(p.id), empreiteiro: String(p.empreiteiro), empreiteiro_nome: p.empreiteiro_nome, email: String(p.email || ''), telefone: String(p.telefone || ''), status: p.status,
    convidado_em: fmtVal_(p.convidado_em), visto_em: fmtVal_(p.visto_em), enviado_em: fmtVal_(p.enviado_em), total: t.total, falta: t.falta, precos: pr,
    prazo_txt: String(p.prazo_txt || ''), pagamento_txt: String(p.pagamento_txt || ''), validade_txt: String(p.validade_txt || ''), obs: String(p.obs || ''), arquivo: !!p.arquivo_id, arquivo_nome: String(p.arquivo_nome || ''), origem: String(p.origem || ''),
    historico: json_(p.historico_json, [])
  };
  if (comLink) r.url = ctcLink_(ctx, p);
  return r;
}
function ctcDetalhe_(q, ctx) {
  exigirObraOuEmp_(ctx, ['contrato_ver', 'contrato_gerir']);
  const c = ctcAchar_(ctx, q.id), itens = ctcItens_(ctx, c.id), props = ctcProps_(ctx, c.id);
  const gere = pode_(ctx, 'contrato_gerir') || nivelEmp_(ctx.u) === 'Gerir';
  const F = central_('EmpFuncionarios').all(), D = central_('EmpDocumentos').all(), cad = {};
  central_('Empreiteiros').all().forEach(e => { cad[String(e.codigo)] = e; });
  const cli = ctcCliente_(ctx.obra.id);
  return Object.assign(ctcResumo_(ctx, c, itens, props), {
    escopo: String(c.escopo || ''), prazo_txt: String(c.prazo_txt || ''), obs: String(c.obs || ''), recomendada: String(c.recomendada || ''), cli_nota: String(c.cli_nota || ''),
    cli_enviado_em: fmtVal_(c.cli_enviado_em), cli_decisao: json_(c.cli_decisao_json, null), cli_ajuste: String(c.cli_ajuste || ''), size_decisao: json_(c.size_decisao_json, null),
    historico: json_(c.historico_json, []), pode_gerir: gere, com_cliente: obraPagaCliente_(ctx.obra) && !!cli, cliente_nome: cli ? cli.nome : '', obra_paga_cliente: obraPagaCliente_(ctx.obra),
    itens: itens.map(i => ({ id: String(i.id), grupo: String(i.grupo || ''), descricao: i.descricao, unidade: i.unidade, qtd: num_(i.qtd), tipo: i.tipo || 'medido', orc_item: String(i.orc_item || ''), servico_cod: String(i.servico_cod || ''), obs: String(i.obs || '') })),
    propostas: props.map(p => Object.assign(ctcPropPub_(p, itens, gere && [CTC_ST_.rasc, CTC_ST_.cot].indexOf(c.status) >= 0 && p.status !== PE_ST_.des, ctx), (() => {
      const e = cad[String(p.empreiteiro)];
      if (!e) return { doc_situacao: '' };
      const qd = empQuadro_(e.codigo, F, D);
      return { doc_situacao: qd.situacao, doc_faltam: qd.faltam.length, doc_vencidos: qd.vencidos };
    })())).sort((a, b) => (a.status === PE_ST_.des) - (b.status === PE_ST_.des) || (a.falta ? 1 : 0) - (b.falta ? 1 : 0) || (a.total || 9e15) - (b.total || 9e15)),
    obra: { id: String(ctx.obra.id), nome: ctx.obra.nome, sigla: ctx.obra.sigla }
  });
}

/* ---------- gravação (Size) ---------- */
function ctcSalvar_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const T = obraTab_(ctx, 'Contratacoes'), I = obraTab_(ctx, 'ContratacaoItens');
  let c = q.id ? ctcAchar_(ctx, q.id) : null;
  if (c && [CTC_ST_.rasc, CTC_ST_.cot].indexOf(c.status) < 0) throw new Error('Esta contratação já está ' + c.status.toLowerCase() + ': não dá mais para mudar o pacote.');
  const titulo = String(q.titulo || '').trim();
  if (titulo.length < 4) throw new Error('Dê um nome ao serviço (ex.: Execução de reparos na rede de água).');
  const nova = !c;
  if (nova) {
    const n = T.all().reduce((m, x) => Math.max(m, num_(x.numero)), 0) + 1;
    c = { id: T.proxCodigo('id', 'CN-', 3), numero: ('0' + n).slice(-Math.max(2, String(n).length)), status: CTC_ST_.rasc, historico_json: '[]', criado_em: new Date(), criado_por: ctx.u.nome, quem_paga: obraPagaCliente_(ctx.obra) ? 'Cliente' : 'Size' };
  }
  c.titulo = titulo.slice(0, 200);
  const L = { escopo: 3000, frente: 120, local: 200, prazo_txt: 200, obs: 1500 };
  Object.keys(L).forEach(k => { if (q[k] !== undefined) c[k] = String(q[k] || '').trim().slice(0, L[k]); });
  if (q.prazo_resposta !== undefined) c.prazo_resposta = dataDe_(q.prazo_resposta) || '';
  if (q.itens !== undefined) {
    const enviadas = ctcProps_(ctx, c.id).some(p => [PE_ST_.env, PE_ST_.esc].indexOf(p.status) >= 0);
    const atuais = nova ? [] : ctcItens_(ctx, c.id), mant = {}, novos = [];
    const orcIds = {};
    obraTab_(ctx, 'OrcItens').all().filter(orcAtivo_).forEach(i => { orcIds[i.id] = 1; });
    let ordem = 0;
    [].concat(q.itens || []).forEach(x => {
      const desc = String(x.descricao || '').trim(), un = String(x.unidade || '').trim();
      if (!desc && !num_(x.qtd) && !x.id) return;
      if (!desc) throw new Error('Descreva cada item do pacote.');
      if (!un) throw new Error('Informe a unidade de "' + desc + '" (m, m², un, vb, mês…).');
      const qtd = num_(x.qtd);
      if (!(qtd > 0)) throw new Error('Informe a quantidade de "' + desc + '" (para itens sem medida, use 1 vb).');
      if (x.orc_item && !orcIds[x.orc_item]) throw new Error('"' + desc + '" não está mais no orçamento da obra (atualize a tela).');
      const reg = { ordem: ++ordem, grupo: String(x.grupo || '').trim().slice(0, 120), descricao: desc.slice(0, 250), unidade: un.slice(0, 20), qtd: qtd,
        tipo: x.tipo === 'indireto' ? 'indireto' : 'medido', orc_item: String(x.orc_item || ''), servico_cod: String(x.servico_cod || ''), obs: String(x.obs || '').trim().slice(0, 300) };
      const ex = x.id ? atuais.find(i => String(i.id) === String(x.id)) : null;
      if (x.id && !ex) throw new Error('Item não pertence a esta contratação.');
      if (ex) {
        if (enviadas && (num_(ex.qtd) !== qtd || ex.unidade !== reg.unidade)) throw new Error('Já há proposta enviada: não dá para mudar a quantidade ou a unidade de "' + desc + '". Cancele e abra outra concorrência, ou peça às empresas para reenviarem.');
        Object.assign(ex, reg); mant[ex.id] = 1; I.update(ex);
      } else {
        if (enviadas) throw new Error('Já há proposta enviada: não dá para incluir itens novos nesta concorrência.');
        novos.push(Object.assign({ id: 'CNI-' + Utilities.getUuid().slice(0, 6), contratacao: c.id, ativo: 'Sim' }, reg));
      }
    });
    atuais.filter(i => !mant[i.id]).forEach(i => {
      if (enviadas) throw new Error('Já há proposta enviada: não dá para tirar itens desta concorrência.');
      i.ativo = 'Não'; I.update(i);
    });
    I.insertMany(novos);
  }
  ctcHist_(c, ctx, nova ? 'Contratação criada' : 'Contratação alterada', ctcItens_(ctx, c.id).length + ' item(ns)');
  if (nova) T.insert(c); else T.update(c);
  log_(ctx, nova ? 'ctc_criar' : 'ctc_editar', c.id + ' ' + c.titulo);
  return { msg: nova ? 'Contratação ' + c.numero + ' criada. Agora convide os empreiteiros.' : 'Contratação salva.', id: c.id };
}
/* itens do orçamento da obra (o que cada frente geral precisa executar) para montar o pacote */
function ctcDoOrcamento_(q, ctx) {
  exigirObraOuEmp_(ctx, ['contrato_gerir', 'contrato_ver']);
  const fr = {};
  obraTab_(ctx, 'Frentes').all().forEach(f => { fr[String(f.codigo)] = f.nome; });
  // serviço no controle da obra (obra que entrou em andamento): oferece só o que ainda falta contratar, não o total
  const fora = ctlForaContrato_(ctx), falta = {};
  if (Object.keys(fora).length) orcCalc_(ctx).frentes.forEach(f => f.itens.forEach(i => { if (fora[i.id] != null && i.a_contratar > 0) falta[i.id] = i.a_contratar; }));
  return { itens: obraTab_(ctx, 'OrcItens').all().filter(orcAtivo_).map(i => ({ id: String(i.id), frente: fr[String(i.frente)] || String(i.frente || ''), grupo: String(i.grupo || ''), servico: i.servico, unidade: i.unidade, qtd: falta[i.id] || num_(i.qtd), servico_cod: String(i.servico_cod || ''), codigo: String(i.codigo || '') })) };
}

function ctcConvidar_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id), T = obraTab_(ctx, 'PropostasEmp'), C = obraTab_(ctx, 'Contratacoes');
  if ([CTC_ST_.rasc, CTC_ST_.cot].indexOf(c.status) < 0) throw new Error('A concorrência já foi para análise: não dá para convidar mais empresas.');
  const itens = ctcItens_(ctx, c.id);
  if (!itens.length) throw new Error('Inclua os itens do pacote antes de convidar.');
  const cods = [].concat(q.empreiteiros || []).map(String).filter(Boolean);
  if (!cods.length) throw new Error('Escolha pelo menos um empreiteiro.');
  const out = [];
  cods.forEach(cod => {
    const e = empAchar_(cod);
    let p = T.all().find(x => String(x.contratacao) === String(c.id) && String(x.empreiteiro) === String(e.codigo));
    if (p && p.status === PE_ST_.des) { p.status = PE_ST_.conv; peHist_(p, ctx.u.nome, 'Convidado de novo'); T.update(p); }
    if (!p) {
      p = { id: 'PE-' + Utilities.getUuid().slice(0, 8), contratacao: c.id, empreiteiro: e.codigo, empreiteiro_nome: empNome_(e), email: e.email || '', telefone: e.telefone || '',
        status: PE_ST_.conv, convidado_em: new Date(), convidado_por: ctx.u.nome, precos_json: '{}', historico_json: '[]' };
      peHist_(p, ctx.u.nome, 'Convidado');
      T.insert(p);
    }
    const url = ctcLink_(ctx, p);
    let email = false;
    if (q.email !== false && /@/.test(String(p.email || ''))) {
      try { ctcEmailConvite_(ctx, c, p, url, itens); email = true; } catch (err) { log_(ctx, 'email_falhou', c.id + ' · ' + p.empreiteiro_nome + ' · ' + err.message); }
    }
    out.push({ id: p.id, nome: p.empreiteiro_nome, telefone: p.telefone || '', email: p.email || '', url: url, enviado_email: email });
  });
  if (c.status === CTC_ST_.rasc) { c.status = CTC_ST_.cot; }
  ctcHist_(c, ctx, 'Empreiteiros convidados', out.map(x => x.nome).join(', '));
  C.update(c);
  log_(ctx, 'ctc_convidar', c.id + ' · ' + out.length);
  return { msg: plural_(out.length, 'empreiteiro convidado', 'empreiteiros convidados') + '. Copie o link de cada um para mandar pelo WhatsApp' + (out.some(x => x.enviado_email) ? ' (quem tem e-mail já recebeu)' : '') + '.', links: out, titulo: c.titulo, obra: ctx.obra.nome };
}
function ctcEmailConvite_(ctx, c, p, url, itens) {
  const td = 'style="border-bottom:1px solid #e3e6ec;padding:6px 8px"';
  const tab = '<table style="border-collapse:collapse;font-size:13px;width:100%"><tr><th align="left" ' + td + '>Item</th><th align="right" ' + td + '>Quantidade</th></tr>'
    + itens.map(i => '<tr><td ' + td + '>' + h_(i.descricao) + '</td><td align="right" ' + td + '>' + h_(String(num_(i.qtd)).replace('.', ',')) + ' ' + h_(i.unidade) + '</td></tr>').join('') + '</table>';
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1d2433;max-width:620px">'
    + '<div style="background:#0E2A6B;padding:14px 18px;color:#fff;border-radius:8px 8px 0 0"><b>' + h_(empresa_()) + '</b> · pedido de proposta</div>'
    + '<div style="border:1px solid #e3e6ec;border-top:0;padding:18px;border-radius:0 0 8px 8px">'
    + '<p>Olá, ' + h_(p.empreiteiro_nome) + '.</p><p>Queremos a sua proposta para <b>' + h_(c.titulo) + '</b> na obra <b>' + h_(ctx.obra.nome) + '</b>'
    + (c.prazo_resposta ? ', até <b>' + dataTxt_(ymd_(c.prazo_resposta)) + '</b>' : '') + '.</p>'
    + (c.escopo ? '<p style="white-space:pre-line">' + h_(c.escopo) + '</p>' : '') + tab
    + '<p>Abra o link, informe o preço de cada item, o prazo e a forma de pagamento, e envie. Dá para corrigir enquanto a concorrência estiver aberta.</p>'
    + botaoPortal_(url, 'Preencher a proposta') + '<p style="color:#6b7280;font-size:12px">O link é só seu e vale ' + CTC_LINK_DIAS + ' dias.</p></div></div>';
  GmailApp.sendEmail(p.email, 'Pedido de proposta · ' + c.titulo + ' · ' + ctx.obra.nome, 'Abra este e-mail em formato HTML.', { htmlBody: html, name: empresa_() });
  usoEmail_(p.email);
}
function ctcPropAchar_(ctx, c, id) {
  const p = ctcProps_(ctx, c.id).find(x => String(x.id) === String(id));
  if (!p) throw new Error('Proposta não encontrada nesta contratação.');
  return p;
}
function ctcLinkProp_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id), p = ctcPropAchar_(ctx, c, q.proposta);
  return { url: ctcLink_(ctx, p), nome: p.empreiteiro_nome, telefone: p.telefone || '', titulo: c.titulo, obra: ctx.obra.nome };
}
/* preços lançados pela Size (o empreiteiro mandou PDF, foto ou passou por telefone) */
function ctcLancar_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id), p = ctcPropAchar_(ctx, c, q.proposta);
  if ([CTC_ST_.rasc, CTC_ST_.cot].indexOf(c.status) < 0) throw new Error('A concorrência já foi para análise: as propostas estão travadas.');
  ctcGravarProposta_(ctx, c, p, q, 'Size: ' + ctx.u.nome);
  return { msg: 'Proposta de ' + p.empreiteiro_nome + ' lançada.' };
}
function ctcGravarProposta_(ctx, c, p, q, quem) {
  const itens = ctcItens_(ctx, c.id), pr = {};
  itens.forEach(i => {
    const v = q.precos ? q.precos[String(i.id)] : undefined;
    if (v === undefined || v === null || String(v).trim() === '') return;
    const n = num_(v);
    if (n < 0) throw new Error('Preço negativo em "' + i.descricao + '".');
    pr[String(i.id)] = r2_(n);
  });
  const t = ctcTotal_(itens, pr);
  if (t.falta) throw new Error('Falta o preço de ' + plural_(t.falta, 'item', 'itens') + '. Preencha todos (use 0 se o item já está incluído em outro).');
  if (!(t.total > 0)) throw new Error('A proposta está zerada.');
  p.precos_json = JSON.stringify(pr); p.total = t.total;
  ['prazo_txt', 'pagamento_txt', 'validade_txt', 'obs'].forEach(k => { if (q[k] !== undefined) p[k] = String(q[k] || '').trim().slice(0, k === 'obs' ? 1500 : 200); });
  if (!String(p.prazo_txt || '').trim()) throw new Error('Informe o prazo de execução.');
  if (q.arquivo && q.arquivo.b64) {
    const f = cliArquivoSalvar_(q.arquivo, subpasta_(subpasta_(pastaObra_(ctx), 'Contratações'), nomeArq_(c.id + ' · ' + c.titulo)), nomeArq_('Proposta ' + p.empreiteiro_nome));
    p.arquivo_id = f.id; p.arquivo_nome = f.nome;
  }
  const primeira = p.status !== PE_ST_.env;
  p.status = PE_ST_.env; p.enviado_em = new Date(); p.origem = quem.indexOf('Size') === 0 ? 'Size' : 'Link';
  peHist_(p, quem, primeira ? 'Proposta enviada' : 'Proposta atualizada', brl_(t.total));
  obraTab_(ctx, 'PropostasEmp').update(p);
  ctcHist_(c, ctx, 'Proposta ' + (primeira ? 'recebida' : 'atualizada') + ' · ' + p.empreiteiro_nome, brl_(t.total));
  obraTab_(ctx, 'Contratacoes').update(c);
}
function ctcDesistir_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id), p = ctcPropAchar_(ctx, c, q.proposta);
  if ([CTC_ST_.rasc, CTC_ST_.cot].indexOf(c.status) < 0) throw new Error('A concorrência já foi para análise.');
  p.status = PE_ST_.des; peHist_(p, ctx.u.nome, 'Retirado da concorrência', q.motivo); obraTab_(ctx, 'PropostasEmp').update(p);
  ctcHist_(c, ctx, 'Retirado da concorrência', p.empreiteiro_nome + (q.motivo ? ' · ' + q.motivo : '')); obraTab_(ctx, 'Contratacoes').update(c);
  return { msg: p.empreiteiro_nome + ' saiu desta concorrência.' };
}
function ctcPropArquivo_(q, ctx) {
  exigirObraOuEmp_(ctx, ['contrato_ver', 'contrato_gerir']);
  const c = ctcAchar_(ctx, q.id), p = ctcPropAchar_(ctx, c, q.proposta);
  if (!p.arquivo_id) throw new Error('Esta proposta não tem arquivo.');
  const f = DriveApp.getFileById(p.arquivo_id);
  return { nome: p.arquivo_nome || f.getName(), mime: f.getMimeType(), b64: Utilities.base64Encode(f.getBlob().getBytes()) };
}

/* ---------- cliente ---------- */
function ctcEnviarCliente_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id), cli = ctcCliente_(ctx.obra.id);
  if (c.status !== CTC_ST_.cot) throw new Error('Só uma concorrência em cotação vai para o cliente.');
  if (!obraPagaCliente_(ctx.obra)) throw new Error('Nesta obra quem paga é a Size: a aprovação é só interna (use Aprovar).');
  if (!cli) throw new Error('Esta obra não tem cliente no portal com a área Contratações liberada (Portal do cliente → empreendimento).');
  const itens = ctcItens_(ctx, c.id), ok = ctcProps_(ctx, c.id).filter(p => p.status === PE_ST_.env && !ctcTotal_(itens, ctcPrecos_(p)).falta);
  if (!ok.length) throw new Error('Nenhuma proposta completa recebida ainda.');
  if (q.recomendada && !ok.some(p => String(p.id) === String(q.recomendada))) throw new Error('A proposta recomendada precisa estar completa.');
  c.recomendada = String(q.recomendada || ''); c.cli_nota = String(q.nota || '').trim().slice(0, 1500); c.cli_ajuste = '';
  c.status = CTC_ST_.cli; c.cli_enviado_em = new Date();
  ctcHist_(c, ctx, 'Enviada ao cliente', plural_(ok.length, 'proposta', 'propostas') + (c.recomendada ? ' · recomendada: ' + (ok.find(p => String(p.id) === c.recomendada) || {}).empreiteiro_nome : ''));
  obraTab_(ctx, 'Contratacoes').update(c);
  try { ctcEmailCliente_(ctx, cli, c, ok.length); } catch (e) { log_(ctx, 'email_falhou', c.id + ' · cliente · ' + e.message); }
  log_(ctx, 'ctc_cliente', c.id);
  return { msg: 'Enviada ao cliente: ele vê as propostas no portal e aprova.' };
}
function ctcEmailCliente_(ctx, cli, c, n) {
  const para = [cli.email].concat(central_('Usuarios').all().filter(u => sim_(u.ativo) && u.email && String(u.cliente_id) === String(cli.id)).map(u => u.email))
    .map(e => String(e || '').trim().toLowerCase()).filter((e, i, a) => /@/.test(e) && a.indexOf(e) === i);
  if (!para.length) return;
  const link = (cli.slug && cli.publicado_em ? cliUrl_(cli.slug) : cliUrl_('')) + '#/c/contratacao/' + encodeURIComponent(c.id) + '?o=' + encodeURIComponent(ctx.obra.id);
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1d2433;max-width:560px"><p>A Size precisa da sua aprovação para contratar <b>' + h_(c.titulo) + '</b> na obra <b>' + h_(ctx.obra.nome) + '</b>.</p>'
    + '<p>' + plural_(n, 'proposta recebida', 'propostas recebidas') + '. Compare item por item e aprove a que preferir.</p>' + botaoPortal_(link, 'Ver propostas e aprovar') + '<p style="color:#6b7280;font-size:13px">' + h_(empresa_()) + '</p></div>';
  enviar_(para.join(','), 'Contratação para aprovar · ' + c.titulo + ' · ' + ctx.obra.nome, html);
}
function ctcRecolher_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id);
  if (c.status !== CTC_ST_.cli) throw new Error('Esta contratação não está com o cliente.');
  c.status = CTC_ST_.cot; ctcHist_(c, ctx, 'Recolhida do cliente', q.motivo); obraTab_(ctx, 'Contratacoes').update(c);
  return { msg: 'Voltou para cotação (o cliente não vê mais).' };
}
/* OK final da Size: fecha a concorrência */
function ctcAprovar_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id), itens = ctcItens_(ctx, c.id), T = obraTab_(ctx, 'PropostasEmp');
  const cli = json_(c.cli_decisao_json, null);
  if (c.status === CTC_ST_.cli) throw new Error('Esperando a decisão do cliente no portal.');
  if (c.status === CTC_ST_.cot && ctcComCliente_(ctx)) throw new Error('Nesta obra quem paga é o cliente: mande para ele aprovar primeiro (Enviar ao cliente).');
  if ([CTC_ST_.cot, CTC_ST_.cliok].indexOf(c.status) < 0) throw new Error('Esta contratação não está para aprovar.');
  const id = c.status === CTC_ST_.cliok ? cli && cli.proposta : q.proposta;
  if (c.status === CTC_ST_.cliok && q.proposta && String(q.proposta) !== String(id)) throw new Error('O cliente aprovou outra proposta. Para escolher uma diferente, recolha e mande de novo para o cliente.');
  const p = ctcPropAchar_(ctx, c, id);
  if (p.status !== PE_ST_.env || ctcTotal_(itens, ctcPrecos_(p)).falta) throw new Error('A proposta escolhida não está completa.');
  ctcProps_(ctx, c.id).forEach(x => {
    if (x === p) { x.status = PE_ST_.esc; peHist_(x, ctx.u.nome, 'Escolhida'); T.update(x); }
    else if (x.status === PE_ST_.env || x.status === PE_ST_.conv) { x.status = PE_ST_.nao; peHist_(x, ctx.u.nome, 'Não escolhida'); T.update(x); }
  });
  c.status = CTC_ST_.ok; c.size_decisao_json = JSON.stringify({ proposta: String(p.id), nome: ctx.u.nome, login: ctx.u.login || '', em: agora_(), total: num_(p.total) });
  ctcHist_(c, ctx, 'Aprovada pela Size', p.empreiteiro_nome + ' · ' + brl_(p.total));
  obraTab_(ctx, 'Contratacoes').update(c);
  log_(ctx, 'ctc_aprovar', c.id + ' · ' + p.empreiteiro_nome);
  return { msg: 'Concorrência encerrada: ' + p.empreiteiro_nome + ' (' + brl_(p.total) + '). Agora gere o contrato.' };
}
function ctcCancelar_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id);
  if ([CTC_ST_.ctr, CTC_ST_.canc].indexOf(c.status) >= 0) throw new Error('Esta contratação já está ' + c.status.toLowerCase() + '.');
  if (String(q.motivo || '').trim().length < 5) throw new Error('Explique o motivo (fica registrado).');
  c.status = CTC_ST_.canc; ctcHist_(c, ctx, 'Cancelada', q.motivo); obraTab_(ctx, 'Contratacoes').update(c);
  return { msg: 'Contratação cancelada.' };
}

/* proposta aprovada → rascunho do contrato de empreiteiro (com o cliente como contratante quando é ele quem paga) */
function ctcGerarContrato_(q, ctx) {
  exigirObraOuEmp_(ctx, 'contrato_gerir');
  const c = ctcAchar_(ctx, q.id);
  if (c.status !== CTC_ST_.ok) throw new Error(c.status === CTC_ST_.ctr ? 'O contrato desta contratação já foi gerado.' : 'Aprove uma proposta antes de gerar o contrato.');
  const dec = json_(c.size_decisao_json, {}), p = ctcPropAchar_(ctx, c, dec.proposta), itens = ctcItens_(ctx, c.id), pr = ctcPrecos_(p);
  const eq = empNaObra_(ctx, p.empreiteiro), mod = ctrModelo_(ctx), cli = obraPagaCliente_(ctx.obra) ? ctcCliente_(ctx.obra.id) : null;
  const dados = Object.assign({}, mod, {
    empreiteiro: eq.codigo, objeto: c.titulo + (c.local ? ' · ' + c.local : ''), escopo: c.escopo || '', prazo_txt: p.prazo_txt || c.prazo_txt || '',
    valor_global: '', obs: ['Gerado da contratação ' + c.numero + ' (' + c.id + ').', p.pagamento_txt ? 'Pagamento proposto pelo empreiteiro: ' + p.pagamento_txt + '.' : '', p.validade_txt ? 'Validade da proposta: ' + p.validade_txt + '.' : ''].filter(Boolean).join(' '),
    itens: itens.map(i => ({ grupo: i.grupo || (i.tipo === 'indireto' ? 'Indiretos' : ''), servico: i.descricao, unidade: i.unidade, qtd: num_(i.qtd), unitario: num_(pr[String(i.id)]), orc_item: i.orc_item || '', servico_cod: i.servico_cod || '' }))
  });
  if (cli) {
    dados.contratante_nome = cli.razao_social || cli.empresa || cli.nome;
    dados.contratante_doc = cli.cnpj || '';
    if (!dados.contratante_end && cli.cidade) dados.contratante_end = cli.cidade;
  }
  CTR_DATAS_.forEach(k => { if (dados[k] === undefined) dados[k] = ''; });
  const r = ctrSalvar_(dados, ctx);
  const T = obraTab_(ctx, 'Contratos'), ct = ctrAchar_(ctx, r.id);
  ct.contratacao = c.id; T.update(ct);
  c.status = CTC_ST_.ctr; c.contrato_id = r.id; ctcHist_(c, ctx, 'Contrato gerado', 'Contrato ' + ctrRotulo_(ct)); obraTab_(ctx, 'Contratacoes').update(c);
  log_(ctx, 'ctc_contrato', c.id + ' → ' + r.id);
  return { msg: 'Rascunho do contrato ' + ctrRotulo_(ct) + ' criado com os itens e preços da proposta. Confira, cadastre a ART e mande para assinatura.', contrato: r.id };
}

/* ---------- link do empreiteiro (sem login) ---------- */
function empPropRota_(q) {
  const ctx = ctcCtxLink_(q.t);
  if (q.acao === 'emp_prop_dados') return empPropDados_(ctx);
  const L = LockService.getScriptLock();
  L.waitLock(30000);
  try {
    if (q.acao === 'emp_prop_enviar') {
      const c = ctx.ctc, p = ctx.prop;
      if (c.status !== CTC_ST_.cot) throw new Error(c.status === CTC_ST_.rasc ? 'A concorrência ainda não foi aberta.' : 'A concorrência está fechada para propostas (' + c.status.toLowerCase() + ').');
      if (p.status === PE_ST_.des) throw new Error('A sua participação nesta concorrência foi encerrada. Fale com a Size.');
      if (c.prazo_resposta && ymd_(c.prazo_resposta) && ymd_(c.prazo_resposta) < hojeYmd_()) throw new Error('O prazo para enviar proposta terminou em ' + dataTxt_(ymd_(c.prazo_resposta)) + '. Fale com a Size.');
      ctcGravarProposta_(ctx, c, p, q, 'Empreiteiro');
      return { msg: 'Proposta enviada. Obrigado! Dá para corrigir enquanto a concorrência estiver aberta.' };
    }
    if (q.acao === 'emp_prop_recusar') {
      const p = ctx.prop;
      if (ctx.ctc.status !== CTC_ST_.cot) throw new Error('A concorrência já está fechada.');
      p.status = PE_ST_.des; peHist_(p, 'Empreiteiro', 'Não vai participar', q.motivo); obraTab_(ctx, 'PropostasEmp').update(p);
      ctcHist_(ctx.ctc, ctx, 'Empreiteiro não vai participar', p.empreiteiro_nome + (q.motivo ? ' · ' + q.motivo : '')); obraTab_(ctx, 'Contratacoes').update(ctx.ctc);
      return { msg: 'Tudo bem, avisamos a Size.' };
    }
    throw new Error('Ação desconhecida.');
  } finally { L.releaseLock(); }
}
function empPropDados_(ctx) {
  const c = ctx.ctc, p = ctx.prop, itens = ctcItens_(ctx, c.id);
  if (!p.visto_em) { p.visto_em = new Date(); obraTab_(ctx, 'PropostasEmp').update(p); }
  const fase = c.status === CTC_ST_.canc ? 'cancelada' : p.status === PE_ST_.des ? 'fora' : p.status === PE_ST_.esc ? 'escolhida' : p.status === PE_ST_.nao ? 'nao_escolhida'
    : c.status === CTC_ST_.cot ? 'aberta' : c.status === CTC_ST_.rasc ? 'rascunho' : 'analise';
  return {
    empresa: empresa_(), obra: { nome: ctx.obra.nome, endereco: ctx.obra.endereco || '' }, fase: fase,
    contratacao: { numero: c.numero, titulo: c.titulo, escopo: c.escopo || '', local: c.local || '', frente: c.frente || '', prazo_txt: c.prazo_txt || '', prazo_resposta: ymd_(c.prazo_resposta) },
    itens: itens.map(i => ({ id: String(i.id), grupo: String(i.grupo || ''), descricao: i.descricao, unidade: i.unidade, qtd: num_(i.qtd), tipo: i.tipo || 'medido', obs: String(i.obs || '') })),
    proposta: { empreiteiro: p.empreiteiro_nome, status: p.status, enviado_em: fmtVal_(p.enviado_em), precos: ctcPrecos_(p), total: num_(p.total), prazo_txt: String(p.prazo_txt || ''), pagamento_txt: String(p.pagamento_txt || ''), validade_txt: String(p.validade_txt || ''), obs: String(p.obs || ''), arquivo_nome: String(p.arquivo_nome || '') }
  };
}

/* ---------- portal do cliente ---------- */
const CTC_CLI_VE_ = [CTC_ST_.cli, CTC_ST_.cliok, CTC_ST_.ok, CTC_ST_.ctr];
function cliCtcListar_(q, ctx) {
  const C = obraTab_(ctx, 'Contratacoes').all().filter(c => CTC_CLI_VE_.indexOf(c.status) >= 0 || (c.status === CTC_ST_.cot && c.cli_enviado_em));
  const I = obraTab_(ctx, 'ContratacaoItens').all().filter(i => !/^n/i.test(String(i.ativo))), P = obraTab_(ctx, 'PropostasEmp').all();
  return { contratacoes: C.map(c => {
    const r = ctcResumo_(ctx, c, I.filter(i => String(i.contratacao) === String(c.id)), P.filter(p => String(p.contratacao) === String(c.id)));
    r.situacao = c.status === CTC_ST_.cli ? 'Para aprovar' : c.status === CTC_ST_.cot ? 'Em ajuste pela Size' : c.status === CTC_ST_.cliok ? 'Aprovada por você' : c.status === CTC_ST_.ok ? 'Fechada' : 'Contratada';
    r.ass_pendente = !!(c.contrato_id && assPendenteCliente_(ctx, 'contrato_emp', c.contrato_id));
    return r;
  }).sort((a, b) => (b.situacao === 'Para aprovar') - (a.situacao === 'Para aprovar') || String(b.atualizado_em).localeCompare(String(a.atualizado_em))) };
}
function cliCtcAchar_(ctx, id) {
  const c = ctcAchar_(ctx, id);
  if (CTC_CLI_VE_.indexOf(c.status) < 0 && !(c.status === CTC_ST_.cot && c.cli_enviado_em)) throw new Error('Esta contratação não está disponível.');
  return c;
}
function cliCtc_(q, ctx) {
  const c = cliCtcAchar_(ctx, q.id), itens = ctcItens_(ctx, c.id);
  const props = ctcProps_(ctx, c.id).filter(p => [PE_ST_.env, PE_ST_.esc, PE_ST_.nao].indexOf(p.status) >= 0 && !ctcTotal_(itens, ctcPrecos_(p)).falta)
    .map(p => { const r = ctcPropPub_(p, itens, false); delete r.historico; delete r.email; delete r.telefone; r.recomendada = String(p.id) === String(c.recomendada); return r; })
    .sort((a, b) => a.total - b.total);
  let ass = null;
  if (c.contrato_id) { const a = assDoDoc_(ctx, 'contrato_emp', c.contrato_id); if (a) ass = assPubCli_(a, ctx); }
  return {
    id: String(c.id), numero: c.numero, titulo: c.titulo, escopo: c.escopo || '', local: c.local || '', frente: c.frente || '', prazo_txt: c.prazo_txt || '', status: c.status,
    pode_decidir: c.status === CTC_ST_.cli, nota: c.cli_nota || '', enviado_em: fmtVal_(c.cli_enviado_em), decisao: json_(c.cli_decisao_json, null), ajuste: c.cli_ajuste || '', size: json_(c.size_decisao_json, null),
    itens: itens.map(i => ({ id: String(i.id), grupo: String(i.grupo || ''), descricao: i.descricao, unidade: i.unidade, qtd: num_(i.qtd), tipo: i.tipo || 'medido' })), propostas: props, assinatura: ass,
    obra: { nome: ctx.obra.nome }
  };
}
function cliCtcAprovar_(q, ctx) {
  const c = cliCtcAchar_(ctx, q.id);
  if (c.status !== CTC_ST_.cli) throw new Error('Esta contratação não está mais aguardando a sua aprovação.');
  const nome = String(q.nome || '').trim();
  if (nome.length < 5) throw new Error('Informe o seu nome completo para registrar a aprovação.');
  if (!q.concordo) throw new Error('Confirme que leu as propostas e aprova a escolhida.');
  const itens = ctcItens_(ctx, c.id), p = ctcPropAchar_(ctx, c, q.proposta);
  if (p.status !== PE_ST_.env || ctcTotal_(itens, ctcPrecos_(p)).falta) throw new Error('Esta proposta não está disponível.');
  c.cli_decisao_json = JSON.stringify({ proposta: String(p.id), empreiteiro: p.empreiteiro_nome, total: num_(p.total), nome: nome.slice(0, 120), login: ctx.u.login, usuario: ctx.u.nome, em: agora_() });
  c.status = CTC_ST_.cliok; c.cli_ajuste = '';
  ctcHist_(c, ctx, 'Aprovada pelo cliente', nome + ' · ' + p.empreiteiro_nome + ' ' + brl_(p.total));
  obraTab_(ctx, 'Contratacoes').update(c);
  log_(ctx, 'cli_ctc_aprovar', c.id + ' · ' + p.empreiteiro_nome);
  return { msg: 'Aprovado. A Size foi avisada e prepara o contrato para você assinar aqui no portal.' };
}
function cliCtcAjuste_(q, ctx) {
  const c = cliCtcAchar_(ctx, q.id);
  if (c.status !== CTC_ST_.cli) throw new Error('Esta contratação não está mais aguardando a sua aprovação.');
  const m = String(q.motivo || '').trim();
  if (m.length < 5) throw new Error('Diga o que precisa ajustar.');
  c.cli_ajuste = m.slice(0, 1500); c.status = CTC_ST_.cot;
  ctcHist_(c, ctx, 'Cliente pediu ajuste', m);
  obraTab_(ctx, 'Contratacoes').update(c);
  return { msg: 'Pedido de ajuste enviado à Size.' };
}

/* ---------- avisos (Size): proposta recebida, decisão do cliente, contrato para gerar ---------- */
function notifCtc_(c, add) {
  if (!(pode_(c, 'contrato_gerir') || nivelEmp_(c.u) === 'Gerir')) return;
  const P = obraTab_(c, 'PropostasEmp').all(), limite = Date.now() - 10 * 864e5;
  obraTab_(c, 'Contratacoes').all().forEach(x => {
    const rota = '#/ctc/' + encodeURIComponent(x.id), base = { numero: x.numero, rota: rota, resumo: x.titulo };
    if (x.status === CTC_ST_.cot) P.filter(p => String(p.contratacao) === String(x.id) && p.status === PE_ST_.env && p.enviado_em instanceof Date && p.enviado_em.getTime() > limite)
      .forEach(p => add(Object.assign({ id: 'ctc|' + p.id + '|' + fmtVal_(p.enviado_em), etapa: 'ctc_proposta', texto: 'Proposta de ' + p.empreiteiro_nome + ': ' + brl_(p.total), quando: fmtVal_(p.enviado_em) }, base)));
    if (x.status === CTC_ST_.cot && x.cli_ajuste) add(Object.assign({ id: 'ctc|aj|' + x.id + '|' + String(x.cli_ajuste).length, etapa: 'ctc_cliente', texto: 'Cliente pediu ajuste: ' + String(x.cli_ajuste).slice(0, 100), quando: fmtVal_(x.atualizado_em) }, base));
    if (x.status === CTC_ST_.cliok) add(Object.assign({ id: 'ctc|ok|' + x.id, etapa: 'ctc_cliente', texto: 'Cliente aprovou: ' + (json_(x.cli_decisao_json, {}).empreiteiro || '') + ' — dê o OK da Size', quando: fmtVal_(x.atualizado_em) }, base));
    if (x.status === CTC_ST_.ok) add(Object.assign({ id: 'ctc|ctr|' + x.id, etapa: 'ctc_cliente', texto: 'Concorrência fechada — gerar o contrato', quando: fmtVal_(x.atualizado_em) }, base));
  });
  // contrato vigente que vence em até 15 dias (ou já venceu e continua vigente)
  obraTab_(c, 'Contratos').all().filter(x => x.status === CTR_ST_.vig && x.vigencia_fim).forEach(x => {
    const d = diasAte_(x.vigencia_fim instanceof Date ? x.vigencia_fim : dataDe_(ymd_(x.vigencia_fim)));
    if (d === null || d > 15) return;
    add({ id: 'ctrv|' + x.id + '|' + (d < 0 ? 'venc' : 'vence'), etapa: 'ctr_vence', numero: ctrRotulo_(x), rota: '#/ctr/' + encodeURIComponent(x.id), resumo: x.empreiteiro_nome,
      texto: d < 0 ? 'Contrato ' + ctrRotulo_(x) + ' venceu há ' + (-d) + ' dia(s) e continua vigente' : 'Contrato ' + ctrRotulo_(x) + ' vence em ' + d + ' dia(s)', prioridade: d < 0 ? 'Alta' : '', quando: fmtVal_(x.vigencia_fim) });
  });
}
