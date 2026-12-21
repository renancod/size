/* =====================================================================
 * CONTRATAÇÕES (concorrência de empreiteiros) e ASSINATURA ELETRÔNICA — dentro da obra
 *  Pacote "o que executar" → convite por link (e-mail ou WhatsApp) para 1 ou mais empreiteiros → mapa das propostas
 *  → cliente aprova no portal (obra paga pelo cliente) → OK da Size → rascunho do contrato → assinaturas.
 * ===================================================================== */
const CN_ETAPAS = ['Pacote', 'Cotação', 'Cliente', 'Aprovada', 'Contrato'];
const CN_ST = { 'Rascunho': ['', 0], 'Em cotação': ['info', 1], 'Com o cliente': ['warn', 2], 'Aprovada pelo cliente': ['teal', 2], 'Aprovada': ['ok', 3], 'Contratada': ['ok', 4], 'Cancelada': ['err', -1] };
const cnSt = s => `<span class="xst ${(CN_ST[s] || [''])[0]}">${esc(s)}</span>`;
const PE_ST = { 'Convidado': '', 'Enviada': 'info', 'Escolhida': 'ok', 'Não escolhida': '', 'Desistiu': 'err' };
const peSt = s => `<span class="xst ${PE_ST[s] || ''}">${esc(s)}</span>`;
function cnFluxo(c) {
  const i = (CN_ST[c.status] || ['', 0])[1], comCli = c.quem_paga === 'Cliente';
  return `<ol class="xflow">${CN_ETAPAS.map((t, k) => (k === 2 && !comCli) ? '' : `<li class="${c.status === 'Cancelada' ? 'parado' : k < i || c.status === 'Contratada' ? 'feito' : k === i ? 'atual' : ''}">${k === 2 ? 'Aprovação do cliente' : t}</li>`).join('')}</ol>`;
}
const cnPodeVer = () => can(['contrato_ver', 'contrato_gerir']) || !!empNivel();

/* ---------- lista ---------- */
async function vCtc() {
  titulo('Contratações');
  const D = await api('ctc_listar'), L = D.contratacoes, ab = L.filter(c => !['Contratada', 'Cancelada'].includes(c.status));
  view(`<div class="xp">
    ${epCab(`${esc(S.dados.obra.nome)} · Medições`, 'Contratações de empreiteiros', `<span>quem paga esta obra: <b>${D.quem_paga === 'Cliente' ? 'o cliente' : 'a Size'}</b></span>${D.quem_paga === 'Cliente' ? `<span>${D.cliente ? 'o cliente aprova pelo portal' : 'cliente sem portal com Contratações: a aprovação fica só com a Size'}</span>` : ''}`,
      D.pode_gerir ? `<a class="btn" href="#/ctc/nova">${ic('plus')} Nova contratação</a>` : '')}
    <div class="xm">
      <div><small>Em andamento</small><b>${ab.length}</b></div>
      <div><small>Em cotação</small><b>${L.filter(c => c.status === 'Em cotação').length}</b><span>esperando propostas</span></div>
      <div><small>Com o cliente</small><b class="${L.some(c => c.status === 'Com o cliente') ? 'warn' : ''}">${L.filter(c => c.status === 'Com o cliente').length}</b></div>
      <div><small>Para gerar contrato</small><b>${L.filter(c => c.status === 'Aprovada').length}</b></div>
    </div>
    ${epSec('Contratações', L.length, '', L.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Nº</th><th>Serviço</th><th>Situação</th><th class="r">Propostas</th><th class="r">Menor preço</th><th>Prazo p/ responder</th></tr></thead><tbody>
      ${L.map(c => `<tr class="xl" data-h="#/ctc/${enc(c.id)}"><td>${esc(c.numero)}</td><td><b>${esc(c.titulo)}</b><small>${esc([c.frente, plural(c.itens, 'item', 'itens')].filter(Boolean).join(' · '))}${c.escolhida ? ' · ' + esc(c.escolhida) : ''}</small></td>
        <td>${cnSt(c.status)}</td><td class="r">${c.recebidas} de ${c.convidados}</td><td class="r">${c.menor != null ? brl(c.menor) : '—'}</td><td>${c.prazo_resposta ? fd(c.prazo_resposta) : '—'}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="xs-b">${epVazio('Nenhuma contratação nesta obra.', D.pode_gerir ? '<br>Monte o pacote do que precisa ser executado e convide os empreiteiros por link.' : '')}</div>`)}
  </div>`);
  $$('[data-h]').forEach(r => { r.onclick = () => { location.hash = r.dataset.h; }; });
}

