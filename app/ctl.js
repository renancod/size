/* =====================================================================
 * CONTROLE DA OBRA · só quantidades: total de cada serviço, o que está feito, o que está em aberto e o que tem que refazer.
 * Serve para a obra que entra no sistema já em andamento: sobe o total, marca o feito e deixa em aberto o que falta.
 * Contratado e medido vêm dos contratos e medições ligados ao serviço. Usa orc.js (orPn) e emp.js (epCab, epSec, epVazio).
 * ===================================================================== */
const CTL = { d: null, filtro: 'todos', sel: new Set() };
const ctlPode = () => can(['orc_ver', 'orc_gerir', 'exec_planejar']);
const ctlQ = (n, u) => nf(n) + (u ? ' ' + esc(u) : '');
const ctlBar = i => `<div class="ctl-bar" role="img" aria-label="${pct(i.pct)} feito"><i class="f" style="width:${i.qtd ? Math.min(100, i.feito / i.qtd * 100) : 0}%"></i><i class="r" style="width:${i.qtd ? Math.min(100, i.refazer / i.qtd * 100) : 0}%"></i></div>`;
const ctlSit = t => t.refazer > 0 ? '<span class="xst err">Refazer</span>' : t.aberto <= 0.0001 ? '<span class="xst ok">Feito</span>' : t.feito > 0 ? '<span class="xst warn">Feito em parte</span>' : '<span class="xst">Em aberto</span>';
const ctlItem = id => CTL.d.frentes.flatMap(f => f.itens).find(i => i.id === id);
const ctlCusto = c => c === 'contratar' ? 'contratar para refazer' : 'sem custo, por conta de quem executou';

