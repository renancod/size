/**
 * Fluxo do pedido. Três campos controlam a situação:
 *  status : Aberto → Em cotação → Aguardando aprovação → Aprovado → Concluído  (ou Cancelado)
 *  entrega: Bloqueada (direto, antes de pagar) → Aguardando liberação → Entrega liberada → Recebido parcial → Recebido
 *  fin    : Aguardando pagamento (direto) | Aguardando NF → A pagar (faturado) → Pago
 *
 * Regras:
 *  - Definir a compra exige o mínimo de orçamentos de fornecedores diferentes (Config); exceção só com justificativa de quem aprova.
 *  - Faturamento direto: aprovado → financeiro paga → libera entrega → recebe.
 *  - Faturado (ex: 30 dias): aprovado → libera entrega → recebe; quando chega a NF → financeiro (A pagar).
 *  - Concluído = tudo recebido + pago.
 */
const ST_ABERTOS = ['Aberto', 'Em cotação'];

function situacao_(p) {
  if (p.status !== 'Aprovado') return p.status || 'Aberto';
  if (p.fin === 'Aguardando pagamento') return 'Aguardando pagamento';
  if (p.entrega === 'Aguardando liberação') return 'Liberar entrega';
  if (p.entrega === 'Entrega liberada' || p.entrega === 'Recebido parcial') return p.entrega;
  if (p.fin === 'A pagar') return 'A pagar';
  if (p.fin === 'Aguardando NF') return 'Aguardando NF';
  return p.entrega || 'Aprovado';
}

function minOrc_(valor) {
  const c = config_();
  let min = num_(c.MIN_ORCAMENTOS) || 1;
  String(c.REGRAS_ORCAMENTO || '').split(/[;\n]/).forEach(f => {
    const a = f.split(':');
    if (a.length === 2 && num_(valor) >= num_(a[0]) && num_(a[1]) > min) min = num_(a[1]);
  });
  return min;
}

function hist_(p, ctx, txt) {
  p.historico = agora_() + ' · ' + ctx.u.nome + ' — ' + txt + (p.historico ? '\n' + p.historico : '');
}
function salvar_(ctx, p) {
  p.atualizado_em = new Date();
  obraTab_(ctx, 'Pedidos').update(p);
}
function achar_(ctx, numero) {
  const p = obraTab_(ctx, 'Pedidos').all().find(x => String(x.numero) === String(numero));
  if (!p) throw new Error('Pedido ' + numero + ' não encontrado nesta obra.');
  return p;
}
function veTodos_(ctx) {
  return pode_(ctx, ['pedido_ver_todos', 'financeiro', 'compras_cotar', 'compras_definir', 'compras_aprovar', 'compras_liberar', 'pedido_receber']);
}
/* quem só cuida do material (almoxarife/estoque, solicitante) não vê valores nem pedidos já recebidos */
function veValores_(ctx) {
  return pode_(ctx, ['financeiro', 'compras_cotar', 'compras_definir', 'compras_aprovar', 'compras_liberar']);
}
const CAMPOS_VALOR_ = ['valor_total', 'prazo_fat', 'vencimento', 'forma_pagto', 'pago_em', 'excecao_orc', 'nf_valor', 'parcelas'];
const ARQ_VALOR_ = ['ORC', 'COMPROVANTE', 'BOLETO', 'OC'];
const tiraValores_ = s => String(s).replace(/R\$\s?-?\d[\d.]*(,\d+)?/g, 'R$ •••');
function semValores_(o) {
  CAMPOS_VALOR_.forEach(k => { if (k in o) o[k] = ''; });
  if (o.historico) o.historico = tiraValores_(o.historico);
  if (o.nf_alerta) o.nf_alerta = tiraValores_(o.nf_alerta);
  if (o.cli_decisao_json) { try { const d = JSON.parse(o.cli_decisao_json); delete d.valor; delete d.parcelas; if (d.condicao) d.condicao = tiraValores_(d.condicao); o.cli_decisao_json = JSON.stringify(d); } catch (e) { o.cli_decisao_json = ''; } }
  return o;
}
function encerradoParaEstoque_(p) {
  return p.entrega === 'Recebido' || p.status === 'Concluído' || p.status === 'Cancelado';
}
function itensDe_(ctx, numero) {
  return obraTab_(ctx, 'Itens').all().filter(i => String(i.pedido) === String(numero)).sort((a, b) => a.item - b.item);
}
function fechar_(ctx, p) {
  if (p.status === 'Aprovado' && p.entrega === 'Recebido' && (p.fin === 'Pago' || p.fin === 'Cliente')) {
    p.status = 'Concluído';
    hist_(p, ctx, p.fin === 'Cliente' ? 'Pedido concluído (recebido; pagamento pelo cliente)' : 'Pedido concluído (recebido e pago)');
  }
}

/* ---------- leitura ---------- */
function obraDados_(q, ctx) {
  const c = config_();
  return {
    obra: { id: String(ctx.obra.id), nome: ctx.obra.nome, sigla: ctx.obra.sigla, endereco: ctx.obra.endereco },
    permissoes: ctx.admin ? Object.keys(PERMISSOES) : ctx.perms,
    materiais: obraTab_(ctx, 'Materiais').all().map(pub_),
    fornecedores: obraTab_(ctx, 'Fornecedores').all().map(pub_).map(f => ctx.admin || pode_(ctx, ['compras_cotar', 'compras_definir', 'compras_aprovar', 'compras_liberar', 'cad_fornecedores', 'financeiro']) ? f : { codigo: f.codigo, nome: f.nome, ativo: f.ativo }),
    frentes: obraTab_(ctx, 'Frentes').all().map(pub_).map(f => ctx.admin || pode_(ctx, ['orc_ver', 'orc_gerir']) ? f : (r => { ['preco', 'custo_direto', 'adm_local', 'indiretas', 'tributos', 'contrato'].forEach(k => delete r[k]); return r; })(Object.assign({}, f))),
    unidades: central_('Unidades').all().map(r => String(r.unidade).trim()).filter(Boolean),
    gerenciada: (g => g ? { cliente: g.cli.nome } : null)(obraGerenciada_(ctx.obra.id)),
    regras: { min: num_(c.MIN_ORCAMENTOS) || 1, faixas: String(c.REGRAS_ORCAMENTO || ''), prazo: num_(c.PRAZO_FATURADO_PADRAO) || 30 }
  };
}

