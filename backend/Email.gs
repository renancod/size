/**
 * E-mails para fornecedores/financeiro e captura automática dos PDFs respondidos.
 * Os números dos pedidos vão entre colchetes no assunto, ex: "Cotação Size · Prime Beach [PB-0001, PB-0002]".
 * Respostas a "Cotação" viram orçamentos; respostas aos demais (liberação/pagamento) viram nota fiscal.
 */
function empresa_() { return String(config_().EMPRESA || 'Size Engenharia'); }

function emailHtml_(titulo, intro, linhas, comValor) {
  const th = 'style="border:1px solid #ccc;padding:6px;background:#0E2A6B;color:#fff;text-align:left"';
  const td = 'style="border:1px solid #ccc;padding:6px"';
  const lin = linhas.map(l => '<tr><td ' + td + '>' + h_(l.numero) + '</td><td ' + td + '>' + h_(l.descricao) + '</td><td ' + td + '>' +
    h_(l.qtd) + ' ' + h_(l.unidade) + '</td><td ' + td + '>' + h_(l.necessidade || '') + '</td>' +
    (comValor ? '<td ' + td + '>' + (l.valor !== '' && l.valor != null ? brl_(l.valor) : '') + '</td>' : '') + '</tr>').join('');
  return '<div style="font-family:Arial;font-size:14px"><h2 style="color:#0E2A6B">' + h_(titulo) + '</h2><p>' + intro + '</p>' +
    '<table style="border-collapse:collapse;font-size:13px"><tr><th ' + th + '>Pedido</th><th ' + th + '>Material</th><th ' + th + '>Qtd</th><th ' + th + '>Necessário até</th>' +
    (comValor ? '<th ' + th + '>Valor</th>' : '') + '</tr>' + lin + '</table><p>Atenciosamente,<br>Setor de Compras · ' + h_(empresa_()) + '</p></div>';
}

function botaoPortal_(url, texto) {
  return '<p style="margin:18px 0"><a href="' + url + '" style="background:#04857A;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">' +
    h_(texto) + '</a></p>';
}

function linhasEmail_(ctx, ps) {
  const out = [];
  ps.forEach(p => itensDe_(ctx, p.numero).forEach(i => out.push({
    numero: p.numero, descricao: i.descricao, qtd: i.qtd, unidade: i.unidade,
    necessidade: p.necessidade instanceof Date ? Utilities.formatDate(p.necessidade, tz_(), 'dd/MM/yyyy') : '',
    valor: i.valor_unit !== '' && i.valor_unit != null ? num_(i.valor_unit) * num_(i.qtd) : ''
  })));
  return out;
}
function tag_(ps) { return '[' + ps.map(p => p.numero).join(', ') + ']'; }
function enviar_(para, assunto, html, anexos) {
  GmailApp.sendEmail(String(para).replace(/;/g, ','), assunto, 'Abra este e-mail em formato HTML.',
    { htmlBody: html, name: empresa_() + ' · Compras', attachments: anexos || [] });
  usoEmail_(para);
}

function emailCotacao_(ctx, f, ps, q) {
  const intro = 'Prezados' + (f.contato ? ' (' + h_(f.contato) + ')' : '') + ', solicitamos cotação dos itens abaixo para a obra <b>' + h_(ctx.obra.nome) + '</b>' +
    (ctx.obra.endereco ? ' (' + h_(ctx.obra.endereco) + ')' : '') + '.' +
    (/^\d{4}-\d{2}-\d{2}$/.test(String(q.prazo || '')) ? ' Prazo para resposta: <b>' + String(q.prazo).split('-').reverse().join('/') + '</b>.' : '') +
    (q.msg ? '<br>' + h_(q.msg) : '') +
    botaoPortal_(linkFornecedor_(ctx, f.codigo, ps.map(p => p.numero)), 'Enviar orçamento pelo portal') +
    '<br><small>Se preferir, responda este e-mail anexando o orçamento em PDF (mantenha o assunto).</small>';
  enviar_(f.email, 'Cotação Size · ' + ctx.obra.nome + ' ' + tag_(ps), emailHtml_('Solicitação de cotação', intro, linhasEmail_(ctx, ps), false));
}

