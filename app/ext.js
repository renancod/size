'use strict';
/* Páginas de link (sem login): proposta do empreiteiro (empreiteiro.html?t=…), assinatura eletrônica (assinar.html?t=…)
 * e verificação pública de documento assinado (assinar.html?v=CÓDIGO). */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fd = s => { if (!s) return ''; const a = String(s).slice(0, 10).split('-'); return a.length === 3 ? `${a[2]}/${a[1]}/${a[0]}` : String(s); };
const brl = v => v === '' || v == null ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fdh = s => /^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? fd(s) + ' ' + String(s).slice(11, 16) : String(s || '');
const nf = n => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const num = v => { if (typeof v === 'number') return v; let s = String(v ?? '').trim().replace(/[R$\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) ? 0 : n; };
const Q = new URLSearchParams(location.search), T = Q.get('t') || '', V = Q.get('v') || '';
const PROPOSTA = /empreiteiro\.html/.test(location.pathname);

function toast(t, erro) {
  const p = document.createElement('p');
  if (erro) p.className = 'erro';
  p.textContent = t;
  $('#toast').appendChild(p);
  setTimeout(() => p.remove(), erro ? 8000 : 4500);
}
async function api(acao, d = {}) {
  let r;
  try { r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao, t: T, ...d }) }); }
  catch (e) { throw new Error('Sem conexão. Verifique a internet e tente de novo.'); }
  let j;
  try { j = JSON.parse(await r.text()); } catch (e) { throw new Error('O servidor não respondeu corretamente. Tente de novo em instantes.'); }
  if (!j.ok) throw new Error(j.erro || 'Erro');
  return j.dados;
}
const paraB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
const view = h => { $('#view').innerHTML = h; };
const erro = m => view(`<section class="xs"><div class="xs-b"><b>Não foi possível abrir.</b><p>${esc(m)}</p></div></section>`);
const cab = (eb, t, meta) => `<header class="xh"><div><div class="xh-eb">${eb}</div><h1 class="xh-t">${t}</h1>${meta ? `<div class="xh-m">${meta}</div>` : ''}</div></header>`;
const sec = (t, n, corpo) => `<section class="xs"><div class="xs-h"><h2>${t}</h2>${n ? `<span class="xn">${n}</span>` : ''}</div>${corpo}</section>`;
const cpfOk = v => { const d = String(v || '').replace(/\D/g, ''); if (d.length === 14) return true; if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false; let s = 0, r; for (let i = 0; i < 9; i++) s += +d[i] * (10 - i); r = s * 10 % 11 % 10; if (r !== +d[9]) return false; s = 0; for (let i = 0; i < 10; i++) s += +d[i] * (11 - i); r = s * 10 % 11 % 10; return r === +d[10]; };
async function sha256(buf) { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }

