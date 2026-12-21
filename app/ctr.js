'use strict';
/* =====================================================================
 * CONTRATOS de empreiteiros: cadastro com planilha de serviços, ativação, aditivos, contrato assinado no Drive,
 * minuta em PDF (ctr-doc.js) e o acompanhamento contratado × executado × medido × pago.
 * A frente de trabalho (exec.js) escolhe um contrato vigente do empreiteiro e seus serviços nascem da planilha.
 * Usa app.js (api, modal, view, comEtapas…), exec.js (EX, mEtapa, pct…) e relatorio.js (baixarBlob).
 * ===================================================================== */
const CT = { L: null, filtro: 'vig', det: null };
const CT_ST = { 'Rascunho': 'exec', 'Vigente': 'ok', 'Encerrado': 'canc', 'Rescindido': 'dev', 'Cancelado': 'canc' };
const ctBadge = s => `<span class="badge fvb fvb-${CT_ST[s] || 'exec'}">${esc(s)}</span>`;
const ctPode = () => can(['contrato_ver', 'contrato_gerir']);
const ctBar = (p, cl) => `<div class="ct-bar ${cl || ''}"><i style="width:${Math.min(100, Math.max(0, Number(p) || 0))}%"></i></div>`;
const ctM = v => brl(Number(v) || 0);
const ctV = v => (v === '' || v == null ? '' : String(v).replace('.', ','));
/* número digitado como na planilha: "1.234,56", "49,60" ou "49.6" */
function ctPn(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).trim().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isNaN(n) ? 0 : n;
}

/* ---------- lista ---------- */
async function vCtr() {
  titulo('Contratos');
  if (!ctPode()) return view('<div class="card vazio"><p>Você não tem acesso aos contratos desta obra.</p></div>');
  const L = await api('contratos');
  CT.L = L;
  const F = {
    vig: ['Vigentes', 'check', c => c.status === 'Vigente'],
    rasc: ['Rascunhos', 'edit', c => c.status === 'Rascunho'],
    enc: ['Encerrados', 'clock', c => c.status === 'Encerrado' || c.status === 'Rescindido'],
    todos: ['Todos', 'layers', c => c.status !== 'Cancelado']
  };
  if (!CT.visto) { CT.visto = true; if (!L.contratos.some(F.vig[2]) && L.contratos.length) CT.filtro = 'todos'; }   // sem contrato vigente, abre em "Todos"
  const grupos = [{ t: 'Situação', itens: Object.entries(F).map(([k, v]) => ({ k, t: v[0], i: v[1], n: L.contratos.filter(v[2]).length, on: k === CT.filtro })) }];
  const acoes = [];
  if (L.pode_gerir) acoes.push({ k: 'a:novo', t: 'Novo contrato', i: 'plus', cl: 'acao' });
  acoes.push({ k: 'a:emp', t: 'Empreiteiros', i: 'users', cl: 'acao' }, { k: 'a:med', t: 'Medições', i: 'sliders2', cl: 'acao' });
  grupos.push({ t: 'Ações', itens: acoes });
  const lista = L.contratos.filter(F[CT.filtro][2]);
  const tot = lista.reduce((t, c) => ({ v: t.v + c.resumo.contratado, m: t.m + c.resumo.medido, p: t.p + c.resumo.pago }), { v: 0, m: 0, p: 0 });
  view(comEtapas(grupos, `<div class="cab"><h2>${F[CT.filtro][0]}</h2><span class="contagem">${esc(S.dados.obra.nome)}</span></div>
    ${lista.length ? `<div class="ct-tot"><span>Contratado <b>${ctM(tot.v)}</b></span><span>Medido <b>${ctM(tot.m)}</b></span><span>Pago <b>${ctM(tot.p)}</b></span></div>` : ''}
    <div class="fv-lista">${lista.map(ctCartao).join('') || `<div class="card vazio"><p>Nenhum contrato nesta visão.${L.pode_gerir ? ' Toque em <b>Novo contrato</b> para cadastrar o primeiro (empreiteiro, planilha de serviços e condições).' : ''}</p></div>`}</div>`));
  ligarEtapas(k => {
    if (k === 'a:novo') { location.hash = '#/ctr/novo'; return; }
    if (k === 'a:emp') { location.hash = '#/med/empreiteiros'; return; }
    if (k === 'a:med') { location.hash = '#/med'; return; }
    CT.filtro = k; vCtr();
  });
}
function ctCartao(c) {
  const r = c.resumo;
  return `<a class="card fv-card fvs-${CT_ST[c.status] || 'exec'}" href="#/ctr/${esc(c.id)}">
    <div class="fv-l1"><span class="fv-num">${esc(c.rotulo)}</span>${ctBadge(c.status)}</div>
    <b class="fv-serv">${esc(c.empreiteiro_nome)}</b>
    <small>${esc(c.objeto.length > 110 ? c.objeto.slice(0, 107) + '…' : c.objeto)}</small>
    ${c.status === 'Rascunho' ? `<span class="ct-rtflag ${c.rt.liberado ? 'ok' : 'pend'}">${c.rt.liberado ? 'Liberado para assinatura' : c.rt.total ? `RT/ART: ${c.rt.emitidas} de ${c.rt.total} emitidas` : 'RT/ART: nenhuma cadastrada'}</span>` : ''}
    <div class="ct-val"><b>${ctM(r.contratado)}</b><small>${plural(c.itens, 'serviço', 'serviços')}${c.vigencia_fim ? ' · até ' + fd(c.vigencia_fim) : ''}</small></div>
    <div class="ct-tres"><span>Executado <b>${pct(r.pct_exec)}</b>${ctBar(r.pct_exec)}</span><span>Medido <b>${pct(r.pct_med)}</b>${ctBar(r.pct_med, 'med')}</span><span>Pago <b>${pct(r.pct_pago)}</b>${ctBar(r.pct_pago, 'pg')}</span></div></a>`;
}

