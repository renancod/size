/**
 * Administração: usuários, acessos por obra, obras, perfis, configurações e materiais padrão.
 */
/**
 * Perfis v2: Compras deixa de aprovar e nasce o perfil Aprovador.
 * Roda uma vez (marca PERFIS_V2 em Config) e ajusta também quem já tinha o perfil Compras.
 */
function atualizarPerfis_() {
  const C = central_('Config');
  // v3: módulo Execução → perfis Encarregado e Engenheiro e o Admin com as permissões novas
  if (!C.all().some(r => r.chave === 'PERFIS_V3')) {
    const P = central_('Perfis');
    PERFIS_PADRAO.filter(d => ['Admin', 'Encarregado', 'Engenheiro'].indexOf(d[0]) >= 0).forEach(d => {
      const p = P.all().find(x => norm_(x.perfil) === norm_(d[0]));
      if (!p) P.insert({ perfil: d[0], permissoes: d[1], descricao: d[2] });
      else if (d[0] === 'Admin') { p.permissoes = d[1]; P.update(p); }
    });
    const A = central_('Acessos'), todas = Object.keys(PERMISSOES).join(',');
    A.all().filter(a => a.perfil === 'Admin').forEach(a => { a.permissoes = todas; A.update(a); });
    C.insert({ chave: 'PERFIS_V3', valor: 'Sim', descricao: 'Ajuste automático: módulo Execução (perfis Encarregado e Engenheiro)' });
    if (!C.all().some(r => r.chave === 'CHUVA_LIMITE_MM')) C.insert({ chave: 'CHUVA_LIMITE_MM', valor: 5, descricao: 'Chuva (mm entre 7h e 17h) a partir da qual o diário sugere "Parado por chuva"' });
  }
  if (C.all().some(r => r.chave === 'PERFIS_V2')) return;
  const P = central_('Perfis');
  PERFIS_PADRAO.forEach(d => {
    const p = P.all().find(x => norm_(x.perfil) === norm_(d[0]));
    if (!p) P.insert({ perfil: d[0], permissoes: d[1], descricao: d[2] });
    else if (d[0] === 'Compras') { p.permissoes = d[1]; p.descricao = d[2]; P.update(p); }
  });
  const A = central_('Acessos');
  A.all().filter(a => a.perfil === 'Compras').forEach(a => { a.permissoes = PERFIS_PADRAO.find(d => d[0] === 'Compras')[1]; A.update(a); });
  C.insert({ chave: 'PERFIS_V2', valor: 'Sim', descricao: 'Ajuste automático: Compras sem aprovação + perfil Aprovador' });
}

function adminDados_(q, ctx) {
  atualizarPerfis_();
  atualizarPerfisFvs_();
  atualizarPerfisMed_();
  atualizarPerfisCtr_();
  atualizarPerfisEmp_(); atualizarPerfisSeg_();
  garantirGatilhos_();
  garantirBackup_();
  return {
    backup: backupInfo_(),
    usuarios: central_('Usuarios').all().filter(u => !u.cliente_id).map(pub_),   // os do portal ficam na tela Clientes
    acessos: central_('Acessos').all().map(a => {
      const o = pub_(a);
      o.permissoes = String(a.permissoes || '').split(',').map(s => s.trim()).filter(Boolean);
      return o;
    }),
    obras: central_('Obras').all().map(o => {
      const r = pub_(o);
      r.planilha_url = o.planilha_id ? 'https://docs.google.com/spreadsheets/d/' + o.planilha_id + '/edit' : '';
      r.pasta_url = o.pasta_id ? 'https://drive.google.com/drive/folders/' + o.pasta_id : '';
      return r;
    }),
    perfis: central_('Perfis').all().map(p => ({ perfil: p.perfil, descricao: p.descricao, permissoes: String(p.permissoes || '').split(',').map(s => s.trim()).filter(Boolean) })),
    config: central_('Config').all().map(pub_),
    padrao: central_('MateriaisPadrao').all().map(pub_),
    servicos: garantirCatalogo_().all().map(pub_),
    unidades: central_('Unidades').all().map(r => String(r.unidade).trim()).filter(Boolean),
    permissoes: PERMISSOES,
    central_url: centralSS_().getUrl(),
    frentes_padrao: String(config_().FRENTES_PADRAO || '').split(';').map(s => s.trim()).filter(Boolean)
  };
}