/* a lista completa da obra fica na memória do Google (Db.gs memoria_) e renova a cada gravação na planilha da obra;
 * o recorte de cada pessoa (só os seus, sem valores) é feito depois */
function pedidosListar_(q, ctx) {
  const todos = veTodos_(ctx), valores = veValores_(ctx);
  const lista = memoria_('ss' + ctx.ss.getId(), 'pedidos', () => {
    const its = {}, orcs = {};
    obraTab_(ctx, 'Itens').all().forEach(i => { (its[i.pedido] = its[i.pedido] || []).push(i); });
    obraTab_(ctx, 'Orcamentos').all().forEach(o => { (orcs[o.pedido] = orcs[o.pedido] || {})[o.fornecedor_cod || o.fornecedor] = 1; });
    return obraTab_(ctx, 'Pedidos').all().slice(-2000).reverse().map(p => {
      const o = pub_(p);
      delete o.historico;
      o.situacao = situacao_(p);
      o.n_orc = Object.keys(orcs[p.numero] || {}).length;
      o.itens = (its[p.numero] || []).sort((a, b) => a.item - b.item)
        .map(i => ({ item: i.item, descricao: i.descricao, unidade: i.unidade, qtd: i.qtd, qtd_recebida: i.qtd_recebida || 0 }));
      return o;
    });
  });
  return {
    todos: todos,
    valores: valores,
    pedidos: lista.filter(p => (todos || String(p.solicitante_id) === String(ctx.u.id)) && (valores || !encerradoParaEstoque_(p)))
      .map(o => { if (!valores) { semValores_(o); o.fin = ''; } return o; })
  };
}

function pedidoDetalhe_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (!veTodos_(ctx) && String(p.solicitante_id) !== String(ctx.u.id)) throw new Error('Você só pode ver os seus pedidos.');
  const valores = veValores_(ctx);
  const o = pub_(p);
  o.situacao = situacao_(p);
  if (!valores) { semValores_(o); o.fin = ''; }
  const orcs = obraTab_(ctx, 'Orcamentos').all().filter(x => x.pedido === p.numero);
  return {
    valores: valores,
    pedido: o,
    itens: itensDe_(ctx, p.numero).map(i => { const r = pub_(i); if (!valores) r.valor_unit = ''; return r; }),
    orcamentos: valores ? orcs.map(pub_) : [],
    fornecedores_orcados: Object.keys(orcs.reduce((a, x) => { a[x.fornecedor_cod || x.fornecedor] = 1; return a; }, {})).length,
    minimo: minOrc_(p.valor_total || Math.max.apply(null, [0].concat(orcs.map(x => num_(x.valor))))),
    arquivos: obraTab_(ctx, 'Arquivos').all().filter(x => x.pedido === p.numero && (valores || ARQ_VALOR_.indexOf(x.tipo) < 0)).map(pub_).reverse(),
    recebimentos: obraTab_(ctx, 'Recebimentos').all().filter(x => x.pedido === p.numero).map(pub_).reverse()
  };
}

/* ---------- abertura ---------- */
function pedidoCriar_(q, ctx) {
  const itens = (q.itens || []).filter(i => String(i.descricao || '').trim() && num_(i.qtd) > 0);
  if (!itens.length) throw new Error('Adicione pelo menos um material com quantidade.');
  const T = obraTab_(ctx, 'Pedidos');
  const numero = T.proxCodigo('numero', ctx.obra.sigla + '-', 4);
  const p = {
    numero: numero, criado_em: new Date(), solicitante_id: ctx.u.id, solicitante: ctx.u.nome,
    frente: q.frente || '', prioridade: q.prioridade || 'Normal', necessidade: dataDe_(q.necessidade),
    observacoes: String(q.observacoes || '').trim(), motivo: String(q.motivo || '').trim().slice(0, 500), status: 'Aberto', entrega: '', fin: '', atualizado_em: new Date()
  };
  // obra gerenciada (cliente autoriza as compras): requisição de quem não aprova compras passa antes pela autorização da Size
  const precisaAut = !pode_(ctx, 'compras_aprovar') && !!obraGerenciada_(ctx.obra.id);
  if (precisaAut) p.status = 'Aguardando autorização';
  hist_(p, ctx, 'Pedido aberto com ' + itens.length + ' item(ns)' + (precisaAut ? ' · aguardando autorização para cotar' : ''));
  T.insert(p);
  obraTab_(ctx, 'Itens').insertMany(itens.map((i, k) => ({
    pedido: numero, item: k + 1, material_cod: i.material_cod || '', descricao: String(i.descricao).trim(),
    unidade: i.unidade || '', qtd: num_(i.qtd), qtd_recebida: 0, valor_unit: ''
  })));
  log_(ctx, 'pedido_criar', numero);
  return { msg: 'Pedido ' + numero + (precisaAut ? ' aberto. Aguarda a autorização para cotar.' : ' aberto.'), numero: numero };
}

/* ---------- cotação ---------- */
function pedidoCotar_(q, ctx) {
  const nums = [].concat(q.numeros || []).map(String);
  const ps = obraTab_(ctx, 'Pedidos').all().filter(p => nums.indexOf(String(p.numero)) >= 0);
  if (!ps.length) throw new Error('Nenhum pedido selecionado.');
  ps.forEach(p => {
    if (ST_ABERTOS.indexOf(p.status) < 0) throw new Error('Pedido ' + p.numero + ' está em "' + situacao_(p) + '": não dá para pedir cotação.');
  });
  const F = obraTab_(ctx, 'Fornecedores'), cods = [].concat(q.fornecedores || []).map(String);
  const fs = F.all().filter(f => cods.indexOf(String(f.codigo)) >= 0);
  if (!fs.length) throw new Error('Escolha ao menos um fornecedor.');
  const emails = q.emails || {}, ok = [], sem = [];
  fs.forEach(f => {
    const novo = String(emails[f.codigo] || '').trim();
    if (novo && !f.email) { f.email = novo; F.update(f); }
    if (!f.email) { sem.push(f.nome); return; }
    emailCotacao_(ctx, f, ps, q);
    ok.push(f.nome);
  });
  const todos = fs.map(f => f.nome);
  ps.forEach(p => {
    pastaPedido_(ctx, p);
    p.status = 'Em cotação';
    p.cotado_a = (p.cotado_a ? p.cotado_a + ' | ' : '') + todos.join(', ') + ' (' + hoje_() + ')';
    p.cotado_cods = String(p.cotado_cods || '').split(',').filter(Boolean).concat(fs.map(f => String(f.codigo))).filter((c, i, a) => a.indexOf(c) === i).join(',');
    hist_(p, ctx, 'Cotação enviada a ' + todos.join(', ') + (sem.length ? ' (sem e-mail, por link/WhatsApp: ' + sem.join(', ') + ')' : ''));
    salvar_(ctx, p);
  });
  log_(ctx, 'pedido_cotar', nums.join(',') + ' → ' + todos.join(','));
  return {
    msg: (ok.length ? 'Cotação enviada por e-mail a ' + ok.join(', ') + '.' : '') + (sem.length ? ' Sem e-mail: envie o link pelo WhatsApp a ' + sem.join(', ') + '.' : ''),
    links: fs.map(f => ({ codigo: f.codigo, nome: f.nome, telefone: f.telefone, email: f.email, url: linkFornecedor_(ctx, f.codigo, nums) }))
  };
}