/* =================== PROPOSTA DO EMPREITEIRO =================== */
async function proposta() {
  if (!T) return erro('Link incompleto. Peça um novo link à Size Engenharia.');
  let D;
  try { D = await api('emp_prop_dados'); } catch (e) { return erro(e.message); }
  const C = D.contratacao, P = D.proposta, aberta = D.fase === 'aberta';
  document.title = 'Proposta · ' + C.titulo;
  const FASE = { aberta: ['info', P.status === 'Enviada' ? 'Proposta enviada: dá para corrigir enquanto estiver aberta' : 'Aberta para proposta'], analise: ['warn', 'Em análise pela Size e pelo cliente'],
    escolhida: ['ok', 'Sua proposta foi escolhida. A Size vai entrar em contato para o contrato.'], nao_escolhida: ['', 'Concorrência encerrada: outra proposta foi escolhida. Obrigado por participar.'],
    fora: ['err', 'Você não está mais participando desta concorrência.'], cancelada: ['err', 'Concorrência cancelada pela Size.'], rascunho: ['', 'Ainda não aberta.'] }[D.fase];
  const tot = () => D.itens.reduce((s, i) => s + num(($(`[data-i="${i.id}"]`) || {}).value) * i.qtd, 0);
  view(`${cab(esc(D.empresa) + ' · obra ' + esc(D.obra.nome), esc(C.titulo), `<span class="xst ${FASE[0]}">${FASE[1]}</span>${C.prazo_resposta && aberta ? `<span>responder até <b>${fd(C.prazo_resposta)}</b></span>` : ''}<span>${esc(P.empreiteiro)}</span>`)}
    ${C.escopo || C.frente || C.prazo_txt ? sec('O que é para executar', '', `<div class="xs-b"><dl class="xkv">${C.frente ? `<dt>Local / frente</dt><dd>${esc(C.frente)}</dd>` : ''}${C.prazo_txt ? `<dt>Prazo esperado</dt><dd>${esc(C.prazo_txt)}</dd>` : ''}${D.obra.endereco ? `<dt>Obra</dt><dd>${esc(D.obra.nome)} · ${esc(D.obra.endereco)}</dd>` : ''}${C.escopo ? `<dt>Escopo</dt><dd style="white-space:pre-wrap">${esc(C.escopo)}</dd>` : ''}</dl></div>`) : ''}
    <form id="pF">
    ${sec('Preço de cada item', D.itens.length + ' itens', `<div class="xt-w"><table class="xt xcard"><thead><tr><th>Item</th><th class="r">Quantidade</th><th class="r">Preço unitário (R$)</th><th class="r">Total</th></tr></thead><tbody>
      ${D.itens.map(i => `<tr><td>${esc(i.descricao)}<small>${i.tipo === 'indireto' ? 'serviço sem medida (valor global)' : esc(i.grupo || '')}${i.obs ? ' · ' + esc(i.obs) : ''}</small></td><td class="r" data-l="Quantidade">${nf(i.qtd)} ${esc(i.unidade)}</td>
        <td class="r" data-l="Preço unitário (R$)">${aberta ? `<input data-i="${esc(i.id)}" inputmode="decimal" required value="${P.precos[i.id] != null ? String(P.precos[i.id]).replace('.', ',') : ''}" placeholder="0,00">` : brl(P.precos[i.id])}</td><td class="r" data-l="Total do item" data-t="${esc(i.id)}">${P.precos[i.id] != null ? brl(P.precos[i.id] * i.qtd) : '—'}</td></tr>`).join('')}
      <tr class="xtot"><td colspan="3">Total da proposta</td><td class="r" id="pTot">${brl(P.total || 0)}</td></tr></tbody></table></div>
      <div class="xs-f">As quantidades são da Size e não mudam. Se um item já está incluído em outro, coloque 0.</div>`)}
    ${sec('Condições', '', `<div class="xs-b" style="display:grid;gap:12px">
      <div class="g2"><label>Prazo de execução<input name="prazo" required ${aberta ? '' : 'disabled'} value="${esc(P.prazo_txt)}" placeholder="Ex: 25 dias"></label><label>Forma de pagamento<input name="pag" ${aberta ? '' : 'disabled'} value="${esc(P.pagamento_txt)}" placeholder="Ex: medição quinzenal"></label></div>
      <div class="g2"><label>Validade da proposta<input name="val" ${aberta ? '' : 'disabled'} value="${esc(P.validade_txt)}" placeholder="Ex: 30 dias"></label><label>Observações<input name="obs" ${aberta ? '' : 'disabled'} value="${esc(P.obs)}"></label></div>
      ${aberta ? `<label>Proposta em PDF (opcional)<input type="file" name="arq" accept="application/pdf,image/*"></label>` : ''}
      ${aberta ? `<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;align-items:center"><button type="button" class="xlink err" id="pNao">Não vou participar</button><button class="btn">${P.status === 'Enviada' ? 'Atualizar proposta' : 'Enviar proposta'}</button></div>` : ''}
      ${P.enviado_em ? `<small class="xmini">Última proposta enviada em ${esc(fdh(P.enviado_em))}.</small>` : ''}</div>`)}
    </form>`);
  if (!aberta) return;
  const recalc = () => { D.itens.forEach(i => { const v = $(`[data-i="${i.id}"]`).value; $(`[data-t="${i.id}"]`).textContent = v.trim() ? brl(num(v) * i.qtd) : '—'; }); $('#pTot').textContent = brl(tot()); };
  $$('[data-i]').forEach(x => { x.oninput = recalc; });
  $('#pF').onsubmit = async e => {
    e.preventDefault();
    const b = $('#pF button:not([type])'); b.disabled = true; b.textContent = 'Enviando…';
    try {
      const precos = {}; $$('[data-i]').forEach(x => { if (x.value.trim()) precos[x.dataset.i] = num(x.value); });
      const f = e.target, a = f.arq.files[0];
      if (a && a.size > 10 * 1024 * 1024) throw new Error('Arquivo maior que 10 MB.');
      const r = await api('emp_prop_enviar', { precos, prazo_txt: f.prazo.value, pagamento_txt: f.pag.value, validade_txt: f.val.value, obs: f.obs.value, arquivo: a ? { nome: a.name, mime: a.type, b64: await paraB64(a) } : null });
      toast(r.msg); proposta();
    } catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Enviar proposta'; }
  };
  $('#pNao').onclick = async () => {
    const m = prompt('Pode dizer o motivo? (opcional)') ;
    if (m === null) return;
    try { toast((await api('emp_prop_recusar', { motivo: m })).msg); proposta(); } catch (x) { toast(x.message, 1); }
  };
}

