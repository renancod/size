/**
 * Compras com autorização do cliente (obras de Gerenciamento: o cliente paga, a Size administra).
 *
 *  Requisição do almoxarifado → "Aguardando autorização" (quem aprova compras libera) → Aberto → Em cotação
 *  → a Size envia ao cliente ("Aguardando cliente") → o cliente escolhe fornecedor + condição no portal e autoriza
 *  → Aprovado: a ordem de compra vai sozinha ao fornecedor (faturar em nome do cliente), entrega liberada,
 *    pagamento é do cliente (fin = 'Cliente': não entra no financeiro da Size) → recebido na obra → Concluído.
 *  O cliente pode recusar (volta para cotação com o motivo).
 *
 * Obra gerenciada = algum cliente tem essa obra com o módulo "compras" liberado no portal.
 * Condições do fornecedor (Orcamentos.opcoes_json): [{ tipo: 'avista'|'faturado'|'parcelado', valor, dias, parcelas }].
 */
const COND_TIPOS_ = { avista: 'À vista / faturamento direto', faturado: 'Faturado', parcelado: 'Parcelado' };

/* cliente da obra com Compras liberado (ou null) */
function obraGerenciada_(obraId) {
  const id = String(obraId);
  const c = central_('Clientes').all().find(x => sim_(x.ativo) && cliEmps_(x).some(e => e.obra === id && e.modulos.indexOf('compras') >= 0));
  return c ? { cli: c, emp: cliEmps_(c).find(e => e.obra === id) } : null;
}

/* condições de um orçamento; orçamento antigo (só valor + texto) vira uma condição "livre" */
function orcOpcoes_(o) {
  let L = null;
  try { L = o.opcoes_json ? JSON.parse(o.opcoes_json) : null; } catch (e) { L = null; }
  if (Array.isArray(L) && L.length) return L;
  return num_(o.valor) > 0 ? [{ tipo: 'livre', valor: num_(o.valor), texto: String(o.condicao || '') }] : [];
}
function condTexto_(x) {
  if (x.tipo === 'avista') return 'À vista / faturamento direto';
  if (x.tipo === 'faturado') return 'Faturado ' + (num_(x.dias) || 30) + ' dias';
  if (x.tipo === 'parcelado') return 'Parcelado em ' + (num_(x.parcelas) || 2) + '×' + (x.dias ? ' (a cada ' + num_(x.dias) + ' dias)' : '');
  return x.texto || 'Condição do fornecedor';
}
/* valor digitado: "8.300" (milhar com ponto, sem centavos) é 8300, não 8,3; "8.300,00", "8300" e "8.5" seguem o num_ */
function valorDigitado_(v) {
  const s = typeof v === 'number' ? '' : String(v == null ? '' : v).trim().replace(/[R$\s]/g, '');
  return /^-?\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, '')) : num_(v);
}
/* lê as condições enviadas (fornecedor ou Compras) e devolve { opcoes, valor (menor), condicao (texto) } */
function lerOpcoes_(q) {
  const L = [].concat(q.opcoes || []).map(x => {
    const np = String(x.parcelas == null ? '' : x.parcelas).trim() === '' ? 2 : num_(x.parcelas);
    if (x.tipo === 'parcelado' && valorDigitado_(x.valor) > 0 && !(np >= 2)) throw new Error('Parcelado precisa de 2 parcelas ou mais (para pagar de uma vez use À vista ou Faturado).');
    return {
      tipo: COND_TIPOS_[x.tipo] ? x.tipo : '', valor: valorDigitado_(x.valor),
      dias: x.tipo === 'avista' ? '' : num_(x.dias) || (x.tipo === 'faturado' ? 30 : ''), parcelas: x.tipo === 'parcelado' ? Math.round(np) : ''
    };
  }).filter(x => x.tipo && x.valor > 0);
  if (!L.length) return null;
  return { opcoes: L, valor: Math.min.apply(null, L.map(x => x.valor)), condicao: L.map(x => condTexto_(x) + ' ' + brl_(x.valor)).join(' · ') };
}

