/* Portal do cliente: o cliente acompanha a obra dele, só leitura, com a cor, o nome e o ícone do empreendimento.
 * Abre pelo endereço próprio (c/<slug>/, que define window.CLIENTE) ou pelo app normal quando quem entra é usuário de cliente.
 * O servidor só devolve o que o cliente pode ver (rotas cli_*); aqui é só a apresentação. */
Object.assign(IC, {
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  pdf: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15h6M9 18h4'
});
if (!IC.chart) IC.chart = 'M3 3v18h18M7 16l4-4 3 3 6-6';
const PC = { fotos: new Map() };
/* no endereço próprio (c/<slug>/) a página usa <base href="../../"> para achar os arquivos do app; com isso um link "#/c/…"
 * iria para a raiz do site (o app da Size). Os links de tela trocam só o "#" do endereço atual. */
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || !document.querySelector('base') || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  location.hash = a.getAttribute('href');
}, true);

/* cor do cliente: escurece cores claras demais para o texto continuar legível sobre o branco (contraste ≥ 4,5) */
function pcCor(hex) {
  let c = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex : '#1D6F5F';
  const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const esc = (h, f) => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
  for (let k = 0; k < 20 && lum(c) > 0.18; k++) c = esc(c, 0.9);
  return c.toUpperCase();
}
function pcClaro(hex, a) { const n = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return '#' + n.map(x => Math.round(x * a + 255 * (1 - a)).toString(16).padStart(2, '0')).join(''); }
/* segunda cor (faixas, topo, destaques): a do cadastro ou um tom escuro da principal */
function pcCor2(cor, cor2) {
  if (/^#[0-9a-f]{6}$/i.test(cor2 || '')) return cor2.toUpperCase();
  const n = parseInt(pcCor(cor).slice(1), 16), k = (v, b) => Math.round(b * 0.85 + v * 0.15).toString(16).padStart(2, '0');   // quase preto com um toque da cor principal
  return ('#' + k(n >> 16 & 255, 17) + k(n >> 8 & 255, 20) + k(n & 255, 24)).toUpperCase();
}
function pcTema(cor, cor2) {
  const c = pcCor(cor), r = document.documentElement.style, c2 = pcCor2(cor, cor2);
  [['--pc', c], ['--pc2', c2], ['--pc2-l', pcClaro(c2, 0.08)], ['--pc-l', pcClaro(c, 0.1)], ['--navy', c], ['--navy2', c], ['--teal', c], ['--teal-l', pcClaro(c, 0.1)], ['--bg', '#F6F7F9']].forEach(([k, v]) => r.setProperty(k, v));
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = c;
  document.body.classList.add('portal');
}
const pcCli = () => (S.sess && S.sess.cliente) || window.CLIENTE || {};
/* empreendimentos do cliente e o escolhido (PC.obra, lembrado no aparelho); sessão antiga sem a lista = a obra única */
const pcEmps = () => { const C = pcCli(); return C.empreendimentos || (C.obra ? [{ id: '', nome: C.obra_nome || C.nome, modulos: C.modulos || [], tipo: '' }] : []); };
const pcEmp = () => { const L = pcEmps(); return L.find(e => e.id === PC.obra) || L[0] || null; };
const pcVarios = () => pcEmps().length > 1;
const pcTem = m => ((pcEmp() || {}).modulos || []).includes(m);
/* chamadas da obra levam o empreendimento escolhido */
const pcApi = (acao, d) => api(acao, Object.assign(pcEmp() && pcEmp().id ? { obra: pcEmp().id } : {}, d || {}));
function pcEscolher(id) {
  if (!pcEmps().some(e => e.id === id) || PC.obra === id) return;
  PC.obra = id; LS.set('pc_obra', id); PC.fotos.clear();
  pcNav();
}
const pcData = s => s && /^\d{2}\/\d{2}\/\d{4}/.test(s) ? String(s).slice(0, 10) : s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '';
const pcPct = n => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('pt-BR') + '%';
const PC_SIT = { concluida: ['Concluída', 'ok'], concluido: ['Concluída', 'ok'], atrasada: ['Atrasada', 'err'], atrasado: ['Atrasada', 'err'], atencao: ['Atenção', 'warn'], risco: ['Atenção', 'warn'],
  a_iniciar: ['A iniciar', ''], nao_iniciado: ['A iniciar', ''], adiantada: ['Adiantada', 'ok'], em_dia: ['Em dia', 'ok'], no_prazo: ['Em dia', 'ok'], sem_datas: ['Sem datas', ''] };
const pcSit = s => { const x = PC_SIT[s] || [s ? String(s).replace(/_/g, ' ') : '', '']; return x[0] ? `<span class="pc-chip ${x[1]}">${esc(x[0])}</span>` : ''; };
function pcBarra(prev, exec) { return `<div class="pc-bar"><i style="width:${Math.min(100, prev || 0)}%" class="prev"></i><i style="width:${Math.min(100, exec || 0)}%"></i></div>`; }
/* anel de andamento: executado (cor do cliente) com a marca do previsto */
function pcAnel(exec, prev, n) {
  n = n || 132;
  const r = 52, C = 2 * Math.PI * r, e = Math.min(100, exec || 0), p = Math.min(100, prev || 0), ang = p / 100 * 2 * Math.PI - Math.PI / 2;
  return `<svg class="pc-anel" viewBox="0 0 132 132" width="${n}" height="${n}" role="img" aria-label="Executado ${pcPct(exec)}, previsto ${pcPct(prev)}">
    <circle cx="66" cy="66" r="${r}" class="fundo"/><circle cx="66" cy="66" r="${r}" class="feito" stroke-dasharray="${(e / 100 * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 66 66)"/>
    ${p ? `<circle cx="${(66 + r * Math.cos(ang)).toFixed(1)}" cy="${(66 + r * Math.sin(ang)).toFixed(1)}" r="5" class="prev"/>` : ''}
    <text x="66" y="64" text-anchor="middle" class="v">${pcPct(exec)}</text><text x="66" y="84" text-anchor="middle" class="t">executado</text></svg>`;
}
/* assinatura da Size: o app tem a marca do empreendimento, mas é uma plataforma da Size */
const pcAssina = cl => `<div class="pc-size ${cl || ''}"><img src="logo.png" alt="Size Engenharia"><span>Plataforma <b>Size Engenharia</b></span></div>`;
const pcRs = v => brl(v);
const pcIcone = C => C.slug && (C.publicado || window.CLIENTE) ? 'c/' + esc(C.slug) + '/icon-192.png' + (C.v || (window.CLIENTE || {}).v ? '?v=' + esc(C.v || window.CLIENTE.v) : '') : 'icon-192.png';
/* logo da empresa do cliente (quando publicada); sem ela, o ícone do app */
/* logo com fundo próprio (cantos opacos) dispensa a moldura branca que protege logos transparentes no fundo escuro */
document.addEventListener('load', e => {
  const im = e.target;
  if (!im || im.tagName !== 'IMG' || !im.classList.contains('pc-logo') || !im.naturalWidth) return;
  try {
    const w = im.naturalWidth, h = im.naturalHeight, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d');
    x.drawImage(im, 0, 0);
    const cantos = [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]].map(([a, b]) => x.getImageData(Math.max(0, a), Math.max(0, b), 1, 1).data[3]);
    im.classList.toggle('pc-logo-cheio', cantos.every(v => v > 230));
  } catch (err) { /* imagem de outro endereço: mantém a moldura */ }
}, true);
const pcLogo = (C, cl) => C.logo ? `<img class="pc-logo ${cl || ''}" src="${esc(C.logo)}" alt="${esc(C.nome || '')}">` : `<img src="${pcIcone(C)}" alt="">`;

/* ---------- login com a marca do empreendimento ---------- */
function portalLogin(msg) {
  const C = window.CLIENTE || {};
  pcTema(C.cor, C.cor2);
  document.title = C.nome || 'Acompanhamento da obra';
  $('#raiz').innerHTML = `<div class="pc-login" ${C.capa ? `style="background-image:url('${esc(C.capa)}')"` : ''}><form class="card" id="f">
    <div class="pc-login-h ${C.logo ? 'com-logo' : ''}">${C.logo ? `<img class="pc-logo" src="${esc(C.logo)}" alt="${esc(C.nome || '')}">` : `<img src="${pcIcone(C)}" alt="">`}<div><b>${esc(C.nome || '')}</b><small>Acompanhamento de obras e orçamentos</small></div></div>
    ${msg ? `<div class="aviso warn">${esc(msg)}</div>` : ''}
    <label>Usuário ou e-mail<input name="login" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
    <label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
    <button class="btn full">Entrar</button><button type="button" class="linkbtn esqueci" data-esqueci>Esqueci minha senha</button>${botaoInstalar('no-login')}${pcAssina()}</form></div>`;
  ligarEsqueci();
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, b = $('button', f);
    b.disabled = true; b.textContent = 'Entrando…';
    try {
      const d = await api('login', { login: f.login.value, senha: f.senha.value });
      if (!d.cliente) throw new Error('Este acesso é da equipe da Size: entre pelo app da Size.');
      S.token = d.token; LS.set('cs_token', d.token);
      S.sess = d; LS.set('cs_sess', JSON.stringify(d));
      iniciar();
    } catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Entrar'; }
  };
}

