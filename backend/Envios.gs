/**
 * Arquivos enviados pelo cliente (portal): ele escolhe a obra (ou "sem obra") e diz do que se trata; o arquivo vai para
 * "<pasta da obra>/Enviados pelo cliente" ou, sem obra, "Compras Size/Clientes/<cliente>/Enviados pelo cliente", com a
 * data do envio no nome. A Size recebe o aviso no sino e faz a marcação: nome certo, tipo, validade, se o cliente vê e,
 * se ainda não tinha, a obra. Conferido com obra, o arquivo é movido para "Contratos do cliente" da obra e entra em
 * Contratos e documentos (ContratosCliente) — e assim aparece na área Documentos do portal quando "cliente vê".
 * ZIP e pasta inteira: o próprio portal abre e manda um arquivo por vez (pasta de origem em "pasta").
 */
const ENV_TIPOS_ = ['ART', 'Licença', 'Projeto', 'Alvará', 'Contrato', 'Aditivo', 'Outro'];
const ENV_MAX_B64_ = 14000000;   // ~10 MB por arquivo (limite do Apps Script por chamada)

function envPastaCliente_(c) {
  const r = raizPasta_(), it = r.getFoldersByName('Clientes'), base = it.hasNext() ? it.next() : r.createFolder('Clientes');
  const nome = String(c.nome || c.id).replace(/[\\/:*?"<>|]/g, '-').slice(0, 80), it2 = base.getFoldersByName(nome);
  return it2.hasNext() ? it2.next() : base.createFolder(nome);
}
function envPastaObra_(obraId) {
  const o = central_('Obras').all().find(x => String(x.id) === String(obraId));
  if (!o) throw new Error('Obra não encontrada.');
  return { o: o, pasta: pastaObra_({ obra: o }) };
}
function envSub_(pasta, nome) { const it = pasta.getFoldersByName(nome); return it.hasNext() ? it.next() : pasta.createFolder(nome); }
const envNomeLimpo_ = s => String(s || '').replace(/[\\/:*?"<>|\r\n]+/g, '-').replace(/\s+/g, ' ').trim();

/* ---------- portal: o cliente envia (um arquivo por chamada) e vê os que mandou ---------- */
function cliEnvio_(q, ctx) {
  const c = ctx.cli, obra = String(q.obra || '');
  if (obra && !cliEmpsU_(c, ctx.u).some(e => e.obra === obra)) throw new Error('Esta obra não está liberada para você.');
  const desc = String(q.descricao || '').trim().slice(0, 200);
  if (desc.length < 3) throw new Error('Diga do que se trata (ex.: licença ambiental renovada).');
  const a = q.arquivo || {}, b64 = String(a.b64 || '').replace(/^data:[^,]+,/, '');
  if (!b64) throw new Error('Arquivo vazio.');
  if (b64.length > ENV_MAX_B64_) throw new Error('"' + (a.nome || 'arquivo') + '" passa de 10 MB.');
  const original = envNomeLimpo_(a.nome || 'arquivo').slice(0, 120), pastaOrig = envNomeLimpo_(q.pasta).slice(0, 80);
  const destino = envSub_(obra ? envPastaObra_(obra).pasta : envPastaCliente_(c), 'Enviados pelo cliente');
  const nome = hojeYmd_() + ' - ' + (pastaOrig ? pastaOrig + ' - ' : '') + original;
  const bytes = Utilities.base64Decode(b64), mime = mimeSeguro_(bytes, a.mime);
  const f = destino.createFile(Utilities.newBlob(bytes, mime, nome));
  const r = { id: 'EV-' + Utilities.getUuid().slice(0, 8), cliente_id: String(c.id), obra_id: obra, lote: String(q.lote || '').slice(0, 40), arquivo_id: f.getId(),
    nome_original: original, pasta: pastaOrig, descricao: desc, mime: mime, tamanho: Math.round(b64.length * 3 / 4),
    enviado_em: new Date(), enviado_por: ctx.u.nome, status: 'recebido' };
  central_('ClienteEnvios').insert(r);
  log_(ctx, 'cliente_envio', c.nome + ' · ' + (obra || 'sem obra') + ' · ' + original);
  return { ok: true, id: r.id };
}
function envPub_(r, obras) {
  const o = obras[String(r.obra_id)];
  return { id: String(r.id), obra_id: String(r.obra_id || ''), obra_nome: o ? o.nome : '', lote: String(r.lote || ''), nome_original: r.nome_original, pasta: r.pasta || '',
    descricao: r.descricao, mime: r.mime, tamanho: num_(r.tamanho), enviado_em: fmtVal_(r.enviado_em), enviado_por: r.enviado_por || '', status: r.status,
    nome_final: r.nome_final || '', tipo: r.tipo || '', validade: r.validade ? ymd_(r.validade) : '', cliente_ve: sim_(r.cliente_ve), conferido_em: fmtVal_(r.conferido_em), conferido_por: r.conferido_por || '' };
}
function envObras_() { const m = {}; central_('Obras').all().forEach(o => { m[String(o.id)] = o; }); return m; }
function cliEnvios_(q, ctx) {
  const ob = envObras_(), E = cliEmpsU_(ctx.cli, ctx.u);
  return {
    obras: E.map(e => ({ id: e.obra, nome: ob[e.obra] ? ob[e.obra].nome : e.obra })),
    envios: central_('ClienteEnvios').all().filter(r => String(r.cliente_id) === String(ctx.cli.id) &&
      (r.obra_id ? E.some(e => String(e.obra) === String(r.obra_id)) : (cliAcesso_(ctx.u).obras === 'todas' || String(r.enviado_por) === String(ctx.u.nome)))).map(r => envPub_(r, ob)).sort((a, b) => String(b.enviado_em).localeCompare(String(a.enviado_em)))
  };
}

/* ---------- Size: lista, abre e confere (marcação) ---------- */
function envListar_(q, ctx) {
  const ob = envObras_(), c = cliAchar_(q.cliente);
  if (!c) throw new Error('Cliente não encontrado.');
  return {
    tipos: ENV_TIPOS_,
    obras: cliEmps_(c).map(e => ({ id: e.obra, nome: ob[e.obra] ? ob[e.obra].nome : e.obra })),
    envios: central_('ClienteEnvios').all().filter(r => String(r.cliente_id) === String(c.id)).map(r => envPub_(r, ob)).sort((a, b) => (a.status === 'recebido' ? 0 : 1) - (b.status === 'recebido' ? 0 : 1) || String(b.enviado_em).localeCompare(String(a.enviado_em)))
  };
}
function envAchar_(id) { const r = central_('ClienteEnvios').all().find(x => String(x.id) === String(id)); if (!r) throw new Error('Arquivo não encontrado.'); return r; }
function envArquivo_(q, ctx) {
  const r = envAchar_(q.id), f = DriveApp.getFileById(r.arquivo_id);
  return { nome: f.getName(), mime: r.mime || f.getMimeType(), b64: Utilities.base64Encode(f.getBlob().getBytes()) };
}
function envConferir_(q, ctx) {
  const T = central_('ClienteEnvios'), r = envAchar_(q.id);
  const nome = envNomeLimpo_(q.nome).slice(0, 140), tipo = ENV_TIPOS_.indexOf(q.tipo) >= 0 ? q.tipo : 'Outro';
  if (nome.length < 3) throw new Error('Dê o nome do documento.');
  const obra = String(q.obra || r.obra_id || '');
  const c = cliAchar_(r.cliente_id);
  if (obra && !cliEmps_(c).some(e => e.obra === obra)) throw new Error('Esta obra não está ligada a este cliente.');
  const f = DriveApp.getFileById(r.arquivo_id), ext = (String(r.nome_original).match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0];
  const data = ymd_(r.enviado_em) || hojeYmd_();
  f.setName(data + ' - ' + nome + ext);
  Object.assign(r, { nome_final: nome, tipo: tipo, validade: q.validade ? ymd_(q.validade) : '', cliente_ve: q.cliente_ve ? 'Sim' : 'Não',
    obra_id: obra, status: 'conferido', conferido_em: new Date(), conferido_por: ctx.u.nome });
  if (obra) {
    // com obra: vai para "Contratos do cliente" da obra e entra em Contratos e documentos (o portal mostra se "cliente vê")
    const { o, pasta } = envPastaObra_(obra);
    try { f.moveTo(envSub_(pasta, 'Contratos do cliente')); } catch (e) { /* fica onde está */ }
    const cx = { u: ctx.u, obra: o, ss: SpreadsheetApp.openById(o.planilha_id) }, C = obraTab_(cx, 'ContratosCliente');
    let cc = r.cc_id ? C.all().find(x => String(x.id) === String(r.cc_id)) : null;
    const dados = { tipo: tipo, numero: nome.slice(0, 60), data: data, descricao: (r.descricao + (r.validade ? ' · validade ' + ymd_(r.validade) : '')).slice(0, 500),
      arquivo_id: r.arquivo_id, arquivo_nome: nome + ext, cliente: r.cliente_ve };
    if (cc) { Object.assign(cc, dados); C.update(cc); }
    else { cc = Object.assign({ id: 'CC-' + Utilities.getUuid().slice(0, 8), valor: 0, dias_uteis: 0, criado_em: new Date(), criado_por: ctx.u.nome + ' (enviado pelo cliente)' }, dados); C.insert(cc); }
    r.cc_id = cc.id;
  }
  T.update(r);
  log_(ctx, 'cliente_envio_conferido', c.nome + ' · ' + nome);
  return { msg: obra ? 'Conferido e guardado nos documentos da obra.' : 'Conferido. Fica na pasta do cliente até ligar a uma obra.' };
}
function envExcluir_(q, ctx) {
  const T = central_('ClienteEnvios'), r = envAchar_(q.id);
  try { DriveApp.getFileById(r.arquivo_id).setTrashed(true); } catch (e) { /* já foi */ }
  T.removeWhere(x => String(x.id) === String(r.id));
  log_(ctx, 'cliente_envio_excluido', r.nome_original);
  return { msg: 'Arquivo excluído (vai para a lixeira do Drive).' };
}

/* ---------- sino: o que os clientes mandaram e ainda não foi conferido (só administradores) ---------- */
function envNotif_(ctx) {
  if (!ctx.admin) return [];
  const R = central_('ClienteEnvios').all().filter(r => r.status === 'recebido');
  if (!R.length) return [];
  const ob = envObras_(), cls = {}, grupos = {};
  central_('Clientes').all().forEach(c => { cls[String(c.id)] = c; });
  R.forEach(r => { const k = r.cliente_id + '|' + (r.lote || r.id); (grupos[k] = grupos[k] || []).push(r); });
  return Object.keys(grupos).map(k => {
    const L = grupos[k], r = L[0], c = cls[String(r.cliente_id)] || {}, o = ob[String(r.obra_id)];
    return { id: 'env|' + k, obra: '', obra_nome: c.nome || 'Cliente', numero: L.length > 1 ? L.length + ' arquivos' : r.nome_original, etapa: 'cli_envio',
      rota: '#/admin/cliente/' + encodeURIComponent(r.cliente_id), texto: (c.nome || 'Cliente') + ' enviou ' + (L.length > 1 ? L.length + ' arquivos' : 'um arquivo') + (o ? ' · obra ' + o.nome : ' · sem obra'),
      resumo: r.descricao, situacao: '', prioridade: '', quando: fmtVal_(r.enviado_em) };
  });
}