function emailFornecedor_(ctx, p, prefixo, titulo, intro, anexos, semPortal) {
  const f = obraTab_(ctx, 'Fornecedores').all().find(x => String(x.codigo) === String(p.fornecedor_cod) || norm_(x.nome) === norm_(p.fornecedor));
  if (!f || !f.email) return false;
  try {
    if (!semPortal) intro += botaoPortal_(linkFornecedor_(ctx, f.codigo, [p.numero]), 'Informar data de entrega e enviar a nota fiscal');
    enviar_(f.email, prefixo + ' · ' + ctx.obra.nome + ' ' + tag_([p]), emailHtml_(titulo, intro, linhasEmail_(ctx, [p]), true), anexos);
    return true;
  } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · ' + prefixo + ' · ' + e.message); return false; } // a operação já foi gravada; o app avisa que o e-mail não saiu
}

/* ---------- ordem de compra (PDF) ----------
 * Gerada na aprovação: vai anexada ao e-mail do fornecedor escolhido e fica na pasta do pedido (tipo OC). */
/* ordem de compra no padrão da Size (modelo OC02): cabeçalho, itens, totais, fornecedor × faturamento, forma de pagamento,
 * entrega, observações e autorização. Dados da empresa (CNPJ, endereço, fone) vêm da Config quando preenchidos. */