function adminUsuarioSalvar_(q, ctx) {
  const U = central_('Usuarios'), d = q.usuario || {};
  const nome = String(d.nome || '').trim(), login = String(d.login || '').trim().toLowerCase();
  if (!nome || !login) throw new Error('Preencha nome e usuário (login).');
  if (!/^[a-z0-9._@-]{3,}$/.test(login)) throw new Error('Login: só letras minúsculas, números, ponto, hífen ou @ (mín. 3).');
  let u = d.id ? U.all().find(x => String(x.id) === String(d.id)) : null;
  if (u && u.cliente_id) throw new Error('Este usuário é do portal do cliente: altere em Clientes.');
  if (U.all().some(x => x !== u && norm_(x.login) === login)) throw new Error('Já existe um usuário com esse login.');
  const novo = !u;
  if (novo) {
    u = { id: U.proxCodigo('id', 'U', 3), criado_em: new Date(), trocar_senha: 'Sim' };
    definirSenha_(u, q.senha);
  }
  if (String(u.id) === String(ctx.u.id) && (!sim_(d.admin) || !sim_(d.ativo))) throw new Error('Você não pode tirar o seu próprio acesso de administrador.');
  u.nome = nome;
  u.login = login;
  u.email = String(d.email || '').trim();
  u.telefone = String(d.telefone || '').trim();
  u.admin = sim_(d.admin) ? 'Sim' : 'Não';
  u.ativo = sim_(d.ativo) ? 'Sim' : 'Não';
  if (d.orcamentos !== undefined) u.orcamentos = BASE_NIVEIS.indexOf(d.orcamentos) >= 0 ? d.orcamentos : '';
  if (d.topografia !== undefined) u.topografia = TOPO_NIVEIS.indexOf(d.topografia) >= 0 ? d.topografia : '';
  if (d.empreiteiros !== undefined) u.empreiteiros = EMP_NIVEIS.indexOf(d.empreiteiros) >= 0 ? d.empreiteiros : '';
  // acesso só para obra que existe (confere antes de gravar qualquer coisa)
  const obras = q.acessos ? central_('Obras').all() : [];
  if (q.acessos) [].concat(q.acessos).filter(a => a && a.obra_id).forEach(a => {
    if (!obras.some(x => String(x.id) === String(a.obra_id))) throw new Error('Obra não encontrada (' + a.obra_id + '). Atualize a tela e tente de novo.');
  });
  if (novo) U.insert(u); else U.update(u);

  if (q.acessos) {
    const A = central_('Acessos');
    A.removeWhere(a => String(a.usuario_id) === String(u.id));
    // só permissões conhecidas (hasOwnProperty: '__proto__', 'toString'... não contam)
    A.insertMany([].concat(q.acessos).filter(a => a && a.obra_id)
      .map(a => ({ a: a, perms: [].concat(a.permissoes || []).filter(permValida_) })).filter(x => x.perms.length).map(x => {
        const a = x.a, o = obras.find(y => String(y.id) === String(a.obra_id));
        return {
          usuario_id: u.id, usuario: u.nome, obra_id: a.obra_id, obra: o.nome, perfil: a.perfil || 'Personalizado',
          permissoes: x.perms.join(',')
        };
      }));
  }
  log_(ctx, novo ? 'usuario_criar' : 'usuario_editar', u.login);
  return { msg: (novo ? 'Usuário criado: ' : 'Usuário salvo: ') + u.login + '.', id: u.id };
}

function adminSenha_(q, ctx) {
  const U = central_('Usuarios'), u = U.all().find(x => String(x.id) === String(q.usuario_id));
  if (!u) throw new Error('Usuário não encontrado.');
  definirSenha_(u, q.senha);
  u.trocar_senha = 'Sim';
  U.update(u);
  log_(ctx, 'usuario_senha', u.login);
  return { msg: 'Senha provisória definida. ' + u.nome + ' vai trocar no próximo acesso.' };
}