/* ---------- cadastro / edição ---------- */
const CT_TXT = (n, r, v, o = {}) => `<label class="${o.cl || ''}">${r}${o.dica ? ` <small>${o.dica}</small>` : ''}${o.area ? `<textarea name="${n}" rows="${o.area}" placeholder="${esc(o.ph || '')}">${esc(v ?? '')}</textarea>` : `<input name="${n}" type="${o.t || 'text'}" ${o.t === 'number' ? 'step="any" min="0" inputmode="decimal"' : ''} value="${esc(v ?? '')}" placeholder="${esc(o.ph || '')}" ${o.req ? 'required' : ''} ${o.list ? `list="${o.list}"` : ''}>`}</label>`;
async function vCtrNovo() { await ctForm(''); }
async function vCtrEditar(id) { await ctForm(id); }
async function ctForm(id) {
  titulo(id ? 'Editar contrato' : 'Novo contrato');
  if (!can('contrato_gerir')) return view('<div class="card vazio"><p>Só quem tem permissão de gerir contratos cadastra ou edita um contrato.</p></div>');
  const L = await api('contratos');
  CT.L = L;
  let d = null;
  if (id) { d = await api('contrato_detalhe', { id }); if (!d.editavel) { location.hash = '#/ctr/' + id; return; } }
  if (!L.empreiteiros.length) return view('<div class="aviso info">Cadastre o empreiteiro em <a href="#/med/empreiteiros">Empreiteiros</a> primeiro.</div>');
  let cat = [];
  try { cat = (await carregarExec()).catalogo || []; } catch (e) { /* sem acesso à execução: segue sem sugestões de serviço */ }
  CT.base = [];
  try { CT.base = (await api('base_para_contrato')).composicoes || []; } catch (e) { /* base de preços ainda vazia: só o catálogo */ }
  const m = d || Object.assign({}, L.modelo, { vigencia_ini: hoje() });
  const empSel = d ? d.empreiteiro : (new URLSearchParams(location.hash.split('?')[1] || '').get('emp') || '');
  view(`<a href="${id ? '#/ctr/' + esc(id) : '#/ctr'}" class="linkbtn">${ic('back')} ${id ? 'Contrato' : 'Contratos'}</a>
    <div class="fv-hero fvs-exec"><div><span class="rel-sel">${ic('file')} Contrato de empreiteiro</span><h2>${id ? 'Editar contrato ' + esc(d.rotulo) : 'Novo contrato'}</h2><p>Monte o contrato com a planilha de serviços. Depois de salvar, cadastre e anexe as responsabilidades técnicas (ART, RRT, TRT…): sem elas emitidas o contrato não é liberado para assinatura.</p></div></div>
    <form id="ctF" class="ct-form" autocomplete="off">
    <section class="card rel-sec"><div class="rel-h"><b>1</b><div><h3>Partes</h3><small>Quem contrata e quem executa</small></div></div>
      <div class="g2"><label>Empreiteiro (contratado)<select name="empreiteiro" required><option value="">— escolha —</option>${L.empreiteiros.map(e => `<option value="${esc(e.codigo)}" ${(m.empreiteiro || empSel) === e.codigo ? 'selected' : ''}>${esc(e.empresa ? e.empresa + ' · ' + e.nome : e.nome)}</option>`).join('')}</select><small>CNPJ e endereço vêm do cadastro do empreiteiro (<a href="#/med/empreiteiros">editar</a>).</small></label>
        <div class="ct-num"><small>Nº do contrato</small><b>${d ? esc(d.rotulo) : 'automático'}</b><small>${d ? 'numeração automática desta obra' : 'o próximo número da obra (01, 02, 03…) é dado ao salvar'}</small></div></div>
      <div class="g2">${CT_TXT('contratante_nome', 'Contratante', m.contratante_nome, { ph: 'ex: SPE Prime Beach Curumim Ltda', req: true })}${CT_TXT('contratante_doc', 'CNPJ do contratante', m.contratante_doc)}</div>
      ${CT_TXT('contratante_end', 'Endereço do contratante', m.contratante_end, { ph: 'rua, nº, bairro, cidade/UF, CEP' })}
      ${CT_TXT('administradora', 'Administradora da obra', m.administradora, { area: 2, dica: '(representa a contratante perante o contratado; deixe em branco se não houver)' })}</section>
    <section class="card rel-sec"><div class="rel-h"><b>2</b><div><h3>Objeto, local e prazo</h3></div></div>
      ${CT_TXT('objeto', 'Objeto do contrato', m.objeto, { area: 2, ph: 'ex: mão de obra para assentamento de rede de água (PEAD) no empreendimento', req: true })}
      ${CT_TXT('escopo', 'Frentes, trechos ou observações do escopo', m.escopo, { area: 2, dica: '(opcional)', ph: 'ex: considera apenas a planilha referente a esta obra' })}
      <div class="g2">${CT_TXT('data_assinatura', 'Data da assinatura', m.data_assinatura, { t: 'date' })}${CT_TXT('local_assinatura', 'Local da assinatura', m.local_assinatura)}</div>
      <div class="g2">${CT_TXT('vigencia_ini', 'Início da vigência', m.vigencia_ini, { t: 'date', req: true })}${CT_TXT('vigencia_fim', 'Fim da vigência', m.vigencia_fim, { t: 'date' })}</div>
      ${CT_TXT('prazo_txt', 'Prazo estimado de execução', m.prazo_txt, { ph: 'ex: 4 meses, possivelmente de setembro a dezembro de 2026', dica: '(texto do contrato)' })}</section>
    <section class="card rel-sec"><div class="rel-h"><b>3</b><div><h3>Planilha de serviços</h3><small>Etapa/grupo, serviço, unidade, quantidade e preço unitário</small></div></div>
      <div id="ctLin"></div>
      <div class="ct-bt"><button type="button" class="btn sec" id="ctAdd">${ic('plus')} Serviço</button><button type="button" class="btn sec" id="ctBase">${ic('layers')} Puxar da base de preços</button><button type="button" class="btn sec" id="ctOrc">${ic('building')} Puxar do orçamento da obra</button><button type="button" class="btn sec" id="ctColar">${ic('file')} Colar do Excel</button></div>
      <div class="ct-soma" id="ctSoma"></div>
      <div class="g2">${CT_TXT('valor_global', 'Valor global do contrato (R$)', ctV(m.valor_global), { dica: '(preço global; se vazio vale a soma da planilha)', ph: 'ex: 590.738,48' })}<div id="ctDif" class="ct-dif"></div></div></section>
    <section class="card rel-sec"><div class="rel-h"><b>4</b><div><h3>Pagamento e medição</h3></div></div>
      <div class="g2"><label>Forma<select name="pag_forma">${['Por medição', 'Valor fixo / parcelas', 'Misto (medição + permuta)'].map(x => `<option ${m.pag_forma === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>Medições<select name="pag_periodicidade">${['Semanal', 'Quinzenal', 'Mensal', 'Por tarefa concluída'].map(x => `<option ${m.pag_periodicidade === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      ${CT_TXT('pag_obs', 'Condições de pagamento', m.pag_obs, { area: 2, ph: 'ex: PIX à vista após a medição aprovada · ou: 12 parcelas mensais vencendo dia 15 do mês seguinte' })}
      <div class="g2">${CT_TXT('permuta_valor', 'Parte paga em permuta (R$)', ctV(m.permuta_valor), { dica: '(opcional)' })}${CT_TXT('permuta_desc', 'Como a permuta é paga', m.permuta_desc, { ph: 'ex: entrega de lotes e/ou veículos, definidos em aditivo' })}</div>
      <div class="g2">${CT_TXT('fat_nf_pct', 'Faturamento em Nota Fiscal (%)', m.fat_nf_pct, { t: 'number', dica: '(opcional)' })}${CT_TXT('fat_recibo_pct', 'Faturamento em Recibo (%)', m.fat_recibo_pct, { t: 'number', dica: '(opcional)' })}</div>
      ${CT_TXT('retencoes', 'Retenções', m.retencoes, { area: 2 })}${CT_TXT('reajuste', 'Reajuste', m.reajuste, { area: 2 })}</section>
    <section class="card rel-sec"><div class="rel-h"><b>5</b><div><h3>Penalidades, garantia e foro</h3></div></div>
      <div class="g2">${CT_TXT('multa1_pct', 'Multa por descumprimento do objeto (%)', m.multa1_pct, { t: 'number' })}${CT_TXT('multa2_pct', 'Multa por outras cláusulas (%)', m.multa2_pct, { t: 'number' })}</div>
      <div class="g2">${CT_TXT('multa_diaria', 'Multa diária (R$)', m.multa_diaria, { t: 'number' })}${CT_TXT('aviso_dias', 'Aviso prévio para rescisão sem justa causa (dias)', m.aviso_dias, { t: 'number' })}</div>
      ${CT_TXT('garantia', 'Garantia dos serviços', m.garantia, { area: 3 })}${CT_TXT('foro', 'Foro', m.foro)}</section>
    <section class="card rel-sec"><div class="rel-h"><b>6</b><div><h3>Cláusulas adicionais e observações</h3></div></div>
      ${CT_TXT('clausulas_extra', 'Cláusulas adicionais (entram no fim das cláusulas gerais da minuta)', m.clausulas_extra, { area: 4, dica: '(opcional)', ph: 'ex: o valor do combustível poderá ser reajustado na mesma proporção…' })}
      ${CT_TXT('obs', 'Observações internas', m.obs, { area: 2, dica: '(não saem na minuta)' })}</section>
    <div class="rel-acoes" style="grid-template-columns:1fr 1fr"><button type="button" class="btn sec" id="ctCancel">Cancelar</button><button class="btn" id="ctSalvar">${ic('check')} ${id ? 'Salvar' : 'Salvar rascunho'}</button></div></form>
    <datalist id="dl-ctsrv">${cat.map(s => `<option value="${esc(s.servico)}">${esc(s.grupo)} · ${esc(s.unidade)}</option>`).join('')}</datalist><datalist id="dl-ctg"></datalist>`);
  const F = $('#ctF');
  (d ? d.itens : []).forEach(i => ctLinha(F, cat, i));
  if (!d) ctLinha(F, cat);
  ctSoma(F);
  $('#ctAdd').onclick = () => ctLinha(F, cat).querySelector('[name=s]').focus();
  $('#ctColar').onclick = () => ctColar(F, cat);
  $('#ctOrc').onclick = () => ctDoOrcamento(F, cat);
  $('#ctBase').onclick = () => ctDaBase(F, cat);
  const orcPre = new URLSearchParams(location.hash.split('?')[1] || '').get('orc');
  if (orcPre && !d) ctDoOrcamento(F, cat, orcPre);
  F.valor_global.oninput = () => ctSoma(F);
  $('#ctCancel').onclick = () => { location.hash = id ? '#/ctr/' + id : '#/ctr'; };
  F.onsubmit = async ev => {
    ev.preventDefault();
    const dados = ctColher(F);
    if (d && d.status === 'Vigente') {
      modal('Alterar contrato vigente', '<label>Motivo da alteração <small>(fica registrado no histórico)</small><textarea name="motivo" required minlength="5" rows="3" placeholder="ex: aditivo nº 1 · correção de quantidade"></textarea></label>', {
        ok: 'Salvar alteração', onOk: async f => { const r = await api('contrato_salvar', Object.assign({ id: d.id, motivo: f.motivo.value }, dados)); toast(r.msg); location.hash = '#/ctr/' + r.id; }
      });
      return;
    }
    const b = $('#ctSalvar'); b.disabled = true;
    try { const r = await api('contrato_salvar', Object.assign({ id: id || undefined }, dados)); toast(r.msg); location.hash = '#/ctr/' + r.id; }
    catch (x) { toast(x.message, 1); b.disabled = false; }
  };
}
function ctColher(F) {
  const o = {};
  ['empreiteiro', 'contratante_nome', 'contratante_doc', 'contratante_end', 'administradora', 'objeto', 'escopo', 'data_assinatura', 'local_assinatura', 'vigencia_ini', 'vigencia_fim', 'prazo_txt',
    'pag_forma', 'pag_periodicidade', 'pag_obs', 'permuta_desc', 'retencoes', 'reajuste', 'garantia', 'foro', 'clausulas_extra', 'obs'].forEach(k => { o[k] = F.elements[k].value; });
  ['valor_global', 'permuta_valor', 'fat_nf_pct', 'fat_recibo_pct', 'multa1_pct', 'multa2_pct', 'multa_diaria', 'aviso_dias'].forEach(k => { const v = F.elements[k].value.trim(); o[k] = v === '' ? '' : ctPn(v); });
  o.itens = $$('.ct-li', F).map(r => ({ id: r.dataset.id || undefined, grupo: $('[name=g]', r).value, codigo: $('[name=c]', r).value, servico: $('[name=s]', r).value, servico_cod: r.dataset.cod || '', unidade: $('[name=u]', r).value, qtd: ctPn($('[name=q]', r).value), unitario: ctPn($('[name=p]', r).value), orc_item: r.dataset.orc || '', comp_cod: r.dataset.comp || '' }))
    .filter(x => x.servico || x.qtd || x.id);
  return o;
}
/* uma linha da planilha */
function ctLinha(F, cat, i) {
  const r = document.createElement('div');
  r.className = 'ct-li'; r.dataset.id = i && i.id ? i.id : ''; r.dataset.cod = (i && i.servico_cod) || ''; r.dataset.orc = (i && i.orc_item) || ''; r.dataset.comp = (i && i.comp_cod) || '';
  const ant = $$('.ct-li', F).pop();
  r.innerHTML = `<label class="g">Etapa / grupo<input name="g" list="dl-ctg" value="${esc(i ? i.grupo : ant ? $('[name=g]', ant).value : '')}" placeholder="ex: 1.1 Rede de Água"></label>
    <label class="c">Item<input name="c" value="${esc(i ? i.codigo : '')}" placeholder="1.1.2"></label>
    <label class="s ct-sv">Serviço<input name="s" value="${esc(i ? i.servico : '')}" placeholder="Busque na base de preços ou digite um serviço novo"><div class="bp-res ct-res" hidden></div></label>
    <label class="u">Unid.<input name="u" value="${esc(i ? i.unidade : '')}" placeholder="M/L"></label>
    <label class="q">Quantidade<input name="q" inputmode="decimal" value="${i ? esc(String(i.qtd).replace('.', ',')) : ''}"></label>
    <label class="p">Unitário (R$)<input name="p" inputmode="decimal" value="${i ? esc(String(i.unitario).replace('.', ',')) : ''}"></label>
    <span class="t"><small>Total</small><b>R$ 0,00</b></span><button type="button" class="rm" aria-label="Remover linha">${ic('x')}</button>
    ${i && i.orc_item ? `<small class="or-ref">${ic('building')} Do orçamento da obra${i.orc_unit_mo != null || i.ref_mo != null ? ` · mão de obra orçada ${ctM(i.ref_mo != null ? i.ref_mo : i.orc_unit_mo)}/${esc(i.unidade)}` : ''} <button type="button" class="linkbtn" data-solta>desvincular</button></small>` : ''}`;
  $('#ctLin').appendChild(r);
  const solta = $('[data-solta]', r);
  if (solta) solta.onclick = () => { r.dataset.orc = ''; solta.parentNode.remove(); };
  const s = $('[name=s]', r), u = $('[name=u]', r);
  s.onchange = () => { const c = cat.find(x => norm(x.servico) === norm(s.value)); r.dataset.cod = c ? c.codigo : ''; if (c && !u.value) u.value = c.unidade; };
  ctEscolha(F, r, cat);
  if (r.dataset.comp) ctRefBase(r, CT.base.find(x => x.codigo === r.dataset.comp) || { codigo: r.dataset.comp });
  const calc = () => { $('.t b', r).textContent = ctM(ctPn($('[name=q]', r).value) * ctPn($('[name=p]', r).value)); ctSoma(F); };
  $('[name=q]', r).oninput = calc; $('[name=p]', r).oninput = calc; calc();
  $('[name=g]', r).onchange = () => ctGrupos(F);
  $('.rm', r).onclick = () => { r.remove(); ctSoma(F); };
  ctGrupos(F);
  return r;
}
/* serviço da linha: composição da base de preços, serviço do catálogo ou serviço novo (o que foi digitado) */
function ctEscolha(F, r, cat) {
  const s = $('[name=s]', r), u = $('[name=u]', r), res = $('.ct-res', r);
  let sel = 0, ops = [], tF;
  const desenhar = () => {
    const t = norm(s.value).split(/\s+/).filter(Boolean), ok = x => t.every(w => x.includes(w));
    const base = (t.length ? CT.base.filter(c => ok(norm(c.codigo + ' ' + c.descricao + ' ' + c.grupo))) : CT.base).slice(0, 12);
    const catl = t.length ? cat.filter(c => ok(norm(c.servico + ' ' + c.grupo))).slice(0, 6) : [];
    ops = [...base.map(o => ({ t: 'b', o })), ...catl.map(o => ({ t: 'c', o })), ...(s.value.trim() ? [{ t: 'n' }] : [])];
    if (!ops.length) { res.hidden = true; return; }
    sel = 0;
    let h = '', ult = '';
    ops.forEach((x, n) => {
      const sec = { b: 'Composições da base de preços', c: 'Catálogo de serviços', n: 'Ou' }[x.t];
      if (sec !== ult) { h += `<div class="ct-res-t">${sec}</div>`; ult = sec; }
      h += x.t === 'b' ? `<button type="button" class="bp-op ${n === sel ? 'on' : ''}" data-n="${n}">${ic('layers')}<span><b>${esc(x.o.descricao)}</b><small><code>${esc(x.o.codigo)}</code> · ${esc(x.o.unidade)}${x.o.grupo ? ' · ' + esc(x.o.grupo) : ''}</small></span><span class="bp-mono" title="custo de referência sem material (mão de obra + equipamento + serviço)">${ctM(x.o.sem_material)}</span></button>`
        : x.t === 'c' ? `<button type="button" class="bp-op ${n === sel ? 'on' : ''}" data-n="${n}">${ic('list')}<span><b>${esc(x.o.servico)}</b><small>${esc(x.o.grupo || '')}${x.o.unidade ? ' · ' + esc(x.o.unidade) : ''}</small></span></button>`
        : `<button type="button" class="bp-op bp-op-novo ${n === sel ? 'on' : ''}" data-n="${n}">${ic('plus')}<span><b>Serviço novo: “${esc(s.value.trim())}”</b><small>fica só neste contrato, sem ligação com a base de preços</small></span></button>`;
    });
    res.innerHTML = h;
    res.hidden = false;
    $$('.bp-op', res).forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = e => { e.preventDefault(); escolher(+b.dataset.n); }; });
  };
  const escolher = n => {
    const x = ops[n];
    res.hidden = true;
    if (!x) return;
    if (x.t === 'b') {
      const c = x.o, p = $('[name=p]', r), g = $('[name=g]', r);
      s.value = c.descricao; u.value = c.unidade;
      if (!ctPn(p.value)) p.value = String(c.sem_material).replace('.', ',');
      if (!g.value.trim() && c.grupo) g.value = c.grupo;
      r.dataset.comp = c.codigo; r.dataset.cod = '';
      ctRefBase(r, c);
      p.dispatchEvent(new Event('input')); ctGrupos(F);
    } else if (x.t === 'c') {
      s.value = x.o.servico; if (!u.value) u.value = x.o.unidade;
      r.dataset.cod = x.o.codigo; ctSoltaBase(r);
    } else { r.dataset.cod = ''; ctSoltaBase(r); }
    $('[name=q]', r).focus();
  };
  s.addEventListener('input', () => {
    clearTimeout(tF);
    // mudou o texto de um serviço que veio da base: deixa de ser aquela composição
    if (r.dataset.comp && norm(s.value) !== norm(r.dataset.compDesc || '')) ctSoltaBase(r);
    desenhar();
  });
  s.addEventListener('focus', () => { clearTimeout(tF); desenhar(); });
  s.addEventListener('blur', () => { tF = setTimeout(() => { res.hidden = true; }, 150); });
  s.addEventListener('keydown', e => {
    if (res.hidden) return;
    const bs = $$('.bp-op', res);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length; bs.forEach((b, i) => b.classList.toggle('on', i === sel)); bs[sel].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(sel); }
    else if (e.key === 'Escape') res.hidden = true;
  });
}
function ctRefBase(r, c) {
  r.dataset.compDesc = c.descricao || $('[name=s]', r).value;
  let el = $('.ct-bref', r);
  if (!el) { el = document.createElement('small'); el.className = 'ct-bref'; r.appendChild(el); }
  el.innerHTML = `${ic('layers')} Da base de preços: <code>${esc(c.codigo)}</code>${c.descricao ? ` · referência sem material ${ctM(c.sem_material)}/${esc(c.unidade)}` : ' · não está mais ativa na base'} <button type="button" class="linkbtn">desvincular</button>`;
  $('button', el).onclick = () => ctSoltaBase(r);
}
function ctSoltaBase(r) { r.dataset.comp = ''; r.dataset.compDesc = ''; const el = $('.ct-bref', r); if (el) el.remove(); }
/* vários serviços de uma vez da base de preços (a quantidade é de cada contrato; o preço vem com a referência sem material) */
function ctDaBase(F, cat) {
  if (!CT.base.length) return toast('A base de preços ainda não tem composições. Cadastre ou importe em Orçamentos.', 1);
  const ja = new Set($$('.ct-li', F).map(r => r.dataset.comp).filter(Boolean)), grupos = [...new Set(CT.base.map(c => c.grupo || 'Sem grupo'))];
  modal(`${ic('layers')} Puxar da base de preços`, `<small>Marque os serviços. O preço vem com o <b>custo de referência sem material</b> (mão de obra + equipamento + serviço): ajuste ao valor negociado e informe a quantidade.</small>
    <div class="busca" style="margin-top:10px">${ic('search')}<input type="search" id="ctBq" placeholder="Buscar por código ou descrição"></div>
    <div id="ctBl">${grupos.map(g => `<details class="or-ctf" open data-g="${esc(g)}"><summary><b>${esc(g)}</b></summary>${CT.base.filter(c => (c.grupo || 'Sem grupo') === g).map(c => `<label class="ck or-ctl ${ja.has(c.codigo) ? 'or-ja' : ''}" data-q="${esc(norm(c.codigo + ' ' + c.descricao + ' ' + (c.grupo || '')))}"><input type="checkbox" name="bc" value="${esc(c.codigo)}" ${ja.has(c.codigo) ? 'disabled' : ''}>
      <span><b>${esc(c.descricao)}</b><small><code>${esc(c.codigo)}</code> · ${esc(c.unidade)} · ${ja.has(c.codigo) ? 'já está nesta planilha' : 'referência sem material ' + ctM(c.sem_material) + '/' + esc(c.unidade)}</small></span></label>`).join('')}</details>`).join('')}</div>`, {
    larga: true, ok: 'Incluir na planilha',
    onOk: f => {
      const cods = $$('[name=bc]:checked', f).map(x => x.value);
      if (!cods.length) throw new Error('Marque pelo menos um serviço.');
      $$('.ct-li', F).filter(r => !$('[name=s]', r).value && !$('[name=q]', r).value).forEach(r => r.remove());
      CT.base.filter(c => cods.includes(c.codigo)).forEach(c => ctLinha(F, cat, { id: '', grupo: c.grupo || '', codigo: '', servico: c.descricao, servico_cod: '', unidade: c.unidade, qtd: '', unitario: c.sem_material, comp_cod: c.codigo }));
      ctSoma(F); toast(plural(cods.length, 'serviço incluído', 'serviços incluídos') + ' da base. Informe as quantidades e confira os preços.');
    }
  });
  $('#ctBq').oninput = e => {
    const t = norm(e.target.value).split(/\s+/).filter(Boolean);
    $$('#ctBl [data-q]').forEach(l => { l.hidden = !t.every(w => l.dataset.q.includes(w)); });
    $$('#ctBl details').forEach(d => { d.hidden = !$$('[data-q]', d).some(l => !l.hidden); });
  };
}
function ctGrupos(F) { const dl = $('#dl-ctg'); if (dl) dl.innerHTML = [...new Set($$('.ct-li [name=g]', F).map(x => x.value.trim()).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join(''); }
function ctSoma(F) {
  const soma = $$('.ct-li', F).reduce((t, r) => t + ctPn($('[name=q]', r).value) * ctPn($('[name=p]', r).value), 0), g = ctPn(F.valor_global.value);
  $('#ctSoma').innerHTML = `<span>${plural($$('.ct-li', F).filter(r => $('[name=s]', r).value).length, 'serviço', 'serviços')}</span><span>Soma da planilha <b>${ctM(soma)}</b></span>`;
  const dif = g > 0 ? Math.round((g - soma) * 100) / 100 : 0;
  $('#ctDif').innerHTML = g > 0 ? (Math.abs(dif) < 0.005 ? `<small class="ct-ok">${ic('check')} O valor global confere com a planilha.</small>` : `<small class="ct-av">Diferença de <b>${ctM(dif)}</b> entre o valor global e a soma da planilha (arredondamentos de preço unitário são comuns; o contrato vale pelo preço global).</small>`) : '<small>Sem valor global: vale a soma da planilha.</small>';
}
/* cola linhas copiadas do Excel/Word: item | descrição | un | qtd | unitário | total (linhas sem unidade e quantidade viram o nome do grupo) */
function ctColar(F, cat) {
  modal('Colar planilha do Excel', `<small>Copie as linhas da planilha (Excel, Word ou Google Planilhas) e cole abaixo. Colunas: <b>item · descrição · unidade · quantidade · unitário</b>. Linhas só com texto viram grupo/etapa.</small>
    <textarea name="t" rows="10" placeholder="1.1\tRede de Água\n1.1.2\tAssentamento de Tubo PEAD DN 63mm\tM/L\t8.350,00\t49,60"></textarea><div id="ctPrev"></div>`, {
    larga: true, ok: 'Incluir na planilha',
    onOk: f => {
      const itens = ctParseColar(f.t.value);
      if (!itens.length) throw new Error('Não encontrei serviços no texto colado (preciso de unidade e quantidade em cada linha).');
      const vazia = $$('.ct-li', F).filter(r => !$('[name=s]', r).value && !$('[name=q]', r).value);
      vazia.forEach(r => r.remove());
      itens.forEach(i => { const r = ctLinha(F, cat, Object.assign({ id: '', servico_cod: '' }, i)); const c = cat.find(x => norm(x.servico) === norm(i.servico)); if (c) r.dataset.cod = c.codigo; });
      ctSoma(F); toast(plural(itens.length, 'serviço incluído', 'serviços incluídos') + '. Confira os valores antes de salvar.');
    }
  });
}
/* puxa os serviços do orçamento da obra: quantidade que falta contratar e o valor de mão de obra de referência (dá para mudar) */
async function ctDoOrcamento(F, cat, frentePre) {
  let L;
  try { L = await api('orc_para_contrato'); } catch (x) { return toast(x.message, 1); }
  if (!L.length) return toast('O orçamento da obra ainda não tem serviços. Cadastre em Orçamento da obra.', 1);
  const ja = new Set($$('.ct-li', F).map(r => r.dataset.orc).filter(Boolean));
  modal('Puxar do orçamento da obra', `<small>Marque os serviços. A quantidade vem com o que <b>falta contratar</b> e o preço com a <b>mão de obra orçada</b>: confira e ajuste ao valor negociado.</small>
    ${L.map(fr => `<details class="or-ctf" ${!frentePre || frentePre === fr.codigo ? 'open' : ''}><summary><b>${esc(fr.nome)}</b> <small>${plural(fr.itens.length, 'serviço', 'serviços')}</small></summary>
      ${fr.itens.map(i => `<label class="ck or-ctl ${ja.has(i.id) ? 'or-ja' : ''}"><input type="checkbox" name="oi" value="${esc(i.id)}" ${ja.has(i.id) ? 'disabled' : frentePre === fr.codigo && i.a_contratar > 0 ? 'checked' : ''}>
        <span><b>${esc(i.codigo ? i.codigo + ' · ' : '')}${esc(i.servico)}</b><small>${ja.has(i.id) ? 'já está nesta planilha' : `${nf(Math.max(0, i.a_contratar))} ${esc(i.unidade)} a contratar de ${nf(i.qtd)}${i.contratado ? ' (' + nf(i.contratado) + ' já contratado)' : ''} · MO orçada ${ctM(i.unit_mo)}/${esc(i.unidade)}`}</small></span></label>`).join('')}</details>`).join('')}`, {
    larga: true, ok: 'Incluir na planilha',
    onOk: f => {
      const ids = $$('[name=oi]:checked', f).map(x => x.value);
      if (!ids.length) throw new Error('Marque pelo menos um serviço.');
      $$('.ct-li', F).filter(r => !$('[name=s]', r).value && !$('[name=q]', r).value).forEach(r => r.remove());
      L.forEach(fr => fr.itens.filter(i => ids.includes(i.id)).forEach(i => {
        ctLinha(F, cat, { id: '', grupo: i.grupo || fr.nome, codigo: i.codigo, servico: i.servico, servico_cod: i.servico_cod, unidade: i.unidade, qtd: i.a_contratar > 0 ? i.a_contratar : i.qtd, unitario: i.unit_mo, orc_item: i.id, ref_mo: i.unit_mo });
      }));
      ctSoma(F); toast(plural(ids.length, 'serviço incluído', 'serviços incluídos') + ' do orçamento. Ajuste o preço ao valor negociado.');
    }
  });
}
const CT_UN = /^(m|m2|m²|m3|m³|ml|m\/l|un|und|unid|vb|kg|t|h|dia|dias|pç|pc|cj|l|gl|mês|mes|verba)$/i;
function ctParseColar(txt) {
  let grupo = ''; const itens = [];
  txt.split(/\r?\n/).forEach(lin => {
    const c = lin.split(/\t|;/).map(x => x.trim());
    if (!c.some(Boolean)) return;
    const iu = c.findIndex((x, k) => k >= 1 && CT_UN.test(x));
    if (iu < 1 || !(ctPn(c[iu + 1]) > 0)) {                       // sem unidade/quantidade: é título de grupo
      const t = c.filter(Boolean).join(' ').replace(/\s+\d[\d.,]*$/, '').trim();
      if (t && !/^(item|descri|total|und)/i.test(t)) grupo = t;
      return;
    }
    const antes = c.slice(0, iu).filter(Boolean);
    let codigo = '', servico = '';
    if (antes.length >= 2) { codigo = antes[0]; servico = antes.slice(1).join(' '); }
    else { const mm = /^(\d+(?:\.\d+)*)\s*[-–.]?\s+(.+)$/.exec(antes[0] || ''); if (mm) { codigo = mm[1]; servico = mm[2]; } else servico = antes[0] || ''; }
    if (!servico) return;
    itens.push({ grupo, codigo, servico: servico.replace(/^[-–]\s*/, ''), unidade: c[iu].toUpperCase().replace('ML', 'M/L'), qtd: ctPn(c[iu + 1]), unitario: ctPn(c[iu + 2]) });
  });
  return itens;
}

/* ---------- detalhe ---------- */
async function vCtrDet(id) {
  const d = await api('contrato_detalhe', { id });
  CT.det = d;
  titulo('Contrato ' + d.rotulo);
  const r = d.resumo, grupos = [], porG = {};
  d.itens.forEach(i => { const g = i.grupo || 'Serviços'; if (!porG[g]) { porG[g] = []; grupos.push(g); } porG[g].push(i); });
  const acima = d.itens.filter(i => i.acima);
  view(`<a href="#/ctr" class="linkbtn">${ic('back')} Contratos</a>
    <div class="fv-hero fvs-${CT_ST[d.status] || 'exec'}"><div><span class="rel-sel">${ic('file')} Contrato de empreiteiro</span><h2>${esc(d.rotulo)} · ${esc(d.emp.empresa || d.emp.nome)}</h2><p>${esc(d.objeto)}</p></div>
      <div class="fv-hero-d">${ctBadge(d.status)}<small>${d.vigencia_ini ? 'vigência ' + fd(d.vigencia_ini) + (d.vigencia_fim ? ' a ' + fd(d.vigencia_fim) : '') : ''}</small></div></div>
    ${d.status === 'Rascunho' ? '<div class="aviso info">Este contrato é um <b>rascunho</b>: ainda não aparece nas frentes de trabalho. Confira a planilha e toque em <b>Ativar contrato</b>.</div>' : ''}
    ${acima.length ? `<div class="aviso warn"><b>Acima do contratado:</b> ${acima.map(i => `${esc(i.servico)} (${nf(i.executado)} de ${nf(i.qtd)} ${esc(i.unidade)})`).join('; ')}. Se foi serviço autorizado, registre um aditivo.</div>` : ''}
    ${d.sem_vinculo.length ? `<div class="aviso info">Serviços de frentes deste contrato que <b>não estão na planilha</b>: ${d.sem_vinculo.map(i => esc(i.servico + ' (' + i.etapa_nome + ')')).join('; ')}.</div>` : ''}
    <div class="ct-res">
      <div class="card"><small>Contratado</small><b>${ctM(r.contratado)}</b>${r.aditivos ? `<small>inclui aditivos ${ctM(r.aditivos)}</small>` : ''}</div>
      <div class="card"><small>Executado (diários)</small><b>${ctM(r.executado)}</b>${ctBar(r.pct_exec)}<small>${pct(r.pct_exec)} do contrato</small></div>
      <div class="card"><small>Medido</small><b>${ctM(r.medido)}</b>${ctBar(r.pct_med, 'med')}<small>${pct(r.pct_med)} do contrato</small></div>
      <div class="card"><small>Pago</small><b>${ctM(r.pago)}</b>${ctBar(r.pct_pago, 'pg')}<small>${pct(r.pct_pago)} do contrato</small></div>
      <div class="card"><small>Saldo a medir</small><b>${ctM(r.saldo)}</b><small>contratado − medido</small></div></div>
    <div class="card fv-ident"><dl class="kv"><dt>Obra</dt><dd>${esc(d.obra.nome)}</dd>
      <dt>Contratante</dt><dd>${esc(d.contratante_nome || '—')}${d.contratante_doc ? ' · ' + esc(d.contratante_doc) : ''}</dd>
      <dt>Empreiteiro</dt><dd>${esc(d.emp.empresa || d.emp.nome)}${d.emp.documento ? ' · ' + esc(d.emp.documento) : ''}</dd>
      ${d.emp.responsavel || d.emp.telefone ? `<dt>Contato</dt><dd>${esc([d.emp.responsavel, d.emp.telefone, d.emp.email].filter(Boolean).join(' · '))}</dd>` : ''}
      <dt>Pagamento</dt><dd>${esc(d.pag_forma || '—')} · medição ${esc((d.pag_periodicidade || '').toLowerCase())}${d.pag_obs ? '<br>' + esc(d.pag_obs) : ''}${d.permuta_valor ? `<br>Permuta: ${ctM(d.permuta_valor)}${d.permuta_desc ? ' · ' + esc(d.permuta_desc) : ''}` : ''}${d.fat_nf_pct !== '' || d.fat_recibo_pct !== '' ? `<br>Faturamento: ${d.fat_nf_pct || 0}% nota fiscal · ${d.fat_recibo_pct || 0}% recibo` : ''}</dd>
      ${d.data_assinatura ? `<dt>Assinatura</dt><dd>${fd(d.data_assinatura)}${d.local_assinatura ? ' · ' + esc(d.local_assinatura) : ''}</dd>` : ''}
      <dt>Preço global</dt><dd>${r.valor_global ? ctM(r.valor_global) : 'não informado (vale a soma da planilha)'} · soma da planilha ${ctM(r.soma_itens)}${r.diferenca ? ` <small>(diferença ${ctM(r.diferenca)})</small>` : ''}</dd>
      ${d.orcamento ? `<dt>Orçamento da obra</dt><dd>${plural(d.orcamento.linhas, 'serviço ligado', 'serviços ligados')}: mão de obra orçada ${ctM(d.orcamento.orcado)} · contratada ${ctM(d.orcamento.contratado)} <b class="${d.orcamento.diferenca > 0 ? 'atrasado' : 'ct-ok'}">(${d.orcamento.diferenca > 0 ? '+' : ''}${ctM(d.orcamento.diferenca)} · ${d.orcamento.diferenca > 0 ? '+' : ''}${pct(d.orcamento.pct)})</b></dd>` : ''}</dl></div>
    <div class="card"><h3>Planilha: contratado × executado × medido</h3>
      <div class="ct-rol"><table class="tab ct-tab"><thead><tr><th>Serviço</th><th>Un.</th><th class="n">Contratado</th><th class="n">Executado</th><th class="n">Medido</th><th class="n">Saldo</th><th class="n">R$ unit.</th><th class="n">R$ contratado</th><th class="n">R$ medido</th></tr></thead><tbody>
      ${grupos.map(g => `<tr class="ct-g"><td colspan="9">${esc(g)}</td></tr>${porG[g].map(i => `<tr class="${i.acima ? 'ct-acima' : ''}"><td>${i.codigo ? '<small>' + esc(i.codigo) + '</small> ' : ''}${esc(i.servico)}<div class="ct-mini">${ctBar(i.pct_exec)}<small>${pct(i.pct_exec)} executado${i.programado ? ' · ' + nf(i.programado) + ' em frentes' : ''}</small>${i.orc_unit_mo != null ? `<small class="${i.unitario > i.orc_unit_mo + 0.004 ? 'atrasado' : 'ct-ok'}">orçado ${ctM(i.orc_unit_mo)}/${esc(i.unidade)}</small>` : ''}</div></td><td>${esc(i.unidade)}</td><td class="n">${nf(i.qtd)}</td><td class="n">${nf(i.executado)}</td><td class="n">${nf(i.medido)}</td><td class="n">${nf(i.saldo)}</td><td class="n">${ctM(i.unitario)}</td><td class="n">${ctM(i.total)}</td><td class="n">${ctM(i.v_med)}</td></tr>`).join('')}`).join('') || '<tr><td colspan="9">Sem itens na planilha.</td></tr>'}
      </tbody></table></div></div>
    <div class="card"><h3>Frentes de trabalho deste contrato</h3>
      ${d.frentes.map(f => `<a class="ct-fr" href="#/exec/etapa/${esc(f.codigo)}"><span><b>${esc(f.nome)}</b><small>${esc(f.local || '')} · ${plural(f.servicos, 'serviço', 'serviços')}</small></span><b>${pct(f.pct)}</b></a>`).join('') || '<small>Nenhuma frente aberta com este contrato ainda.</small>'}
      ${d.status === 'Vigente' && can('exec_planejar') ? `<div class="acoes" style="margin-top:8px"><button class="btn" id="ctFrente">${ic('plus')} Abrir frente de trabalho deste contrato</button></div>` : ''}</div>
    <div class="card"><h3>Aditivos</h3>
      ${d.aditivos.map(a => `<div class="alt"><b>Aditivo nº ${a.numero}</b> · ${esc(a.tipo)} · ${fd(a.data)}${a.valor ? ' · <b>' + ctM(a.valor) + '</b>' : ''}${a.nova_vigencia ? ' · nova vigência até ' + fd(a.nova_vigencia) : ''}<br><small>${esc(a.descricao)} — ${esc(a.criado_por)}</small>
        ${a.arquivo ? ` <button type="button" class="linkbtn" data-adver="${esc(a.id)}">${ic('download')} ${esc(a.arquivo_nome || 'aditivo assinado')}</button>` : ' <small class="atrasado">sem documento assinado</small>'}</div>`).join('') || '<small>Nenhum aditivo registrado.</small>'}
      ${d.status === 'Vigente' && d.pode_gerir ? `<div class="acoes" style="margin-top:8px"><button class="btn sec" id="ctAditivo">${ic('plus')} Registrar aditivo</button></div>` : ''}</div>
    <div class="card" id="ctRt"></div>
    <div class="card" id="ctAcao"></div>`);
  ctRtDesenha(d);
  ctAcoes(d);
}
/* ---------- responsabilidade técnica (ART, RRT, TRT…): condição para liberar o contrato para assinatura ---------- */
function ctRtDesenha(d) {
  const el = $('#ctRt'), L = d.liberacao, pode = d.pode_gerir && ['Rascunho', 'Vigente'].includes(d.status), rasc = d.status === 'Rascunho';
  el.innerHTML = `<h3>Responsabilidade técnica <small>(condição para liberar o contrato para assinatura)</small></h3>
    <div class="aviso ${L.liberado ? 'ok' : 'warn'}">${L.liberado ? `${ic('check')} <b>Liberado para assinatura:</b> todas as responsabilidades técnicas estão emitidas (${L.emitidas} de ${L.total}).` : `${ic('alert')} <b>Bloqueado para assinatura:</b> ${esc(L.motivo)}.`}</div>
    ${d.rts.map(r => `<div class="ct-rt ${r.emitida ? 'ok' : 'pend'}"><div class="ct-rt-t"><b>${esc(r.tipo)}</b> · ${esc(r.descricao)}
        <small>${r.numero ? 'nº ' + esc(r.numero) : '<span class="ct-av">sem número</span>'}${r.profissional ? ' · ' + esc(r.profissional) : ''}${r.registro ? ' (' + esc(r.registro) + ')' : ''}${r.emissao ? ' · emitida em ' + fd(r.emissao) : ''}</small>
        <small>${r.tem_arquivo ? `${ic('clip')} ${esc(r.arquivo_nome)}${r.anexado_por ? ' · anexado por ' + esc(r.anexado_por) : ''}` : '<span class="ct-av">documento ainda não anexado</span>'}</small></div>
      <div class="ct-rt-a"><span class="badge fvb fvb-${r.emitida ? 'ok' : 'aprov'}">${r.emitida ? 'Emitida' : 'Pendente'}</span>
        ${r.tem_arquivo ? `<button type="button" class="btn sec peq" data-rt-ver="${esc(r.id)}">${ic('eye')} Ver</button>` : ''}
        ${pode ? `<button type="button" class="btn sec peq" data-rt-anexar="${esc(r.id)}">${ic('send')} ${r.tem_arquivo ? 'Trocar' : 'Anexar'}</button><button type="button" class="btn sec peq" data-rt-editar="${esc(r.id)}">${ic('edit')}</button>` : ''}
        ${pode && rasc ? `<button type="button" class="btn sec peq" data-rt-remover="${esc(r.id)}" aria-label="Retirar">${ic('x')}</button>` : ''}</div></div>`).join('') || '<small>Nenhuma responsabilidade técnica cadastrada. Inclua a ART, o RRT, o TRT (ou outro documento com responsabilidade técnica) exigido para este contrato.</small>'}
    ${pode ? `<div class="acoes" style="margin-top:8px"><button class="btn sec" id="ctRtNova">${ic('plus')} Incluir ART / RRT / TRT</button></div>` : ''}
    <small>O contrato só é liberado para assinatura (minuta e ativação) com <b>todas</b> as responsabilidades técnicas da lista emitidas: número informado e documento anexado. Os documentos ficam no Drive, em Contratos → pasta do contrato → Responsabilidade técnica.</small>`;
  const rt = id => d.rts.find(r => r.id === id), volta = async () => { await vCtrDet(d.id); };
  const nova = $('#ctRtNova'); if (nova) nova.onclick = () => mRt(d, null, volta);
  $$('[data-rt-editar]', el).forEach(b => { b.onclick = () => mRt(d, rt(b.dataset.rtEditar), volta); });
  $$('[data-rt-anexar]', el).forEach(b => {
    b.onclick = () => modal(`${rt(b.dataset.rtAnexar).tipo} · anexar documento`, `${campoArquivo('arq', 'Documento emitido (PDF ou foto)', true)}<small>Confira se o número da ${esc(rt(b.dataset.rtAnexar).tipo)} está preenchido: só conta como emitida com número e documento.</small>`, {
      ok: 'Arquivar', onOk: async f => { const arq = await lerArquivo(f.arq); const r = await api('contrato_rt_arquivo', { id: d.id, rt_id: b.dataset.rtAnexar, arquivo: arq }); toast(r.msg); await volta(); }
    });
  });
  $$('[data-rt-ver]', el).forEach(b => {
    b.onclick = async () => { try { const r = await api('contrato_rt_ver', { id: d.id, rt_id: b.dataset.rtVer }); baixarBlob(new Blob([Uint8Array.from(atob(r.b64), c => c.charCodeAt(0))], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime) }), r.nome); } catch (x) { toast(x.message, 1); } };
  });
  $$('[data-rt-remover]', el).forEach(b => {
    b.onclick = async () => { if (!confirm('Retirar esta responsabilidade técnica da lista do contrato (o documento anexado vai para a lixeira do Drive)?')) return; try { toast((await api('contrato_rt_remover', { id: d.id, rt_id: b.dataset.rtRemover })).msg); await volta(); } catch (x) { toast(x.message, 1); } };
  });
}
function mRt(d, r, depois) {
  modal(r ? `Editar ${r.tipo}` : 'Incluir responsabilidade técnica', `
    <div class="g2"><label>Tipo<select name="tipo" required>${['ART', 'RRT', 'TRT', 'Outro documento com responsabilidade técnica'].map(x => `<option ${r && r.tipo === x ? 'selected' : ''}>${x}</option>`).join('')}</select><small>ART (CREA) · RRT (CAU) · TRT (CFT/CRT)</small></label>
      <label>Nº do documento <small>(quando emitido)</small><input name="numero" value="${esc(r ? r.numero : '')}" placeholder="ex: 1720260123456"></label></div>
    <label>Atividade / serviço coberto<input name="descricao" required value="${esc(r ? r.descricao : '')}" placeholder="ex: execução da rede de água (PEAD)"></label>
    <div class="g2"><label>Profissional responsável<input name="profissional" value="${esc(r ? r.profissional : '')}" placeholder="nome do engenheiro / arquiteto / técnico"></label>
      <label>Registro no conselho<input name="registro" value="${esc(r ? r.registro : '')}" placeholder="ex: CREA-RS 123456"></label></div>
    <label>Data de emissão<input type="date" name="emissao" value="${esc(r ? r.emissao : '')}"></label>
    ${campoArquivo('arq', r && r.tem_arquivo ? 'Trocar o documento emitido' : 'Documento emitido (PDF ou foto)', false)}
    <small>Pode incluir só a exigência agora e anexar o documento depois, quando for emitido.</small>`, {
    ok: 'Salvar', larga: true,
    onOk: async f => {
      const s = await api('contrato_rt_salvar', { id: d.id, rt_id: r ? r.id : undefined, tipo: f.tipo.value, descricao: f.descricao.value, numero: f.numero.value, profissional: f.profissional.value, registro: f.registro.value, emissao: f.emissao.value });
      let msg = s.msg;
      const arq = await lerArquivo(f.arq);
      if (arq) msg = (await api('contrato_rt_arquivo', { id: d.id, rt_id: s.rt_id, arquivo: arq })).msg;
      toast(msg); await depois();
    }
  });
}