function orcamentoSalvar_(q, ctx) {
  const p = achar_(ctx, q.pedido);
  if (ST_ABERTOS.indexOf(p.status) < 0) throw new Error('Orçamentos só podem ser registrados antes de definir a compra.');
  const O = obraTab_(ctx, 'Orcamentos');
  let o = q.id ? O.all().find(x => String(x.id) === String(q.id) && x.pedido === p.numero) : null;
  const f = obraTab_(ctx, 'Fornecedores').all().find(x => String(x.codigo) === String(q.fornecedor_cod));
  if (!f) throw new Error('Escolha o fornecedor do orçamento.');
  const novo = !o;
  if (novo) {
    if (!q.arquivo || !q.arquivo.b64) throw new Error('Anexe o PDF ou a foto do orçamento.');
    o = { id: Utilities.getUuid().slice(0, 8), pedido: p.numero, origem: 'manual', recebido_em: new Date(), registrado_por: ctx.u.nome };
  }
  o.fornecedor_cod = f.codigo;
  o.fornecedor = f.nome;
  const op = lerOpcoes_(q);
  o.valor = op ? op.valor : q.valor === '' || q.valor == null ? '' : valorDigitado_(q.valor);
  o.prazo_entrega = String(q.prazo_entrega || '').trim();
  o.condicao = op ? op.condicao : String(q.condicao || '').trim();
  o.opcoes_json = op ? JSON.stringify(op.opcoes) : '';
  if (q.arquivo && q.arquivo.b64) {
    const a = salvarArquivo_(ctx, p, 'ORC', q.arquivo, 'orçamento');
    o.arquivo_id = a.file_id;
    o.arquivo_url = a.url;
  }
  if (novo) O.insert(o); else O.update(o);
  if (p.status === 'Aberto') p.status = 'Em cotação';
  hist_(p, ctx, (novo ? 'Orçamento registrado: ' : 'Orçamento atualizado: ') + f.nome + (o.valor !== '' ? ' ' + brl_(o.valor) : ''));
  salvar_(ctx, p);
  return { msg: 'Orçamento de ' + f.nome + ' salvo.' };
}

function orcamentoExcluir_(q, ctx) {
  const p = achar_(ctx, q.pedido);
  if (ST_ABERTOS.indexOf(p.status) < 0) throw new Error('A compra já foi definida; não dá para excluir orçamentos.');
  const O = obraTab_(ctx, 'Orcamentos'), o = O.all().find(x => String(x.id) === String(q.id) && x.pedido === p.numero);
  if (!o) throw new Error('Orçamento não encontrado.');
  O.removeWhere(x => x === o);
  hist_(p, ctx, 'Orçamento excluído: ' + o.fornecedor + ' (o arquivo continua na pasta do Drive)');
  salvar_(ctx, p);
  return { msg: 'Orçamento excluído.' };
}

/* ---------- definição e aprovação ---------- */
function pedidoDefinir_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (ST_ABERTOS.indexOf(p.status) < 0) throw new Error('Pedido está em "' + situacao_(p) + '".');
  const orcs = obraTab_(ctx, 'Orcamentos').all().filter(x => x.pedido === p.numero);
  const o = orcs.find(x => String(x.id) === String(q.orcamento));
  if (!o) throw new Error('Escolha o orçamento vencedor.');
  const valor = valorDigitado_(q.valor !== '' && q.valor != null ? q.valor : o.valor);
  if (!(valor > 0)) throw new Error('Informe o valor total da compra.');

  const nForn = Object.keys(orcs.reduce((a, x) => { a[x.fornecedor_cod || x.fornecedor] = 1; return a; }, {})).length;
  const min = minOrc_(valor);
  let exc = '';
  if (nForn < min) {
    exc = String(q.excecao || '').trim();
    if (!exc) throw new Error('Para ' + brl_(valor) + ' são necessários ' + min + ' orçamentos de fornecedores diferentes (há ' + nForn + '). Registre mais orçamentos ou justifique a exceção.');
    if (!pode_(ctx, 'compras_aprovar')) throw new Error('Só quem aprova compras pode liberar exceção à regra de orçamentos.');
  }

  const direto = q.condicao === 'Faturamento direto';
  p.fornecedor_cod = o.fornecedor_cod;
  p.fornecedor = o.fornecedor;
  p.valor_total = valor;
  p.condicao = direto ? 'Faturamento direto' : 'Faturado';
  const pz = parseInt(q.prazo_fat, 10);   // 0 dias (vence na emissão da nota) é prazo válido, não "vazio"
  p.prazo_fat = direto ? '' : (isNaN(pz) || pz < 0 ? (num_(config_().PRAZO_FATURADO_PADRAO) || 30) : pz);
  p.devolvido_em = ''; p.devolvido_motivo = '';
  p.previsao = dataDe_(q.previsao);
  p.excecao_orc = exc ? exc + ' (' + ctx.u.nome + ', ' + hoje_() + ')' : '';
  const vals = q.valores || {};
  const I = obraTab_(ctx, 'Itens');
  itensDe_(ctx, p.numero).forEach(i => {
    if (vals[i.item] !== undefined && vals[i.item] !== '') { i.valor_unit = num_(vals[i.item]); I.update(i); }
  });
  p.status = 'Aguardando aprovação';
  hist_(p, ctx, 'Compra definida: ' + p.fornecedor + ' ' + brl_(valor) + ' · ' + p.condicao + (p.prazo_fat !== '' ? ' ' + p.prazo_fat + ' dias' : '') +
    (exc ? ' · EXCEÇÃO à regra de ' + min + ' orçamentos: ' + exc : ''));
  if (q.aprovar && pode_(ctx, 'compras_aprovar')) aprovar_(ctx, p);
  salvar_(ctx, p);
  let avisado = false;
  if (p.status === 'Aguardando aprovação') avisarAprovadores_(ctx, p);
  else if (q.avisar !== false) avisado = avisarAprovacao_(ctx, p);
  log_(ctx, 'pedido_definir', p.numero + ' ' + p.fornecedor + ' ' + valor);
  return { msg: p.status === 'Aprovado' ? 'Compra definida e aprovada.' + msgOc_(p, avisado) : 'Compra definida. Aguardando aprovação.' };
}
const msgOc_ = (p, avisado) => avisado ? ' Ordem de compra enviada a ' + p.fornecedor + '.' : ' Fornecedor sem e-mail: a ordem de compra está nos arquivos do pedido para enviar pelo WhatsApp.';

