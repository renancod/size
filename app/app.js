'use strict';
/* =====================================================================
 * Size Engenharia — app de gestão por módulos (hoje: Compras; próximos: Diário de obra…)
 * Dados: Google Apps Script (API_URL em config.js) → planilha central + uma planilha por obra.
 * ===================================================================== */

/* ---------- utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
// endereço próprio do cliente (c/<slug>/) é o mesmo site do app da Size: guarda tudo com prefixo, para um login não derrubar o outro
const LSP = window.CLIENTE && window.CLIENTE.slug ? 'c:' + window.CLIENTE.slug + ':' : '';
const LS = {
  get: k => { try { return localStorage.getItem(LSP + k) || ''; } catch (e) { return ''; } },
  set: (k, v) => { try { localStorage.setItem(LSP + k, v); } catch (e) { /* modo privado */ } },
  del: k => { try { localStorage.removeItem(LSP + k); } catch (e) { /* modo privado */ } }
};
const norm = s => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fd = s => { if (!s) return ''; const a = String(s).slice(0, 10).split('-'); return a.length === 3 ? `${a[2]}/${a[1]}/${a[0]}` : String(s); };
const fdh = s => { if (!s) return ''; if (/^\d{2}\/\d{2}\/\d{4}/.test(String(s))) return String(s).slice(0, 16); const h = String(s).slice(11, 16); return fd(s) + (h && h !== '00:00' ? ' ' + h : ''); };
/* prazo da obra em dias úteis (cartão da obra no Início e no portal do cliente): dia X de N, faltam, término e projeção */
function prazoHtml(P) {
  if (!P) return '';
  const pct = P.total ? Math.min(100, P.passados / P.total * 100) : 0, adt = P.aditivo_dias ? ` <small>(+${P.aditivo_dias} de aditivo)</small>` : '';
  if (P.situacao === 'concluida') return `<span class="prazo ok"><b>Obra concluída</b><small>prazo de ${P.total} dias úteis${adt}</small></span>`;
  if (P.situacao === 'a_iniciar') return `<span class="prazo"><b>Início em ${fd(P.inicio)}</b><small>${P.total} dias úteis de prazo${adt} · término ${fd(P.fim)}</small></span>`;
  // atraso maior que o prazo inteiro: a data projetada não ajuda (início de obra, pouco lançado); mostra o alerta
  const proj = P.atraso > P.total ? `<span class="atrasado">ritmo atual bem abaixo do necessário</span>`
    : P.atraso > 0 ? `<span class="atrasado">no ritmo atual termina ${fd(P.projecao)} (+${P.atraso} dias úteis)</span>` : P.projecao ? `<span class="ok">no ritmo atual termina ${fd(P.projecao)}</span>` : '';
  if (P.situacao === 'vencido') return `<span class="prazo atrasado"><b>Prazo vencido há ${P.vencidos} dias úteis</b><small>término era ${fd(P.fim)}${adt}${proj ? ' · ' + proj : ''}</small><span class="prazo-bar"><i style="width:100%"></i></span></span>`;
  return `<span class="prazo ${P.atraso > 0 ? 'risco' : ''}"><b>Dia ${P.passados} de ${P.total} dias úteis · faltam ${P.restantes}</b><span class="prazo-bar"><i style="width:${pct.toFixed(1)}%"></i></span>
    <small>término ${fd(P.fim)}${adt}${proj ? ' · ' + proj : ''}</small></span>`;
}
const brl = v => v === '' || v == null ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = v => { if (typeof v === 'number') return v; let s = String(v ?? '').trim().replace(/[R$\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = Number(s); return isNaN(n) ? 0 : n; };
const nf = n => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
/* verba (VB): o serviço não tem medida, então é lançado e mostrado em % do previsto (10% + 20% = 30%).
 * O que fica gravado continua sendo a quantidade (fração da verba): 25% de 1 VB = 0,25 */
const ehVerba = u => /^(vb|verba|%)$/i.test(String(u || '').replace(/[.\s]/g, ''));
const vbPct = (q, prev) => Number(prev) > 0 ? Number(q || 0) / Number(prev) * 100 : 0;
const vbQtd = (p, prev) => Number(p || 0) / 100 * (Number(prev) > 0 ? Number(prev) : 1);
/* quantidade com a unidade; verba vira % do previsto */
const qun = (q, u, prev) => ehVerba(u) ? (Math.round(vbPct(q, prev) * 10) / 10).toLocaleString('pt-BR') + '%' : nf(q) + (u ? ' ' + u : '');
const iso = d => d.toLocaleDateString('sv-SE');
const hoje = () => iso(new Date());
const maisDias = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const vencido = s => s && String(s).slice(0, 10) < hoje();
const ativo = (o, k = 'ativo') => o[k] === '' || o[k] == null || /^(sim|s|true|1)$/i.test(String(o[k]));
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

const IC = {
  menu: 'M3 6h18M3 12h18M3 18h18', x: 'M18 6L6 18M6 6l12 12', home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  cart: 'M3 3h2l2.4 12.4a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L22 7H6M9 21h.01M18 21h.01',
  box: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8', layers: 'M12 2l10 5-10 5L2 7l10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  money: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
  truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  building: 'M3 21h18M5 21V5l7-3 7 3v16M9 9h1M14 9h1M9 13h1M14 13h1M9 17h1M14 17h1',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6', back: 'M19 12H5M12 19l-7-7 7-7',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z', chevron: 'M9 18l6-6-6-6',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', check: 'M20 6L9 17l-5-5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  minus: 'M5 12h14', upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12', cal: 'M4 5h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM16 3v4M8 3v4M3 10h18M8 14h3M8 17h6', sliders2: 'M12 20V10M18 20V4M6 20v-4', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z', eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n]}"/></svg>`;

function toast(t, erro) {
  const p = document.createElement('p');
  if (erro) p.className = 'erro';
  p.textContent = t;
  $('#toast').appendChild(p);
  setTimeout(() => p.remove(), erro ? 8000 : 4000);
}

/* botões do HTML gerado usam data-acao (sem onclick inline, para valer a política de segurança do navegador) */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-acao]');
  if (!b) return;
  const f = { instalar: () => instalar(), rotear: () => rotear(), recarregar: () => location.reload(), descartarErros: () => descartarErros(), sincronizar: () => sincronizar() }[b.dataset.acao];
  if (f) f();
});

/* arquivos: fotos grandes do celular são reduzidas antes do envio */
const paraB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
function reduzirFoto(f) {
  return new Promise(ok => {
    const img = new Image(), u = URL.createObjectURL(f);
    img.onload = () => {
      const k = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      ok(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(u); ok(null); };
    img.src = u;
  });
}
async function lerArquivo(input) {
  const f = input && input.files && input.files[0];
  if (!f) return null;
  if (/^image\//i.test(f.type) && !/gif/i.test(f.type) && f.size > 600000) {
    const b = await reduzirFoto(f);
    if (b) return { nome: f.name.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', b64: b };
  }
  if (f.size > 10 * 1024 * 1024) throw new Error('Arquivo maior que 10 MB.');
  return { nome: f.name, mime: f.type || 'application/octet-stream', b64: await paraB64(f) };
}
const campoArquivo = (nome, rotulo, req) =>
  `<label>${rotulo}${req ? '' : ' <small>(opcional)</small>'}<input type="file" name="${nome}" accept="application/pdf,image/*" ${req ? 'required' : ''}></label>`;
const datas = campo => `<div class="datas">${[[0, 'Hoje'], [1, 'Amanhã'], [3, '3 dias'], [7, '1 semana'], [15, '15 dias'], [30, '30 dias']]
  .map(([d, t]) => `<button type="button" class="chip" data-campo="${campo}" data-dias="${d}">${t}</button>`).join('')}</div>`;
document.addEventListener('click', e => {
  const c = e.target.closest('.chip[data-dias]');
  if (!c) return;
  const f = c.closest('form');
  if (f && f.elements[c.dataset.campo]) { f.elements[c.dataset.campo].value = maisDias(+c.dataset.dias); f.elements[c.dataset.campo].dispatchEvent(new Event('change')); }
});
const wa = (tel, txt) => { let t = String(tel || '').replace(/\D/g, ''); if (!t) return ''; if (t.length <= 11) t = '55' + t; return `https://wa.me/${t}?text=${enc(txt)}`; };

/* ---------- instalação (PWA): Android e PC instalam pelo botão; iPhone/iPad pelo menu Compartilhar ---------- */
let PROMPT_INSTALAR = null;
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); PROMPT_INSTALAR = e; });
addEventListener('appinstalled', () => { PROMPT_INSTALAR = null; $$('.instalar').forEach(b => b.remove()); toast('App instalado! Abra pelo ícone "Size".'); });
const botaoInstalar = cl => instalado() ? '' : `<button type="button" class="instalar ${cl}" data-acao="instalar">${ic('download')}<span>Instalar o app</span></button>`;
async function instalar() {
  if (PROMPT_INSTALAR) {
    PROMPT_INSTALAR.prompt();
    try { await PROMPT_INSTALAR.userChoice; } catch (e) { /* cancelado */ }
    PROMPT_INSTALAR = null;
    return;
  }
  const passos = ehIOS()
    ? `<h3>iPhone / iPad</h3><ol><li>Abra este endereço no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima ⬆️).</li>
       <li>Role e toque em <b>Adicionar à Tela de Início</b>.</li><li>Toque em <b>Adicionar</b>. O ícone "Size" aparece junto dos outros apps.</li></ol>`
    : `<h3>Android (Chrome)</h3><ol><li>Toque no menu <b>⋮</b> no canto superior.</li><li>Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).</li></ol>
       <h3>Computador (Chrome ou Edge)</h3><ol><li>Clique no ícone de instalar na barra de endereço (monitor com seta ⬇️), ou no menu <b>⋮</b> → <b>Transmitir, salvar e compartilhar → Instalar página como app</b> (Chrome) / <b>Aplicativos → Instalar este site como aplicativo</b> (Edge).</li></ol>
       <h3>iPhone / iPad</h3><p>No Safari: Compartilhar ⬆️ → Adicionar à Tela de Início.</p>`;
  modal('Instalar o app', `${passos}<small>Endereço: <b>${esc(location.origin + location.pathname)}</b></small>`, { semRodape: true });
}

/* ---------- estado e API ---------- */
const S = { token: LS.get('cs_token'), sess: null, obraId: LS.get('cs_obra'), dados: null, ped: null, todos: false, adm: null };
const admin = () => !!(S.sess && S.sess.usuario.admin);
/* módulo Orçamentos (base de preços): não depende de obra; nível vem do cadastro do usuário */
const baseNivel = () => (S.sess && S.sess.usuario.orcamentos) || (admin() ? 'Gerir' : '');
const can = p => admin() || [].concat(p).some(x => S.dados && S.dados.permissoes.includes(x));
const obraAtual = () => (S.sess?.obras || []).find(o => o.id === S.obraId);
/* técnico de segurança: na obra só tem a documentação dos empreiteiros (página simples, sem o resto do menu) */
const soSeg = () => !admin() && !!S.dados && S.dados.permissoes.length > 0 && S.dados.permissoes.every(p => p === 'emp_docs');
const obraHome = () => soSeg() ? '#/seg' : '#/painel';
/* obra desativada (só o admin abre): dá para consultar, mas não há pendências, alertas nem contadores */
const obraInativa = () => !!obraAtual() && !obraAtual().ativa;
const AVISO_INATIVA = '<div class="aviso warn">Obra <b>desativada</b>: dá para consultar o histórico, mas pendências, alertas e atrasos não aparecem.</div>';

async function api(acao, d = {}) {
  let r;
  const t0 = performance.now();
  try {
    r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao, token: S.token, obra: S.obraId, ...d }) });
  } catch (e) { const x = new Error('Sem conexão com o servidor. Verifique a internet e tente de novo.'); x.rede = true; throw x; }
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch (e) {
    // sem sinal de verdade, alguns celulares devolvem uma página de erro do provedor em vez de falhar
    const x = new Error(navigator.onLine === false ? 'Sem conexão com o servidor.' : 'A API não respondeu corretamente. Confira a URL em config.js e a implantação do Apps Script (acesso "Qualquer pessoa").');
    x.rede = navigator.onLine === false; throw x;
  }
  tempoApi(acao, t0, j.t, t.length);
  if (j.w) agoraLimpar();
  if (!j.ok) {
    if (/^Sess[aã]o/.test(j.erro || '')) { sair(j.erro); }
    throw new Error(j.erro || 'Erro na API');
  }
  return j.dados;
}
/* ---------- telas que abrem toda hora (Início, Clientes, Orçamentos): abrem na hora com o que já está no aparelho ----------
 * e conferem com o servidor por trás; se veio algo diferente e a pessoa ainda está na mesma tela, desenha de novo no
 * mesmo ponto da página. Qualquer gravação (resposta com w) joga fora o guardado: depois de salvar, a tela vem atualizada. */
const AGORA = {}, AGORA_FRESCO = 20000;
const agoraChave = acao => 'cs_agora_' + ((S.sess && S.sess.usuario.id) || '') + '_' + acao;
function agoraLimpar() {
  Object.keys(AGORA).forEach(k => delete AGORA[k]);
  try { Object.keys(localStorage).filter(k => k.indexOf(LSP + 'cs_agora_') === 0).forEach(k => localStorage.removeItem(k)); } catch (e) { /* sem armazenamento */ }
}
/* o: { memoria: não guarda no aparelho (só enquanto o app está aberto), pode: () => false quando não dá para desenhar de
 * novo por trás (ex.: o orçamento tem alteração ainda não salva) } */
async function apiAgora(acao, dados, o = {}) {
  const k = agoraChave(acao) + (dados && dados.id ? '_' + dados.id : '');
  let c = AGORA[k];
  if (!c && !o.memoria) { try { const s = LS.get(k); if (s) c = AGORA[k] = { s, ate: 0 }; } catch (e) { /* sem armazenamento */ } }
  const buscar = () => api(acao, dados).then(d => {
    const s = JSON.stringify(d), mudou = !c || c.s !== s;
    c = AGORA[k] = { s, ate: Date.now() + AGORA_FRESCO };
    if (!o.memoria) {
      try {
        LS.set(k, s);
        // o.max: guarda só os N últimos desta ação no aparelho (ex.: 3 orçamentos), o mais antigo sai
        if (o.max) {
          const kl = agoraChave(acao) + '__lista', l = (() => { try { return JSON.parse(LS.get(kl) || '[]'); } catch (e) { return []; } })().filter(x => x !== k);
          l.push(k);
          while (l.length > o.max) { const fora = l.shift(); LS.del(fora); delete AGORA[fora]; }
          LS.set(kl, JSON.stringify(l));
        }
      } catch (e) { /* cheio: fica só na memória */ }
    }
    return { d, mudou };
  });
  if (!c) return (await buscar()).d;
  if (Date.now() > c.ate) {
    const rota = location.hash;
    c.ate = Date.now() + AGORA_FRESCO;
    buscar().then(r => { if (r.mudou && location.hash === rota && !$('#modal.on') && (!o.pode || o.pode())) { const y = scrollY; Promise.resolve(rotear()).then(() => scrollTo(0, y)); } }).catch(() => {});
  }
  return JSON.parse(c.s);   // cópia: a tela pode mexer nos dados
}
/* orçamento aberto há pouco abre na hora (orçamento, proposta e cronograma usam o mesmo) e confere por trás */
const propDetalhe = id => apiAgora('prop_detalhe', { id }, { max: 3, pode: () => !(typeof PP !== 'undefined' && PP.ed && PP.ed.sujo) && !(typeof CR !== 'undefined' && CR.ed && CR.ed.sujo) });
/* ---------- diagnóstico de lentidão: tempo de cada chamada e de cada tela (fica só neste aparelho) ----------
 * chamada: total (rede + Google acordar + servidor), servidor (srv), login/acesso (auth), abas e linhas lidas.
 * tela: do clique até aparecer, quantas chamadas e se foram uma atrás da outra (soma ≈ total). Vê em Configurações → Velocidade. */
const TEMPOS = { api: [], telas: [], ativa: null };
try { Object.assign(TEMPOS, JSON.parse(LS.get('cs_tempos') || '{}')); TEMPOS.ativa = null; } catch (e) { /* começa vazio */ }
function tempoApi(acao, t0, t, bytes) {
  const ms = Math.round(performance.now() - t0), x = { a: acao, ms, srv: t ? t.ms : null, auth: t ? t.auth : null, abas: t ? t.abas : null, lin: t ? t.linhas : null, kb: Math.round(bytes / 1024), em: Date.now() };
  TEMPOS.api.push(x);
  if (TEMPOS.ativa) { TEMPOS.ativa.n++; TEMPOS.ativa.soma += ms; }
  tempoGuardar();
}
const tempoGuardar = (() => { let tm; return () => { clearTimeout(tm); tm = setTimeout(() => { TEMPOS.api = TEMPOS.api.slice(-400); TEMPOS.telas = TEMPOS.telas.slice(-200); LS.set('cs_tempos', JSON.stringify({ api: TEMPOS.api, telas: TEMPOS.telas })); }, 1500); }; })();
/* nome da tela sem os códigos (#/orc/orcamento/PR-1234/proposta → #/orc/orcamento/…/proposta) para agrupar */
const telaNome = h => h.split('?')[0].replace(/\/[A-Z]{1,4}-?[0-9a-f]{3,}[^/]*/gi, '/…').replace(/\/\d+(?=\/|$)/g, '/…');

/* uma busca só por vez: quem pedir a lista enquanto ela está chegando espera a mesma resposta (a tela e o início não duplicam) */
async function pedidos(forcar) {
  if (S.ped && !forcar) return S.ped;
  if (!S.pedP || forcar) {
    const obra = S.obraId;
    S.pedP = api('pedidos_listar').then(r => { if (obra === S.obraId) { S.ped = r.pedidos; S.todos = r.todos; contadores(); } return r.pedidos; }).finally(() => { S.pedP = null; });
  }
  return S.pedP;
}
async function recarregarDados() {
  // guarda no aparelho para o app abrir sem sinal (diário de obra em campo)
  try { S.dados = await api('obra_dados'); LS.set('cs_dados_' + S.obraId, JSON.stringify(S.dados)); }
  catch (e) {
    const c = e.rede && LS.get('cs_dados_' + S.obraId);
    if (!c) throw e;
    S.dados = JSON.parse(c); S.offline = true;
  }
}

/* ---------- situações e filtros ---------- */
const SIT_CL = {
  'Aguardando autorização': 'b-apr', 'Aguardando cliente': 'b-cli', 'Aberto': 'b-aberto', 'Em cotação': 'b-cot', 'Aguardando aprovação': 'b-apr', 'Aguardando pagamento': 'b-fin', 'A pagar': 'b-fin', 'Aguardando NF': 'b-fin',
  'Liberar entrega': 'b-lib', 'Entrega liberada': 'b-lib', 'Recebido parcial': 'b-rec', 'Recebido': 'b-rec', 'Concluído': 'b-ok', 'Cancelado': 'b-canc'
};
const badge = s => `<span class="badge ${SIT_CL[s] || ''}">${esc(s)}</span>`;
/* condições de pagamento que o fornecedor oferece (à vista, faturado, parcelado), cada uma com o seu valor */
const opcoesOrc = o => { try { const L = JSON.parse(o.opcoes_json || '[]'); return Array.isArray(L) ? L : []; } catch (e) { return []; } };
const condTxt = x => x.tipo === 'avista' ? 'À vista / fat. direto' : x.tipo === 'faturado' ? `Faturado ${num(x.dias) || 30} dias` : x.tipo === 'parcelado' ? `Parcelado ${num(x.parcelas) || 2}×${x.dias ? ' a cada ' + num(x.dias) + ' dias' : ''}` : (x.texto || 'Condição');
function camposCond(L, prazoPadrao) {
  const g = t => (L || []).find(x => x.tipo === t) || {}, v = x => x.valor ? esc(String(x.valor).replace('.', ',')) : '';
  const a = g('avista'), f = g('faturado'), p = g('parcelado');
  return `<div class="conds"><small>Preencha só as condições que o fornecedor aceita (deixe o valor em branco nas outras).</small>
    <div class="cond" data-cond="avista"><b>À vista / faturamento direto</b><label>Valor total (R$)<input data-v inputmode="decimal" placeholder="0,00" value="${v(a)}"></label></div>
    <div class="cond" data-cond="faturado"><b>Faturado</b><label>Dias<input data-d inputmode="numeric" value="${esc(f.dias || prazoPadrao || 30)}"></label><label>Valor total (R$)<input data-v inputmode="decimal" placeholder="0,00" value="${v(f)}"></label></div>
    <div class="cond" data-cond="parcelado"><b>Parcelado</b><label>Parcelas<input data-p inputmode="numeric" value="${esc(p.parcelas || 3)}"></label><label>A cada (dias)<input data-d inputmode="numeric" value="${esc(p.dias || 30)}"></label><label>Valor total (R$)<input data-v inputmode="decimal" placeholder="0,00" value="${v(p)}"></label></div></div>`;
}
const lerCond = el => [...el.querySelectorAll('[data-cond]')].map(c => ({ tipo: c.dataset.cond, valor: (c.querySelector('[data-v]') || {}).value || '', dias: (c.querySelector('[data-d]') || {}).value || '', parcelas: (c.querySelector('[data-p]') || {}).value || '' })).filter(x => num(x.valor) > 0);
const PRIORIDADES = ['Baixa', 'Normal', 'Alta', 'Urgente'];
const prio = p => Math.max(0, PRIORIDADES.indexOf(p.prioridade));
// urgência (Alta/Urgente) só vale até o material chegar
const chegou = p => p.entrega === 'Recebido' || ['Concluído', 'Cancelado'].includes(p.status) || ['A pagar', 'Aguardando NF', 'Recebido'].includes(p.situacao) && !p.status;
const quente = p => prio(p) >= 2 && !chegou(p);
const tagPrio = p => quente(p) ? `<span class="urg">${esc(String(p.prioridade).toUpperCase())}</span>` : '';
const P_COMPRAS = ['compras_cotar', 'compras_definir', 'compras_aprovar', 'compras_liberar'];
const FILTROS = {
  andamento: { t: 'Em andamento', f: p => !['Concluído', 'Cancelado'].includes(p.status) },
  urgentes: { t: 'Urgentes', f: p => quente(p) && !['Concluído', 'Cancelado'].includes(p.status) },
  compras: { t: 'Compras', f: p => ['Aguardando autorização', 'Aberto', 'Em cotação', 'Aguardando cliente', 'Aguardando aprovação', 'Liberar entrega'].includes(p.situacao) },
  autorizar: { t: 'Requisições para autorizar', f: p => p.situacao === 'Aguardando autorização' },
  cliente: { t: 'Com o cliente', f: p => p.situacao === 'Aguardando cliente' },
  cotar: { t: 'Para cotar', f: p => p.situacao === 'Aberto' },
  cotacao: { t: 'Em cotação', f: p => p.situacao === 'Em cotação' },
  aprovar: { t: 'Aguardando aprovação', f: p => p.situacao === 'Aguardando aprovação' },
  liberar: { t: 'Liberar entrega', f: p => p.situacao === 'Liberar entrega' },
  receber: { t: 'A receber', f: p => p.status === 'Aprovado' && ['Entrega liberada', 'Recebido parcial'].includes(p.entrega) },
  nf: { t: 'Aguardando NF', f: p => p.status === 'Aprovado' && p.fin === 'Aguardando NF' },
  pagar: { t: 'A pagar', f: p => p.status === 'Aprovado' && ['Aguardando pagamento', 'A pagar'].includes(p.fin) },
  concluidos: { t: 'Concluídos', f: p => p.status === 'Concluído' },
  cancelados: { t: 'Cancelados', f: p => p.status === 'Cancelado' },
  todos: { t: 'Todos', f: () => true }
};
const conta = k => (S.ped || []).filter(FILTROS[k].f).length;

/* ---------- estrutura (menu lateral + topo) ---------- */
/* Módulos do app Size Engenharia. Cada módulo abre seus itens no menu lateral.
 * Para criar um novo módulo: acrescente aqui (itens + rotas) e as telas correspondentes. */