/* ---------- Size: autorizar a requisição do almoxarifado ---------- */
function pedidoAutorizar_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aguardando autorização') throw new Error('Este pedido não está aguardando autorização.');
  p.status = 'Aberto'; p.autorizado_por = ctx.u.nome; p.autorizado_em = new Date();
  hist_(p, ctx, 'Requisição autorizada: pode cotar');
  salvar_(ctx, p);
  log_(ctx, 'pedido_autorizar', p.numero);
  return { msg: 'Requisição autorizada. Já pode pedir cotação.' };
}

/* ---------- Size: enviar as cotações para o cliente autorizar ---------- */
function pedidoEnviarCliente_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (ST_ABERTOS.indexOf(p.status) < 0) throw new Error('Pedido está em "' + situacao_(p) + '".');
  const g = obraGerenciada_(ctx.obra.id);
  if (!g) throw new Error('Esta obra não tem compras pelo portal do cliente. Ligue "Compras" no empreendimento do cliente (Portal do cliente).');
  const orcs = obraTab_(ctx, 'Orcamentos').all().filter(o => o.pedido === p.numero && orcOpcoes_(o).length);
  if (!orcs.length) throw new Error('Registre pelo menos um orçamento com valor antes de enviar ao cliente.');
  const rec = orcs.find(o => String(o.id) === String(q.recomendado));
  p.status = 'Aguardando cliente'; p.cli_enviado_em = new Date(); p.cli_recomendado = rec ? rec.id : ''; p.cli_recusa = '';
  p.cli_nota = String(q.nota || '').trim().slice(0, 500);
  if (String(q.motivo || '').trim()) p.motivo = String(q.motivo).trim().slice(0, 500);
  hist_(p, ctx, 'Enviado ao cliente para autorizar (' + orcs.length + ' orçamento' + (orcs.length > 1 ? 's' : '') + (rec ? ', recomendado: ' + rec.fornecedor : '') + ')');
  salvar_(ctx, p);
  emailCliCompra_(ctx, g.cli, p, orcs);
  log_(ctx, 'pedido_enviar_cliente', p.numero);
  return { msg: 'Enviado para ' + g.cli.nome + ' autorizar. Ele é avisado no portal, no celular e por e-mail.' };
}
/* Size desiste de esperar o cliente (corrigir cotação, por exemplo) */
function pedidoRecolher_(q, ctx) {
  const p = achar_(ctx, q.numero);
  if (p.status !== 'Aguardando cliente') throw new Error('Este pedido não está com o cliente.');
  p.status = 'Em cotação';
  hist_(p, ctx, 'Retirado do cliente: voltou para cotação');
  salvar_(ctx, p);
  return { msg: 'O pedido voltou para cotação. Envie de novo ao cliente quando estiver pronto.' };
}

/* quem do cliente recebe os e-mails de compra desta obra: financeiro e contato do cadastro + logins com a obra e Compras liberados */
function cliCompraEmails_(ctx, c) {
  const obra = String(ctx.obra.id);
  return [c.email_fin, c.email].concat(central_('Usuarios').all().filter(u => sim_(u.ativo) && u.email && String(u.cliente_id) === String(c.id)
    && cliEmpsU_(c, u).some(e => e.obra === obra && e.modulos.indexOf('compras') >= 0)).map(u => u.email))
    .map(e => String(e || '').trim().toLowerCase()).filter((e, i, a) => /@/.test(e) && a.indexOf(e) === i);
}
function emailCliCompra_(ctx, c, p, orcs) {
  const para = cliCompraEmails_(ctx, c);
  if (!para.length) return;
  const link = (c.slug && c.publicado_em ? cliUrl_(c.slug) : cliUrl_('')) + '#/c/compra/' + encodeURIComponent(p.numero) + '?o=' + encodeURIComponent(ctx.obra.id);
  const menor = Math.min.apply(null, orcs.map(o => Math.min.apply(null, orcOpcoes_(o).map(x => num_(x.valor)))));
  const intro = 'A Size precisa da sua autorização para a compra abaixo na obra <b>' + h_(ctx.obra.nome) + '</b>' + (p.frente ? ' (frente <b>' + h_(p.frente) + '</b>)' : '') + '.<br>'
    + (p.motivo ? 'Por quê: ' + h_(p.motivo) + '<br>' : '') + orcs.length + ' orçamento' + (orcs.length > 1 ? 's' : '') + ' · a partir de <b>' + brl_(menor) + '</b>'
    + botaoPortal_(link, 'Ver orçamentos e autorizar');
  try { enviar_(para.join(','), 'Compra para autorizar · ' + ctx.obra.nome + ' ' + tag_([p]), emailHtml_('Compra para autorizar', intro, linhasEmail_(ctx, [p]), false)); }
  catch (e) { log_(ctx, 'email_falhou', p.numero + ' · cliente · ' + e.message); }
}