function aprovar_(ctx, p) {
  p.status = 'Aprovado';
  p.aprovado_por = ctx.u.nome;
  p.aprovado_em = new Date();
  if (p.condicao === 'Faturamento direto') {
    p.fin = 'Aguardando pagamento';
    p.entrega = 'Bloqueada';
    hist_(p, ctx, 'Compra aprovada → financeiro (faturamento direto: pagar antes de liberar a entrega)');
    avisarFinanceiro_(ctx, p, 'Pagamento antecipado (faturamento direto)');
  } else {
    p.fin = p.nf_numero ? 'A pagar' : 'Aguardando NF';
    // pedido migrado que já teve a entrega liberada no sistema antigo não volta para "liberar"
    p.entrega = p.liberado_em ? 'Entrega liberada' : 'Aguardando liberação';
    hist_(p, ctx, 'Compra aprovada → ' + (p.liberado_em ? 'entrega já estava liberada' : 'pronta para liberar entrega') + ' (faturado ' + p.prazo_fat + ' dias)');
  }
}

function pedidoAprovar_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aguardando aprovação') throw new Error('Pedido não está aguardando aprovação.');
  aprovar_(ctx, p);
  salvar_(ctx, p);
  const avisado = q.avisar !== false && avisarAprovacao_(ctx, p);
  log_(ctx, 'pedido_aprovar', p.numero);
  return { msg: 'Compra aprovada.' + (q.avisar !== false ? msgOc_(p, avisado) : '') };
}

function pedidoDevolver_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aguardando aprovação') throw new Error('Pedido não está aguardando aprovação.');
  const motivo = String(q.motivo || '').trim();
  if (!motivo) throw new Error('Informe o motivo.');
  const forn = p.fornecedor, valor = p.valor_total;
  ['fornecedor_cod', 'fornecedor', 'valor_total', 'condicao', 'prazo_fat', 'previsao', 'excecao_orc'].forEach(k => { p[k] = ''; });
  p.status = 'Em cotação';
  // só ficam gravados se a aba Pedidos tiver as colunas devolvido_em/devolvido_motivo (aviso do sino em Notificacoes.gs)
  p.devolvido_em = new Date();
  p.devolvido_motivo = motivo;
  hist_(p, ctx, 'Devolvido para cotação: ' + motivo);
  salvar_(ctx, p);
  const avisado = avisarDevolucao_(ctx, p, motivo, forn, valor);
  log_(ctx, 'pedido_devolver', p.numero + ' ' + motivo);
  return { msg: 'Pedido voltou para cotação.' + (avisado ? ' Compras foi avisado por e-mail.' : '') };
}

/* compra devolvida pelo aprovador: quem define compras recebe o motivo por e-mail (o sino sozinho não mostrava) */
function avisarDevolucao_(ctx, p, motivo, forn, valor) {
  const us = central_('Usuarios').all().filter(u => sim_(u.ativo) && u.email && String(u.id) !== String(ctx.u.id) && !sim_(u.admin) &&
    (permsDe_(u, ctx.obra.id) || []).indexOf('compras_definir') >= 0);
  if (!us.length) return false;
  const c = config_();
  const url = c.APP_URL ? String(c.APP_URL).replace(/\/?$/, '/') + '?obra=' + encodeURIComponent(ctx.obra.id) + '#/pedido/' + encodeURIComponent(p.numero) : '';
  const intro = h_(ctx.u.nome) + ' <b>devolveu a compra</b> abaixo para cotação.<br>Motivo: <b>' + h_(motivo) + '</b>' +
    (forn ? '<br>Compra que estava definida: ' + h_(forn) + (num_(valor) > 0 ? ' · ' + brl_(valor) : '') : '') +
    (url ? '<br><a href="' + url + '">Abrir no app para refazer a compra</a>' : '');
  try {
    enviar_(us.map(u => u.email).join(','), 'Devolvido · ' + ctx.obra.nome + ' ' + tag_([p]), emailHtml_('Compra devolvida pelo aprovador', intro, linhasEmail_(ctx, [p]), true));
    return true;
  } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · devolução · ' + e.message); return false; }
}

