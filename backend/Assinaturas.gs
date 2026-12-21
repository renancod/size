/**
 * ASSINATURA ELETRÔNICA dentro do sistema (sem custo por documento).
 *
 * Como funciona:
 *  - o documento (PDF) é congelado: guardamos uma cópia no Drive e a "impressão digital" dele (SHA-256);
 *  - cada parte assina na sua vez (ordem definida): o cliente pelo portal, o empreiteiro (ou outra pessoa de fora) pelo link,
 *    a Size dentro do app. Cada um confirma nome e CPF/CNPJ e marca que leu e concorda;
 *  - fica registrado: data e hora, quem estava logado (ou o link usado), o aparelho e a impressão digital do documento;
 *  - com todas as assinaturas, o app junta ao PDF uma página de assinaturas com o código de verificação, e qualquer pessoa
 *    confere em assinar.html?v=CÓDIGO (mostra quem assinou e quando, e compara o PDF com a impressão digital guardada);
 *  - base legal: assinatura eletrônica entre as partes que aceitam essa forma (MP 2.200-2/2001, art. 10, § 2º; Lei 14.063/2020).
 *    A minuta do contrato traz a cláusula em que as partes aceitam assinar assim. Anexar um PDF assinado por fora continua valendo.
 *
 * Tipos de documento: contrato_emp (contrato de empreiteiro), contrato_cli (contrato/aditivo com o cliente), medicao (boletim de medição).
 */
const ASS_ST_ = { ag: 'Aguardando', ok: 'Assinado', canc: 'Cancelado', rec: 'Recusado' };
const ASS_TIPOS_ = { contrato_emp: 'Contrato de empreiteiro', contrato_cli: 'Contrato com o cliente', medicao: 'Boletim de medição' };
const ASS_PERM_ = { contrato_emp: 'contrato_gerir', contrato_cli: 'orc_gerir', medicao: 'medicao_aprovar' };
const ASS_LINK_DIAS = 30;
const ASS_ACEITE_ = 'Li o documento por inteiro, concordo com o seu conteúdo e o assino eletronicamente. Reconheço esta assinatura como válida (MP 2.200-2/2001, art. 10, § 2º, e Lei 14.063/2020).';

const assPartes_ = a => json_(a.partes_json, []);
const assAchar_ = id => { const a = central_('Assinaturas').all().find(x => String(x.id) === String(id)); if (!a) throw new Error('Documento para assinatura não encontrado.'); return a; };
function assHist_(a, quem, acao, nota) {
  const h = json_(a.historico_json, []);
  h.push({ q: Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), por: quem, acao: acao, nota: String(nota || '').slice(0, 300) });
  a.historico_json = JSON.stringify(h);
}
const assHash_ = bytes => hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
function assCodigo_() { const s = Utilities.getUuid().replace(/-/g, '').toUpperCase(); return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12); }
/* é a vez desta parte? todas as de ordem menor precisam ter assinado */
const assVez_ = (L, p) => p.status === 'aguardando' && L.every(x => num_(x.ordem) >= num_(p.ordem) || x.status === 'assinado');
const assDocMask_ = d => { const s = String(d || '').replace(/\D/g, ''); return s.length === 11 ? '***.' + s.slice(3, 6) + '.' + s.slice(6, 9) + '-**' : s.length === 14 ? String(d) : s ? '***' + s.slice(-3) : ''; };
function assDocOk_(d) {
  const s = String(d || '').replace(/\D/g, '');
  if (s.length === 11) return empCpfOk_(s);
  if (s.length === 14) { try { cliCnpj_(s); return true; } catch (e) { return false; } }
  return false;
}
function assUrl_() { return String(config_().APP_URL || APP_URL_PADRAO).replace(/\/?$/, '/'); }
function assLink_(a, p) {
  const c = Utilities.base64EncodeWebSafe(JSON.stringify({ a: String(a.id), p: String(p.id), e: Date.now() + ASS_LINK_DIAS * 864e5 }), Utilities.Charset.UTF_8);
  return assUrl_() + 'assinar.html?t=' + c + '.' + assinar_('ass' + c);
}
const assVerificarUrl_ = a => assUrl_() + 'assinar.html?v=' + encodeURIComponent(a.codigo);