const MODULOS = [
  {
    id: 'compras', t: 'Compras', i: 'cart', home: '#/compras',
    desc: 'Pedidos de material, cotação, aprovação, recebimento, estoque e pagamentos',
    rotas: /^#\/(compras|novo|pedidos|pedido\/|estoque|financeiro|cad\/(materiais|fornecedores))/,
    itens: [
      { h: '#/compras', t: 'Painel', i: 'home', ok: () => true },
      { h: '#/novo', t: 'Novo pedido', i: 'plus', ok: () => can('pedido_abrir') },
      { h: '#/pedidos', t: 'Pedidos', i: 'list', ok: () => true },
      { h: '#/pedidos?k=compras', t: 'Cotação e compra', i: 'cart', ok: () => can(P_COMPRAS), c: 'compras' },
      { h: '#/pedidos?k=receber', t: 'Recebimento', i: 'box', ok: () => can('pedido_receber'), c: 'receber' },
      { h: '#/estoque', t: 'Estoque', i: 'layers', ok: () => can(['estoque_ver', 'estoque_movimentar', 'pedido_receber']) },
      { h: '#/financeiro', t: 'Financeiro', i: 'money', ok: () => can('financeiro'), c: 'pagar' },
      { h: '#/cad/materiais', t: 'Materiais', i: 'tag', ok: () => true },
      { h: '#/cad/fornecedores', t: 'Fornecedores', i: 'truck', ok: () => can(['cad_fornecedores', ...P_COMPRAS, 'financeiro']) }
    ]
  },
  {
    id: 'execucao', t: 'Execução', i: 'book', home: '#/exec',
    desc: 'Etapas da obra, diário de obra (RDO) com quantidades, equipes, clima e fotos, e o acompanhamento da produção',
    rotas: /^#\/(exec|diario|diarios|fvs|seg)/,
    itens: [
      { h: '#/exec', t: 'Painel da execução', i: 'chart', ok: () => can(['exec_ver', 'exec_planejar']), c: 'exec-alertas' },
      { h: '#/diario', t: 'Diário de obra', i: 'book', ok: () => can(['exec_lancar', 'exec_planejar']), c: 'exec-fila' },
      { h: '#/diarios', t: 'Diários (RDO)', i: 'file', ok: () => can(['exec_ver', 'exec_lancar', 'exec_planejar']), c: 'exec-revisar' },
      { h: '#/exec/relatorio', t: 'Relatórios', i: 'send', ok: () => can('exec_planejar') },
      { h: '#/fvs', t: 'FVS · Qualidade', i: 'clip', ok: () => can(['fvs_ver', 'fvs_preencher', 'fvs_aprovar']) },
      { h: '#/exec/equipes', t: 'Equipes e empreiteiros', i: 'users', ok: () => can(['exec_lancar', 'exec_planejar']) },
      { h: '#/seg', t: 'Documentação dos empreiteiros', i: 'shield', ok: () => can('emp_docs') }
    ]
  },
  {
    id: 'medicoes', t: 'Medições', i: 'sliders2', home: '#/med',
    desc: 'Contratos de empreiteiros (planilha, aditivos, minuta em PDF) e medições por frente de trabalho: contratado × executado × medido × pago, FVS aprovada, numeração e PDF no Drive',
    rotas: /^#\/(med|ctr|ctc|ass)/,
    itens: [
      { h: '#/med', t: 'Medições', i: 'sliders2', ok: () => can(['medicao_ver', 'medicao_lancar', 'medicao_aprovar']) },
      { h: '#/ctr', t: 'Contratos', i: 'file', ok: () => can(['contrato_ver', 'contrato_gerir']) },
      { h: '#/ctc', t: 'Contratações', i: 'send', ok: () => can(['contrato_ver', 'contrato_gerir']) || !!empNivel() },
      { h: '#/ass', t: 'Assinaturas', i: 'pen', ok: () => can(['contrato_ver', 'contrato_gerir', 'medicao_ver', 'medicao_aprovar', 'orc_gerir']) || !!empNivel() },
      { h: '#/med/empreiteiros', t: 'Empreiteiros da obra', i: 'users', ok: () => can(['medicao_ver', 'medicao_lancar', 'medicao_aprovar', 'contrato_ver', 'contrato_gerir']) }
    ]
  },
  {
    id: 'obra', t: 'Orçamento da obra', i: 'building', home: '#/obra',
    desc: 'Frentes gerais com o que cada uma precisa executar, valores de material e mão de obra, saldo consumido pelas frentes de execução e o que falta comprar',
    rotas: /^#\/obra/,
    itens: [
      { h: '#/obra', t: 'Painel da obra', i: 'chart', ok: () => can(['orc_ver', 'orc_gerir']) },
      { h: '#/obra/controle', t: 'Controle da obra', i: 'clip', ok: () => can(['orc_ver', 'orc_gerir', 'exec_planejar']) },
      { h: '#/obra/orcamento', t: 'Orçamento (quantidades)', i: 'list', ok: () => can(['orc_ver', 'orc_gerir']) },
      { h: '#/obra/financeiro', t: 'Valores (financeiro)', i: 'money', ok: () => can(['orc_ver', 'orc_gerir']) },
      { h: '#/obra/cronograma', t: 'Cronograma físico-financeiro', i: 'cal', ok: () => can(['orc_ver', 'orc_gerir']) },
      { h: '#/obra/relatorio', t: 'Relatório da obra', i: 'file', ok: () => can(['orc_ver', 'orc_gerir', 'exec_planejar']) }
    ]
  },
  {
    id: 'orcamentos', t: 'Orçamentos', i: 'calc', home: '#/orc/orcamentos', global: true,   // global: fica na parte "Empresa", sem depender de obra
    desc: 'Orçamentos de novos clientes a partir da base de preços da Size (insumos e composições); o orçamento aprovado vira obra',
    rotas: /^#\/orc/,
    itens: [
      { h: '#/orc/orcamentos', t: 'Orçamentos de clientes', i: 'file', ok: () => !!baseNivel() },
      { h: '#/orc', t: 'Base de preços', i: 'chart', ok: () => !!baseNivel() },
      { h: '#/orc/composicoes', t: 'Composições', i: 'layers', ok: () => !!baseNivel() },
      { h: '#/orc/insumos', t: 'Insumos', i: 'box', ok: () => !!baseNivel() },
      { h: '#/orc/sinapi', t: 'SINAPI (Caixa)', i: 'grid2', ok: () => !!baseNivel() },
      { h: '#/orc/importar', t: 'Importar composições', i: 'upload', ok: () => baseNivel() === 'Gerir' }
    ]
  },
  {
    id: 'empreiteiros', t: 'Empreiteiros', i: 'hardhat', home: '#/emp', global: true,
    desc: 'Cadastro único dos empreiteiros: ficha da empresa, funcionários e documentos com validade (avisa antes de vencer), obras onde trabalham e relatório de cada um',
    rotas: /^#\/emp/,
    itens: [
      { h: '#/emp', t: 'Cadastro e documentos', i: 'users', ok: () => !!empNivel() }
    ]
  },
  {
    id: 'topografia', t: 'Topografia', i: 'tripod', home: '#/topo', global: true,
    desc: 'Demandas do topógrafo (marcação, conferência, levantamento), agenda automática pela produção, diário do topógrafo com fotos, croqui e arquivo usado',
    rotas: /^#\/topo/,
    itens: [
      { h: '#/topo', t: 'Painel', i: 'home', ok: () => !!topoNivel(), c: 'topo-hoje' },
      { h: '#/topo/nova', t: 'Nova demanda', i: 'plus', ok: () => topoNivel() === 'Gerir' },
      { h: '#/topo/demandas', t: 'Demandas', i: 'list', ok: () => !!topoNivel() },
      { h: '#/topo/agenda', t: 'Agenda', i: 'calendar', ok: () => !!topoNivel() },
      { h: '#/topo/diarios', t: 'Diários do topógrafo', i: 'book', ok: () => !!topoNivel() },
      { h: '#/topo/producao', t: 'Produção', i: 'chart', ok: () => !!topoNivel() }
    ]
  }
];
const modOk = m => !m.itens || m.itens.some(n => n.ok());
const NAV_GERAL = [
  { sep: 'Obra', ok: () => !!S.dados },
  { h: '#/cad/frentes', t: 'Frentes de trabalho', i: 'grid', ok: () => !!S.dados && !soSeg() },
  { sep: 'Administração', ok: admin },
  { h: '#/admin/usuarios', t: 'Usuários e acessos', i: 'users', ok: admin },
  { h: '#/admin/obras', t: 'Obras', i: 'building', ok: admin },
  { h: '#/admin/clientes', t: 'Portal do cliente', i: 'eye', ok: admin },
  { h: '#/admin/config', t: 'Configurações', i: 'sliders', ok: admin }
];
/* pendências do usuário no módulo Compras (soma do que ele pode agir) */
function pendenciasCompras() {
  if (!S.ped || obraInativa()) return 0;
  return [['cotar', 'compras_cotar'], ['aprovar', 'compras_aprovar'], ['liberar', 'compras_liberar'], ['receber', 'pedido_receber'], ['pagar', 'financeiro']]
    .filter(([, p]) => can(p)).reduce((s, [k]) => s + conta(k), 0);
}

function montarShell() {
  $('#raiz').innerHTML = `<div class="shell">
    <aside class="menu" id="menu">
      <div class="marca"><img src="icon-192.png" alt=""><div><b>Size Engenharia</b><small>Sistema de gestão</small></div></div>
      <div class="obrabox" id="obrabox"></div>
      <nav class="nav" id="nav"></nav>
      ${botaoInstalar('no-menu')}
      <div class="rodape"><a href="#/conta">${ic('user')}<span>${esc(S.sess.usuario.nome)}</span></a><button id="sair" title="Sair">${ic('logout')}</button></div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="conteudo">
      <header class="topo"><button class="icbtn hamb" id="hamb" aria-label="Menu">${ic('menu')}</button><h1 id="titulo"></h1><span class="obra" id="obranome"></span>
        <button class="icbtn sino" id="sino" aria-label="Notificações">${ic('bell')}<span class="sino-n" hidden></span></button>
        <button class="icbtn" id="atualizar" aria-label="Atualizar">${ic('refresh')}</button></header>
      <main class="view" id="view"></main>
    </div></div>`;
  const abre = on => { $('#menu').classList.toggle('on', on); $('#scrim').classList.toggle('on', on); };
  $('#hamb').onclick = () => abre(true);
  $('#scrim').onclick = () => abre(false);
  $('#nav').onclick = e => { if (e.target.closest('a')) abre(false); };
  $('#sair').onclick = () => { if (confirm('Sair do app?')) sair(); };
  $('#atualizar').onclick = async () => { S.ped = null; try { await recarregarDados(); } catch (e) { toast(e.message, 1); } rotear(); };
  $('#sino').onclick = painelNotif;
  // arrastar da borda esquerda abre o menu; para a esquerda fecha (celular)
  let x0 = null;
  addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchend', e => {
    if (x0 == null || innerWidth >= 960) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (x0 < 24 && dx > 60) abre(true);
    if ($('#menu').classList.contains('on') && dx < -60) abre(false);
    x0 = null;
  }, { passive: true });
  montarMenu();
}