function ocHtml_(ctx, p) {
  const cfg = config_(), EMP = empresa_();
  const f = obraTab_(ctx, 'Fornecedores').all().find(x => String(x.codigo) === String(p.fornecedor_cod) || norm_(x.nome) === norm_(p.fornecedor)) || {};
  const orc = obraTab_(ctx, 'Orcamentos').all().filter(o => o.pedido === p.numero && (String(o.fornecedor_cod) === String(p.fornecedor_cod) || norm_(o.fornecedor) === norm_(p.fornecedor))).pop() || {};
  const sol = central_('Usuarios').all().find(u => String(u.id) === String(p.solicitante_id)) || {};
  const its = itensDe_(ctx, p.numero), d = x => x instanceof Date ? Utilities.formatDate(x, tz_(), 'dd/MM/yyyy') : (x || '');
  const NAVY = '#0E2A6B', VERDE = '#14A38B', LINHA = '#d5dae3', CINZA = '#6b7280', F = 'font-size:11.5px;';
  const comUnit = its.some(i => i.valor_unit !== '' && i.valor_unit != null);
  const soma = its.reduce((t, i) => t + num_(i.valor_unit) * num_(i.qtd), 0), total = num_(p.valor_total) || soma;
  const fat = p.fin === 'Cliente' ? faturarPara_(ctx) : null;   // obra gerenciada: nota e boleto em nome do cliente
  let dec = null; try { dec = p.cli_decisao_json ? JSON.parse(p.cli_decisao_json) : null; } catch (e) { dec = null; }
  const tit = t => '<div style="font-size:10px;font-weight:bold;text-transform:uppercase;letter-spacing:.7px;color:' + NAVY + ';border-bottom:2px solid ' + VERDE + ';padding-bottom:3px;margin-bottom:6px">' + t + '</div>';
  const kv = L => '<table style="border-collapse:collapse;width:100%">' + L.filter(x => x[1]).map(x => '<tr><td style="' + F + 'color:' + CINZA + ';padding:2px 10px 2px 0;white-space:nowrap;vertical-align:top;width:1%">' + x[0] + '</td><td style="' + F + 'padding:2px 0;vertical-align:top">' + x[1] + '</td></tr>').join('') + '</table>';
  const bloco = (t, corpo, w) => '<td style="vertical-align:top;width:' + (w || '50%') + ';padding:0 6px">' + tit(t) + corpo + '</td>';
  const duas = (a, b) => '<table style="width:100%;border-collapse:collapse;margin-top:14px"><tr>' + a + b + '</tr></table>';
  const th = a => 'style="' + F + 'padding:6px 8px;background:' + NAVY + ';color:#fff;font-weight:bold;text-align:' + (a || 'left') + '"';
  const td = a => 'style="' + F + 'padding:6px 8px;border-bottom:1px solid ' + LINHA + ';vertical-align:top;text-align:' + (a || 'left') + '"';
  // forma de pagamento (como no modelo: à vista / faturado p/ dias / nº e valor das parcelas)
  const nParc = num_(String(p.parcelas || '').match(/^\s*(\d+)/) ? String(p.parcelas).match(/^\s*(\d+)/)[1] : 0);
  const pag = [['Condição', '<b>' + h_(p.condicao || '') + '</b>']];
  if (p.prazo_fat) pag.push(['Faturado para', '<b>' + h_(p.prazo_fat) + ' dias</b>' + (fat ? '' : ' após a nota fiscal')]);
  if (nParc > 1) { pag.push(['Nº de parcelas', '<b>' + nParc + '</b>' + (String(p.parcelas).replace(/^\s*\d+\s*×?\s*/, '') ? ' ' + h_(String(p.parcelas).replace(/^\s*\d+\s*×?\s*/, '')) : '')]); pag.push(['Valor das parcelas', '<b>' + brl_(total / nParc) + '</b>']); }
  if (!fat && p.condicao === 'Faturamento direto') pag.push(['', 'Pagamento antes da entrega; a entrega é liberada com o comprovante.']);
  pag.push(['Valor total', '<b>' + brl_(total) + '</b>']);
  const empLinha = [cfg.EMPRESA_ENDERECO, cfg.EMPRESA_FONE ? 'Fone: ' + cfg.EMPRESA_FONE : '', cfg.EMPRESA_EMAIL].filter(x => x).map(h_).join(' · ');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:11.5px;color:#1f2733;margin:0">'
    // cabeçalho
    + '<table style="width:100%;border-collapse:collapse"><tr><td style="background:' + NAVY + ';color:#fff;padding:14px 16px;vertical-align:middle"><b style="font-size:19px">' + h_(EMP) + '</b>'
    + (cfg.EMPRESA_CNPJ ? '<br><span style="font-size:10.5px;opacity:.85">CNPJ ' + h_(cfg.EMPRESA_CNPJ) + '</span>' : '') + (empLinha ? '<br><span style="font-size:10.5px;opacity:.85">' + empLinha + '</span>' : '') + '</td>'
    + '<td style="background:' + NAVY + ';color:#fff;padding:14px 16px;text-align:right;vertical-align:middle;white-space:nowrap"><b style="font-size:17px;letter-spacing:1px">ORDEM DE COMPRA</b><br><span style="font-size:13px">OC Nº <b>' + h_(p.numero) + '</b></span></td></tr></table>'
    + '<div style="height:4px;background:' + VERDE + '"></div>'
    // dados da OC
    + '<table style="width:100%;border-collapse:collapse;background:#F3F5F9"><tr>'
    + [['Obra', h_(ctx.obra.nome)], ['Frente', h_(p.frente || '—')], ['Fornecedor', h_(p.fornecedor) + (f.codigo ? ' <span style="color:' + CINZA + '">(' + h_(f.codigo) + ')</span>' : '')], ['Data', d(p.aprovado_em || new Date())]]
      .map(x => '<td style="padding:8px 12px;vertical-align:top"><div style="font-size:9.5px;text-transform:uppercase;letter-spacing:.6px;color:' + CINZA + '">' + x[0] + '</div><b style="font-size:12px">' + x[1] + '</b></td>').join('') + '</tr></table>'
    // itens
    + '<table style="border-collapse:collapse;width:100%;margin-top:14px"><tr><th ' + th() + ' width="34">Item</th><th ' + th('right') + ' width="60">Quant.</th><th ' + th() + ' width="40">Un.</th><th ' + th() + '>Descrição</th>'
    + (comUnit ? '<th ' + th('right') + ' width="90">R$ Unitário</th><th ' + th('right') + ' width="100">R$ Total</th>' : '') + '</tr>'
    + its.map(i => '<tr><td ' + td() + '>' + i.item + '</td><td ' + td('right') + '>' + h_(i.qtd) + '</td><td ' + td() + '>' + h_(i.unidade) + '</td><td ' + td() + '>' + h_(i.descricao) + '</td>'
      + (comUnit ? '<td ' + td('right') + '>' + (i.valor_unit !== '' ? brl_(i.valor_unit) : '') + '</td><td ' + td('right') + '>' + (i.valor_unit !== '' ? brl_(num_(i.valor_unit) * num_(i.qtd)) : '') + '</td>' : '') + '</tr>').join('')
    + '</table>'
    // totais
    + '<table style="border-collapse:collapse;margin:8px 0 0 auto;min-width:300px">'
    + (comUnit && soma > total + 0.009 ? '<tr><td style="' + F + 'padding:3px 10px;text-align:right;color:' + CINZA + '">Valor total dos itens</td><td style="' + F + 'padding:3px 10px;text-align:right">' + brl_(soma) + '</td></tr>'
      + '<tr><td style="' + F + 'padding:3px 10px;text-align:right;color:' + CINZA + '">Desconto</td><td style="' + F + 'padding:3px 10px;text-align:right">− ' + brl_(soma - total) + '</td></tr>' : '')
    + '<tr><td style="padding:8px 10px;text-align:right;font-size:12.5px;background:#EEF2F8"><b>VALOR FINAL</b></td><td style="padding:8px 10px;text-align:right;font-size:15px;background:#EEF2F8;white-space:nowrap"><b>' + brl_(total) + '</b></td></tr></table>'
    // fornecedor × faturamento
    + duas(bloco('Fornecedor', kv([['Razão social', '<b>' + h_(p.fornecedor) + '</b>'], ['CNPJ', h_(f.cnpj || '')], ['Cidade', h_(f.cidade || '')], ['Contato', h_(f.contato || '')], ['Fone', h_(f.telefone || '')], ['E-mail', h_(f.email || '')]])),
      bloco('Faturamento', fat ? kv([['Razão social', '<b>' + h_(fat.nome) + '</b>'], ['CNPJ', h_(fat.cnpj)], ['Cidade', h_(fat.cidade)], ['NF e boleto para', h_(fat.email)], ['', '<span style="color:' + CINZA + '">Pagamento feito pelo cliente. Compra administrada por ' + h_(EMP) + '.</span>']])
        : kv([['Razão social', '<b>' + h_(cfg.EMPRESA_RAZAO || EMP) + '</b>'], ['CNPJ', h_(cfg.EMPRESA_CNPJ || '')], ['Endereço', h_(cfg.EMPRESA_ENDERECO || '')], ['NF para', h_(ctx.obra.email_financeiro || cfg.EMPRESA_EMAIL || '')]])))
    // pagamento × entrega
    + duas(bloco('Forma de pagamento', kv(pag)),
      bloco('Endereço de entrega', kv([['Local', '<b>Obra ' + h_(ctx.obra.nome) + '</b>'], ['Endereço', h_(ctx.obra.endereco || '')], ['Contato na obra', h_([p.solicitante, sol.telefone].filter(String).join(' · '))],
        ['Prazo de entrega', h_(orc.prazo_entrega || '')], ['Entrega prevista', p.previsao instanceof Date ? d(p.previsao) : ''], ['Necessário até', p.necessidade instanceof Date ? d(p.necessidade) : '']])))
    // observações
    + '<div style="margin-top:14px;padding:0 6px">' + tit('Observações') + '<div style="' + F + 'line-height:1.5">'
    + (p.observacoes ? h_(p.observacoes) + '<br>' : '') + 'Informar o nº <b>' + h_(p.numero) + '</b> na nota fiscal.'
    + (p.condicao === 'Faturamento direto' || fat ? '' : ' Entregar somente após a liberação da entrega.') + '</div></div>'
    // autorização
    + '<table style="width:100%;border-collapse:collapse;margin-top:30px"><tr><td style="width:50%;padding:0 6px;vertical-align:bottom">'
    + '<div style="border-top:1px solid #1f2733;padding-top:5px;' + F + '"><b>Autorizado:</b> ' + h_(dec ? dec.nome : (p.aprovado_por || ctx.u.nome)) + '<br><span style="color:' + CINZA + '">'
    + (dec ? (fat && fat.nome ? h_(fat.nome) + ' · ' : '') + 'pelo portal do cliente em ' + h_(dec.em) : h_(EMP) + (p.aprovado_em instanceof Date ? ' · ' + d(p.aprovado_em) : '')) + '</span></div></td>'
    + '<td style="width:50%;padding:0 6px;vertical-align:bottom"><div style="border-top:1px solid #1f2733;padding-top:5px;' + F + '"><b>' + h_(EMP) + '</b><br><span style="color:' + CINZA + '">Setor de Compras</span></div></td></tr></table>'
    + '</body></html>';
}
function ocPdf_(ctx, p) {
  return Utilities.newBlob(ocHtml_(ctx, p), 'text/html', 'Ordem de compra ' + p.numero + '.html').getAs('application/pdf').setName('Ordem de compra ' + p.numero + '.pdf');
}
/* aprovada: o escolhido recebe a ordem de compra; quem orçou e não foi escolhido recebe o agradecimento */
function avisarAprovacao_(ctx, p) {
  let oc = null;
  try { oc = ocPdf_(ctx, p); salvarBlob_(ctx, p, 'OC', oc.copyBlob(), oc.getName(), 'aprovação'); } catch (e) { log_(ctx, 'oc_falhou', p.numero + ' · ' + e.message); }
  // compra autorizada pelo cliente (obra gerenciada): a entrega já sai liberada e quem paga é o cliente, mesmo à vista
  const cli = p.fin === 'Cliente', direto = p.condicao === 'Faturamento direto' && !cli;
  const ok = emailFornecedor_(ctx, p, 'Pedido aprovado Size', 'Ordem de compra ' + p.numero,
    'Prezados, sua proposta foi <b>aprovada</b>. Segue a <b>ordem de compra</b> em anexo para a obra <b>' + h_(ctx.obra.nome) + '</b>.<br>'
    + (direto ? 'Condição: <b>faturamento direto</b>. O pagamento é feito antes da entrega e você recebe o comprovante com a liberação.'
      : cli && p.condicao === 'Faturamento direto' ? 'Condição: <b>à vista</b>. A entrega já está <b>liberada</b>. O pagamento é combinado direto com o cliente.'
      : p.entrega === 'Entrega liberada' ? 'A entrega já está <b>liberada</b>.' : '<b>Aguarde a liberação da entrega</b>: avisamos por e-mail.')
    + (p.fin === 'Cliente' ? (f => f ? '<br><b>Faturar em nome de ' + h_(f.nome) + (f.cnpj ? ' (CNPJ ' + h_(f.cnpj) + ')' : '') + '</b>' + (f.email ? ' e enviar a nota e o boleto para ' + h_(f.email) : '') + '. O pagamento é feito pelo cliente.' : '')(faturarPara_(ctx)) : ''),
    oc ? [oc] : [], direto);
  const F = obraTab_(ctx, 'Fornecedores').all(), vistos = {};
  obraTab_(ctx, 'Orcamentos').all().filter(o => o.pedido === p.numero && (o.fornecedor_cod || o.fornecedor) !== (p.fornecedor_cod || p.fornecedor)).forEach(o => {
    const f = F.find(x => String(x.codigo) === String(o.fornecedor_cod)), mail = f ? f.email : /@/.test(o.fornecedor) ? o.fornecedor : '';
    if (!mail || vistos[mail] || String(o.fornecedor_cod) === String(p.fornecedor_cod)) return;
    vistos[mail] = 1;
    try {
      enviar_(mail, 'Cotação Size · ' + ctx.obra.nome + ' ' + tag_([p]) + ' · resultado', '<div style="font-family:Arial;font-size:14px"><p>Prezados' + (f && f.contato ? ' (' + h_(f.contato) + ')' : '') + ',</p><p>Agradecemos o orçamento enviado para o pedido <b>' + h_(p.numero) + '</b> da obra <b>' + h_(ctx.obra.nome) + '</b>. Nesta cotação seguimos com outra proposta. Contamos com vocês nas próximas.</p><p>Atenciosamente,<br>Setor de Compras · ' + h_(empresa_()) + '</p></div>');
    } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · resultado da cotação · ' + e.message); }
  });
  return ok;
}
/* cancelado: avisa o fornecedor escolhido (desconsiderar a ordem de compra) e, se ainda estava em cotação, quem estava cotando
 * (o motivo é interno: não vai no e-mail). Quem perdeu uma compra já aprovada já recebeu o resultado: não recebe nada. */