/* documento atual (não cancelado) de um contrato / medição */
function assDoDoc_(ctx, tipo, ref) {
  return central_('Assinaturas').all().filter(a => String(a.obra_id) === String(ctx.obra.id) && a.tipo === tipo && String(a.ref) === String(ref) && a.status !== ASS_ST_.canc)
    .sort((a, b) => String(fmtVal_(b.criado_em)).localeCompare(String(fmtVal_(a.criado_em))))[0] || null;
}
function assPub_(a, extra) {
  const L = assPartes_(a);
  return Object.assign({
    id: String(a.id), codigo: a.codigo, tipo: a.tipo, tipo_txt: ASS_TIPOS_[a.tipo] || a.tipo, ref: String(a.ref), titulo: a.titulo, obra_id: String(a.obra_id), obra_nome: a.obra_nome, status: a.status,
    hash: a.hash, final: !!a.final_id, final_hash: String(a.final_hash || ''), criado_em: fmtVal_(a.criado_em), criado_por: a.criado_por, concluido_em: fmtVal_(a.concluido_em), motivo: String(a.motivo || ''),
    verificar_url: assVerificarUrl_(a),
    partes: L.map(p => ({ id: p.id, papel: p.papel, tipo: p.tipo, canal: p.canal, nome: p.nome, doc: p.doc || '', email: p.email || '', telefone: p.telefone || '', ordem: num_(p.ordem), status: p.status,
      vez: a.status === ASS_ST_.ag && assVez_(L, p), assinado_em: p.assinado_em || '', assinou_nome: p.assinou_nome || '', assinou_doc: p.assinou_doc || '', por: p.por || '', recusa: p.recusa || '' })),
    historico: json_(a.historico_json, [])
  }, extra || {});
}
/* versão para o portal do cliente */
function assPubCli_(a, ctx) {
  const L = assPartes_(a), minha = L.find(p => p.tipo === 'cliente' && String(p.cliente_id) === String(ctx.cli.id) && a.status === ASS_ST_.ag && assVez_(L, p));
  return { id: String(a.id), codigo: a.codigo, titulo: a.titulo, tipo_txt: ASS_TIPOS_[a.tipo] || a.tipo, status: a.status, final: !!a.final_id, criado_em: fmtVal_(a.criado_em), concluido_em: fmtVal_(a.concluido_em), hash: a.hash,
    verificar_url: assVerificarUrl_(a), minha_vez: minha ? minha.id : '', minha_nome: minha ? minha.nome : '', minha_doc: minha ? minha.doc || '' : '', aceite: ASS_ACEITE_,
    partes: L.map(p => ({ papel: p.papel, nome: p.nome, status: p.status, vez: a.status === ASS_ST_.ag && assVez_(L, p), assinado_em: p.assinado_em || '' })) };
}
function assPendenteCliente_(ctx, tipo, ref) {
  const a = assDoDoc_(ctx, tipo, ref);
  return !!(a && a.status === ASS_ST_.ag && assPartes_(a).some(p => p.tipo === 'cliente' && String(p.cliente_id) === String(ctx.cli.id) && assVez_(assPartes_(a), p)));
}