/* ---------- financeiro ---------- */
function pedidoPagar_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aprovado' || ['Aguardando pagamento', 'A pagar'].indexOf(p.fin) < 0) throw new Error('Este pedido não está aguardando pagamento.');
  if (!q.comprovante || !q.comprovante.b64) throw new Error('Anexe o comprovante de pagamento.');
  const a = salvarArquivo_(ctx, p, 'COMPROVANTE', q.comprovante, 'financeiro');
  const antecipado = p.fin === 'Aguardando pagamento';
  p.fin = 'Pago';
  p.pago_em = dataDe_(q.data) || new Date();
  p.pago_por = ctx.u.nome;
  p.forma_pagto = String(q.forma || '').trim();
  // faturamento direto: o comprovante já libera a entrega
  if (antecipado) { p.entrega = 'Entrega liberada'; p.liberado_em = new Date(); }
  hist_(p, ctx, 'Pagamento registrado' + (p.forma_pagto ? ' (' + p.forma_pagto + ')' : '') + (antecipado ? ' → entrega liberada' : ''));
  fechar_(ctx, p);
  salvar_(ctx, p);
  let avisado = false;
  if (antecipado && q.avisar !== false) {
    avisado = emailFornecedor_(ctx, p, 'Pagamento Size', 'Pagamento efetuado — entrega liberada',
      'Prezados, o pagamento do pedido abaixo foi efetuado' + (p.forma_pagto ? ' via <b>' + h_(p.forma_pagto) + '</b>' : '') +
      ' e a <b>entrega está liberada</b> na obra <b>' + h_(ctx.obra.nome) + '</b>' + (ctx.obra.endereco ? ' (' + h_(ctx.obra.endereco) + ')' : '') + '. Segue o comprovante em anexo.',
      [DriveApp.getFileById(a.file_id).getBlob()]);
  } else if (q.avisar !== false) {
    // faturado: o fornecedor também recebe o comprovante
    avisado = emailFornecedor_(ctx, p, 'Pagamento Size', 'Pagamento efetuado',
      'Prezados, o pagamento do pedido abaixo' + (p.nf_numero && p.nf_numero !== 's/ nº' ? ' (nota fiscal ' + h_(p.nf_numero) + ')' : '') + ' foi efetuado' +
      (p.forma_pagto ? ' via <b>' + h_(p.forma_pagto) + '</b>' : '') + '. Segue o comprovante em anexo. Obrigado!', [DriveApp.getFileById(a.file_id).getBlob()], true);
  }
  log_(ctx, 'pedido_pagar', p.numero);
  return { msg: 'Pagamento registrado.' + (antecipado ? ' Entrega liberada' + (avisado ? ' e fornecedor avisado com o comprovante.' : '. Fornecedor sem e-mail: envie o link pelo WhatsApp.') : avisado ? ' Comprovante enviado ao fornecedor.' : '') };
}

/* entrega: a nota veio num recebimento. Outra nota (número diferente) de uma entrega parcial não substitui a anterior:
 * os números ficam juntos ("1001, 1002") e, se o pedido faturado já estava pago, volta para "a pagar" e avisa o financeiro.
 * Sem entrega (Corrigir NF, portal do fornecedor) continua substituindo o número. */
function registrarNF_(ctx, p, numero, data, entrega) {
  const novo = String(numero || '').trim();
  const nfs = String(p.nf_numero || '').split(/\s*,\s*/).filter(x => x && x !== 's/ nº');
  const outra = !!(entrega && novo && nfs.length && nfs.indexOf(novo) < 0);
  const reabre = outra && p.condicao === 'Faturado' && p.fin === 'Pago';
  const repetida = !!(entrega && novo && nfs.length > 1 && nfs.indexOf(novo) >= 0);   // mesma nota de novo: não desfaz a lista
  const emAberto = (outra && p.fin === 'A pagar') || repetida;
  p.nf_numero = outra ? nfs.concat(novo).join(', ') : repetida ? nfs.join(', ') : (novo || p.nf_numero || 's/ nº');
  p.nf_em = dataDe_(data) || new Date();
  if (p.condicao === 'Faturado') {
    const v = new Date(p.nf_em.getTime());
    v.setDate(v.getDate() + (num_(p.prazo_fat) || 0));
    // nota anterior ainda não paga: fica o vencimento mais cedo
    const ant = p.vencimento ? new Date(p.vencimento) : null;
    if (!(emAberto && ant && !isNaN(ant.getTime()) && ant < v)) p.vencimento = v;
  }
  if (reabre) p.fin = 'A pagar';
  const encaminha = p.fin === 'Aguardando NF';
  if (encaminha) p.fin = 'A pagar';
  const venc = p.vencimento ? Utilities.formatDate(new Date(p.vencimento), tz_(), 'dd/MM/yyyy') : '-';
  hist_(p, ctx, 'Nota fiscal ' + (outra ? novo + ' (nova nota de entrega parcial)' : p.nf_numero) + ' registrada' +
    (encaminha ? ' → financeiro (a pagar)' : reabre ? ' → financeiro (a pagar; a nota anterior já estava paga)' : ''));
  if (encaminha) avisarFinanceiro_(ctx, p, 'Nota fiscal recebida — vencimento ' + venc);
  else if (reabre) avisarFinanceiro_(ctx, p, 'Nova nota fiscal ' + novo + ' de entrega parcial — vencimento ' + venc);
}

function pedidoNF_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aprovado' && p.status !== 'Concluído') throw new Error('A nota fiscal só entra depois da compra aprovada.');
  if (!String(q.nf_numero || '').trim() && !String(q.nf_chave || '').trim() && !(q.arquivo && q.arquivo.b64)) throw new Error('Informe o número da nota, leia o código de barras ou anexe o arquivo.');
  const al = nfConferir_(ctx, p, q, []);
  if (q.arquivo && q.arquivo.b64) salvarArquivo_(ctx, p, 'NF', q.arquivo, 'nota fiscal');
  registrarNF_(ctx, p, q.nf_numero, q.nf_data);
  salvar_(ctx, p);
  return { msg: 'Nota fiscal registrada.' + (p.fin === 'A pagar' ? ' Encaminhada ao financeiro.' : '') + nfMsg_(ctx, al), alertas: nfAlertasVer_(ctx, al) };
}

/* ---------- conferência da nota pelo código de barras da DANFE ----------
 * A chave de acesso (44 números) traz estado, ano/mês, CNPJ de quem emitiu, modelo, série e número; não traz valor
 * nem itens (o valor total o recebedor digita olhando a DANFE). Nada aqui impede o recebimento: o que não bate fica
 * anotado no pedido (nf_alerta) e avisa Compras/financeiro no sino até alguém marcar como resolvido. */