async function vCtl() {
  titulo('Controle da obra');
  if (!ctlPode()) return orSemAcesso();
  const D = CTL.d = await api('ctl_dados'), R = D.resumo, fr = D.frentes;
  const ref = fr.flatMap(f => f.itens).flatMap(i => i.trechos.filter(t => t.refazer > 0).map(t => ({ i, t })));
  view(`<div class="xp">
    ${epCab(esc(D.obra.nome), 'Controle da obra', '<span>só quantidades, sem valores</span>', D.gere ? `<a class="btn sec" href="#/obra/orcamento">${ic('edit')} Totais dos serviços</a>` : '')}
    ${!R.servicos ? epVazio('Comece pelo total de cada serviço.', `Cadastre o que a obra tem no total (ex: 2.500 m de rede). Depois marque aqui o que já está feito.${D.gere ? '<br><br><a class="btn" href="#/obra/orcamento">Cadastrar os totais</a>' : ''}`) : `
    <div class="xm">
      <div><small>Serviços</small><b>${R.servicos}</b><span>em ${plural(fr.length, 'frente', 'frentes')}</span></div>
      <div><small>Concluídos</small><b class="ok">${R.concluidos}</b><span>nada em aberto nem para refazer</span></div>
      <div><small>Em aberto</small><b class="${R.abertos ? 'warn' : ''}">${R.abertos}</b><span>${R.abertos === 1 ? 'serviço com algo a fazer' : 'serviços com algo a fazer'}</span></div>
      <div><small>Para refazer</small><b class="${R.refazer ? 'err' : ''}">${R.refazer}</b><span>${R.refazer === 1 ? 'ponto' : 'pontos'}</span></div>
    </div>
    ${epSec('Serviços', R.servicos, '', `<div class="xt-w"><table class="xt xcard ctl"><thead><tr><th>Serviço</th><th class="r">Total</th><th class="r">Feito</th><th class="r">Em aberto</th><th class="r">Refazer</th><th class="r">Falta contratar</th><th class="r">Contratado</th><th class="r">Medido</th></tr></thead><tbody>
      ${fr.map(f => `<tr class="xg"><td colspan="8">${esc(f.nome)}</td></tr>${f.itens.map(i => `<tr class="xl" data-i="${esc(i.id)}"><td><a class="xlink" href="#/obra/controle/${enc(i.id)}">${esc(i.servico)}</a>${ctlBar(i)}<small>${pct(i.pct)} feito${i.dividido ? ' · ' + plural(i.trechos.length, 'trecho', 'trechos') : ''}</small></td>
        <td class="r" data-l="Total">${ctlQ(i.qtd, i.unidade)}</td><td class="r" data-l="Feito">${nf(i.feito)}</td><td class="r" data-l="Em aberto">${i.aberto ? `<b>${nf(i.aberto)}</b>` : '—'}</td><td class="r" data-l="Refazer">${i.refazer ? `<b class="atrasado">${nf(i.refazer)}</b>` : '—'}</td>
        <td class="r" data-l="Falta contratar">${i.a_contratar ? nf(i.a_contratar) : '—'}</td><td class="r" data-l="Contratado">${i.contratado ? nf(i.contratado) : '—'}</td><td class="r" data-l="Medido">${i.contratado ? `${nf(i.medido)}<small>saldo ${nf(i.saldo_contrato)}</small>` : '—'}</td></tr>`).join('')}`).join('')}
      </tbody></table></div><div class="xs-f ctl-leg"><span class="xst ok">Feito</span><span class="xst err">Refazer</span><span class="xst">Em aberto</span></div>`)}
    ${epSec('O que tem que refazer', ref.length || '', '', ref.length ? `<div class="xt-w"><table class="xt"><tbody>${ref.map(({ i, t }) => `<tr class="xl" data-i="${esc(i.id)}" data-t="${esc(t.id)}"><td><b>${esc(t.nome)}</b><small>${esc(i.servico)}</small></td><td>${esc(t.motivo)}<small>${ctlCusto(t.custo)}${t.foto ? ' · com foto' : ''}</small></td><td class="r"><b class="atrasado">${ctlQ(t.refazer, i.unidade)}</b><small>desde ${fd(t.refazer_em)}</small></td></tr>`).join('')}</tbody></table></div>` : '<div class="xs-b xmini">Nada para refazer.</div>')}`}</div>`);
  $$('[data-i]').forEach(r => { r.onclick = e => { if (e.target.closest('a')) return; if (r.dataset.t) mCtlTrecho(ctlItem(r.dataset.i), r.dataset.t, vCtl); else location.hash = '#/obra/controle/' + enc(r.dataset.i); }; });
}