/* ---------- criar (Size) ---------- */
function assCriar_(q, ctx) {
  const tipo = String(q.tipo || '');
  if (!ASS_TIPOS_[tipo]) throw new Error('Tipo de documento inválido.');
  if (tipo === 'contrato_emp') exigirObraOuEmp_(ctx, ASS_PERM_[tipo]); else exigir_(ctx, ASS_PERM_[tipo]);
  if (assDoDoc_(ctx, tipo, q.ref) && assDoDoc_(ctx, tipo, q.ref).status !== ASS_ST_.rec) throw new Error('Este documento já foi enviado para assinatura. Para mandar outra versão, cancele a atual.');
  let blob, titulo = String(q.titulo || '').trim(), pasta;
  if (tipo === 'contrato_emp') {
    const T = obraTab_(ctx, 'Contratos'), c = ctrAchar_(ctx, q.ref);
    if (c.status !== CTR_ST_.rasc) throw new Error('Só contrato em rascunho vai para assinatura (o vigente já está assinado).');
    ctrExigeLiberado_(ctx, c);
    if (!q.pdf || !q.pdf.b64) throw new Error('PDF do contrato vazio.');
    blob = Utilities.newBlob(Utilities.base64Decode(q.pdf.b64), 'application/pdf', 'Contrato ' + ctrRotulo_(c) + '.pdf');
    titulo = titulo || 'Contrato ' + ctrRotulo_(c) + ' · ' + c.empreiteiro_nome;
    pasta = ctrPasta_(ctx, c, T);
  } else if (tipo === 'contrato_cli') {
    const c = obraTab_(ctx, 'ContratosCliente').all().find(x => String(x.id) === String(q.ref));
    if (!c) throw new Error('Documento não encontrado.');
    if (q.pdf && q.pdf.b64) blob = Utilities.newBlob(Utilities.base64Decode(q.pdf.b64), 'application/pdf', c.tipo + ' ' + c.numero + '.pdf');
    else {
      if (!c.arquivo_id) throw new Error('Anexe o PDF do documento antes de mandar para assinatura.');
      const f = DriveApp.getFileById(c.arquivo_id);
      if (!/pdf/i.test(f.getMimeType())) throw new Error('Para assinar eletronicamente o documento precisa ser PDF (este é imagem).');
      blob = f.getBlob();
    }
    titulo = titulo || c.tipo + ' ' + c.numero + (c.descricao ? ' · ' + c.descricao : '');
    pasta = ccPasta_(ctx);
  } else {
    const m = obraTab_(ctx, 'Medicoes').all().find(x => String(x.id) === String(q.ref));
    if (!m || !m.pdf_id || [MED_ST_.ok, MED_ST_.paga].indexOf(m.status) < 0) throw new Error('Só medição aprovada (com o PDF arquivado) vai para assinatura.');
    blob = DriveApp.getFileById(m.pdf_id).getBlob();
    titulo = titulo || 'Medição ' + (m.numero || m.id) + ' · ' + (m.empreiteiro_nome || '');
    pasta = m.pasta_id ? DriveApp.getFolderById(m.pasta_id) : subpasta_(pastaObra_(ctx), 'Medições');
  }
  const bytes = blob.getBytes();
  if (bytes.length > 10500000) throw new Error('PDF maior que 10 MB.');
  const head = String.fromCharCode.apply(null, bytes.slice(0, 5).map(b => b & 255));
  if (head !== '%PDF-') throw new Error('O arquivo não é um PDF.');
  // partes, na ordem em que assinam
  const cli = ctcCliente_(ctx.obra.id) || central_('Clientes').all().find(x => sim_(x.ativo) && cliEmps_(x).some(e => e.obra === String(ctx.obra.id)));
  const partes = [].concat(q.partes || []).filter(p => p && String(p.nome || '').trim()).map((p, i) => {
    const t = ['cliente', 'empreiteiro', 'size', 'outro'].indexOf(p.tipo) >= 0 ? p.tipo : 'outro';
    const canal = t === 'size' ? 'app' : t === 'cliente' && cli ? 'portal' : 'link';
    const email = String(p.email || '').trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido de ' + p.nome + '.');
    return { id: 'P' + (i + 1), papel: String(p.papel || '').trim().slice(0, 60) || 'Parte', tipo: t, canal: canal, nome: String(p.nome).trim().slice(0, 160), doc: String(p.doc || '').trim().slice(0, 30),
      email: email, telefone: String(p.telefone || '').trim().slice(0, 40), cliente_id: canal === 'portal' ? String(cli.id) : '', usuario_id: t === 'size' && p.usuario_id ? String(p.usuario_id) : '',
      ordem: Math.max(1, Math.round(num_(p.ordem) || i + 1)), status: 'aguardando' };
  });
  const US = central_('Usuarios').all().filter(u => sim_(u.ativo) && !u.cliente_id);
  partes.filter(p => p.tipo === 'size' && !p.usuario_id).forEach(p => {
    const u = US.find(x => (p.email && norm_(x.email) === norm_(p.email)) || norm_(x.nome) === norm_(p.nome));
    if (u) p.usuario_id = String(u.id);
  });
  if (partes.length < 2) throw new Error('Inclua pelo menos duas partes para assinar.');
  if (!partes.some(p => p.tipo === 'size')) throw new Error('Inclua quem assina pela Size.');
  const file = pasta.createFile(Utilities.newBlob(bytes, 'application/pdf', 'PARA ASSINAR_' + stamp_() + '_' + limpa_(titulo) + '.pdf'));
  const T = central_('Assinaturas');
  const a = { id: T.proxCodigo('id', 'AS-', 4), codigo: assCodigo_(), tipo: tipo, obra_id: String(ctx.obra.id), obra_nome: ctx.obra.nome, ref: String(q.ref), titulo: titulo.slice(0, 200),
    arquivo_id: file.getId(), arquivo_nome: file.getName(), hash: assHash_(bytes), status: ASS_ST_.ag, partes_json: JSON.stringify(partes), historico_json: '[]', criado_em: new Date(), criado_por: ctx.u.nome };
  assHist_(a, ctx.u.nome, 'Enviado para assinatura', partes.map(p => p.papel + ': ' + p.nome).join(' · '));
  T.insert(a);
  assLigarDoc_(ctx, a);
  assAvisarVez_(ctx, a);
  log_(ctx, 'ass_criar', a.id + ' ' + titulo);
  return { msg: 'Documento enviado para assinatura. Código de verificação ' + a.codigo + '.', id: a.id, links: assLinksVez_(a) };
}
/* guarda no documento de origem qual é a assinatura em andamento */
function assLigarDoc_(ctx, a) {
  const tab = { contrato_emp: 'Contratos', contrato_cli: 'ContratosCliente', medicao: 'Medicoes' }[a.tipo], T = obraTab_(ctx, tab), r = T.all().find(x => String(x.id) === String(a.ref));
  if (!r) return;
  r.ass_id = a.id;
  if (a.tipo === 'contrato_emp') { r.minuta_id = a.arquivo_id; r.minuta_em = new Date(); ctrHist_(r, ctx, 'Enviado para assinatura eletrônica', 'código ' + a.codigo); }
  T.update(r);
}
/* links das partes de fora que já podem assinar (para copiar e mandar pelo WhatsApp) */
function assLinksVez_(a) {
  const L = assPartes_(a);
  return L.filter(p => p.canal === 'link' && a.status === ASS_ST_.ag && assVez_(L, p)).map(p => ({ parte: p.id, papel: p.papel, nome: p.nome, telefone: p.telefone || '', url: assLink_(a, p) }));
}
/* quem é a vez recebe o e-mail (link) ou o aviso no portal/app */
function assAvisarVez_(ctx, a) {
  const L = assPartes_(a);
  L.filter(p => assVez_(L, p) && !p.avisado).forEach(p => {
    p.avisado = agora_();
    try {
      if (p.canal === 'link' && /@/.test(p.email)) assEmail_(p.email, 'Documento para assinar · ' + a.titulo, 'Olá, ' + p.nome + '. A ' + empresa_() + ' enviou um documento para você assinar: <b>' + h_(a.titulo) + '</b>.', assLink_(a, p), 'Ler e assinar');
      if (p.canal === 'portal') {
        const c = cliAchar_(p.cliente_id);
        if (c) {
          // só os logins que acompanham esta obra e têm a área do documento (contratações, financeiro…) liberada
          const para = [c.email].concat(central_('Usuarios').all().filter(u => sim_(u.ativo) && u.email && String(u.cliente_id) === String(c.id)
            && cliEmpsU_(c, u).some(e => e.obra === String(a.obra_id) && assCliVe_(e.modulos, a))).map(u => u.email)).map(e => String(e || '').trim().toLowerCase()).filter((e, i, l) => /@/.test(e) && l.indexOf(e) === i);
          const link = (c.slug && c.publicado_em ? cliUrl_(c.slug) : cliUrl_('')) + '#/c/assinatura/' + encodeURIComponent(a.id) + '?o=' + encodeURIComponent(a.obra_id);
          if (para.length) assEmail_(para.join(','), 'Documento para assinar · ' + a.titulo, 'A ' + empresa_() + ' enviou um documento para você assinar no portal: <b>' + h_(a.titulo) + '</b> (obra ' + h_(a.obra_nome) + ').', link, 'Abrir o portal e assinar');
        }
      }
    } catch (e) { log_(ctx, 'email_falhou', a.id + ' · ' + p.nome + ' · ' + e.message); }
  });
  a.partes_json = JSON.stringify(L);
  central_('Assinaturas').update(a);
}
function assEmail_(para, assunto, intro, link, botao) {
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1d2433;max-width:560px"><div style="background:#0E2A6B;padding:14px 18px;color:#fff;border-radius:8px 8px 0 0"><b>' + h_(empresa_()) + '</b> · assinatura eletrônica</div>'
    + '<div style="border:1px solid #e3e6ec;border-top:0;padding:18px;border-radius:0 0 8px 8px"><p>' + intro + '</p>' + (link ? botaoPortal_(link, botao) : '')
    + '<p style="color:#6b7280;font-size:12px">A assinatura é feita no próprio sistema: você lê o PDF, confirma nome e CPF e assina. Fica registrado data, hora e o código do documento.</p></div></div>';
  GmailApp.sendEmail(para, assunto, 'Abra este e-mail em formato HTML.', { htmlBody: html, name: empresa_() });
  usoEmail_(para);
}