function adminObraCriar_(q, ctx) {
  const frentes = Array.isArray(q.frentes) ? q.frentes.map(s => String(s || '').trim()).filter((s, i, l) => s && l.findIndex(x => norm_(x) === norm_(s)) === i) : null;
  obraLocal_({}, q);                   // localização inválida: erro antes de criar planilha e pasta
  const o = criarObra_(q.nome, q.sigla, q.endereco, frentes);
  if (q.email_financeiro) o.email_financeiro = String(q.email_financeiro).trim();
  o.quem_paga = norm_(q.quem_paga) === 'cliente' ? 'Cliente' : 'Size';
  obraLocal_(o, q);
  central_('Obras').update(o);
  // contrato assinado com o cliente (opcional aqui): sem ele a obra fica aguardando contrato e o diário de obra não abre
  const temCt = q.contrato && q.contrato.b64;
  if (temCt) {
    const octx = { u: ctx.u, admin: true, obra: o, perms: Object.keys(PERMISSOES), ss: SpreadsheetApp.openById(o.planilha_id) };
    const c = { tipo: 'Contrato', numero: String(q.contrato_numero || '').trim().slice(0, 60) || 'Contrato principal', data: hojeYmd_(), descricao: 'Contrato principal · ' + o.nome, valor: num_(q.contrato_valor), dias_uteis: 0, cliente: 'Sim' };
    ccGuardarArquivo_(octx, c, q.contrato);
    ccCriar_(octx, c);
  }
  log_(ctx, 'obra_criar', o.nome);
  const n = frentes ? frentes.length : 0;
  return { msg: 'Obra ' + o.nome + ' criada com a planilha e a pasta no Drive' + (n ? ' e ' + n + (n === 1 ? ' frente geral' : ' frentes gerais') : '') + '.' +
    (temCt ? ' Contrato assinado anexado.' : ' Falta anexar o contrato assinado com o cliente para liberar o diário de obra.'), id: o.id };
}

function adminObraSalvar_(q, ctx) {
  const O = central_('Obras'), o = O.all().find(x => String(x.id) === String(q.id));
  if (!o) throw new Error('Obra não encontrada.');
  const nome = String(q.nome || '').trim();
  if (!nome) throw new Error('Informe o nome da obra.');
  o.nome = nome;
  o.endereco = String(q.endereco || '').trim();
  o.email_financeiro = String(q.email_financeiro || '').trim();
  if (q.quem_paga !== undefined) o.quem_paga = norm_(q.quem_paga) === 'cliente' ? 'Cliente' : 'Size';
  obraLocal_(o, q);
  if (q.feriados !== undefined) o.feriados = String(q.feriados || '').trim();
  o.ativa = sim_(q.ativa) ? 'Sim' : 'Não';
  O.update(o);
  return { msg: 'Obra salva.' };
}

/* localização da obra (escolhida no mapa ou pelo GPS): mapa do Início e clima do diário */
function obraLocal_(o, q) {
  if (q.lat === undefined) return;
  const lat = String(q.lat == null ? '' : q.lat).trim().replace(',', '.'), lng = String(q.lng == null ? '' : q.lng).trim().replace(',', '.');
  if ((lat || lng) && !(Math.abs(num_(lat)) <= 90 && Math.abs(num_(lng)) <= 180 && num_(lat) && num_(lng))) throw new Error('Latitude/longitude inválidas (ex: -27.59, -48.55).');
  o.lat = lat ? Math.round(num_(lat) * 1e6) / 1e6 : ''; o.lng = lng ? Math.round(num_(lng) * 1e6) / 1e6 : '';
}

/* exclui a obra do sistema: sai da lista de obras e dos acessos; a pasta (com a planilha, fotos e documentos)
 * vai para "Compras Size / Obras excluídas" no Drive — nada é apagado, dá para recuperar copiando de volta */