function avisarCancelamento_(ctx, p) {
  const F = obraTab_(ctx, 'Fornecedores').all(), mails = {};
  const aprovada = !!(p.aprovado_em || p.aprovado_por);   // já teve ordem de compra (o perdedor recebeu "seguimos com outra proposta")
  let venc = null;
  if (p.fornecedor) { venc = F.find(x => String(x.codigo) === String(p.fornecedor_cod) || norm_(x.nome) === norm_(p.fornecedor)); if (venc && venc.email) mails[venc.email] = { contato: venc.contato || '', venceu: true }; }
  if (!aprovada) obraTab_(ctx, 'Orcamentos').all().filter(o => o.pedido === p.numero).forEach(o => {
    const f = F.find(x => String(x.codigo) === String(o.fornecedor_cod));
    if (f && f.email && !mails[f.email]) mails[f.email] = { contato: f.contato || '', venceu: false };
  });
  // cotação sem resposta ainda: o fornecedor consultado também fica sabendo
  if (!aprovada) String(p.cotado_cods || '').split(',').filter(Boolean).forEach(c => {
    const f = F.find(x => String(x.codigo) === c);
    if (f && f.email && !mails[f.email]) mails[f.email] = { contato: f.contato || '', venceu: false };
  });
  Object.keys(mails).forEach(m => {
    const x = mails[m], oc = x.venceu && aprovada;
    try {
      enviar_(m, 'Pedido Size · ' + ctx.obra.nome + ' ' + tag_([p]) + ' · cancelado', '<div style="font-family:Arial;font-size:14px"><p>Prezados' + (x.contato ? ' (' + h_(x.contato) + ')' : '') + ',</p><p>O pedido <b>' + h_(p.numero) + '</b> da obra <b>' + h_(ctx.obra.nome) + '</b> foi <b>cancelado</b>' + (oc ? '. Por favor, desconsiderem a ordem de compra e não façam a entrega' : '. Não é mais necessário enviar orçamento') + '.</p><p>Atenciosamente,<br>Setor de Compras · ' + h_(empresa_()) + '</p></div>');
    } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · cancelamento · ' + e.message); }
  });
  // compra autorizada pelo cliente no portal: ele também é avisado (ComprasCliente.gs)
  try { emailCliCancelada_(ctx, p); } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · cliente cancelamento · ' + e.message); }
  return Object.keys(mails).length;
}