/* ---------- assinar (qualquer canal) ---------- */
function assRegistrar_(ctx, a, parteId, q, por) {
  if (a.status !== ASS_ST_.ag) throw new Error(a.status === ASS_ST_.ok ? 'Este documento já foi assinado por todos.' : 'Este documento não está mais aguardando assinatura (' + a.status.toLowerCase() + ').');
  const L = assPartes_(a), p = L.find(x => x.id === String(parteId));
  if (!p) throw new Error('Parte não encontrada.');
  if (p.status === 'assinado') throw new Error('Esta parte já assinou.');
  if (!assVez_(L, p)) throw new Error('Ainda não é a sua vez: falta ' + L.filter(x => num_(x.ordem) < num_(p.ordem) && x.status !== 'assinado').map(x => x.papel + ' (' + x.nome + ')').join(', ') + ' assinar.');
  const nome = String(q.nome || '').trim(), doc = String(q.doc || '').trim();
  if (nome.length < 5 || nome.indexOf(' ') < 0) throw new Error('Digite o seu nome completo.');
  if (!assDocOk_(doc)) throw new Error('CPF (ou CNPJ) inválido: confira os números.');
  if (!q.concordo) throw new Error('Marque que leu e concorda para assinar.');
  if (q.hash && String(q.hash).toLowerCase() !== String(a.hash).toLowerCase()) throw new Error('O documento mudou desde que você abriu. Abra de novo antes de assinar.');
  const dg = doc.replace(/\D/g, ''), cad = String(p.doc || '').replace(/\D/g, '');
  if (cad.length === 11 && dg !== cad) throw new Error('O CPF não confere com o cadastrado para esta parte (' + p.nome + ').');
  if (cad.length === 14 && dg.length === 14 && dg !== cad) throw new Error('O CNPJ não confere com o cadastrado para esta parte (' + p.nome + ').');
  assOrigemViva_(ctx, a);
  p.status = 'assinado'; p.assinado_em = agora_(); p.assinado_iso = new Date().toISOString(); p.assinou_nome = nome.slice(0, 160);
  p.assinou_doc = dg.length === 11 ? empCpfFmt_(dg) : cliCnpj_(dg); p.por = por; p.ua = String(q.ua || '').slice(0, 220); p.aceite = ASS_ACEITE_; p.hash = a.hash;
  a.partes_json = JSON.stringify(L);
  assHist_(a, nome, 'Assinou', p.papel + ' · ' + por);
  const todos = L.every(x => x.status === 'assinado');
  if (todos) { a.status = ASS_ST_.ok; a.concluido_em = new Date(); assHist_(a, 'Sistema', 'Assinado por todos', ''); }
  central_('Assinaturas').update(a);
  if (todos) assConcluido_(ctx, a); else assAvisarVez_(ctx, a);
  return { msg: todos ? 'Assinado. Todas as partes assinaram: o documento está valendo.' : 'Assinatura registrada. Agora é a vez de ' + L.filter(x => assVez_(L, x)).map(x => x.papel).join(' e ') + '.', concluido: todos, codigo: a.codigo };
}
/* o documento de origem não pode ter sido cancelado depois de mandado para assinatura */
function assOrigemViva_(ctx, a) {
  if (a.tipo !== 'contrato_emp' || !ctx.ss) return;
  const c = obraTab_(ctx, 'Contratos').all().find(x => String(x.id) === String(a.ref));
  if (!c || c.status === CTR_ST_.canc) throw new Error('O contrato deste documento foi cancelado: a assinatura não vale mais.');
}
function assRecusar_(ctx, a, parteId, motivo, por) {
  if (a.status !== ASS_ST_.ag) throw new Error('Este documento não está aguardando assinatura.');
  const L = assPartes_(a), p = L.find(x => x.id === String(parteId));
  if (!p || p.status !== 'aguardando') throw new Error('Parte não encontrada.');
  if (!assVez_(L, p)) throw new Error('Ainda não é a sua vez: aguarde as partes anteriores assinarem.');
  const m = String(motivo || '').trim();
  if (m.length < 5) throw new Error('Explique o que precisa mudar.');
  p.status = 'recusado'; p.recusa = m.slice(0, 600); a.status = ASS_ST_.rec; a.motivo = p.papel + ' (' + p.nome + '): ' + m.slice(0, 400);
  a.partes_json = JSON.stringify(L); assHist_(a, p.nome, 'Recusou', m + ' · ' + por);
  central_('Assinaturas').update(a);
  return { msg: 'Recusa registrada. A Size foi avisada e vai ajustar o documento.' };
}
/* todas as partes assinaram: efeito no documento de origem e cópia por e-mail para quem tem e-mail */
function assConcluido_(ctx, a) {
  try {
    if (a.tipo === 'contrato_emp') {
      const T = obraTab_(ctx, 'Contratos'), c = T.all().find(x => String(x.id) === String(a.ref));
      if (c) {
        c.pdf_id = a.arquivo_id; c.pdf_nome = 'Contrato assinado eletronicamente (' + a.codigo + ').pdf'; c.data_assinatura = new Date(); c.ass_id = a.id;
        if (!c.vigencia_ini) c.vigencia_ini = new Date();
        ctrHist_(c, ctx, 'Assinado eletronicamente por todas as partes', 'código ' + a.codigo);
        T.update(c);
        if (c.status === CTR_ST_.rasc) { try { ctrStatus_({ id: c.id, op: 'ativar' }, ctx); } catch (e) { assHist_(a, 'Sistema', 'Contrato não ativado sozinho', e.message); central_('Assinaturas').update(a); } }
      }
    } else if (a.tipo === 'medicao') {
      const T = obraTab_(ctx, 'Medicoes'), m = T.all().find(x => String(x.id) === String(a.ref));
      if (m) { m.ass_id = a.id; medHist_(m, ctx, 'Assinada eletronicamente', 'código ' + a.codigo); T.update(m); }
    }
  } catch (e) { log_(ctx, 'ass_concluir_falhou', a.id + ' · ' + e.message); }
  const para = assPartes_(a).map(p => String(p.email || '').trim().toLowerCase()).filter((e, i, l) => /@/.test(e) && l.indexOf(e) === i);
  if (para.length) try { assEmail_(para.join(','), 'Documento assinado · ' + a.titulo, 'Todas as partes assinaram <b>' + h_(a.titulo) + '</b>. Código de verificação: <b>' + a.codigo + '</b>.', assVerificarUrl_(a), 'Ver as assinaturas'); }
  catch (e) { log_(ctx, 'email_falhou', a.id + ' · cópia final · ' + e.message); }
}