function nfeChave_(s) {
  const c = String(s || '').replace(/\D/g, '');
  if (!c) return null;
  if (c.length !== 44) throw new Error('A chave da nota tem 44 números (veio com ' + c.length + '). Leia o código de barras de novo ou confira a digitação.');
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(c[i]) * peso;
  const r = soma % 11;
  if ((r < 2 ? 0 : 11 - r) !== Number(c[43])) throw new Error('Chave da nota inválida (o dígito final não confere). Leia o código de barras de novo ou confira a digitação.');
  return { chave: c, uf: c.slice(0, 2), ano: 2000 + Number(c.slice(2, 4)), mes: Number(c.slice(4, 6)), cnpj: c.slice(6, 20), modelo: c.slice(20, 22), serie: String(Number(c.slice(22, 25))), numero: String(Number(c.slice(25, 34))) };
}
const cnpjFmt_ = c => String(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

// recebendo: itens deste recebimento [{ qtd, valor_unit }] — a nota pode ser só do que chegou agora (entrega parcial)
function conferirNF_(ctx, p, k, valor, recebendo) {
  const al = [];
  if (['55', '65'].indexOf(k.modelo) < 0) al.push('o código lido não é de nota fiscal de produto (modelo ' + k.modelo + ')');
  const f = obraTab_(ctx, 'Fornecedores').all().find(x => String(x.codigo) === String(p.fornecedor_cod));
  const cf = String(f && f.cnpj || '').replace(/\D/g, '');
  // mesma raiz (8 primeiros números) = mesma empresa, outra filial: não é diferença
  if (cf.length === 14 && cf.slice(0, 8) !== k.cnpj.slice(0, 8)) al.push('emitida pelo CNPJ ' + cnpjFmt_(k.cnpj) + ', que não é o do fornecedor do pedido (' + p.fornecedor + ')');
  const ch = 'NFe' + k.chave;
  const outro = obraTab_(ctx, 'Pedidos').all().find(x => String(x.numero) !== String(p.numero) && x.status !== 'Cancelado' && String(x.nf_chave || '').split(' ').indexOf(ch) >= 0);
  if (outro) al.push('esta mesma nota já foi lançada no pedido ' + outro.numero);
  const h = new Date(), meses = (h.getFullYear() - k.ano) * 12 + (h.getMonth() + 1 - k.mes);
  if (meses > 3) al.push('nota emitida em ' + ('0' + k.mes).slice(-2) + '/' + k.ano + ' (mais de 3 meses atrás)');
  const total = num_(p.valor_total), agora = recebendo.reduce((s, i) => s + num_(i.qtd) * num_(i.valor_unit), 0);
  const bate = v => v > 0 && Math.abs(valor - v) <= Math.max(1, v * 0.01);
  if (valor > 0 && total > 0 && !bate(total) && !bate(agora))
    al.push('valor da nota ' + brl_(valor) + ', pedido ' + brl_(total) + (agora > 0 && Math.abs(agora - total) > 0.01 ? ' (recebido agora ' + brl_(agora) + ')' : ''));
  return al;
}
function nfConferir_(ctx, p, q, recebendo) {
  const k = nfeChave_(q.nf_chave);
  if (!k) return [];
  // valor com ponto de milhar ("1.234" = mil duzentos e trinta e quatro) como no resto do app
  const valor = orcNum_(q.nf_valor), al = conferirNF_(ctx, p, k, valor, recebendo), ch = 'NFe' + k.chave;   // "NFe" na frente: a planilha não vira número
  if (String(p.nf_chave || '').split(' ').indexOf(ch) < 0) p.nf_chave = [p.nf_chave, ch].filter(Boolean).join(' ');
  if (valor > 0) p.nf_valor = valor;
  if (!String(q.nf_numero || '').trim()) q.nf_numero = k.numero;
  if (al.length) p.nf_alerta = [p.nf_alerta].concat(al.map(a => 'NF ' + k.numero + ': ' + a)).filter(Boolean).join('\n');
  hist_(p, ctx, 'Nota ' + k.numero + ' (série ' + k.serie + ') lida pelo código de barras' + (valor > 0 ? ', valor ' + brl_(valor) : '') + (al.length ? ' — DIFERENÇA: ' + al.join('; ') : ' — confere com o pedido'));
  return al;
}
const nfAlertasVer_ = (ctx, al) => veValores_(ctx) ? al : al.map(tiraValores_);
const nfMsg_ = (ctx, al) => al.length ? ' ATENÇÃO: ' + nfAlertasVer_(ctx, al).join('; ') + '. Compras foi avisado.' : '';

function pedidoNFOk_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (!p.nf_alerta) throw new Error('Este pedido não tem diferença de nota pendente.');
  const obs = String(q.obs || '').trim();
  if (!obs) throw new Error('Conte o que foi resolvido (ex: fornecedor vai emitir nota de complemento).');
  hist_(p, ctx, 'Diferença da nota resolvida: ' + obs + ' [' + String(p.nf_alerta).split('\n').join('; ') + ']');
  p.nf_alerta = '';
  salvar_(ctx, p);
  return { msg: 'Diferença marcada como resolvida.' };
}

/* ---------- entrega e recebimento ---------- */
function pedidoLiberar_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status === 'Aprovado' && p.entrega === 'Bloqueada') throw new Error('Faturamento direto: o financeiro precisa registrar o pagamento antes de liberar a entrega.');
  if (p.status !== 'Aprovado' || p.entrega !== 'Aguardando liberação') throw new Error('Pedido não está aguardando liberação de entrega.');
  p.entrega = 'Entrega liberada';
  p.liberado_em = new Date();
  if (q.previsao) p.previsao = dataDe_(q.previsao);
  hist_(p, ctx, 'Entrega liberada' + (p.previsao ? ' · previsão ' + Utilities.formatDate(p.previsao, tz_(), 'dd/MM/yyyy') : ''));
  salvar_(ctx, p);
  const ok = emailFornecedor_(ctx, p, 'Pedido Size', 'Entrega liberada',
    'Prezados, está <b>liberada a entrega</b> do pedido abaixo na obra <b>' + h_(ctx.obra.nome) + '</b>' +
    (ctx.obra.endereco ? ' (' + h_(ctx.obra.endereco) + ')' : '') + '.' +
    (p.previsao ? ' Data prevista: <b>' + Utilities.formatDate(p.previsao, tz_(), 'dd/MM/yyyy') + '</b>.' : '') +
    (q.msg ? '<br>' + h_(q.msg) : '') +
    (p.fin === 'Aguardando NF' ? '<br><b>Favor responder este e-mail anexando a nota fiscal.</b>' : ''));
  log_(ctx, 'pedido_liberar', p.numero);
  return { msg: 'Entrega liberada.' + (ok ? ' E-mail enviado a ' + p.fornecedor + '.' : ' Fornecedor sem e-mail: avise por telefone/WhatsApp.') };
}