/* ---------- novo / editar pacote ---------- */
async function vCtcForm(id) {
  const c = id ? await api('ctc_detalhe', { id }) : null;
  titulo(c ? 'Editar contratação' : 'Nova contratação');
  let itens = c ? c.itens.map(i => ({ ...i })) : [];
  const travado = c && c.propostas.some(p => ['Enviada', 'Escolhida'].includes(p.status));
  view(`<div class="xp">
    ${epCab(`<a href="#/ctc">Contratações</a>`, c ? 'Editar ' + esc(c.numero) : 'Nova contratação', '<span>o que precisa ser executado, com as quantidades: o empreiteiro só põe o preço</span>')}
    <form id="cnF" class="xs"><div class="xs-b" style="display:grid;gap:12px">
      <label>Serviço<input name="titulo" required maxlength="200" value="${esc(c?.titulo || '')}" placeholder="Ex: Execução de reparos na rede de água"></label>
      <label>Escopo (o que está incluído, como deve ser feito)<textarea name="escopo" rows="3">${esc(c?.escopo || '')}</textarea></label>
      <div class="g2"><label>Frente / local<input name="frente" value="${esc(c?.frente || '')}" placeholder="Ex: Rede de água · quadras 1 a 5"></label><label>Prazo de execução esperado<input name="prazo_txt" value="${esc(c?.prazo_txt || '')}" placeholder="Ex: 30 dias"></label></div>
      <div class="g2"><label>Responder até<input type="date" name="prazo_resposta" value="${esc(c?.prazo_resposta || '')}"></label><label>Observações para o empreiteiro<input name="obs" value="${esc(c?.obs || '')}"></label></div>
    </div>
    <div class="xs-h"><h2>Itens do pacote</h2><span class="xn" id="cnN"></span><div class="xs-a">${travado ? '' : `<button type="button" class="btn sec peq" id="cnOrc">${ic('list')} Do orçamento da obra</button><button type="button" class="btn sec peq" id="cnCol">${ic('copy')} Colar</button><button type="button" class="btn sec peq" id="cnInd">${ic('plus')} Indireto (vb)</button><button type="button" class="btn peq" id="cnMais">${ic('plus')} Item</button>`}</div></div>
    ${travado ? '<div class="xs-b" style="padding-bottom:0"><div class="xnote warn">Já há proposta enviada: dá para corrigir o texto dos itens, mas não a quantidade, a unidade nem incluir/tirar itens.</div></div>' : ''}
    <div class="xs-b"><div class="xitens" id="cnItens"></div></div>
    <div class="xs-f" style="display:flex;gap:8px;justify-content:flex-end;background:#fff"><a class="btn sec" href="${c ? '#/ctc/' + enc(c.id) : '#/ctc'}">Voltar</a><button class="btn">${c ? 'Salvar' : 'Criar e convidar empreiteiros'}</button></div></form></div>`);
  const f = $('#cnF');
  const desenhar = () => {
    $('#cnN').textContent = plural(itens.length, 'item', 'itens');
    $('#cnItens').innerHTML = `<div class="xit cab"><span>Descrição</span><span>Unid.</span><span>Quantidade</span><span>Tipo</span><span></span></div>` + (itens.length ? itens.map((i, k) => `<div class="xit">
      <div><input data-k="${k}" data-c="descricao" value="${esc(i.descricao)}" placeholder="Descrição do serviço">${i.orc_item ? `<span class="xorc">do orçamento${i.grupo ? ' · ' + esc(i.grupo) : ''}</span>` : ''}</div>
      <input data-k="${k}" data-c="unidade" value="${esc(i.unidade)}" placeholder="m, un, vb" ${travado && i.id ? 'disabled' : ''}>
      <input data-k="${k}" data-c="qtd" inputmode="decimal" value="${i.qtd ? nf(i.qtd) : ''}" ${travado && i.id ? 'disabled' : ''} style="text-align:right">
      <select data-k="${k}" data-c="tipo"><option value="medido" ${i.tipo !== 'indireto' ? 'selected' : ''}>Medido</option><option value="indireto" ${i.tipo === 'indireto' ? 'selected' : ''}>Indireto</option></select>
      ${travado ? '<span></span>' : `<button type="button" class="icbtn" data-del="${k}" aria-label="Tirar">${ic('x')}</button>`}</div>`).join('')
      : '<div class="xit" style="grid-template-columns:1fr"><span class="xmini">Nenhum item. Traga do orçamento da obra, cole de uma planilha ou inclua à mão. Itens sem medida (limpeza de canteiro, mobilização) entram como <b>Indireto</b> · 1 vb.</span></div>');
    $$('#cnItens [data-c]').forEach(inp => { inp.onchange = () => { const i = itens[+inp.dataset.k], cc = inp.dataset.c; i[cc] = cc === 'qtd' ? num(inp.value) : inp.value; }; });
    $$('#cnItens [data-del]').forEach(b => { b.onclick = () => { itens.splice(+b.dataset.del, 1); desenhar(); }; });
  };
  desenhar();
  const lig = (id, fn) => { if ($('#' + id)) $('#' + id).onclick = fn; };
  lig('cnMais', () => { itens.push({ descricao: '', unidade: '', qtd: 0, tipo: 'medido' }); desenhar(); $$('#cnItens input[data-c="descricao"]').pop().focus(); });
  lig('cnInd', () => { itens.push({ descricao: '', unidade: 'vb', qtd: 1, tipo: 'indireto' }); desenhar(); $$('#cnItens input[data-c="descricao"]').pop().focus(); });
  lig('cnCol', () => modal('Colar itens', `<p class="xmini">Um item por linha: <b>descrição; unidade; quantidade</b>. Pode colar direto do Excel (colunas separadas por tabulação).</p><textarea name="t" rows="10" placeholder="Reparo de tubo DN 50; un; 35&#10;Limpeza de canteiro; vb; 1"></textarea>`, { ok: 'Incluir', onOk: x => {
    x.t.value.split(/\n/).map(l => l.split(/\t|;/).map(s => s.trim())).filter(p => p[0]).forEach(([d, u, q]) => itens.push({ descricao: d, unidade: u || 'un', qtd: num(q || '1') || 1, tipo: /^vb$/i.test(u || '') ? 'indireto' : 'medido' }));
    desenhar();
  } }));
  lig('cnOrc', async () => {
    modal('Itens do orçamento da obra', '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
    try {
      const r = await api('ctc_do_orcamento'), ja = new Set(itens.map(i => i.orc_item).filter(Boolean));
      if (!r.itens.length) { $('#modal .mcorpo').innerHTML = '<p>O orçamento da obra não tem itens ainda.</p>'; return; }
      const grupos = {}; r.itens.forEach(i => { (grupos[i.frente || 'Sem frente'] = grupos[i.frente || 'Sem frente'] || []).push(i); });
      modal('Itens do orçamento da obra', `<label class="xbusca" style="max-width:none;margin-bottom:10px">${ic('search')}<input id="cnB" placeholder="Filtrar"></label>
        <div class="xpick" id="cnPick">${Object.keys(grupos).map(g => `<div class="xmini" style="padding:8px 12px;background:#FAFBFC;font-weight:700;text-transform:uppercase;letter-spacing:.06em">${esc(g)}</div>` + grupos[g].map(i => `<label data-t="${esc(norm(i.servico + ' ' + g))}"><input type="checkbox" value="${esc(i.id)}" ${ja.has(i.id) ? 'checked disabled' : ''}><span>${esc(i.servico)}<small>${esc(i.grupo || '')}</small></span><span class="xmini">${nf(i.qtd)} ${esc(i.unidade)}</span></label>`).join('')).join('')}</div>`,
      { ok: 'Incluir marcados', larga: true, onOk: () => {
        $$('#cnPick input:checked:not(:disabled)').forEach(c => { const i = r.itens.find(x => x.id === c.value); itens.push({ descricao: i.servico, unidade: i.unidade, qtd: i.qtd, tipo: 'medido', orc_item: i.id, servico_cod: i.servico_cod, grupo: i.frente }); });
        desenhar();
      } });
      $('#cnB').oninput = e => { const b = norm(e.target.value); $$('#cnPick label').forEach(l => { l.hidden = b && !l.dataset.t.includes(b); }); };
    } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
  });
  f.onsubmit = async e => {
    e.preventDefault();
    const b = $('button:not([type])', f) || $('.xs-f .btn:last-child', f); b.disabled = true;
    try {
      const r = await api('ctc_salvar', { id: c?.id, titulo: f.titulo.value, escopo: f.escopo.value, frente: f.frente.value, prazo_txt: f.prazo_txt.value, prazo_resposta: f.prazo_resposta.value, obs: f.obs.value, itens });
      toast(r.msg); location.hash = '#/ctc/' + enc(r.id) + (c ? '' : '?convidar=1');
    } catch (x) { toast(x.message, 1); b.disabled = false; }
  };
}

/* ---------- detalhe: etapas, mapa das propostas e ações ---------- */
async function vCtcDet(id, qs) {
  const c = await api('ctc_detalhe', { id }), g = c.pode_gerir, cot = ['Rascunho', 'Em cotação'].includes(c.status);
  titulo(c.numero + ' · ' + c.titulo);
  const P = c.propostas.filter(p => p.status !== 'Desistiu'), env = P.filter(p => p.total && !p.falta && p.status !== 'Convidado');
  const menor = env.length ? Math.min(...env.map(p => p.total)) : null;
  const minItem = {}; c.itens.forEach(i => { const v = env.map(p => p.precos[i.id]).filter(x => x != null); minItem[i.id] = v.length ? Math.min(...v) : null; });
  const cliP = c.cli_decisao && c.cli_decisao.proposta, sizeP = c.size_decisao && c.size_decisao.proposta;
  // ação principal da etapa
  let prox = '';
  if (g && c.status === 'Rascunho') prox = `<button class="btn" id="cnConv">${ic('send')} Convidar empreiteiros</button>`;
  else if (g && c.status === 'Em cotação') prox = `<button class="btn sec" id="cnConv">${ic('plus')} Convidar mais</button>` + (c.com_cliente ? `<button class="btn" id="cnCli" ${env.length ? '' : 'disabled'}>${ic('send')} Enviar ao cliente</button>` : `<button class="btn" id="cnAprov" ${env.length ? '' : 'disabled'}>${ic('check')} Aprovar proposta</button>`);
  else if (g && c.status === 'Com o cliente') prox = `<button class="btn sec" id="cnRecolher">Recolher do cliente</button>`;
  else if (g && c.status === 'Aprovada pelo cliente') prox = `<button class="btn" id="cnAprov">${ic('check')} Dar o OK da Size</button>`;
  else if (g && c.status === 'Aprovada') prox = `<button class="btn" id="cnGerar">${ic('file')} Gerar contrato</button>`;
  else if (c.status === 'Contratada' && c.contrato_id) prox = `<a class="btn" href="#/ctr/${enc(c.contrato_id)}">${ic('file')} Abrir o contrato</a>`;
  const aviso = c.status === 'Com o cliente' ? `<div class="xnote">Com o cliente desde ${esc(fdh(c.cli_enviado_em))}${c.recomendada ? ` · recomendada: <b>${esc((c.propostas.find(p => p.id === c.recomendada) || {}).empreiteiro_nome || '')}</b>` : ''}. Ele vê o mapa no portal e aprova.</div>`
    : c.status === 'Aprovada pelo cliente' ? `<div class="xnote ok"><b>${esc(c.cli_decisao.nome)}</b> aprovou <b>${esc((c.propostas.find(p => p.id === cliP) || {}).empreiteiro_nome || '')}</b> em ${esc(c.cli_decisao.em)}${c.cli_decisao.obs ? ` · “${esc(c.cli_decisao.obs)}”` : ''}. Falta o OK da Size para fechar.</div>`
    : c.cli_ajuste && c.status === 'Em cotação' ? `<div class="xnote warn"><b>O cliente pediu ajuste:</b> ${esc(c.cli_ajuste)}</div>`
    : c.status === 'Aprovada' ? `<div class="xnote ok">Escolhida: <b>${esc((c.propostas.find(p => p.id === sizeP) || {}).empreiteiro_nome || '')}</b> · ${brl(c.size_decisao.total)} (OK de ${esc(c.size_decisao.nome)} em ${esc(c.size_decisao.em)}). Gere o contrato.</div>`
    : c.status === 'Em cotação' && !env.length ? `<div class="xnote">Esperando as propostas. Cada empreiteiro abre o link, põe o preço de cada item e envia; aqui aparece na hora.</div>` : '';
  const mapa = c.itens.length && P.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Item</th><th class="r">Qtd</th>${P.map(p => `<th class="r ${p.id === c.recomendada ? 'xrec' : ''}">${esc(p.empreiteiro_nome)}${p.id === c.recomendada ? '<br><span class="xmini" style="text-transform:none;letter-spacing:0">recomendada</span>' : ''}</th>`).join('')}</tr></thead><tbody>
      ${c.itens.map(i => `<tr><td>${esc(i.descricao)}<small>${i.tipo === 'indireto' ? 'indireto' : esc(i.grupo || '')}</small></td><td class="r">${nf(i.qtd)} ${esc(i.unidade)}</td>
        ${P.map(p => { const v = p.precos[i.id]; return `<td class="r ${p.id === c.recomendada ? 'xrec' : ''} ${v != null && v === minItem[i.id] && env.length > 1 ? 'min' : ''}">${v != null ? brl(v) + `<small>${brl(v * i.qtd)}</small>` : '<span class="xmini">—</span>'}</td>`; }).join('')}</tr>`).join('')}
      <tr class="xtot"><td>Total</td><td></td>${P.map(p => `<td class="r ${p.id === c.recomendada ? 'xrec' : ''} ${p.total === menor && env.length > 1 ? 'min' : ''}">${p.total && !p.falta ? brl(p.total) : p.status === 'Convidado' ? '<span class="xmini">aguardando</span>' : `<span class="xmini">falta ${p.falta}</span>`}</td>`).join('')}</tr>
      <tr><td class="xmini">Prazo · pagamento</td><td></td>${P.map(p => `<td class="r ${p.id === c.recomendada ? 'xrec' : ''}"><small>${esc(p.prazo_txt || '—')}</small><small>${esc(p.pagamento_txt || '')}</small></td>`).join('')}</tr>
    </tbody></table></div>` : `<div class="xs-b xmini">${c.itens.length ? 'Nenhum empreiteiro convidado ainda.' : 'Inclua os itens do pacote.'}</div>`;
  view(`<div class="xp">
    ${epCab(`<a href="#/ctc">Contratações</a> / ${esc(c.numero)}`, esc(c.titulo), `${cnSt(c.status)}<span>${esc([c.frente, c.prazo_txt && 'prazo ' + c.prazo_txt, c.prazo_resposta && 'responder até ' + fd(c.prazo_resposta)].filter(Boolean).join(' · '))}</span><span>paga: <b>${c.quem_paga === 'Cliente' ? 'cliente' : 'Size'}</b></span>`, prox)}
    ${cnFluxo(c)}
    ${aviso}
    ${epSec('Mapa das propostas', plural(env.length, 'recebida', 'recebidas'), g && cot ? `<a class="xlink" href="#/ctc/${enc(c.id)}/editar">${ic('pen')} Editar pacote</a>` : '', mapa)}
    <div class="xg2">
      ${epSec('Empreiteiros convidados', c.propostas.length, '', c.propostas.length ? `<ul class="xsig">${c.propostas.map(p => `<li class="${p.status === 'Escolhida' ? 'ok' : p.status === 'Desistiu' ? 'xrec' : ''}"><span class="o">${esc((p.empreiteiro_nome || '?')[0])}</span>
        <div><b>${esc(p.empreiteiro_nome)}</b><small>${peSt(p.status)} ${p.enviado_em ? '· enviou ' + esc(fdh(p.enviado_em)) : p.visto_em ? '· abriu o link ' + esc(fdh(p.visto_em)) : '· convidado ' + esc(fdh(p.convidado_em))}${p.origem === 'Size' ? ' · lançada pela Size' : ''}</small>
          ${p.doc_situacao && p.doc_situacao !== 'ok' ? `<small>documentação: ${epSit(p.doc_situacao)}</small>` : ''}</div>
        <div class="acts">${p.url ? `<button class="xlink" data-copia="${esc(p.id)}">${ic('copy')} Link</button>${p.telefone ? `<a class="xlink" target="_blank" rel="noopener" data-wa="${esc(p.id)}" href="#">WhatsApp</a>` : ''}` : ''}
          ${p.arquivo ? `<button class="xlink" data-arq="${esc(p.id)}">${ic('eye')} Anexo</button>` : ''}
          ${g && cot && p.status !== 'Desistiu' ? `<button class="xlink" data-lancar="${esc(p.id)}">${ic('pen')} Lançar</button><button class="xlink err" data-des="${esc(p.id)}">Desistiu</button>` : ''}</div></li>`).join('')}</ul>`
        : `<div class="xs-b xmini">Ninguém convidado.</div>`)}
      ${epSec('Escopo e histórico', '', '', `<div class="xs-b">${c.escopo ? `<p style="white-space:pre-wrap;margin-top:0">${esc(c.escopo)}</p>` : '<p class="xmini" style="margin-top:0">Sem escopo descrito.</p>'}
        ${c.historico.slice().reverse().slice(0, 12).map(h => `<div class="xmini" style="padding:6px 0;border-top:1px solid #EEF1F4"><b style="color:var(--txt)">${esc(h.acao)}</b>${h.nota ? ' · ' + esc(h.nota) : ''}<br>${esc(h.por)} · ${esc(fdh(h.q))}</div>`).join('')}</div>
        ${g && !['Contratada', 'Cancelada'].includes(c.status) ? `<div class="xs-f"><button class="xlink err" id="cnCanc">Cancelar contratação</button></div>` : ''}`)}
    </div></div>`);
  const msgWa = p => `Olá, ${p.empreiteiro_nome}! A Size Engenharia convida para enviar proposta de *${c.titulo}* (obra ${c.obra.nome}). Abra o link, coloque o preço de cada item e envie:\n${p.url}`;
  $$('[data-copia]').forEach(b => { b.onclick = async () => { const p = c.propostas.find(x => x.id === b.dataset.copia); try { await navigator.clipboard.writeText(msgWa(p)); toast('Mensagem com o link copiada. Cole no WhatsApp ou e-mail.'); } catch (e) { prompt('Copie:', msgWa(p)); } }; });
  $$('[data-wa]').forEach(a => { const p = c.propostas.find(x => x.id === a.dataset.wa); a.href = wa(p.telefone, msgWa(p)); });
  $$('[data-arq]').forEach(b => { b.onclick = () => epVerDoc('ctc_prop_arquivo', { id: c.id, proposta: b.dataset.arq }); });
  $$('[data-lancar]').forEach(b => { b.onclick = () => cnLancar(c, c.propostas.find(x => x.id === b.dataset.lancar)); });
  $$('[data-des]').forEach(b => { b.onclick = () => modal('Empreiteiro desistiu', '<label>Motivo<input name="m" required minlength="3" placeholder="Ex: sem equipe disponível"></label>', { ok: 'Registrar', onOk: async f => { toast((await api('ctc_desistir', { id: c.id, proposta: b.dataset.des, motivo: f.m.value })).msg); rotear(); } }); });
  const lig = (i, fn) => { if ($('#' + i)) $('#' + i).onclick = fn; };
  lig('cnConv', () => cnConvidar(c));
  lig('cnCli', () => modal('Enviar ao cliente', `<p class="xmini">O cliente vê o mapa das propostas completas no portal e aprova uma. Depois a Size dá o OK final.</p>
    <label>Proposta recomendada pela Size<select name="rec"><option value="">Sem recomendação</option>${env.map(p => `<option value="${esc(p.id)}" ${p.total === menor ? 'selected' : ''}>${esc(p.empreiteiro_nome)} · ${brl(p.total)}</option>`).join('')}</select></label>
    <label>Recado para o cliente<textarea name="nota" rows="3" placeholder="Ex: Recomendo a Hidro: menor preço e já trabalhou conosco."></textarea></label>`, { ok: 'Enviar ao cliente', onOk: async f => { toast((await api('ctc_enviar_cliente', { id: c.id, recomendada: f.rec.value, nota: f.nota.value })).msg); rotear(); } }));
  lig('cnRecolher', () => modal('Recolher do cliente', '<label>Motivo<input name="m"></label>', { ok: 'Recolher', onOk: async f => { toast((await api('ctc_recolher', { id: c.id, motivo: f.m.value })).msg); rotear(); } }));
  lig('cnAprov', () => {
    if (c.status === 'Aprovada pelo cliente') return modal('OK da Size', `<p>Fechar a concorrência com <b>${esc((c.propostas.find(p => p.id === cliP) || {}).empreiteiro_nome)}</b>, aprovada pelo cliente?</p><p class="xmini">As outras ficam como “não escolhida” e o empreiteiro vê o resultado no link.</p>`, { ok: 'Dar o OK', onOk: async () => { toast((await api('ctc_aprovar', { id: c.id })).msg); rotear(); } });
    modal('Aprovar proposta', `<div class="xpick">${env.map(p => `<label><input type="radio" name="p" value="${esc(p.id)}" ${p.total === menor ? 'checked' : ''}><span><b>${esc(p.empreiteiro_nome)}</b><small>${esc(p.prazo_txt)}${p.pagamento_txt ? ' · ' + esc(p.pagamento_txt) : ''}</small></span><b>${brl(p.total)}</b></label>`).join('')}</div>`,
      { ok: 'Aprovar e fechar', onOk: async f => { const v = (f.querySelector('input[name=p]:checked') || {}).value; if (!v) throw new Error('Escolha a proposta.'); toast((await api('ctc_aprovar', { id: c.id, proposta: v })).msg); rotear(); } });
  });
  lig('cnGerar', async () => { if (!confirm('Gerar o rascunho do contrato com os itens e preços da proposta escolhida?')) return; try { const r = await api('ctc_gerar_contrato', { id: c.id }); toast(r.msg); location.hash = '#/ctr/' + enc(r.contrato); } catch (e) { toast(e.message, 1); } });
  lig('cnCanc', () => modal('Cancelar contratação', '<label>Motivo<textarea name="m" rows="2" required minlength="5"></textarea></label>', { ok: 'Cancelar contratação', onOk: async f => { toast((await api('ctc_cancelar', { id: c.id, motivo: f.m.value })).msg); rotear(); } }));
  if (/convidar=1/.test(qs || '') && g && c.status === 'Rascunho') { history.replaceState(null, '', '#/ctc/' + enc(c.id)); cnConvidar(c); }
}
/* convidar: escolher vários do cadastro único (com a situação dos documentos), e-mail automático e links para WhatsApp */
async function cnConvidar(c) {
  modal('Convidar empreiteiros', '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
  try {
    const r = await api('emp_escolha'), ja = new Set(c.propostas.filter(p => p.status !== 'Desistiu').map(p => p.empreiteiro));
    const L = r.empreiteiros.filter(e => !ja.has(e.codigo));
    if (!L.length) { $('#modal .mcorpo').innerHTML = `<p>${r.empreiteiros.length ? 'Todos os empreiteiros do cadastro já foram convidados.' : 'Nenhum empreiteiro no cadastro único.'}</p>${empNivel() ? '<a class="btn" href="#/emp">Abrir o cadastro de empreiteiros</a>' : ''}`; return; }
    modal('Convidar empreiteiros', `<label class="xbusca" style="max-width:none;margin-bottom:10px">${ic('search')}<input id="cnB2" placeholder="Buscar por nome ou serviço"></label>
      <div class="xpick" id="cnPk">${L.map(e => `<label data-t="${esc(norm(e.nome + ' ' + e.especialidades))}"><input type="checkbox" value="${esc(e.codigo)}"><span><b>${esc(e.nome)}</b><small>${esc([e.especialidades, e.email || 'sem e-mail', e.telefone].filter(Boolean).join(' · '))}</small></span>${epSit(e.situacao)}</label>`).join('')}</div>
      <label class="ck" style="margin-top:12px"><input type="checkbox" name="email" checked> Mandar o convite por e-mail para quem tem e-mail</label>
      <p class="xmini">Depois você também pode copiar o link de cada um para mandar pelo WhatsApp. Documentação vencida não impede o convite: só fica sinalizada.</p>`,
    { ok: 'Convidar', larga: true, onOk: async f => {
      const empreiteiros = $$('#cnPk input:checked').map(x => x.value);
      if (!empreiteiros.length) throw new Error('Marque pelo menos um empreiteiro.');
      const res = await api('ctc_convidar', { id: c.id, empreiteiros, email: f.email.checked });
      setTimeout(() => cnLinks(c, res), 50);
    } });
    $('#cnB2').oninput = e => { const b = norm(e.target.value); $$('#cnPk label').forEach(l => { l.hidden = b && !l.dataset.t.includes(b); }); };
  } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}
function cnLinks(c, res) {
  const txt = l => `Olá, ${l.nome}! A Size Engenharia convida para enviar proposta de *${c.titulo}* (obra ${c.obra.nome}). Abra o link, coloque o preço de cada item e envie:\n${l.url}`;
  modal('Convites enviados', `<div class="xnote ok" style="margin-bottom:10px">${esc(res.msg || '')}</div>
    <div class="xpick">${res.links.map((l, i) => `<label style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(l.nome)}</b><small>${l.enviado_email ? 'e-mail enviado para ' + esc(l.email) : l.email ? 'e-mail não enviado' : 'sem e-mail: mande pelo WhatsApp'}</small></span>
      <span class="acts" style="display:flex;gap:8px">${l.telefone ? `<a class="btn peq" target="_blank" rel="noopener" href="${wa(l.telefone, txt(l))}">WhatsApp</a>` : ''}<button type="button" class="btn sec peq" data-cp="${i}">${ic('copy')} Copiar</button></span></label>`).join('')}</div>
    <p class="xmini">O link vale por 60 dias e só mostra esta contratação.</p>`, { semRodape: true });
  $$('[data-cp]').forEach(b => { b.onclick = async e => { e.preventDefault(); const t = txt(res.links[+b.dataset.cp]); try { await navigator.clipboard.writeText(t); toast('Copiado.'); } catch (x) { prompt('Copie:', t); } }; });
  $('#modal .fechar').addEventListener('click', () => rotear());
}
/* a Size lança a proposta que recebeu por fora (PDF, papel, WhatsApp) */
function cnLancar(c, p) {
  modal('Lançar proposta · ' + esc(p.empreiteiro_nome), `<div class="xt-w"><table class="xt"><thead><tr><th>Item</th><th class="r">Qtd</th><th class="r">Preço unitário</th></tr></thead><tbody>
    ${c.itens.map(i => `<tr><td>${esc(i.descricao)}</td><td class="r">${nf(i.qtd)} ${esc(i.unidade)}</td><td class="r"><input data-i="${esc(i.id)}" inputmode="decimal" value="${p.precos[i.id] != null ? nf(p.precos[i.id]) : ''}"></td></tr>`).join('')}</tbody></table></div>
    <div class="g2"><label>Prazo de execução<input name="prazo" value="${esc(p.prazo_txt)}" required></label><label>Pagamento<input name="pag" value="${esc(p.pagamento_txt)}"></label></div>
    <label>Observações<input name="obs" value="${esc(p.obs)}"></label>${campoArquivo('arq', 'Proposta original (opcional)')}`,
  { ok: 'Salvar proposta', larga: true, onOk: async f => {
    const precos = {}; $$('#modal [data-i]').forEach(x => { if (x.value.trim()) precos[x.dataset.i] = num(x.value); });
    toast((await api('ctc_lancar', { id: c.id, proposta: p.id, precos, prazo_txt: f.prazo.value, pagamento_txt: f.pag.value, obs: f.obs.value, arquivo: await lerArquivo(f.arq) })).msg || 'Proposta lançada.');
    rotear();
  } });
}

/* =====================================================================
 * ASSINATURA ELETRÔNICA (Size)
 * ===================================================================== */
const SG_ST = { 'Aguardando': 'warn', 'Assinado': 'ok', 'Recusado': 'err', 'Cancelado': '' };
const sgSt = s => `<span class="xst ${SG_ST[s] || ''}">${esc(s)}</span>`;
const sgCpf = v => { const d = String(v || '').replace(/\D/g, ''); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false; let s = 0, r; for (let i = 0; i < 9; i++) s += +d[i] * (10 - i); r = s * 10 % 11 % 10; if (r !== +d[9]) return false; s = 0; for (let i = 0; i < 10; i++) s += +d[i] * (11 - i); r = s * 10 % 11 % 10; return r === +d[10]; };
function sgPartesHtml(a, minha) {
  return `<ul class="xsig">${a.partes.sort((x, y) => x.ordem - y.ordem).map(p => `<li class="${p.status === 'assinado' ? 'ok' : p.status === 'recusado' ? 'xrec' : p.vez ? 'vez' : ''}"><span class="o">${p.status === 'assinado' ? '✓' : p.ordem}</span>
    <div><b>${esc(p.papel)}</b> · ${esc(p.status === 'assinado' && p.assinou_nome ? p.assinou_nome : p.nome)}<small>${p.status === 'assinado' ? 'assinou em ' + esc(p.assinado_em) + (p.assinou_doc ? ' · ' + esc(p.assinou_doc) : '') : p.status === 'recusado' ? 'recusou: ' + esc(p.recusa) : p.vez ? 'é a vez · ' + (p.canal === 'portal' ? 'pelo portal do cliente' : p.canal === 'app' ? 'no app da Size' : 'pelo link') : 'aguardando a vez'}</small></div>
    <div class="acts">${minha && minha === p.id ? `<button class="btn peq" data-assinar="${esc(p.id)}">${ic('pen')} Assinar</button>` : ''}${p.vez && p.canal === 'link' && a.pode_gerir ? `<button class="xlink" data-sglink="${esc(p.id)}">${ic('copy')} Link</button>` : ''}</div></li>`).join('')}</ul>`;
}
/* caixa de assinatura usada no contrato, na medição e no contrato com o cliente */
async function sgCaixa(el, { tipo, ref, titulo: tit, partes, pdf, bloqueio, soExistente }) {
  if (!el) return;
  el.innerHTML = '<div class="xmini">Carregando a assinatura eletrônica…</div>';
  let a;
  try { a = (await api('ass_detalhe', { tipo, ref })).assinatura; } catch (e) { el.innerHTML = ''; return; }
  if (!a && soExistente) { el.innerHTML = ''; return; }
  if (!a || a.status === 'Recusado') {
    el.innerHTML = `<div class="xs" style="margin-top:12px"><div class="xs-h"><h2>Assinatura eletrônica</h2>${a ? sgSt(a.status) : ''}</div><div class="xs-b">
      ${a ? `<div class="xnote err" style="margin-bottom:10px">Recusado: ${esc(a.motivo)}. Ajuste o documento e mande de novo.</div>` : ''}
      <p class="xmini" style="margin-top:0">Todos assinam dentro do sistema, na ordem: cliente pelo portal, empreiteiro pelo link, Size no app. Fica registrado nome, CPF, data, hora e a impressão digital do PDF, com página de verificação.</p>
      ${bloqueio ? `<div class="xnote warn">${esc(bloqueio)}</div>` : `<button class="btn" id="sgEnviar">${ic('pen')} Enviar para assinatura</button>`}</div></div>`;
    if ($('#sgEnviar', el)) $('#sgEnviar', el).onclick = () => sgEnviar({ tipo, ref, titulo: tit, partes, pdf });
    return;
  }
  el.innerHTML = `<div class="xs" style="margin-top:12px"><div class="xs-h"><h2>Assinatura eletrônica</h2>${sgSt(a.status)}<div class="xs-a"><a class="xlink" href="#/ass/${enc(a.id)}">Abrir</a></div></div>${sgPartesHtml(a, a.minha_vez)}
    <div class="xs-f">Código <span class="xcod">${esc(a.codigo)}</span> · <a class="xlink" target="_blank" rel="noopener" href="${esc(a.verificar_url)}">página de verificação</a></div></div>`;
  sgLigar(el, a);
}
function sgLigar(el, a) {
  $$('[data-assinar]', el).forEach(b => { b.onclick = () => sgAssinar(a, b.dataset.assinar); });
  $$('[data-sglink]', el).forEach(b => { b.onclick = async () => {
    try { const r = await api('ass_link', { id: a.id, parte: b.dataset.sglink }), t = `Olá, ${r.nome}! A Size Engenharia enviou um documento para você assinar: *${r.titulo}*. Leia e assine por este link:\n${r.url}`;
      modal('Link para assinar', `<p>${esc(r.nome)}</p><div class="acoes">${r.telefone ? `<a class="btn" target="_blank" rel="noopener" href="${wa(r.telefone, t)}">WhatsApp</a>` : ''}<button type="button" class="btn sec" id="sgCp">${ic('copy')} Copiar mensagem</button></div><p class="xmini">O link vale 30 dias e só permite assinar este documento, na vez desta pessoa.</p>`, { semRodape: true });
      $('#sgCp').onclick = async () => { try { await navigator.clipboard.writeText(t); toast('Copiado.'); } catch (x) { prompt('Copie:', t); } };
    } catch (e) { toast(e.message, 1); } }; });
}
function sgEnviar({ tipo, ref, titulo: tit, partes, pdf }) {
  let L = (partes || []).map((p, i) => ({ ordem: i + 1, ...p }));
  const tipos = [['cliente', 'Cliente (portal)'], ['empreiteiro', 'Empreiteiro (link)'], ['outro', 'Outra pessoa (link)'], ['size', 'Size (app)']];
  const linha = (p, k) => `<div class="xit" style="grid-template-columns:50px minmax(0,1fr) minmax(0,1.4fr) 150px 36px">
    <input data-k="${k}" data-c="ordem" inputmode="numeric" value="${p.ordem}" title="Ordem" style="text-align:center">
    <input data-k="${k}" data-c="papel" value="${esc(p.papel || '')}" placeholder="Papel (Contratante…)">
    <div><input data-k="${k}" data-c="nome" value="${esc(p.nome || '')}" placeholder="Nome / empresa"><input data-k="${k}" data-c="email" value="${esc(p.email || '')}" placeholder="E-mail (opcional)" style="margin-top:4px"></div>
    <select data-k="${k}" data-c="tipo">${tipos.map(([v, t]) => `<option value="${v}" ${p.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <button type="button" class="icbtn" data-dl="${k}">${ic('x')}</button></div>`;
  modal('Enviar para assinatura eletrônica', `<p class="xmini" style="margin-top:0"><b>${esc(tit)}</b><br>Quem assina e em que ordem (mesmo número = podem assinar ao mesmo tempo). Quem é de fora recebe o link por e-mail e você também pode mandar pelo WhatsApp.</p>
    <div class="xitens" id="sgL"></div><button type="button" class="xlink" id="sgMais" style="margin-top:8px">${ic('plus')} Incluir pessoa</button>
    <div class="xnote" style="margin-top:12px">O PDF é congelado ao enviar: qualquer mudança depois exige cancelar e mandar de novo.</div>`,
  { ok: 'Enviar para assinatura', larga: true, onOk: async () => {
    const corpo = { tipo, ref, titulo: tit, partes: L };
    if (pdf) { toast('Preparando o PDF…'); corpo.pdf = { nome: 'documento.pdf', b64: await paraB64(await pdf()) }; }
    const r = await api('ass_criar', corpo);
    toast(r.msg);
    rotear();
    if (r.links && r.links.length) setTimeout(() => toast('Copie o link de quem assina por fora na caixa de assinatura.'), 1500);
  } });
  const des = () => {
    $('#sgL').innerHTML = L.map(linha).join('');
    $$('#sgL [data-c]').forEach(i => { i.onchange = () => { L[+i.dataset.k][i.dataset.c] = i.dataset.c === 'ordem' ? +i.value || 1 : i.value; }; });
    $$('#sgL [data-dl]').forEach(b => { b.onclick = () => { L.splice(+b.dataset.dl, 1); des(); }; });
  };
  des();
  $('#sgMais').onclick = () => { L.push({ ordem: L.length + 1, papel: 'Testemunha', tipo: 'outro', nome: '' }); des(); };
}
async function sgAssinar(a, parte) {
  modal('Assinar · ' + esc(a.titulo), '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
  try {
    const doc = await api('ass_doc', { id: a.id }), u = URL.createObjectURL(new Blob([Uint8Array.from(atob(doc.b64), c => c.charCodeAt(0))], { type: 'application/pdf' }));
    const p = a.partes.find(x => x.id === parte);
    modal('Assinar · ' + esc(a.titulo), `<iframe class="xpdf" src="${u}" style="height:46vh"></iframe><p class="xmini"><a href="${u}" target="_blank" rel="noopener">Abrir o PDF em tela cheia</a> · impressão digital <span class="xhash">${esc(a.hash.slice(0, 16))}…</span></p>
      <div class="g2"><label>Seu nome completo<input name="nome" required value="${esc(S.sess.usuario.nome || '')}"></label><label>CPF<input name="doc" required inputmode="numeric" value="${esc(p?.doc || '')}"></label></div>
      <label class="ck"><input type="checkbox" name="ok" required> ${esc(a.aceite)}</label>`,
    { ok: 'Assinar', larga: true, onOk: async f => {
      if (!sgCpf(f.doc.value)) throw new Error('CPF inválido.');
      const r = await api('ass_assinar', { id: a.id, parte, nome: f.nome.value, doc: f.doc.value, concordo: f.ok.checked, hash: doc.hash, ua: navigator.userAgent });
      toast(r.msg);
      if (r.concluido) { try { await sgFinal(a.id); } catch (x) { toast('Assinado. O PDF final com a página de assinaturas será montado ao abrir o documento: ' + x.message, 1); } }
      rotear();
    } });
  } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}
/* PDF final: documento original + página de assinaturas (pdf-lib), guardado no Drive como documento oficial */
async function sgFinal(id) {
  const [{ assinatura: a }, doc] = await Promise.all([api('ass_detalhe', { id }), api('ass_doc', { id })]);
  if (a.final) return;
  if (!window.PDFLib) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js');
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const pdf = await PDFDocument.load(Uint8Array.from(atob(doc.b64), c => c.charCodeAt(0)), { ignoreEncryption: true });
  const reg = await pdf.embedFont(StandardFonts.Helvetica), neg = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = s => String(s == null ? '' : s).replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[•·]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
  const navy = rgb(14 / 255, 42 / 255, 107 / 255), cinza = rgb(0.42, 0.45, 0.5), preto = rgb(0.1, 0.12, 0.16);
  let pg = pdf.addPage([595.28, 841.89]), y = 790;
  const linha = (t, o = {}) => {
    const f = o.b ? neg : reg, s = o.s || 10, max = 515 - (o.x || 0);
    const palavras = W(t).split(' '); let l = '';
    const out = [];
    palavras.forEach(w => { const tt = l ? l + ' ' + w : w; if (f.widthOfTextAtSize(tt, s) > max) { out.push(l); l = w; } else l = tt; });
    if (l) out.push(l);
    out.forEach(x => { if (y < 60) { pg = pdf.addPage([595.28, 841.89]); y = 790; } pg.drawText(x, { x: 40 + (o.x || 0), y, size: s, font: f, color: o.c || preto }); y -= s * 1.45; });
  };
  pg.drawRectangle({ x: 0, y: 812, width: 595.28, height: 30, color: navy });
  pg.drawText(W('Página de assinaturas eletrônicas'), { x: 40, y: 822, size: 11, font: neg, color: rgb(1, 1, 1) });
  y = 785;
  linha(a.titulo, { b: true, s: 13, c: navy });
  linha(`${a.tipo_txt} · obra ${a.obra_nome}`, { c: cinza });
  y -= 6;
  linha(`Código de verificação: ${a.codigo}`, { b: true });
  linha(`Confira em: ${a.verificar_url}`, { s: 9, c: cinza });
  linha(`Impressão digital (SHA-256) do documento original: ${a.hash}`, { s: 8, c: cinza });
  y -= 10;
  a.partes.sort((x, z) => x.ordem - z.ordem).forEach(p => {
    pg.drawLine({ start: { x: 40, y: y + 8 }, end: { x: 555, y: y + 8 }, thickness: 0.5, color: rgb(0.85, 0.87, 0.9) });
    y -= 6;
    linha(`${p.papel}: ${p.assinou_nome || p.nome}`, { b: true });
    linha(`${p.assinou_doc ? 'CPF/CNPJ ' + p.assinou_doc + ' · ' : ''}assinou em ${p.assinado_em} · ${p.canal === 'portal' ? 'portal do cliente (login)' : p.canal === 'app' ? 'sistema Size (usuário ' + (p.por || '').replace(/^app: /, '') + ')' : 'link individual enviado à pessoa'}`, { s: 9, c: cinza });
    y -= 4;
  });
  y -= 10;
  linha('As partes concordaram em assinar este documento por meio eletrônico, nos termos do art. 10, § 2º, da MP 2.200-2/2001 e da Lei 14.063/2020. Cada assinatura registra nome, CPF/CNPJ, data e hora, o meio de acesso e a impressão digital do documento assinado; qualquer alteração no documento original muda a impressão digital.', { s: 8.5, c: cinza });
  const bytes = await pdf.save();
  let bin = ''; const u8 = new Uint8Array(bytes); for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  await api('ass_final', { id, pdf: { nome: 'assinado.pdf', b64: btoa(bin) } });
}

/* lista e detalhe das assinaturas da obra */
async function vAss() {
  titulo('Assinaturas');
  const L = (await api('ass_listar')).assinaturas;
  view(`<div class="xp">${epCab(`${esc(S.dados.obra.nome)} · Medições`, 'Assinaturas eletrônicas', `<span>${plural(L.filter(a => a.status === 'Aguardando').length, 'aguardando', 'aguardando')}</span><span>contratos, contratos com o cliente e medições</span>`)}
    ${epSec('Documentos', L.length, '', L.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Documento</th><th>Situação</th><th>Assinaturas</th><th>Enviado</th></tr></thead><tbody>
      ${L.map(a => `<tr class="xl" data-h="#/ass/${enc(a.id)}"><td><b>${esc(a.titulo)}</b><small>${esc(a.tipo_txt)} · <span class="xcod">${esc(a.codigo)}</span></small></td><td>${sgSt(a.status)}</td>
        <td>${a.partes.filter(p => p.status === 'assinado').length} de ${a.partes.length}<small>${esc((a.partes.find(p => p.vez) || {}).papel ? 'vez de ' + a.partes.find(p => p.vez).papel : '')}</small></td><td>${esc(fdh(a.criado_em))}<small>${esc(a.criado_por)}</small></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="xs-b">${epVazio('Nenhum documento enviado para assinatura.', '<br>Mande pelo contrato do empreiteiro, pela medição aprovada ou pelo contrato com o cliente.')}</div>`)}</div>`);
  $$('[data-h]').forEach(r => { r.onclick = () => { location.hash = r.dataset.h; }; });
}
async function vAssDet(id) {
  const a = (await api('ass_detalhe', { id })).assinatura;
  titulo(a.titulo);
  if (a.status === 'Assinado' && !a.final && a.pode_gerir) { try { await sgFinal(a.id); a.final = true; } catch (e) { /* tenta de novo na próxima vez */ } }
  const orig = { contrato_emp: '#/ctr/', medicao: '#/med/', contrato_cli: '' }[a.tipo];
  view(`<div class="xp">${epCab(`<a href="#/ass">Assinaturas</a> / <span class="xcod">${esc(a.codigo)}</span>`, esc(a.titulo), `${sgSt(a.status)}<span>${esc(a.tipo_txt)}</span><span>enviado em ${esc(fdh(a.criado_em))} por ${esc(a.criado_por)}</span>${a.concluido_em ? `<span>concluído em ${esc(fdh(a.concluido_em))}</span>` : ''}`,
      `<button class="btn sec" id="sgPdf">${ic('eye')} ${a.final ? 'PDF assinado' : 'Ver documento'}</button>${orig ? `<a class="btn sec" href="${orig}${enc(a.ref)}">Abrir origem</a>` : ''}`)}
    <div class="xg3">${epSec('Quem assina', `${a.partes.filter(p => p.status === 'assinado').length} de ${a.partes.length}`, '', sgPartesHtml(a, a.minha_vez))}
    ${epSec('Verificação', '', '', `<div class="xs-b"><dl class="xkv" style="grid-template-columns:110px 1fr"><dt>Código</dt><dd><span class="xcod">${esc(a.codigo)}</span></dd><dt>Original</dt><dd class="xhash">${esc(a.hash)}</dd>${a.final_hash ? `<dt>Assinado</dt><dd class="xhash">${esc(a.final_hash)}</dd>` : ''}</dl>
      <p><a class="xlink" target="_blank" rel="noopener" href="${esc(a.verificar_url)}">${ic('shield')} Página pública de verificação</a></p></div>
      ${a.pode_gerir && a.status === 'Aguardando' ? `<div class="xs-f"><button class="xlink err" id="sgCanc">Cancelar envio</button></div>` : ''}`)}</div>
    ${epSec('Histórico', a.historico.length, '', a.historico.slice().reverse().map(h => `<div class="xs-b xmini" style="padding:8px 16px;border-bottom:1px solid #EEF1F4"><b style="color:var(--txt)">${esc(h.acao)}</b>${h.nota ? ' · ' + esc(h.nota) : ''} — ${esc(h.por)} · ${esc(fdh(h.q))}</div>`).join(''))}</div>`);
  sgLigar($('#view'), a);
  $('#sgPdf').onclick = () => epVerDoc('ass_doc', { id: a.id, final: a.final });
  if ($('#sgCanc')) $('#sgCanc').onclick = () => modal('Cancelar envio', '<label>Motivo<textarea name="m" rows="2" required minlength="5"></textarea></label>', { ok: 'Cancelar envio', onOk: async f => { toast((await api('ass_cancelar', { id: a.id, motivo: f.m.value })).msg); rotear(); } });
}

ROTAS.push([/^#\/ctc$/, vCtc], [/^#\/ctc\/nova$/, () => vCtcForm()], [/^#\/ctc\/([^/?]+)\/editar$/, vCtcForm], [/^#\/ctc\/([^/?]+)(?:\?(.*))?$/, vCtcDet],
  [/^#\/ass$/, vAss], [/^#\/ass\/([^/?]+)$/, vAssDet]);
