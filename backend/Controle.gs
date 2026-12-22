/**
 * CONTROLE DA OBRA · só quantidades (nenhum valor em R$).
 * Feito para a obra que entra no sistema já em andamento: sobe o total de cada serviço (Orçamento da obra), marca o que já está
 * feito e deixa em aberto o que falta ou o que precisa refazer.
 *
 * Regras combinadas:
 *  - cada serviço pode ser dividido em trechos (ex: PV 04 → PV 05); sem divisão, é marcado inteiro;
 *  - feito = total − em aberto − refazer. O que está para refazer SAI do feito e só volta quando alguém marca como corrigido;
 *  - "feito antes do app" (feito_ini) não vira diário, FVS nem medição e não entra no que falta contratar;
 *  - refazer sem custo (por conta de quem executou) não entra no que falta contratar; "contratar" entra;
 *  - o contratado e o medido vêm dos contratos e medições ligados ao serviço (cada medição desconta do saldo do contrato).
 */
const CTL_EPS_ = 0.0001;
const ctlHist_ = t => { try { return JSON.parse(t.historico_json || '[]'); } catch (e) { return []; } };
function ctlAnota_(t, ctx, txt) {
  t.historico_json = JSON.stringify(ctlHist_(t).concat([{ em: agora_(), por: ctx.u.nome, txt: txt }]).slice(-30));
  t.atualizado_em = new Date(); t.atualizado_por = ctx.u.nome;
}
function ctlTrechos_(ctx) { return obraTab_(ctx, 'Controle').all().filter(orcAtivo_); }
/* quantidade do trecho; o serviço marcado inteiro acompanha o total do orçamento */
const ctlQtd_ = (t, item) => sim_(t.inteiro) ? num_(item.qtd) : num_(t.qtd);
const ctlFeito_ = t => num_(t.feito_ini) + num_(t.feito_app);

/* o que cada serviço controlado já não precisa contratar (feito antes do app + refazer por conta de quem executou) */
function ctlForaContrato_(ctx) {
  const r = {};
  ctlTrechos_(ctx).forEach(t => { r[t.orc_item] = (r[t.orc_item] || 0) + num_(t.feito_ini) + (t.custo === 'contratar' ? 0 : num_(t.refazer)); });
  return r;
}

function ctlDados_(q, ctx) {
  const calc = calcExec_(ctx), O = orcCalc_(ctx, calc), met = ctrMetricas_(ctx, calc), medido = {}, porItem = {};
  const vig = {};
  obraTab_(ctx, 'Contratos').all().forEach(c => { if (ORC_CTR_CONTA_.indexOf(c.status) >= 0) vig[c.id] = 1; });
  ctrAtivos_(ctx).forEach(ci => { if (ci.orc_item && vig[ci.contrato] && met[ci.id]) medido[ci.orc_item] = (medido[ci.orc_item] || 0) + met[ci.id].medido; });
  ctlTrechos_(ctx).forEach(t => { (porItem[t.orc_item] = porItem[t.orc_item] || []).push(t); });
  const frentes = O.frentes.filter(f => f.itens.length).map(f => ({
    codigo: f.codigo, nome: f.nome,
    itens: f.itens.map(i => {
      const L = (porItem[i.id] || []).sort((a, b) => num_(a.ordem) - num_(b.ordem)), dividido = L.some(t => !sim_(t.inteiro));
      const trechos = L.map(t => {
        const qt = ctlQtd_(t, i), feito = r2_(ctlFeito_(t)), ref = r2_(num_(t.refazer));
        return { id: t.id, nome: sim_(t.inteiro) ? 'Serviço inteiro' : t.nome, obs: t.obs || '', inteiro: sim_(t.inteiro), qtd: r2_(qt), feito: feito, antes: r2_(num_(t.feito_ini)), refazer: ref,
          aberto: r2_(Math.max(0, qt - feito - ref)), motivo: ref > 0 ? t.motivo || '' : '', custo: ref > 0 ? t.custo || 'sem' : '', foto: ref > 0 && !!t.foto_id,
          refazer_em: ref > 0 ? ymd_(t.refazer_em) : '', refazer_por: ref > 0 ? t.refazer_por || '' : '', historico: ctlHist_(t).reverse() };
      });
      const s = k => r2_(trechos.reduce((x, t) => x + t[k], 0)), somaT = s('qtd');
      const feito = L.length ? s('feito') : r2_(Math.min(i.executado, i.qtd)), ref = s('refazer'), med = r2_(medido[i.id] || 0);
      return {
        id: i.id, frente: f.codigo, frente_nome: f.nome, codigo: i.codigo, grupo: i.grupo, servico: i.servico, unidade: i.unidade, qtd: i.qtd,
        feito: feito, refazer: ref, aberto: r2_(Math.max(0, i.qtd - feito - ref)), pct: i.qtd ? r2_(Math.min(100, feito / i.qtd * 100)) : 0,
        controlado: L.length > 0, dividido: dividido, sem_trecho: dividido ? r2_(i.qtd - somaT) : 0, acima: feito + ref > i.qtd + CTL_EPS_,
        diario: i.executado, contratado: i.contratado, medido: med, saldo_contrato: r2_(i.contratado - med), a_contratar: r2_(Math.max(0, i.a_contratar)),
        contratos: i.contratos.map(c => ({ rotulo: c.rotulo, empreiteiro: c.empreiteiro, qtd: c.qtd })), trechos: trechos
      };
    })
  }));
  const its = frentes.reduce((l, f) => l.concat(f.itens), []);
  return {
    obra: { nome: ctx.obra.nome, sigla: ctx.obra.sigla }, frentes: frentes, marca: pode_(ctx, 'orc_gerir') || pode_(ctx, 'exec_planejar'), gere: pode_(ctx, 'orc_gerir'),
    resumo: { servicos: its.length, concluidos: its.filter(i => i.qtd > 0 && i.aberto <= CTL_EPS_ && i.refazer <= CTL_EPS_).length, abertos: its.filter(i => i.aberto > CTL_EPS_).length,
      refazer: its.reduce((n, i) => n + i.trechos.filter(t => t.refazer > 0).length, 0) }
  };
}