/* destinatários do financeiro: e-mail da obra (ou o geral) + usuários com permissão de financeiro nesta obra */
function emailsFinanceiro_(ctx) {
  const c = config_(), lista = [];
  String(ctx.obra.email_financeiro || c.EMAIL_FINANCEIRO || '').split(/[,;\s]+/).filter(Boolean).forEach(e => lista.push(e.toLowerCase()));
  central_('Usuarios').all().filter(u => sim_(u.ativo) && u.email && !sim_(u.admin) && (permsDe_(u, ctx.obra.id) || []).indexOf('financeiro') >= 0)
    .forEach(u => lista.push(String(u.email).trim().toLowerCase()));
  return lista.filter((e, i) => lista.indexOf(e) === i);
}

function avisarFinanceiro_(ctx, p, motivo) {
  const c = config_(), para = emailsFinanceiro_(ctx);
  if (!para.length) return;
  const url = c.APP_URL ? String(c.APP_URL).replace(/\/?$/, '/') + '?obra=' + encodeURIComponent(ctx.obra.id) + '#/pedido/' + encodeURIComponent(p.numero) : '';
  const intro = '<b>' + h_(motivo) + '</b><br>Fornecedor: ' + h_(p.fornecedor) + ' · Valor: <b>' + brl_(p.valor_total) + '</b> · ' + h_(p.condicao) +
    (url ? '<br><a href="' + url + '">Abrir no app de Compras</a>' : '');
  // a nota fiscal e o boleto do pedido vão anexados (o financeiro paga sem abrir o app)
  const anexos = [];
  obraTab_(ctx, 'Arquivos').all().filter(a => a.pedido === p.numero && ['NF', 'BOLETO'].indexOf(a.tipo) >= 0).slice(-3).forEach(a => {
    try { anexos.push(DriveApp.getFileById(a.file_id).getBlob()); } catch (e) { /* arquivo apagado do Drive */ }
  });
  try {
    enviar_(para.join(','), 'Financeiro · ' + ctx.obra.nome + ' ' + tag_([p]), emailHtml_('Pagamento pendente', intro + (anexos.length ? '<br><small>Nota fiscal / boleto em anexo.</small>' : ''), linhasEmail_(ctx, [p]), true), anexos);
  } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · financeiro · ' + e.message); }
}