/* ---------- estrutura: topo com a marca, conteúdo e menu de baixo ---------- */
function portalIniciar() {
  const C = pcCli();
  pcTema(C.cor, C.cor2);
  document.title = C.nome;
  PC.obra = LS.get('pc_obra') || '';
  // celular: topo + menu embaixo; computador: menu à esquerda com a marca (o mesmo <nav>, arrumado pelo CSS)
  $('#raiz').innerHTML = `<div class="pc-shell">
    <header class="pc-top">${pcLogo(C)}<div><b>${esc(C.nome)}</b><small id="titulo"></small></div><span id="pcObraTopo"></span><span class="pc-selo">por Size Engenharia</span></header>
    <nav class="pc-nav"></nav>
    <main class="view pc-view" id="view"></main>
    <footer class="pc-rod">${pcAssina()}<small>Acompanhamento de obras e orçamentos · dados da obra mantidos pela Size Engenharia</small></footer></div>`;
  pcNav();
  if (!/^#\/c(\/|$)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#/c');
  portalRotear();
  if (typeof pushSincronizar === 'function') pushSincronizar();
}
/* menu: as abas da obra seguem o empreendimento escolhido (cada um tem o seu tipo); com mais de um, o seletor fica no menu */
/* duas áreas: a PRINCIPAL (do cliente: início, orçamentos — que são gerais, de nenhuma obra —, enviar arquivos e conta) e a da OBRA
 * (só os processos da obra aberta: painel, cronograma, diário, qualidade, financeiro, documentos, relatórios). Orçamentos não aparece
 * dentro da obra, para o cliente não achar que é daquela obra; para ver, ele volta à área principal. */
const PC_OBRA_H = /^#\/c\/(obra\/|compras|compra\/|cronograma|diario|qualidade|financeiro|documentos|relatorios|rel\/|contrataca|assinatura)/;
const pcNaObra = () => !!pcEmp() && PC_OBRA_H.test(location.hash || '');
function pcNav() {
  const C = pcCli(), E = pcEmp(), ob = !!E, orc = C.ve_orcamentos !== false && (!ob || C.orcamentos > 0), vs = pcVarios(), naObra = pcNaObra();
  PC.modo = naObra ? 'obra' : 'principal';
  const nav = naObra
    ? [['#/c', 'Início', 'back', true, 'pc-voltar'], ['#/c/obra/' + enc(E.id || '_'), 'Painel', 'grid', true], ['#/c/compras', 'Compras', 'cart', pcTem('compras')], ['#/c/contratacoes', 'Contratações', 'send', pcTem('contratacoes')], ['#/c/assinaturas', 'Assinaturas', 'pen', ['contratacoes', 'financeiro', 'documentos'].some(pcTem)], ['#/c/cronograma', 'Cronograma', 'cal', pcTem('cronograma')], ['#/c/diario', 'Diário', 'camera', pcTem('diario')],
      ['#/c/qualidade', 'Qualidade', 'shield', pcTem('fvs')], ['#/c/financeiro', 'Financeiro', 'money', pcTem('financeiro')], ['#/c/documentos', 'Documentos', 'book', pcTem('documentos')],
      ['#/c/relatorios', 'Relatórios', 'pdf', pcTem('cronograma') || pcTem('diario') || pcTem('financeiro')]].filter(x => x[3])
    : [['#/c', 'Início', 'home', true], ['#/c/orcamentos', 'Orçamentos', 'file', orc], ['#/c/enviar', 'Enviar', 'upload', true], ['#/c/conta', 'Conta', 'user', true]].filter(x => x[3]);
  const n = $('.pc-nav');
  if (!n) return;
  $('.pc-shell').classList.toggle('muitos', nav.length > 5);
  $('.pc-shell').classList.toggle('na-obra', naObra);
  const lnk = ([h, t, i, , cl]) => `<a href="${h}" data-h="${h}" class="${cl || ''}">${ic(i)}<span>${cl === 'pc-voltar' ? '<i class="pc-vcel">Início</i><i class="pc-vpc">Área principal</i>' : t}</span></a>`;
  n.innerHTML = `<div class="pc-marca">${pcLogo(C)}<div><b>${esc(C.nome)}</b><small>${esc(C.empresa || '')}</small></div></div>
    ${naObra ? lnk(nav[0]) + `<div class="pc-nav-obra">${vs ? `<button type="button" class="pc-obra-sel lado" data-trocar>${ic('building')}<span><small>Obra</small><b>${esc(E.nome)}</b></span>${ic('chevron')}</button>`
        : `<div class="pc-obra-tit">${ic('building')}<span><small>Obra</small><b>${esc(E.nome)}</b></span></div>`}</div>` + nav.slice(1).map(lnk).join('')
      : nav.map(lnk).join('') + (ob ? `<div class="pc-nav-obras"><small>Obras</small>${pcEmps().map(e => `<a href="#/c/obra/${enc(e.id || '_')}" data-h="#/c/obra/${enc(e.id || '_')}">${ic('building')}<span>${esc(e.nome)}</span></a>`).join('')}</div>` : '')}
    ${pcAssina('lado')}`;
  // celular: dentro da obra, o seletor de obra fica no topo
  $('#pcObraTopo').innerHTML = vs && naObra ? `<button type="button" class="pc-obra-sel topo" data-trocar title="Trocar de obra">${esc(E.sigla || E.nome)} ▾</button>` : '';
  pcMarcarNav();
  // celular: esmaece a borda direita do menu enquanto houver mais abas para a direita (some no fim)
  const fim = () => n.classList.toggle('mais', n.scrollWidth - n.scrollLeft - n.clientWidth > 6);
  n.onscroll = fim; window.onresize = fim; fim();
  $$('[data-trocar]').forEach(b => { b.onclick = pcTrocar; });
}
function pcMarcarNav() {
  const h = location.hash || '#/c', hn = /^#\/c\/rel\//.test(h) ? '#/c/relatorios' : h;
  $$('.pc-nav a').forEach(a => a.classList.toggle('on', a.dataset.h === '#/c' ? hn === '#/c' : hn.indexOf(a.dataset.h.replace(/s$/, '')) === 0));
  // celular: a aba aberta fica visível no menu de baixo (que rola de lado quando tem muitas)
  const on = $('.pc-nav a.on'); if (on && innerWidth < 1000) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
/* trocar de empreendimento sem voltar ao início: fica na mesma aba se o outro também tiver */
function pcTrocar() {
  modal('Empreendimentos', `<div class="pc-troca">${pcEmps().map(e => `<button type="button" class="pc-lin ${e.id === (pcEmp() || {}).id ? 'on' : ''}" data-ob="${esc(e.id)}"><span><b>${esc(e.nome)}</b><br><small>${esc(e.tipo || '')}${e.endereco ? ' · ' + esc(e.endereco) : ''}</small></span>${ic('chevron')}</button>`).join('')}</div>`, { semRodape: true });
  $$('#modal [data-ob]').forEach(b => { b.onclick = () => {
    fecharModal(); pcEscolher(b.dataset.ob);
    const aba = (location.hash.match(/^#\/c\/(compras|cronograma|diario|qualidade|financeiro|documentos|relatorios)/) || [])[1], mod = { compras: 'compras', cronograma: 'cronograma', diario: 'diario', qualidade: 'fvs', financeiro: 'financeiro', documentos: 'documentos' }[aba];
    const ir = aba && (aba === 'relatorios' ? (pcTem('cronograma') || pcTem('diario') || pcTem('financeiro')) : pcTem(mod)) ? '#/c/' + aba : '#/c/obra/' + enc(b.dataset.ob);
    if (location.hash === ir) portalRotear(); else location.hash = ir;
  }; });
}
async function portalRotear() {
  if (!$('.pc-shell')) return;
  // aviso do sino de outro empreendimento: "…?o=<obra>" escolhe a obra e sai do endereço
  const mo = (location.hash || '').match(/^(#\/c[^?]*)\?o=([\w-]+)$/);
  if (mo) { pcEscolher(decodeURIComponent(mo[2])); history.replaceState(null, '', location.pathname + location.search + mo[1]); }
  const h = location.hash || '#/c', id = ++rotaN;
  // entrou ou saiu de uma obra: o menu troca de área (principal × obra)
  const mob = h.match(/^#\/c\/obra\/([\w-]+)$/);
  if (mob && mob[1] !== '_') pcEscolher(mob[1]);
  if (PC.modo !== (pcNaObra() ? 'obra' : 'principal')) pcNav(); else pcMarcarNav();
  fecharModal();
  const R = [[/^#\/c$/, pcInicio], [/^#\/c\/obra\/([\w-]+)$/, pcObra], [/^#\/c\/relatorios$/, pcRels], [/^#\/c\/rel\/andamento\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/, pcRelAnd],
    [/^#\/c\/rel\/rdo\/(\d{4}-\d{2}-\d{2})$/, pcRelRdo], [/^#\/c\/rel\/financeiro$/, pcRelFin], [/^#\/c\/orcamentos$/, pcOrcs], [/^#\/c\/orcamento\/([\w-]+)$/, pcOrc], [/^#\/c\/cronograma$/, pcCrono], [/^#\/c\/diario$/, pcDiarios], [/^#\/c\/diario\/(\d{4}-\d{2}-\d{2})$/, pcDiario],
    [/^#\/c\/qualidade$/, pcFvs], [/^#\/c\/financeiro$/, pcFin], [/^#\/c\/documentos$/, pcDocs], [/^#\/c\/compras$/, pcCompras], [/^#\/c\/contratacoes$/, pcCtcs], [/^#\/c\/contratacao\/([\w-]+)$/, pcCtc], [/^#\/c\/assinaturas$/, pcAssLista], [/^#\/c\/assinatura\/([\w-]+)$/, pcAss], [/^#\/c\/compra\/([\w-]+)$/, pcCompra], [/^#\/c\/enviar$/, pcEnviar], [/^#\/c\/conta$/, pcConta]];
  const r = R.find(([re]) => re.test(h));
  if (!r) { location.hash = '#/c'; return; }
  carregandoView();
  try { await r[1](...h.match(r[0]).slice(1)); }
  catch (e) { if (id === rotaN && S.token) view(`<div class="aviso erro">${esc(e.message)}</div><button class="btn sec" data-acao="rotear">Tentar de novo</button>`); }
  window.scrollTo(0, 0);
}
const pcTit = t => { const e = $('#titulo'); if (e) e.textContent = t; };

/* foto (miniatura) carregada depois que a tela aparece, uma de cada vez */
async function pcFotos(raiz) {
  for (const el of $$('[data-pcfoto]', raiz || document)) {
    const id = el.dataset.pcfoto;
    try {
      if (!PC.fotos.has(id)) PC.fotos.set(id, 'data:image/jpeg;base64,' + (await pcApi('cli_foto', { id, mini: 1 })).b64);
      el.style.backgroundImage = `url('${PC.fotos.get(id)}')`; el.classList.add('ok');
    } catch (e) { el.classList.add('falha'); }
  }
}
async function pcPdf(acao, id) {
  const w = window.open('', '_blank');
  try {
    const r = await pcApi(acao, { id }), bin = atob(r.b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime || 'application/pdf') }));
    if (w) w.location = url; else location.href = url;
  } catch (e) { if (w) w.close(); toast(e.message, 1); }
}

/* ---------- telas ---------- */
const pcHero = (C, titulo, sub, lado, capa, cl) => `<section class="pc-hero ${capa ? 'com-capa' : ''} ${cl || ''}" ${capa ? `style="--capa:url('${esc(capa)}')"` : ''}>
    <div class="pc-hero-t"><small>${esc(C.empresa || C.nome || '')}</small><h1>${esc(titulo)}</h1><span>${sub}</span></div>${lado || ''}</section>`;
const pcOrcCard = L => L.length ? `<a class="pc-card pc-lnk" href="#/c/orcamentos"><div class="pc-k">${ic('file')} Orçamentos</div>${L.slice(0, 3).map(o => `<div class="pc-lin"><span><b>${esc(o.rotulo)}</b> ${esc(o.empreendimento || '')}${o.respostas ? ` <span class="pc-chip ok">${o.respostas} resposta${o.respostas > 1 ? 's' : ''}</span>` : ''}</span>${pcStOrc(o)}</div>`).join('')}</a>` : '';
/* foto de cada empreendimento (a do cadastro ou a do último diário liberado), depois que a tela aparece */
async function pcEmpFotos() {
  for (const el of $$('[data-empfoto]')) {
    const k = 'emp|' + el.dataset.empfoto;
    try {
      if (!PC.fotos.has(k)) { const r = await api('cli_emp_foto', { obra: el.dataset.empfoto }); PC.fotos.set(k, r.b64 ? 'data:image/jpeg;base64,' + r.b64 : ''); }
      if (PC.fotos.get(k)) { el.style.setProperty('--capa', `url('${PC.fotos.get(k)}')`); el.classList.add('com-capa'); }
    } catch (e) { /* fica com a cor */ }
  }
}
async function pcInicio() {
  pcTit('');
  const E = pcEmps();
  if (E.length === 1) return pcObra(E[0].id);
  const d = await api('cli_inicio'), C = Object.assign({}, pcCli(), d.cliente), orcs = pcOrcCard(d.orcamentos || []);
  if (!d.empreendimentos && C.ve_orcamentos === false) {
    // acesso só de obra (ex.: engenheiro) e o cliente ainda sem obra: nada de orçamentos
    view(pcHero(C, 'Olá, ' + (S.sess.usuario.nome || '').split(' ')[0], 'Acompanhamento de obras da Size Engenharia para ' + esc(C.nome) + '.', '', C.capa || (window.CLIENTE || {}).capa || '')
      + `<div class="pc-grade"><section class="pc-card"><div class="pc-k">${ic('building')} Obras</div><div>Assim que a obra começar, você acompanha por aqui o andamento, o cronograma, o diário com as fotos e a qualidade (FVS).</div></section></div>`);
    return;
  }
  if (!d.empreendimentos) {
    view(pcHero(C, 'Olá, ' + (S.sess.usuario.nome || '').split(' ')[0], 'Acompanhe aqui os orçamentos da Size Engenharia para ' + esc(C.nome) + '.', '', C.capa || (window.CLIENTE || {}).capa || '')
      + `<div class="pc-grade">${orcs || '<section class="pc-card"><div class="pc-k">Orçamentos</div><div>Assim que a Size enviar um orçamento, ele aparece aqui para você analisar, comentar e aceitar.</div></section>'}
        <section class="pc-card"><div class="pc-k">${ic('check')} Como funciona</div><ol class="pc-passos"><li>Você recebe o orçamento e analisa item a item.</li><li>Deixa suas considerações: incluir, retirar, mudar quantidade ou tirar dúvidas.</li><li>A Size responde e envia a revisão.</li><li>Fechou? Aceite pelo app. Depois você acompanha a obra por aqui.</li></ol></section></div>`);
    return;
  }
  // vários empreendimentos: um cartão para cada, com a foto, o tipo e o andamento
  view(`<div class="pc-boas">${C.logo ? `<img class="pc-logo" src="${esc(C.logo)}" alt="">` : ''}<div><small>${esc(C.empresa || C.nome)}</small><h1>Olá, ${esc((S.sess.usuario.nome || '').split(' ')[0])}</h1><span>${d.empreendimentos.length} empreendimentos acompanhados pela Size Engenharia</span></div></div>
    <div class="pc-emps">${d.empreendimentos.map(e => { const A = e.andamento || {};
      return `<a class="pc-emp" href="#/c/obra/${enc(e.id)}"><div class="pc-emp-f" data-empfoto="${esc(e.id)}"><span class="pc-chip">${esc(e.tipo || '')}</span><b>${esc(e.sigla || '')}</b></div>
        <div class="pc-emp-t"><b>${esc(e.nome)}</b><small>${esc(e.endereco || '')}</small>
        ${A.erro ? '<small class="mute">andamento indisponível</small>' : `${pcBarra(A.pct_prev, A.pct_exec)}<div class="pc-lin"><small><b>${pcPct(A.pct_exec)}</b> executado · previsto ${pcPct(A.pct_prev)}</small>${A.prazo ? '' : `<small>${A.fim ? 'término ' + pcData(A.fim) : ''}</small>`}</div>${prazoHtml(A.prazo)}`}</div></a>`; }).join('')}</div>
    ${orcs ? `<div class="pc-grade">${orcs}</div>` : ''}`);
  pcEmpFotos();
}
/* painel de um empreendimento: andamento, último diário, financeiro, próximas etapas e os orçamentos ligados a ele */
async function pcObra(id) {
  if (id) pcEscolher(id);
  const E = pcEmp();
  pcTit(pcVarios() ? 'Painel da obra' : '');
  const d = await pcApi('cli_inicio'), A = d.andamento, C = Object.assign({}, pcCli(), d.cliente);
  view((pcVarios() ? `<a class="linkbtn" href="#/c">${ic('back')} Todos os empreendimentos</a>` : '')
    + pcHero(C, d.obra.nome || C.nome, (E && E.tipo ? esc(E.tipo) + ' · ' : '') + (A.fim ? 'término previsto ' + pcData(A.fim) : 'acompanhamento da obra'), `<div class="pc-hero-anel">${pcAnel(A.pct_exec, A.pct_prev)}<small>previsto para hoje: <b>${pcPct(A.pct_prev)}</b></small></div>`, '', '').replace('<section class="pc-hero', `<section data-empfoto="${esc(d.obra.id)}" class="pc-hero`)
    + (d.assinaturas ? `<a class="pc-card pc-lnk pc-cp-alerta" href="#/c/assinaturas">${ic('pen')}<span><b>${d.assinaturas > 1 ? d.assinaturas + ' documentos esperam' : 'Um documento espera'} a sua assinatura</b><small>Leia e assine aqui no portal</small></span>${ic('chevron')}</a>` : '')
    + (d.contratacoes ? `<a class="pc-card pc-lnk pc-cp-alerta" href="#/c/contratacoes">${ic('send')}<span><b>${d.contratacoes > 1 ? d.contratacoes + ' contratações esperam' : 'Uma contratação espera'} a sua aprovação</b><small>Compare as propostas dos empreiteiros e aprove</small></span>${ic('chevron')}</a>` : '')
    + (d.compras ? `<a class="pc-card pc-lnk pc-cp-alerta" href="#/c/compras">${ic('cart')}<span><b>${d.compras} ${d.compras > 1 ? 'compras esperam' : 'compra espera'} a sua autorização</b><small>Veja os orçamentos e escolha o fornecedor</small></span>${ic('chevron')}</a>` : '')
    + `<div class="pc-grade">
    ${d.prazo ? `<section class="pc-card"><div class="pc-k">${ic('cal')} Prazo da obra</div>${prazoHtml(d.prazo)}</section>` : ''}
    ${d.diario !== undefined ? (d.diario ? `<a class="pc-card pc-lnk" href="#/c/diario/${d.diario.data}"><div class="pc-k">Último diário · ${pcData(d.diario.data)}${d.diario.condicao ? ' · ' + esc(d.diario.condicao.toLowerCase()) : ''}</div>
      ${d.diario.foto ? `<div class="pc-fotos"><div class="pc-foto" data-pcfoto="${esc(d.diario.foto)}"></div></div>` : ''}
      <div>${d.diario.servicos.slice(0, 3).map(esc).join(' · ') || 'Sem serviços lançados'}${d.diario.servicos.length > 3 ? ' · +' + (d.diario.servicos.length - 3) : ''}</div></a>`
      : '<section class="pc-card"><div class="pc-k">Diário de obra</div><div>Os registros aparecem aqui assim que a equipe liberar.</div></section>') : ''}
    ${d.financeiro ? `<a class="pc-card pc-lnk" href="#/c/financeiro"><div class="pc-k">Financeiro</div><div class="pc-grid2"><div><small>Contratado</small><b>${brl(d.financeiro.contratado)}</b></div><div><small>Pago</small><b>${brl(d.financeiro.pago)}</b></div></div>
      ${d.medicao ? `<div class="pc-k" style="margin-top:6px">Última medição: ${esc(d.medicao.numero || '')} · ${esc(d.medicao.empreiteiro)} · ${brl(d.medicao.valor)} · ${esc(d.medicao.status.toLowerCase())}</div>` : ''}</a>` : ''}
    ${d.proximas.length ? `<section class="pc-card"><div class="pc-k">${ic('cal')} Próximas etapas</div>${d.proximas.map(p => `<div class="pc-lin"><span>${esc(p.nome)}</span><small>inicia ${pcData(p.ini)}</small></div>`).join('')}</section>` : ''}
    </div>`);
  pcEmpFotos().then(() => pcFotos());
}

/* ---------- compras da obra: a Size cota, o cliente escolhe o fornecedor e a condição e autoriza ---------- */
const PC_CP_SIT = { 'Para autorizar': 'warn', 'Autorizado · a caminho': 'ok', 'Recebido em parte': 'ok', 'Recebido': '', 'Recebido com falta': 'warn', 'Em cotação': '', 'Cancelada': 'err', 'Comprado pela Size': '' };
const pcCpChip = s => `<span class="pc-chip ${PC_CP_SIT[s] || ''}">${esc(s)}</span>`;
const pcCpItens = c => esc(c.itens.join(' · ')) + (c.n_itens > c.itens.length ? ` <small>+${c.n_itens - c.itens.length}</small>` : '');
async function pcCompras() {
  pcTit('Compras');
  const d = await pcApi('cli_compras'), L = d.compras, aut = L.filter(c => c.status === 'Aguardando cliente');
  // canceladas e as que a Size comprou por conta própria (depois de uma recusa) ficam à parte: não são autorizações dele
  const outra = c => c.status === 'Cancelado' || c.situacao === 'Comprado pela Size';
  const and = L.filter(c => c.status === 'Aprovado' && !outra(c)), fim = L.filter(c => c.status === 'Concluído' && !outra(c)), outras = L.filter(outra);
  const linha = c => `<a class="pc-cp-lin pc-lnk" href="#/c/compra/${enc(c.numero)}"><span class="pc-cp-ln1"><b>${esc(c.frente || c.numero)}</b>${pcCpChip(c.situacao)}</span>
      <span class="pc-cp-it">${pcCpItens(c)}</span>
      <span class="pc-cp-ln3">${c.cancelada ? `<span>${esc(c.fornecedor || c.numero)} · cancelada pela Size</span><s>${brl(c.cancelada.valor)}</s>`
        : c.fornecedor && c.valor ? `<span>${esc(c.fornecedor)} · ${esc(c.condicao)}</span><b>${brl(c.valor)}</b>` : `<span>${esc(c.numero)}</span>`}</span></a>`;
  view(`<section class="pc-cp-topo"><div><small>${esc((pcEmp() || {}).nome || '')}</small><h1>Compras da obra</h1><span>A Size cota com os fornecedores. Você escolhe e autoriza: a ordem de compra vai na hora.</span></div>
      <div class="pc-cp-nums"><div><b>${aut.length}</b><small>para autorizar</small></div><div><b>${and.length}</b><small>a caminho</small></div><div><b>${brl(d.total_autorizado)}</b><small>autorizado</small></div></div></section>
    ${aut.length ? `<h2 class="pc-sec">${ic('clock')} Esperando você</h2><div class="pc-cp-lista">${aut.map(c => `<a class="pc-card pc-lnk pc-cp-card" href="#/c/compra/${enc(c.numero)}">
        <div class="pc-cp-ln1"><span class="pc-cp-fr">${ic('building')} ${esc(c.frente || 'Obra')}</span>${pcCpChip('Para autorizar')}</div>
        ${c.motivo ? `<p class="pc-cp-mot">${esc(c.motivo)}</p>` : ''}
        <div class="pc-cp-it">${pcCpItens(c)}</div>
        <div class="pc-cp-ln3"><span>${c.n_orc} ${c.n_orc > 1 ? 'orçamentos' : 'orçamento'} · a partir de</span><b>${brl(c.menor)}</b></div>
        <span class="btn pc-cp-ir">Ver orçamentos e autorizar ${ic('chevron')}</span></a>`).join('')}</div>` : ''}
    ${and.length ? `<h2 class="pc-sec">${ic('truck')} Autorizadas</h2><section class="pc-card pc-cp-lins">${and.map(linha).join('')}</section>` : ''}
    ${fim.length ? `<h2 class="pc-sec">${ic('check')} Recebidas</h2><section class="pc-card pc-cp-lins">${fim.map(linha).join('')}</section>` : ''}
    ${outras.length ? `<h2 class="pc-sec">${ic('file')} Canceladas ou compradas pela Size</h2><section class="pc-card pc-cp-lins">${outras.map(linha).join('')}</section>` : ''}
    ${L.length ? '' : `<section class="pc-card pc-vazio">${ic('cart')}<b>Nenhuma compra por enquanto</b><span>Quando a Size precisar comprar material para a obra, os orçamentos aparecem aqui para você escolher e autorizar. Você recebe um aviso no celular.</span></section>`}`);
}
async function pcCompra(numero) {
  pcTit('Compra');
  const c = await pcApi('cli_compra', { numero }), O = c.orcamentos, aberto = c.status === 'Aguardando cliente';
  const menor = O.length ? Math.min(...O.map(o => o.menor)) : 0, A = c.andamento;
  const sel = { o: '', i: '' };
  const orc = (o, k) => `<section class="pc-card pc-cp-orc ${o.recomendado ? 'cp-rec' : ''}" data-orc="${esc(o.id)}">
      <div class="pc-cp-oh"><span class="pc-cp-pos">${k + 1}º</span><div><b>${esc(o.fornecedor)}</b><small>${o.prazo_entrega ? 'entrega em ' + esc(o.prazo_entrega) : ''}</small></div>
        <div class="pc-cp-tags">${k === 0 ? '<span class="pc-chip ok">mais barato</span>' : ''}${o.recomendado ? '<span class="pc-chip cp-rec">recomendado pela Size</span>' : ''}</div></div>
      <div class="pc-cp-ops">${o.opcoes.map(x => `<label class="pc-cp-op ${x.valor === menor ? 'menor' : ''}"><input type="radio" name="op" value="${esc(o.id)}|${x.i}" ${aberto ? '' : 'disabled'}>
        <span class="pc-cp-ot">${esc(x.texto)}${x.valor > menor ? `<small>+${brl(x.valor - menor)} que o menor</small>` : '<small>menor valor</small>'}</span><b>${brl(x.valor)}</b></label>`).join('')}</div>
      ${o.arquivo ? `<button type="button" class="linkbtn pc-cp-pdf" data-pdf="${esc(o.id)}">${ic('pdf')} Ver o orçamento do fornecedor</button>` : ''}</section>`;
  const dec = c.decisao;
  view(`<a class="linkbtn" href="#/c/compras">${ic('back')} Compras</a>
    <section class="pc-cp-topo pc-cp-topo2"><div><small>${esc(c.numero)}${c.necessidade ? ' · precisa chegar até ' + pcData(c.necessidade) : ''}</small><h1>${esc(c.frente || 'Compra de material')}</h1>${pcCpChip(c.situacao)}</div></section>
    <div class="pc-cp-grade"><div class="pc-cp-col">
      ${c.motivo || c.nota ? `<section class="pc-card"><div class="pc-k">${ic('file')} Por que precisamos</div>${c.motivo ? `<p class="pc-cp-mot">${esc(c.motivo)}</p>` : ''}${c.nota ? `<div class="pc-cp-nota"><small>Recado da Size</small>${esc(c.nota)}</div>` : ''}</section>` : ''}
      ${A ? `<section class="pc-card"><div class="pc-k">${ic('cal')} Andamento da frente · ${esc(A.nome)}</div>${pcBarra(A.pct_prev, A.pct_exec)}
        <div class="pc-cp-and"><span><b>${pcPct(A.pct_exec)}</b> executado</span><span>previsto ${pcPct(A.pct_prev)}</span>${A.ini ? `<span>${pcData(A.ini)} a ${pcData(A.fim)}</span>` : ''}</div></section>` : ''}
      ${c.cancelada ? `<section class="pc-card pc-cp-nota"><b>Compra cancelada pela Size</b>${c.cancelada.em ? ` em ${pcData(c.cancelada.em)}` : ''}${c.cancelada.motivo ? `<br>Motivo: ${esc(c.cancelada.motivo)}` : ''}<br><small>O fornecedor foi avisado para não entregar. Se você já pagou, fale com a Size.</small></section>` : ''}
      ${c.falta ? `<section class="pc-card pc-cp-nota"><b>Recebimento encerrado com falta</b><br><small>Parte do material não chegou. Veja abaixo o que foi recebido de cada item.</small></section>` : ''}
      <section class="pc-card"><div class="pc-k">${ic('box')} Materiais</div>${c.itens.map(i => `<div class="pc-cp-mat"><span>${esc(i.descricao)}${i.estoque != null ? `<small>em estoque na obra: ${nf(i.estoque)} ${esc(i.unidade)}</small>` : ''}${c.oc && (c.status === 'Concluído' || i.recebido) ? `<small>recebido ${nf(i.recebido)} de ${nf(i.qtd)} ${esc(i.unidade)}</small>` : ''}</span><b>${nf(i.qtd)} ${esc(i.unidade)}</b></div>`).join('')}</section>
      ${dec ? `<section class="pc-card pc-cp-dec">${ic('check')}<div><b>Autorizado por ${esc(dec.nome)}</b><small>${pcData(dec.em)} às ${String(dec.em).slice(11, 16)}</small>
        <div>${esc(dec.fornecedor)} · ${esc(dec.condicao)} · <b>${brl(dec.valor)}</b></div>${c.previsao ? `<small>Entrega prevista: ${pcData(c.previsao)}</small>` : ''}${c.recebido_em ? `<small>Recebido na obra em ${pcData(c.recebido_em)}</small>` : ''}
        ${c.oc ? `<button type="button" class="btn sec pc-cp-oc" data-pdf="oc">${ic('pdf')} Ordem de compra (PDF)</button>` : ''}
        ${c.nf ? `<button type="button" class="btn sec pc-cp-oc" data-pdf="nf">${ic('pdf')} Nota fiscal${c.nf_numero ? ' ' + esc(c.nf_numero) : ''}</button>` : c.nf_numero ? `<small>Nota fiscal ${esc(c.nf_numero)}${c.nf_data ? ' de ' + pcData(c.nf_data) : ''}</small>` : ''}
        ${c.comprovante ? `<button type="button" class="btn sec pc-cp-oc" data-pdf="comprovante">${ic('pdf')} Comprovante de pagamento</button>` : ''}
        ${c.pode_comprovante ? `<button type="button" class="btn sec pc-cp-oc" id="cpComp">${ic('file')} ${c.comprovante ? 'Mandar outro comprovante' : 'Mandar comprovante de pagamento'}</button>` : ''}</div></section>` : ''}
    </div><div class="pc-cp-col">
      ${aberto ? `<h2 class="pc-sec">Orçamentos <small>do mais barato para o mais caro</small></h2><p class="pc-cp-dica">Toque na condição de pagamento que você quer: o fornecedor e o valor ficam escolhidos.</p>${O.map(orc).join('')}` : ''}
    </div></div>
    ${aberto ? `<div class="pc-cp-barra"><div class="pc-cp-esc" id="cpEsc"><small>Nada escolhido ainda</small><b>Escolha uma condição</b></div>
      <div class="pc-cp-bts"><button type="button" class="btn sec" id="cpNao">Não autorizar</button><button type="button" class="btn" id="cpSim" disabled>Autorizar compra</button></div></div>` : ''}`);
  $$('[data-pdf]').forEach(b => { b.onclick = async () => {
    const w = window.open('', '_blank');
    try { const r = await pcApi('cli_compra_arquivo', { numero, id: b.dataset.pdf }), u = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.b64), x => x.charCodeAt(0))], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime) })); if (w) w.location = u; else location.href = u; }
    catch (e) { if (w) w.close(); toast(e.message, 1); }
  }; });
  if ($('#cpComp')) $('#cpComp').onclick = () => modal('Comprovante de pagamento', `<p style="margin-top:0">Mande o comprovante do pagamento ao fornecedor. Ele fica guardado junto com a compra.</p>
      <label>Arquivo <small>(PDF ou foto)</small><input type="file" name="arq" accept="application/pdf,image/*" required></label>`, {
    ok: 'Enviar', onOk: async f => { const arquivo = await lerArquivo(f.arq); if (!arquivo) throw new Error('Escolha o arquivo do comprovante.'); toast((await pcApi('cli_compra_comprovante', { numero, arquivo })).msg); pcCompra(numero); } });
  if (!aberto) return;
  const escolha = () => { const o = O.find(x => x.id === sel.o); return o ? { o, x: o.opcoes.find(y => String(y.i) === String(sel.i)) } : null; };
  $$('input[name=op]').forEach(r => { r.onchange = () => {
    [sel.o, sel.i] = r.value.split('|');
    $$('.pc-cp-op').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    $$('.pc-cp-orc').forEach(s => s.classList.toggle('on', s.dataset.orc === sel.o));
    const e = escolha();
    $('#cpEsc').innerHTML = `<small>${esc(e.o.fornecedor)} · ${esc(e.x.texto)}</small><b>${brl(e.x.valor)}</b>`;
    $('#cpSim').disabled = false;
  }; });
  $('#cpSim').onclick = () => { const e = escolha(); if (!e) return;
    modal('Autorizar a compra', `<div class="pc-cp-conf"><div><small>Fornecedor</small><b>${esc(e.o.fornecedor)}</b></div><div><small>Pagamento</small><b>${esc(e.x.texto)}</b></div><div><small>Valor</small><b>${brl(e.x.valor)}</b></div></div>
      ${e.o.recomendado || !O.some(o => o.recomendado) ? '' : `<div class="aviso warn">A Size recomendou ${esc(O.find(o => o.recomendado).fornecedor)}. Você pode escolher outro: fica registrado.</div>`}
      <label>Seu nome completo<input name="nome" required value="${esc(S.sess.usuario.nome || '')}"></label>
      <label class="chk"><input type="checkbox" name="ok" required> Autorizo esta compra. A ordem de compra vai para o fornecedor, com a nota e o boleto em nome da minha empresa.</label>`, {
      ok: 'Autorizar compra', onOk: async f => {
        if (!f.ok.checked) throw new Error('Marque a confirmação para autorizar.');
        toast((await pcApi('cli_compra_autorizar', { numero, nome: f.nome.value, orcamento: e.o.id, opcao: e.x.i })).msg);
        pcCompra(numero);
      } });
  };
  $('#cpNao').onclick = () => modal('Não autorizar agora', `<p style="margin-top:0">Conte para a Size o motivo. A compra volta para eles ajustarem (outro orçamento, outra data…).</p>
    <label>Motivo<textarea name="motivo" rows="3" required placeholder="ex: pedir mais um orçamento; ainda não precisa"></textarea></label>`, {
    ok: 'Enviar para a Size', perigo: true, onOk: async f => { toast((await pcApi('cli_compra_recusar', { numero, motivo: f.motivo.value })).msg); location.hash = '#/c/compras'; } });
}

/* ---------- orçamentos (negociação) ---------- */
const PC_ORC_ST = { Enviado: ['Em negociação', 'warn'], Aprovado: ['Aprovado', 'ok'], Revisado: ['Substituído', ''], Perdido: ['Encerrado', ''] };
const pcStOrc = o => { const s = o.aceite ? ['Aceito', 'ok'] : PC_ORC_ST[o.status] || [o.status, '']; return `<span class="pc-chip ${s[1]}">${esc(s[0])}</span>`; };
async function pcOrcs() {
  pcTit('Orçamentos');
  const L = (await api('cli_orcamentos')).orcamentos;
  view(`<h2 class="pc-h">Orçamentos</h2>` + (L.length ? `<div class="pc-grade">${L.map(o => `<a class="pc-card pc-lnk pc-orc" href="#/c/orcamento/${esc(o.id)}">
      <div class="pc-lin"><b>${esc(o.rotulo)}</b>${pcStOrc(o)}</div><div>${esc(o.empreendimento || '')}</div>
      <div class="pc-big sm">${pcRs(o.total)}</div><small>enviado ${pcData(o.data)}${o.respostas ? ` · ${o.respostas} resposta${o.respostas > 1 ? 's' : ''} da Size` : ''}${o.abertos ? ` · ${o.abertos} consideração${o.abertos > 1 ? 'ões' : ''} aguardando` : ''}</small></a>`).join('')}</div>`
    : '<section class="pc-card">Nenhum orçamento enviado ainda.</section>'));
}
/* nomes de itens enxutos para o cliente: corta a descrição técnica longa (mantém a espessura, se houver)
 * e junta os repetidos ("… ×5"), em vez de despejar a especificação inteira de cada linha */
function pcResumoItens(lista) {
  const curto = d => {
    let s = String(d || '').replace(/\s*\([^)]*[=x×][^)]*\)/g, '').replace(/\s+[–-]\s+(EXECUÇÃO|SAIBRO POSTO OBRA|MATERIAL|MÃO DE OBRA)\b.*$/i, '').trim();
    const esp = (s.match(/ESP(?:ESSURA)?\.?\s*(?:MÍN\.?\s*)?=\s*[\d,]+\s*CM/i) || [''])[0].replace(/\s+/g, ' ');
    if (s.length > 60) {
      const v = s.indexOf(',');   // o nome do serviço costuma acabar na primeira vírgula; o resto é especificação
      s = v >= 15 && v <= 60 ? s.slice(0, v) : s.slice(0, 60).replace(/[\s,;.-]+\S*$/, '') + '…';
      if (esp) s += ' (' + esp.toLowerCase() + ')';
    }
    s = s.charAt(0) + s.slice(1).toLowerCase();
    return s.replace(/\b(bgs|cbuq|pvc|pead|cbr|dn|fofo|prfv|led|sinapi|pv|ebe|eee)\b/gi, w => w.toUpperCase()).replace(/\bdn(\d)/gi, 'DN$1').replace(/(\d)w\b/g, '$1 W');
  };
  const n = {};
  lista.forEach(d => { const k = curto(d); n[k] = (n[k] || 0) + 1; });
  return Object.keys(n).map(k => n[k] > 1 ? k + ' ×' + n[k] : k);
}
async function pcOrc(id) {
  const o = await api('cli_orcamento', { id }), aberto = o.modo === 'aberto', D = o.diferencas || { novos: [], alterados: [], retirados: [] };
  pcTit('Orçamento ' + o.rotulo);
  const marca = c => D.novos.includes(c) ? '<span class="pc-chip ok">novo</span>' : D.alterados.includes(c) ? '<span class="pc-chip warn">alterado</span>' : '';
  const coms = o.comentarios;
  view(`<a class="linkbtn" href="#/c/orcamentos">${ic('back')} Orçamentos</a>
    ${o.foto ? `<section class="pc-hero pc-orc-foto" id="pcOrcFoto"><div class="pc-hero-t"><small>${esc(o.cliente || '')}</small><h1>${esc(o.empreendimento || '')}</h1><span>${esc(o.local || '')}${o.tipo ? ' · ' + esc(o.tipo) + ' pela Size Engenharia' : ''}</span></div></section>` : ''}
    <section class="pc-card pc-orc-cab"><div><small>${esc(o.cliente || '')}</small><h2>${esc(o.empreendimento || '')}</h2><div class="pc-lin" style="justify-content:flex-start;gap:8px"><b>${esc(o.rotulo)}</b>${pcStOrc(o)}${o.local ? `<small>${esc(o.local)}</small>` : ''}</div></div>
      <div class="pc-orc-tot"><small>Valor total</small><b>${pcRs(o.total)}</b><small>data-base ${pcData(o.data_base)}${o.validade_ate ? ' · válido até ' + pcData(o.validade_ate) : ''}</small></div></section>
    ${o.resumo ? `<section class="pc-card pc-resumo">${[['Custo direto', o.resumo.custo, `material ${pcRs(o.resumo.v_mat)} · MO/serv. ${pcRs(o.resumo.v_serv)}`], ['BDI ' + pcPct(o.resumo.bdi_pct), o.resumo.bdi, 'sobre ' + o.resumo.bdi_base],
      ['Administração ' + pcPct(o.resumo.gestao_pct), o.resumo.gestao, 'sobre ' + o.resumo.gestao_base], ['Preço de venda', o.total, '']].map(([t, v, s]) => `<div><small>${esc(t)}</small><b>${pcRs(v)}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</section>` : ''}
    ${o.revisoes.length > 1 ? `<div class="pc-revs">${o.revisoes.map(r => `<a class="pc-chip ${r.id === o.id ? 'on' : ''}" href="#/c/orcamento/${esc(r.id)}">${esc(r.rotulo)}</a>`).join('')}</div>` : ''}
    ${o.obra_id ? `<a class="aviso ok pc-lnk" href="#/c/obra/${enc(o.obra_id)}">${ic('building')} <span>Este orçamento virou obra. <b>Acompanhar a obra</b></span> ${ic('chevron')}</a>`
      : o.aceite ? `<div class="aviso ok">${ic('check')} Aceito por <b>${esc(o.aceite.nome)}</b> em ${esc(o.aceite.em)}. A Size entra em contato para os próximos passos.</div>` : ''}
    ${o.diferencas && (D.novos.length || D.alterados.length || D.retirados.length) ? `<div class="aviso info pc-mudou"><div><b>O que mudou desde ${esc(D.de)}:</b> ${[D.novos.length && D.novos.length + ' novo' + (D.novos.length > 1 ? 's' : ''), D.alterados.length && D.alterados.length + ' alterado' + (D.alterados.length > 1 ? 's' : ''), D.retirados.length && D.retirados.length + ' retirado' + (D.retirados.length > 1 ? 's' : '')].filter(Boolean).join(' · ')}${D.novos.length || D.alterados.length ? ' <small>(marcados na lista abaixo)</small>' : ''}</div>
      ${D.retirados.length ? `<details><summary>Ver os itens retirados</summary><ul>${pcResumoItens(D.retirados).map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}</div>` : ''}
    <div class="pc-orc-grade"><div>
    ${o.etapas.map(e => `<section class="pc-card pc-et-orc"><div class="pc-lin"><b>${esc(e.codigo ? e.codigo + ' · ' : '')}${esc(e.descricao)}</b><b>${pcRs(e.preco)}</b></div>
      <table class="pc-tab pc-otab"><thead><tr><th>Item</th><th class="n">Quant.</th>${aberto ? '<th class="n pc-vc">Unit.</th><th class="n pc-vc">Total</th>' : ''}<th></th></tr></thead><tbody>
      ${e.itens.map(i => `<tr class="pc-or"><td><small>${esc(i.codigo)}</small> <span class="pc-od">${esc(i.descricao)}</span> ${marca(i.codigo)}
        ${aberto ? `<div class="pc-det">custo ${pcRs(i.custo_unit)}/${esc(i.unidade || 'un')} <small>(material ${pcRs(i.unit_mat)} + MO/serv. ${pcRs(i.unit_serv)})</small> · BDI ${i.sem_bdi ? '<small>não incide</small>' : pcRs(i.bdi)} · adm. ${i.sem_gestao ? '<small>não incide</small>' : pcRs(i.gestao)}${i.insumos ? ` · <button type="button" class="linkbtn" data-ins="${esc(i.codigo)}">ver insumos${i.fonte ? ' (SINAPI)' : ''}</button>` : ''}
          ${(o.anexos || []).filter(a => (a.itens || []).includes(i.codigo)).map(a => `<button type="button" class="linkbtn pc-anx-lk" data-panx="${esc(a.id)}">${ic('clip')} ${esc(a.nome)}</button>`).join('')}
          <span class="pc-det-cel">preço unit. <b>${pcRs(i.preco_unit)}</b> · total <b>${pcRs(i.preco)}</b></span>${o.pode_comentar ? `<button type="button" class="linkbtn pc-det-cel" data-com="${esc(i.codigo)}">${ic('plus')} Fazer uma consideração sobre este item</button>` : ''}</div>` : ''}</td><td class="n">${nf(i.qtd)} ${esc(i.unidade || '')}</td>${aberto ? `<td class="n pc-vc">${pcRs(i.preco_unit)}</td><td class="n pc-vc"><b>${pcRs(i.preco)}</b></td>` : ''}
        <td class="n">${aberto ? `<button type="button" class="pc-mini pc-cel" data-mais title="Ver valores">${ic('plus')}</button>` : ''}${o.pode_comentar ? `<button type="button" class="pc-mini ${aberto ? 'pc-pc' : ''}" data-com="${esc(i.codigo)}" title="Comentar este item">${ic('plus')}</button>` : ''}</td></tr>`).join('')}</tbody></table></section>`).join('')}
    ${(o.anexos || []).length ? `<section class="pc-card pc-anx"><div class="pc-k">${ic('clip')} Anexos</div>${o.anexos.map(a => `<div class="pc-anx-i"><button type="button" class="pc-anx-ab" data-panx="${esc(a.id)}">${ic(/pdf/.test(a.mime) ? 'pdf' : /^image\//.test(a.mime) ? 'camera' : 'file')}<span><b>${esc(a.nome)}</b>${a.descricao ? `<small>${esc(a.descricao)}</small>` : ''}<small>${a.tamanho >= 1048576 ? (a.tamanho / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(a.tamanho / 1024)) + ' KB'}${(a.itens || []).length ? ' · ' + (a.itens.length > 1 ? 'itens ' : 'item ') + esc(a.itens.join(', ')) : ''}</small></span></button>
        ${o.pode_comentar ? `<button type="button" class="pc-mini" data-com="ANX:${esc(a.id)}" title="Fazer uma consideração sobre este anexo">${ic('plus')}</button>` : ''}</div>`).join('')}</section>` : ''}
    ${o.cronograma ? `<section class="pc-card"><div class="pc-k">${ic('cal')} Cronograma previsto</div>${o.cronograma.map(c => `<div class="pc-lin"><span>${esc(c.descricao)}</span><small>${pcData(c.ini)} a ${pcData(c.fim)}</small></div>`).join('')}</section>` : ''}
    ${o.prazo_txt || o.pagamento_txt || o.texto_cliente ? `<section class="pc-card"><div class="pc-k">Condições</div>${o.prazo_txt ? `<p><b>Prazo:</b> ${esc(o.prazo_txt)}</p>` : ''}${o.pagamento_txt ? `<p><b>Pagamento:</b> ${esc(o.pagamento_txt)}</p>` : ''}${o.texto_cliente ? `<p style="white-space:pre-wrap">${esc(o.texto_cliente)}</p>` : ''}</section>` : ''}
    </div><aside>
    <section class="pc-card pc-acao">${o.pode_aceitar ? `<button type="button" class="btn full" id="pcAceitar">${ic('check')} Aceitar orçamento</button>` : ''}
      ${o.pode_comentar ? `<button type="button" class="btn sec full" id="pcComGeral">${ic('plus')} Fazer uma consideração</button>` : ''}
      ${o.contrato ? `<button type="button" class="btn sec full" id="pcCtr">${ic('pdf')} Baixar contrato</button>` : ''}
      <button type="button" class="btn sec full" id="pcImp">${ic('download')} Imprimir / salvar PDF</button></section>
    <section class="pc-card"><div class="pc-k">Considerações</div>${coms.length ? coms.map(c => `<div class="pc-com ${c.status}"><small>${esc(c.tipo_txt)}${c.item_desc ? ' · ' + esc(c.item_desc) : ''} · ${esc(c.autor)} · ${esc(String(c.em).slice(0, 10).split('-').reverse().join('/'))}</small><p>${esc(c.texto)}</p>
      ${c.resposta ? `<div class="pc-resp"><small>Size Engenharia · ${esc(c.respondido_por)}</small><p>${esc(c.resposta)}</p></div>` : '<small class="mute">aguardando resposta da Size</small>'}</div>`).join('') : '<small class="mute">Nenhuma ainda. Use o + ao lado de um item ou “Fazer uma consideração”.</small>'}</section>
    </aside></div>`);
  const comentar = item => {
    const anx = item && /^ANX:/.test(item) ? (o.anexos || []).find(a => 'ANX:' + a.id === item) : null;
    const it = item && !anx ? o.etapas.flatMap(e => e.itens).find(i => i.codigo === item) : null;
    const tipos = anx ? [['duvida', 'Dúvida'], ['geral', 'Consideração']] : it ? [['quantidade', 'Mudar quantidade'], ['retirar', 'Retirar este item'], ['duvida', 'Dúvida']] : [['geral', 'Consideração geral'], ['incluir', 'Incluir um item'], ['duvida', 'Dúvida']];
    modal(anx ? 'Sobre o anexo: ' + esc(anx.nome) : it ? 'Sobre: ' + esc(it.descricao) : 'Consideração sobre o orçamento', `<div class="grid"><label>Tipo<select id="pcTipo">${tipos.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>Sua mensagem<textarea id="pcTxt" rows="4" required placeholder="${anx ? 'ex: o frete está incluso nesta proposta?' : it ? 'ex: precisamos de 30 m, não 20 m' : 'ex: incluir iluminação da praça'}"></textarea></label></div>`, {
      ok: 'Enviar à Size', onOk: async () => { toast((await api('cli_orc_comentar', { id: o.id, item: item || '', tipo: $('#pcTipo').value, texto: $('#pcTxt').value })).msg); pcOrc(o.id); }
    });
  };
  $$('[data-com]').forEach(b => { b.onclick = () => comentar(b.dataset.com); });
  // celular (orçamento aberto): o "+" abre os valores do item e, dentro, a consideração
  $$('.pc-otab [data-mais]').forEach(b => { b.onclick = () => b.closest('tr').classList.toggle('aberto'); });
  // anexos: PDF e imagem abrem numa aba; os demais baixam
  $$('[data-panx]').forEach(b => { b.onclick = async () => {
    b.disabled = true;
    try {
      const r = await api('cli_orc_anexo', { id: o.id, anexo: b.dataset.panx }), blob = new Blob([Uint8Array.from(atob(r.b64), c => c.charCodeAt(0))], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime) }), u = URL.createObjectURL(blob);
      if (/pdf|^image\//.test(r.mime) && window.open(u, '_blank')) setTimeout(() => URL.revokeObjectURL(u), 120000);
      else { const a = document.createElement('a'); a.href = u; a.download = r.nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    } catch (e) { toast(e.message, 1); }
    b.disabled = false;
  }; });
  // foto do empreendimento no topo (chega depois da tela)
  if (o.foto) api('cli_orc_foto', { id: o.id }).then(r => { const el = $('#pcOrcFoto'); if (el && r.b64) { el.style.setProperty('--capa', `url('data:image/jpeg;base64,${r.b64}')`); el.classList.add('com-capa'); } }).catch(() => {});
  // insumos da composição: a janela abre na hora e a lista entra quando o servidor responder
  $$('[data-ins]').forEach(b => { b.onclick = async () => {
    const it = o.etapas.flatMap(e => e.itens).find(i => i.codigo === b.dataset.ins);
    modal('Insumos · ' + esc(it.descricao), '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
    const caixa = $('#modal .mcaixa');
    try {
      const r = await api('cli_orc_insumos', { id: o.id, item: it.codigo });
      if ($('#modal .mcaixa') !== caixa) return;
      $('#modal .mcorpo').innerHTML = `<div class="pc-k">${nf(r.qtd)} ${esc(r.unidade || '')} no orçamento · custo ${pcRs(r.custo_unit)}/${esc(r.unidade || 'un')} · referência: ${esc(r.referencia)}</div>
        <div class="rolar"><table class="pc-tab"><thead><tr><th>Insumo</th><th>Tipo</th><th class="n">Coef.</th><th class="n">Preço</th><th class="n">Custo/${esc(r.unidade || 'un')}</th><th class="n">Quant. total</th></tr></thead><tbody>
        ${r.insumos.map(i => `<tr><td>${esc(i.descricao)} <small>${esc(i.codigo)}</small></td><td><small>${esc(i.tipo)}</small></td><td class="n">${nf(i.coef)} ${esc(i.unidade || '')}</td><td class="n">${pcRs(i.preco)}</td><td class="n"><b>${pcRs(i.custo)}</b></td><td class="n">${nf(i.qtd_total)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="4">Soma dos insumos${Math.abs(r.soma - r.custo_unit) > 0.05 ? ' <small>(o custo do orçamento é o da data-base; os preços dos insumos podem ter mudado depois)</small>' : ''}</td><td class="n"><b>${pcRs(r.soma)}</b></td><td></td></tr></tfoot></table></div>`;
    } catch (e) { if ($('#modal .mcaixa') === caixa) fecharModal(); toast(e.message, 1); }
  }; });
  if ($('#pcComGeral')) $('#pcComGeral').onclick = () => comentar('');
  if ($('#pcCtr')) $('#pcCtr').onclick = () => pcArquivo(o.id, 'contrato');
  $('#pcImp').onclick = () => window.print();
  if ($('#pcAceitar')) $('#pcAceitar').onclick = () => modal('Aceitar ' + esc(o.rotulo), `<div class="grid">
      <div class="aviso info">Valor total <b>${pcRs(o.total)}</b>${o.validade_ate ? ' · proposta válida até ' + pcData(o.validade_ate) : ''}. Ao aceitar, a Size é avisada e o orçamento fica aprovado com o seu nome, a data e a hora.</div>
      <label>Seu nome completo<input id="pcAnome" required value="${esc(S.sess.usuario.nome || '')}"></label>
      <label>CPF ou CNPJ <small>(opcional)</small><input id="pcAdoc"></label>
      <label>Contrato assinado <small>(opcional, PDF ou foto)</small><input type="file" id="pcAarq" accept="application/pdf,image/jpeg,image/png"></label>
      <label class="chk"><input type="checkbox" id="pcAok"> Li o orçamento ${esc(o.rotulo)} e aceito os itens, valores e condições.</label></div>`, {
    ok: 'Aceitar orçamento', onOk: async () => {
      let arquivo = null;
      const f = $('#pcAarq').files[0];
      if (f) {
        if (f.size > 10e6) throw new Error('Arquivo grande demais (máx. 10 MB).');
        arquivo = { nome: f.name, mime: f.type, b64: await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f); }) };
      }
      toast((await api('cli_orc_aceitar', { id: o.id, nome: $('#pcAnome').value, doc: $('#pcAdoc').value, concordo: $('#pcAok').checked, arquivo })).msg);
      pcOrc(o.id);
    }
  });
}
async function pcArquivo(id, qual) {
  const w = window.open('', '_blank');
  try {
    const r = await api('cli_orc_arquivo', { id, qual }), bin = atob(r.b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(r.mime || 'application/pdf') }));
    if (w) w.location = url; else location.href = url;
  } catch (e) { if (w) w.close(); toast(e.message, 1); }
}
async function pcCrono() {
  pcTit('Cronograma');
  const d = await pcApi('cli_cronograma');
  const M = d.meses.filter(m => m.pct_prev != null);
  const curva = M.length > 1 ? (() => {
    const W = 320, H = 120, x = i => 8 + i * (W - 16) / (M.length - 1), y = p => H - 10 - (Math.min(100, p || 0) / 100) * (H - 20);
    const linha = k => M.map((m, i) => m[k] == null ? null : `${x(i)},${y(m[k])}`).filter(Boolean).join(' ');
    return `<svg class="pc-curva" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva do previsto e do executado"><polyline class="prev" points="${linha('pct_prev')}"/><polyline points="${linha('pct_exec')}"/></svg>
      <div class="pc-leg"><span class="prev">previsto</span><span>executado</span></div>`;
  })() : '';
  view(`<section class="pc-card"><div class="pc-k">Obra inteira${d.inicio ? ' · ' + pcData(d.inicio) + ' a ' + pcData(d.fim) : ''}</div><div class="pc-big">${pcPct(d.pct_exec)}</div>${pcBarra(d.pct_prev, d.pct_exec)}${curva}</section>
    <section class="pc-card"><div class="pc-k">Etapas</div>${d.frentes.map(f => `<div class="pc-et"><div class="pc-lin"><b>${esc(f.nome)}</b>${pcSit(f.situacao)}</div>
      ${pcBarra(f.pct_prev, f.pct_exec)}<div class="pc-lin"><small>${f.ini ? pcData(f.ini) + ' a ' + pcData(f.fim) : 'sem datas'}</small><small>${pcPct(f.pct_exec)} executado</small></div></div>`).join('') || '<div>Sem etapas cadastradas.</div>'}</section>`);
}
async function pcDiarios() {
  pcTit('Diário de obra');
  const L = (await pcApi('cli_diarios')).diarios;
  view(L.length ? L.map(d => `<a class="pc-card pc-lnk pc-dia" href="#/c/diario/${d.data}">${d.foto ? `<div class="pc-foto" data-pcfoto="${esc(d.foto)}"></div>` : `<div class="pc-foto vazio">${ic('camera')}</div>`}
      <div><b>${pcData(d.data)}</b><small>${esc(d.condicao || '')}${d.tmax !== '' && d.tmax != null ? ' · ' + nf(d.tmin) + '° a ' + nf(d.tmax) + '°' : ''}${d.fotos ? ' · ' + d.fotos + (d.fotos > 1 ? ' fotos' : ' foto') : ''}</small>
      <span>${d.servicos.slice(0, 2).map(esc).join(' · ')}${d.servicos.length > 2 ? ' · +' + (d.servicos.length - 2) : ''}</span></div></a>`).join('')
    : '<section class="pc-card"><div>Nenhum diário liberado ainda. Assim que a equipe liberar, os dias aparecem aqui com as fotos.</div></section>');
  pcFotos();
}
async function pcDiario(data) {
  pcTit('Diário de ' + pcData(data));
  const d = await pcApi('cli_diario', { data });
  view(`<div class="pc-lin"><a class="linkbtn" href="#/c/diario">${ic('back')} Todos os dias</a><a class="btn sec peq" href="#/c/rel/rdo/${d.data}">${ic('pdf')} RDO (PDF)</a></div>
    <section class="pc-card"><div class="pc-k">${pcData(d.data)} · diário nº ${d.numero}</div>
      <div class="pc-lin"><span>${ic('sun')} ${esc(d.condicao || '—')}</span><small>${d.tmax !== '' && d.tmax != null ? nf(d.tmin) + '° a ' + nf(d.tmax) + '°' : ''}</small></div>
      ${d.chuva_manha || d.chuva_tarde ? `<small>Manhã: ${esc(d.chuva_manha || '—')} · Tarde: ${esc(d.chuva_tarde || '—')}</small>` : ''}
      ${d.pessoas ? `<div class="pc-k" style="margin-top:6px">${d.pessoas} ${d.pessoas > 1 ? 'pessoas' : 'pessoa'} trabalhando</div>` : ''}</section>
    <section class="pc-card"><div class="pc-k">Serviços do dia</div>${d.servicos.map(s => `<div class="pc-lin"><span>${esc(s.servico)}${s.etapa ? `<small> · ${esc(s.etapa)}</small>` : ''}</span><b>${esc(qun(s.qtd, s.unidade, s.prevista))}</b></div>`).join('') || '<div>Sem serviços lançados.</div>'}</section>
    ${d.fotos.length ? `<section class="pc-card"><div class="pc-k">Fotos</div><div class="pc-galeria">${d.fotos.map(f => `<button type="button" class="pc-foto" data-pcfoto="${esc(f.id)}" data-ver="${esc(f.id)}" title="${esc(f.legenda)}"><span>${esc(f.legenda)}</span></button>`).join('')}</div></section>` : ''}`);
  $$('[data-ver]').forEach(b => { b.onclick = async () => {
    const f = d.fotos.find(x => x.id === b.dataset.ver);
    modal(esc(f.legenda || 'Foto'), '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
    const caixa = $('#modal .mcaixa');
    try { const r = await pcApi('cli_foto', { id: f.id }); if ($('#modal .mcaixa') === caixa) $('#modal .mcorpo').innerHTML = `<img class="pc-grande" src="data:image/jpeg;base64,${r.b64}" alt="${esc(f.legenda)}">${f.etapa ? `<small>${esc(f.etapa)}</small>` : ''}`; }
    catch (e) { fecharModal(); toast(e.message, 1); }
  }; });
  pcFotos();
}
async function pcFvs() {
  pcTit('Qualidade');
  const L = (await pcApi('cli_fvs')).fvs;
  view(`<section class="pc-card"><div class="pc-k">Fichas de verificação aprovadas (FVS)</div>${L.map(f => `<div class="pc-lin"><span><b>${esc(f.numero || '')}</b> ${esc(f.servico || '')}${f.etapa ? `<small> · ${esc(f.etapa)}</small>` : ''}<br><small>aprovada ${pcData(f.aprovado_em)}</small></span>
    ${f.pdf ? `<button type="button" class="btn sec peq" data-fvs="${esc(f.id)}">${ic('pdf')} PDF</button>` : ''}</div>`).join('') || '<div>Nenhuma FVS aprovada ainda.</div>'}</section>`);
  $$('[data-fvs]').forEach(b => { b.onclick = () => pcPdf('cli_fvs_pdf', b.dataset.fvs); });
}
async function pcFin() {
  pcTit('Financeiro');
  const d = await pcApi('cli_financeiro'), T = d.total;
  view(`<section class="pc-card"><div class="pc-grid2"><div><small>Contratado</small><b>${brl(T.contratado)}</b></div><div><small>Medido</small><b>${brl(T.medido)}</b></div>
      <div><small>Pago</small><b>${brl(T.pago)}</b></div><div><small>Saldo a medir</small><b>${brl(T.saldo)}</b></div></div></section>
    <section class="pc-card"><div class="pc-k">Contratos</div>${d.contratos.map(c => `<div class="pc-et"><div class="pc-lin"><b>${esc(c.numero || '')} · ${esc(c.empreiteiro)}</b><small>${esc(c.status)}</small></div>
      ${c.objeto ? `<small>${esc(c.objeto)}</small>` : ''}${pcBarra(c.pct_med, c.pct_pago)}
      <div class="pc-lin"><small>contratado ${brl(c.contratado)} · medido ${pcPct(c.pct_med)}</small><small>pago ${brl(c.pago)}</small></div></div>`).join('') || '<div>Nenhum contrato ainda.</div>'}</section>
    <section class="pc-card"><div class="pc-k">Medições</div>${d.medicoes.map(m => `<div class="pc-lin"><span><b>${esc(m.numero || '')}</b> ${esc(m.empreiteiro)}<br><small>${pcData(m.de)} a ${pcData(m.ate)} · ${m.status === 'Paga' ? 'paga ' + pcData(m.pago_em) : 'aprovada ' + pcData(m.aprovado_em)}</small></span>
      <span class="pc-dir"><b>${brl(m.valor)}</b>${m.pdf ? `<button type="button" class="btn sec peq" data-med="${esc(m.id)}">${ic('pdf')} PDF</button>` : ''}</span></div>`).join('') || '<div>Nenhuma medição aprovada ainda.</div>'}</section>
    ${pcTem('fvs') ? `<a class="pc-card pc-lnk" href="#/c/qualidade"><div class="pc-lin"><span>${ic('shield')} Qualidade (FVS aprovadas)</span>${ic('chevron')}</div></a>` : ''}`);
  $$('[data-med]').forEach(b => { b.onclick = () => pcPdf('cli_med_pdf', b.dataset.med); });
}
/* contratos, aditivos e outros documentos que a Size liberou (PDF ou imagem) */
async function pcDocs() {
  pcTit('Documentos');
  const L = (await pcApi('cli_documentos')).documentos, ct = L.filter(d => d.valor != null), ou = L.filter(d => d.valor == null);
  const lin = d => `<div class="pc-lin"><span><b>${esc(d.numero)}</b> <small>${esc(d.tipo)}</small><br><small>${pcData(d.data)}${d.descricao ? ' · ' + esc(d.descricao) : ''}${d.valor ? ' · ' + brl(d.valor) : ''}${d.dias_uteis ? ' · +' + d.dias_uteis + ' dias úteis' : ''}</small></span>
    <button type="button" class="btn sec peq" data-doc="${esc(d.id)}">${ic('pdf')} Abrir</button></div>`;
  view(`<section class="pc-card"><div class="pc-k">Contratos e aditivos</div>${ct.map(lin).join('') || '<div class="mute">Nenhum contrato disponível ainda.</div>'}</section>
    ${ou.length ? `<section class="pc-card"><div class="pc-k">Outros documentos</div>${ou.map(lin).join('')}</section>` : ''}`);
  $$('[data-doc]').forEach(b => { b.onclick = () => pcPdf('cli_doc_arquivo', b.dataset.doc); });
}
/* ---------- enviar arquivos para a Size: com obra ou sem obra; ZIP é aberto aqui e cada arquivo sobe separado ---------- */
const PC_ZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
const PC_LIXO = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)(\/|$)/i;
const PC_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', dwg: 'application/acad', dxf: 'application/dxf', kmz: 'application/vnd.google-earth.kmz', txt: 'text/plain', csv: 'text/csv' };
const pcMime = n => PC_MIME[(String(n).match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()] || 'application/octet-stream';
const pcTam = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const PC_ENV = { fila: [] };
function pcCarregaZip() {
  if (window.JSZip) return Promise.resolve();
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = PC_ZIP; s.onload = ok; s.onerror = () => no(new Error('Não consegui abrir o ZIP. Confira a internet e tente de novo.')); document.head.appendChild(s); });
}
/* entrada: arquivos soltos, de uma pasta (webkitRelativePath) ou de dentro de um ZIP → itens { nome, pasta, tam, ler() } */
async function pcEnvAdicionar(files) {
  const novos = [];
  for (const f of files) {
    const rel = f.webkitRelativePath || '';
    if (PC_LIXO.test(rel || f.name)) continue;
    if (/\.zip$/i.test(f.name)) {
      try {
        await pcCarregaZip();
        const z = await JSZip.loadAsync(f), zn = f.name.replace(/\.zip$/i, '');
        Object.values(z.files).filter(e => !e.dir && !PC_LIXO.test(e.name)).forEach(e => {
          const partes = e.name.split('/'), nome = partes.pop();
          novos.push({ nome, pasta: [zn].concat(partes).join(' - '), tam: e._data && e._data.uncompressedSize || 0, de: f.name, ler: async () => e.async('base64') });
        });
      } catch (x) { toast('"' + f.name + '": ' + (x.message || 'ZIP com problema.'), 1); }
      continue;
    }
    const partes = rel ? rel.split('/') : [];
    if (partes.length) partes.pop();
    novos.push({ nome: f.name, pasta: partes.join(' - '), tam: f.size, ler: () => paraB64(f) });
  }
  PC_ENV.fila = PC_ENV.fila.concat(novos);
  pcEnvFila();
}
function pcEnvFila() {
  const L = PC_ENV.fila, el = $('#pcEnvFila');
  if (!el) return;
  const ok = L.filter(a => a.tam <= 10e6), grandes = L.length - ok.length;
  el.innerHTML = L.length ? `<div class="pc-env-lista">${L.map((a, i) => `<div class="pc-env-arq ${a.tam > 10e6 ? 'erro' : ''} ${a.st || ''}">
      <span>${ic('file')}<b>${esc(a.nome)}</b>${a.pasta ? `<small>${esc(a.pasta)}</small>` : ''}</span>
      <small>${a.tam > 10e6 ? 'passa de 10 MB · não vai' : a.st === 'ok' ? 'enviado' : a.st === 'erro' ? esc(a.msg || 'falhou') : a.st === 'indo' ? 'enviando…' : pcTam(a.tam)}</small>
      ${a.st ? '' : `<button type="button" class="pc-env-x" data-tira="${i}" title="Tirar da lista">${ic('x')}</button>`}</div>`).join('')}</div>
    ${grandes ? `<div class="aviso warn">${grandes} arquivo${grandes > 1 ? 's passam' : ' passa'} de 10 MB e não ${grandes > 1 ? 'vão' : 'vai'}. Divida ou mande por outro meio.</div>` : ''}` : '';
  const b = $('#pcEnvOk');
  b.disabled = !ok.filter(a => a.st !== 'ok').length || PC_ENV.indo;
  b.innerHTML = `${ic('upload')} ${PC_ENV.indo ? 'Enviando…' : 'Enviar ' + (ok.filter(a => a.st !== 'ok').length || '') + ' arquivo' + (ok.filter(a => a.st !== 'ok').length > 1 ? 's' : '')}`;
  $$('[data-tira]').forEach(x => { x.onclick = () => { PC_ENV.fila.splice(+x.dataset.tira, 1); pcEnvFila(); }; });
}
async function pcEnviar() {
  pcTit('Enviar arquivos');
  PC_ENV.fila = []; PC_ENV.indo = false;
  const d = await api('cli_envios'), toque = matchMedia('(pointer:coarse)').matches, E = pcEmp();
  const st = e => e.status === 'conferido' ? `<span class="pc-chip ok">Recebido pela Size</span>` : `<span class="pc-chip warn">Aguardando a Size</span>`;
  view(`<section class="pc-card pc-env">
      <div class="pc-k">${ic('upload')} Enviar arquivos para a Size</div>
      <p class="mute" style="margin:0 0 10px">Projetos, licenças, ARTs, contratos, fotos… A Size recebe o aviso e organiza na pasta da obra.</p>
      <div class="grid">
        ${d.obras.length ? `<label>Sobre qual obra?<select id="pcEnvObra">${d.obras.map(o => `<option value="${esc(o.id)}" ${E && E.id === o.id ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}<option value="">Sem obra / outro assunto</option></select></label>` : '<input type="hidden" id="pcEnvObra" value="">'}
        <label>Do que se trata?<input id="pcEnvDesc" maxlength="200" placeholder="ex.: licença ambiental renovada, projeto elétrico rev. 2"></label>
      </div>
      <div class="pc-env-esc">
        <label class="btn sec">${ic('file')} Escolher arquivos<input type="file" id="pcEnvArq" multiple hidden></label>
        ${toque ? '' : `<label class="btn sec">${ic('layers')} Escolher pasta<input type="file" id="pcEnvPasta" webkitdirectory multiple hidden></label>`}
      </div>
      <small class="mute">Pode mandar vários de uma vez, inclusive <b>.zip</b> (é aberto aqui e cada arquivo vai separado). Até 10 MB por arquivo.</small>
      <div id="pcEnvFila"></div>
      <button type="button" class="btn full" id="pcEnvOk" disabled>${ic('upload')} Enviar</button>
    </section>
    <section class="pc-card"><div class="pc-k">Enviados por você</div>
      ${d.envios.length ? d.envios.map(e => `<div class="pc-lin"><span><b>${esc(e.status === 'conferido' && e.nome_final ? e.nome_final : e.nome_original)}</b><br>
        <small>${pcData(String(e.enviado_em).slice(0, 10))} · ${esc(e.descricao)}${e.obra_nome ? ' · ' + esc(e.obra_nome) : ' · sem obra'}${e.pasta ? ' · ' + esc(e.pasta) : ''}</small></span>${st(e)}</div>`).join('') : '<div class="mute">Nada enviado ainda.</div>'}
    </section>`);
  const pega = inp => { if (!inp) return; inp.onchange = async () => { const L = [...inp.files]; inp.value = ''; await pcEnvAdicionar(L); }; };
  pega($('#pcEnvArq')); pega($('#pcEnvPasta'));
  pcEnvFila();
  $('#pcEnvOk').onclick = async () => {
    const desc = $('#pcEnvDesc').value.trim(), obra = $('#pcEnvObra').value;
    if (desc.length < 3) { $('#pcEnvDesc').focus(); return toast('Diga do que se trata.', 1); }
    const lote = 'L' + Date.now().toString(36), L = PC_ENV.fila.filter(a => a.tam <= 10e6 && a.st !== 'ok');
    PC_ENV.indo = true; let ok = 0;
    for (const a of L) {
      a.st = 'indo'; pcEnvFila();
      try { await api('cli_envio', { obra, lote, descricao: desc, pasta: a.pasta, arquivo: { nome: a.nome, mime: pcMime(a.nome), b64: await a.ler() } }); a.st = 'ok'; ok++; }
      catch (x) { a.st = 'erro'; a.msg = x.message; }
      pcEnvFila();
    }
    PC_ENV.indo = false; pcEnvFila();
    if (ok) { toast(ok + ' arquivo' + (ok > 1 ? 's enviados' : ' enviado') + '. A Size já foi avisada.'); if (ok === L.length) setTimeout(() => { if (location.hash === '#/c/enviar') pcEnviar(); }, 1200); }
    else toast('Nenhum arquivo foi enviado. Veja a lista.', 1);
  };
}
function pcConta() {
  pcTit('Minha conta');
  const u = S.sess.usuario, pode = typeof pushPossivel === 'function' && pushPossivel(), lig = pode && pushLigado();
  view(`<section class="pc-card"><div class="pc-k">Você</div><b>${esc(u.nome)}</b><small>${esc(u.login)}${u.email ? ' · ' + esc(u.email) : ''}</small></section>
    ${pode ? `<section class="pc-card"><div class="pc-k">Avisos no celular</div><div>Diário novo, medição aprovada ou paga e FVS aprovada.</div>
      <button type="button" class="btn ${lig ? 'sec' : ''}" id="pcPush" style="margin-top:8px">${ic('bell')} ${lig ? 'Desativar avisos' : 'Ativar avisos'}</button></section>` : ''}
    <form class="pc-card grid" id="f"><div class="pc-k">Trocar senha</div><label>Senha atual<input name="atual" type="password" autocomplete="current-password" required></label>
      <label>Nova senha (mín. 10 caracteres)<input name="nova" type="password" minlength="10" autocomplete="new-password" required></label><button class="btn">Salvar nova senha</button></form>
    ${botaoInstalar('')}
    <button class="btn perigo full" id="sair2">${ic('logout')} Sair</button>`);
  $('#sair2').onclick = () => sair();
  if ($('#pcPush')) $('#pcPush').onclick = async () => { try { if (pushLigado()) { await pushDesativar(); toast('Avisos desativados.'); } else { await pushAtivar(); toast('Avisos ativados.'); } pcConta(); } catch (e) { toast(e.message, 1); } };
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { const r = await api('trocarSenha', { atual: e.target.atual.value, nova: e.target.nova.value }); if (r.token) { S.token = r.token; LS.set('cs_token', r.token); } toast(r.msg); e.target.reset(); } catch (x) { toast(x.message, 1); }
  };
}

/* ---------- relatórios: folhas para imprimir / salvar em PDF (cabeçalho Size + empreendimento, rodapé com a plataforma) ---------- */
const pcHoje = () => new Date().toLocaleDateString('sv-SE');
const pcMais = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
async function pcRels() {
  pcTit('Relatórios');
  const h = pcHoje(), m0 = h.slice(0, 8) + '01', ma = pcMais(m0, -1), mi = ma.slice(0, 8) + '01';
  const per = [['Últimos 7 dias', pcMais(h, -6), h], ['Este mês', m0, h], ['Mês passado', mi, ma], ['Últimos 90 dias', pcMais(h, -89), h]];
  const L = pcTem('diario') ? (await pcApi('cli_diarios')).diarios : [];
  view(`<h2 class="pc-h">Relatórios</h2><div class="pc-grade">
    ${pcTem('cronograma') ? `<section class="pc-card"><div class="pc-k">${ic('chart')} Andamento da obra</div><p class="mute" style="margin:0 0 8px">Executado × previsto, curva de avanço, etapas, prazos, clima e fotos do período.</p>
      <div class="pc-acao">${per.map(([t, a, b]) => `<a class="btn sec" href="#/c/rel/andamento/${a}/${b}">${esc(t)} <small>${pcData(a).slice(0, 5)} a ${pcData(b).slice(0, 5)}</small></a>`).join('')}
      <div class="g2"><label>De<input type="date" id="pcDe" value="${m0}"></label><label>Até<input type="date" id="pcAte" value="${h}"></label></div><button type="button" class="btn" id="pcRelOk">${ic('pdf')} Gerar período escolhido</button></div></section>` : ''}
    ${pcTem('diario') ? `<section class="pc-card"><div class="pc-k">${ic('camera')} Diário de obra (RDO)</div>${L.slice(0, 12).map(d => `<div class="pc-lin"><span><b>${pcData(d.data)}</b> <small>${esc(d.condicao || '')}</small></span><a class="btn sec peq" href="#/c/rel/rdo/${d.data}">${ic('pdf')} RDO</a></div>`).join('') || '<div class="mute">Nenhum diário liberado ainda.</div>'}${L.length > 12 ? `<a class="linkbtn" href="#/c/diario">ver todos os dias</a>` : ''}</section>` : ''}
    ${pcTem('financeiro') ? `<section class="pc-card"><div class="pc-k">${ic('money')} Resumo financeiro</div><p class="mute" style="margin:0 0 8px">Contratos (contratado, medido, pago e saldo) e medições aprovadas e pagas.</p><a class="btn" href="#/c/rel/financeiro">${ic('pdf')} Gerar resumo</a></section>` : ''}
  </div>`);
  if ($('#pcRelOk')) $('#pcRelOk').onclick = () => { const a = $('#pcDe').value, b = $('#pcAte').value; if (!a || !b || b < a) return toast('Escolha o período.', 1); location.hash = `#/c/rel/andamento/${a}/${b}`; };
}
/* a folha: barra (voltar / imprimir) + documento */
function pcDoc(titulo, sub, corpo, nomeArq) {
  const C = pcCli();
  view(`<div class="pc-doc-bar"><a class="linkbtn" href="#/c/relatorios">${ic('back')} Relatórios</a><button type="button" class="btn" id="pcDocImp">${ic('download')} Imprimir / salvar PDF</button><small class="mute">no celular: compartilhar → imprimir → salvar como PDF</small></div>
    <article class="pc-doc"><header class="pc-doc-h"><img class="sz" src="logo.png" alt="Size Engenharia"><div><b>${esc(titulo)}</b><span>${esc((pcEmp() || {}).nome || C.nome)}${sub ? ' · ' + sub : ''}</span></div><img class="emp" src="${pcIcone(C)}" alt=""></header>
    ${corpo}
    <footer class="pc-doc-f"><span>Emitido pela plataforma Size Engenharia em ${new Date().toLocaleString('pt-BR')}</span><span>${esc(C.nome)}</span></footer></article>`);
  $('#pcDocImp').onclick = () => { const t = document.title; document.title = nomeArq; window.print(); setTimeout(() => { document.title = t; }, 1500); };
}
const pcKpi = (v, t, cl) => `<div class="pc-kpi ${cl || ''}"><b>${v}</b><span>${t}</span></div>`;
/* curva S simples (SVG): previsto tracejado, realizado cheio e projeção */
function pcCurvaS(cv) {
  if (!cv || cv.length < 2) return '<p class="mute">Ainda não há etapas com datas para montar a curva.</p>';
  const W = 640, H = 200, x = i => 30 + i * (W - 40) / (cv.length - 1), y = p => H - 20 - Math.min(100, Math.max(0, p || 0)) / 100 * (H - 34);
  const linha = (k, cl) => { const pts = cv.map((c, i) => c[k] == null || c[k] === '' ? null : `${x(i).toFixed(1)},${y(c[k]).toFixed(1)}`).filter(Boolean); return pts.length > 1 ? `<polyline class="${cl}" points="${pts.join(' ')}"/>` : ''; };
  const grade = [0, 25, 50, 75, 100].map(p => `<line x1="30" x2="${W - 10}" y1="${y(p)}" y2="${y(p)}" class="g"/><text x="2" y="${y(p) + 4}">${p}%</text>`).join('');
  const rot = [0, Math.floor(cv.length / 2), cv.length - 1].map(i => `<text x="${x(i) - 14}" y="${H - 4}">${pcData(cv[i].data).slice(0, 5)}</text>`).join('');
  return `<svg class="pc-curvas" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva de avanço">${grade}${linha('previsto', 'prev')}${linha('projetado', 'proj')}${linha('realizado', 'real')}${rot}</svg>
    <div class="pc-leg"><span class="prev">previsto</span><span>realizado</span><span class="proj">projetado (ritmo atual)</span></div>`;
}
async function pcRelAnd(de, ate) {
  pcTit('Relatório de andamento');
  const r = await pcApi('cli_rel_andamento', { de, ate }), G = r.geral, P = r.periodo;
  const fr = r.frentes.map(f => `<div class="pc-doc-b"><div class="pc-lin"><b>${esc(f.nome)}</b><b>${pcPct(f.pct)}</b></div>${pcBarra(f.pct_prev, f.pct)}
    <table class="pc-tab"><thead><tr><th>Serviço</th><th class="n">Previsto</th><th class="n">Executado</th><th class="n">No período</th><th class="n">%</th></tr></thead><tbody>
    ${f.itens.map(i => `<tr><td>${esc(i.servico)}</td>${ehVerba(i.unidade) ? `<td class="n">verba</td><td class="n">${qun(i.executado, i.unidade, i.qtd)}</td><td class="n">${i.periodo ? qun(i.periodo, i.unidade, i.qtd) : '—'}</td>` : `<td class="n">${nf(i.qtd)} ${esc(i.unidade || '')}</td><td class="n">${nf(i.executado)}</td><td class="n">${i.periodo ? nf(i.periodo) : '—'}</td>`}<td class="n">${pcPct(i.pct)}</td></tr>`).join('')}</tbody></table></div>`).join('');
  const ets = r.etapas.map(e => { const t = e.itens.map(i => i.termino).filter(Boolean).sort().pop(), p = e.itens.map(i => i.projecao).filter(Boolean).sort().pop(); return `<tr><td>${esc(e.nome)}</td><td>${pcSit(e.situacao)}</td><td class="n">${t ? pcData(t) : '—'}</td><td class="n">${p && e.situacao !== 'concluido' ? pcData(p) : '—'}</td></tr>`; }).join('');
  pcDoc('Relatório de andamento da obra', `${pcData(r.de)} a ${pcData(r.ate)}`, `
    <div class="pc-kpis">${pcKpi(pcPct(G.pct), 'executado até ' + pcData(r.ate))}${pcKpi('+' + pcPct(G.avanco).replace('%', ' p.p.'), 'avanço no período')}${pcKpi(G.pct_prev > 0 ? pcPct(G.pct_prev) : '—', 'previsto até ' + pcData(r.ate))}
      ${pcKpi(G.termino ? pcData(G.termino) : '—', 'término previsto')}${pcKpi(G.projecao ? pcData(G.projecao) : '—', 'término projetado', G.atraso > 0 ? 'risco' : '')}${pcKpi(G.atraso > 0 ? G.atraso + ' dias úteis' : 'No prazo', G.atraso > 0 ? 'de atraso projetado' : 'pelo ritmo atual', G.atraso > 0 ? 'risco' : '')}</div>
    <h3 class="pc-doc-s">Curva de avanço físico</h3>${pcCurvaS(r.curva)}
    ${fr ? `<h3 class="pc-doc-s">Avanço por frente</h3>${fr}` : ''}
    ${ets ? `<h3 class="pc-doc-s">Prazos</h3><table class="pc-tab"><thead><tr><th>Etapa</th><th>Situação</th><th class="n">Término previsto</th><th class="n">Projetado</th></tr></thead><tbody>${ets}</tbody></table>` : ''}
    <h3 class="pc-doc-s">Produção e clima no período</h3><div class="pc-kpis">${pcKpi(P.uteis, 'dias úteis')}${pcKpi(P.trabalhados, 'dias com produção')}${pcKpi(P.parados, 'parados por chuva' + (P.chuva_mm ? ' · ' + nf(P.chuva_mm) + ' mm' : ''))}${pcKpi(P.efetivo || '—', 'efetivo médio (pessoas/dia)')}</div>
    ${r.fotos.length ? `<h3 class="pc-doc-s">Registro fotográfico</h3><div class="pc-doc-fotos">${r.fotos.map(f => `<figure><img src="data:image/jpeg;base64,${f.b64}" alt=""><figcaption><b>${pcData(f.data)}</b>${f.etapa ? ' · ' + esc(f.etapa) : ''}${f.legenda ? '<br>' + esc(f.legenda) : ''}</figcaption></figure>`).join('')}</div>` : ''}
    <p class="pc-doc-nota">Avanço físico ${G.usa_orcamento ? 'ponderado pelo valor dos serviços' : 'pela média dos serviços das etapas'}. Projeção pelo ritmo dos últimos dias trabalhados.</p>
    <div class="pc-doc-ass"><div><span></span>Responsável técnico · Size Engenharia</div><div><span></span>Contratante (ciente)</div></div>`, `Andamento ${pcCli().nome} ${r.de} a ${r.ate}`);
}
async function pcRelRdo(data) {
  pcTit('RDO');
  const r = await pcApi('cli_rdo', { data }), d = r.diario, c = d.clima, n = 'RDO ' + String(d.numero).padStart(3, '0');
  const per = (t, p) => p ? `<div><b>${t}</b><span>${esc(p.desc || '')}</span><small>${nf(p.mm)} mm${p.tmax !== '' && p.tmax != null ? ' · ' + Math.round(p.tmin) + '–' + Math.round(p.tmax) + '°C' : ''}</small></div>` : '';
  const pes = r.equipes.reduce((t, e) => t + e.pessoas, 0);
  pcDoc('Relatório diário de obra', `${n} · ${pcData(r.data)}`, `
    <h3 class="pc-doc-s">Condições do dia</h3><div class="pc-kpis">${c ? per('Manhã', c.manha) + per('Tarde', c.tarde) : ''}${pcKpi(esc(d.condicao || '—'), 'condição de trabalho')}${pcKpi(pes || '—', 'pessoas trabalhando')}</div>
    ${r.equipes.length ? `<h3 class="pc-doc-s">Efetivo</h3><table class="pc-tab"><thead><tr><th>Etapa</th><th>Equipe</th><th class="n">Pessoas</th></tr></thead><tbody>${r.equipes.map(e => `<tr><td>${esc(e.etapa)}</td><td>${esc(e.equipe)}</td><td class="n">${e.pessoas}</td></tr>`).join('')}</tbody></table>` : ''}
    <h3 class="pc-doc-s">Serviços executados</h3>${r.servicos.length ? `<table class="pc-tab"><thead><tr><th>Etapa</th><th>Serviço</th><th class="n">No dia</th><th class="n">Acumulado</th><th class="n">Previsto</th><th class="n">%</th></tr></thead><tbody>
      ${r.servicos.map(s => `<tr><td>${esc(s.etapa)}</td><td>${esc(s.servico)}</td>${ehVerba(s.unidade) ? `<td class="n"><b>${qun(s.dia, s.unidade, s.previsto)}</b></td><td class="n">${s.acumulado === '' ? '—' : qun(s.acumulado, s.unidade, s.previsto)}</td><td class="n">verba</td>` : `<td class="n"><b>${nf(s.dia)}</b> ${esc(s.unidade || '')}</td><td class="n">${nf(s.acumulado)}</td><td class="n">${nf(s.previsto)}</td>`}<td class="n">${s.pct === '' ? '—' : pcPct(s.pct)}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">Nenhum serviço lançado.</p>'}
    ${r.fotos.length ? `<h3 class="pc-doc-s">Registro fotográfico</h3><div class="pc-doc-fotos">${r.fotos.map(f => `<figure><img src="data:image/jpeg;base64,${f.b64}" alt=""><figcaption>${esc(f.legenda || '')}</figcaption></figure>`).join('')}</div>` : ''}
    <div class="pc-doc-ass"><div><span></span>${esc(d.responsavel || 'Encarregado')}<small>responsável pelo diário</small></div><div><span></span>${esc(d.revisado_por || '')}<small>engenheiro responsável</small></div></div>`, `${n} ${pcCli().nome} ${r.data}`);
}
async function pcRelFin() {
  pcTit('Resumo financeiro');
  const d = await pcApi('cli_financeiro'), T = d.total;
  pcDoc('Resumo financeiro da obra', 'posição em ' + pcData(pcHoje()), `
    <div class="pc-kpis">${pcKpi(pcRs(T.contratado), 'contratado')}${pcKpi(pcRs(T.medido), 'medido')}${pcKpi(pcRs(T.pago), 'pago')}${pcKpi(pcRs(T.saldo), 'saldo a medir')}</div>
    <h3 class="pc-doc-s">Contratos</h3>${d.contratos.length ? `<table class="pc-tab"><thead><tr><th>Contrato</th><th class="n">Contratado</th><th class="n">Medido</th><th class="n">Pago</th><th class="n">Saldo</th></tr></thead><tbody>
      ${d.contratos.map(c => `<tr><td><b>${esc(c.numero || '')}</b> ${esc(c.empreiteiro)}${c.objeto ? `<br><small>${esc(c.objeto)}</small>` : ''}</td><td class="n">${pcRs(c.contratado)}</td><td class="n">${pcRs(c.medido)}<small> ${pcPct(c.pct_med)}</small></td><td class="n">${pcRs(c.pago)}</td><td class="n">${pcRs(c.saldo)}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">Nenhum contrato ainda.</p>'}
    <h3 class="pc-doc-s">Medições aprovadas e pagas</h3>${d.medicoes.length ? `<table class="pc-tab"><thead><tr><th>Medição</th><th>Período</th><th>Situação</th><th class="n">Valor</th></tr></thead><tbody>
      ${d.medicoes.map(m => `<tr><td><b>${esc(m.numero || '')}</b> ${esc(m.empreiteiro)}</td><td>${pcData(m.de)} a ${pcData(m.ate)}</td><td>${m.status === 'Paga' ? 'paga ' + pcData(m.pago_em) : 'aprovada ' + pcData(m.aprovado_em)}</td><td class="n">${pcRs(m.valor)}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">Nenhuma medição aprovada ainda.</p>'}
    <p class="pc-doc-nota">Valores das medições pelos preços dos contratos com as empreiteiras.</p>`, `Financeiro ${pcCli().nome} ${pcHoje()}`);
}

/* ---------- contratações de empreiteiros (obra paga pelo cliente): mapa das propostas e aprovação ---------- */
const PC_CTC_ST = { 'Para aprovar': 'warn', 'Em ajuste pela Size': 'info', 'Aprovada por você': 'ok', 'Fechada': 'ok', 'Contratada': 'ok' };
async function pcCtcs() {
  pcTit('Contratações');
  const L = (await pcApi('cli_contratacoes')).contratacoes;
  view(`<div class="xp"><header class="xh"><div><div class="xh-eb">${esc((pcEmp() || {}).nome || '')}</div><h1 class="xh-t">Contratações</h1><div class="xh-m"><span>propostas de empreiteiros que a Size mandou para você aprovar</span></div></div></header>
    ${L.length ? `<section class="xs"><div class="xt-w"><table class="xt"><thead><tr><th>Serviço</th><th>Situação</th><th class="r">Propostas</th><th class="r">Menor preço</th></tr></thead><tbody>
      ${L.map(c => `<tr class="xl" data-h="#/c/contratacao/${enc(c.id)}"><td><b>${esc(c.titulo)}</b><small>${esc(c.frente || '')}${c.ass_pendente ? ' · <b>contrato para assinar</b>' : ''}</small></td><td><span class="xst ${PC_CTC_ST[c.situacao] || ''}">${esc(c.situacao)}</span></td><td class="r">${c.recebidas}</td><td class="r">${c.menor != null ? brl(c.menor) : '—'}</td></tr>`).join('')}</tbody></table></div></section>`
      : '<div class="xvazio"><b>Nenhuma contratação por aqui.</b>Quando a Size receber as propostas dos empreiteiros, elas aparecem aqui para você comparar e aprovar.</div>'}</div>`);
  $$('[data-h]').forEach(r => { r.onclick = () => { location.hash = r.dataset.h; }; });
}
async function pcCtc(id) {
  const c = await pcApi('cli_contratacao', { id }), P = c.propostas;
  pcTit(c.titulo);
  const menor = P.length ? Math.min(...P.map(p => p.total)) : 0, minItem = {};
  c.itens.forEach(i => { const v = P.map(p => p.precos[i.id]).filter(x => x != null); minItem[i.id] = v.length ? Math.min(...v) : null; });
  const dec = c.decisao ? P.find(p => p.id === c.decisao.proposta) : null;
  view(`<div class="xp"><a class="linkbtn" href="#/c/contratacoes">${ic('back')} Contratações</a>
    <header class="xh"><div><div class="xh-eb">Contratação ${esc(c.numero)} · ${esc(c.obra.nome)}</div><h1 class="xh-t">${esc(c.titulo)}</h1><div class="xh-m">${c.frente ? `<span>${esc(c.frente)}</span>` : ''}${c.prazo_txt ? `<span>prazo esperado ${esc(c.prazo_txt)}</span>` : ''}<span>enviada pela Size em ${esc(fdh(c.enviado_em))}</span></div></div></header>
    ${c.nota ? `<div class="xnote"><b>Recado da Size:</b> ${esc(c.nota)}</div>` : ''}
    ${c.decisao ? `<div class="xnote ok">Você aprovou <b>${esc(c.decisao.empreiteiro)}</b> (${brl(c.decisao.total)}) em ${esc(c.decisao.em)}.${c.size ? ' A Size confirmou.' : ' Falta o OK da Size.'}</div>` : ''}
    ${c.ajuste && !c.pode_decidir ? `<div class="xnote warn">Você pediu ajuste: ${esc(c.ajuste)}</div>` : ''}
    ${c.assinatura ? `<section class="xs"><div class="xs-h"><h2>Contrato</h2><span class="xst ${c.assinatura.status === 'Assinado' ? 'ok' : 'warn'}">${esc(c.assinatura.status)}</span>${c.assinatura.minha_vez ? `<div class="xs-a"><a class="btn peq" href="#/c/assinatura/${enc(c.assinatura.id)}">${ic('pen')} Assinar o contrato</a></div>` : ''}</div>
      <div class="xs-b xmini">${c.assinatura.partes.map(p => `${esc(p.papel)}: ${p.status === 'assinado' ? 'assinou ' + esc(p.assinado_em) : 'aguardando'}`).join(' · ')}</div></section>` : ''}
    <section class="xs"><div class="xs-h"><h2>Comparação das propostas</h2><span class="xn">${P.length}</span></div><div class="xt-w"><table class="xt"><thead><tr><th>Item</th><th class="r">Qtd</th>${P.map(p => `<th class="r ${p.recomendada ? 'xrec' : ''}">${esc(p.empreiteiro_nome)}${p.recomendada ? '<br><span class="xmini" style="text-transform:none;letter-spacing:0">recomendada pela Size</span>' : ''}</th>`).join('')}</tr></thead><tbody>
      ${c.itens.map(i => `<tr><td>${esc(i.descricao)}<small>${i.tipo === 'indireto' ? 'valor global' : esc(i.grupo || '')}</small></td><td class="r">${nf(i.qtd)} ${esc(i.unidade)}</td>${P.map(p => { const v = p.precos[i.id]; return `<td class="r ${p.recomendada ? 'xrec' : ''} ${P.length > 1 && v === minItem[i.id] ? 'min' : ''}">${brl(v)}<small>${brl(v * i.qtd)}</small></td>`; }).join('')}</tr>`).join('')}
      <tr class="xtot"><td>Total</td><td></td>${P.map(p => `<td class="r ${p.recomendada ? 'xrec' : ''} ${P.length > 1 && p.total === menor ? 'min' : ''}">${brl(p.total)}</td>`).join('')}</tr>
      <tr><td class="xmini">Prazo · pagamento</td><td></td>${P.map(p => `<td class="r ${p.recomendada ? 'xrec' : ''}"><small>${esc(p.prazo_txt)}</small><small>${esc(p.pagamento_txt)}</small></td>`).join('')}</tr></tbody></table></div></section>
    ${c.escopo ? `<section class="xs"><div class="xs-h"><h2>Escopo</h2></div><div class="xs-b" style="white-space:pre-wrap">${esc(c.escopo)}</div></section>` : ''}
    ${c.pode_decidir ? `<form class="xs" id="pcCtcF"><div class="xs-h"><h2>Sua aprovação</h2></div><div class="xs-b" style="display:grid;gap:12px">
      <div class="xpick">${P.map(p => `<label><input type="radio" name="p" value="${esc(p.id)}" ${p.recomendada ? 'checked' : ''}><span><b>${esc(p.empreiteiro_nome)}</b><small>${esc(p.prazo_txt)}${p.recomendada ? ' · recomendada pela Size' : ''}</small></span><b>${brl(p.total)}</b></label>`).join('')}</div>
      <label>Seu nome completo<input name="nome" required minlength="5" value="${esc(S.sess.usuario.nome || '')}"></label>
      <label class="ck"><input type="checkbox" name="ok" required> Li as propostas e aprovo a contratação da proposta marcada.</label>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between"><button type="button" class="btn sec" id="pcAj">Pedir ajuste</button><button class="btn">Aprovar</button></div></div></form>` : dec ? '' : ''}
  </div>`);
  if (!$('#pcCtcF')) return;
  $('#pcCtcF').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = (f.querySelector('input[name=p]:checked') || {}).value;
    if (!v) return toast('Marque a proposta que aprova.', 1);
    try { toast((await pcApi('cli_ctc_aprovar', { id: c.id, proposta: v, nome: f.nome.value, concordo: f.ok.checked })).msg); portalRotear(); } catch (x) { toast(x.message, 1); }
  };
  $('#pcAj').onclick = () => modal('Pedir ajuste', '<label>O que a Size precisa ajustar ou negociar?<textarea name="m" rows="4" required minlength="5"></textarea></label>', { ok: 'Enviar à Size', onOk: async f => { toast((await pcApi('cli_ctc_ajuste', { id: c.id, motivo: f.m.value })).msg); portalRotear(); } });
}
/* ---------- documentos para assinar (contratos, aditivos, medições) ---------- */
async function pcAssLista() {
  pcTit('Assinaturas');
  const L = (await pcApi('cli_assinaturas')).assinaturas;
  view(`<div class="xp"><header class="xh"><div><div class="xh-eb">${esc((pcEmp() || {}).nome || '')}</div><h1 class="xh-t">Assinaturas</h1><div class="xh-m"><span>documentos que a Size enviou para você assinar aqui no portal</span></div></div></header>
    ${L.length ? `<section class="xs"><div class="xt-w"><table class="xt"><thead><tr><th>Documento</th><th>Situação</th><th>Enviado</th></tr></thead><tbody>
      ${L.map(a => `<tr class="xl" data-h="#/c/assinatura/${enc(a.id)}"><td><b>${esc(a.titulo)}</b><small>${esc(a.tipo_txt)}</small></td><td>${a.minha_vez ? '<span class="xst warn">Sua vez de assinar</span>' : `<span class="xst ${a.status === 'Assinado' ? 'ok' : ''}">${esc(a.status)}</span>`}</td><td>${esc(fdh(a.criado_em))}</td></tr>`).join('')}</tbody></table></div></section>`
      : '<div class="xvazio"><b>Nenhum documento para assinar.</b></div>'}</div>`);
  $$('[data-h]').forEach(r => { r.onclick = () => { location.hash = r.dataset.h; }; });
}
async function pcAss(id) {
  const a = await pcApi('cli_assinatura', { id });
  pcTit(a.titulo);
  view(`<div class="xp"><a class="linkbtn" href="#/c/assinaturas">${ic('back')} Assinaturas</a>
    <header class="xh"><div><div class="xh-eb">${esc(a.tipo_txt)}</div><h1 class="xh-t">${esc(a.titulo)}</h1><div class="xh-m"><span class="xst ${a.status === 'Assinado' ? 'ok' : 'warn'}">${esc(a.status)}</span><span>código <span class="xcod">${esc(a.codigo)}</span></span><a class="xlink" target="_blank" rel="noopener" href="${esc(a.verificar_url)}">verificação</a></div></div></header>
    <section class="xs"><div class="xs-h"><h2>Documento</h2></div><div class="xs-b" id="pcAPdf"><span class="xmini">Carregando o PDF…</span></div></section>
    <section class="xs"><div class="xs-h"><h2>Quem assina</h2></div><ul class="xsig">${a.partes.map((p, k) => `<li class="${p.status === 'assinado' ? 'ok' : p.vez ? 'vez' : ''}"><span class="o">${p.status === 'assinado' ? '✓' : k + 1}</span><div><b>${esc(p.papel)}</b> · ${esc(p.nome)}<small>${p.status === 'assinado' ? 'assinou em ' + esc(p.assinado_em) : p.vez ? 'é a vez' : 'aguardando'}</small></div><span></span></li>`).join('')}</ul></section>
    ${a.minha_vez ? `<form class="xs" id="pcAF"><div class="xs-h"><h2>Sua assinatura</h2></div><div class="xs-b" style="display:grid;gap:12px">
      <div class="g2"><label>Seu nome completo<input name="nome" required minlength="5" value="${esc(S.sess.usuario.nome || '')}"></label><label>CPF<input name="doc" required inputmode="numeric" value="${esc(a.minha_doc)}"></label></div>
      <label class="ck"><input type="checkbox" name="ok" required> ${esc(a.aceite)}</label>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between"><button type="button" class="btn sec" id="pcARec">Não concordo / pedir ajuste</button><button class="btn">Assinar</button></div></div></form>` : ''}</div>`);
  pcApi('cli_ass_pdf', { id, final: a.final }).then(r => {
    const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.b64), x => x.charCodeAt(0))], { type: 'application/pdf' }));
    $('#pcAPdf').innerHTML = `<iframe class="xpdf" src="${u}"></iframe><p><a class="xlink" href="${u}" target="_blank" rel="noopener">Abrir em tela cheia</a> · <a class="xlink" href="${u}" download="${esc(r.nome)}">Baixar</a></p>`;
  }).catch(e => { $('#pcAPdf').textContent = e.message; });
  if (!$('#pcAF')) return;
  $('#pcAF').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    try { toast((await pcApi('cli_ass_assinar', { id, nome: f.nome.value, doc: f.doc.value, concordo: f.ok.checked, hash: a.hash, ua: navigator.userAgent })).msg); portalRotear(); } catch (x) { toast(x.message, 1); }
  };
  $('#pcARec').onclick = () => modal('Pedir ajuste', '<label>O que precisa mudar no documento?<textarea name="m" rows="4" required minlength="5"></textarea></label>', { ok: 'Enviar à Size', onOk: async f => { toast((await pcApi('cli_ass_recusar', { id, motivo: f.m.value })).msg); portalRotear(); } });
}
