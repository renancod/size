/* =====================================================================
 * EMPREITEIROS · cadastro único da Size (não depende de obra)
 * Ficha da empresa, funcionários e documentos com validade (da empresa e de cada funcionário).
 * Quem cuida do setor recebe no sino os documentos vencendo (15 dias), vencidos e faltando. Nada bloqueia:
 * o empreiteiro fica com a situação em vermelho e aparece assim na hora de convidar para uma contratação.
 * Padrão visual "Linha" (classes .x*): folhas brancas com borda, números alinhados, situação ponto + texto.
 * ===================================================================== */
Object.assign(IC, {
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  hardhat: 'M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5M14 6a6 6 0 0 1 6 6v3M4 15v-3a6 6 0 0 1 6-6M3 15h18a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z'
});
const empNivel = () => (S.sess && S.sess.usuario.empreiteiros) || (admin() ? 'Gerir' : '');
const epGere = () => empNivel() === 'Gerir';
const EP_SIT = { ok: ['ok', 'Em dia'], vence: ['warn', 'Vencendo'], pendente: ['warn', 'Falta documento'], vencido: ['err', 'Documento vencido'] };
const epSit = s => { const x = EP_SIT[s] || ['', s || '—']; return `<span class="xst ${x[0]}">${x[1]}</span>`; };
const EP_DOC_SIT = { ok: ['ok', 'Em dia'], vence: ['warn', 'Vence logo'], vencido: ['err', 'Vencido'] };
const epDocSit = d => { const x = EP_DOC_SIT[d.situacao] || ['', '—']; return `<span class="xst ${x[0]}">${x[1]}</span>`; };
const epVal = v => v ? fd(v) : 'sem validade';
const epDias = v => { if (!v) return ''; const n = Math.round((new Date(v + 'T12:00') - new Date(hoje() + 'T12:00')) / 864e5); return n < 0 ? `venceu há ${plural(-n, 'dia', 'dias')}` : n === 0 ? 'vence hoje' : `vence em ${plural(n, 'dia', 'dias')}`; };
const epCab = (eb, t, meta, acoes) => `<header class="xh"><div><div class="xh-eb">${eb}</div><h1 class="xh-t">${t}</h1>${meta ? `<div class="xh-m">${meta}</div>` : ''}</div>${acoes ? `<div class="xh-a">${acoes}</div>` : ''}</header>`;
const epSec = (t, n, acoes, corpo, cls) => `<section class="xs ${cls || ''}"><div class="xs-h"><h2>${t}</h2>${n !== '' && n != null ? `<span class="xn">${n}</span>` : ''}${acoes ? `<div class="xs-a">${acoes}</div>` : ''}</div>${corpo}</section>`;
const epVazio = (t, d) => `<div class="xvazio"><b>${t}</b>${d || ''}</div>`;
async function epVerDoc(acao, d) {
  modal('Documento', '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
  try {
    const a = await api(acao, d), u = URL.createObjectURL(new Blob([Uint8Array.from(atob(a.b64), c => c.charCodeAt(0))], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(a.mime) }));
    $('#modal .mcorpo').innerHTML = `<div class="acoes"><a class="btn" href="${u}" target="_blank" rel="noopener">Abrir</a><a class="btn sec" href="${u}" download="${esc(a.nome)}">Baixar</a></div>
      <small>${esc(a.nome)}</small>${/^image\//.test(a.mime) ? `<img class="visor-img" src="${u}" alt="">` : /pdf/.test(a.mime) ? `<iframe class="visor" src="${u}"></iframe>` : ''}`;
  } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}