/* ---------- portal do cliente ---------- */
function cliCompraOrcs_(ctx, p) {
  return obraTab_(ctx, 'Orcamentos').all().filter(o => o.pedido === p.numero).map(o => {
    const op = orcOpcoes_(o).map((x, i) => ({ i: i, tipo: x.tipo, texto: condTexto_(x), valor: num_(x.valor), dias: x.dias || '', parcelas: x.parcelas || '' })).sort((a, b) => a.valor - b.valor);
    return { id: String(o.id), fornecedor: o.fornecedor, prazo_entrega: o.prazo_entrega || '', arquivo: !!o.arquivo_id, opcoes: op, menor: op.length ? op[0].valor : 0, recomendado: String(o.id) === String(p.cli_recomendado) };
  }).filter(o => o.opcoes.length).sort((a, b) => a.menor - b.menor);
}
/* compra autorizada pelo cliente no portal (a Size pode ter comprado por dentro depois de uma recusa: essa não é dele) */
const cliAutorizou_ = p => String(p.aprovado_por || '').indexOf('Cliente: ') === 0;
// cancelada só aparece se o cliente tinha autorizado (ordem de compra em nome dele)
const CLI_COMPRA_VISIVEL_ = p => p.status === 'Aguardando cliente' || (p.status === 'Cancelado' ? cliAutorizou_(p) : !!(p.cli_enviado_em || cliAutorizou_(p)));
/* motivo do cancelamento (fica só no histórico do pedido) */
function cliCompraMotivoCanc_(p) {
  const l = String(p.historico || '').split('\n').find(x => x.indexOf(' — Cancelado: ') >= 0);
  return l ? l.slice(l.indexOf(' — Cancelado: ') + 14).trim() : '';
}
function cliCompraResumo_(ctx, p, its) {
  const dec = (() => { try { return p.cli_decisao_json ? JSON.parse(p.cli_decisao_json) : null; } catch (e) { return null; } })();
  const L = its || itensDe_(ctx, p.numero);
  const comprado = p.status === 'Aprovado' || p.status === 'Concluído', doCliente = comprado && cliAutorizou_(p);
  const falta = (p.status === 'Concluído' || p.entrega === 'Recebido') && L.some(i => num_(i.qtd_recebida) < num_(i.qtd) - 1e-9);
  const situacao = p.status === 'Aguardando cliente' ? 'Para autorizar' : p.status === 'Cancelado' ? 'Cancelada'
    : comprado && !doCliente ? 'Comprado pela Size'
    : p.status === 'Concluído' || p.entrega === 'Recebido' ? (falta ? 'Recebido com falta' : 'Recebido')
    : p.status === 'Aprovado' ? (p.entrega === 'Recebido parcial' ? 'Recebido em parte' : 'Autorizado · a caminho') : 'Em cotação';
  return {
    numero: p.numero, status: p.status, situacao: situacao,
    frente: p.frente || '', motivo: p.motivo || '', necessidade: fmtVal_(p.necessidade), enviado_em: fmtVal_(p.cli_enviado_em),
    itens: L.map(i => i.descricao).slice(0, 3), n_itens: L.length,
    // valor/condição só do que o cliente autorizou (é o que soma no total autorizado)
    fornecedor: doCliente || (p.status === 'Cancelado' && cliAutorizou_(p)) ? p.fornecedor : '', valor: doCliente ? num_(p.valor_total) : 0,
    condicao: doCliente ? p.condicao + (p.prazo_fat ? ' ' + p.prazo_fat + ' dias' : '') + (p.parcelas ? ' · ' + p.parcelas : '') : '',
    decisao: dec, recusa: p.cli_recusa || '', previsao: fmtVal_(p.previsao), recebido_em: fmtVal_(p.recebido_em), falta: falta,
    cancelada: p.status === 'Cancelado' ? { motivo: cliCompraMotivoCanc_(p), em: fmtVal_(p.atualizado_em), valor: num_(p.valor_total) } : null
  };
}
function cliCompras_(q, ctx) {
  const its = {};
  obraTab_(ctx, 'Itens').all().forEach(i => { (its[i.pedido] = its[i.pedido] || []).push(i); });
  const L = obraTab_(ctx, 'Pedidos').all().filter(CLI_COMPRA_VISIVEL_).map(p => {
    const r = cliCompraResumo_(ctx, p, (its[p.numero] || []).sort((a, b) => a.item - b.item));
    if (p.status === 'Aguardando cliente') { const o = cliCompraOrcs_(ctx, p); r.n_orc = o.length; r.menor = o.length ? o[0].menor : 0; }
    return r;
  }).reverse();
  return { compras: L, total_autorizado: L.filter(x => x.valor).reduce((t, x) => t + x.valor, 0) };
}
function cliCompraAchar_(ctx, numero) {
  const p = obraTab_(ctx, 'Pedidos').all().find(x => String(x.numero) === String(numero));
  if (!p || !CLI_COMPRA_VISIVEL_(p)) throw new Error('Compra não encontrada.');
  return p;
}
function cliCompra_(q, ctx) {
  const p = cliCompraAchar_(ctx, q.numero), s = saldos_(ctx);
  const r = cliCompraResumo_(ctx, p);
  const mp = mapaMatDesc_(ctx); r.itens = itensDe_(ctx, p.numero).map(i => { const x = s[chaveMov_(i, mp)]; return { descricao: i.descricao, unidade: i.unidade, qtd: num_(i.qtd), recebido: num_(i.qtd_recebida), estoque: x ? r2_(x.saldo) : null }; });
  r.orcamentos = cliCompraOrcs_(ctx, p);
  r.nota = p.cli_nota || '';
  r.oc = p.status !== 'Aguardando cliente' && !!cliCompraOc_(ctx, p);
  // nota fiscal do fornecedor e comprovante de pagamento do cliente (guardados no pedido)
  r.nf = r.oc && !!cliCompraArq_(ctx, p, 'NF');
  r.nf_numero = r.oc && p.nf_numero && p.nf_numero !== 's/ nº' ? String(p.nf_numero) : '';
  r.nf_data = r.oc ? fmtVal_(p.nf_em) : '';
  r.comprovante = r.oc && !!cliCompraArq_(ctx, p, 'COMPROVANTE', 'cliente');
  r.pode_comprovante = cliAutorizou_(p) && (p.status === 'Aprovado' || p.status === 'Concluído') && typeof ROTAS !== 'undefined' && !!ROTAS.cli_compra_comprovante;
  r.obra = { nome: ctx.obra.nome, endereco: ctx.obra.endereco || '' };
  // andamento da frente no cronograma (para o cliente entender a urgência)
  if (p.frente) {
    try {
      const f = cliAndamento_(ctx).frentes.find(x => norm_(x.nome) === norm_(p.frente));
      if (f) r.andamento = { nome: f.nome, pct_exec: f.pct_exec, pct_prev: f.pct_prev, ini: f.ini, fim: f.fim, situacao: f.situacao || '' };
    } catch (e) { /* obra sem cronograma */ }
  }
  return r;
}
function cliCompraOc_(ctx, p) { return cliCompraArq_(ctx, p, 'OC'); }
/* arquivo mais recente do pedido de um tipo (origem: só os que vieram de lá, ex.: comprovante mandado pelo cliente) */
function cliCompraArq_(ctx, p, tipo, origem) {
  const L = obraTab_(ctx, 'Arquivos').all().filter(a => a.pedido === p.numero && a.tipo === tipo && a.file_id && (!origem || a.origem === origem));
  return L.length ? L[L.length - 1] : null;
}
function cliCompraArquivo_(q, ctx) {
  const p = cliCompraAchar_(ctx, q.numero);
  let fid = '';
  if (q.id === 'oc') {   // ordem de compra gerada na autorização (a mais recente)
    const a = cliCompraOc_(ctx, p);
    if (!a) throw new Error('A ordem de compra ainda não foi gerada.');
    fid = a.file_id;
  } else if (q.id === 'nf' || q.id === 'comprovante') {   // nota fiscal do fornecedor / comprovante que o cliente mandou
    if (p.status === 'Aguardando cliente') throw new Error('Esta compra ainda não foi autorizada.');
    const a = q.id === 'nf' ? cliCompraArq_(ctx, p, 'NF') : cliCompraArq_(ctx, p, 'COMPROVANTE', 'cliente');
    if (!a) throw new Error(q.id === 'nf' ? 'A nota fiscal ainda não chegou.' : 'Nenhum comprovante enviado ainda.');
    fid = a.file_id;
  } else {
    const o = obraTab_(ctx, 'Orcamentos').all().find(x => x.pedido === p.numero && String(x.id) === String(q.id));
    if (!o || !o.arquivo_id) throw new Error('Este orçamento não tem arquivo.');
    fid = o.arquivo_id;
  }
  const b = DriveApp.getFileById(fid).getBlob();
  return { nome: b.getName(), mime: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) };
}
function cliCompraAutorizar_(q, ctx) {
  const p = cliCompraAchar_(ctx, q.numero);
  if (p.status !== 'Aguardando cliente') throw new Error('Esta compra não está esperando autorização (situação: ' + situacao_(p) + ').');
  const nome = String(q.nome || '').trim();
  if (nome.length < 5) throw new Error('Informe o seu nome completo para registrar a autorização.');
  const o = obraTab_(ctx, 'Orcamentos').all().find(x => x.pedido === p.numero && String(x.id) === String(q.orcamento));
  if (!o) throw new Error('Escolha o fornecedor.');
  const op = orcOpcoes_(o)[num_(q.opcao)];
  if (!op || !(num_(op.valor) > 0)) throw new Error('Escolha a condição de pagamento.');
  p.fornecedor_cod = o.fornecedor_cod; p.fornecedor = o.fornecedor; p.valor_total = num_(op.valor);
  p.condicao = op.tipo === 'avista' ? 'Faturamento direto' : op.tipo === 'faturado' ? 'Faturado' : op.tipo === 'parcelado' ? 'Parcelado' : (op.texto || 'Conforme orçamento');
  p.prazo_fat = op.tipo === 'faturado' ? num_(op.dias) || 30 : '';
  p.parcelas = op.tipo === 'parcelado' ? (num_(op.parcelas) || 2) + '×' + (op.dias ? ' a cada ' + num_(op.dias) + ' dias' : '') : '';
  p.status = 'Aprovado'; p.aprovado_por = 'Cliente: ' + nome; p.aprovado_em = new Date();
  // pagamento é do cliente: não passa pelo financeiro da Size; a ordem de compra já libera a entrega
  p.fin = 'Cliente'; p.entrega = 'Entrega liberada'; p.liberado_em = new Date();
  p.cli_decisao_json = JSON.stringify({ nome: nome.slice(0, 120), login: ctx.u.login, em: agora_(), orcamento: String(o.id), fornecedor: o.fornecedor, condicao: condTexto_(op), valor: num_(op.valor), recomendado: String(o.id) === String(p.cli_recomendado) });
  hist_(p, ctx, 'Autorizado pelo cliente (' + nome + '): ' + o.fornecedor + ' · ' + condTexto_(op) + ' · ' + brl_(op.valor) + (String(o.id) === String(p.cli_recomendado) || !p.cli_recomendado ? '' : ' (diferente da recomendação da Size)'));
  salvar_(ctx, p);
  let avisado = false;
  try { avisado = avisarAprovacao_(ctx, p); } catch (e) { log_(ctx, 'oc_falhou', p.numero + ' · ' + e.message); }
  log_(ctx, 'cli_compra_autorizar', p.numero + ' ' + o.fornecedor + ' ' + op.valor);
  return { msg: 'Compra autorizada. A Size foi avisada' + (avisado ? ' e a ordem de compra já foi para ' + o.fornecedor : ' e envia a ordem de compra para ' + o.fornecedor) + '.' };
}
/* cliente manda o comprovante de pagamento (fica no pedido, para a Size e o dossiê). Rota: cli_compra_comprovante */
function cliCompraComprovante_(q, ctx) {
  const p = cliCompraAchar_(ctx, q.numero);
  if (!cliAutorizou_(p) || (p.status !== 'Aprovado' && p.status !== 'Concluído')) throw new Error('Só dá para mandar o comprovante de uma compra que você autorizou.');
  if (!q.arquivo || !q.arquivo.b64) throw new Error('Escolha o arquivo do comprovante.');
  salvarArquivo_(ctx, p, 'COMPROVANTE', q.arquivo, 'cliente');
  hist_(p, ctx, 'Cliente enviou o comprovante de pagamento pelo portal');
  salvar_(ctx, p);
  log_(ctx, 'cli_compra_comprovante', p.numero);
  return { msg: 'Comprovante enviado. Ele fica guardado junto com a compra.' };
}
/* compra que o cliente autorizou e a Size cancelou: avisa o cliente por e-mail (chamado no aviso de cancelamento) */
function emailCliCancelada_(ctx, p) {
  if (!cliAutorizou_(p)) return;
  const g = obraGerenciada_(ctx.obra.id);
  if (!g) return;
  const c = g.cli, para = cliCompraEmails_(ctx, c);
  if (!para.length) return;
  const link = (c.slug && c.publicado_em ? cliUrl_(c.slug) : cliUrl_('')) + '#/c/compra/' + encodeURIComponent(p.numero) + '?o=' + encodeURIComponent(ctx.obra.id);
  const mot = cliCompraMotivoCanc_(p);
  const intro = 'A compra abaixo, que você autorizou na obra <b>' + h_(ctx.obra.nome) + '</b>, foi <b>cancelada</b> pela Size.<br>'
    + 'Fornecedor: <b>' + h_(p.fornecedor) + '</b> · ' + brl_(p.valor_total) + (mot ? '<br>Motivo: ' + h_(mot) : '')
    + '<br>O fornecedor foi avisado para não entregar. Se você já pagou, fale com a Size.' + botaoPortal_(link, 'Ver a compra');
  try { enviar_(para.join(','), 'Compra cancelada · ' + ctx.obra.nome + ' ' + tag_([p]), emailHtml_('Compra cancelada', intro, linhasEmail_(ctx, [p]), false)); }
  catch (e) { log_(ctx, 'email_falhou', p.numero + ' · cliente cancelamento · ' + e.message); }
}
function cliCompraRecusar_(q, ctx) {
  const p = cliCompraAchar_(ctx, q.numero);
  if (p.status !== 'Aguardando cliente') throw new Error('Esta compra não está esperando autorização.');
  const motivo = String(q.motivo || '').trim();
  if (motivo.length < 3) throw new Error('Conte para a Size o motivo (ex.: pedir outro orçamento, não precisa agora…).');
  p.status = 'Em cotação'; p.cli_recusa = motivo.slice(0, 500) + ' (' + ctx.u.nome + ', ' + hoje_() + ')';
  hist_(p, ctx, 'Cliente não autorizou: ' + motivo.slice(0, 300));
  salvar_(ctx, p);
  return { msg: 'Pronto. A Size foi avisada do motivo e volta a falar com você.' };
}

/* ---------- fornecedor: "Recebi o pedido" ---------- */
function fornCiente_(ctx, q) {
  const p = pedidoDoPortal_(ctx, q.numero);
  if (etapaFornecedor_(ctx, p) !== 'compra') throw new Error('Este pedido não está com você.');
  if (!p.forn_ciente_em) { p.forn_ciente_em = new Date(); hist_(p, ctx, 'Fornecedor confirmou que recebeu a ordem de compra'); salvar_(ctx, p); }
  return { msg: 'Obrigado! A Size foi avisada de que você recebeu o pedido.' };
}

/* dados de faturamento do cliente (ordem de compra e e-mail ao fornecedor) */
function faturarPara_(ctx) {
  const g = obraGerenciada_(ctx.obra.id);
  if (!g) return null;
  const c = g.cli;
  return { nome: c.razao_social || c.empresa || c.nome, cnpj: c.cnpj || '', email: c.email_fin || c.email || '', telefone: c.telefone || '', cidade: c.cidade || '' };
}