function ctlNovo_(ctx, item, ordem, d) {
  return Object.assign({ id: 'CT-' + Utilities.getUuid().slice(0, 8), orc_item: item.id, ordem: ordem, qtd: '', feito_ini: 0, feito_app: 0, refazer: 0, ativo: 'Sim', criado_em: new Date(), criado_por: ctx.u.nome }, d);
}
/* divide o serviço em trechos (lista colada do Excel ou digitada): nome e quantidade */
function ctlTrechosSalvar_(q, ctx) {
  const item = orcItemAchar_(ctx, q.orc_item), T = obraTab_(ctx, 'Controle'), atuais = ctlTrechos_(ctx).filter(t => String(t.orc_item) === String(item.id));
  const inteiro = atuais.find(t => sim_(t.inteiro));
  if (inteiro && ctlFeito_(inteiro) + num_(inteiro.refazer) > 0) throw new Error('Este serviço já foi marcado inteiro. Volte para "em aberto" antes de dividir em trechos.');
  const usados = {};
  let soma = 0, ordem = 0;
  atuais.filter(t => t !== inteiro).forEach(t => { usados[norm_(t.nome)] = 1; soma += num_(t.qtd); ordem = Math.max(ordem, num_(t.ordem)); });
  const novos = [].concat(q.trechos || []).filter(x => x && (String(x.nome || '').trim() || x.qtd)).map(x => {
    const nome = String(x.nome || '').trim().slice(0, 120), qtd = orcNum_(x.qtd);
    if (!nome) throw new Error('Informe o nome de cada trecho.');
    if (!(qtd > 0)) throw new Error('Informe a quantidade do trecho ' + nome + '.');
    if (usados[norm_(nome)]) throw new Error('O trecho ' + nome + ' está repetido.');
    usados[norm_(nome)] = 1; soma += qtd;
    return ctlNovo_(ctx, item, ++ordem, { nome: nome, qtd: qtd, obs: String(x.obs || '').trim().slice(0, 200) });
  });
  if (!novos.length) throw new Error('Nenhum trecho para incluir.');
  if (novos.length > 1000) throw new Error('No máximo 1.000 trechos por vez.');
  if (soma > num_(item.qtd) + 0.01) throw new Error('Os trechos somam ' + nfmt_(soma) + ' ' + item.unidade + ' e o total do serviço é ' + nfmt_(num_(item.qtd)) + '. Corrija o total no orçamento ou os trechos.');
  if (inteiro) { inteiro.ativo = 'Não'; T.update(inteiro); }
  T.insertMany(novos);
  const falta = r2_(num_(item.qtd) - soma);
  log_(ctx, 'controle_trechos', item.servico + ' · ' + novos.length);
  return { msg: plural_(novos.length, 'trecho incluído', 'trechos incluídos') + '.' + (falta > 0.01 ? ' Faltam ' + nfmt_(falta) + ' ' + item.unidade + ' para fechar o total.' : '') };
}
function ctlTrechoRemover_(q, ctx) {
  const T = obraTab_(ctx, 'Controle'), t = ctlTrechos_(ctx).find(x => String(x.id) === String(q.id));
  if (!t) throw new Error('Trecho não encontrado (atualize a tela).');
  if (ctlFeito_(t) + num_(t.refazer) > 0) throw new Error('Este trecho já foi marcado. Volte para "em aberto" antes de remover.');
  t.ativo = 'Não'; ctlAnota_(t, ctx, 'Removido'); T.update(t);
  log_(ctx, 'controle_trecho_remover', t.nome);
  return { msg: 'Trecho removido.' };
}