/* =================== ASSINATURA POR LINK =================== */
async function assinar() {
  let D;
  try { D = await api('ass_ext_dados'); } catch (e) { return erro(e.message); }
  const eu = D.eu;
  document.title = 'Assinar · ' + D.titulo;
  const partes = `<ul class="xsig">${D.partes.map((p, k) => `<li class="${p.status === 'assinado' ? 'ok' : p.status === 'recusado' ? 'xrec' : eu.vez && p.papel === eu.papel && p.nome === eu.nome ? 'vez' : ''}"><span class="o">${p.status === 'assinado' ? '✓' : k + 1}</span><div><b>${esc(p.papel)}</b> · ${esc(p.nome)}<small>${p.status === 'assinado' ? 'assinou em ' + esc(p.assinado_em) : p.status === 'recusado' ? 'recusou' : eu.vez && p.papel === eu.papel && p.nome === eu.nome ? 'é a sua vez' : 'aguardando'}</small></div><span></span></li>`).join('')}</ul>`;
  const msg = eu.status === 'assinado' ? `<div class="xnote ok">Você assinou em ${esc(eu.assinado_em)}. ${D.status === 'Assinado' ? 'Todas as partes assinaram.' : 'Falta a assinatura das outras partes.'}</div>`
    : D.status !== 'Aguardando' ? `<div class="xnote err">Este documento não está mais aguardando assinatura (${esc(D.status.toLowerCase())}).</div>`
    : !eu.vez ? '<div class="xnote warn">Ainda não é a sua vez: este link fica valendo e você recebe o aviso quando as partes anteriores assinarem.</div>' : '';
  view(`${cab(esc(D.empresa) + ' · obra ' + esc(D.obra), esc(D.titulo), `<span>${esc(D.tipo_txt)}</span><span>código <span class="xcod">${esc(D.codigo)}</span></span><span>${esc(eu.papel)}: ${esc(eu.nome)}</span>`)}
    ${msg}
    ${sec('Documento', '', `<div class="xs-b"><div id="aPdf" class="xmini">Carregando o PDF…</div></div>`)}
    ${sec('Quem assina', '', partes)}
    ${eu.vez && eu.status === 'aguardando' && D.status === 'Aguardando' ? `<form id="aF" class="xs"><div class="xs-h"><h2>Sua assinatura</h2></div><div class="xs-b" style="display:grid;gap:12px">
      <div class="g2"><label>Seu nome completo<input name="nome" required minlength="5"></label><label>CPF<input name="doc" required inputmode="numeric" value="${esc(eu.doc)}"></label></div>
      <label class="ck"><input type="checkbox" name="ok" required> ${esc(D.aceite)}</label>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;align-items:center"><button type="button" class="xlink err" id="aRec">Não concordo / pedir ajuste</button><button class="btn">Assinar</button></div>
      <small class="xmini">Ficam registrados nome, CPF, data, hora, o aparelho usado e a impressão digital do PDF (<span class="xhash">${esc(D.hash.slice(0, 16))}…</span>).</small></div></form>` : ''}
    <p class="xmini"><a href="${esc(D.verificar_url)}">Página de verificação deste documento</a></p>`);
  api('ass_ext_pdf', { final: D.status === 'Assinado' }).then(a => {
    const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(a.b64), c => c.charCodeAt(0))], { type: 'application/pdf' }));
    $('#aPdf').innerHTML = `<iframe class="xpdf" src="${u}"></iframe><p><a class="xlink" href="${u}" target="_blank" rel="noopener">Abrir em tela cheia</a> · <a class="xlink" href="${u}" download="${esc(a.nome)}">Baixar</a></p>`;
  }).catch(e => { $('#aPdf').textContent = e.message; });
  if (!$('#aF')) return;
  $('#aF').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, b = $('button:not([type])', f);
    if (!cpfOk(f.doc.value)) return toast('CPF inválido: confira os números.', 1);
    b.disabled = true; b.textContent = 'Assinando…';
    try { toast((await api('ass_ext_assinar', { nome: f.nome.value, doc: f.doc.value, concordo: f.ok.checked, hash: D.hash, ua: navigator.userAgent })).msg); assinar(); }
    catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Assinar'; }
  };
  $('#aRec').onclick = async () => {
    const m = prompt('O que precisa mudar no documento?');
    if (!m) return;
    try { toast((await api('ass_ext_recusar', { motivo: m })).msg); assinar(); } catch (x) { toast(x.message, 1); }
  };
}