/* ---------- rotas da Size (app) ---------- */
function assObraAchar_(ctx, id) {
  const a = assAchar_(id);
  if (String(a.obra_id) !== String(ctx.obra.id)) throw new Error('Documento de outra obra.');
  return a;
}
const assPodeVer_ = (ctx, a) => a.tipo === 'contrato_emp' ? (pode_(ctx, ['contrato_ver', 'contrato_gerir']) || nivelEmp_(ctx.u) === 'Gerir') : a.tipo === 'contrato_cli' ? pode_(ctx, ['orc_ver', 'orc_gerir']) : pode_(ctx, ['medicao_ver', 'medicao_lancar', 'medicao_aprovar']);
const assPodeGerir_ = (ctx, a) => a.tipo === 'contrato_emp' ? (pode_(ctx, 'contrato_gerir') || nivelEmp_(ctx.u) === 'Gerir') : pode_(ctx, ASS_PERM_[a.tipo]);
function assDetalhe_(q, ctx) {
  const a = q.id ? assObraAchar_(ctx, q.id) : assDoDoc_(ctx, q.tipo, q.ref);
  if (!a) return { assinatura: null };
  if (!assPodeVer_(ctx, a)) throw new Error('Você não tem acesso a este documento.');
  const ger = assPodeGerir_(ctx, a);
  return { assinatura: assPub_(a, { pode_gerir: ger, links: ger ? assLinksVez_(a) : [], aceite: ASS_ACEITE_,
    minha_vez: (assPartes_(a).find(p => p.tipo === 'size' && a.status === ASS_ST_.ag && assVez_(assPartes_(a), p) && ger && (!p.usuario_id || String(p.usuario_id) === String(ctx.u.id))) || {}).id || '' }) };
}
function assListar_(q, ctx) {
  const L = central_('Assinaturas').all().filter(a => String(a.obra_id) === String(ctx.obra.id) && assPodeVer_(ctx, a));
  return { assinaturas: L.map(a => assPub_(a)).sort((a, b) => (a.status !== ASS_ST_.ag) - (b.status !== ASS_ST_.ag) || String(b.criado_em).localeCompare(String(a.criado_em))) };
}
function assDoc_(q, ctx, a) {
  a = a || assObraAchar_(ctx, q.id);
  const id = q.final && a.final_id ? a.final_id : a.arquivo_id, f = DriveApp.getFileById(id);
  return { nome: (q.final && a.final_id ? 'Assinado - ' : '') + limpa_(a.titulo) + '.pdf', mime: 'application/pdf', b64: Utilities.base64Encode(f.getBlob().getBytes()), hash: a.hash, final: !!(q.final && a.final_id) };
}
function assDocApp_(q, ctx) { const a = assObraAchar_(ctx, q.id); if (!assPodeVer_(ctx, a)) throw new Error('Você não tem acesso a este documento.'); return assDoc_(q, ctx, a); }
function assAssinarApp_(q, ctx) {
  const a = assObraAchar_(ctx, q.id);
  if (!assPodeGerir_(ctx, a)) throw new Error('Você não tem permissão para assinar este documento pela Size.');
  const p = assPartes_(a).find(x => x.id === String(q.parte));
  if (!p || p.tipo !== 'size') throw new Error('Pelo app só se assina a parte da Size.');
  // parte ligada a uma pessoa (ligada na criação pelo nome/e-mail): só ela assina; parte "Size Engenharia" (a empresa): quem gere o documento
  if (p.usuario_id && String(p.usuario_id) !== String(ctx.u.id)) throw new Error('Esta assinatura é de outra pessoa da Size (' + p.nome + ').');
  return assRegistrar_(ctx, a, p.id, q, 'app: ' + (ctx.u.login || ctx.u.nome));
}
function assLinkParte_(q, ctx) {
  const a = assObraAchar_(ctx, q.id);
  if (!assPodeGerir_(ctx, a)) throw new Error('Sem permissão.');
  const p = assPartes_(a).find(x => x.id === String(q.parte));
  if (!p || p.canal !== 'link') throw new Error('Esta parte não assina por link.');
  return { url: assLink_(a, p), nome: p.nome, telefone: p.telefone || '', titulo: a.titulo };
}
function assCancelar_(q, ctx) {
  const a = assObraAchar_(ctx, q.id);
  if (!assPodeGerir_(ctx, a)) throw new Error('Sem permissão.');
  if (a.status === ASS_ST_.ok) throw new Error('Documento já assinado por todos não pode ser cancelado (registre um aditivo ou distrato).');
  if (String(q.motivo || '').trim().length < 5) throw new Error('Explique o motivo (fica registrado).');
  a.status = ASS_ST_.canc; a.motivo = String(q.motivo).trim().slice(0, 400); assHist_(a, ctx.u.nome, 'Cancelado', a.motivo);
  central_('Assinaturas').update(a);
  return { msg: 'Assinatura cancelada. Dá para mandar uma nova versão do documento.' };
}
/* PDF final (documento + página de assinaturas) montado no app depois que todos assinaram: fica no Drive e passa a ser o documento oficial */
function assFinal_(q, ctx) {
  const a = assObraAchar_(ctx, q.id);
  if (!assPodeGerir_(ctx, a)) throw new Error('Sem permissão.');
  if (a.status !== ASS_ST_.ok) throw new Error('Ainda faltam assinaturas.');
  if (a.final_id) return { msg: 'PDF final já guardado.', ja: true };
  if (!q.pdf || !q.pdf.b64) throw new Error('PDF vazio.');
  const bytes = Utilities.base64Decode(q.pdf.b64);
  if (String.fromCharCode.apply(null, bytes.slice(0, 5).map(b => b & 255)) !== '%PDF-') throw new Error('O arquivo não é um PDF.');
  if (bytes.length <= DriveApp.getFileById(a.arquivo_id).getBlob().getBytes().length) throw new Error('O PDF final tem de ser o documento original com a página de assinaturas.');
  const pasta = DriveApp.getFileById(a.arquivo_id).getParents ? (() => { const it = DriveApp.getFileById(a.arquivo_id).getParents(); return it.hasNext() ? it.next() : pastaObra_(ctx); })() : pastaObra_(ctx);
  const f = pasta.createFile(Utilities.newBlob(bytes, 'application/pdf', 'ASSINADO_' + a.codigo + '_' + limpa_(a.titulo) + '.pdf'));
  a.final_id = f.getId(); a.final_hash = assHash_(bytes); a.final_por = String(ctx.u.id || ''); assHist_(a, ctx.u.nome, 'PDF final com a página de assinaturas guardado', '');
  central_('Assinaturas').update(a);
  try {
    if (a.tipo === 'contrato_emp') { const T = obraTab_(ctx, 'Contratos'), c = T.all().find(x => String(x.id) === String(a.ref)); if (c) { c.pdf_id = a.final_id; T.update(c); } }
    if (a.tipo === 'contrato_cli') { const T = obraTab_(ctx, 'ContratosCliente'), c = T.all().find(x => String(x.id) === String(a.ref)); if (c) { c.arquivo_id = a.final_id; c.arquivo_nome = 'Assinado - ' + String(c.arquivo_nome || c.numero).slice(0, 100); c.ass_id = a.id; T.update(c); } }
  } catch (e) { log_(ctx, 'ass_final_falhou', a.id + ' · ' + e.message); }
  return { msg: 'PDF assinado guardado no Drive.' };
}
/* tudo que está esperando a assinatura da Size, em todas as obras da pessoa */
function assMinhas_(q, ctx) {
  const obras = {};
  central_('Obras').all().forEach(o => { obras[String(o.id)] = o; });
  const itens = [];
  central_('Assinaturas').all().filter(a => a.status === ASS_ST_.ag || (a.status === ASS_ST_.ok && !a.final_id) || a.status === ASS_ST_.rec).forEach(a => {
    const o = obras[String(a.obra_id)];
    if (!o) return;
    const perms = permsDe_(ctx.u, o.id);
    if (!perms) return;
    const c = { u: ctx.u, admin: ctx.admin, perms: perms, obra: o };
    if (!assPodeVer_(c, a)) return;
    const L = assPartes_(a);
    itens.push(Object.assign(assPub_(a), { obra_sigla: o.sigla, minha_vez: a.status === ASS_ST_.ag && L.some(p => p.tipo === 'size' && assVez_(L, p) && assPodeGerir_(c, a) && (!p.usuario_id || String(p.usuario_id) === String(ctx.u.id))) }));
  });
  return { assinaturas: itens.sort((a, b) => (b.minha_vez - a.minha_vez) || String(b.criado_em).localeCompare(String(a.criado_em))) };
}