function pedidoReceber_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aprovado' || ['Entrega liberada', 'Recebido parcial'].indexOf(p.entrega) < 0) throw new Error('Este pedido não está liberado para recebimento.');
  nfeChave_(q.nf_chave);   // chave errada para aqui, antes de gravar qualquer item
  const I =obraTab_(ctx, 'Itens'), its = itensDe_(ctx, p.numero), qs = q.itens || {};
  const recs = [], movs = [], agora = [], quando = new Date();
  // frente geral que recebeu o material (conta no "comprado × recebido" do orçamento da obra)
  let frente = p.frente || '';
  if (q.frente !== undefined && String(q.frente || '').trim() && norm_(q.frente) !== norm_(p.frente)) {
    const fg = obraTab_(ctx, 'Frentes').all().find(f => norm_(f.nome) === norm_(q.frente) || String(f.codigo) === String(q.frente));
    if (!fg) throw new Error('Frente de trabalho não encontrada.');
    frente = fg.nome;
    if (!p.frente) { p.frente = fg.nome; hist_(p, ctx, 'Material vinculado à frente ' + fg.nome + ' no recebimento'); }
  }
  // primeiro confere todos os itens: um erro em qualquer um não pode deixar os anteriores gravados pela metade
  const receber = its.map(i => ({ i: i, qtd: num_(qs[i.item]) })).filter(x => x.qtd > 0);
  receber.forEach(x => {
    const falta = num_(x.i.qtd) - num_(x.i.qtd_recebida);
    if (x.qtd > falta + 1e-9) throw new Error('Item ' + x.i.item + ' (' + x.i.descricao + '): recebendo ' + qfmt_(x.qtd) + ', mas faltam só ' + qfmt_(Math.max(0, falta)) + '.');
  });
  receber.forEach(x => {
    const i = x.i, qtd = x.qtd;
    i.qtd_recebida = qarr_(num_(i.qtd_recebida) + qtd);
    I.update(i);
    agora.push({ qtd: qtd, valor_unit: i.valor_unit });
    const id = Utilities.getUuid().slice(0, 8);
    recs.push({ id: id, pedido: p.numero, item: i.item, material_cod: i.material_cod, descricao: i.descricao, qtd: qtd, unidade: i.unidade, data: quando, usuario: ctx.u.nome, nf: q.nf_numero || '', obs: q.obs || '', frente: frente });
    movs.push({ id: id, data: quando, tipo: 'Entrada', material_cod: i.material_cod, descricao: i.descricao, unidade: i.unidade, qtd: qtd, pedido: p.numero, frente: frente, usuario: ctx.u.nome, obs: 'Recebimento ' + p.numero });
  });
  if (!recs.length && !q.encerrar) throw new Error('Informe a quantidade recebida de pelo menos um item.');
  // nota lida pelo código de barras: número vem da chave e a conferência com o pedido fica no histórico
  const al = nfConferir_(ctx, p, q, agora);
  if (q.nf_numero) recs.forEach(r => { r.nf = String(q.nf_numero); });
  obraTab_(ctx, 'Recebimentos').insertMany(recs);
  obraTab_(ctx, 'Estoque').insertMany(movs);
  if (q.foto && q.foto.b64) salvarArquivo_(ctx, p, 'FOTO', q.foto, 'recebimento');
  if (q.nf && q.nf.b64) salvarArquivo_(ctx, p, 'NF', q.nf, 'recebimento');
  if (String(q.nf_numero || '').trim() || (q.nf && q.nf.b64)) registrarNF_(ctx, p, q.nf_numero, q.nf_data, true);

  const completo = its.every(i => num_(i.qtd_recebida) >= num_(i.qtd) - 1e-9);
  const txt = recs.map(r => qfmt_(r.qtd) + ' ' + r.unidade + ' ' + r.descricao).join('; ');
  if (completo || q.encerrar) {
    p.entrega = 'Recebido';
    p.recebido_em = quando;
    hist_(p, ctx, (completo ? 'Recebimento total' : 'Recebimento ENCERRADO com falta (' + String(q.obs || 'sem motivo') + ')') + (txt ? ': ' + txt : ''));
    if (!completo) valorEncerrado_(ctx, p, its);
  } else {
    p.entrega = 'Recebido parcial';
    hist_(p, ctx, 'Recebimento parcial: ' + txt);
  }
  fechar_(ctx, p);
  salvar_(ctx, p);
  log_(ctx, 'pedido_receber', p.numero + ' ' + txt);
  return { msg: (p.entrega === 'Recebido' ? 'Recebimento concluído.' : 'Recebimento parcial registrado.') + nfMsg_(ctx, al), alertas: nfAlertasVer_(ctx, al) };
}

/* encerrado com falta: o valor a pagar passa a ser o do que foi entregue (proporcional aos preços dos itens,
 * para manter frete/desconto do total). Já pago: não mexe no valor, só avisa o financeiro da diferença. */
function valorEncerrado_(ctx, p, its) {
  const total = num_(p.valor_total);
  if (!(total > 0)) return;
  const comPreco = its.every(i => num_(i.valor_unit) > 0);
  const pedido = its.reduce((s, i) => s + num_(i.qtd) * num_(i.valor_unit), 0);
  const entregue = its.reduce((s, i) => s + num_(i.qtd_recebida) * num_(i.valor_unit), 0);
  if (!comPreco || !(pedido > 0)) {
    hist_(p, ctx, 'Encerrado com falta: confira o valor a pagar (' + brl_(total) + ' é o do pedido inteiro; os itens não têm preço unitário para calcular o entregue)');
    return;
  }
  const novo = Math.round(total * entregue / pedido * 100) / 100;
  if (Math.abs(novo - total) < 0.01) return;
  if (p.fin === 'Pago' || p.fin === 'Aguardando pagamento') {
    hist_(p, ctx, 'Encerrado com falta: entregue vale ' + brl_(novo) + ', pedido ' + brl_(total) + (p.fin === 'Pago' ? ' (já pago — pedir crédito ou devolução ao fornecedor)' : ''));
    if (p.fin === 'Pago') avisarFinanceiro_(ctx, p, 'Encerrado com falta após o pagamento: entregue vale ' + brl_(novo) + ', pago ' + brl_(total));
    return;
  }
  p.valor_total = novo;
  hist_(p, ctx, 'Encerrado com falta: valor a pagar ajustado de ' + brl_(total) + ' para ' + brl_(novo) + ' (o que foi entregue)');
  if (p.fin === 'A pagar') avisarFinanceiro_(ctx, p, 'Encerrado com falta: pagar ' + brl_(novo) + ' (pedido era ' + brl_(total) + ')');
}