/* =================== VERIFICAÇÃO PÚBLICA =================== */
async function verificar(cod) {
  if (!cod) {
    view(`${cab('Size Engenharia', 'Verificar documento assinado', '<span>digite o código que aparece na página de assinaturas</span>')}
      <form id="vF" class="xs"><div class="xs-b" style="display:flex;gap:10px;flex-wrap:wrap"><input name="c" placeholder="XXXX-XXXX-XXXX" required style="max-width:240px;text-transform:uppercase"><button class="btn">Verificar</button></div></form>`);
    $('#vF').onsubmit = e => { e.preventDefault(); location.search = '?v=' + encodeURIComponent(e.target.c.value.trim().toUpperCase()); };
    return;
  }
  let D;
  try { D = await api('ass_verificar', { v: cod }); } catch (e) { return erro(e.message); }
  const cor = { Assinado: 'ok', Aguardando: 'warn', Recusado: 'err', Cancelado: 'err' }[D.status] || '';
  view(`${cab(esc(D.empresa) + ' · verificação', esc(D.titulo), `<span class="xst ${cor}">${D.status === 'Assinado' ? 'Assinado por todas as partes' : esc(D.status)}</span><span>${esc(D.tipo_txt)} · obra ${esc(D.obra)}</span><span>código <span class="xcod">${esc(D.codigo)}</span></span>`)}
    ${sec('Assinaturas', '', `<ul class="xsig">${D.partes.map((p, k) => `<li class="${p.status === 'assinado' ? 'ok' : p.status === 'recusado' ? 'xrec' : ''}"><span class="o">${p.status === 'assinado' ? '✓' : k + 1}</span>
      <div><b>${esc(p.papel)}</b> · ${esc(p.nome)}${p.doc ? ` <span class="xmini">${esc(p.doc)}</span>` : ''}<small>${p.status === 'assinado' ? `assinou em ${esc(p.assinado_em)} · ${esc(p.canal)}` : p.status === 'recusado' ? 'recusou' : 'ainda não assinou'}</small></div><span></span></li>`).join('')}</ul>
      <div class="xs-f">Enviado em ${esc(fdh(D.criado_em))}${D.concluido_em ? ` · concluído em ${esc(fdh(D.concluido_em))}` : ''}</div>`)}
    ${sec('Conferir o arquivo', '', `<div class="xs-b"><p class="xmini" style="margin-top:0">Escolha o PDF que você recebeu: o navegador calcula a impressão digital (SHA-256) no seu aparelho, sem enviar o arquivo, e compara com a registrada.</p>
      <input type="file" id="vArq" accept="application/pdf"><div id="vRes" style="margin-top:10px"></div>
      <dl class="xkv" style="margin-top:12px;grid-template-columns:150px 1fr"><dt>Original</dt><dd class="xhash">${esc(D.hash)}</dd>${D.final_hash ? `<dt>Com as assinaturas</dt><dd class="xhash">${esc(D.final_hash)}</dd>` : ''}</dl></div>`)}`);
  $('#vArq').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const h = await sha256(await f.arrayBuffer());
    $('#vRes').innerHTML = h === D.hash || h === D.final_hash ? `<div class="xnote ok"><b>Confere.</b> Este arquivo é exatamente o ${h === D.final_hash ? 'documento assinado' : 'documento original enviado para assinatura'}.</div>`
      : `<div class="xnote err"><b>Não confere.</b> Este arquivo é diferente do registrado (foi alterado ou é outro documento).</div>`;
  };
}

if (PROPOSTA) proposta(); else if (T) assinar(); else verificar(V);