function adminObraExcluir_(q, ctx) {
  const O = central_('Obras'), o = O.all().find(x => String(x.id) === String(q.id));
  if (!o) throw new Error('Obra não encontrada.');
  if (String(q.confirmar || '').trim().toUpperCase() !== String(o.sigla).toUpperCase()) throw new Error('Para confirmar, digite a sigla da obra (' + o.sigla + ').');
  let pasta = '';
  try {
    const f = DriveApp.getFolderById(o.pasta_id);
    f.setName(o.sigla + ' · ' + o.nome + ' (excluída em ' + hoje_() + ')');
    f.moveTo(subpasta_(raizPasta_(), 'Obras excluídas'));
    pasta = f.getUrl();
  } catch (e) { /* pasta já não existia: segue tirando a obra do sistema */ }
  central_('Acessos').removeWhere(a => String(a.obra_id) === String(o.id));
  O.removeWhere(x => String(x.id) === String(o.id));
  const P = central_('Propostas');
  P.all().filter(p => String(p.obra_id) === String(o.id)).forEach(p => { p.obra_id = ''; propHist_(p, ctx, 'Obra excluída', o.id + ' · ' + o.nome); P.update(p); });
  try { CacheService.getScriptCache().remove('emp|' + o.id); } catch (e) { /* sem cache */ }
  log_(ctx, 'obra_excluir', o.id + ' ' + o.nome);
  return { msg: 'Obra ' + o.nome + ' excluída. A pasta com a planilha e os arquivos foi para "Obras excluídas" no Drive.', pasta: pasta };
}

function adminConfigSalvar_(q, ctx) {
  const C = central_('Config'), dados = q.config || {};
  Object.keys(dados).forEach(k => {
    const r = C.all().find(x => String(x.chave) === k);
    if (r) { r.valor = dados[k]; C.update(r); } else C.insert({ chave: k, valor: dados[k], descricao: '' });
  });
  if (q.unidades) {
    const T = central_('Unidades');
    T.removeWhere(() => true);
    T.insertMany([].concat(q.unidades).map(s => String(s).trim()).filter(Boolean).map(u => ({ unidade: u })));
  }
  log_(ctx, 'config', JSON.stringify(dados).slice(0, 300));
  return { msg: 'Configurações salvas.' };
}

/* permissão conhecida de verdade (não aceita nomes herdados do objeto, como '__proto__' ou 'toString') */
function permValida_(p) { return Object.prototype.hasOwnProperty.call(PERMISSOES, String(p)); }

function adminPerfilSalvar_(q, ctx) {
  const P = central_('Perfis'), nome = String(q.perfil || '').trim();
  if (!nome) throw new Error('Informe o nome do perfil.');
  let p = P.all().find(x => norm_(x.perfil) === norm_(nome));
  const novo = !p;
  if (novo) p = { perfil: nome };
  p.permissoes = [].concat(q.permissoes || []).filter(permValida_).join(',');
  p.descricao = String(q.descricao || p.descricao || '').trim();
  if (novo) P.insert(p); else P.update(p);
  return { msg: 'Perfil ' + nome + ' salvo. (Usuários já cadastrados mantêm as permissões atuais.)' };
}

function adminPadraoSalvar_(q, ctx) {
  const T = central_('MateriaisPadrao'), desc = String(q.descricao || '').trim();
  if (!desc) throw new Error('Informe a descrição do material.');
  let m = q.codigo ? T.all().find(x => String(x.codigo) === String(q.codigo)) : null;
  if (T.all().some(x => x !== m && norm_(x.descricao) === norm_(desc))) throw new Error('Material padrão já cadastrado.');
  const novo = !m;
  if (novo) m = { codigo: T.proxCodigo('codigo', 'M', 4) };
  m.descricao = desc;
  m.unidade = String(q.unidade || '').trim();
  m.categoria = String(q.categoria || '').trim();
  if (novo) T.insert(m); else T.update(m);
  return { msg: 'Material padrão salvo (' + m.codigo + '). Vale para as próximas obras criadas.' };
}

function adminPadraoExcluir_(q, ctx) {
  const n = central_('MateriaisPadrao').removeWhere(x => String(x.codigo) === String(q.codigo));
  if (!n) throw new Error('Material não encontrado.');
  return { msg: 'Material removido da lista padrão.' };
}