/* a minuta baixada também fica guardada no Drive, na pasta Contratos da obra */
async function ctGuardaMinuta(d, blob) { return api('contrato_minuta', { id: d.id, pdf: { nome: 'Minuta.pdf', b64: await paraB64(blob) } }); }
function ctAcoes(d) {
  const el = $('#ctAcao'), hist = d.historico.slice().reverse(), ger = d.pode_gerir;
  const bloq = d.status === 'Rascunho' && !d.liberacao.liberado, motivoBloq = 'Contrato bloqueado para assinatura: ' + d.liberacao.motivo + '.';
  el.innerHTML = `<h3>Documento e situação</h3>
    <div class="acoes fv-acoes">
      ${bloq ? `<button class="btn sec" id="ctMinuta">${ic('alert')} Minuta bloqueada: falta emitir a responsabilidade técnica</button>` : `<button class="btn" id="ctMinuta">${ic('download')} Baixar minuta do contrato (PDF)</button>`}
      ${d.tem_pdf ? `<button class="btn sec" id="ctVer">${ic('eye')} Ver contrato assinado</button>` : ''}
      ${ger ? `<button class="btn sec" id="ctAnexo">${ic('send')} ${d.tem_pdf ? 'Trocar o contrato assinado' : 'Anexar contrato assinado'}</button>` : ''}
      ${d.pasta_url ? `<a class="btn sec" href="${esc(d.pasta_url)}" target="_blank" rel="noopener">${ic('pasta')} Abrir pasta no Drive</a>` : ''}
      ${d.editavel ? `<a class="btn sec" href="#/ctr/editar/${esc(d.id)}">${ic('edit')} Editar contrato e planilha</a>` : ''}
      ${ger && d.status === 'Rascunho' ? `<button class="btn ${bloq || !d.tem_pdf ? 'sec' : ''}" id="ctAtivar">${ic('check')} Ativar contrato${bloq ? ' (bloqueado)' : !d.tem_pdf ? ' (falta o assinado)' : ''}</button><button class="btn perigo" id="ctCancelar">Cancelar rascunho</button>` : ''}
      ${ger && d.status === 'Vigente' ? `<button class="btn sec" id="ctEncerrar">Encerrar contrato</button><button class="btn perigo" id="ctRescindir">Rescindir</button>` : ''}
      ${ger && ['Encerrado', 'Rescindido', 'Cancelado'].includes(d.status) ? `<button class="btn sec" id="ctReabrir">Reabrir</button>` : ''}
    </div>
    <small>${d.minuta_em ? `Minuta guardada no Drive em ${esc(fdh(d.minuta_em))}.` : 'A minuta é guardada no Drive (pasta Contratos) ao ativar o contrato e a cada vez que for baixada.'}</small>
    ${d.status === 'Rascunho' ? `<div class="aviso ${d.tem_pdf ? 'ok' : 'warn'}">${d.tem_pdf ? ic('check') + ' Contrato assinado anexado: pode ativar.' : ic('alert') + ' Caminho mais simples: <b>Enviar para assinatura</b> (abaixo): com as assinaturas de todos o contrato fica vigente sozinho. Ou baixe a minuta, colha as assinaturas no papel, anexe o assinado e ative.'}</div>` : ''}
    ${d.status === 'Vigente' ? '<small>Contrato vigente: pode ser escolhido nas frentes de trabalho do empreiteiro. Alterações exigem motivo e ficam no histórico.</small>' : ''}
    <div id="ctAss"></div>
    <details class="fv-hist"><summary>Histórico (${hist.length})</summary>${hist.map(h => `<div class="alt"><b>${esc(h.acao)}</b>${h.nota ? ': ' + esc(h.nota) : ''}<br><small>${esc(h.por)} · ${esc(fdh(h.q))}</small></div>`).join('')}</details>`;
  if (typeof sgCaixa === 'function') {
    const cli = d.contratante_nome && !/size/i.test(d.contratante_nome);
    sgCaixa($('#ctAss'), { tipo: 'contrato_emp', ref: d.id, titulo: 'Contrato ' + d.rotulo + ' · ' + (d.emp.empresa || d.emp.nome), pdf: () => ctMinutaPdf(d),
      bloqueio: !ger ? 'Só quem gerencia contratos manda para assinatura.' : bloq ? motivoBloq : '', soExistente: d.status !== 'Rascunho',
      partes: [...(cli ? [{ papel: 'Contratante', tipo: 'cliente', nome: d.contratante_nome }] : []),
        { papel: 'Contratado', tipo: 'empreiteiro', nome: d.emp.empresa || d.emp.nome, email: d.emp.email || '', telefone: d.emp.telefone || '' },
        { papel: cli ? 'Administradora' : 'Contratante', tipo: 'size', nome: 'Size Engenharia' }] });
  }
  const lig = (id, fn) => { const b = $('#' + id); if (b) b.onclick = async e => { const bt = e.currentTarget, t = bt.innerHTML; bt.disabled = true; try { await fn(); } catch (x) { toast(x.message, 1); } if (document.body.contains(bt)) { bt.disabled = false; bt.innerHTML = t; } }; };
  const op = async (acao, motivo) => { toast((await api('contrato_status', { id: d.id, op: acao, motivo })).msg); await vCtrDet(d.id); };
  const pedeMotivo = (tit, acao, rot) => modal(tit, `<label>${rot}<textarea name="motivo" required minlength="5" rows="3"></textarea></label>`, { ok: 'Confirmar', onOk: f => op(acao, f.motivo.value) });
  lig('ctMinuta', async () => {
    if (bloq) throw new Error(motivoBloq);
    toast('Gerando a minuta…');
    const b = await ctMinutaPdf(d);
    baixarBlob(b, 'Contrato ' + d.rotulo.replace(/[\\/:*?"<>|]/g, '-') + ' - ' + (d.emp.empresa || d.emp.nome).replace(/[\\/:*?"<>|]/g, '-') + '.pdf');
    if (ger) { try { toast((await ctGuardaMinuta(d, b)).msg); await vCtrDet(d.id); } catch (x) { toast('Minuta baixada, mas não consegui guardar no Drive: ' + x.message, 1); } }
  });
  lig('ctVer', async () => { const r = await api('contrato_anexo_ver', { id: d.id }); baixarBlob(new Blob([Uint8Array.from(atob(r.b64), c => c.charCodeAt(0))], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime) }), r.nome); });
  lig('ctAnexo', async () => modal('Contrato assinado', `${campoArquivo('arq', 'Arquivo do contrato assinado (PDF ou foto)', true)}<small>Fica na pasta Contratos desta obra, no Drive. Ao trocar, o arquivo anterior continua guardado na pasta.</small>`, {
    ok: 'Arquivar', onOk: async f => { const arq = await lerArquivo(f.arq); toast((await api('contrato_anexo', { id: d.id, arquivo: arq })).msg); await vCtrDet(d.id); }
  }));
  lig('ctAtivar', async () => {
    if (bloq) throw new Error(motivoBloq);
    if (!d.tem_pdf) throw new Error('Anexe o contrato assinado antes de ativar (botão "Anexar contrato assinado").');
    if (!confirm('Ativar este contrato? Ele passa a aparecer ao abrir frentes de trabalho do empreiteiro, e a minuta é guardada no Drive.')) return;
    toast((await api('contrato_status', { id: d.id, op: 'ativar' })).msg);
    try { const n = await api('contrato_detalhe', { id: d.id }); await ctGuardaMinuta(n, await ctMinutaPdf(n)); toast('Minuta guardada no Drive (pasta Contratos).'); }
    catch (x) { toast('Contrato ativado, mas não consegui guardar a minuta no Drive: ' + x.message, 1); }
    await vCtrDet(d.id);
  });
  lig('ctCancelar', async () => { if (confirm('Cancelar este rascunho?')) await op('cancelar'); });
  lig('ctEncerrar', async () => { if (confirm('Encerrar o contrato? As frentes continuam, mas não dá mais para abrir frentes novas com ele.')) await op('encerrar'); });
  lig('ctRescindir', async () => pedeMotivo('Rescindir contrato', 'rescindir', 'Motivo da rescisão'));
  lig('ctReabrir', async () => pedeMotivo('Reabrir contrato', 'reabrir', 'Motivo para reabrir'));
  lig('ctFrente', async () => { await carregarExec(true); mEtapa(null, { empreiteiro: d.empreiteiro, contrato: d.id }); });
  const ad = $('#ctAditivo');
  if (ad) ad.onclick = () => modal('Registrar aditivo', `<label>Tipo<select name="tipo">${['Acréscimo de serviços', 'Supressão de serviços', 'Prazo', 'Preço ou forma de pagamento', 'Outro'].map(x => `<option>${x}</option>`).join('')}</select></label>
      <label>O que muda<textarea name="descricao" required minlength="5" rows="3" placeholder="ex: mais 20 registros e 300 m de rede na Rua B"></textarea></label>
      <div class="g2"><label>Valor do aditivo (R$) <small>(use − para redução)</small><input name="valor" inputmode="decimal" placeholder="0,00"></label><label>Data<input type="date" name="data" value="${hoje()}"></label></div>
      <small id="adEfeito"></small>
      <label>Nova data de fim da vigência <small>(se mudar)</small><input type="date" name="nv"></label>
      ${campoArquivo('arq', 'Aditivo assinado (PDF ou foto)', true)}
      <small>Sem o aditivo assinado ele não vale. O valor soma ao contrato. Para mudar quantidades ou preços da planilha, use <b>Editar contrato</b> informando o aditivo no motivo.</small>`, {
    ok: 'Registrar', onOk: async f => { const arquivo = await lerArquivo(f.arq); toast((await api('contrato_aditivo', { id: d.id, tipo: f.tipo.value, descricao: f.descricao.value, valor: ctPn(f.valor.value), data: f.data.value, nova_vigencia: f.nv.value, arquivo })).msg); await vCtrDet(d.id); }
  });
  // mostra o efeito no valor do contrato antes de registrar (supressão sempre reduz; acréscimo não pode ser negativo)
  if (ad) { const ad0 = ad.onclick; ad.onclick = () => { const f = ad0(); if (!f || !f.valor) return f; const ef = () => {
    let v = ctPn(f.valor.value); const tp = f.tipo.value, base = Number((d.resumo && d.resumo.contratado) || 0), el = $('#adEfeito');
    if (!el) return;
    if (tp === 'Supressão de serviços' && v > 0) v = -v;
    el.textContent = tp === 'Acréscimo de serviços' && v < 0 ? 'Acréscimo não pode ser negativo: para reduzir, escolha "Supressão de serviços".' : v ? 'O contrato passa de ' + brl(base) + ' para ' + brl(Math.round((base + v) * 100) / 100) + '.' : '';
  }; f.valor.oninput = ef; f.tipo.onchange = ef; return f; }; }
  $$('[data-adver]').forEach(b => { b.onclick = async () => { try { const r = await api('contrato_anexo_ver', { id: d.id, aditivo: b.dataset.adver }); baixarBlob(new Blob([Uint8Array.from(atob(r.b64), c => c.charCodeAt(0))], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime) }), r.nome); } catch (x) { toast(x.message, 1); } }; });
}

/* ---------- rotas ---------- */
ROTAS.push(
  [/^#\/ctr$/, vCtr], [/^#\/ctr\/novo(?:\?.*)?$/, vCtrNovo], [/^#\/ctr\/editar\/(CT-[\w]+)$/, vCtrEditar], [/^#\/ctr\/(CT-[\w]+)$/, vCtrDet]
);