/* ---------- um serviço: trechos e marcação ---------- */
async function vCtlItem(id) {
  if (!ctlPode()) return orSemAcesso();
  if (CTL.aberto !== id) { CTL.aberto = id; CTL.filtro = 'todos'; CTL.sel.clear(); }
  CTL.d = await api('ctl_dados');
  const D = CTL.d, i = ctlItem(id);
  if (!i) { location.hash = '#/obra/controle'; return; }
  titulo(i.servico);
  const volta = () => vCtlItem(id), L = i.trechos, M = D.marca && !obraInativa();
  [...CTL.sel].forEach(x => { if (!L.some(t => t.id === x)) CTL.sel.delete(x); });
  const GR = { todos: () => true, aberto: t => t.aberto > 0.0001, refazer: t => t.refazer > 0, feito: t => t.aberto <= 0.0001 && !t.refazer };
  if (!L.some(GR[CTL.filtro])) CTL.filtro = 'todos';
  const fil = [['todos', 'Todos'], ['aberto', 'Em aberto'], ['refazer', 'Refazer'], ['feito', 'Feitos']];
  view(`<div class="xp"><a class="linkbtn" href="#/obra/controle">${ic('back')} Controle da obra</a>
    ${epCab(esc(i.frente_nome), esc(i.servico), `<span>total ${ctlQ(i.qtd, i.unidade)}</span>`, `${D.gere && !obraInativa() ? `<button class="btn sec" id="ctDiv">${ic('plus')} ${i.dividido ? 'Mais trechos' : 'Dividir em trechos'}</button>` : ''}${M && i.aberto > 0.0001 ? `<button class="btn ${i.feito ? 'sec' : ''}" id="ctTudo">${ic('check')} ${i.feito ? 'Marcar o resto como feito' : 'Marcar tudo como feito'}</button>` : ''}`)}
    <div class="xs"><div class="xs-b">${ctlBar(i).replace('ctl-bar', 'ctl-bar grande')}</div></div>
    <div class="xm">
      <div><small>Feito</small><b class="ok">${ctlQ(i.feito, i.unidade)}</b><span>${pct(i.pct)} do total</span></div>
      <div><small>Em aberto</small><b class="${i.aberto ? 'warn' : ''}">${ctlQ(i.aberto, i.unidade)}</b><span>ainda não executado</span></div>
      <div><small>Refazer</small><b class="${i.refazer ? 'err' : ''}">${ctlQ(i.refazer, i.unidade)}</b><span>saiu do feito</span></div>
      <div><small>Falta contratar</small><b>${ctlQ(i.a_contratar, i.unidade)}</b><span>${i.contratado ? ctlQ(i.contratado, i.unidade) + ' já contratado' : 'nada contratado ainda'}</span></div>
      ${i.contratado ? `<div><small>Saldo a medir</small><b>${ctlQ(i.saldo_contrato, i.unidade)}</b><span>${ctlQ(i.medido, i.unidade)} já medido</span></div>` : ''}
    </div>
    ${i.sem_trecho > 0.01 ? `<div class="xnote warn">Os trechos somam ${ctlQ(i.qtd - i.sem_trecho, i.unidade)}: faltam <b>${ctlQ(i.sem_trecho, i.unidade)}</b> para fechar o total. Essa diferença conta como em aberto.</div>` : ''}
    ${i.sem_trecho < -0.01 || i.acima ? '<div class="xnote err">O que foi marcado passa do total do serviço. Confira o total no orçamento da obra.</div>' : ''}
    ${i.controlado && i.diario > 0 ? `<div class="xnote">O diário de obra já lançou ${ctlQ(i.diario, i.unidade)} deste serviço. Confira se os trechos correspondentes estão marcados como feitos.</div>` : ''}
    ${i.contratos.length ? `<div class="xnote">${i.contratos.map(c => `Contrato ${esc(c.rotulo)} · ${esc(c.empreiteiro)}: ${ctlQ(c.qtd, i.unidade)}`).join('<br>')}</div>` : ''}
    ${i.dividido ? epSec('Trechos', L.length, '', `<div class="xs-b" style="padding-bottom:8px"><div class="xseg" id="ctFil">${fil.map(([k, t]) => `<button type="button" data-f="${k}">${t} <i>${L.filter(GR[k]).length}</i></button>`).join('')}</div></div><div id="ctLst"></div>
      <div class="ctl-acts" id="ctAcs" hidden><b></b><button class="btn" data-a="feito">Feito</button><button class="btn perigo" data-a="refazer">Refazer</button><button class="btn sec" data-a="aberto">Em aberto</button></div>`)
    : epSec('Serviço sem divisão', '', '', `<div class="xs-b"><p>Este serviço está sendo controlado inteiro. Dá para marcar só uma parte da quantidade.</p>${L[0] && L[0].motivo ? `<p class="atrasado">Refazer ${ctlQ(L[0].refazer, i.unidade)}: ${esc(L[0].motivo)}</p>` : ''}
      <div class="acoes">${M ? '<button class="btn" data-u="feito">Informar o feito</button><button class="btn perigo" data-u="refazer">Tem que refazer</button>' : ''}${L[0] ? '<button class="btn sec" id="ctVer">Detalhes e histórico</button>' : ''}</div></div>`)}</div>`);
  const b = (x, fn) => { const e = $(x); if (e) e.onclick = fn; };
  b('#ctDiv', () => mCtlDividir(i, volta));
  b('#ctTudo', () => mCtlMarcar(i, 'feito', null, volta));
  b('#ctVer', () => mCtlTrecho(i, L[0].id, volta));
  $$('[data-u]').forEach(x => { x.onclick = () => mCtlMarcar(i, x.dataset.u, L[0] ? [L[0].id] : [], volta); });
  if (!i.dividido) return;
  const barra = () => { const n = CTL.sel.size; $('#ctAcs').hidden = !n; $('#ctAcs b').textContent = plural(n, 'trecho escolhido', 'trechos escolhidos'); };
  const lista = () => {
    const V = L.filter(GR[CTL.filtro]);
    $$('#ctFil button').forEach(x => x.classList.toggle('on', x.dataset.f === CTL.filtro));
    $('#ctLst').innerHTML = `<div class="xt-w"><table class="xt xcard ctl tre"><thead><tr><th class="ctl-ck">${M ? '<input type="checkbox" id="ctTds" aria-label="Escolher todos">' : ''}</th><th>Trecho</th><th>Situação</th><th class="r">Total</th><th class="r">Feito</th><th class="r">Em aberto</th><th class="r">Refazer</th></tr></thead><tbody>
      ${V.map(t => `<tr class="xl" data-t="${esc(t.id)}"><td class="ctl-ck">${M ? `<input type="checkbox" value="${esc(t.id)}" ${CTL.sel.has(t.id) ? 'checked' : ''} aria-label="Escolher ${esc(t.nome)}">` : ''}</td><td>${esc(t.nome)}<small>${esc(t.motivo || t.obs)}</small></td><td>${ctlSit(t)}</td>
        <td class="r" data-l="Total">${ctlQ(t.qtd, i.unidade)}</td><td class="r" data-l="Feito">${t.feito ? nf(t.feito) : '—'}</td><td class="r" data-l="Em aberto">${t.aberto ? nf(t.aberto) : '—'}</td><td class="r" data-l="Refazer">${t.refazer ? `<b class="atrasado">${nf(t.refazer)}</b>` : '—'}</td></tr>`).join('')}</tbody></table></div>`;
    $$('#ctLst tr[data-t]').forEach(tr => { tr.onclick = e => { if (!e.target.closest('.ctl-ck')) return mCtlTrecho(i, tr.dataset.t, volta); if (e.target.tagName !== 'INPUT') return; if (e.target.checked) CTL.sel.add(tr.dataset.t); else CTL.sel.delete(tr.dataset.t); barra(); }; });
    const td = $('#ctTds');
    if (td) { td.checked = V.length > 0 && V.every(t => CTL.sel.has(t.id)); td.onchange = () => { V.forEach(t => { if (td.checked) CTL.sel.add(t.id); else CTL.sel.delete(t.id); }); lista(); }; }
    barra();
  };
  lista();
  $$('#ctFil button').forEach(x => { x.onclick = () => { CTL.filtro = x.dataset.f; CTL.sel.clear(); lista(); }; });
  $$('#ctAcs [data-a]').forEach(x => { x.onclick = () => mCtlMarcar(i, x.dataset.a, [...CTL.sel], volta); });
}