/* ---------- lista: painel do setor ---------- */
let EP_FILTRO = 'todos', EP_BUSCA = '';
async function vEmp() {
  titulo('Empreiteiros');
  if (!empNivel()) return view('<div class="aviso">Você não tem acesso ao cadastro de empreiteiros. Peça ao administrador.</div>');
  const D = await api('emp_lista'), L = D.empreiteiros, at = L.filter(e => e.ativo);
  const n = k => at.filter(e => e.situacao === k).length;
  const filtros = [['todos', 'Todos', at.length], ['vencido', 'Vencidos', n('vencido')], ['pendente', 'Faltando', n('pendente')], ['vence', 'Vencendo', n('vence')], ['ok', 'Em dia', n('ok')], ['inativos', 'Inativos', L.length - at.length]];
  const desenhar = () => {
    const b = norm(EP_BUSCA);
    const lst = L.filter(e => EP_FILTRO === 'inativos' ? !e.ativo : e.ativo && (EP_FILTRO === 'todos' || e.situacao === EP_FILTRO))
      .filter(e => !b || norm([e.nome, e.razao, e.doc, e.especialidades, e.responsavel].join(' ')).includes(b));
    $('#epLista').innerHTML = lst.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Empreiteiro</th><th>Situação</th><th class="r">Funcionários</th><th>Obras</th><th>Contato</th></tr></thead><tbody>
      ${lst.map(e => `<tr class="xl" data-h="#/emp/${enc(e.codigo)}"><td><b>${esc(e.nome)}</b><small>${esc([e.doc, e.especialidades].filter(Boolean).join(' · ') || e.codigo)}</small></td>
        <td>${epSit(e.situacao)}<small>${[e.vencidos && plural(e.vencidos, 'vencido', 'vencidos'), e.vencendo && plural(e.vencendo, 'vencendo', 'vencendo'), e.faltam && plural(e.faltam, 'faltando', 'faltando')].filter(Boolean).join(' · ')}</small></td>
        <td class="r">${e.funcionarios}</td><td>${e.obras.map(o => esc(o.sigla || o.nome)).join(', ') || '<span class="xmini">—</span>'}</td>
        <td>${esc(e.responsavel || '')}<small>${esc(e.telefone || e.email || '')}</small></td></tr>`).join('')}</tbody></table></div>`
      : epVazio(L.length ? 'Nada neste filtro.' : 'Nenhum empreiteiro cadastrado ainda.', L.length ? '' : '<br>Cadastre o primeiro ou traga os que já estão nas obras.');
    $$('#epLista [data-h]').forEach(r => { r.onclick = () => { location.hash = r.dataset.h; }; });
  };
  view(`<div class="xp">
    ${epCab('Empresa · Cadastro único', 'Empreiteiros', `<span>${plural(at.length, 'empreiteiro ativo', 'empreiteiros ativos')}</span><span>documentos avisam ${D.aviso_dias} dias antes de vencer</span>`,
      epGere() ? `<button class="btn sec" id="epImp">${ic('download')} Trazer das obras</button><button class="btn" id="epNovo">${ic('plus')} Novo empreiteiro</button>` : '')}
    <div class="xm">
      <div><small>Ativos</small><b>${at.length}</b><span>${plural(at.reduce((s, e) => s + e.funcionarios, 0), 'funcionário', 'funcionários')}</span></div>
      <div><small>Em dia</small><b class="ok">${n('ok')}</b><span>toda a documentação</span></div>
      <div><small>Vencendo</small><b class="${n('vence') ? 'warn' : ''}">${n('vence')}</b><span>nos próximos ${D.aviso_dias} dias</span></div>
      <div><small>Faltando</small><b class="${n('pendente') ? 'warn' : ''}">${n('pendente')}</b><span>documento obrigatório</span></div>
      <div><small>Vencidos</small><b class="${n('vencido') ? 'err' : ''}">${n('vencido')}</b><span>regularizar</span></div>
    </div>
    <div class="xg3">
      ${epSec('Cadastro', '', `<label class="xbusca">${ic('search')}<input id="epBusca" placeholder="Buscar nome, CNPJ, serviço" value="${esc(EP_BUSCA)}"></label>`,
        `<div class="xs-b" style="padding-bottom:8px"><div class="xseg" id="epFil">${filtros.map(([k, t, c]) => `<button type="button" data-f="${k}" class="${EP_FILTRO === k ? 'on' : ''}">${t} <i>${c}</i></button>`).join('')}</div></div><div id="epLista"></div>`)}
      ${epSec('Vencimentos', D.fila.length || '', '', D.fila.length ? `<div class="xt-w"><table class="xt"><tbody>${D.fila.slice(0, 25).map(d => `<tr class="xl" data-h="#/emp/${enc(d.empreiteiro)}?aba=docs">
          <td><b>${esc(d.tipo)}</b><small>${esc(d.empreiteiro_nome)}${d.funcionario_nome ? ' · ' + esc(d.funcionario_nome) : ' · empresa'}</small></td>
          <td class="r">${epDocSit(d)}<small>${epDias(d.validade)}</small></td></tr>`).join('')}</tbody></table></div>${D.fila.length > 25 ? `<div class="xs-f">e mais ${D.fila.length - 25}</div>` : ''}`
        : `<div class="xs-b xmini">Nenhum documento vencendo nos próximos 30 dias.</div>`)}
    </div></div>`);
  desenhar();
  $$('#epFil [data-f]').forEach(b => { b.onclick = () => { EP_FILTRO = b.dataset.f; $$('#epFil button').forEach(x => x.classList.toggle('on', x === b)); desenhar(); }; });
  $('#epBusca').oninput = e => { EP_BUSCA = e.target.value; desenhar(); };
  $$('.xg3 > section:last-child [data-h]').forEach(r => { r.onclick = () => { location.hash = r.dataset.h; }; });
  if ($('#epNovo')) $('#epNovo').onclick = () => epFormEmp();
  if ($('#epImp')) $('#epImp').onclick = epImportar;
}

/* ---------- ficha ---------- */
function epFormEmp(e) {
  const c = (n, t, v, extra) => `<label>${t}<input name="${n}" value="${esc(v || '')}" ${extra || ''}></label>`;
  modal(e ? 'Dados do empreiteiro' : 'Novo empreiteiro', `
    <div class="g2">${c('nome', 'Nome (como vocês chamam)', e?.nome, 'required maxlength="120"')}${c('razao', 'Razão social', e?.razao)}</div>
    <div class="g2">${c('doc', 'CNPJ ou CPF', e?.doc, 'inputmode="numeric"')}${c('especialidades', 'Serviços que faz', e?.especialidades, 'placeholder="Ex: redes de água, drenagem"')}</div>
    <div class="g2">${c('responsavel', 'Responsável', e?.responsavel)}${c('telefone', 'Telefone / WhatsApp', e?.telefone, 'inputmode="tel"')}</div>
    <div class="g2">${c('email', 'E-mail (recebe os pedidos de proposta)', e?.email, 'type="email"')}${c('cidade', 'Cidade', e?.cidade)}</div>
    ${c('endereco', 'Endereço', e?.endereco)}
    <div class="g2">${c('pix', 'Chave PIX', e?.pix)}${c('banco', 'Banco / agência / conta', e?.banco)}</div>
    <label>Observações<textarea name="obs" rows="2">${esc(e?.obs || '')}</textarea></label>
    ${e ? `<label class="ck"><input type="checkbox" name="ativo" ${e.ativo ? 'checked' : ''}> Ativo (desmarque se não trabalha mais com a Size)</label>` : ''}`,
  { ok: 'Salvar', larga: true, onOk: async f => {
    const dados = { codigo: e?.codigo }; ['nome', 'razao', 'doc', 'especialidades', 'responsavel', 'telefone', 'email', 'cidade', 'endereco', 'pix', 'banco', 'obs'].forEach(k => { dados[k] = f[k].value; });
    if (e) dados.ativo = f.ativo.checked;
    const r = await api('emp_salvar', { dados });
    toast(r.msg);
    if (e) rotear(); else location.hash = '#/emp/' + enc(r.codigo);
  } });
}
async function vEmpFicha(cod, qs) {
  const aba = new URLSearchParams(qs || '').get('aba') || 'pessoas';
  const F = await api('emp_ficha', { codigo: cod }), g = F.nivel === 'Gerir';
  titulo(F.nome);
  const ativos = F.funcionarios.filter(f => f.ativo), docsAt = F.documentos.filter(d => !d.substituido);
  const docEmp = docsAt.filter(d => !d.funcionario), faltaEmp = F.faltam.filter(x => !x.funcionario);
  const abas = [['pessoas', 'Funcionários', ativos.length], ['docs', 'Documentos da empresa', docEmp.length], ['dados', 'Dados', ''], ['obras', 'Obras', F.obras.length], ['hist', 'Histórico de documentos', F.documentos.filter(d => d.substituido).length || '']];
  const linhaDoc = d => `<tr><td><b>${esc(d.tipo === 'Outro' ? d.descricao || 'Outro' : d.tipo)}</b>${d.tipo === 'Outro' || !d.descricao ? '' : `<small>${esc(d.descricao)}</small>`}</td>
    <td>${d.emissao ? fd(d.emissao) : '—'}</td><td>${epVal(d.validade)}<small>${d.validade ? epDias(d.validade) : ''}</small></td><td>${epDocSit(d)}</td>
    <td class="r">${d.arquivo ? `<button class="xlink" data-ver="${esc(d.id)}">${ic('eye')} Ver</button>` : '<span class="xmini">sem arquivo</span>'}
    ${g ? ` &nbsp; <button class="xlink err" data-del="${esc(d.id)}" title="Excluir">${ic('x')}</button>` : ''}</td></tr>`;
  const tabDocs = (lista, falta, func) => `${falta.length ? `<div class="xs-b" style="padding-bottom:0"><div class="xnote warn"><b>Faltando:</b> ${falta.map(x => esc(x.tipo)).join(' · ')}</div></div>` : ''}
    ${lista.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Documento</th><th>Emissão</th><th>Validade</th><th>Situação</th><th class="r"></th></tr></thead><tbody>${lista.map(linhaDoc).join('')}</tbody></table></div>`
      : `<div class="xs-b xmini">Nenhum documento guardado${func ? ' para este funcionário' : ''}.</div>`}`;
  let corpo = '';
  if (aba === 'pessoas') {
    corpo = epSec('Funcionários', ativos.length, g ? `<button class="btn sec peq" id="epColar">${ic('list')} Colar lista</button><button class="btn peq" id="epFunc">${ic('plus')} Funcionário</button>` : '',
      ativos.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Nome</th><th>Função</th><th>CPF</th><th>Situação</th><th class="r">Documentos</th></tr></thead><tbody>
        ${ativos.map(f => `<tr class="xl" data-fu="${esc(f.id)}"><td><b>${esc(f.nome)}</b>${f.telefone ? `<small>${esc(f.telefone)}</small>` : ''}</td><td>${esc(f.funcao || '—')}</td><td class="nw">${esc(f.cpf || "—")}</td>
          <td>${epSit(f.situacao)}<small>${F.faltam.filter(x => x.funcionario === f.id).map(x => esc(x.tipo.replace(/\s*\(.*\)/, ''))).join(', ')}</small></td><td class="r">${f.docs}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="xs-b">${epVazio('Nenhum funcionário.', g ? '<br>Inclua um por um ou cole a lista (nome; CPF; função).' : '')}</div>`)
      + (F.funcionarios.length > ativos.length ? `<div class="xmini">Fora da empresa: ${F.funcionarios.filter(f => !f.ativo).map(f => `<button class="xlink" data-fu="${esc(f.id)}">${esc(f.nome)}</button>`).join(', ')}</div>` : '');
  } else if (aba === 'docs') {
    corpo = epSec('Documentos da empresa', docEmp.length, g ? `<button class="btn peq" id="epDocE">${ic('upload')} Guardar documento</button>` : '', tabDocs(docEmp, faltaEmp));
  } else if (aba === 'hist') {
    const h = F.documentos.filter(d => d.substituido);
    corpo = epSec('Documentos substituídos', h.length, '', h.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Documento</th><th>De quem</th><th>Validade</th><th>Guardado</th><th class="r"></th></tr></thead><tbody>
      ${h.map(d => `<tr><td>${esc(d.tipo)}</td><td>${esc(d.funcionario_nome || 'Empresa')}</td><td>${epVal(d.validade)}</td><td>${esc(d.criado_em)}<small>${esc(d.criado_por)}</small></td><td class="r">${d.arquivo ? `<button class="xlink" data-ver="${esc(d.id)}">${ic('eye')} Ver</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="xs-b xmini">Quando um documento é renovado, o anterior fica guardado aqui.</div>');
  } else if (aba === 'obras') {
    corpo = epSec('Obras', F.obras.length, `<a class="xlink" href="#/emp/${enc(F.codigo)}/relatorio">${ic('file')} Relatório do empreiteiro</a>`, F.obras.length
      ? `<div class="xt-w"><table class="xt"><tbody>${F.obras.map(o => `<tr><td><b>${esc(o.nome)}</b><small>${esc(o.sigla || '')} · equipe ${esc(o.equipe)}</small></td><td>${o.ativa ? '<span class="xst ok">Em andamento</span>' : '<span class="xst">Encerrada</span>'}</td>
        <td class="r"><a class="xlink" href="#/emp/${enc(F.codigo)}/relatorio?obra=${enc(o.id)}">Relatório desta obra</a></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="xs-b xmini">Ainda não trabalhou em nenhuma obra. Ele entra na obra pela tela Equipes e empreiteiros ou quando ganha uma contratação.</div>');
  } else {
    const kv = [['Razão social', F.razao], ['CNPJ / CPF', F.doc], ['Serviços', F.especialidades], ['Responsável', F.responsavel], ['Telefone', F.telefone], ['E-mail', F.email], ['Endereço', [F.endereco, F.cidade].filter(Boolean).join(' · ')], ['PIX', F.pix], ['Banco', F.banco], ['Observações', F.obs]];
    corpo = epSec('Dados da empresa', '', g ? `<button class="btn sec peq" id="epEd">${ic('pen')} Editar</button>` : '', `<div class="xs-b"><dl class="xkv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="xmini">—</span>'}</dd>`).join('')}</dl></div>
      <div class="xs-f">Código ${esc(F.codigo)}${F.atualizado_em ? ` · atualizado em ${esc(F.atualizado_em)} por ${esc(F.atualizado_por)}` : ''}</div>`);
  }
  const resumo = [F.vencidos && `<b class="err">${plural(F.vencidos, 'documento vencido', 'documentos vencidos')}</b>`, F.vencendo && plural(F.vencendo, 'vencendo', 'vencendo'), F.faltam.length && plural(F.faltam.length, 'documento faltando', 'documentos faltando')].filter(Boolean);
  view(`<div class="xp">
    ${epCab(`<a href="#/emp">Empreiteiros</a> / ${esc(F.codigo)}`, esc(F.nome) + (F.ativo ? '' : ' <span class="xst">inativo</span>'), `${epSit(F.situacao)}<span>${resumo.join(' · ') || 'documentação completa'}</span>${F.telefone ? `<span>${esc(F.telefone)}</span>` : ''}`,
      `<a class="btn sec" href="#/emp/${enc(F.codigo)}/relatorio">${ic('file')} Relatório</a>${F.telefone ? `<a class="btn sec" target="_blank" rel="noopener" href="${wa(F.telefone, 'Olá, ' + F.nome + '!')}">WhatsApp</a>` : ''}`)}
    <nav class="xtabs">${abas.map(([k, t, n]) => `<a class="${aba === k ? 'on' : ''}" href="#/emp/${enc(F.codigo)}?aba=${k}">${t}${n !== '' && n ? ` <small>${n}</small>` : ''}</a>`).join('')}</nav>
    ${corpo}</div>`);
  $$('[data-ver]').forEach(b => { b.onclick = () => epVerDoc('emp_doc_ver', { id: b.dataset.ver }); });
  $$('[data-del]').forEach(b => { b.onclick = async () => { if (!confirm('Excluir este documento? O arquivo vai para a lixeira do Drive.')) return; try { toast((await api('emp_doc_remover', { id: b.dataset.del })).msg); rotear(); } catch (e) { toast(e.message, 1); } }; });
  $$('[data-fu]').forEach(r => { r.onclick = () => epFuncionario(F, F.funcionarios.find(f => f.id === r.dataset.fu)); });
  if ($('#epFunc')) $('#epFunc').onclick = () => epFormFunc(F);
  if ($('#epColar')) $('#epColar').onclick = () => epColar(F);
  if ($('#epDocE')) $('#epDocE').onclick = () => epFormDoc(F, '');
  if ($('#epEd')) $('#epEd').onclick = () => epFormEmp(F);
}
function epFormFunc(F, f) {
  modal(f ? 'Editar funcionário' : 'Novo funcionário', `
    <label>Nome completo<input name="nome" required value="${esc(f?.nome || '')}"></label>
    <div class="g2"><label>CPF<input name="cpf" inputmode="numeric" value="${esc(f?.cpf || '')}"></label><label>Função<input name="funcao" value="${esc(f?.funcao || '')}" placeholder="Ex: encanador, servente"></label></div>
    <div class="g2"><label>Telefone<input name="telefone" inputmode="tel" value="${esc(f?.telefone || '')}"></label><label>Admissão<input type="date" name="admissao" value="${esc(f?.admissao || '')}"></label></div>
    ${f ? `<label class="ck"><input type="checkbox" name="ativo" ${f.ativo ? 'checked' : ''}> Trabalha na empresa (desmarque quando sair: os documentos dele deixam de contar)</label>` : ''}`,
  { ok: 'Salvar', onOk: async x => {
    toast((await api(F.api?.func || 'emp_func_salvar', { empreiteiro: F.codigo, id: f?.id, nome: x.nome.value, cpf: x.cpf.value, funcao: x.funcao.value, telefone: x.telefone.value, admissao: x.admissao.value, ativo: f ? x.ativo.checked : undefined })).msg);
    rotear();
  } });
}
function epColar(F) {
  modal('Colar lista de funcionários', `<p class="xmini">Um por linha: <b>nome; CPF; função</b> (CPF e função podem ficar em branco). Dá para colar direto de uma planilha.</p>
    <textarea name="lista" rows="9" placeholder="João da Silva; 529.982.247-25; Encanador&#10;Pedro Souza;; Servente"></textarea>`,
  { ok: 'Incluir', onOk: async f => {
    const lista = f.lista.value.split(/\n/).map(l => l.split(/\t|;/).map(s => s.trim())).filter(p => p[0]).map(([nome, cpf, funcao]) => ({ nome, cpf: cpf || '', funcao: funcao || '' }));
    if (!lista.length) throw new Error('Cole pelo menos um nome.');
    toast((await api(F.api?.func || 'emp_func_salvar', { empreiteiro: F.codigo, lista })).msg);
    rotear();
  } });
}
/* painel de um funcionário: os documentos dele e o que falta */
function epFuncionario(F, f) {
  const docs = F.documentos.filter(d => d.funcionario === f.id && !d.substituido), falta = F.faltam.filter(x => x.funcionario === f.id), g = F.nivel === 'Gerir';
  modal(esc(f.nome), `<div class="xh-m" style="margin-bottom:10px">${epSit(f.situacao)}<span>${esc(f.funcao || 'sem função')}</span>${f.cpf ? `<span>CPF ${esc(f.cpf)}</span>` : ''}</div>
    ${falta.length ? `<div class="xnote warn" style="margin-bottom:10px"><b>Faltando:</b> ${falta.map(x => esc(x.tipo)).join(' · ')}</div>` : ''}
    ${docs.length ? `<div class="xitens">${docs.map(d => `<div class="xit" style="grid-template-columns:minmax(0,1fr) auto auto"><div><b>${esc(d.tipo)}</b><span class="xorc" style="color:var(--mute)">${epVal(d.validade)}${d.validade ? ' · ' + epDias(d.validade) : ''}</span></div>${epDocSit(d)}
      ${d.arquivo ? `<button type="button" class="xlink" data-ver2="${esc(d.id)}">${ic('eye')}</button>` : '<span></span>'}</div>`).join('')}</div>` : '<p class="xmini">Nenhum documento guardado.</p>'}
    ${g ? `<div class="acoes" style="margin-top:14px"><button type="button" class="btn" id="epFdoc">${ic('upload')} Guardar documento</button><button type="button" class="btn sec" id="epFed">${ic('pen')} Editar dados</button></div>` : ''}`, { semRodape: true });
  $$('[data-ver2]').forEach(b => { b.onclick = () => epVerDoc(F.api?.ver || 'emp_doc_ver', { id: b.dataset.ver2 }); });
  if ($('#epFdoc')) $('#epFdoc').onclick = () => epFormDoc(F, f.id);
  if ($('#epFed')) $('#epFed').onclick = () => epFormFunc(F, f);
}
/* guardar documento: escolhe o tipo, a validade sugere sozinha pela emissão (pode mudar) */
function epFormDoc(F, func) {
  const tipos = F.tipos.filter(t => t.esc === '*' || t.esc === (func ? 'F' : 'E'));
  const falta = F.faltam.filter(x => x.funcionario === func).map(x => x.tipo);
  const pessoa = func ? F.funcionarios.find(f => f.id === func) : null;
  modal('Guardar documento' + (pessoa ? ' · ' + esc(pessoa.nome) : ' da empresa'), `
    ${func ? '' : ''}
    <label>Tipo de documento<select name="tipo" required><option value="">Escolha…</option>${tipos.map(t => `<option value="${esc(t.tipo)}">${esc(t.tipo)}${falta.includes(t.tipo) ? ' · faltando' : ''}${t.meses ? ` · vale ${t.meses} ${t.meses === 1 ? 'mês' : 'meses'}` : ''}</option>`).join('')}</select></label>
    <label id="epDesc" hidden>Que documento é?<input name="descricao" maxlength="200"></label>
    <div class="g2"><label>Emissão<input type="date" name="emissao" value="${hoje()}"></label><label>Validade<input type="date" name="validade"></label></div>
    <small class="xmini" id="epSug"></small>
    ${campoArquivo('arquivo', 'Arquivo (foto ou PDF)')}`,
  { ok: 'Guardar', onOk: async f => {
    toast((await api(F.api?.doc || 'emp_doc_salvar', { empreiteiro: F.codigo, funcionario: func, tipo: f.tipo.value, descricao: f.descricao.value, emissao: f.emissao.value, validade: f.validade.value, arquivo: await lerArquivo(f.arquivo) })).msg);
    rotear();
  } });
  const f = $('#modal form');
  const sugerir = () => {
    const t = F.tipos.find(x => x.tipo === f.tipo.value);
    $('#epDesc').hidden = f.tipo.value !== 'Outro';
    if (t && t.meses && f.emissao.value) {
      const d = new Date(f.emissao.value + 'T12:00'); d.setMonth(d.getMonth() + t.meses);
      f.validade.value = iso(d); $('#epSug').textContent = `Validade sugerida: ${t.meses} ${t.meses === 1 ? 'mês' : 'meses'} depois da emissão. Confira no documento.`;
    } else $('#epSug').textContent = t && !t.meses ? 'Este documento normalmente não vence: deixe a validade em branco.' : '';
  };
  f.tipo.onchange = sugerir; f.emissao.onchange = sugerir;
  if (falta.length) { f.tipo.value = falta[0]; sugerir(); }
}

/* ---------- trazer das obras os empreiteiros que já estão nas equipes ---------- */
async function epImportar() {
  modal('Trazer empreiteiros das obras', '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
  try {
    const r = await api('emp_importar_prever');
    if (!r.itens.length) { $('#modal .mcorpo').innerHTML = '<p>Todas as equipes das obras já estão ligadas ao cadastro único.</p>'; return; }
    modal('Trazer empreiteiros das obras', `<p class="xmini">Equipes de empreiteiro das obras que ainda não estão no cadastro único. Quem tem o mesmo CNPJ ou nome entra uma vez só e fica ligado às obras onde trabalha.</p>
      <div class="xpick">${r.itens.map((i, k) => `<label><input type="checkbox" checked data-k="${k}"><span><b>${esc(i.empresa)}</b><small>${esc(i.obra)} · ${esc(i.equipe_nome)}${i.documento ? ' · ' + esc(i.documento) : ''}</small></span>
        <span class="xmini">${i.codigo ? 'liga em ' + esc(i.codigo_nome) : i.junto ? 'junta com ' + esc(i.junto) : 'novo'}</span></label>`).join('')}</div>`,
    { ok: 'Trazer marcados', larga: true, onOk: async () => {
      const itens = $$('#modal [data-k]').filter(c => c.checked).map(c => r.itens[+c.dataset.k]);
      toast((await api('emp_importar', { itens })).msg);
      rotear();
    } });
  } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}

/* ---------- relatório do empreiteiro ---------- */
async function vEmpRel(cod, qs) {
  const obra = new URLSearchParams(qs || '').get('obra') || '';
  const R = await api('emp_relatorio', { codigo: cod, obra }), E = R.empreiteiro, T = R.totais;
  titulo('Relatório · ' + E.nome);
  const obraHtml = o => o.erro ? `<div class="aviso erro">${esc(o.obra.nome)}: ${esc(o.erro)}</div>` : epSec(esc(o.obra.nome), '', `<span class="xmini">quem paga: <b>${o.obra.quem_paga === 'Cliente' ? 'o cliente' : 'a Size'}</b></span>`, `
    <div class="xm" style="border:0;border-bottom:1px solid var(--line);border-radius:0">
      <div><small>Contratado</small><b>${brl(o.totais.contratado)}</b></div><div><small>Executado</small><b>${brl(o.totais.executado)}</b></div>
      <div><small>Medido</small><b>${brl(o.totais.medido)}</b></div><div><small>Pago</small><b class="ok">${brl(o.totais.pago)}</b><span>${o.obra.quem_paga === 'Cliente' ? 'pelo cliente' : 'pela Size'}</span></div>
      <div><small>A pagar</small><b class="${o.totais.a_pagar ? 'warn' : ''}">${brl(o.totais.a_pagar)}</b><span>medições aprovadas</span></div></div>
    ${o.contratos.map(c => `<div class="xs-b" style="padding-bottom:4px"><b>${esc(c.numero)}</b> · ${esc(c.objeto)} <span class="xmini">· ${esc(c.status)}${c.vigencia_fim ? ' até ' + fd(c.vigencia_fim) : ''}</span></div>
      <div class="xt-w"><table class="xt"><thead><tr><th>Serviço</th><th class="r">Contratado</th><th class="r">Executado</th><th class="r">Medido</th><th class="r">Unitário</th><th class="r">%</th></tr></thead><tbody>
      ${c.itens.map(i => `<tr><td>${esc(i.servico)}</td><td class="r">${nf(i.qtd)} ${esc(i.unidade)}</td><td class="r">${nf(i.executado)}</td><td class="r">${nf(i.medido)}</td><td class="r">${brl(i.unitario)}</td><td class="r">${nf(i.pct)}%</td></tr>`).join('')}
      <tr class="xtot"><td>Total do contrato</td><td class="r">${brl(c.contratado)}</td><td class="r">${brl(c.executado)}</td><td class="r">${brl(c.medido)}</td><td></td><td class="r">${nf(c.pct_exec)}%</td></tr></tbody></table></div>`).join('') || '<div class="xs-b xmini">Sem contrato nesta obra.</div>'}
    ${o.medicoes.length ? `<div class="xs-b" style="padding-bottom:4px"><b>Medições</b></div><div class="xt-w"><table class="xt"><thead><tr><th>Nº</th><th>Período</th><th>Situação</th><th class="r">Valor</th></tr></thead><tbody>
      ${o.medicoes.map(m => `<tr><td>${esc(m.numero || '')}</td><td>${fd(m.de)} a ${fd(m.ate)}</td><td>${esc(m.status)}</td><td class="r">${brl(m.valor)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="xs-f">Diário de obra: ${plural(o.producao.dias, 'dia trabalhado', 'dias trabalhados')}${o.producao.dias ? `, média de ${nf(o.producao.pessoas_media)} pessoas por dia (${fd(o.producao.primeiro)} a ${fd(o.producao.ultimo)})` : ''}
      · FVS: ${o.qualidade.aprovadas} de ${o.qualidade.total} aprovadas${o.qualidade.abertas ? `, ${o.qualidade.abertas} em aberto` : ''}${o.frentes.length ? ' · Frentes: ' + o.frentes.map(f => esc(f.nome) + ' ' + nf(f.pct) + '%').join(', ') : ''}</div>`);
  view(`<div class="xp" id="epRel">
    ${epCab(`<a href="#/emp">Empreiteiros</a> / <a href="#/emp/${enc(E.codigo)}">${esc(E.nome)}</a>`, 'Relatório do empreiteiro', `<span>${esc(E.razao || E.nome)}${E.doc ? ' · ' + esc(E.doc) : ''}</span><span>${obra ? 'uma obra' : 'todas as obras'}</span><span>gerado em ${esc(R.gerado_em)}</span>`,
      `<button class="btn sec" id="epPdf">${ic('download')} PDF</button>`)}
    <div class="xm">
      <div><small>Contratado</small><b>${brl(T.contratado)}</b><span>${plural(R.obras.length, 'obra', 'obras')}</span></div>
      <div><small>Medido</small><b>${brl(T.medido)}</b></div>
      <div><small>Pago</small><b class="ok">${brl(T.pago)}</b><span>${T.pago_cliente ? brl(T.pago_cliente) + ' pelo cliente' : 'pela Size'}</span></div>
      <div><small>A pagar</small><b class="${T.a_pagar ? 'warn' : ''}">${brl(T.a_pagar)}</b></div>
      <div><small>Dias no diário</small><b>${nf(T.dias)}</b></div>
    </div>
    ${R.obras.map(obraHtml).join('') || epVazio('Sem obras para mostrar.')}
    ${epSec('Documentação', '', epSit(R.situacao), `<div class="xt-w"><table class="xt"><thead><tr><th>Documento</th><th>De quem</th><th>Validade</th><th>Situação</th></tr></thead><tbody>
      ${R.documentos.map(d => `<tr><td>${esc(d.tipo)}</td><td>${esc(d.funcionario_nome || 'Empresa')}</td><td>${epVal(d.validade)}</td><td>${epDocSit(d)}</td></tr>`).join('')}
      ${R.faltam.map(x => `<tr><td>${esc(x.tipo)}</td><td>${esc(x.nome)}</td><td>—</td><td><span class="xst warn">Faltando</span></td></tr>`).join('')}</tbody></table></div>`)}
  </div>`);
  $('#epPdf').onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const html = $('#epRel').cloneNode(true); $$('.xh-a', html).forEach(x => x.remove());
      const blob = await pdfDeFolha(`<div class="xp" style="max-width:none">${html.innerHTML}</div>`, { cab: `${R.empresa} · Relatório do empreiteiro`, rod: `${E.nome} · ${R.gerado_em}` });
      baixarBlob(blob, `Relatorio ${E.nome}.pdf`); toast('PDF baixado.');
    } catch (x) { toast(x.message, 1); }
    b.disabled = false;
  };
}

/* ---------- técnico de segurança: página simples com a documentação dos empreiteiros desta obra ---------- */
const SG_API = { func: 'seg_func_salvar', doc: 'seg_doc_salvar', ver: 'seg_doc_ver' };
async function vSeg(qs) {
  titulo('Documentação dos empreiteiros');
  const R = await api('seg_lista'), L = R.empreiteiros, foco = new URLSearchParams(qs || '').get('e') || '';
  const F = e => Object.assign({}, e, { tipos: R.tipos, nivel: 'Gerir', api: SG_API });
  const tot = k => L.reduce((t, e) => t + (k === 'faltam' ? e.faltam.length : e[k]), 0);
  const empDocs = e => R.tipos.filter(t => t.obr && t.esc === 'E').map(t => {
    const d = e.documentos.find(x => !x.funcionario && x.tipo === t.tipo);
    return `<div class="xit" style="grid-template-columns:minmax(0,1fr) auto auto"><div><b>${esc(t.tipo)}</b><span class="xorc" style="color:var(--mute)">${d ? epVal(d.validade) + (d.validade ? ' · ' + epDias(d.validade) : '') : 'não guardado'}</span></div>
      ${d ? epDocSit(d) : '<span class="xst warn">Faltando</span>'}${d && d.arquivo ? `<button type="button" class="xlink" data-sver="${esc(d.id)}">${ic('eye')}</button>` : '<span></span>'}</div>`;
  }).join('');
  const bloco = e => {
    const at = e.funcionarios.filter(f => f.ativo);
    return `<section class="xs" id="sg-${esc(e.codigo)}"><div class="xs-h"><h2>${esc(e.nome)}</h2>${epSit(e.situacao)}<div class="xs-a">
        <button type="button" class="btn sec" data-sfn="${esc(e.codigo)}">${ic('plus')} Funcionário</button>
        <button type="button" class="btn" data-sdoc="${esc(e.codigo)}">${ic('upload')} Guardar documento</button></div></div>
      <div class="xs-b">
        ${e.responsavel || e.telefone ? `<p class="xmini" style="margin:0 0 10px">${esc(e.responsavel)}${e.telefone ? ' · ' + esc(e.telefone) : ''}</p>` : ''}
        ${at.length ? `<div class="xt-w"><table class="xt"><thead><tr><th>Funcionário</th><th>Função</th><th>Documentos</th><th></th></tr></thead><tbody>
          ${at.map(f => `<tr><td><b>${esc(f.nome)}</b>${f.cpf ? `<small class="nw" style="display:block;color:var(--mute)">${esc(f.cpf)}</small>` : ''}</td><td>${esc(f.funcao || '—')}</td><td>${epSit(f.situacao)}</td>
            <td class="r"><button type="button" class="xlink" data-sf="${esc(e.codigo)}|${esc(f.id)}">Abrir</button></td></tr>`).join('')}</tbody></table></div>`
          : epVazio('Nenhum funcionário cadastrado', 'Cadastre quem vai trabalhar na obra.')}
        <details style="margin-top:12px"><summary class="xmini">Documentos da empresa</summary><div class="xitens" style="margin-top:8px">${empDocs(e)}</div></details>
      </div></section>`;
  };
  view(`<div class="xp">${epCab(esc(obraAtual()?.nome || 'Obra'), 'Documentação dos empreiteiros', '<span>funcionários e documentos de quem trabalha nesta obra</span>', '')}
    <div class="xm"><div><small>Empreiteiros</small><b>${L.length}</b></div><div><small>Vencidos</small><b>${tot('vencidos')}</b></div>
      <div><small>Vencendo em ${R.aviso_dias} dias</small><b>${tot('vencendo')}</b></div><div><small>Faltando</small><b>${tot('faltam')}</b></div></div>
    ${L.length ? L.map(bloco).join('') : epVazio('Nenhum empreiteiro nesta obra ainda', 'O setor de empreiteiros liga os empreiteiros à obra; depois eles aparecem aqui.')}</div>`);
  const achar = c => L.find(e => e.codigo === c);
  document.querySelectorAll('[data-sfn]').forEach(b => { b.onclick = () => epFormFunc(F(achar(b.dataset.sfn))); });
  document.querySelectorAll('[data-sdoc]').forEach(b => { b.onclick = () => sgEscolherDoc(F(achar(b.dataset.sdoc))); });
  document.querySelectorAll('[data-sf]').forEach(b => { b.onclick = () => { const [c, id] = b.dataset.sf.split('|'), e = F(achar(c)); epFuncionario(e, e.funcionarios.find(f => f.id === id)); }; });
  document.querySelectorAll('[data-sver]').forEach(b => { b.onclick = () => epVerDoc('seg_doc_ver', { id: b.dataset.sver }); });
  const alvo = foco && document.getElementById('sg-' + foco);
  if (alvo) alvo.scrollIntoView({ block: 'start' });
}
/* guardar documento: primeiro diz de quem é (empresa ou um funcionário) */
function sgEscolherDoc(F) {
  const at = F.funcionarios.filter(f => f.ativo), falta = id => F.faltam.some(x => x.funcionario === id);
  modal('Guardar documento · ' + esc(F.nome), `<label>De quem é o documento?<select name="quem"><option value="">Da empresa</option>${at.map(f => `<option value="${esc(f.id)}">${esc(f.nome)}${falta(f.id) ? ' · falta documento' : ''}</option>`).join('')}</select></label>`,
    { ok: 'Continuar', onOk: async f => { const q = f.quem.value; setTimeout(() => epFormDoc(F, q), 0); } });
}

ROTAS.push([/^#\/seg(?:\?(.*))?$/, vSeg], [/^#\/emp(?:\?(.*))?$/, vEmp], [/^#\/emp\/([^/?]+)\/relatorio(?:\?(.*))?$/, vEmpRel], [/^#\/emp\/([^/?]+)(?:\?(.*))?$/, vEmpFicha]);