function avisarAprovadores_(ctx, p) {
  const us = central_('Usuarios').all().filter(u => sim_(u.ativo) && u.email && String(u.id) !== String(ctx.u.id) &&
    (sim_(u.admin) || (permsDe_(u, ctx.obra.id) || []).indexOf('compras_aprovar') >= 0));
  if (!us.length) return;
  const c = config_();
  const url = c.APP_URL ? String(c.APP_URL).replace(/\/?$/, '/') + '?obra=' + encodeURIComponent(ctx.obra.id) + '#/pedido/' + encodeURIComponent(p.numero) : '';
  const intro = h_(ctx.u.nome) + ' definiu a compra abaixo e ela aguarda sua aprovação.<br>Fornecedor: <b>' + h_(p.fornecedor) + '</b> · Valor: <b>' + brl_(p.valor_total) +
    '</b> · ' + h_(p.condicao) + (p.prazo_fat ? ' ' + p.prazo_fat + ' dias' : '') + (url ? '<br><a href="' + url + '">Abrir no app para aprovar ou reprovar</a>' : '');
  try {
    enviar_(us.map(u => u.email).join(','), 'Aprovação · ' + ctx.obra.nome + ' ' + tag_([p]), emailHtml_('Compra aguardando aprovação', intro, linhasEmail_(ctx, [p]), true));
  } catch (e) { log_(ctx, 'email_falhou', p.numero + ' · aprovadores · ' + e.message); }
}