/* ---------- link de quem é de fora (empreiteiro, contratante sem portal) ---------- */
function assCtxLink_(t) {
  const s = String(t || '').split('.');
  if (s.length !== 2 || assinar_('ass' + s[0]) !== s[1]) throw new Error('Link inválido. Peça um novo link à Size Engenharia.');
  const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(s[0])).getDataAsString());
  if (d.e < Date.now()) throw new Error('Link expirado. Peça um novo link à Size Engenharia.');
  const a = assAchar_(d.a), p = assPartes_(a).find(x => x.id === d.p);
  if (!p) throw new Error('Link inválido.');
  const o = central_('Obras').all().find(x => String(x.id) === String(a.obra_id));
  if (!o) throw new Error('Obra indisponível.');
  return { a: a, p: p, obra: o, ss: SpreadsheetApp.openById(o.planilha_id), perms: Object.keys(PERMISSOES), admin: false, u: { id: '', nome: p.nome, login: '' } };
}
function assExtRota_(q) {
  if (q.acao === 'ass_verificar') return assVerificar_(q);
  const ctx = assCtxLink_(q.t), a = ctx.a, L = assPartes_(a);
  const p = L.find(x => x.id === ctx.p.id);
  if (q.acao === 'ass_ext_dados') return { empresa: empresa_(), obra: a.obra_nome, titulo: a.titulo, tipo_txt: ASS_TIPOS_[a.tipo] || a.tipo, status: a.status, codigo: a.codigo, hash: a.hash, aceite: ASS_ACEITE_,
    eu: { id: p.id, papel: p.papel, nome: p.nome, doc: p.doc || '', status: p.status, vez: a.status === ASS_ST_.ag && assVez_(L, p), assinado_em: p.assinado_em || '' },
    partes: L.map(x => ({ papel: x.papel, nome: x.nome, status: x.status, assinado_em: x.assinado_em || '' })), verificar_url: assVerificarUrl_(a) };
  if (q.acao === 'ass_ext_pdf') {
    if (a.status === ASS_ST_.canc || a.status === ASS_ST_.rec) throw new Error('Este documento foi ' + a.status.toLowerCase() + '. Aguarde a nova versão da Size.');
    return assDoc_({ final: !!q.final }, ctx, a);
  }
  const Lk = LockService.getScriptLock();
  Lk.waitLock(30000);
  try {
    const fresca = assAchar_(a.id);
    if (q.acao === 'ass_ext_assinar') return assRegistrar_(ctx, fresca, p.id, q, 'link');
    if (q.acao === 'ass_ext_recusar') return assRecusar_(ctx, fresca, p.id, q.motivo, 'link');
    throw new Error('Ação desconhecida.');
  } finally { Lk.releaseLock(); }
}
/* página pública de verificação: quem assinou e quando (documentos mascarados), e a impressão digital para conferir o PDF */
function assVerificar_(q) {
  const cod = String(q.v || q.codigo || '').trim().toUpperCase();
  if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(cod)) throw new Error('Código inválido (formato XXXX-XXXX-XXXX).');
  const a = central_('Assinaturas').all().find(x => String(x.codigo).toUpperCase() === cod);
  if (!a) throw new Error('Nenhum documento com este código.');
  return { empresa: empresa_(), codigo: a.codigo, titulo: a.titulo, tipo_txt: ASS_TIPOS_[a.tipo] || a.tipo, obra: a.obra_nome, status: a.status, criado_em: fmtVal_(a.criado_em), concluido_em: fmtVal_(a.concluido_em),
    hash: a.hash, final_hash: String(a.final_hash || ''),
    partes: assPartes_(a).map(p => ({ papel: p.papel, nome: p.status === 'assinado' ? p.assinou_nome : p.nome, doc: assDocMask_(p.assinou_doc || p.doc), status: p.status, assinado_em: p.assinado_em || '', canal: p.canal === 'app' ? 'no sistema (usuário da Size)' : p.canal === 'portal' ? 'no portal do cliente (login)' : 'por link enviado à pessoa' })) };
}