function montarMenu() {
  // obra aberta em destaque no topo do menu (trocar = voltar ao Início da empresa)
  const ob = obraAtual();
  $('#obrabox').innerHTML = ob ? `<div class="ob-atual"><span class="ob-sig">${esc(ob.sigla || ob.nome.slice(0, 2))}</span><div><small>Obra aberta</small><b>${esc(ob.nome)}</b>${ob.ativa ? '' : '<small>desativada</small>'}</div>
      ${multiObra() ? `<button type="button" class="ob-trocar" id="obTrocar" title="Trocar de obra / voltar ao Início">${ic('refresh')}<span>Trocar</span></button>` : ''}</div>`
    : S.sess.obras.length ? `<a class="ob-escolher" href="#/inicio">${ic('building')}<span><b>Nenhuma obra aberta</b><small>Escolha no Início</small></span></a>` : '';
  if ($('#obTrocar')) $('#obTrocar').onclick = () => { $('#menu').classList.remove('on'); $('#scrim').classList.remove('on'); sairObra(); };
  $('#obranome').textContent = ob?.nome || '';
  const link = n => n.breve ? `<div class="sub-breve">${ic(n.i)}<span>${n.t}</span><small>em breve</small></div>`  : `<a href="${n.h}" data-h="${n.h}">${ic(n.i)}<span>${n.t}</span>${n.c ? `<span class="cont" data-c="${n.c}" hidden></span>` : ''}</a>`;
  const aberto = LS.get('cs_mod') || 'compras';
  const modulo = m => m.breve
    ? `<div class="mod breve">${ic(m.i)}<span>${m.t}</span><small>em breve</small></div>`
    : `<button type="button" class="mod" data-mod="${m.id}" aria-expanded="${aberto === m.id}">${ic(m.i)}<span>${m.t}</span><span class="cont" data-c="mod-${m.id}" hidden></span>${ic('chevron')}</button>
        <div class="sub" data-sub="${m.id}" ${aberto === m.id ? '' : 'hidden'}>${m.itens.filter(n => n.ok()).map(link).join('')}</div>`;
  // dois níveis: a obra aberta (só o que depende da planilha da obra) e a empresa (orçamentos, base de preços, administração)
  const daObra = S.dados && !soSeg() ? MODULOS.filter(m => !m.global && modOk(m)) : [], daEmpresa = MODULOS.filter(m => m.global && modOk(m));
  const inicio = multiObra() || !S.dados ? '#/inicio' : obraHome();
  $('#nav').innerHTML = `<a href="${inicio}" data-h="${inicio}">${ic('home')}<span>Início</span></a>
    ${soSeg() ? `<div class="sep">Obra</div><a href="#/seg" data-h="#/seg">${ic('shield')}<span>Documentação</span></a>` : ''}
    ${daObra.length ? `<div class="sep">Obra</div><a href="#/painel" data-h="#/painel">${ic('grid')}<span>Painel da obra</span></a>${daObra.map(modulo).join('')}` : ''}
    ${NAV_GERAL.filter(n => n.ok() && !n.sep && !n.h.startsWith('#/admin')).map(link).join('')}
    ${daEmpresa.length || admin() ? '<div class="sep">Empresa</div>' : ''}${daEmpresa.map(modulo).join('')}
    ${NAV_GERAL.filter(n => n.ok() && !n.sep && n.h.startsWith('#/admin')).map(link).join('')}`;
  $$('#nav .mod[data-mod]').forEach(b => {
    b.onclick = () => {
      const sub = $(`#nav [data-sub="${b.dataset.mod}"]`), abrir = sub.hidden;
      $$('#nav .sub').forEach(s => { s.hidden = true; });
      $$('#nav .mod[data-mod]').forEach(x => x.setAttribute('aria-expanded', 'false'));
      sub.hidden = !abrir;
      b.setAttribute('aria-expanded', String(abrir));
      LS.set('cs_mod', abrir ? b.dataset.mod : '-');
    };
  });
  marcarMenu();
  contadores();
}
function marcarMenu() {
  const h = location.hash || '#/inicio';
  $$('#nav a').forEach(a => a.classList.toggle('on', h === a.dataset.h || (a.dataset.h === '#/pedidos' && /^#\/pedido\//.test(h))));
  const m = MODULOS.find(x => x.rotas && x.rotas.test(h));
  if (m) {
    const sub = $(`#nav [data-sub="${m.id}"]`);
    if (sub && sub.hidden) { sub.hidden = false; $(`#nav [data-mod="${m.id}"]`).setAttribute('aria-expanded', 'true'); }
  }
}
function contadores() {
  $$('#nav .cont').forEach(c => {
    const k = c.dataset.c;
    const n = /^(topo-|mod-topografia)/.test(k) ? (typeof contTopo === 'function' ? contTopo(k) : 0) : obraInativa() ? 0 : /^(exec-|mod-execucao)/.test(k) ? (typeof contExec === 'function' ? contExec(k) : 0) : /^(med-|mod-medicoes|mod-obra|mod-orcamentos)/.test(k) ? 0 : !S.ped ? 0 : k === 'mod-compras' ? pendenciasCompras() : conta(k);
    c.textContent = n; c.hidden = !n;
  });
}
function titulo(t) { $('#titulo').textContent = t; document.title = t + ' · Size Engenharia'; }
function view(html) { $('#view').innerHTML = html; }
function carregandoView() { view('<div class="carregando"><span class="spin"></span></div>'); }

async function trocarObra(id) {
  S.obraId = id; LS.set('cs_obra', id); S.ped = null; S.dados = null;
  carregandoView();
  try { await recarregarDados(); } catch (e) { toast(e.message, 1); }
  montarMenu();
  if (S.dados && !S.offline) pedidos().catch(() => {});
  if (/^#\/(pedido\/|inicio)/.test(location.hash) || !location.hash || rotaEmpresa(location.hash)) location.hash = obraHome();
  else rotear();
}
/* sai da obra e volta para o Início da empresa */
function sairObra() {
  S.obraId = ''; S.dados = null; S.ped = null; LS.del('cs_obra');
  montarMenu();
  if (location.hash === '#/inicio') rotear(); else location.hash = '#/inicio';
}
/* telas que não dependem de obra (Início da empresa, Orçamentos, administração, conta) */
const rotaEmpresa = h => /^(#\/?)?$|^#\/(inicio|orc|admin|conta|topo|emp)(\/|\?|$)/.test(h);
/* tem mais de um lugar para ir: várias obras, administração, o módulo Orçamentos ou a Topografia */
const multiObra = () => admin() || !!baseNivel() || !!(typeof topoNivel === 'function' && topoNivel()) || !!(typeof empNivel === 'function' && empNivel()) || (S.sess?.obras || []).filter(o => o.ativa).length > 1;

/* ---------- rotas ---------- */
const ROTAS = [
  [/^#\/painel$/, vHome], [/^#\/compras$/, vInicio], [/^#\/novo$/, vNovo], [/^#\/pedidos(?:\?(.*))?$/, vPedidos], [/^#\/pedido\/(.+)$/, vPedido],
  [/^#\/estoque$/, vEstoque], [/^#\/financeiro(?:\?(.*))?$/, vFinanceiro], [/^#\/cad\/(\w+)$/, vCad], [/^#\/conta$/, vConta], [/^#\/conta\/velocidade$/, vVelocidade],
  [/^#\/admin\/usuarios$/, vUsuarios], [/^#\/admin\/obras$/, vObras], [/^#\/admin\/config$/, vConfig]
];
let rotaN = 0;
/* Tela instantânea: ao sair de uma tela, guarda como ela estava (só na memória, até 20 telas). Ao voltar, mostra essa
 * cópia na hora, apagada e sem clique, enquanto a versão nova chega do servidor; nada é aprovado ou salvo em cima dela. */
const SNAP = new Map();
let rotaAtual = null;
const snapChave = h => (S.obraId || '') + '|' + h;
function snapGuardar() {
  const v = $('#view');
  if (!rotaAtual || !v || v.classList.contains('vel') || v.querySelector(':scope > .carregando, :scope > .aviso.erro')) return;
  SNAP.delete(rotaAtual.k);
  SNAP.set(rotaAtual.k, { html: v.innerHTML, titulo: $('#titulo').textContent });
  while (SNAP.size > 20) SNAP.delete(SNAP.keys().next().value);
}
async function rotear() {
  if (!S.sess) return;
  if (S.sess.cliente) return portalRotear();
  const h = location.hash || '#/inicio', id = ++rotaN;
  snapGuardar();
  rotaAtual = { k: snapChave(h) };
  marcarMenu();
  fecharModal();
  if (!S.dados && !rotaEmpresa(h)) {
    // tela de obra sem obra aberta: escolher no Início (sem obra nenhuma liberada, o aviso de sempre)
    if (!S.sess.obras.length && !baseNivel()) return semObra();
    toast('Escolha a obra no Início.');
    location.hash = '#/inicio';
    return;
  }
  if (soSeg() && !/^#\/(seg|conta|inicio)(\/|\?|$)/.test(h)) { location.hash = '#/seg'; return; }
  for (const [re, fn] of ROTAS) {
    const m = h.match(re);
    if (!m) continue;
    const sn = SNAP.get(rotaAtual.k), v = $('#view');
    if (sn) { v.innerHTML = sn.html; v.classList.add('vel'); titulo(sn.titulo); window.scrollTo(0, 0); } else { v.classList.remove('vel'); carregandoView(); }
    const tm = TEMPOS.ativa = { t: telaNome(h), ini: performance.now(), n: 0, soma: 0, snap: !!sn };
    try { await fn(...m.slice(1).map(x => x && decodeURIComponent(x))); }
    catch (e) { if (id === rotaN && S.token) view(`<div class="aviso erro">${esc(e.message)}</div><button class="btn sec" data-acao="rotear">Tentar de novo</button>`); }
    if (id === rotaN) {
      v.classList.remove('vel');
      TEMPOS.ativa = null;
      TEMPOS.telas.push({ t: tm.t, ms: Math.round(performance.now() - tm.ini), n: tm.n, soma: Math.round(tm.soma), snap: tm.snap, em: Date.now() });
      tempoGuardar();
    }
    if (!sn) window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/inicio';
}
addEventListener('hashchange', rotear);
function semObra() {
  titulo('Compras');
  view(`<div class="card vazio"><p><b>Nenhuma obra liberada para você.</b></p>${admin() ? '<a class="btn" href="#/admin/obras">Criar a primeira obra</a>' : '<p>Peça ao administrador para liberar seu acesso.</p>'}
    ${baseNivel() ? `<p>Você tem acesso ao módulo Orçamentos.</p><a class="btn sec" href="#/orc">${ic('calc')} Abrir a base de preços</a>` : ''}</div>`);
}

/* ---------- login ---------- */
function telaLogin(msg) {
  if (window.CLIENTE && typeof portalLogin === 'function') return portalLogin(msg);   // endereço próprio do cliente: login com a marca dele
  $('#raiz').innerHTML = `<div class="login"><form class="card" id="f">
    <img class="logo" src="logo.png" alt="Size Engenharia"><div class="sistema">Sistema de gestão</div>
    ${msg ? `<div class="aviso warn">${esc(msg)}</div>` : ''}
    <label>Usuário ou e-mail<input name="login" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
    <label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
    <button class="btn full">Entrar</button><button type="button" class="linkbtn esqueci" data-esqueci>Esqueci minha senha</button>${botaoInstalar('no-login')}</form></div>`;
  ligarEsqueci();
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, b = $('button', f);
    b.disabled = true; b.textContent = 'Entrando…';
    try {
      const d = await api('login', { login: f.login.value, senha: f.senha.value });
      S.token = d.token; LS.set('cs_token', d.token);
      S.sess = d; LS.set('cs_sess', JSON.stringify(d));
      iniciar();
    } catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Entrar'; }
  };
}
/* esqueci minha senha: pede o usuário ou e-mail; o servidor manda um link (30 min) para o e-mail do cadastro */
function ligarEsqueci() {
  const b = $('[data-esqueci]');
  if (!b) return;
  b.onclick = () => {
    const ja = $('#f') && $('#f').login ? $('#f').login.value.trim() : '';
    modal('Esqueci minha senha', `<p>Digite o seu usuário ou e-mail. Enviamos um link para o <b>e-mail do seu cadastro</b> para você criar uma senha nova.</p>
      <label>Usuário ou e-mail<input name="login" required autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(ja)}"></label>
      <small>Não tem e-mail no cadastro? Peça uma senha provisória ao administrador.</small>`, {
      ok: 'Enviar link',
      onOk: async f => {
        const r = await api('senha_esqueci', { login: f.login.value });
        modal('Confira o seu e-mail', `<div class="aviso info">${esc(r.msg)}</div>`, { semRodape: true });
        return false;
      }
    });
  };
}
/* link do e-mail (?redef=...): cria a senha nova e já entra */
function telaRedefinir(tk) {
  const C = window.CLIENTE;
  if (C && typeof pcTema === 'function') pcTema(C.cor, C.cor2);
  $('#raiz').innerHTML = `<div class="login"><form class="card" id="f">
    <div class="marca"><img src="${C ? 'c/' + esc(C.slug) + '/icon-192.png' : 'icon-192.png'}" alt=""><div><b>Criar senha nova</b><small>${esc(C ? C.nome || '' : 'Size Engenharia')}</small></div></div>
    <label>Nova senha (mín. 10 caracteres)<input name="nova" type="password" minlength="10" autocomplete="new-password" required></label>
    <label>Repita a nova senha<input name="nova2" type="password" minlength="10" autocomplete="new-password" required></label>
    <button class="btn full">Salvar e entrar</button><button type="button" class="linkbtn" id="vol">Voltar para a entrada</button></form></div>`;
  const limpar = () => history.replaceState(null, '', location.pathname + location.hash);
  $('#vol').onclick = () => { limpar(); telaLogin(); };
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, b = $('button', f);
    if (f.nova.value !== f.nova2.value) return toast('As senhas não conferem.', 1);
    b.disabled = true; b.textContent = 'Salvando…';
    try {
      const d = await api('senha_redefinir', { t: tk, nova: f.nova.value });
      limpar();
      S.token = d.token; LS.set('cs_token', d.token);
      S.sess = d; LS.set('cs_sess', JSON.stringify(d));
      toast(d.msg);
      iniciar();
    } catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Salvar e entrar'; }
  };
}
function sair(msg) {
  // o aparelho deixa de receber os avisos de quem saiu (a próxima pessoa que entrar registra de novo, se já tinha ativado)
  if (S.token && LS.get('cs_fcm')) api('push_remover', { fcm: LS.get('cs_fcm') }).catch(() => { });
  if (S.token && !msg) api('sair').catch(() => { });   // o token deste aparelho deixa de valer no servidor
  LS.del('cs_fcm_reg'); LS.del('cs_fcm_u');
  S.token = ''; S.sess = null; S.dados = null; S.ped = null; S.adm = null;
  SNAP.clear(); rotaAtual = null;
  clearInterval(NOTIF.timer);
  LS.del('cs_token'); LS.del('cs_sess');
  fecharModal();
  telaLogin(typeof msg === 'string' ? msg : '');
}
function telaTrocarSenha() {
  if (S.sess.cliente && typeof pcTema === 'function') pcTema(S.sess.cliente.cor, S.sess.cliente.cor2);
  $('#raiz').innerHTML = `<div class="login"><form class="card" id="f">
    <div class="marca"><img src="${S.sess.cliente && S.sess.cliente.publicado ? 'c/' + esc(S.sess.cliente.slug) + '/icon-192.png' : window.CLIENTE ? 'c/' + esc(window.CLIENTE.slug) + '/icon-192.png' : 'icon-192.png'}" alt=""><div><b>Defina sua senha</b><small>${esc(S.sess.usuario.nome)}</small></div></div>
    <div class="aviso info">Você entrou com uma senha provisória. Crie a sua para continuar.</div>
    <label>Senha provisória<input name="atual" type="password" autocomplete="current-password" required></label>
    <label>Nova senha (mín. 10 caracteres)<input name="nova" type="password" minlength="10" autocomplete="new-password" required></label>
    <label>Repita a nova senha<input name="nova2" type="password" minlength="10" autocomplete="new-password" required></label>
    <button class="btn full">Salvar e entrar</button><button type="button" class="linkbtn" id="out">Sair</button></form></div>`;
  $('#out').onclick = () => sair();
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    if (f.nova.value !== f.nova2.value) return toast('As senhas não conferem.', 1);
    try { const r = await api('trocarSenha', { atual: f.atual.value, nova: f.nova.value }); if (r.token) { S.token = r.token; LS.set('cs_token', r.token); } S.sess.usuario.trocar_senha = false; toast('Senha definida.'); iniciar(); }
    catch (x) { toast(x.message, 1); }
  };
}

async function iniciar() {
  if (S.sess.usuario.trocar_senha) return telaTrocarSenha();
  if (S.sess.cliente) return portalIniciar();   // usuário do portal do cliente (portal.js)
  if (window.CLIENTE) return sair('Este endereço é do portal do cliente. A equipe da Size entra pelo app da Size.');
  // Início da empresa por padrão; entra direto na obra quando: o link é de uma tela da obra (notificação, atalho),
  // está sem sinal (o diário funciona offline) ou a pessoa só tem uma obra e nada fora dela
  const ativas = S.sess.obras.filter(o => o.ativa), atual = S.sess.obras.find(o => o.id === S.obraId);
  const telaObra = !!location.hash && !rotaEmpresa(location.hash);
  if (!multiObra() && ativas.length === 1) S.obraId = ativas[0].id;
  else if (!(atual && (telaObra || S.offline))) S.obraId = '';
  if (S.obraId) LS.set('cs_obra', S.obraId); else LS.del('cs_obra');
  S.dados = null;
  if (S.obraId) { try { await recarregarDados(); } catch (e) { toast(e.message, 1); } }
  if (S.obraId && /^(#\/inicio)?$/.test(location.hash)) history.replaceState(null, '', obraHome());
  // topógrafo sem obra liberada: abre direto na Topografia
  else if (!S.obraId && !ativas.length && !admin() && !baseNivel() && typeof topoNivel === 'function' && topoNivel() && /^(#\/?(inicio)?)?$/.test(location.hash)) history.replaceState(null, '', '#/topo');
  montarShell();
  rotear();
  if (S.dados && !S.offline) pedidos().catch(() => {});
  iniciarNotif();
  if (typeof iniciarExec === 'function') iniciarExec();
  // contador do menu da Topografia (demandas de hoje / atrasadas)
  if (typeof topoNivel === 'function' && topoNivel() && !/^#\/topo/.test(location.hash)) setTimeout(() => topoCarregar().catch(() => {}), 3000);
  // topógrafo (celular da empresa): manda a localização ao abrir o app
  if (typeof topoLocalIniciar === 'function') setTimeout(topoLocalIniciar, 1500);
}
async function boot() {
  const qs = new URLSearchParams(location.search);
  if (qs.get('obra')) { S.obraId = qs.get('obra'); LS.set('cs_obra', S.obraId); history.replaceState(null, '', location.pathname + location.hash); }
  if (typeof API_URL === 'undefined' || /COLE_AQUI/.test(API_URL)) {
    $('#raiz').innerHTML = '<div class="login"><div class="card"><b>Configuração pendente</b><p>Cole a URL do Apps Script em <code>config.js</code>.</p></div></div>';
    return;
  }
  // link de "Esqueci minha senha" (vale mesmo com outra pessoa logada neste aparelho: quem tem o link cria a senha e entra)
  if (qs.get('redef')) return telaRedefinir(qs.get('redef'));
  if (!S.token) return telaLogin();
  // abertura na hora: com a sessão guardada neste aparelho, o app abre já e confere com o servidor por trás
  // (senha trocada ou acesso tirado: o api() derruba para o login; obras/permissões mudaram: redesenha com a nova)
  const guard = (() => { try { return JSON.parse(LS.get('cs_sess') || 'null'); } catch (e) { return null; } })();
  if (guard && guard.usuario && !guard.usuario.trocar_senha) {
    S.sess = guard;
    iniciar();
    api('sessao').then(s => {
      const novo = JSON.stringify(s);
      if (novo === LS.get('cs_sess')) return;
      LS.set('cs_sess', novo);
      const mudou = JSON.stringify([guard.obras, guard.usuario, guard.cliente || null]) !== JSON.stringify([s.obras, s.usuario, s.cliente || null]);
      S.sess = s;
      if (mudou && !$('#modal.on')) iniciar();
    }).catch(e => { if (e.rede) S.offline = true; });
    return;
  }
  try { S.sess = await api('sessao'); LS.set('cs_sess', JSON.stringify(S.sess)); } catch (e) {
    // sem sinal: abre com a última sessão guardada (o diário funciona offline)
    const c = e.rede && LS.get('cs_sess');
    if (c) { S.sess = JSON.parse(c); S.offline = true; return iniciar(); }
    if (S.token) $('#raiz').innerHTML = `<div class="login"><div class="card"><div class="aviso erro">${esc(e.message)}</div><button class="btn" data-acao="recarregar">Tentar de novo</button></div></div>`; return; }
  iniciar();
}

/* ---------- modal ---------- */
function modal(tituloM, corpo, { ok = 'Confirmar', onOk, larga, semRodape } = {}) {
  const m = $('#modal');
  m.innerHTML = `<div class="mfundo"></div><form class="mcaixa ${larga ? 'larga' : ''}">
    <header><h2>${tituloM}</h2><button type="button" class="icbtn fechar" aria-label="Fechar">${ic('x')}</button></header>
    <div class="mcorpo">${corpo}</div>
    ${semRodape ? '' : `<footer><button type="button" class="btn sec fechar">Voltar</button><button class="btn" type="submit">${ok}</button></footer>`}</form>`;
  m.classList.add('on');
  document.body.classList.add('travado');
  const f = $('form', m);
  $$('.fechar', m).forEach(b => { b.onclick = fecharModal; });
  $('.mfundo', m).onclick = fecharModal;
  f.onsubmit = async e => {
    e.preventDefault();
    if (!onOk) return fecharModal();
    const b = $('button[type=submit]', f), t = b.textContent;
    b.disabled = true; b.textContent = 'Aguarde…';
    try { const r = await onOk(f); if (r !== false) fecharModal(); }
    catch (x) { toast(x.message, 1); }
    if (document.body.contains(b)) { b.disabled = false; b.textContent = t; }
  };
  return f;
}
function fecharModal() { const m = $('#modal'); m.classList.remove('on'); m.innerHTML = ''; document.body.classList.remove('travado'); }

/* ---------- notificações: o que cada perfil tem para fazer, em todas as obras ---------- */
const ETAPA_NOTIF = {
  cli_compra: ['Compra para autorizar', 'cart'], cli_orc: ['Orçamento', 'file'], cli_doc: ['Documento novo', 'book'], cli_diario: ['Diário de obra', 'camera'],
  cli_fvs: ['Qualidade', 'check'], cli_med: ['Medição', 'money'], cli_obra: ['Obra', 'building'], cli_ctc: ['Contratação para aprovar', 'send'], cli_ass: ['Documento para assinar', 'pen'],
  emp_vencido: ['Documento vencido', 'alert'], emp_vence: ['Documento vencendo', 'clock'], emp_falta: ['Documento faltando', 'alert'], ctc_proposta: ['Proposta de empreiteiro', 'send'], ctc_cliente: ['Contratação', 'check'],
  ctr_vence: ['Contrato vencendo', 'clock'], ass_size: ['Sua vez de assinar', 'pen'], ass_recusa: ['Assinatura recusada', 'alert'], ass_ok: ['Documento assinado', 'check'],
  autorizar: ['Requisição para autorizar', 'check'], cliente: ['Esperando o cliente', 'clock'], cli_ok: ['Cliente autorizou', 'check'], cli_recusa: ['Cliente não autorizou', 'alert'],
  cotar: ['Para cotar', 'cart'], definir: ['Orçamentos recebidos', 'file'], aprovar: ['Aprovar compra', 'check'], liberar: ['Liberar entrega', 'truck'],
  receber: ['Receber material', 'box'], entrega: ['Previsão de entrega', 'truck'], pagar: ['Pagamentos', 'money'], nf: ['Aguardando nota fiscal', 'file'],
  pago: ['Pagamentos concluídos', 'check'], meu: ['Meus pedidos', 'clock'], nf_conf: ['Nota com diferença', 'alert'],
  exec_aviso: ['Aviso do engenheiro', 'alert'], exec_diario: ['Diário de obra', 'book'], exec_alerta: ['Alerta de produção', 'chart'], exec_revisar: ['Diário para revisar', 'file'],
  fvs_aprovar: ['FVS para aprovar', 'check'], fvs_devolvida: ['FVS devolvida', 'alert'], fvs_verificar: ['FVS para verificar', 'clip'],
  medicao_aprovar: ['Medição para aprovar', 'check'], medicao_devolvida: ['Medição devolvida', 'alert'], sinapi: ['SINAPI do mês novo', 'grid2'], prop_cli: ['Portal do cliente', 'eye'],
  topo_nova: ['Topografia · demandas', 'tripod'], topo_amanha: ['Agenda de amanhã', 'calendar'], topo_adiada: ['Topografia · data mudada', 'calendar'], topo_concluida: ['Topografia · concluídas', 'check'],
  topo_cancelada: ['Topografia · canceladas', 'tripod'], cli_envio: ['Arquivo do cliente', 'file'], cota_email: ['E-mails do dia', 'alert'], cota_tempo: ['Limite do Google', 'clock'],
  outros: ['Outros avisos', 'alert']
};
// avisos só informativos: não contam no número do sino e somem quando abertos ou dispensados (Notificacoes.gs NOTIF_INFO_)
const NOTIF_INFO = ['meu', 'pago', 'entrega', 'topo_concluida', 'topo_adiada', 'topo_cancelada', 'ass_ok'];
const NOTIF = { itens: [], timer: null, primeira: true, conhecidos: new Set((() => { try { return JSON.parse(LS.get('cs_notif') || '[]'); } catch (e) { return []; } })()) };
async function buscarNotif() {
  if (!S.token || !S.sess) return;
  NOTIF.em = Date.now();
  let r;
  try { r = await api('notificacoes', LS.get('cs_fcm') && pushLigado() ? { push: LS.get('cs_fcm') } : {}); } catch (e) { return; }
  if (r.ger_base && typeof bpGer === 'function') bpGer(r.ger_base);
  const novos = r.itens.filter(i => !NOTIF.conhecidos.has(i.id));
  // na primeira vez que o aparelho usa o app, só registra; depois avisa tudo que for novo
  if (novos.length && (!NOTIF.primeira || NOTIF.conhecidos.size)) avisarNovos(novos);
  NOTIF.primeira = false;
  NOTIF.itens = r.itens;
  NOTIF.conhecidos = new Set(r.itens.map(i => i.id));
  LS.set('cs_notif', JSON.stringify([...NOTIF.conhecidos]));
  atualizarSino();
  if (typeof empAtualizarPend === 'function') empAtualizarPend();   // pendências nos cartões das obras do Início
}
/* o sino não disputa com a tela: a primeira busca espera a tela abrir; com o aviso no celular ligado o push já
 * avisa na hora, então a consulta fica a cada 3 minutos (senão, a cada 2). App aberto e ninguém mexendo há 10 min
 * (PC esquecido aberto): para de consultar; no primeiro toque, tecla ou rolagem busca na hora. */
const NOTIF_PARADO = 600000;
function iniciarNotif() {
  clearInterval(NOTIF.timer); clearTimeout(NOTIF.ini);
  NOTIF.primeira = true; NOTIF.mexeu = Date.now();
  NOTIF.ini = setTimeout(() => buscarNotif().then(pushSincronizar), 2500);
  NOTIF.timer = setInterval(() => {
    if (!document.hidden && Date.now() - (NOTIF.mexeu || 0) < NOTIF_PARADO && Date.now() - (NOTIF.em || 0) >= (LS.get('cs_fcm') && pushLigado() ? 180000 : 120000) - 2000) buscarNotif();
  }, 60000);
}
function notifMexeu() {
  const parado = Date.now() - (NOTIF.mexeu || 0) >= NOTIF_PARADO;
  NOTIF.mexeu = Date.now();
  if (parado && S.sess && !document.hidden && Date.now() - (NOTIF.em || 0) > 30000) buscarNotif();
}
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => document.addEventListener(ev, notifMexeu, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) NOTIF.mexeu = Date.now(); if (!document.hidden && S.sess && Date.now() - (NOTIF.em || 0) > 30000) buscarNotif(); });
function atualizarSino() {
  const b = $('#sino .sino-n');
  if (!b) return;
  const n = NOTIF.itens.filter(i => !NOTIF_INFO.includes(i.etapa)).length; // avisos informativos não contam como pendência
  b.textContent = n > 99 ? '99+' : n;
  b.hidden = !n;
}
const urlNotif = i => (i.obra ? './?obra=' + enc(i.obra) : './') + (i.rota || '#/pedido/' + enc(i.numero));
function avisarNovos(novos) {
  const caixa = $('#avisos') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'avisos', className: 'avisos' }));
  novos.slice(0, 3).forEach(i => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'aviso-pop';
    el.innerHTML = `${ic((ETAPA_NOTIF[i.etapa] || [])[1] || 'bell')}<span><b>${i.numero ? esc(i.numero) + ' · ' : ''}${esc((ETAPA_NOTIF[i.etapa] || [i.etapa])[0])}</b><small>${esc(i.texto)}${i.resumo ? ' — ' + esc(i.resumo) : ''}</small></span>`;
    el.onclick = () => { el.remove(); abrirNotif(i); };
    caixa.appendChild(el);
    setTimeout(() => el.remove(), 12000);
  });
  if (novos.length > 3) toast(`+${novos.length - 3} notificações. Toque no sino para ver.`);
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden && navigator.serviceWorker) {
    navigator.serviceWorker.ready.then(reg => novos.slice(0, 5).forEach(i => reg.showNotification((i.numero ? i.numero + ' · ' : '') + ((ETAPA_NOTIF[i.etapa] || [i.etapa])[0]), {
      body: i.texto + (i.resumo ? ' — ' + i.resumo : '') + (S.sess.obras.length > 1 ? ' (' + i.obra_nome + ')' : ''), icon: 'icon-192.png', badge: 'icon-192.png', tag: i.id, data: { url: urlNotif(i) },
      vibrate: [200, 100, 200], silent: false, renotify: true
    }))).catch(() => {});
  } else { tocarAviso(novos.some(i => prio(i) >= 2)); }
}
/* som + vibração dos avisos. O navegador só libera o som depois do primeiro toque na tela, então o áudio é "destravado" aí. */
const SOM = { ctx: null };
function destravarSom() {
  try {
    if (!SOM.ctx) SOM.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (SOM.ctx.state === 'suspended') SOM.ctx.resume();
  } catch (e) { /* sem áudio neste aparelho */ }
}
['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, destravarSom, { passive: true }));
function tocarAviso(urgente) {
  try { if (navigator.vibrate) navigator.vibrate(urgente ? [300, 120, 300, 120, 300] : [200, 100, 200]); } catch (e) { }
  const c = SOM.ctx;
  if (!c || c.state !== 'running') return;
  // "plim-plom" curto; urgente toca duas vezes
  const notas = urgente ? [880, 660, 880, 660] : [880, 660];
  notas.forEach((f, k) => {
    const t = c.currentTime + k * 0.18, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.17);
  });
}
/* tira do sino (nesta tela na hora; no servidor vale para todos os aparelhos da pessoa) */
function dispensarNotif(ids) {
  ids = ids.filter(Boolean);
  if (!ids.length) return;
  NOTIF.itens = NOTIF.itens.filter(i => !ids.includes(i.id));
  atualizarSino();
  api('notif_dispensar', { ids }).catch(() => {});
}
async function abrirNotif(i) {
  if (!i) return;
  if (NOTIF_INFO.includes(i.etapa)) dispensarNotif([i.id]);
  fecharModal();
  if (i.obra && i.obra !== S.obraId) await trocarObra(i.obra);
  location.hash = i.rota || '#/pedido/' + enc(i.numero);
}
function painelNotif() {
  // etapa sem rótulo no app (aviso novo do servidor) vai para "Outros avisos": nada some da lista
  const grupos = Object.keys(ETAPA_NOTIF).map(k => [k, NOTIF.itens.filter(i => k === 'outros' ? !ETAPA_NOTIF[i.etapa] || i.etapa === 'outros' : i.etapa === k)]).filter(([, l]) => l.length);
  const variasObras = new Set(NOTIF.itens.map(i => i.obra)).size > 1;
  const perm = 'Notification' in window ? Notification.permission : 'indisponivel';
  const pp = pushPossivel(), ligado = pp && pushLigado();
  modal('Notificações', `${pp && perm !== 'denied' ? (ligado ? `<div class="aviso info">${ic('check')} Avisos ativos neste aparelho, mesmo com o app fechado.</div>
      <div class="linha-btn"><button type="button" class="btn sec" id="testeNotif">Enviar um teste</button> <button type="button" class="btn sec" id="desligaNotif">Desativar neste aparelho</button></div>`
      : `<button type="button" class="btn" id="ligaNotif">${ic('bell')} Ativar avisos neste aparelho (mesmo com o app fechado)</button>`) : ''}
    ${!pp && perm === 'default' ? `<button type="button" class="btn sec" id="ativarNotif">${ic('bell')} Avisar também quando o app estiver em segundo plano</button>` : ''}
    ${perm === 'denied' ? '<small>Os avisos do aparelho estão bloqueados nas configurações do navegador para este site.</small>' : ''}
    ${grupos.map(([k, l]) => { const info = NOTIF_INFO.includes(k) || k === 'sinapi'; return `<div class="notif-grupo"><div class="notif-tit">${ic(ETAPA_NOTIF[k][1])}<b>${ETAPA_NOTIF[k][0]}</b><span>${l.length}</span>${info ? `<button type="button" class="linkbtn notif-limpa" data-limpa="${k}">limpar</button>` : ''}</div>
      ${l.sort((a, b) => String(b.quando).localeCompare(String(a.quando))).map((i, n) => `<div class="notif-l"><button type="button" class="notif" data-n="${esc(i.id)}">
        <span><b>${esc(i.numero)}</b>${quente(i) ? ' <span class="urg">' + esc(String(i.prioridade).toUpperCase()) + '</span>' : ''}${variasObras ? ` <small>${esc(i.obra_nome)}</small>` : ''}<br>
        <small>${esc(i.texto)}${i.resumo ? ' — ' + esc(i.resumo) : ''}</small></span><small>${fdh(i.quando)}</small></button>${info ? `<button type="button" class="icbtn notif-x" data-x="${esc(i.id)}" title="Dispensar" aria-label="Dispensar">${ic('x')}</button>` : ''}</div>`).join('')}</div>`; }).join('')
    || '<p class="vazio">Nada pendente para você agora. 🎉</p>'}`, { semRodape: true });
  $$('#modal .notif').forEach(b => { b.onclick = () => abrirNotif(NOTIF.itens.find(i => i.id === b.dataset.n)); });
  $$('#modal [data-x]').forEach(b => { b.onclick = () => { dispensarNotif([b.dataset.x]); painelNotif(); }; });
  $$('#modal [data-limpa]').forEach(b => { b.onclick = () => { dispensarNotif(NOTIF.itens.filter(i => i.etapa === b.dataset.limpa).map(i => i.id)); painelNotif(); }; });
  const clique = (id, fn, ok) => { const b = $(id); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); toast(ok); } catch (e) { toast(e.message, 1); } painelNotif(); }; };
  clique('#ligaNotif', pushAtivar, 'Pronto: este aparelho vai avisar das novidades, mesmo com o app fechado.');
  clique('#desligaNotif', pushDesativar, 'Avisos desativados neste aparelho.');
  clique('#testeNotif', () => api('push_teste'), 'Teste enviado. Se não aparecer em alguns segundos, desative e ative de novo.');
  if ($('#ativarNotif')) $('#ativarNotif').onclick = async () => {
    const r = await Notification.requestPermission();
    toast(r === 'granted' ? 'Pronto: o aparelho vai avisar das novidades.' : 'Os avisos do aparelho não foram permitidos.', r !== 'granted');
    painelNotif();
  };
  buscarNotif();
}

async function verArquivo(id) {
  modal('Arquivo', '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
  try {
    const a = await api('arquivo_ver', { id });
    const bytes = Uint8Array.from(atob(a.b64), c => c.charCodeAt(0)), u = URL.createObjectURL(new Blob([bytes], { type: (x => /^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(x) ? x : 'application/octet-stream')(a.mime) }));
    const img = /^image\//.test(a.mime);
    $('#modal .mcorpo').innerHTML = `<div class="acoes"><a class="btn" href="${u}" target="_blank" rel="noopener">Abrir</a><a class="btn sec" href="${u}" download="${esc(a.nome)}">Baixar</a></div>
      <small>${esc(a.nome)}</small>${img ? `<img class="visor-img" src="${u}" alt="">` : /pdf/.test(a.mime) ? `<iframe class="visor" src="${u}"></iframe>` : ''}`;
  } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}

/* =====================================================================
 * TELAS
 * ===================================================================== */

/* ---------- início ---------- */
/* ---------- início: módulos ---------- */
/* painel da obra aberta (o Início da empresa fica em empresa.js) */
async function vHome() {
  titulo('Painel da obra');
  // pedidos e execução ao mesmo tempo (um não espera o outro)
  await Promise.all([S.dados && !S.offline ? pedidos().catch(() => {}) : null,
    S.dados && typeof carregarExec === 'function' && can(['exec_ver', 'exec_lancar', 'exec_planejar']) ? carregarExec().catch(() => {}) : null]);
  const pend = pendenciasCompras();
  view(`<div class="cab"><h2>${obraAtual() ? esc(obraAtual().nome) : 'Obra'}</h2>${multiObra() ? `<button type="button" class="btn sec peq" id="painelTrocar">${ic('back')} Trocar obra</button>` : ''}</div>
    ${S.offline ? '<div class="aviso warn">Sem sinal: mostrando os dados guardados no aparelho. O diário de obra funciona e envia sozinho quando o sinal voltar.</div>' : ''}
    ${obraInativa() ? AVISO_INATIVA : ''}
    <div class="modulos">${MODULOS.filter(m => !m.global && modOk(m)).map(m => m.breve
      ? `<div class="modulo breve"><span class="mic">${ic(m.i)}</span><b>${m.t}</b><small>${esc(m.desc)}</small><span class="badge">em breve</span></div>`
      : `<a class="modulo" href="${m.home}"><span class="mic">${ic(m.i)}</span><b>${m.t}</b><small>${esc(m.desc)}</small>
          ${m.id === 'compras' && pend ? `<span class="badge b-apr">${plural(pend, 'pendência', 'pendências')}</span>` : ''}
          ${m.id === 'execucao' && typeof contExec === 'function' && contExec('mod-execucao') ? `<span class="badge b-apr">${plural(contExec('mod-execucao'), 'pendência', 'pendências')}</span>` : ''}</a>`).join('')}</div>
    ${can('pedido_abrir') ? `<div class="acoes" style="margin-top:16px"><a class="btn" href="#/novo">${ic('plus')} Novo pedido de material</a></div>` : ''}`);
  if ($('#painelTrocar')) $('#painelTrocar').onclick = sairObra;
}

/* ---------- compras: painel ---------- */
async function vInicio() {
  titulo('Compras');
  const ps = await pedidos();
  const cards = [
    ['cotar', 'compras_cotar'], ['cotacao', ['compras_cotar', 'compras_definir']], ['aprovar', 'compras_aprovar'], ['liberar', 'compras_liberar'],
    ['receber', 'pedido_receber'], ['pagar', 'financeiro'], ['nf', ['financeiro', 'compras_cotar']], ['urgentes', null]
  ].filter(([, p]) => !p || can(p));
  const meus = ps.filter(p => String(p.solicitante_id) === S.sess.usuario.id && FILTROS.andamento.f(p));
  const inat = obraInativa();
  const atrasados = inat ? [] : ps.filter(p => FILTROS.andamento.f(p) && p.necessidade && vencido(p.necessidade) && !['Recebido', 'Concluído'].includes(p.situacao));
  view(`<div class="cab"><h2>Olá, ${esc(S.sess.usuario.nome.split(' ')[0])}</h2>${can('pedido_abrir') && !inat ? `<a class="btn" href="#/novo">${ic('plus')} Novo pedido</a>` : ''}</div>
    ${inat ? AVISO_INATIVA : ''}
    ${S.todos && !inat ? `<div class="kpis">${cards.map(([k]) => { const n = conta(k); return `<a class="kpi ${n ? '' : 'zero'} ${k === 'urgentes' && n ? 'quente' : ''}" href="#/pedidos?k=${k}"><b>${n}</b><span>${FILTROS[k].t}</span></a>`; }).join('')}</div>` : ''}
    ${atrasados.length && S.todos ? `<div class="card"><h3>Atrasados (data de necessidade vencida)</h3><div class="lista">${atrasados.slice(0, 8).map(p => cartao(p)).join('')}</div></div>` : ''}
    <div class="card"><h3>Meus pedidos em andamento</h3>${meus.length ? `<div class="lista">${meus.slice(0, 20).map(p => cartao(p)).join('')}</div>` : '<p class="vazio">Nenhum pedido seu em andamento.</p>'}</div>`);
  ligarCartoes();
}

/* ---------- cartão de pedido ---------- */
function cartao(p, sel) {
  const it = p.itens || [], f = it[0];
  const prazo = p.fin === 'A pagar' && p.vencimento ? `<span class="${vencido(p.vencimento) ? 'atrasado' : ''}">vence ${fd(p.vencimento)}</span>`
    : p.previsao && ['Entrega liberada', 'Recebido parcial'].includes(p.entrega) ? `<span class="${vencido(p.previsao) ? 'atrasado' : ''}">entrega prevista ${fd(p.previsao)}</span>`
    : p.necessidade && FILTROS.andamento.f(p) ? `<span class="${vencido(p.necessidade) && !['Recebido'].includes(p.situacao) ? 'atrasado' : ''}">até ${fd(p.necessidade)}</span>` : '';
  return `<div class="ped" data-st="${SIT_CL[p.situacao] || ''}" data-num="${esc(p.numero)}">${sel ? `<input type="checkbox" class="sel" data-sel="${esc(p.numero)}" ${sel.has(p.numero) ? 'checked' : ''}>` : ''}
    <div class="corpo"><div class="l1"><b>${esc(p.numero)}</b>${badge(p.situacao)}${tagPrio(p)}<span class="dir">${brl(p.valor_total)}</span></div>
    <div class="l2">${esc(f ? f.descricao : '—')}${f ? ` <span class="mais">${nf(f.qtd)} ${esc(f.unidade)}${it.length > 1 ? ` · +${plural(it.length - 1, 'item', 'itens')}` : ''}</span>` : ''}</div>
    <div class="l3">${[p.frente, p.solicitante, p.fornecedor, p.n_orc && ['Aberto', 'Em cotação'].includes(p.status) ? plural(p.n_orc, 'orçamento', 'orçamentos') : '', prazo].filter(Boolean).join(' · ')}</div></div></div>`;
}
function ligarCartoes(onSel) {
  $$('#view .ped').forEach(c => {
    c.onclick = e => {
      if (e.target.matches('.sel')) { onSel && onSel(e.target.dataset.sel, e.target.checked); return; }
      location.hash = '#/pedido/' + enc(c.dataset.num);
    };
  });
}

/* ---------- novo pedido ---------- */
async function vNovo() {
  titulo('Novo pedido');
  if (!can('pedido_abrir')) return view('<div class="aviso warn">Você não tem permissão para abrir pedidos nesta obra.</div>');
  const D = S.dados, mats = D.materiais.filter(m => ativo(m)), frentes = D.frentes.filter(x => ativo(x, 'ativa'));
  view(`<form class="card grid" id="f">
    <div class="g2"><label>Frente de trabalho<select name="frente"><option value="">—</option>${frentes.map(x => `<option>${esc(x.nome)}</option>`).join('')}</select></label>
      <label>Prioridade<select name="prioridade">${PRIORIDADES.map(x => `<option ${x === 'Normal' ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <label>Precisa estar na obra até<input type="date" name="necessidade" min="${hoje()}">${datas('necessidade')}</label>
    <h3 style="margin:6px 0 0">Materiais</h3><div class="itens" id="itens"></div>
    <button type="button" class="btn sec" id="add">${ic('plus')} Adicionar material</button>
    ${D.gerenciada ? `<label>Por que precisamos <small>(${esc(D.gerenciada.cliente)} vê quando autorizar a compra)</small><textarea name="motivo" rows="2" placeholder="ex: início da rede de água na quadra 3 na semana que vem"></textarea></label>` : ''}
    <label>Observações<textarea name="observacoes" placeholder="Opcional: marca, especificação, local de descarga…"></textarea></label>
    <button class="btn full">Enviar pedido</button></form>
    <datalist id="dl-mat">${mats.map(m => `<option value="${esc(m.descricao)}">${esc(m.unidade || '')}</option>`).join('')}</datalist>`);
  const box = $('#itens');
  const addItem = () => {
    const d = document.createElement('div');
    d.className = 'item';
    d.innerHTML = `<label class="desc">Material<input list="dl-mat" name="desc" required autocomplete="off" placeholder="Digite para buscar"></label>
      <label>Qtd<input name="qtd" type="number" step="any" min="0" inputmode="decimal" required></label>
      <label>Unidade<select name="un">${D.unidades.map(u => `<option>${esc(u)}</option>`).join('')}</select></label>
      <button type="button" class="rm" aria-label="Remover">${ic('x')}</button>`;
    const desc = $('[name=desc]', d), un = $('[name=un]', d);
    desc.onchange = () => {
      const m = mats.find(x => norm(x.descricao) === norm(desc.value));
      if (m && m.unidade) {
        if (![...un.options].some(o => o.value === m.unidade)) un.add(new Option(m.unidade, m.unidade));
        un.value = m.unidade;
      }
    };
    $('.rm', d).onclick = () => { if ($$('.item', box).length > 1) d.remove(); };
    box.appendChild(d);
    return desc;
  };
  addItem();
  $('#add').onclick = () => addItem().focus();
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, b = $('button:not([type])', f);
    const itens = $$('.item', box).map(d => {
      const descricao = $('[name=desc]', d).value.trim(), m = mats.find(x => norm(x.descricao) === norm(descricao));
      return { descricao, material_cod: m ? m.codigo : '', qtd: $('[name=qtd]', d).value, unidade: $('[name=un]', d).value };
    });
    b.disabled = true; b.textContent = 'Enviando…';
    try {
      const r = await api('pedido_criar', { frente: f.frente.value, prioridade: f.prioridade.value, necessidade: f.necessidade.value, observacoes: f.observacoes.value, motivo: f.motivo ? f.motivo.value : '', itens });
      toast(r.msg); S.ped = null;
      location.hash = '#/pedido/' + enc(r.numero);
    } catch (x) { toast(x.message, 1); b.disabled = false; b.textContent = 'Enviar pedido'; }
  };
}

/* ---------- coluna de etapas à direita (no celular vira uma faixa de blocos no topo) ---------- */
const ETAPA_IC = {
  andamento: 'clock', urgentes: 'alert', compras: 'cart', cotar: 'cart', cotacao: 'file', aprovar: 'check', liberar: 'truck', receber: 'box',
  nf: 'file', pagar: 'money', concluidos: 'check', cancelados: 'x', todos: 'layers', vencidos: 'alert', pagos: 'check'
};
function comEtapas(grupos, conteudo) {
  return `<div class="comlado"><div class="principal">${conteudo}</div><aside class="etapas">${grupos.map(g =>
    `${g.t ? `<div class="et-tit">${g.t}</div>` : ''}<div class="et-grupo">${g.itens.map(b => `<button type="button" class="et ${b.on ? 'on' : ''} ${b.n === 0 ? 'zero' : ''} ${b.cl || ''}" data-et="${esc(b.k)}">
      ${ic(b.i || ETAPA_IC[b.k] || 'list')}<span>${b.t}</span>${b.n != null ? `<b>${b.n}</b>` : ''}</button>`).join('')}</div>`).join('')}</aside></div>`;
}
function ligarEtapas(fn) { $$('#view .et[data-et]').forEach(b => { b.onclick = () => fn(b.dataset.et, b); }); }

/* ---------- lista de pedidos ---------- */
let SEL = new Set();
async function vPedidos(qs) {
  const q = new URLSearchParams(qs || ''), k = FILTROS[q.get('k')] ? q.get('k') : 'andamento';
  titulo(k === 'compras' ? 'Cotação e compra' : k === 'receber' ? 'Recebimento' : 'Pedidos');
  const ps = await pedidos();
  const grupos = k === 'compras' || (['cotar', 'cotacao', 'aprovar', 'liberar'].includes(k) && q.get('m') === 'c')
    ? [{ t: 'Etapas de compra', itens: ['compras', 'cotar', 'cotacao', 'aprovar', 'liberar'] }, { t: 'Atalhos', itens: ['urgentes', 'andamento'] }]
    : [{ t: 'Situação', itens: ['andamento', 'urgentes'] }, { t: 'Etapas', itens: ['cotar', 'cotacao', 'aprovar', 'liberar', 'receber', 'nf', 'pagar'] }, { t: 'Histórico', itens: ['concluidos', 'cancelados', 'todos'] }];
  const modo = grupos[0].t === 'Etapas de compra' ? '&m=c' : '';
  const selecionavel = ['cotar', 'cotacao', 'compras'].includes(k) && can('compras_cotar');
  SEL = new Set([...SEL].filter(n => ps.some(p => p.numero === n && ['Aberto', 'Em cotação'].includes(p.status))));
  view(comEtapas(grupos.map(g => ({ t: g.t, itens: g.itens.map(x => ({ k: x, t: FILTROS[x].t, n: conta(x), on: x === k })) })),
    `<div class="cab"><h2>${FILTROS[k].t}</h2><span class="contagem">${plural(ps.filter(FILTROS[k].f).length, 'pedido', 'pedidos')}</span></div>
    ${S.todos ? '' : '<div class="aviso info">Você vê apenas os pedidos que abriu.</div>'}
    <div class="busca">${ic('search')}<input type="search" id="busca" placeholder="Buscar nº, material, fornecedor, frente…"></div>
    <div id="lista" class="lista"></div><div id="barra"></div>`));
  ligarEtapas(x => { location.hash = '#/pedidos?k=' + x + (x === 'compras' ? '' : modo); });
  const desenhar = () => {
    const t = norm($('#busca').value);
    const lista = ps.filter(FILTROS[k].f).filter(p => !t || norm([p.numero, p.frente, p.solicitante, p.fornecedor, p.situacao, ...(p.itens || []).map(i => i.descricao)].join(' ')).includes(t))
      .sort((a, b) => quente(b) - quente(a) || prio(b) * !chegou(b) - prio(a) * !chegou(a) || String(a.necessidade || '9').localeCompare(String(b.necessidade || '9')) || String(b.numero).localeCompare(String(a.numero)));
    $('#lista').innerHTML = lista.length ? lista.map(p => cartao(p, selecionavel && ['Aberto', 'Em cotação'].includes(p.status) ? SEL : null)).join('') : '<p class="vazio">Nenhum pedido aqui.</p>';
    ligarCartoes((n, on) => { on ? SEL.add(n) : SEL.delete(n); barra(); });
    barra();
  };
  const barra = () => {
    $('#barra').innerHTML = selecionavel && SEL.size ? `<div class="barra-acoes"><div class="acoes"><button class="btn" id="cotarSel">Pedir cotação (${SEL.size})</button><button class="btn sec" id="limpaSel">Limpar</button></div></div>` : '';
    if ($('#cotarSel')) { $('#cotarSel').onclick = () => mCotar([...SEL]); $('#limpaSel').onclick = () => { SEL.clear(); desenhar(); }; }
  };
  $('#busca').oninput = desenhar;
  desenhar();
}

/* ---------- detalhe do pedido ---------- */
let DET = null;
async function vPedido(numero) {
  titulo('Pedido ' + numero);
  const d = DET = await api('pedido_detalhe', { numero });
  const p = d.pedido, st = p.status;
  const direto = p.condicao === 'Faturamento direto';
  const passo = (t, feito, atual, bloq) => `<div class="${feito ? 'feito' : bloq ? 'bloq' : atual ? 'atual' : ''}">${t}</div>`;
  const aprov = ['Aprovado', 'Concluído'].includes(st);
  // obra gerenciada: o cliente autoriza e paga; a Size acompanha até o material chegar
  const cliFluxo = p.fin === 'Cliente' || (!!S.dados.gerenciada && !aprov);
  const passos = st === 'Cancelado' ? '' : cliFluxo ? `<div class="passos">
    ${passo('Autorização', st !== 'Aguardando autorização', st === 'Aguardando autorização')}
    ${passo('Cotação', !['Aguardando autorização', 'Aberto', 'Em cotação'].includes(st), ['Aberto', 'Em cotação'].includes(st))}
    ${passo('Cliente autoriza', aprov, st === 'Aguardando cliente')}
    ${passo('Fornecedor ciente', !!p.forn_ciente_em, aprov && !p.forn_ciente_em)}
    ${passo('Recebimento', p.entrega === 'Recebido', aprov && !!p.forn_ciente_em && p.entrega !== 'Recebido')}
  </div>` : `<div class="passos">
    ${passo('Cotação', !['Aberto', 'Em cotação'].includes(st), ['Aberto', 'Em cotação'].includes(st))}
    ${passo('Aprovação', aprov, st === 'Aguardando aprovação')}
    ${direto ? passo('Pagamento', p.fin === 'Pago', p.fin === 'Aguardando pagamento') : ''}
    ${passo('Liberação', ['Entrega liberada', 'Recebido parcial', 'Recebido'].includes(p.entrega), p.entrega === 'Aguardando liberação', p.entrega === 'Bloqueada')}
    ${passo('Recebimento', p.entrega === 'Recebido', ['Entrega liberada', 'Recebido parcial'].includes(p.entrega))}
    ${direto ? '' : passo('Nota fiscal', aprov && p.fin !== 'Aguardando NF' && !!p.fin, p.fin === 'Aguardando NF' && p.entrega === 'Recebido')}
    ${direto ? '' : passo('Pagamento', p.fin === 'Pago', p.fin === 'A pagar')}
  </div>`;

  const A = [];
  if (st === 'Aguardando autorização' && can('compras_aprovar')) A.push(['autorizar', 'Autorizar requisição']);
  if (['Aberto', 'Em cotação'].includes(st)) {
    if (can('compras_cotar')) A.push(['cotar', 'Pedir cotação', 'sec'], ['orc', 'Registrar orçamento', d.orcamentos.length ? 'sec' : '']);
    if (can('compras_definir') && d.orcamentos.length && S.dados.gerenciada) A.push(['enviarcli', 'Enviar ao cliente']);
    if (can('compras_definir') && d.orcamentos.length) A.push(['definir', 'Definir compra', S.dados.gerenciada ? 'sec' : '']);
  }
  if (st === 'Aguardando cliente' && can('compras_definir')) A.push(['recolher', 'Retirar do cliente', 'sec']);
  if (st === 'Aguardando aprovação' && can('compras_aprovar')) A.push(['aprovar', 'Aprovar compra'], ['devolver', 'Reprovar', 'perigo']);
  if (st === 'Aprovado') {
    if (['Aguardando pagamento', 'A pagar'].includes(p.fin) && can('financeiro')) A.push(['pagar', 'Registrar pagamento']);
    if (p.entrega === 'Aguardando liberação' && can('compras_liberar')) A.push(['liberar', 'Liberar entrega']);
    if (['Entrega liberada', 'Recebido parcial'].includes(p.entrega) && can('pedido_receber')) A.push(['receber', 'Receber material']);
    if (can(['financeiro', 'pedido_receber', 'compras_cotar'])) A.push(['nf', p.nf_numero ? 'Corrigir NF' : 'Registrar nota fiscal', 'sec']);
  }
  if (!['Cancelado', 'Concluído', 'Aguardando aprovação'].includes(st) && can(['compras_cotar', 'compras_liberar', 'financeiro']) && (p.fornecedor_cod || ['Aberto', 'Em cotação'].includes(st))) A.push(['portal', 'Link do fornecedor', 'sec']);
  if (st !== 'Cancelado') A.push(['anexar', 'Anexar arquivo', 'sec']);
  if (!['Cancelado', 'Concluído'].includes(st) && can('compras_cancelar') && (st !== 'Aprovado' || admin())) A.push(['cancelar', 'Cancelar', 'perigo']);

  const minOk = d.fornecedores_orcados >= d.minimo;
  const forn = S.dados.fornecedores.find(f => f.codigo === p.fornecedor_cod || norm(f.nome) === norm(p.fornecedor));
  const itensTot = d.itens.some(i => i.valor_unit !== '' && i.valor_unit != null);
  view(`<a href="javascript:history.back()" class="linkbtn">${ic('back')} Voltar</a>
    <div class="card det-cab">
      <div class="l1"><span class="num">${esc(p.numero)}</span>${badge(p.situacao)}${tagPrio(p)}</div>
      ${passos}
      <dl class="kv">
        <dt>Aberto em</dt><dd>${fdh(p.criado_em)} · ${esc(p.solicitante)}</dd>
        ${p.frente ? `<dt>Frente</dt><dd>${esc(p.frente)}</dd>` : ''}
        ${p.necessidade ? `<dt>Necessário até</dt><dd class="${vencido(p.necessidade) && FILTROS.andamento.f(p) && p.entrega !== 'Recebido' ? 'atrasado' : ''}">${fd(p.necessidade)}</dd>` : ''}
        ${p.motivo ? `<dt>Por quê</dt><dd>${esc(p.motivo)}</dd>` : ''}
        ${p.observacoes ? `<dt>Obs.</dt><dd>${esc(p.observacoes)}</dd>` : ''}
        ${p.autorizado_por ? `<dt>Autorizado</dt><dd>${esc(p.autorizado_por)} · ${fdh(p.autorizado_em)}</dd>` : ''}
      </dl>
      ${st === 'Aguardando autorização' ? `<div class="aviso warn">Requisição de ${esc(p.solicitante)}: precisa da sua autorização antes de pedir cotação.</div>` : ''}
      ${st === 'Aguardando cliente' ? `<div class="aviso info">${ic('clock')} Enviado em ${fdh(p.cli_enviado_em)} para <b>${esc((S.dados.gerenciada || {}).cliente || 'o cliente')}</b> escolher o fornecedor e autorizar. Você é avisado quando ele decidir.</div>` : ''}
      ${st === 'Em cotação' && p.cli_recusa ? `<div class="aviso warn"><b>O cliente não autorizou:</b> ${esc(p.cli_recusa)}</div>` : ''}
      ${st === 'Aprovado' && p.fin === 'Cliente' && !p.forn_ciente_em ? `<div class="aviso ok cli-ok"><b>${esc(p.aprovado_por)} autorizou</b> em ${fdh(p.aprovado_em)}. A ordem de compra foi por e-mail${forn && forn.email ? '' : ' (fornecedor sem e-mail)'}. Avise ${esc(p.fornecedor)} pelo WhatsApp: ele abre o link, vê a ordem e confirma.
        <div class="acoes" style="margin-top:8px">${forn && forn.telefone ? `<a class="btn" id="waForn" target="_blank" rel="noopener" href="#">${ic('send')} Avisar pelo WhatsApp</a>` : ''}<button type="button" class="btn sec" id="cpForn">Copiar mensagem</button></div></div>` : ''}
    </div>

    ${p.nf_alerta ? `<div class="card"><div class="aviso warn"><b>Nota fiscal com diferença</b><br>${esc(p.nf_alerta).replace(/\n/g, '<br>')}
      ${can(['compras_cotar', 'compras_definir', 'compras_aprovar', 'financeiro']) ? '<p><button type="button" class="btn sec peq" id="nfOk">Marcar como resolvido</button></p>' : '<br><small>Compras foi avisado.</small>'}</div></div>` : ''}

    <div class="card"><h3>Materiais</h3><div class="rolar"><table class="tab"><tr><th>#</th><th>Material</th><th class="n">Pedido</th><th class="n">Recebido</th>${itensTot ? '<th class="n">Valor</th>' : ''}</tr>
      ${d.itens.map(i => `<tr><td>${i.item}</td><td>${esc(i.descricao)}${i.material_cod ? '' : ' <small>(fora do cadastro)</small>'}</td><td class="n">${nf(i.qtd)} ${esc(i.unidade)}</td>
        <td class="n ${num(i.qtd_recebida) >= num(i.qtd) ? '' : num(i.qtd_recebida) ? 'atrasado' : ''}">${nf(i.qtd_recebida)}</td>${itensTot ? `<td class="n">${i.valor_unit !== '' ? brl(num(i.valor_unit) * num(i.qtd)) : ''}</td>` : ''}</tr>`).join('')}
    </table></div></div>

    ${p.fornecedor ? `<div class="card"><h3>Compra</h3><dl class="kv">
      <dt>Fornecedor</dt><dd>${esc(p.fornecedor)}${forn && forn.telefone ? ` · <a href="${wa(forn.telefone, `Olá! Sobre o pedido ${p.numero} da obra ${S.dados.obra.nome} — Size Engenharia.`)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</dd>
      ${d.valores !== false ? `<dt>Valor</dt><dd>${brl(p.valor_total)}</dd>` : ''}
      <dt>Condição</dt><dd>${esc(p.condicao)}${p.prazo_fat ? ' ' + esc(p.prazo_fat) + ' dias' : ''}${p.parcelas ? ' · ' + esc(p.parcelas) : ''}</dd>
      ${p.forn_ciente_em ? `<dt>Fornecedor</dt><dd>confirmou o pedido em ${fdh(p.forn_ciente_em)}</dd>` : ''}
      ${p.previsao ? `<dt>Previsão</dt><dd>${fd(p.previsao)}</dd>` : ''}
      ${p.aprovado_por ? `<dt>Aprovado</dt><dd>${esc(p.aprovado_por)} · ${fdh(p.aprovado_em)}</dd>` : ''}
      ${p.excecao_orc ? `<dt>Exceção</dt><dd class="atrasado">${esc(p.excecao_orc)}</dd>` : ''}
      ${p.liberado_em ? `<dt>Liberado</dt><dd>${fdh(p.liberado_em)}</dd>` : ''}
      ${p.nf_numero ? `<dt>Nota fiscal</dt><dd>${esc(p.nf_numero)} · ${fd(p.nf_em)}${p.nf_valor ? ' · ' + brl(p.nf_valor) : ''}${p.nf_chave ? `<br><small class="nf-chave">${String(p.nf_chave).split(' ').map(c => esc(c.replace(/^NFe/, '').replace(/(\d{4})(?=\d)/g, '$1 '))).join('<br>')}</small>` : ''}</dd>` : ''}
      ${p.vencimento ? `<dt>Vencimento</dt><dd class="${p.fin !== 'Pago' && vencido(p.vencimento) ? 'atrasado' : ''}">${fd(p.vencimento)}</dd>` : ''}
      ${p.fin === 'Cliente' ? '<dt>Pagamento</dt><dd>feito pelo cliente</dd>' : p.fin ? `<dt>Financeiro</dt><dd>${esc(p.fin)}${p.pago_em ? ' em ' + fd(p.pago_em) + (p.forma_pagto ? ' · ' + esc(p.forma_pagto) : '') : ''}</dd>` : ''}
    </dl></div>` : ''}

    ${d.valores === false ? '' : `<div class="card"><h3>Orçamentos</h3>
      <div class="meta ${minOk ? 'aviso ok' : 'aviso warn'}"><span>${plural(d.fornecedores_orcados, 'fornecedor', 'fornecedores')} com orçamento · mínimo exigido: ${d.minimo}</span>${minOk ? '✓' : ''}</div>
      ${p.cotado_a ? `<small>Cotação enviada a: ${esc(p.cotado_a)}</small>` : ''}
      ${['Aberto', 'Em cotação'].includes(st) && can('compras_cotar') && p.cotado_a ? '<p><button class="linkbtn" id="capt">Buscar respostas no e-mail agora</button></p>' : ''}
      ${d.orcamentos.map(o => `<div class="orc ${o.fornecedor_cod && o.fornecedor_cod === p.fornecedor_cod ? 'venc' : ''}"><div class="corpo"><b>${esc(o.fornecedor)}</b> ${o.valor !== '' ? '· ' + brl(o.valor) : '<small class="atrasado">· sem valor</small>'}${String(o.id) === String(p.cli_recomendado) ? ' <span class="badge b-cli">recomendado ao cliente</span>' : ''}
        ${opcoesOrc(o).length ? `<div class="orc-conds">${opcoesOrc(o).sort((a, b) => num(a.valor) - num(b.valor)).map(x => `<span>${esc(condTxt(x))} <b>${brl(x.valor)}</b></span>`).join('')}</div>` : ''}
        <small>${[o.prazo_entrega && 'entrega ' + o.prazo_entrega, opcoesOrc(o).length ? '' : o.condicao, o.origem === 'e-mail' ? 'recebido por e-mail' : '', fdh(o.recebido_em)].filter(Boolean).map(esc).join(' · ')}</small></div>
        ${o.arquivo_id ? `<button class="btn sec peq" data-ver="${esc(o.arquivo_id)}">Ver</button>` : ''}
        ${['Aberto', 'Em cotação'].includes(st) && can('compras_cotar') ? `<button class="btn sec peq" data-orc="${esc(o.id)}">Editar</button>` : ''}</div>`).join('') || '<p class="vazio" style="padding:10px">Nenhum orçamento ainda.</p>'}
    </div>`}

    ${d.recebimentos.length ? `<div class="card"><h3>Recebimentos</h3><div class="rolar"><table class="tab"><tr><th>Data</th><th>Material</th><th class="n">Qtd</th><th>Por</th></tr>
      ${d.recebimentos.map(r => `<tr><td>${fdh(r.data)}</td><td>${esc(r.descricao)}</td><td class="n">${nf(r.qtd)} ${esc(r.unidade)}</td><td>${esc(r.usuario)}${r.nf ? '<br><small>NF ' + esc(r.nf) + '</small>' : ''}</td></tr>`).join('')}</table></div></div>` : ''}

    <div class="card"><h3>Arquivos</h3>${d.arquivos.map(a => `<div class="arq"><span class="tipo">${esc({ OC: 'Ordem de compra', BOLETO: 'Boleto' }[a.tipo] || a.tipo)}</span><span class="nome">${esc(a.nome)}<br><small>${fdh(a.data)} · ${esc(a.usuario)}</small></span>
      <button class="btn sec peq" data-ver="${esc(a.file_id)}">Ver</button></div>`).join('') || '<small>Nenhum arquivo.</small>'}
      ${p.pasta_url && admin() ? `<p><a href="${esc(p.pasta_url)}" target="_blank" rel="noopener">Abrir pasta no Drive</a></p>` : ''}</div>

    <div class="card"><h3>Histórico</h3><pre class="hist">${esc(p.historico)}</pre></div>
    ${A.length ? `<div class="barra-acoes"><div class="acoes">${A.map(([a, t, cl]) => `<button class="btn ${cl || ''}" data-acao="${a}">${t}</button>`).join('')}</div></div>` : ''}`);

  $$('[data-ver]').forEach(b => { b.onclick = () => verArquivo(b.dataset.ver); });
  $$('[data-orc]').forEach(b => { b.onclick = () => mOrc(d, d.orcamentos.find(o => o.id === b.dataset.orc)); });
  if ($('#nfOk')) $('#nfOk').onclick = () => mNFOk(d);
  const ACOES = {
    cotar: () => mCotar([p.numero]), orc: () => mOrc(d), definir: () => mDefinir(d), aprovar: () => mAprovar(d), devolver: () => mMotivo(d, 'pedido_devolver', 'Reprovar compra', 'Reprovar', 'A compra volta para Compras refazer a cotação. Para desistir do pedido de vez, use "Cancelar".'),
    autorizar: async () => { if (!confirm('Autorizar esta requisição? Depois disso Compras pode pedir cotação.')) return; try { await depois(await api('pedido_autorizar', { numero: p.numero })); } catch (e) { toast(e.message, 1); } },
    enviarcli: () => mEnviarCli(d), recolher: async () => { if (!confirm('Tirar este pedido do cliente e voltar para cotação?')) return; try { await depois(await api('pedido_recolher', { numero: p.numero })); } catch (e) { toast(e.message, 1); } },
    pagar: () => mPagar(d), liberar: () => mLiberar(d), receber: () => mReceber(d), nf: () => mNF(d), anexar: () => mAnexar(d), portal: () => mPortal(d), cancelar: () => mMotivo(d, 'pedido_cancelar', 'Cancelar pedido', 'Cancelar pedido')
  };
  $$('[data-acao]').forEach(b => { b.onclick = ACOES[b.dataset.acao]; });
  if ($('#cpForn')) {
    // mensagem pronta para o fornecedor (o link mostra a ordem de compra, os dados de faturamento e o botão "Recebi o pedido")
    const txt = url => `Olá${forn && forn.contato ? ', ' + forn.contato : ''}! Aqui é da ${(S.sess && S.sess.empresa) || 'Size Engenharia'}. O pedido ${p.numero} da obra ${S.dados.obra.nome} foi AUTORIZADO: ${p.condicao}${p.prazo_fat ? ' ' + p.prazo_fat + ' dias' : ''}${p.parcelas ? ' (' + p.parcelas + ')' : ''} · ${brl(p.valor_total)}.\nAbra o link para ver a ordem de compra e os dados de faturamento e confirme que recebeu: ${url}`;
    api('forn_link', { fornecedor: p.fornecedor_cod, numeros: [p.numero] }).then(r => {
      if ($('#waForn')) $('#waForn').href = wa(forn.telefone, txt(r.url));
      $('#cpForn').onclick = async () => { try { await navigator.clipboard.writeText(txt(r.url)); toast('Mensagem copiada. Cole no WhatsApp.'); } catch (e) { toast('Não deu para copiar.', 1); } };
    }).catch(e => toast(e.message, 1));
  }
  if ($('#capt')) $('#capt').onclick = async e => {
    e.target.disabled = true; e.target.textContent = 'Buscando…';
    try { await depois(await api('capturar_emails')); } catch (x) { toast(x.message, 1); e.target.disabled = false; }
  };
}
async function depois(r) { toast(r.msg || 'Feito.'); S.ped = null; if (DET) await vPedido(DET.pedido.numero); pedidos(true).catch(() => {}); buscarNotif(); }

/* ---------- ações do pedido ---------- */
function mCotar(nums) {
  const fs = S.dados.fornecedores.filter(f => ativo(f));
  const f = modal(`Pedir cotação · ${plural(nums.length, 'pedido', 'pedidos')}`, `
    <div class="busca" style="margin:0">${ic('search')}<input type="search" id="bf" placeholder="Buscar fornecedor ou material…"></div>
    <div class="forn">${fs.map(x => `<div class="fi" data-t="${esc(norm(x.nome + ' ' + x.materiais))}"><label class="ck"><input type="checkbox" name="forn" value="${esc(x.codigo)}">
      <span>${esc(x.nome)}<br><small>${esc([x.materiais, x.email || 'sem e-mail'].filter(Boolean).join(' · '))}</small></span></label>
      ${x.email ? '' : `<input type="email" class="em" data-c="${esc(x.codigo)}" placeholder="E-mail (opcional — sem e-mail, envie o link pelo WhatsApp)" hidden>`}</div>`).join('') || '<small>Nenhum fornecedor cadastrado nesta obra. Cadastre em Fornecedores.</small>'}</div>
    <label>Responder até<input type="date" name="prazo" min="${hoje()}">${datas('prazo')}</label>
    <label>Mensagem <small>(opcional)</small><input name="msg"></label>
    <small>Cada fornecedor recebe um link próprio para preencher o orçamento (valor, prazo, condição e PDF). Depois do envio aparecem os botões de WhatsApp.</small>`, {
    ok: 'Enviar cotação',
    onOk: async f => {
      const fornecedores = $$('[name=forn]:checked', f).map(x => x.value);
      if (!fornecedores.length) throw new Error('Marque ao menos um fornecedor.');
      const emails = {};
      $$('input.em:not([hidden])', f).forEach(e => { if (e.value.trim()) emails[e.dataset.c] = e.value.trim(); });
      const r = await api('pedido_cotar', { numeros: nums, fornecedores, emails, prazo: f.prazo.value, msg: f.msg.value });
      SEL.clear();
      if (DET && nums.includes(DET.pedido.numero) && location.hash.startsWith('#/pedido/')) await depois(r); else { toast(r.msg); S.ped = null; rotear(); }
      setTimeout(() => mostrarLinks('Cotação enviada', r.msg, r.links, 'cotacao'), 50);
    }
  });
  $$('[name=forn]', f).forEach(cb => { cb.onchange = () => { const e = cb.closest('.fi').querySelector('input.em'); if (e) e.hidden = !cb.checked; }; });
  $('#bf', f).onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  $('#bf', f).oninput = e => { const t = norm(e.target.value); $$('.fi', f).forEach(x => { x.hidden = !x.dataset.t.includes(t); }); };
}

/* links do portal do fornecedor: WhatsApp e copiar */
function textoPortal(tipo, url) {
  const obra = S.dados.obra.nome;
  return tipo === 'cotacao'
    ? `Olá! A Size Engenharia solicita cotação para a obra ${obra}. Veja os itens e envie seu orçamento por este link:\n${url}`
    : `Olá! Sobre o pedido da Size Engenharia para a obra ${obra}: por este link você acompanha a compra, informa a data de entrega e envia a nota fiscal:\n${url}`;
}
function mostrarLinks(titulo, msg, links, tipo) {
  modal(titulo, `${msg ? `<div class="aviso ok">${esc(msg)}</div>` : ''}
    ${links.map((l, i) => `<div class="arq"><span class="nome"><b>${esc(l.nome)}</b><br><small>${esc(l.email || 'sem e-mail')}${l.telefone ? ' · ' + esc(l.telefone) : ''}</small></span>
      ${l.telefone ? `<a class="btn peq" href="${wa(l.telefone, textoPortal(tipo, l.url))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      <button type="button" class="btn sec peq" data-copia="${i}">Copiar link</button></div>`).join('')}
    <small>O link vale por 60 dias e só mostra os pedidos deste fornecedor.</small>`, { semRodape: true });
  $$('[data-copia]').forEach(b => {
    b.onclick = async () => {
      const l = links[+b.dataset.copia], txt = textoPortal(tipo, l.url);
      try { await navigator.clipboard.writeText(txt); toast('Link copiado. Cole no WhatsApp ou e-mail.'); }
      catch (e) { prompt('Copie o texto:', txt); }
    };
  });
}
async function mPortal(d) {
  const p = d.pedido, fs = S.dados.fornecedores.filter(f => ativo(f));
  const gerar = async cod => {
    const r = await api('forn_link', { fornecedor: cod, numeros: [p.numero] });
    mostrarLinks('Link do fornecedor', '', [Object.assign({ codigo: cod, email: (fs.find(f => f.codigo === cod) || {}).email }, r)], ['Aberto', 'Em cotação'].includes(p.status) ? 'cotacao' : 'compra');
  };
  if (p.fornecedor_cod && !['Aberto', 'Em cotação'].includes(p.status)) return gerar(p.fornecedor_cod).catch(e => toast(e.message, 1));
  modal('Link do fornecedor', `<label>Fornecedor<select name="forn" required><option value="">Escolha…</option>${fs.map(f => `<option value="${esc(f.codigo)}">${esc(f.nome)}</option>`).join('')}</select></label>
    <small>Gera o link do portal para este pedido: o fornecedor vê os itens e envia o orçamento por ali.</small>`,
  { ok: 'Gerar link', onOk: async f => { await gerar(f.forn.value); return false; } });
}

function mOrc(d, o) {
  const fs = S.dados.fornecedores.filter(f => ativo(f) || (o && f.codigo === o.fornecedor_cod));
  modal(o ? 'Editar orçamento' : 'Registrar orçamento', `
    <label>Fornecedor<select name="forn" required><option value="">Escolha…</option>${fs.map(f => `<option value="${esc(f.codigo)}" ${o && o.fornecedor_cod === f.codigo ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></label>
    ${o && !o.fornecedor_cod ? `<div class="aviso warn">Recebido de ${esc(o.fornecedor)} — escolha o fornecedor cadastrado.</div>` : ''}
    <label>Prazo de entrega<input name="prazo" value="${esc(o?.prazo_entrega || '')}" placeholder="ex: 5 dias"></label>
    ${o && !opcoesOrc(o).length && o.valor !== '' ? `<div class="aviso info">Registrado antes: ${brl(o.valor)}${o.condicao ? ' · ' + esc(o.condicao) : ''}. Preencha as condições abaixo para atualizar.</div>` : ''}
    ${camposCond(o ? opcoesOrc(o) : [], S.dados.regras.prazo)}
    ${campoArquivo('arq', o ? 'Trocar arquivo' : 'PDF ou foto do orçamento', !o)}
    ${o ? '<button type="button" class="btn perigo" id="exc">Excluir orçamento</button>' : ''}`, {
    ok: 'Salvar',
    onOk: async f => { const op = lerCond(f); if (!op.length && !(o && o.valor !== '')) throw new Error('Informe o valor de pelo menos uma condição.'); return depois(await api('orcamento_salvar', { pedido: d.pedido.numero, id: o?.id, fornecedor_cod: f.forn.value, opcoes: op, valor: op.length ? '' : o.valor, condicao: op.length ? '' : o.condicao, prazo_entrega: f.prazo.value, arquivo: await lerArquivo(f.arq) })); }
  });
  if (o) $('#exc').onclick = async () => { if (!confirm('Excluir este orçamento?')) return; try { fecharModal(); await depois(await api('orcamento_excluir', { pedido: d.pedido.numero, id: o.id })); } catch (e) { toast(e.message, 1); } };
}

/* envia as cotações para o cliente escolher e autorizar no portal (obra gerenciada) */
function mEnviarCli(d) {
  const p = d.pedido, G = S.dados.gerenciada || {};
  const menor = o => Math.min(...(opcoesOrc(o).length ? opcoesOrc(o).map(x => num(x.valor)) : [num(o.valor) || Infinity]));
  const orcs = d.orcamentos.filter(o => menor(o) < Infinity).sort((a, b) => menor(a) - menor(b));
  if (!orcs.length) return toast('Registre um orçamento com valor antes.', 1);
  modal(`${ic('send')} Enviar ao cliente`, `<p style="margin-top:0">${esc(G.cliente || 'O cliente')} recebe o aviso no portal, no celular e por e-mail, vê os orçamentos do mais barato para o mais caro e escolhe o fornecedor e a condição. Ao autorizar, a ordem de compra vai sozinha para o fornecedor.</p>
    <label>Por que precisamos <small>(o cliente lê)</small><textarea name="motivo" rows="2" placeholder="ex: início da rede de água na quadra 3">${esc(p.motivo || '')}</textarea></label>
    <div><b style="font-size:.85rem;color:var(--navy)">Sua recomendação</b><div class="env-orcs">${orcs.map((o, i) => `<label class="env-orc"><input type="radio" name="rec" value="${esc(o.id)}" ${i === 0 ? 'checked' : ''}>
      <span><b>${esc(o.fornecedor)}</b> · a partir de ${brl(menor(o))}<br><small>${opcoesOrc(o).length ? opcoesOrc(o).map(x => esc(condTxt(x)) + ' ' + brl(x.valor)).join(' · ') : esc(o.condicao || '')}${o.prazo_entrega ? ' · entrega ' + esc(o.prazo_entrega) : ''}${o.arquivo_id ? '' : ' · <span class="atrasado">sem PDF</span>'}</small></span></label>`).join('')}
      <label class="env-orc"><input type="radio" name="rec" value=""><span>Sem recomendação</span></label></div></div>
    <label>Recado para o cliente <small>(opcional)</small><textarea name="nota" rows="2" placeholder="ex: recomendo a Ferragens: preço bom e entrega no prazo"></textarea></label>
    ${d.fornecedores_orcados < d.minimo ? `<div class="aviso warn">Só ${d.fornecedores_orcados} de ${d.minimo} orçamentos exigidos pela regra da obra. Dá para enviar mesmo assim: o cliente decide.</div>` : ''}`, {
    ok: 'Enviar ao cliente',
    onOk: async f => depois(await api('pedido_enviar_cliente', { numero: p.numero, recomendado: f.rec.value, nota: f.nota.value, motivo: f.motivo.value }))
  });
}

function minPara(valor) {
  const R = S.dados.regras;
  let m = R.min || 1;
  String(R.faixas || '').split(/[;\n]/).forEach(x => { const a = x.split(':'); if (a.length === 2 && num(valor) >= num(a[0]) && num(a[1]) > m) m = num(a[1]); });
  return m;
}
function mDefinir(d) {
  const p = d.pedido, orcs = d.orcamentos, nForn = d.fornecedores_orcados;
  const f = modal('Definir compra', `
    <h3>Orçamento escolhido</h3>
    ${orcs.map((o, i) => `<label class="ck orc"><input type="radio" name="orc" value="${esc(o.id)}" ${i === 0 ? 'checked' : ''} required><span><b>${esc(o.fornecedor)}</b> ${o.valor !== '' ? brl(o.valor) : '<small>(sem valor)</small>'}<br><small>${esc([o.prazo_entrega, o.condicao].filter(Boolean).join(' · '))}</small></span></label>`).join('')}
    <label>Valor total da compra (R$)<input name="valor" inputmode="decimal" required></label>
    <div id="regra"></div>
    <label id="lexc" hidden>Justificativa da exceção<textarea name="exc" placeholder="ex: fornecedor único na região / urgência"></textarea></label>
    <label>Forma de faturamento<select name="cond"><option>Faturado</option><option>Faturamento direto</option></select></label>
    <label id="lprazo">Prazo do faturamento (dias)<input name="prazo" type="number" min="0" inputmode="numeric" value="${S.dados.regras.prazo}"></label>
    <small id="dica"></small>
    <label>Previsão de entrega <small>(opcional)</small><input type="date" name="previsao" min="${hoje()}">${datas('previsao')}</label>
    ${d.itens.length > 1 ? `<details><summary>Valor unitário por item (opcional)</summary>${d.itens.map(i => `<label>${esc(i.descricao)} · ${nf(i.qtd)} ${esc(i.unidade)}<input name="v_${i.item}" inputmode="decimal" placeholder="R$ unitário"></label>`).join('')}</details>` : ''}
    ${can('compras_aprovar') ? '<label class="ck"><input type="checkbox" name="aprovar" checked> Já aprovar a compra (você tem permissão de aprovação)</label>' : '<small>Depois de definida, a compra vai para aprovação.</small>'}`, {
    ok: 'Definir compra',
    onOk: async f => {
      const valores = {};
      d.itens.forEach(i => { if (f['v_' + i.item] && f['v_' + i.item].value) valores[i.item] = f['v_' + i.item].value; });
      return depois(await api('pedido_definir', { numero: p.numero, orcamento: f.orc.value, valor: f.valor.value, condicao: f.cond.value, prazo_fat: f.prazo.value, previsao: f.previsao.value, excecao: f.exc.value, valores, aprovar: !!(f.aprovar && f.aprovar.checked) }));
    }
  });
  const atualiza = () => {
    const o = orcs.find(x => x.id === (f.orc.value || (f.orc[0] && f.orc[0].value)));
    const min = minPara(f.valor.value || (o && o.valor) || 0), falta = nForn < min;
    $('#regra').innerHTML = `<div class="aviso ${falta ? 'warn' : 'ok'}">${plural(nForn, 'fornecedor', 'fornecedores')} com orçamento · mínimo para este valor: ${min}${falta ? (can('compras_aprovar') ? ' — justifique a exceção abaixo.' : ' — registre mais orçamentos ou peça ao aprovador.') : ' ✓'}</div>`;
    $('#lexc').hidden = !falta || !can('compras_aprovar');
    const dir = f.cond.value === 'Faturamento direto';
    $('#lprazo').hidden = dir;
    $('#dica').textContent = dir ? 'Faturamento direto: depois de aprovada vai ao financeiro; o pagamento (com comprovante) já libera a entrega.'
      : 'Faturado: depois de aprovada a entrega pode ser liberada; quando a nota fiscal chegar, vai ao financeiro.';
  };
  const preenche = () => { const o = orcs.find(x => x.id === f.orc.value); if (o && o.valor !== '') f.valor.value = String(o.valor).replace('.', ','); if (o && /direto|antecipad|vista/i.test(o.condicao)) f.cond.value = 'Faturamento direto'; atualiza(); };
  $$('[name=orc]', f).forEach(r => { r.onchange = preenche; });
  f.valor.oninput = atualiza;
  f.cond.onchange = atualiza;
  preenche();
}

function mAprovar(d) {
  const p = d.pedido;
  modal('Aprovar compra', `<dl class="kv"><dt>Fornecedor</dt><dd>${esc(p.fornecedor)}</dd><dt>Valor</dt><dd>${brl(p.valor_total)}</dd>
    <dt>Condição</dt><dd>${esc(p.condicao)}${p.prazo_fat ? ' ' + p.prazo_fat + ' dias' : ''}</dd><dt>Orçamentos</dt><dd>${d.fornecedores_orcados} (mínimo ${d.minimo})</dd></dl>
    ${p.excecao_orc ? `<div class="aviso warn">Exceção: ${esc(p.excecao_orc)}</div>` : ''}
    <div class="aviso info">${p.condicao === 'Faturamento direto' ? 'Vai para o financeiro pagar; o pagamento já libera a entrega.' : 'Fica pronta para liberar a entrega.'}</div>`,
  { ok: 'Aprovar', onOk: async () => depois(await api('pedido_aprovar', { numero: p.numero })) });
}

function mMotivo(d, acao, t, ok, dica) {
  modal(t, `${dica ? `<div class="aviso info">${esc(dica)}</div>` : ''}<label>Motivo<textarea name="motivo" required></textarea></label>`, { ok, onOk: async f => depois(await api(acao, { numero: d.pedido.numero, motivo: f.motivo.value })) });
}

function mPagar(d) {
  const p = d.pedido, antecipado = p.fin === 'Aguardando pagamento';
  modal('Registrar pagamento', `<dl class="kv"><dt>Fornecedor</dt><dd>${esc(p.fornecedor)}</dd><dt>Valor</dt><dd>${brl(p.valor_total)}</dd>
    ${p.vencimento ? `<dt>Vencimento</dt><dd>${fd(p.vencimento)}</dd>` : ''}${p.nf_numero ? `<dt>NF</dt><dd>${esc(p.nf_numero)}</dd>` : ''}</dl>
    <div class="g2"><label>Forma<select name="forma"><option>PIX</option><option>Boleto</option><option>TED/DOC</option><option>Cartão</option><option>Dinheiro</option><option>Outro</option></select></label>
    <label>Data do pagamento<input type="date" name="data" value="${hoje()}" required></label></div>
    ${campoArquivo('comp', 'Comprovante de pagamento', true)}
    ${antecipado ? '<label class="ck"><input type="checkbox" name="avisar" checked> Enviar o comprovante ao fornecedor por e-mail</label><div class="aviso info">Faturamento direto: o pagamento <b>já libera a entrega</b>. O fornecedor recebe o comprovante e o link para informar a data de entrega e enviar a nota fiscal.</div>' : ''}`,
  {
    ok: 'Registrar pagamento',
    onOk: async f => {
      const r = await api('pedido_pagar', { numero: p.numero, forma: f.forma.value, data: f.data.value, comprovante: await lerArquivo(f.comp), avisar: !!(f.avisar && f.avisar.checked) });
      await depois(r);
      if (antecipado && p.fornecedor_cod) setTimeout(() => mPortal(DET), 50);
    }
  });
}

function mLiberar(d) {
  const p = d.pedido;
  modal('Liberar entrega', `<p>Envia e-mail para <b>${esc(p.fornecedor)}</b> liberando a entrega na obra, com o link do portal para ele informar a data de entrega e enviar a nota fiscal (que pode vir depois da entrega).</p>
    <label>Previsão de entrega <small>(opcional)</small><input type="date" name="previsao" min="${hoje()}" value="${p.previsao ? String(p.previsao).slice(0, 10) : ''}">${datas('previsao')}</label>
    <label>Mensagem <small>(opcional)</small><input name="msg" placeholder="ex: descarregar no portão 2, das 8h às 17h"></label>
    <small>Depois de liberar aparece o botão para avisar também pelo WhatsApp.</small>`,
  {
    ok: 'Liberar entrega',
    onOk: async f => {
      await depois(await api('pedido_liberar', { numero: p.numero, previsao: f.previsao.value, msg: f.msg.value }));
      if (p.fornecedor_cod) setTimeout(() => mPortal(DET), 50);
    }
  });
}

/* ---------- nota pelo código de barras da DANFE ----------
 * O código traz só a chave de 44 números (estado, mês, CNPJ de quem emitiu, série e número); o valor total é digitado.
 * A conferência de verdade é no servidor (Pedidos.gs conferirNF_); aqui só mostra na hora o que já dá para ver. */
const NF_LEITOR = 'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js';
function nfeChave(s) {
  const c = String(s || '').replace(/\D/g, '');
  if (c.length !== 44) return null;
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(c[i]) * peso;
  const r = soma % 11;
  if ((r < 2 ? 0 : 11 - r) !== Number(c[43])) return null;
  return { chave: c, ano: 2000 + Number(c.slice(2, 4)), mes: Number(c.slice(4, 6)), cnpj: c.slice(6, 20), modelo: c.slice(20, 22), serie: String(Number(c.slice(22, 25))), numero: String(Number(c.slice(25, 34))) };
}
const cnpjFmt = c => String(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const nfCampos = () => `<div class="nf-ler">
    <button type="button" class="btn sec" id="nfCam">${ic('search')} Ler código de barras da nota</button>
    <label>Chave da nota <small>(lida pela câmera ou digitada: 44 números)</small><input name="nfch" inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 …"></label>
    <div id="nfInfo"></div>
    <label>Valor total da nota <small>(olhando a DANFE)</small><input name="nfv" inputmode="decimal" placeholder="R$ 0,00"></label></div>`;
function nfLiga(f, p, valores) {
  const forn = S.dados.fornecedores.find(x => x.codigo === p.fornecedor_cod);
  const cf = String(forn && forn.cnpj || '').replace(/\D/g, '');
  const mostra = () => {
    const bruto = f.nfch.value.replace(/\D/g, ''), k = nfeChave(bruto), info = $('#nfInfo', f), L = [];
    if (!bruto) { info.innerHTML = ''; return; }
    if (!k) { info.innerHTML = `<div class="aviso warn">${bruto.length === 44 ? 'Chave inválida (o dígito final não confere): leia de novo ou confira a digitação.' : `Faltam números: ${bruto.length} de 44.`}</div>`; return; }
    if (f.nfn) f.nfn.value = k.numero;
    if (cf.length === 14 && cf.slice(0, 8) !== k.cnpj.slice(0, 8)) L.push(`Nota emitida pelo CNPJ ${cnpjFmt(k.cnpj)} — <b>não é do fornecedor do pedido</b> (${esc(p.fornecedor)}).`);
    const h = new Date(), meses = (h.getFullYear() - k.ano) * 12 + (h.getMonth() + 1 - k.mes);
    if (meses > 3) L.push(`Nota emitida em ${('0' + k.mes).slice(-2)}/${k.ano}, mais de 3 meses atrás.`);
    if (!['55', '65'].includes(k.modelo)) L.push('Este código não é de nota fiscal de produto.');
    const vb = String(f.nfv.value || '').trim().replace(/[R$\s]/g, ''), v = /^\d{1,3}(\.\d{3})+$/.test(vb) ? Number(vb.replace(/\./g, '')) : num(vb), tot = num(p.valor_total);
    if (valores && v > 0 && tot > 0 && Math.abs(v - tot) > Math.max(1, tot * 0.01)) L.push(`Valor da nota ${brl(v)} diferente do pedido ${brl(tot)} (se for entrega parcial, pode ser só do que chegou).`);
    info.innerHTML = `<div class="aviso ${L.length ? 'warn' : 'ok'}"><b>NF ${esc(k.numero)}</b> · série ${esc(k.serie)} · ${('0' + k.mes).slice(-2)}/${k.ano} · CNPJ ${cnpjFmt(k.cnpj)}
      ${L.length ? '<br>' + L.join('<br>') + '<br><small>Pode confirmar mesmo assim: Compras recebe o aviso para resolver.</small>' : `<br>${cf ? 'Confere com o fornecedor do pedido.' : '<small>Fornecedor sem CNPJ no cadastro: não deu para conferir quem emitiu.</small>'}`}</div>`;
  };
  f.nfch.oninput = mostra; f.nfv.oninput = mostra;
  $('#nfCam', f).onclick = () => nfCamera(c => { f.nfch.value = c.replace(/(\d{4})(?=\d)/g, '$1 '); mostra(); });
}
// câmera por cima do formulário (o modal continua aberto embaixo); Android usa o leitor do próprio aparelho, iPhone a biblioteca
async function nfCamera(achou) {
  const o = document.createElement('div');
  o.className = 'nf-cam';
  o.innerHTML = `<div class="nf-cam-cx"><p>Aponte para o <b>código de barras</b> da nota (em cima, à direita na DANFE). Deite o celular se ajudar.</p>
    <div id="nfVideo"></div><p class="nf-cam-msg"><span class="spin"></span> Abrindo a câmera…</p>
    <div class="acoes"><label class="btn sec">Tirar foto<input type="file" accept="image/*" capture="environment" hidden></label><button type="button" class="btn">Fechar</button></div></div>`;
  document.body.appendChild(o);
  const msg = $('.nf-cam-msg', o);
  let leitor = null, fim = false;
  const fechar = async () => { if (fim) return; fim = true; try { if (leitor && leitor.isScanning) await leitor.stop(); } catch (e) { } o.remove(); };
  const ok = txt => { const k = nfeChave(txt); if (!k || fim) return false; if (navigator.vibrate) navigator.vibrate(120); fechar(); achou(k.chave); return true; };
  $('button', o).onclick = fechar;
  try {
    if (!window.Html5Qrcode) await carregarScript(NF_LEITOR);
    leitor = new Html5Qrcode('nfVideo', { formatsToSupport: [Html5QrcodeSupportedFormats.CODE_128], useBarCodeDetectorIfSupported: true, verbose: false });
    $('input[type=file]', o).onchange = async e => {
      const a = e.target.files[0];
      if (!a) return;
      msg.textContent = 'Lendo a foto…';
      try { if (leitor.isScanning) await leitor.stop(); if (!ok(await leitor.scanFile(a, false))) msg.textContent = 'O código lido não é a chave da nota. Tente de novo mais perto.'; }
      catch (x) { msg.textContent = 'Não achei o código na foto. Tire mais perto e com o código reto; ou digite a chave.'; }
    };
    await leitor.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => ({ width: Math.floor(w * 0.92), height: Math.max(60, Math.floor(Math.min(w, h) * 0.3)) }) }, ok, () => { });
    if (!fim) msg.textContent = 'Procurando o código…';
  } catch (x) {
    if (!fim) msg.textContent = (window.Html5Qrcode ? 'Não deu para abrir a câmera (permissão negada?). ' : 'Sem internet para carregar o leitor. ') + 'Use "Tirar foto" ou digite a chave.';
  }
}
// depois de gravar: diferença da nota aparece em destaque (o toast some rápido)
async function nfDepois(r) {
  await depois(r);
  // setTimeout: abre depois que o formulário de origem fechar
  if (r.alertas && r.alertas.length) setTimeout(() => modal('Nota com diferença', `<div class="aviso warn">${r.alertas.map(esc).join('<br>')}</div>
    <p>Foi gravado assim mesmo. Compras recebe o aviso no sino para resolver com o fornecedor.</p>`, { ok: 'Entendi' }), 0);
}

function mReceber(d) {
  const p = d.pedido, falta = i => Math.max(0, num(i.qtd) - num(i.qtd_recebida));
  const frentes = (S.dados.frentes || []).filter(x => ativo(x, 'ativa') || x.nome === p.frente);
  const f = modal('Receber material', `
    <label>Frente que recebeu o material <small>(conta no orçamento da obra: comprado × recebido)</small><select name="frente"><option value="">${p.frente ? '' : '— sem frente —'}</option>${frentes.map(x => `<option ${x.nome === p.frente ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
    <div class="acoes"><button type="button" class="btn sec peq" id="tudo">Recebi tudo</button><button type="button" class="btn sec peq" id="zera">Zerar</button></div>
    <div>${d.itens.map(i => `<div class="rec ${falta(i) ? '' : 'feito'}"><div><b>${esc(i.descricao)}</b><small>Pedido ${nf(i.qtd)} ${esc(i.unidade)} · já recebido ${nf(i.qtd_recebida)} · falta ${nf(falta(i))}</small></div>
      <input name="q_${i.item}" type="number" step="any" min="0" max="${falta(i)}" inputmode="decimal" placeholder="0" ${falta(i) ? '' : 'disabled'} data-falta="${falta(i)}"></div>`).join('')}</div>
    <h4 class="nf-tit">Nota fiscal <small>(se veio com o material)</small></h4>
    ${nfCampos()}
    <div class="g2"><label>Nº da nota fiscal<input name="nfn" inputmode="numeric"></label><label>Emissão da NF<input type="date" name="nfd"></label></div>
    ${campoArquivo('nf', 'Foto/PDF da nota fiscal')}
    ${campoArquivo('foto', 'Foto da entrega')}
    <label>Observação<input name="obs" placeholder="ex: 2 sacos avariados"></label>
    <label class="ck"><input type="checkbox" name="encerrar"> Encerrar o recebimento — o que falta não vai ser entregue</label>`, {
    ok: 'Confirmar recebimento',
    onOk: async f => {
      const itens = {};
      d.itens.forEach(i => { const v = f['q_' + i.item].value; if (v) itens[i.item] = v; });
      const passou = d.itens.find(i => itens[i.item] && num(itens[i.item]) > falta(i) + 1e-9);
      if (passou) throw new Error(`${passou.descricao}: faltam só ${nf(falta(passou))} ${passou.unidade || ''} — confira a quantidade.`);
      if (f.encerrar.checked && !f.obs.value.trim()) throw new Error('Explique na observação por que o restante não virá.');
      return nfDepois(await api('pedido_receber', { numero: p.numero, itens, frente: f.frente.value, nf_numero: f.nfn.value, nf_data: f.nfd.value, nf_chave: f.nfch.value, nf_valor: f.nfv.value, nf: await lerArquivo(f.nf), foto: await lerArquivo(f.foto), obs: f.obs.value, encerrar: f.encerrar.checked }));
    }
  });
  nfLiga(f, p, d.valores !== false);
  $('#tudo').onclick = () => $$('input[data-falta]', f).forEach(x => { if (!x.disabled) x.value = x.dataset.falta; });
  $('#zera').onclick = () => $$('input[data-falta]', f).forEach(x => { x.value = ''; });
}

function mNF(d) {
  const p = d.pedido;
  const f = modal('Nota fiscal', `${nfCampos()}
    <div class="g2"><label>Número da NF<input name="nfn" inputmode="numeric" value="${esc(p.nf_numero === 's/ nº' ? '' : p.nf_numero || '')}"></label>
    <label>Data de emissão<input type="date" name="nfd" value="${p.nf_em ? String(p.nf_em).slice(0, 10) : hoje()}"></label></div>
    ${campoArquivo('arq', 'PDF ou foto da nota')}
    ${p.fin === 'Aguardando NF' ? `<div class="aviso info">Com a nota registrada o pedido vai para o financeiro (vencimento = emissão + ${esc(p.prazo_fat || 0)} dias).</div>` : ''}`,
  { ok: 'Salvar nota', onOk: async f => nfDepois(await api('pedido_nf', { numero: p.numero, nf_numero: f.nfn.value, nf_data: f.nfd.value, nf_chave: f.nfch.value, nf_valor: f.nfv.value, arquivo: await lerArquivo(f.arq) })) });
  nfLiga(f, p, d.valores !== false);
}

function mNFOk(d) {
  modal('Diferença da nota', `<div class="aviso warn">${esc(d.pedido.nf_alerta).replace(/\n/g, '<br>')}</div>
    <label>O que foi resolvido<input name="obs" required placeholder="ex: fornecedor vai emitir nota de complemento"></label>`,
  { ok: 'Marcar como resolvido', onOk: async f => depois(await api('pedido_nf_ok', { numero: d.pedido.numero, obs: f.obs.value })) });
}

function mAnexar(d) {
  modal('Anexar arquivo', `<label>Tipo<select name="tipo"><option value="ORC">Orçamento</option><option value="NF">Nota fiscal</option><option value="BOLETO">Boleto</option><option value="COMPROVANTE">Comprovante</option><option value="FOTO">Foto</option><option value="OUTRO" selected>Outro</option></select></label>
    ${campoArquivo('arq', 'Arquivo (PDF ou imagem)', true)}<small>Para o orçamento contar na regra de cotação, use "Registrar orçamento".</small>`,
  { ok: 'Anexar', onOk: async f => depois(await api('arquivo_anexar', { pedido: d.pedido.numero, tipo: f.tipo.value, arquivo: await lerArquivo(f.arq) })) });
}

/* ---------- financeiro ---------- */
async function vFinanceiro(qs) {
  titulo('Financeiro');
  const aba = new URLSearchParams(qs || '').get('aba') || 'pagar';
  const ps = await pedidos();
  const ordVenc = (a, b) => String(a.vencimento || a.aprovado_em || '').localeCompare(String(b.vencimento || b.aprovado_em || ''));
  const ABAS = {
    pagar: { t: 'A pagar', f: FILTROS.pagar.f, ord: ordVenc },
    antecipado: { t: 'Antecipados', i: 'truck', f: p => p.status === 'Aprovado' && p.fin === 'Aguardando pagamento', ord: ordVenc, dica: 'Faturamento direto: o pagamento libera a entrega.' },
    vencidos: { t: 'Vencidos', f: p => FILTROS.pagar.f(p) && vencido(p.vencimento), ord: ordVenc, cl: 'quente' },
    nf: { t: 'Aguardando NF', f: FILTROS.nf.f, ord: (a, b) => String(a.aprovado_em).localeCompare(String(b.aprovado_em)), dica: 'Faturado: entra em "A pagar" quando a nota fiscal chegar.' },
    pagos: { t: 'Pagos', f: p => p.fin === 'Pago' && p.status !== 'Cancelado', ord: (a, b) => String(b.pago_em).localeCompare(String(a.pago_em)) }
  };
  const A = ABAS[aba] || ABAS.pagar;
  const lista = ps.filter(A.f).sort(A.ord);
  const tot = lista.reduce((s, p) => s + num(p.valor_total), 0);
  const prox7 = lista.filter(p => p.vencimento && !vencido(p.vencimento) && String(p.vencimento).slice(0, 10) <= maisDias(7)).reduce((s, p) => s + num(p.valor_total), 0);
  view(comEtapas([
    { t: 'Pagamentos', itens: ['pagar', 'antecipado', 'vencidos'].map(k => ({ k, t: ABAS[k].t, i: ABAS[k].i, n: ps.filter(ABAS[k].f).length, on: k === aba, cl: ABAS[k].cl })) },
    { t: 'Acompanhar', itens: ['nf', 'pagos'].map(k => ({ k, t: ABAS[k].t, n: ps.filter(ABAS[k].f).length, on: k === aba })) }
  ], `<div class="cab"><h2>${A.t}</h2><span class="contagem">${plural(lista.length, 'pedido', 'pedidos')}</span></div>
    ${A.dica ? `<div class="aviso info">${A.dica}</div>` : ''}
    <div class="kpis k2"><div class="kpi destaque"><b>${brl(tot)}</b><span>Total ${A.t.toLowerCase()}</span></div>
      ${aba === 'pagar' ? `<div class="kpi"><b>${brl(prox7)}</b><span>Vence nos próximos 7 dias</span></div>` : ''}</div>
    <div class="lista">${lista.map(p => cartao(p)).join('') || '<p class="vazio">Nada por aqui.</p>'}</div>`));
  ligarEtapas(k => { location.hash = '#/financeiro?aba=' + k; });
  ligarCartoes();
}

/* ---------- estoque ---------- */
let FILTRO_EST = 'todos';
async function vEstoque() {
  titulo('Estoque');
  const r = await api('estoque_saldo');
  const pode = can('estoque_movimentar');
  const baixo = i => i.estoque_min && i.saldo < i.estoque_min;
  const VER = {
    todos: { t: 'Todos os materiais', i: 'layers', f: () => true },
    baixo: { t: 'Abaixo do mínimo', i: 'alert', f: baixo, cl: 'quente' },
    com: { t: 'Com saldo', i: 'box', f: i => i.saldo > 0 },
    zerados: { t: 'Zerados', i: 'minus', f: i => !(i.saldo > 0) }
  };
  if (!VER[FILTRO_EST]) FILTRO_EST = 'todos';
  const grupos = [{ t: 'Ver', itens: Object.entries(VER).map(([k, v]) => ({ k, t: v.t, i: v.i, cl: v.cl, n: r.itens.filter(v.f).length, on: k === FILTRO_EST })) }];
  if (pode) grupos.push({ t: 'Movimentar', itens: [{ k: 'mov:Saída', t: 'Saída p/ frente', i: 'send', cl: 'acao' }, { k: 'mov:Entrada', t: 'Entrada avulsa', i: 'plus', cl: 'acao' }, { k: 'mov:Ajuste', t: 'Ajuste de saldo', i: 'sliders2', cl: 'acao' }] });
  view(comEtapas(grupos, `<div class="cab"><h2>${VER[FILTRO_EST].t}</h2><span class="contagem">${esc(S.dados.obra.nome)}</span></div>
    <div class="busca">${ic('search')}<input type="search" id="busca" placeholder="Buscar material ou categoria…"></div>
    <div id="est" class="estoque"></div>`));
  ligarEtapas(k => { if (k.startsWith('mov:')) return mMov(k.slice(4), r.itens); FILTRO_EST = k; vEstoque(); });
  const desenhar = () => {
    const t = norm($('#busca').value);
    const l = r.itens.filter(VER[FILTRO_EST].f).filter(i => !t || norm(i.descricao + ' ' + (i.categoria || '')).includes(t));
    $('#est').innerHTML = l.map(i => {
      const ref = Math.max(i.estoque_min * 2 || 0, i.entradas || 0, i.saldo, 1), pct = Math.max(0, Math.min(100, i.saldo / ref * 100));
      return `<button type="button" class="est-item ${baixo(i) ? 'baixo' : ''}" data-ch="${esc(i.chave)}">
        <span class="est-nome"><b>${esc(i.descricao)}</b><small>${esc([i.categoria, i.material_cod || 'fora do cadastro', i.ultimo ? 'últ. mov. ' + fd(i.ultimo) : ''].filter(Boolean).join(' · '))}</small></span>
        <span class="est-saldo"><b>${nf(i.saldo)}</b><small>${esc(i.unidade || '')}</small></span>
        <span class="nivel"><span style="width:${pct}%"></span>${i.estoque_min ? `<i style="left:${Math.min(100, i.estoque_min / ref * 100)}%" title="mínimo ${nf(i.estoque_min)}"></i>` : ''}</span>
      </button>`;
    }).join('') || '<p class="vazio">Nenhum material aqui. As entradas são lançadas sozinhas no recebimento dos pedidos.</p>';
    $$('#est [data-ch]').forEach(b => { b.onclick = () => extrato(r.itens.find(i => i.chave === b.dataset.ch)); });
  };
  $('#busca').oninput = desenhar;
  desenhar();
}
async function extrato(i) {
  modal(esc(i.descricao), '<div class="carregando"><span class="spin"></span></div>', { semRodape: true, larga: true });
  try {
    const r = await api('estoque_extrato', { chave: i.chave });
    $('#modal .mcorpo').innerHTML = `<div class="aviso info">Saldo: <b>${nf(i.saldo)} ${esc(i.unidade || '')}</b> · entradas ${nf(i.entradas)} · saídas ${nf(i.saidas)}</div>
      <div class="rolar"><table class="tab"><tr><th>Data</th><th>Tipo</th><th class="n">Qtd</th><th>Detalhe</th></tr>${r.movimentos.map(m => `<tr><td>${fdh(m.data)}</td><td>${esc(m.tipo)}</td>
      <td class="n ${num(m.qtd) < 0 ? 'atrasado' : ''}">${num(m.qtd) > 0 ? '+' : ''}${nf(m.qtd)}</td><td>${esc([m.pedido, m.frente, m.usuario, m.obs].filter(Boolean).join(' · '))}</td></tr>`).join('')}</table></div>`;
  } catch (e) { $('#modal .mcorpo').innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}
function mMov(tipo, itens) {
  const mats = S.dados.materiais.filter(m => ativo(m)), frentes = S.dados.frentes.filter(x => ativo(x, 'ativa'));
  const saldo = cod => { const x = itens.find(i => i.material_cod === cod); return x ? x.saldo : 0; };
  const fora = tipo === 'Entrada' ? [] : itens.filter(i => !i.material_cod && String(i.chave || '')[0] === '#' && i.saldo > 0);
  const f = modal(tipo === 'Saída' ? 'Saída para frente de trabalho' : tipo === 'Entrada' ? 'Entrada avulsa' : 'Ajuste de estoque', `
    <label>Material<select name="mat" required><option value="">Escolha…</option>${mats.map(m => `<option value="${esc(m.codigo)}">${esc(m.descricao)}${tipo !== 'Entrada' ? ' — saldo ' + nf(saldo(m.codigo)) + ' ' + esc(m.unidade || '') : ''}</option>`).join('')}${fora.length ? `<optgroup label="Fora do cadastro">${fora.map(i => `<option value="${esc(i.chave)}">${esc(i.descricao)} — saldo ${nf(i.saldo)} ${esc(i.unidade || '')}</option>`).join('')}</optgroup>` : ''}</select></label>
    ${tipo === 'Ajuste' ? '<label>Ajuste<select name="sinal"><option value="+">Somar ao saldo (+)</option><option value="-">Tirar do saldo (−)</option></select></label>' : ''}
    <label>Quantidade<input name="qtd" type="number" step="any" min="0" inputmode="decimal" required></label>
    ${tipo === 'Saída' ? `<label>Frente de trabalho<select name="frente" required><option value="">Escolha…</option>${frentes.map(x => `<option>${esc(x.nome)}</option>`).join('')}</select></label>` : ''}
    <label>Observação${tipo === 'Ajuste' ? ' (motivo)' : ' <small>(opcional)</small>'}<input name="obs" ${tipo === 'Ajuste' ? 'required' : ''} placeholder="${tipo === 'Entrada' ? 'ex: sobra da obra X, doação…' : ''}"></label>`, {
    ok: 'Registrar',
    onOk: async f => { const ch = f.mat.value.startsWith('#'); const r = await api('estoque_movimentar', { tipo, material_cod: ch ? '' : f.mat.value, chave: ch ? f.mat.value : '', qtd: f.qtd.value, frente: f.frente?.value, sinal: f.sinal?.value, obs: f.obs.value }); toast(r.msg); vEstoque(); }
  });
  return f;
}

/* ---------- cadastros da obra ---------- */
const CAD = {
  materiais: {
    t: 'Materiais', perm: 'cad_materiais', ativo: 'ativo', lista: 'materiais',
    campos: [['descricao', 'Descrição', { req: 1 }], ['unidade', 'Unidade', { sel: 'unidades' }], ['categoria', 'Categoria'], ['estoque_min', 'Estoque mínimo', { type: 'number' }]],
    l1: m => m.descricao, l2: m => [m.codigo, m.unidade, m.categoria, m.estoque_min ? 'mín. ' + m.estoque_min : ''].filter(Boolean).join(' · ')
  },
  fornecedores: {
    t: 'Fornecedores', perm: 'cad_fornecedores', ativo: 'ativo', lista: 'fornecedores',
    campos: [['nome', 'Razão social / nome', { req: 1 }], ['cnpj', 'CNPJ / CPF'], ['contato', 'Contato'], ['telefone', 'Telefone / WhatsApp', { type: 'tel' }],
      ['email', 'E-mail (recebe as cotações)', { type: 'email' }], ['cidade', 'Cidade / UF'], ['materiais', 'Materiais que fornece'], ['condicao', 'Condição de pagamento'], ['obs', 'Observações']],
    l1: f => f.nome, l2: f => [f.codigo, f.cidade, f.telefone, f.email || 'sem e-mail', f.materiais].filter(Boolean).join(' · ')
  },
  frentes: {
    t: 'Frentes de trabalho', perm: 'cad_frentes', ativo: 'ativa', lista: 'frentes',
    campos: [['nome', 'Nome', { req: 1 }], ['descricao', 'Descrição']], l1: f => f.nome, l2: f => [f.codigo, f.descricao].filter(Boolean).join(' · ')
  }
};
async function vCad(tipo) {
  const C = CAD[tipo];
  if (!C) return (location.hash = '#/inicio');
  titulo(C.t);
  const pode = can(C.perm), itens = S.dados[C.lista];
  const inativos = itens.filter(x => !ativo(x, C.ativo)).length;
  const ICN = { materiais: 'tag', fornecedores: 'truck', frentes: 'grid' };
  const grupos = [{ t: 'Cadastros', itens: Object.keys(CAD).filter(k => k !== 'fornecedores' || can(['cad_fornecedores', ...P_COMPRAS, 'financeiro'])).map(k => ({ k: 'cad:' + k, t: CAD[k].t, i: ICN[k], n: S.dados[CAD[k].lista].filter(x => ativo(x, CAD[k].ativo)).length, on: k === tipo })) },
    { t: 'Mostrar', itens: [{ k: 'ativos', t: 'Ativos', i: 'check', on: !VER_INAT }, { k: 'inativos', t: 'Desativados', i: 'eye', n: inativos, on: VER_INAT }] }];
  if (pode) grupos.push({ t: 'Ações', itens: [{ k: 'novo', t: 'Novo cadastro', i: 'plus', cl: 'acao' }] });
  view(comEtapas(grupos, `<div class="cab"><h2>${C.t}</h2><span class="contagem">${esc(S.dados.obra.nome)}</span></div>
    <div class="busca">${ic('search')}<input type="search" id="busca" placeholder="Buscar…"></div>
    <div class="card" style="padding:4px 14px" id="lst"></div>`));
  ligarEtapas(k => {
    if (k === 'novo') return mCad(tipo);
    if (k.startsWith('cad:')) { location.hash = '#/cad/' + k.slice(4); return; }
    VER_INAT = k === 'inativos'; vCad(tipo);
  });
  const desenhar = () => {
    const t = norm($('#busca').value), inat = VER_INAT;
    const l = itens.filter(x => (inat ? !ativo(x, C.ativo) : ativo(x, C.ativo)) && (!t || norm(C.l1(x) + ' ' + C.l2(x)).includes(t))).sort((a, b) => String(C.l1(a)).localeCompare(String(C.l1(b))));
    $('#lst').innerHTML = l.map(x => `<div class="arq ${pode ? 'click' : ''}" data-c="${esc(x.codigo)}" style="${pode ? 'cursor:pointer' : ''}"><span class="nome"><b>${esc(C.l1(x))}</b>${ativo(x, C.ativo) ? '' : ' <span class="badge b-canc">desativado</span>'}<br><small>${esc(C.l2(x))}</small></span>
      ${tipo === 'fornecedores' && x.telefone ? `<a class="btn sec peq" href="${wa(x.telefone, 'Olá! Aqui é da Size Engenharia.')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`).join('') || '<p class="vazio">Nenhum cadastro.</p>';
    if (pode) $$('#lst [data-c]').forEach(el => { el.onclick = e => { if (!e.target.closest('a')) mCad(tipo, itens.find(x => x.codigo === el.dataset.c)); }; });
  };
  $('#busca').oninput = desenhar;
  desenhar();
}
let VER_INAT = false;
function mCad(tipo, o) {
  const C = CAD[tipo];
  const campo = ([k, t, op = {}]) => op.sel
    ? `<label>${t}<select name="${k}"><option value="">—</option>${[...new Set([...(S.dados[op.sel] || []), o?.[k]].filter(Boolean))].map(u => `<option ${o && o[k] === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>`
    : `<label>${t}<input name="${k}" type="${op.type || 'text'}" ${op.type === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(o?.[k] ?? '')}" ${op.req ? 'required' : ''}></label>`;
  modal((o ? 'Editar ' : 'Novo ') + C.t.toLowerCase().replace(/s$/, '').replace(/frentes de trabalho/, 'frente'), `${C.campos.map(campo).join('')}
    ${o ? `<label class="ck"><input type="checkbox" name="ativo" ${ativo(o, C.ativo) ? 'checked' : ''}> Ativo</label>` : ''}`, {
    ok: 'Salvar',
    onOk: async f => {
      const dados = { codigo: o?.codigo };
      C.campos.forEach(([k]) => { dados[k] = f[k].value; });
      if (o) dados[C.ativo] = f.ativo.checked ? 'Sim' : 'Não';
      const r = await api('cad_salvar', { tipo, dados });
      toast(r.msg);
      await recarregarDados();
      vCad(tipo);
    }
  });
}

/* ---------- minha conta ---------- */
/* diagnóstico de velocidade: média e pior tempo por tela e por chamada, com o que pesa (servidor, login, abas lidas, rede) */
function vVelocidade() {
  titulo('Velocidade do app');
  const md = l => l.length ? Math.round(l.reduce((s, x) => s + x, 0) / l.length) : 0, sg = ms => (ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' s';
  const grupo = (lista, k) => { const g = {}; lista.forEach(x => { (g[x[k]] = g[x[k]] || []).push(x); }); return Object.entries(g).sort((a, b) => md(b[1].map(x => x.ms)) - md(a[1].map(x => x.ms))); };
  const telas = grupo(TEMPOS.telas.filter(x => !x.snap), 't'), chamadas = grupo(TEMPOS.api, 'a');
  const rel = () => ['Velocidade do app · ' + new Date().toLocaleString('pt-BR'), '', 'TELAS (primeira abertura): tela | vezes | média | pior | chamadas | em fila'].concat(
    telas.map(([t, l]) => [t, l.length, sg(md(l.map(x => x.ms))), sg(Math.max(...l.map(x => x.ms))), md(l.map(x => x.n)), l.some(x => x.n > 1 && x.soma >= x.ms * 0.9) ? 'sim' : 'não'].join(' | ')),
    ['', 'CHAMADAS: ação | vezes | média | pior | servidor | login | abas | linhas | KB'],
    chamadas.map(([a, l]) => [a, l.length, sg(md(l.map(x => x.ms))), sg(Math.max(...l.map(x => x.ms))), sg(md(l.map(x => x.srv || 0))), sg(md(l.map(x => x.auth || 0))), md(l.map(x => x.abas || 0)), md(l.map(x => x.lin || 0)), md(l.map(x => x.kb))].join(' | '))).join('\n');
  view(`<div class="card"><h3>${ic('chart')} Velocidade do app</h3><p class="muted" style="margin:0">Medido neste aparelho desde ${TEMPOS.api.length ? new Date(TEMPOS.api[0].em).toLocaleString('pt-BR') : 'agora'}. <b>Servidor</b> é o tempo dentro do Google; o resto do total é internet e o Google "acordar". <b>Em fila</b>: a tela esperou uma chamada terminar para fazer a próxima.</p>
      <div class="acoes" style="margin-top:10px"><button class="btn sec peq" id="velCop">${ic('copy')} Copiar relatório</button><button class="btn sec peq" id="velLimpa">Limpar medições</button></div></div>
    ${admin() ? `<div class="card" id="usoCotaV"><h3>Uso do servidor</h3><small class="mute">carregando…</small></div>` : ''}
    <div class="card"><h3>Telas <small>primeira abertura (sem a cópia instantânea)</small></h3><div class="rolar"><table class="tab"><thead><tr><th>Tela</th><th class="n">Vezes</th><th class="n">Média</th><th class="n">Pior</th><th class="n">Chamadas</th><th>Em fila</th></tr></thead><tbody>
      ${telas.map(([t, l]) => `<tr><td><code>${esc(t)}</code></td><td class="n">${l.length}</td><td class="n"><b>${sg(md(l.map(x => x.ms)))}</b></td><td class="n">${sg(Math.max(...l.map(x => x.ms)))}</td><td class="n">${md(l.map(x => x.n))}</td><td>${l.some(x => x.n > 1 && x.soma >= x.ms * 0.9) ? 'sim' : '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Use o app normalmente e volte aqui.</td></tr>'}</tbody></table></div></div>
    <div class="card"><h3>Chamadas ao servidor</h3><div class="rolar"><table class="tab"><thead><tr><th>Ação</th><th class="n">Vezes</th><th class="n">Média</th><th class="n">Pior</th><th class="n">Servidor</th><th class="n">Login</th><th class="n">Abas</th><th class="n">Linhas</th><th class="n">KB</th></tr></thead><tbody>
      ${chamadas.map(([a, l]) => `<tr><td><code>${esc(a)}</code></td><td class="n">${l.length}</td><td class="n"><b>${sg(md(l.map(x => x.ms)))}</b></td><td class="n">${sg(Math.max(...l.map(x => x.ms)))}</td><td class="n">${sg(md(l.map(x => x.srv || 0)))}</td><td class="n">${sg(md(l.map(x => x.auth || 0)))}</td><td class="n">${md(l.map(x => x.abas || 0))}</td><td class="n">${nf(md(l.map(x => x.lin || 0)))}</td><td class="n">${md(l.map(x => x.kb))}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Nenhuma chamada medida ainda.</td></tr>'}</tbody></table></div></div>`);
  // servidor (todas as pessoas, só o administrador vê): vai junto no relatório copiado
  let U = null;
  if (admin()) usoCotaHtml('#usoCotaV').then(r => { U = r; });
  const relServ = () => !U ? '' : '\n\nSERVIDOR (todas as pessoas) hoje: ' + U.dias[0].chamadas + ' chamadas · ' + U.dias[0].min + ' de ' + U.limite_min + ' min de tarefas · ' + (U.limite_emails - U.emails_restantes) + ' de ' + U.limite_emails + ' e-mails\n'
    + 'por ação: ' + (U.dias[0].por_acao || []).map(x => x.acao + ' ' + x.n).join(' · ') + '\núltimos 7 dias: ' + U.dias.map(d => d.dia.slice(5) + ' ' + d.chamadas + ' cham./' + d.min + ' min/' + d.emails + ' e-mails').join(' · ');
  $('#velCop').onclick = async () => { try { await navigator.clipboard.writeText(rel() + relServ()); toast('Relatório copiado. Cole na conversa.'); } catch (e) { toast('Não consegui copiar.', 1); } };
  $('#velLimpa').onclick = () => { TEMPOS.api = []; TEMPOS.telas = []; LS.del('cs_tempos'); vVelocidade(); };
}

async function vConta() {
  titulo('Minha conta');
  const u = S.sess.usuario;
  view(`<div class="card"><dl class="kv"><dt>Nome</dt><dd>${esc(u.nome)}</dd><dt>Usuário</dt><dd>${esc(u.login)}</dd>${u.email ? `<dt>E-mail</dt><dd>${esc(u.email)}</dd>` : ''}
    <dt>Obra atual</dt><dd>${esc(obraAtual()?.nome || '—')}</dd><dt>Permissões</dt><dd>${u.admin ? 'Administrador (tudo)' : (S.dados?.permissoes || []).map(p => esc(S.sess.permissoes[p] || p)).join(' · ') || '—'}</dd></dl></div>
    <form class="card grid" id="f"><h3>Trocar senha</h3><label>Senha atual<input name="atual" type="password" autocomplete="current-password" required></label>
    <label>Nova senha (mín. 10 caracteres)<input name="nova" type="password" minlength="10" autocomplete="new-password" required></label><button class="btn">Salvar nova senha</button></form>
    <a class="btn sec full" href="#/conta/velocidade">${ic('chart')} Velocidade do app (diagnóstico)</a>
    <button class="btn perigo full" id="sair2">${ic('logout')} Sair</button>`);
  $('#sair2').onclick = () => sair();
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { const r = await api('trocarSenha', { atual: e.target.atual.value, nova: e.target.nova.value }); if (r.token) { S.token = r.token; LS.set('cs_token', r.token); } toast(r.msg); e.target.reset(); } catch (x) { toast(x.message, 1); }
  };
}

/* =====================================================================
 * ADMINISTRAÇÃO
 * ===================================================================== */
async function adm(forcar) { if (!S.adm || forcar) S.adm = await api('admin_dados'); return S.adm; }
async function recarregarSessao() { S.sess = Object.assign(S.sess, await api('sessao')); montarMenu(); }

async function vUsuarios() {
  titulo('Usuários e acessos');
  const A = await adm(true);
  const resumo = u => sim(u.admin) ? 'Administrador' : [...A.acessos.filter(a => a.usuario_id === u.id).map(a => `${A.obras.find(o => o.id === a.obra_id)?.sigla || a.obra}: ${a.perfil}`),
    ...(u.orcamentos ? ['Orçamentos: ' + u.orcamentos] : []), ...(u.topografia ? ['Topografia: ' + u.topografia] : []), ...(u.empreiteiros ? ['Empreiteiros: ' + u.empreiteiros] : [])].join(' · ') || 'sem acesso';
  view(`<div class="cab"><h2>${plural(A.usuarios.length, 'usuário', 'usuários')}</h2><button class="btn" id="novo">${ic('plus')} Novo usuário</button></div>
    <div class="busca">${ic('search')}<input type="search" id="busca" placeholder="Buscar…"></div>
    <div class="card" style="padding:4px 14px" id="lst"></div>`);
  const desenhar = () => {
    const t = norm($('#busca').value);
    $('#lst').innerHTML = A.usuarios.filter(u => !t || norm(u.nome + ' ' + u.login + ' ' + u.email).includes(t)).sort((a, b) => a.nome.localeCompare(b.nome))
      .map(u => `<div class="arq" data-u="${esc(u.id)}" style="cursor:pointer"><span class="nome"><b>${esc(u.nome)}</b> <small>@${esc(u.login)}</small>${sim(u.ativo) ? '' : ' <span class="badge b-canc">inativo</span>'}<br><small>${esc(resumo(u))}</small></span><small>${u.ultimo_acesso ? fd(u.ultimo_acesso) : 'nunca entrou'}</small></div>`).join('');
    $$('#lst [data-u]').forEach(el => { el.onclick = () => mUsuario(A.usuarios.find(u => u.id === el.dataset.u)); });
  };
  $('#busca').oninput = desenhar;
  desenhar();
  $('#novo').onclick = () => mUsuario();
}
const sim = v => v === true || /^(sim|s|true|1)$/i.test(String(v));

function mUsuario(u) {
  const A = S.adm, perfis = A.perfis, P = A.permissoes;
  const ac = id => A.acessos.find(a => a.usuario_id === u?.id && a.obra_id === id);
  const perfilDe = lista => (perfis.find(p => p.permissoes.length === lista.length && p.permissoes.every(x => lista.includes(x))) || {}).perfil || (lista.length ? 'Personalizado' : '');
  const f = modal(u ? 'Editar usuário' : 'Novo usuário', `
    <div class="g2"><label>Nome<input name="nome" required value="${esc(u?.nome || '')}"></label>
      <label>Usuário (login)<input name="login" required autocapitalize="none" autocorrect="off" value="${esc(u?.login || '')}" placeholder="ex: joao.silva"></label>
      <label>E-mail<input name="email" type="email" value="${esc(u?.email || '')}"></label><label>Telefone<input name="telefone" type="tel" value="${esc(u?.telefone || '')}"></label></div>
    ${u ? '' : `<label>Senha provisória (mín. 10)<input name="senha" required minlength="10" autocomplete="new-password" value="${senhaAleatoria()}"></label><small>Já sugerimos uma senha. A pessoa cria a dela no primeiro acesso. Depois de salvar, aparece o convite para enviar por WhatsApp ou e-mail.</small>`}
    <label class="ck"><input type="checkbox" name="ativo" ${!u || sim(u.ativo) ? 'checked' : ''}> Ativo</label>
    <label class="ck"><input type="checkbox" name="admin" ${u && sim(u.admin) ? 'checked' : ''}> Administrador (acesso total a todas as obras e à administração)</label>
    <label>Orçamentos (base de preços: insumos e composições; não depende de obra)<select name="orcamentos">${[['', 'Sem acesso'], ['Ver', 'Ver: consulta preços e composições'], ['Gerir', 'Gerir: cadastra, importa e atualiza preços']]
      .map(([v, t]) => `<option value="${v}" ${(u?.orcamentos || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Topografia (demandas, agenda e diário do topógrafo; não depende de obra)<select name="topografia">${[['', 'Sem acesso'], ['Topógrafo', 'Topógrafo: recebe as demandas e lança o dia'], ['Gerir', 'Gerir: abre demandas, vê a agenda e a produção da equipe']]
      .map(([v, t]) => `<option value="${v}" ${(u?.topografia || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Empreiteiros (cadastro único, funcionários, documentos e contratações; não depende de obra)<select name="empreiteiros">${[['', 'Sem acesso'], ['Ver', 'Ver: consulta cadastro, documentos e relatórios'], ['Gerir', 'Gerir: cadastra, guarda documentos e conduz as contratações']]
      .map(([v, t]) => `<option value="${v}" ${(u?.empreiteiros || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div id="acessos"><h3>Acesso por obra</h3>${A.obras.filter(o => sim(o.ativa) || ac(o.id)).map(o => {
      // obra desativada só aparece para quem já tem acesso a ela (senão o acesso sumiria ao salvar)
      const a = ac(o.id), lista = a ? a.permissoes : [];
      return `<div class="acesso" data-obra="${esc(o.id)}"><div class="topo2"><b>${esc(o.nome)} <small>${esc(o.sigla)}</small>${sim(o.ativa) ? '' : ' <span class="badge b-canc">desativada</span>'}</b>
        <select class="perfil"><option value="">Sem acesso</option>${perfis.map(p => `<option ${a && a.perfil === p.perfil ? 'selected' : ''}>${esc(p.perfil)}</option>`).join('')}<option ${a && !perfis.some(p => p.perfil === a.perfil) ? 'selected' : ''}>Personalizado</option></select></div>
        <details ${a ? '' : ''}><summary>Ajustar permissões</summary><div class="perms">${Object.entries(P).map(([k, t]) => `<label class="ck"><input type="checkbox" value="${k}" ${lista.includes(k) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div></details></div>`;
    }).join('') || `<small>${A.obras.length ? 'Nenhuma obra ativa.' : 'Nenhuma obra criada ainda.'}</small>`}</div>
    ${u ? '<button type="button" class="btn sec" id="senha">Definir senha provisória</button>' : ''}`, {
    larga: true, ok: 'Salvar',
    onOk: async f => {
      const acessos = $$('.acesso', f).map(el => ({ obra_id: el.dataset.obra, perfil: $('.perfil', el).value, permissoes: $$('.perms input:checked', el).map(x => x.value) })).filter(a => a.permissoes.length);
      const r = await api('admin_usuario_salvar', { usuario: { id: u?.id, nome: f.nome.value, login: f.login.value, email: f.email.value, telefone: f.telefone.value, admin: f.admin.checked, ativo: f.ativo.checked, orcamentos: f.orcamentos.value, topografia: f.topografia.value, empreiteiros: f.empreiteiros.value }, senha: f.senha?.value, acessos });
      toast(r.msg);
      if (u && u.id === S.sess.usuario.id) await recarregarSessao();
      await vUsuarios();
      if (!u) setTimeout(() => convite({ nome: f.nome.value, login: f.login.value.trim().toLowerCase(), email: f.email.value, telefone: f.telefone.value }, f.senha.value), 50);
    }
  });
  const sync = () => { $('#acessos', f).style.opacity = f.admin.checked ? .45 : 1; };
  f.admin.onchange = sync; sync();
  $$('.acesso', f).forEach(el => {
    const sel = $('.perfil', el), cks = $$('.perms input', el);
    sel.onchange = () => {
      if (sel.value === 'Personalizado') { $('details', el).open = true; return; }
      const p = perfis.find(x => x.perfil === sel.value);
      cks.forEach(c => { c.checked = !!p && p.permissoes.includes(c.value); });
    };
    cks.forEach(c => { c.onchange = () => { sel.value = perfilDe(cks.filter(x => x.checked).map(x => x.value)); }; });
  });
  if (u) $('#senha').onclick = () => modal('Nova senha provisória', `<p>Para <b>${esc(u.nome)}</b> (@${esc(u.login)}). A pessoa cria a própria senha no próximo acesso.</p>
    <label>Senha provisória (mín. 10)<input name="senha" required minlength="10" value="${senhaAleatoria()}"></label>`, {
    ok: 'Definir e gerar convite',
    onOk: async f2 => { toast((await api('admin_senha', { usuario_id: u.id, senha: f2.senha.value })).msg); setTimeout(() => convite(u, f2.senha.value), 50); }
  });
}

/* convite de acesso: link do app + usuário + senha provisória, pronto para WhatsApp ou e-mail */
function senhaAleatoria() {
  const c = 'abcdefghjkmnpqrstuvwxyz23456789', a = new Uint32Array(8);
  crypto.getRandomValues(a);
  return 'Size' + [...a].map(x => c[x % c.length]).join('').slice(0, 6);
}
function convite(u, senha) {
  const url = location.origin + location.pathname;
  const txt = `Olá, ${u.nome.split(' ')[0]}! Seu acesso ao app da Size Engenharia está pronto.\n\nEndereço: ${url}\nUsuário: ${u.login}\nSenha provisória: ${senha}\n\nNo primeiro acesso você cria a sua senha. Para instalar no celular ou no computador, toque em "Instalar o app" na tela de entrada.`;
  const tel = String(u.telefone || '').replace(/\D/g, '');
  modal('Enviar acesso', `<div class="aviso ok">Acesso de <b>${esc(u.nome)}</b> pronto. Envie o convite:</div>
    <pre class="convite">${esc(txt)}</pre>
    <div class="acoes">
      <a class="btn" href="${tel ? wa(tel, txt) : 'https://wa.me/?text=' + enc(txt)}" target="_blank" rel="noopener">WhatsApp${tel ? '' : ' (escolher contato)'}</a>
      <a class="btn sec" href="mailto:${esc(u.email || '')}?subject=${enc('Seu acesso ao app da Size Engenharia')}&body=${enc(txt)}">E-mail</a>
      <button type="button" class="btn sec" id="copiaConv">Copiar</button></div>
    <small>A senha provisória só aparece aqui. Se perder, defina outra em Usuários e acessos.</small>`, { semRodape: true });
  $('#copiaConv').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Convite copiado.'); } catch (e) { prompt('Copie o convite:', txt); } };
}

const OB_TIPOS = { gestao: 'Gestão', global: 'Execução' };
/* tipo de obra: o mesmo campo no orçamento, no "Gerar obra" e no cadastro da obra (nele o valor é quem paga) */
const obTipoSel = (nome, v, op, vazio) => `<label>Tipo de obra<select name="${nome}" required>${vazio ? `<option value="">— escolha —</option>` : ''}<option value="${op[0]}" ${v === op[0] ? 'selected' : ''}>Execução: a Size executa e paga</option><option value="${op[1]}" ${v === op[1] ? 'selected' : ''}>Gestão: a Size gerencia e o cliente paga</option></select></label>`;
async function vObras() {
  titulo('Obras');
  const A = await adm(true);
  view(`<div class="cab"><h2>${plural(A.obras.length, 'obra', 'obras')}</h2><button class="btn" id="nova">${ic('plus')} Nova obra</button></div>
    <div class="card" style="padding:4px 14px">${A.obras.map(o => `<div class="arq"><span class="nome"><b>${esc(o.nome)}</b> <span class="tipo">${esc(o.sigla)}</span> <span class="tipo">${o.quem_paga === 'Cliente' ? 'Gestão' : 'Execução'}</span>${sim(o.ativa) ? '' : ' <span class="badge b-canc">desativada</span>'}<br>
      <small>${esc(o.endereco || 'sem endereço')} · criada ${fd(o.criada_em)}${o.email_financeiro ? ' · financeiro: ' + esc(o.email_financeiro) : ''}</small><br><small><a href="${esc(o.planilha_url)}" target="_blank" rel="noopener">Planilha</a> · <a href="${esc(o.pasta_url)}" target="_blank" rel="noopener">Pasta no Drive</a></small></span>
      <button class="btn sec peq" data-o="${esc(o.id)}">Editar</button></div>`).join('') || '<p class="vazio">Nenhuma obra. Crie a primeira.</p>'}</div>
    <p><small>Planilha central: <a href="${esc(A.central_url)}" target="_blank" rel="noopener">Size · Cadastros</a></small></p>`);
  $('#nova').onclick = () => { modal('Nova obra', `<label>Nome da obra<input name="nome" required placeholder="ex: Residencial Prime Beach"></label>
    <label>Sigla (2 a 5 letras)<input name="sigla" required maxlength="5" style="text-transform:uppercase" placeholder="ex: PB"></label><small>Os pedidos da obra ficam numerados com a sigla: PB-0001, PB-0002…</small>
    <label>Endereço (vai nos e-mails aos fornecedores)<input name="endereco"></label>
    <label>E-mail do financeiro desta obra <small>(opcional — recebe os avisos de pagamento)</small><input name="email_financeiro" placeholder="financeiro@…"></label>
    ${obTipoSel('quem_paga', '', ['Size', 'Cliente'], true)}<small>Na gestão, contratações e medições vão para o portal e o financeiro do cliente.</small>
    <h3 style="margin:8px 0 0">Localização <small>(busque o endereço ou toque no mapa)</small></h3>${mapaLocalHtml('', '')}
    <label>Contrato assinado com o cliente <small>(PDF · pode anexar depois em Orçamento da obra → Contratos; sem ele o diário de obra não abre)</small><input type="file" name="contrato" accept="application/pdf,image/*"></label>
    <label>Frentes gerais da obra <small>(uma por linha · ex: Rede de Esgoto, Rede de Água, Pavimentação)</small><textarea name="frentes" rows="5" placeholder="Rede de Esgoto&#10;Rede de Água&#10;Drenagem pluvial&#10;Pavimentação">${esc((A.frentes_padrao || []).join('\n'))}</textarea></label>
    <small>Depois de criar, você monta o orçamento de cada frente (o que executar, valores de material e mão de obra) em <b>Orçamento da obra</b>.</small>
    <div class="aviso info">Cria a planilha da obra (pedidos, fornecedores, materiais, estoque, frentes) já com os ${A.padrao.length} materiais padrão e as frentes gerais acima. Leva uns segundos.</div>`, {
    ok: 'Criar obra', larga: true,
    onOk: async f => {
      const contrato = await lerArquivo(f.contrato);
      const r = await api('admin_obra_criar', { nome: f.nome.value, quem_paga: f.quem_paga.value, sigla: f.sigla.value, endereco: f.endereco.value, email_financeiro: f.email_financeiro.value, lat: f.lat.value, lng: f.lng.value, frentes: f.frentes.value.split(/\r?\n|;/).map(s => s.trim()).filter(Boolean), contrato });
      toast(r.msg);
      await recarregarSessao();
      if (!S.obraId || confirm('Obra criada. Abrir agora para montar o orçamento?')) { await trocarObra(r.id); location.hash = '#/obra/orcamento'; } else vObras();
    }
  }); mapaLocal($('#modal .ml'), $('#modal form')); };
  $$('[data-o]').forEach(b => {
    b.onclick = () => {
      const o = A.obras.find(x => x.id === b.dataset.o);
      modal('Editar obra', `<label>Nome<input name="nome" required value="${esc(o.nome)}"></label><label>Endereço<input name="endereco" value="${esc(o.endereco || '')}"></label>
        <label>E-mail do financeiro desta obra <small>(se vazio, usa o geral das Configurações)</small><input name="email_financeiro" value="${esc(o.email_financeiro || '')}" placeholder="financeiro@…"></label>
        ${obTipoSel('quem_paga', o.quem_paga === 'Cliente' ? 'Cliente' : 'Size', ['Size', 'Cliente'])}<small>Na gestão, contratações e medições vão para o portal e o financeiro do cliente. O que o cliente vê fica em Portal do cliente.</small>
        <small>Quem tem o perfil Financeiro nesta obra (em Usuários e acessos) também recebe os avisos no e-mail do cadastro dele e as notificações no app.</small>
        <h3 style="margin:8px 0 0">Localização <small>(mapa do Início e clima do diário de obra)</small></h3>
        ${mapaLocalHtml(o.lat, o.lng)}
        <small>Se ficar vazio, o primeiro diário lançado na obra com o GPS ligado preenche sozinho.</small>
        <label>Feriados municipais <small>(dd/mm todo ano ou dd/mm/aaaa, separados por ;)</small><input name="feriados" value="${esc(o.feriados || '')}" placeholder="ex: 23/03; 15/08"></label>
        <small>Os feriados nacionais (inclusive Carnaval, Sexta-feira Santa e Corpus Christi) já são considerados.</small>
        <label class="ck"><input type="checkbox" name="ativa" ${sim(o.ativa) ? 'checked' : ''}> Obra ativa (desativada some para quem não é admin)</label>
        <div class="ob-excluir"><button type="button" class="btn perigo peq" id="obExcluir">${ic('x')} Excluir obra</button><small>Tira a obra do sistema. A pasta com a planilha e os arquivos vai para "Obras excluídas" no Drive (nada é apagado).</small></div>`, {
        ok: 'Salvar', larga: true, onOk: async f => { toast((await api('admin_obra_salvar', { id: o.id, nome: f.nome.value, quem_paga: f.quem_paga.value, endereco: f.endereco.value, email_financeiro: f.email_financeiro.value, lat: f.lat.value.replace(',', '.'), lng: f.lng.value.replace(',', '.'), feriados: f.feriados.value, ativa: f.ativa.checked })).msg); await recarregarSessao(); vObras(); }
      });
      mapaLocal($('#modal .ml'), $('#modal form'));
      $('#obExcluir').onclick = () => modal(`Excluir a obra ${esc(o.nome)}`, `<div class="aviso erro">A obra sai da lista, do menu e dos acessos de todo mundo. Pedidos, diários, contratos e medições dela deixam de aparecer no app.
          A pasta da obra (com a planilha e os arquivos) vai para <b>Compras Size / Obras excluídas</b> no Drive: nada é apagado.</div>
        <label>Para confirmar, digite a sigla da obra: <b>${esc(o.sigla)}</b><input name="conf" required autocomplete="off" style="text-transform:uppercase"></label>`, {
        ok: 'Excluir a obra',
        onOk: async f => {
          const r = await api('admin_obra_excluir', { id: o.id, confirmar: f.conf.value });
          toast(r.msg);
          if (S.obraId === o.id) { S.obraId = ''; S.dados = null; LS.del('cs_obra'); }
          await recarregarSessao(); vObras();
        }
      });
    };
  });
}

/* cotas do Google (backend Uso.gs): tarefas automáticas 90 min/dia e 100 destinatários de e-mail por dia */
async function usoCotaHtml(sel) {
  const el = $(sel || '#usoCota');
  let U;
  try { U = await api('uso_cotas'); } catch (e) { if (el) el.innerHTML = `<h3>Uso do servidor</h3><small class="mute">${esc(e.message)}</small>`; return null; }
  if (!el) return U;
  const h = U.dias[0], usados = U.limite_emails - U.emails_restantes, bar = (v, max) => { const p = Math.min(100, max ? v / max * 100 : 0); return `<div class="pbar ${p >= 80 ? 'exc' : ''}"><span style="width:${p}%"></span></div>`; };
  el.innerHTML = `<h3>Uso do servidor (limites do Google) <small>todas as pessoas</small></h3>
    <div class="g3"><div><small>Chamadas ao servidor hoje</small><b style="display:block;font-size:1.3rem">${nf(h.chamadas || 0)}</b><small>sem limite diário (até 30 ao mesmo tempo)</small></div>
      <div><small>Tarefas automáticas hoje</small><b style="display:block;font-size:1.3rem">${nf(h.min)} de ${U.limite_min} min</b>${bar(h.min, U.limite_min)}</div>
      <div><small>E-mails enviados hoje</small><b style="display:block;font-size:1.3rem">${usados} de ${U.limite_emails}</b>${bar(usados, U.limite_emails)}<small>restam ${U.emails_restantes} (cada destinatário conta)</small></div></div>
    ${(h.por_acao || []).length ? `<details style="margin-top:10px"><summary><small>Chamadas de hoje por ação</small></summary>${h.por_acao.map(x => `<div class="arq"><span class="nome"><code>${esc(x.acao)}</code></span><b>${nf(x.n)}</b></div>`).join('')}</details>` : ''}
    ${h.tarefas.length ? `<div style="margin-top:10px">${h.tarefas.map(t => `<div class="arq"><span class="nome">${esc(t.nome)}<br><small>${plural(t.rodadas, 'rodada', 'rodadas')}${t.puladas ? ' · ' + t.puladas + ' puladas (nada mudou ou fora do horário)' : ''}</small></span><b>${nf(t.min)} min</b></div>`).join('')}</div>` : '<p class="mute" style="margin:8px 0 0">Nenhuma tarefa automática rodou hoje ainda.</p>'}
    <details style="margin-top:8px"><summary><small>Últimos 7 dias</small></summary>${U.dias.map(d => `<div class="arq"><span class="nome">${fd(d.dia)}</span><small>${nf(d.chamadas || 0)} chamadas · ${nf(d.min)} min · ${d.emails} e-mails</small></div>`).join('')}</details>
    <small class="mute">Avisos no celular e leitura dos e-mails dos fornecedores rodam das ${U.horario[0]}h às ${U.horario[1]}h, e só quando algo mudou. Se passar de 90 min, o Google pausa as tarefas até o dia seguinte (o app continua funcionando).</small>`;
  return U;
}
async function vConfig() {
  titulo('Configurações');
  const A = await adm(true), c = k => (A.config.find(x => x.chave === k) || {}).valor ?? '';
  view(`<form class="card grid" id="fc"><h3>Regras e e-mails</h3>
      <div class="g2"><label>Mínimo de orçamentos<input name="MIN_ORCAMENTOS" type="number" min="1" value="${esc(c('MIN_ORCAMENTOS'))}"></label>
      <label>Prazo padrão do faturado (dias)<input name="PRAZO_FATURADO_PADRAO" type="number" min="0" value="${esc(c('PRAZO_FATURADO_PADRAO'))}"></label></div>
      <label>Faixas por valor <small>(valor:mínimo; ex: 5000:2; 20000:3)</small><input name="REGRAS_ORCAMENTO" value="${esc(c('REGRAS_ORCAMENTO'))}"></label>
      <label>E-mail do financeiro <small>(avisos de pagamento)</small><input name="EMAIL_FINANCEIRO" value="${esc(c('EMAIL_FINANCEIRO'))}"></label>
      <label>Endereço do app <small>(para links nos e-mails)</small><input name="APP_URL" value="${esc(c('APP_URL') || location.origin + location.pathname)}"></label>
      <label>Nome da empresa<input name="EMPRESA" value="${esc(c('EMPRESA'))}"></label>
      <label>Backup: quantos dias de cópias guardar <small>(mín. 3 — padrão 14)</small><input name="BACKUP_DIAS" type="number" min="3" value="${esc(c('BACKUP_DIAS') || 14)}"></label>
      <label>Chuva que para a obra <small>(mm entre 7h e 17h — o diário sugere "Parado por chuva")</small><input name="CHUVA_LIMITE_MM" type="number" step="0.5" min="0" value="${esc(c('CHUVA_LIMITE_MM') || 5)}"></label>
      <label>Frentes padrão das obras novas <small>(separe com ;)</small><textarea name="FRENTES_PADRAO">${esc(c('FRENTES_PADRAO'))}</textarea></label>
      <label>Unidades <small>(separe com vírgula)</small><textarea name="unidades">${esc(A.unidades.join(', '))}</textarea></label>
      <button class="btn">Salvar configurações</button></form>
    <div class="card"><h3>Backup automático</h3>
      <p class="mute" style="margin:0 0 8px">Todo dia de madrugada o sistema copia as planilhas (central e de cada obra) para a pasta <b>Backups</b> do Drive e guarda os últimos ${(A.backup && A.backup.dias) || 14} dias. Fotos e PDFs ficam protegidos pelo histórico do próprio Drive.</p>
      <p id="bkInfo" style="margin:0 0 12px">${A.backup ? `Último backup: <b>${esc(A.backup.quando)}</b> — ${A.backup.feitos} de ${A.backup.total} planilhas${(A.backup.erros || []).length ? ' <b style="color:var(--err)">(com falhas)</b>' : ''}.` : 'Ainda não rodou: ele roda sozinho de madrugada, ou use o botão abaixo.'}</p>
      <div class="acoes"><button class="btn" id="bkAgora" type="button">${ic('refresh')} Fazer backup agora</button>${A.backup && A.backup.pasta_url ? `<a class="btn sec" href="${esc(A.backup.pasta_url)}" target="_blank" rel="noopener">Abrir a pasta Backups</a>` : ''}</div></div>
    <div class="card" id="usoCota"><h3>Uso do servidor (limites do Google)</h3><small class="mute">carregando…</small></div>
    <div class="card"><div class="cab"><h3 style="flex:1;margin:0">Materiais padrão (${A.padrao.length})</h3><button class="btn sec peq" id="novoMat">${ic('plus')} Adicionar</button></div>
      <small>Toda obra nova já nasce com estes materiais.</small>
      <div class="busca" style="margin-top:10px">${ic('search')}<input type="search" id="bm" placeholder="Buscar…"></div><div id="lm"></div></div>
    <div class="card"><div class="cab"><h3 style="flex:1;margin:0">Catálogo de serviços · Execução (${(A.servicos || []).length})</h3><button class="btn sec peq" id="novoSrv">${ic('plus')} Adicionar</button></div>
      <small>Serviços usados nas etapas de todas as obras (a unidade vem daqui). Mesmo nome em todas as obras = produtividade comparável.</small>
      <div class="busca" style="margin-top:10px">${ic('search')}<input type="search" id="bs" placeholder="Buscar serviço ou grupo…"></div><div id="ls"></div></div>
    <div class="card"><h3>Perfis de acesso</h3><small>Modelos usados ao liberar acesso. Mudar um perfil não altera quem já tem acesso.</small><div id="perfis"></div></div>`);
  $('#fc').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, config = {};
    ['MIN_ORCAMENTOS', 'PRAZO_FATURADO_PADRAO', 'REGRAS_ORCAMENTO', 'EMAIL_FINANCEIRO', 'APP_URL', 'EMPRESA', 'FRENTES_PADRAO', 'CHUVA_LIMITE_MM', 'BACKUP_DIAS'].forEach(k => { config[k] = f[k].value; });
    try { toast((await api('admin_config_salvar', { config, unidades: f.unidades.value.split(',').map(s => s.trim()).filter(Boolean) })).msg); if (S.obraId) await recarregarDados(); } catch (x) { toast(x.message, 1); }
  };
  usoCotaHtml();
  $('#bkAgora').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Copiando…';
    try { toast((await api('admin_backup')).msg); } catch (x) { toast(x.message, 1); }
    vConfig();
  };
  const lm = () => {
    const t = norm($('#bm').value);
    $('#lm').innerHTML = A.padrao.filter(m => !t || norm(m.descricao + ' ' + m.categoria).includes(t)).sort((a, b) => a.descricao.localeCompare(b.descricao))
      .map(m => `<div class="arq"><span class="nome">${esc(m.descricao)}<br><small>${esc([m.codigo, m.unidade, m.categoria].filter(Boolean).join(' · '))}</small></span><button class="btn sec peq" data-pm="${esc(m.codigo)}">Editar</button></div>`).join('') || '<p class="vazio">Nenhum material padrão.</p>';
    $$('[data-pm]').forEach(b => { b.onclick = () => mPadrao(A.padrao.find(m => m.codigo === b.dataset.pm)); });
  };
  $('#bm').oninput = lm;
  lm();
  const ls = () => {
    const t = norm($('#bs').value);
    $('#ls').innerHTML = (A.servicos || []).filter(s => !t || norm(s.servico + ' ' + s.grupo).includes(t)).sort((a, b) => (a.grupo + a.servico).localeCompare(b.grupo + b.servico))
      .map(s => `<div class="arq"><span class="nome">${esc(s.servico)}${ativo(s) ? '' : ' <span class="badge b-canc">inativo</span>'}<br><small>${esc([s.codigo, s.grupo, s.unidade].filter(Boolean).join(' · '))}</small></span><button class="btn sec peq" data-sv="${esc(s.codigo)}">Editar</button></div>`).join('') || '<p class="vazio">Nenhum serviço.</p>';
    $$('[data-sv]').forEach(b => { b.onclick = () => mServico(A.servicos.find(s => s.codigo === b.dataset.sv)); });
  };
  $('#bs').oninput = ls;
  ls();
  $('#novoSrv').onclick = () => mServico();
  $('#novoMat').onclick = () => mPadrao();
  $('#perfis').innerHTML = A.perfis.map((p, i) => `<details class="acesso"><summary><b>${esc(p.perfil)}</b> <small>${esc(p.descricao || '')}</small></summary>
    <div class="perms">${Object.entries(A.permissoes).map(([k, t]) => `<label class="ck"><input type="checkbox" value="${k}" ${p.permissoes.includes(k) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
    <button class="btn sec peq" data-pf="${i}" style="margin-top:10px">Salvar perfil</button></details>`).join('');
  $$('[data-pf]').forEach(b => {
    b.onclick = async () => {
      const p = A.perfis[+b.dataset.pf], box = b.closest('details');
      try { toast((await api('admin_perfil_salvar', { perfil: p.perfil, descricao: p.descricao, permissoes: $$('input:checked', box).map(x => x.value) })).msg); } catch (x) { toast(x.message, 1); }
    };
  });
}
function mServico(s) {
  const grupos = [...new Set((S.adm.servicos || []).map(x => x.grupo).filter(Boolean))];
  modal(s ? 'Serviço do catálogo' : 'Novo serviço', `<label>Serviço<input name="servico" required value="${esc(s?.servico || '')}" placeholder="ex: Tubulação PEAD DN 200"></label>
    <div class="g2"><label>Unidade<input name="unidade" required list="dl-un" value="${esc(s?.unidade || '')}" placeholder="m, m², m³, un, kg…"></label>
    <label>Grupo<input name="grupo" list="dl-gr" value="${esc(s?.grupo || '')}" placeholder="ex: Drenagem pluvial"></label></div>
    <datalist id="dl-un">${['m', 'm²', 'm³', 'un', 'kg', 't', 'vb', 'pt'].map(u => `<option value="${u}">`).join('')}</datalist>
    <datalist id="dl-gr">${grupos.map(g => `<option value="${esc(g)}">`).join('')}</datalist>
    ${s ? `<label class="ck"><input type="checkbox" name="ativo" ${ativo(s) ? 'checked' : ''}> Ativo (inativo some da lista ao criar etapas)</label>` : ''}
    <small>Mudar o nome ou a unidade aqui não altera etapas já criadas.</small>`, {
    ok: 'Salvar', onOk: async f => { toast((await api('admin_servico_salvar', { codigo: s?.codigo, servico: f.servico.value, unidade: f.unidade.value, grupo: f.grupo.value, ativo: f.ativo ? f.ativo.checked : true })).msg); vConfig(); }
  });
}
function mPadrao(m) {
  const A = S.adm;
  modal(m ? 'Material padrão' : 'Novo material padrão', `<label>Descrição<input name="descricao" required value="${esc(m?.descricao || '')}"></label>
    <div class="g2"><label>Unidade<select name="unidade"><option value="">—</option>${A.unidades.map(u => `<option ${m && m.unidade === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
    <label>Categoria<input name="categoria" value="${esc(m?.categoria || '')}" placeholder="ex: Elétrica, Hidráulica, Estrutura"></label></div>
    ${m ? '<button type="button" class="btn perigo" id="exc">Remover da lista padrão</button>' : ''}`, {
    ok: 'Salvar', onOk: async f => { toast((await api('admin_padrao_salvar', { codigo: m?.codigo, descricao: f.descricao.value, unidade: f.unidade.value, categoria: f.categoria.value })).msg); vConfig(); }
  });
  if (m) $('#exc').onclick = async () => { if (!confirm('Remover ' + m.descricao + ' da lista padrão? (Obras já criadas não mudam.)')) return; try { toast((await api('admin_padrao_excluir', { codigo: m.codigo })).msg); fecharModal(); vConfig(); } catch (e) { toast(e.message, 1); } };
}

// exec.js (módulo Execução) carrega depois deste arquivo; o app começa quando os dois estiverem prontos
addEventListener('DOMContentLoaded', boot);