/* ids: null = o serviço todo; [] = serviço que ainda não tem controle (marca inteiro) */
function mCtlMarcar(i, sit, ids, volta) {
  const um = ids && ids.length <= 1, t = um && i.trechos.find(x => x.id === ids[0]), base = t || { nome: i.servico, qtd: i.qtd, feito: i.feito, refazer: 0, aberto: i.aberto };
  const quem = !ids ? 'Serviço todo' : um ? esc(base.nome) : plural(ids.length, 'trecho', 'trechos');
  const nome = { feito: 'Marcar como feito', refazer: 'Tem que refazer', aberto: 'Voltar para em aberto', corrigido: 'Marcar como corrigido' }[sit];
  const sug = { feito: base.qtd - base.refazer, refazer: base.refazer || base.qtd, corrigido: base.refazer }[sit];
  const campo = um && sit !== 'aberto' ? `<label>${{ feito: 'Quanto está feito no total', refazer: 'Quanto precisa refazer', corrigido: 'Quanto foi corrigido' }[sit]} <small>(${esc(i.unidade)} · trecho com ${nf(base.qtd)})</small><input name="qtd" inputmode="decimal" required value="${esc(orV(orR2(sug)))}"></label>` : '';
  modal(nome, `<p><b>${quem}</b>${ids && !um ? ' · cada um inteiro' : ''}</p>${campo}
    ${sit === 'feito' ? `<label class="ck"><input type="checkbox" name="antes" checked> Já estava feito antes de usar o app</label><small>Marcado: não entra no que falta contratar. Desmarque quando foi executado agora por um empreiteiro contratado.</small>${i.refazer && !um ? '<div class="xnote">O que está para refazer continua para refazer.</div>' : ''}` : ''}
    ${sit === 'refazer' ? `<label>O que precisa refazer<textarea name="motivo" rows="3" required placeholder="ex: caimento invertido entre os poços">${esc(t && t.motivo || '')}</textarea></label>
      <label>Quem paga<select name="custo"><option value="sem">Sem custo: por conta de quem executou</option><option value="contratar" ${t && t.custo === 'contratar' ? 'selected' : ''}>Contratar alguém para refazer</option></select></label>
      <label>Foto <small>(opcional)</small><input type="file" name="foto" accept="image/*"></label>` : ''}
    ${sit === 'aberto' ? '<p>O feito e o refazer são zerados. O histórico continua guardado.</p>' : ''}
    ${sit === 'corrigido' ? '<label>Observação <small>(opcional)</small><input name="motivo" placeholder="ex: refeito e testado"></label>' : ''}`, {
    ok: nome, onOk: async f => {
      const d = { orc_item: i.id, situacao: sit };
      if (ids) d.ids = ids; else d.todos = true;
      if (f.qtd) d.qtd = orPn(f.qtd.value);
      if (f.antes) d.antes = f.antes.checked;
      if (f.motivo) d.motivo = f.motivo.value;
      if (f.custo) d.custo = f.custo.value;
      if (f.foto && f.foto.files[0]) { const b64 = await reduzirFoto(f.foto.files[0]); if (!b64) throw new Error('Não consegui ler a foto.'); d.foto = { b64 }; }
      toast((await api('ctl_marcar', d)).msg);
      CTL.sel.clear(); await volta();
    }
  });
}
function mCtlTrecho(i, id, volta) {
  const t = i.trechos.find(x => x.id === id), M = CTL.d.marca && !obraInativa();
  if (!t) return;
  modal(esc(t.nome), `<dl class="xkv"><dt>Serviço</dt><dd>${esc(i.servico)}</dd><dt>Situação</dt><dd>${ctlSit(t)}</dd><dt>Total</dt><dd>${ctlQ(t.qtd, i.unidade)}</dd><dt>Feito</dt><dd>${ctlQ(t.feito, i.unidade)}${t.antes ? ` <small>(${nf(t.antes)} antes do app ou sem custo)</small>` : ''}</dd><dt>Em aberto</dt><dd>${ctlQ(t.aberto, i.unidade)}</dd>${t.obs ? `<dt>Observação</dt><dd>${esc(t.obs)}</dd>` : ''}</dl>
    ${t.refazer ? `<div class="xnote err"><b>Refazer ${ctlQ(t.refazer, i.unidade)}</b><br>${esc(t.motivo)}<br><small>${ctlCusto(t.custo)} · ${esc(t.refazer_por)} em ${fd(t.refazer_em)}</small></div>${t.foto ? '<div id="ctFoto"><span class="spin"></span></div>' : ''}` : ''}
    ${M ? `<div class="acoes">${t.refazer ? '<button type="button" class="btn" data-m="corrigido">Foi corrigido</button>' : ''}${t.aberto > 0.0001 ? `<button type="button" class="btn ${t.refazer ? 'sec' : ''}" data-m="feito">Informar o feito</button>` : ''}<button type="button" class="btn sec" data-m="refazer">${t.refazer ? 'Mudar o refazer' : 'Tem que refazer'}</button>${t.feito || t.refazer ? '<button type="button" class="btn sec" data-m="aberto">Voltar para em aberto</button>' : ''}
      ${CTL.d.gere && !t.inteiro && !t.feito && !t.refazer ? '<button type="button" class="btn sec" id="ctRem">Remover trecho</button>' : ''}</div>` : ''}
    ${t.historico.length ? `<h3>Histórico</h3><ul class="ctl-hist">${t.historico.map(h => `<li>${esc(h.txt)}<small>${esc(h.por)} · ${esc(h.em)}</small></li>`).join('')}</ul>` : ''}`, { semRodape: true });
  $$('#modal [data-m]').forEach(x => { x.onclick = () => mCtlMarcar(i, x.dataset.m, [t.id], volta); });
  if ($('#ctRem')) $('#ctRem').onclick = async () => { if (!confirm('Remover o trecho ' + t.nome + '?')) return; try { toast((await api('ctl_trecho_remover', { id: t.id })).msg); fecharModal(); await volta(); } catch (e) { toast(e.message, 1); } };
  if (t.refazer && t.foto) api('ctl_foto', { id: t.id }).then(a => { const e = $('#ctFoto'); if (e) e.innerHTML = `<img class="ctl-foto" alt="Foto do que precisa refazer" src="data:image/jpeg;base64,${esc(a.b64)}">`; }).catch(x => { const e = $('#ctFoto'); if (e) e.innerHTML = `<small>${esc(x.message)}</small>`; });
}
/* cola do Excel: trecho e quantidade, um por linha (tab, ponto e vírgula, ou espaço antes do número) */
function mCtlDividir(i, volta) {
  const ler = s => s.split(/\n/).map(l => l.trim()).filter(Boolean).map(l => { const p = l.split(/\t|;/).map(x => x.trim()); if (p.length > 1) return { nome: p[0], qtd: orPn(p[1]), obs: p[2] || '' }; const m = l.match(/^(.*\S)\s+([\d.,]+)$/); return m ? { nome: m[1], qtd: orPn(m[2]) } : { nome: l, qtd: 0 }; });
  const F = modal('Dividir em trechos', `<p>Cole do Excel ou digite: <b>trecho</b> e <b>quantidade</b> (${esc(i.unidade)}), um por linha.</p><textarea name="txt" rows="10" required placeholder="PV 01 a PV 02&#9;58,40&#10;PV 02 a PV 03&#9;61,20"></textarea><small id="ctSoma">Total do serviço: ${ctlQ(i.qtd, i.unidade)}</small>`, {
    ok: 'Incluir trechos', onOk: async f => { toast((await api('ctl_trechos_salvar', { orc_item: i.id, trechos: ler(f.txt.value) })).msg); await volta(); }
  });
  const ja = i.dividido ? i.trechos.reduce((s, t) => s + t.qtd, 0) : 0;
  F.txt.oninput = () => { const l = ler(F.txt.value), s = orR2(l.reduce((a, x) => a + x.qtd, 0) + ja), ruim = l.filter(x => !x.qtd).length; $('#ctSoma', F).textContent = `${plural(l.length, 'trecho', 'trechos')} · soma ${nf(s)} de ${nf(i.qtd)} ${i.unidade}` + (ruim ? ` · ${plural(ruim, 'linha', 'linhas')} sem quantidade` : ''); };
}

ROTAS.push([/^#\/obra\/controle$/, vCtl], [/^#\/obra\/controle\/(OI-[\w-]+)$/, vCtlItem]);