function ctlPasta_(ctx) {
  const p = pastaObra_(ctx), it = p.getFoldersByName('Controle da obra');
  return it.hasNext() ? it.next() : p.createFolder('Controle da obra');
}
/* situacao: feito | aberto | refazer | corrigido. Vários trechos de uma vez (ids) ou o serviço todo (todos) */
function ctlMarcar_(q, ctx) {
  const sit = String(q.situacao || '');
  if (['feito', 'aberto', 'refazer', 'corrigido'].indexOf(sit) < 0) throw new Error('Situação inválida.');
  const item = orcItemAchar_(ctx, q.orc_item), T = obraTab_(ctx, 'Controle'), un = ' ' + item.unidade;
  const doItem = ctlTrechos_(ctx).filter(t => String(t.orc_item) === String(item.id));
  const ids = [].concat(q.ids || []).map(String);
  let novo = null;
  if (!doItem.length && !ids.length) {                                           // serviço sem divisão: controla inteiro, partindo do que os diários já lançaram
    const oi = orcCalc_(ctx).frentes.reduce((l, f) => l.concat(f.itens), []).find(i => i.id === item.id);
    novo = ctlNovo_(ctx, item, 1, { nome: 'Serviço inteiro', inteiro: 'Sim', feito_app: r2_(Math.min(num_(item.qtd), oi ? oi.executado : 0)) });
    doItem.push(novo);
  }
  const L = q.todos === true || novo ? doItem : doItem.filter(t => ids.indexOf(String(t.id)) >= 0);
  if (!L.length || (!q.todos && !novo && L.length !== ids.length)) throw new Error('Escolha o trecho (atualize a tela).');
  const temQtd = q.qtd !== undefined && q.qtd !== null && String(q.qtd).trim() !== '';
  if (temQtd && L.length > 1) throw new Error('A quantidade parcial vale para um trecho por vez.');
  const qtd = temQtd ? orcNum_(q.qtd) : null, motivo = String(q.motivo || '').trim().slice(0, 500);
  if (temQtd && !(qtd > 0)) throw new Error('Informe uma quantidade maior que zero.');
  if (sit === 'refazer' && !motivo) throw new Error('Diga o que precisa refazer (ex: caimento invertido).');

  // calcula tudo antes de gravar: um erro no meio não deixa metade marcada
  const plano = [];
  L.forEach(t => {
    const total = ctlQtd_(t, item), m = { ini: num_(t.feito_ini), app: num_(t.feito_app), ref: num_(t.refazer) }, nome = t.nome;
    if (sit === 'feito') {
      const teto = total - m.ref, alvo = temQtd ? qtd : teto;
      if (alvo > teto + CTL_EPS_) throw new Error(nome + ': cabe no máximo ' + nfmt_(r2_(teto)) + un + ' como feito' + (m.ref ? ' (o resto está para refazer)' : '') + '.');
      const dif = alvo - m.ini - m.app;
      if (Math.abs(dif) <= CTL_EPS_) return;
      if (dif > 0) { if (q.antes === false) m.app += dif; else m.ini += dif; }
      else { const a = Math.min(m.app, -dif); m.app -= a; m.ini -= -dif - a; }
      m.txt = 'Feito: ' + nfmt_(r2_(alvo)) + un + (dif > 0 && q.antes !== false ? ' (antes do app)' : '');
    } else if (sit === 'aberto') {
      if (m.ini + m.app + m.ref <= CTL_EPS_) return;
      m.ini = m.app = m.ref = 0; m.txt = 'Voltou para em aberto';
    } else if (sit === 'refazer') {
      const alvo = temQtd ? qtd : total;
      if (alvo > total + CTL_EPS_) throw new Error(nome + ' tem ' + nfmt_(total) + un + ': não dá para refazer mais que isso.');
      if (alvo < m.ref - CTL_EPS_) throw new Error(nome + ' já tem ' + nfmt_(m.ref) + un + ' para refazer. Para diminuir, marque como corrigido.');
      const sai = Math.min(alvo - m.ref, m.ini + m.app);              // o refazer sai do que foi feito; só o que passar disso sai do em aberto
      const a = Math.min(m.app, sai); m.app -= a; m.ini -= sai - a; m.ref = alvo;
      m.txt = 'Refazer ' + nfmt_(alvo) + un + ': ' + motivo;
    } else {
      if (m.ref <= CTL_EPS_) { if (L.length > 1) return; throw new Error(nome + ' não tem nada para refazer.'); }
      const v = temQtd ? qtd : m.ref;
      if (v > m.ref + CTL_EPS_) throw new Error(nome + ' tem ' + nfmt_(m.ref) + un + ' para refazer.');
      m.ref -= v; if (t.custo === 'contratar') m.app += v; else m.ini += v;
      m.txt = 'Corrigido: ' + nfmt_(v) + un + (motivo ? ' · ' + motivo : '');
    }
    plano.push({ t: t, m: m });
  });
  if (!plano.length) return { msg: 'Nada mudou.', n: 0 };
  const foto = sit === 'refazer' && q.foto && q.foto.b64 ? cliArquivoSalvar_({ b64: q.foto.b64, mime: 'image/jpeg', nome: 'foto.jpg' }, ctlPasta_(ctx), 'Refazer ' + item.servico.slice(0, 60)).id : '';
  plano.forEach(({ t, m }) => {
    t.feito_ini = r2_(Math.max(0, m.ini)); t.feito_app = r2_(Math.max(0, m.app)); t.refazer = r2_(Math.max(0, m.ref));
    if (sit === 'refazer') { t.motivo = motivo; t.custo = q.custo === 'contratar' ? 'contratar' : 'sem'; t.refazer_em = new Date(); t.refazer_por = ctx.u.nome; if (foto) t.foto_id = foto; }
    else if (!t.refazer) { t.motivo = ''; t.custo = ''; t.foto_id = ''; }
    ctlAnota_(t, ctx, m.txt);
  });
  if (novo) T.insert(novo);
  else if (plano.length > 3) T.substituir(T.all());                 // vários de uma vez: uma gravação só
  else plano.forEach(p => T.update(p.t));
  log_(ctx, 'controle_' + sit, item.servico + ' · ' + plano.length + (motivo ? ' · ' + motivo.slice(0, 80) : ''));
  const R = { feito: ['marcado como feito', 'marcados como feitos'], aberto: ['voltou para em aberto', 'voltaram para em aberto'], refazer: ['marcado para refazer', 'marcados para refazer'], corrigido: ['corrigido', 'corrigidos'] }[sit];
  return { msg: (plano.length === 1 ? plano[0].t.nome + ' ' + R[0] : plano.length + ' trechos ' + R[1]) + '.', n: plano.length };
}
function ctlFoto_(q, ctx) {
  const t = ctlTrechos_(ctx).find(x => String(x.id) === String(q.id));
  if (!t || !t.foto_id) throw new Error('Foto não encontrada.');
  return { nome: 'Refazer - ' + t.nome + '.jpg', mime: 'image/jpeg', b64: Utilities.base64Encode(DriveApp.getFileById(t.foto_id).getBlob().getBytes()) };
}