/* ---------- captura automática ---------- */
/* gatilho de 10 em 10 min (e = evento): só das 6h às 20h, medindo o tempo (Uso.gs). O botão do app chama sem evento. */
function capturarEmails(e) {
  if (!e) return capturarEmails_();
  if (!horaUtil_()) return usoAnotar_('captura', 0, true);
  return usoTarefa_('captura', capturarEmails_);
}
function capturarEmails_() {
  // 1) leitura do Gmail FORA da fila de gravação (é a parte demorada: quem grava no app não fica esperando)
  const eu = Session.getEffectiveUser().getEmail().toLowerCase();
  const threads = GmailApp.search('has:attachment newer_than:45d subject:Size', 0, 60);
  if (!threads.length) return { msg: 'Nenhum e-mail novo.' };
  const msgs = [];
  threads.forEach(t => t.getMessages().forEach(m => {
    const de = m.getFrom(), rem = ((de.match(/<([^>]+)>/) || [0, de])[1]).trim().toLowerCase();
    if (rem === eu) return;
    const subj = m.getSubject(), nums = subj.match(/\b[A-Z]{1,5}-\d{4,6}\b/g);   // pedido PB-0001 … PB-12345
    if (!nums) return;
    const anexos = m.getAttachments({ includeInlineImages: false }).filter(a => /pdf/i.test(a.getContentType()) || a.getSize() >= 30000);
    if (anexos.length) msgs.push({ m: m, rem: rem, nums: nums, tipo: /cota/i.test(subj) ? 'ORC' : 'NF', anexos: anexos });
  }));
  if (!msgs.length) return { msg: 'Nenhum e-mail novo.' };
  // 2) gravação dentro da fila
  const L = LockService.getScriptLock();
  L.waitLock(30000);
  try {
    const obras = central_('Obras').all().filter(o => sim_(o.ativa));
    const ctxs = {};
    const ctxDe = o => ctxs[o.id] = ctxs[o.id] || { u: { id: '', nome: 'E-mail automático' }, obra: o, ss: SpreadsheetApp.openById(o.planilha_id), perms: [], admin: true };
    let salvos = 0;

    msgs.forEach(({ m, rem, nums, tipo, anexos }) => {
      nums.forEach(n => {
        let ctx = null, p = null;
        obras.some(o => {
          const c = ctxDe(o), x = obraTab_(c, 'Pedidos').all().find(y => String(y.numero) === n);
          if (x) { ctx = c; p = x; return true; }
          return false;
        });
        if (!p) return;
        const A = obraTab_(ctx, 'Arquivos');
        const F = obraTab_(ctx, 'Fornecedores').all().find(f => String(f.email || '').toLowerCase().split(/[,;\s]+/).indexOf(rem) >= 0);
        let mudou = false;
        anexos.forEach(a => {
          const marca = 'email ' + m.getId() + ' ' + a.getName();
          if (A.all().some(x => x.pedido === p.numero && x.origem === marca)) return;
          // o mesmo PDF pode já estar na pasta (salvo pelo app antigo ou por outra resposta): reaproveita em vez de duplicar
          const igual = arquivoIgualNaPasta_(ctx, p, a);
          if (igual && A.all().some(x => x.pedido === p.numero && String(x.file_id) === String(igual.getId()))) return; // já registrado
          const reg = igual
            ? A.insert({ id: Utilities.getUuid().slice(0, 8), pedido: p.numero, tipo: tipo, nome: a.getName(), url: igual.getUrl(), file_id: igual.getId(), data: new Date(), usuario: ctx.u.nome, origem: marca })
            : salvarBlob_(ctx, p, tipo, a.copyBlob().setName(tipo + '_' + limpa_(rem) + '_' + limpa_(a.getName())), a.getName(), marca);
          salvos++;
          mudou = true;
          if (tipo === 'ORC' && ST_ABERTOS.indexOf(p.status) >= 0) {
            obraTab_(ctx, 'Orcamentos').insert({
              id: Utilities.getUuid().slice(0, 8), pedido: p.numero, fornecedor_cod: F ? F.codigo : '', fornecedor: F ? F.nome : rem,
              valor: '', prazo_entrega: '', condicao: '', arquivo_id: reg.file_id, arquivo_url: reg.url, origem: 'e-mail', recebido_em: new Date(), registrado_por: 'E-mail automático'
            });
            if (p.status === 'Aberto') p.status = 'Em cotação';
            hist_(p, ctx, 'Orçamento recebido por e-mail de ' + (F ? F.nome : rem) + ' (preencher o valor)');
          } else if (tipo === 'NF' && p.status === 'Aprovado' && (p.fin === 'Aguardando NF' || !p.nf_numero)) {
            registrarNF_(ctx, p, '', '');   // no faturamento direto também fica registrado que a nota chegou
          } else {
            hist_(p, ctx, 'Arquivo recebido por e-mail de ' + rem + ': ' + a.getName());
          }
        });
        if (mudou) salvar_(ctx, p);
      });
    });
    return { msg: salvos + ' arquivo(s) novo(s) recebido(s) por e-mail.' };
  } finally { L.releaseLock(); }
}

function arquivoIgualNaPasta_(ctx, p, anexo) {
  const nome = limpa_(anexo.getName()), tam = anexo.getSize();
  const it = pastaPedido_(ctx, p).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getSize() === tam && (f.getName() === anexo.getName() || f.getName().slice(-nome.length) === nome)) return f;
  }
  return null;
}

// Rode UMA vez no editor: autoriza Gmail/Drive e agenda a captura de e-mails a cada 10 min.
function instalarGatilho() {
  ScriptApp.getProjectTriggers().forEach(t => { if (['capturarEmails', 'lembretesDiarios'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('capturarEmails').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('lembretesDiarios').timeBased().everyDays(1).atHour(8).create();
}