/* ---------- portal do cliente ---------- */
/* área do portal que o login precisa ter para ver e assinar cada tipo de documento (login só de Cronograma, por exemplo, não assina) */
const ASS_MODS_CLI_ = { contrato_emp: ['contratacoes'], medicao: ['financeiro'], contrato_cli: ['contratacoes', 'financeiro', 'documentos'] };
function assCliVe_(mods, a) { return (ASS_MODS_CLI_[a.tipo] || ['contratacoes']).some(m => (mods || []).indexOf(m) >= 0); }
function cliAssListar_(q, ctx) {
  return { assinaturas: central_('Assinaturas').all().filter(a => String(a.obra_id) === String(ctx.obra.id) && a.status !== ASS_ST_.canc && assCliVe_(ctx.mods, a) && assPartes_(a).some(p => p.tipo === 'cliente' && String(p.cliente_id) === String(ctx.cli.id)))
    .map(a => assPubCli_(a, ctx)).sort((a, b) => (!!b.minha_vez - !!a.minha_vez) || String(b.criado_em).localeCompare(String(a.criado_em))) };
}
function cliAssAchar_(ctx, id) {
  const a = assAchar_(id);
  if (String(a.obra_id) !== String(ctx.obra.id) || !assPartes_(a).some(p => p.tipo === 'cliente' && String(p.cliente_id) === String(ctx.cli.id))) throw new Error('Documento não disponível.');
  if (!assCliVe_(ctx.mods, a)) throw new Error('Este documento não está liberado para o seu acesso.');
  return a;
}
function cliAss_(q, ctx) { return assPubCli_(cliAssAchar_(ctx, q.id), ctx); }
function cliAssPdf_(q, ctx) { return assDoc_(q, ctx, cliAssAchar_(ctx, q.id)); }
function cliAssAssinar_(q, ctx) {
  const a = cliAssAchar_(ctx, q.id), L = assPartes_(a), p = L.find(x => x.tipo === 'cliente' && String(x.cliente_id) === String(ctx.cli.id) && x.status === 'aguardando');
  if (!p) throw new Error('Não há assinatura sua pendente neste documento.');
  return assRegistrar_(ctx, a, p.id, q, 'portal: ' + ctx.u.login);
}
function cliAssRecusar_(q, ctx) {
  const a = cliAssAchar_(ctx, q.id), p = assPartes_(a).find(x => x.tipo === 'cliente' && String(x.cliente_id) === String(ctx.cli.id) && x.status === 'aguardando');
  if (!p) throw new Error('Não há assinatura sua pendente neste documento.');
  return assRecusar_(ctx, a, p.id, q.motivo, 'portal: ' + ctx.u.login);
}