function pedidoCancelar_(q, ctx) {
  const p = achar_(ctx, q.numero);
  const motivo = String(q.motivo || '').trim();
  if (!motivo) throw new Error('Informe o motivo do cancelamento.');
  if (p.status === 'Cancelado' || p.status === 'Concluído') throw new Error('Pedido já está ' + p.status.toLowerCase() + '.');
  if (p.status === 'Aprovado' && !ctx.admin) throw new Error('Compra já aprovada: só um administrador pode cancelar.');
  if (p.fin === 'Pago' && !ctx.admin) throw new Error('Pedido já pago: só um administrador pode cancelar.');
  const tinhaFornecedor = p.status !== 'Aberto';
  p.status = 'Cancelado';
  hist_(p, ctx, 'Cancelado: ' + motivo);
  salvar_(ctx, p);
  const n = tinhaFornecedor && q.avisar !== false ? avisarCancelamento_(ctx, p) : 0;
  log_(ctx, 'pedido_cancelar', p.numero + ' ' + motivo);
  return { msg: 'Pedido cancelado.' + (n ? ' ' + (n > 1 ? n + ' fornecedores avisados' : 'Fornecedor avisado') + ' por e-mail.' : '') };
}

/* ---------- arquivos ---------- */
function arquivoAnexar_(q, ctx) {
  const p = achar_(ctx, q.pedido);
  if (!veTodos_(ctx) && String(p.solicitante_id) !== String(ctx.u.id)) throw new Error('Você só pode anexar nos seus pedidos.');
  const tipo = ['ORC', 'NF', 'BOLETO', 'COMPROVANTE', 'FOTO', 'OUTRO'].indexOf(q.tipo) >= 0 ? q.tipo : 'OUTRO';
  if (ARQ_VALOR_.indexOf(tipo) >= 0 && !veValores_(ctx)) throw new Error('Só compras ou financeiro anexam ' + tipo + '.');
  salvarArquivo_(ctx, p, tipo, q.arquivo, 'anexo');
  hist_(p, ctx, 'Arquivo anexado (' + tipo + '): ' + (q.arquivo && q.arquivo.nome || ''));
  salvar_(ctx, p);
  return { msg: 'Arquivo anexado.' };
}

function arquivoVer_(q, ctx) {
  const a = obraTab_(ctx, 'Arquivos').all().find(x => String(x.file_id) === String(q.id));
  if (!a) throw new Error('Arquivo não pertence a esta obra.');
  const p = achar_(ctx, a.pedido);
  if (!veTodos_(ctx) && String(p.solicitante_id) !== String(ctx.u.id)) throw new Error('Sem acesso a este arquivo.');
  if (!veValores_(ctx) && ARQ_VALOR_.indexOf(a.tipo) >= 0) throw new Error('Sem acesso a este arquivo.');
  const f = DriveApp.getFileById(a.file_id);
  return { nome: a.nome || f.getName(), mime: f.getMimeType(), b64: Utilities.base64Encode(f.getBlob().getBytes()) };
}

/* ---------- Drive ---------- */
function raizPasta_() {
  const pr = PropertiesService.getScriptProperties(), id = pr.getProperty('RAIZ_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recria */ } }
  const it = DriveApp.getFoldersByName('Compras Size'), f = it.hasNext() ? it.next() : DriveApp.createFolder('Compras Size');
  pr.setProperty('RAIZ_ID', f.getId());
  return f;
}
function pastaObra_(ctx) {
  try { return DriveApp.getFolderById(ctx.obra.pasta_id); } catch (e) {
    const f = raizPasta_().createFolder(ctx.obra.nome);
    const O = central_('Obras'), o = O.all().find(x => String(x.id) === String(ctx.obra.id));
    o.pasta_id = f.getId(); O.update(o); ctx.obra.pasta_id = o.pasta_id;
    return f;
  }
}
function pastaPedido_(ctx, p) {
  const m = String(p.pasta_url || '').match(/folders\/([-\w]+)/);
  if (m) { try { return DriveApp.getFolderById(m[1]); } catch (e) { /* recria */ } }
  const f = pastaObra_(ctx).createFolder(p.numero);
  p.pasta_url = f.getUrl();
  return f;
}
function salvarArquivo_(ctx, p, tipo, arq, origem) {
  if (!arq || !arq.b64) throw new Error('Arquivo vazio.');
  if (arq.b64.length > 14000000) throw new Error('Arquivo maior que ~10 MB.');
  const bytes = Utilities.base64Decode(arq.b64);
  const blob = Utilities.newBlob(bytes, mimeSeguro_(bytes, arq.mime), tipo + '_' + stamp_() + '_' + limpa_(arq.nome));
  return salvarBlob_(ctx, p, tipo, blob, arq.nome, origem);
}
/* só PDF e imagem comum abrem no navegador; o resto vai como arquivo para baixar (o tipo informado pelo envio não vale sozinho) */
function mimeSeguro_(bytes, mime) {
  const h = [].slice.call(bytes || [], 0, 12).map(b => b & 255), t = String(mime || '').toLowerCase();
  const ini = s => s.every((x, i) => h[i] === x);
  if (ini([0x25, 0x50, 0x44, 0x46])) return 'application/pdf';
  if (ini([0xFF, 0xD8, 0xFF])) return 'image/jpeg';
  if (ini([0x89, 0x50, 0x4E, 0x47])) return 'image/png';
  if (ini([0x52, 0x49, 0x46, 0x46]) && h[8] === 0x57 && h[9] === 0x45) return 'image/webp';
  return /^(text\/html|image\/svg|application\/(javascript|xhtml))/.test(t) || !t ? 'application/octet-stream' : (/^(application\/pdf|image\/)/.test(t) ? 'application/octet-stream' : t.slice(0, 100));
}
function salvarBlob_(ctx, p, tipo, blob, nome, origem) {
  const f = pastaPedido_(ctx, p).createFile(blob);
  return obraTab_(ctx, 'Arquivos').insert({
    id: Utilities.getUuid().slice(0, 8), pedido: p.numero, tipo: tipo, nome: nome || f.getName(), url: f.getUrl(),
    file_id: f.getId(), data: new Date(), usuario: ctx.u.nome, origem: origem || 'app'
  });
}