/* ---------- avisos ---------- */
/* Size (por obra): a vez da Size assinar, documento recusado e assinado por todos (informativo) */
function notifAss_(c, add) {
  central_('Assinaturas').all().filter(a => String(a.obra_id) === String(c.obra.id)).forEach(a => {
    if (!assPodeGerir_(c, a)) return;
    const L = assPartes_(a), base = { numero: '', rota: '#/ass/' + encodeURIComponent(a.id), resumo: a.titulo };
    if (a.status === ASS_ST_.ag && L.some(p => p.tipo === 'size' && assVez_(L, p) && (!p.usuario_id || String(p.usuario_id) === String(c.u.id))))
      add(Object.assign({ id: 'ass|' + a.id + '|vez', etapa: 'ass_size', texto: 'Sua vez de assinar: ' + a.titulo, quando: fmtVal_(a.criado_em) }, base));
    if (a.status === ASS_ST_.rec) add(Object.assign({ id: 'ass|' + a.id + '|rec', etapa: 'ass_recusa', texto: 'Assinatura recusada — ' + String(a.motivo || '').slice(0, 100), quando: fmtVal_(a.criado_em) }, base));
    if (a.status === ASS_ST_.ok && a.concluido_em instanceof Date && Date.now() - a.concluido_em.getTime() < 3 * 864e5)
      add(Object.assign({ id: 'ass|' + a.id + '|ok', etapa: 'ass_ok', texto: 'Assinado por todos: ' + a.titulo, quando: fmtVal_(a.concluido_em) }, base));
  });
}
/* cliente (portal): documentos esperando a assinatura dele e contratações para aprovar */
function cliNotifAss_(ctx, cx, add) {
  central_('Assinaturas').all().filter(a => String(a.obra_id) === String(cx.obra.id) && a.status === ASS_ST_.ag && assCliVe_(cx.mods, a)).forEach(a => {
    const L = assPartes_(a);
    if (L.some(p => p.tipo === 'cliente' && String(p.cliente_id) === String(ctx.u.cliente_id) && assVez_(L, p)))
      add('ass|' + a.id, 'cli_ass', 'Documento para assinar: ' + a.titulo, 'assine pelo portal', '#/c/assinatura/' + encodeURIComponent(a.id), a.criado_em);
  });
}
