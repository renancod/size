/**
 * COMPRAS · Size Engenharia — API (Google Apps Script, projeto independente).
 *
 * Estrutura:
 *  - Planilha central "Size · Cadastros": usuários, acessos, obras, perfis, materiais padrão, configurações.
 *  - Uma planilha por obra: pedidos, itens, orçamentos, fornecedores, materiais, frentes, recebimentos, estoque.
 *
 * Implantar > Nova implantação > App da Web: executar como "Eu", acesso "Qualquer pessoa".
 * Antes da primeira implantação rode setup() no editor (veja Setup.gs).
 */
const SESSAO_DIAS = 14;
const LOGIN_MAX_FALHAS = 5, LOGIN_BLOQUEIO_MIN = 15;

function doGet() {
  return ContentService.createTextOutput('Compras Size API ok');
}

function doPost(e) {
  let out;
  Object.assign(TEMPO_, { ini: Date.now(), auth: 0, abas: 0, linhas: 0, cache: '', gravou: 0 });
  try {
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    try { migrar_(); } catch (x) { /* lançamento único nunca derruba a chamada */ }
    out = { ok: true, dados: rota_(q) };
    usoReq_(q.acao);   // Uso.gs: chamadas do dia (Configurações / Velocidade)
  } catch (err) {
    out = { ok: false, erro: err && err.message ? err.message : String(err) };
  }
  // tempos para o diagnóstico de lentidão do app: total no servidor, login/acesso, abas lidas
  out.t = { ms: Date.now() - TEMPO_.ini, auth: TEMPO_.auth, abas: TEMPO_.abas, linhas: TEMPO_.linhas, cache: TEMPO_.cache };
  // gravou algo: o app joga fora as telas guardadas no aparelho (apiAgora) para não mostrar a versão antiga
  if (TEMPO_.gravou) out.w = 1;
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
const TEMPO_ = { ini: 0, auth: 0, abas: 0, linhas: 0, cache: '', gravou: 0 };

/* ---------- rotas ----------
 * pub: sem login · admin: só administradores · obra: precisa de q.obra · perm: permissão (ou lista: basta uma)
 * base: nível mínimo no módulo Orçamentos (Ver | Gerir), que não depende de obra
 * lock: ação que grava (serializada com LockService)
 */
const ROTAS = {
  login: { pub: true, fn: login_ },
  senha_esqueci: { pub: true, fn: senhaEsqueci_ },
  senha_redefinir: { pub: true, lock: true, fn: senhaRedefinir_ },
  forn_dados: { pub: true, fn: fornRota_ },
  forn_orcamento: { pub: true, fn: fornRota_ },
  forn_entrega: { pub: true, fn: fornRota_ },
  forn_nf: { pub: true, fn: fornRota_ },
  forn_ciente: { pub: true, fn: fornRota_ },
  forn_arquivo: { pub: true, fn: fornRota_ },
  forn_link: { obra: true, perm: ['compras_cotar', 'compras_liberar', 'financeiro'], fn: fornLink_ },
  // empreiteiro pelo link (proposta) e assinatura eletrônica de quem é de fora (sem login)
  emp_prop_dados: { pub: true, fn: empPropRota_ },
  emp_prop_enviar: { pub: true, fn: empPropRota_ },
  emp_prop_recusar: { pub: true, fn: empPropRota_ },
  ass_ext_dados: { pub: true, fn: assExtRota_ },
  ass_ext_pdf: { pub: true, fn: assExtRota_ },
  ass_ext_assinar: { pub: true, fn: assExtRota_ },
  ass_ext_recusar: { pub: true, fn: assExtRota_ },
  ass_verificar: { pub: true, fn: assExtRota_ },
  sessao: { fn: (q, ctx) => sessaoDe_(ctx.u) },
  trocarSenha: { lock: true, fn: trocarSenha_ },
  // sair: o token deste aparelho deixa de valer (o cache do Google guarda até 6 h; depois disso vale a versão da senha/expiração)
  sair: { fn: (q, ctx) => { CacheService.getScriptCache().put('rv|' + String(q.token).split('.')[1].slice(0, 60), '1', 21600); return { msg: 'Até logo.' }; } },
  notificacoes: { fn: notificacoes_ },
  notif_dispensar: { lock: true, fn: notifDispensar_ },
  push_registrar: { lock: true, fn: pushRegistrar_ },
  push_remover: { lock: true, fn: pushRemover_ },
  push_teste: { fn: pushTeste_ },

  obra_dados: { obra: true, fn: obraDados_ },
  pedidos_listar: { obra: true, fn: pedidosListar_ },
  pedido_detalhe: { obra: true, fn: pedidoDetalhe_ },
  pedido_criar: { obra: true, perm: 'pedido_abrir', lock: true, fn: pedidoCriar_ },
  pedido_cotar: { obra: true, perm: 'compras_cotar', lock: true, fn: pedidoCotar_ },
  orcamento_salvar: { obra: true, perm: 'compras_cotar', lock: true, fn: orcamentoSalvar_ },
  orcamento_excluir: { obra: true, perm: 'compras_cotar', lock: true, fn: orcamentoExcluir_ },
  pedido_definir: { obra: true, perm: 'compras_definir', lock: true, fn: pedidoDefinir_ },
  pedido_aprovar: { obra: true, perm: 'compras_aprovar', lock: true, fn: pedidoAprovar_ },
  pedido_devolver: { obra: true, perm: 'compras_aprovar', lock: true, fn: pedidoDevolver_ },
  pedido_pagar: { obra: true, perm: 'financeiro', lock: true, fn: pedidoPagar_ },
  pedido_liberar: { obra: true, perm: 'compras_liberar', lock: true, fn: pedidoLiberar_ },
  pedido_receber: { obra: true, perm: 'pedido_receber', lock: true, fn: pedidoReceber_ },
  pedido_nf: { obra: true, perm: ['financeiro', 'pedido_receber', 'compras_cotar'], lock: true, fn: pedidoNF_ },
  pedido_nf_ok: { obra: true, perm: ['compras_cotar', 'compras_definir', 'compras_aprovar', 'financeiro'], lock: true, fn: pedidoNFOk_ },
  pedido_cancelar: { obra: true, perm: 'compras_cancelar', lock: true, fn: pedidoCancelar_ },
  pedido_autorizar: { obra: true, perm: 'compras_aprovar', lock: true, fn: pedidoAutorizar_ },
  pedido_enviar_cliente: { obra: true, perm: 'compras_definir', lock: true, fn: pedidoEnviarCliente_ },
  pedido_recolher: { obra: true, perm: 'compras_definir', lock: true, fn: pedidoRecolher_ },
  arquivo_anexar: { obra: true, lock: true, fn: arquivoAnexar_ },
  arquivo_ver: { obra: true, fn: arquivoVer_ },
  capturar_emails: { obra: true, perm: 'compras_cotar', fn: () => capturarEmails() },

  estoque_saldo: { obra: true, perm: ['estoque_ver', 'estoque_movimentar', 'pedido_receber'], fn: estoqueSaldo_ },
  estoque_extrato: { obra: true, perm: ['estoque_ver', 'estoque_movimentar', 'pedido_receber'], fn: estoqueExtrato_ },
  estoque_movimentar: { obra: true, perm: 'estoque_movimentar', lock: true, fn: estoqueMovimentar_ },

  cad_salvar: { obra: true, lock: true, fn: cadSalvar_ },

  exec_dados: { obra: true, perm: ['exec_ver', 'exec_lancar', 'exec_planejar'], fn: execDados_ },
  exec_etapa: { obra: true, perm: ['exec_ver', 'exec_lancar', 'exec_planejar'], fn: execEtapa_ },
  exec_diario: { obra: true, perm: ['exec_ver', 'exec_lancar', 'exec_planejar'], fn: execDiario_ },
  exec_clima_salvar: { obra: true, perm: ['exec_lancar', 'exec_planejar'], lock: true, fn: execClimaSalvar_ },
  exec_rdo: { obra: true, perm: ['exec_ver', 'exec_lancar', 'exec_planejar'], fn: execRdo_ },
  exec_foto_ver: { obra: true, perm: ['exec_ver', 'exec_lancar', 'exec_planejar'], fn: execFotoVer_ },
  exec_diario_salvar: { obra: true, perm: ['exec_lancar', 'exec_planejar'], lock: true, fn: execDiarioSalvar_ },
  exec_foto: { obra: true, perm: ['exec_lancar', 'exec_planejar'], lock: true, fn: execFoto_ },
  exec_equipe_salvar: { obra: true, perm: ['exec_lancar', 'exec_planejar'], lock: true, fn: execEquipeSalvar_ },
  exec_aviso_ciente: { obra: true, perm: ['exec_ver', 'exec_lancar', 'exec_planejar'], lock: true, fn: execAvisoCiente_ },
  exec_etapa_salvar: { obra: true, perm: 'exec_planejar', lock: true, fn: execEtapaSalvar_ },
  exec_item_alterar: { obra: true, perm: 'exec_planejar', lock: true, fn: execItemAlterar_ },
  exec_aviso_salvar: { obra: true, perm: 'exec_planejar', lock: true, fn: execAvisoSalvar_ },
  exec_revisar: { obra: true, perm: 'exec_planejar', lock: true, fn: execRevisar_ },
  exec_relatorio: { obra: true, perm: 'exec_planejar', fn: execRelatorio_ },
  fvs_modelos: { obra: true, perm: ['fvs_ver', 'fvs_preencher', 'fvs_aprovar', 'exec_planejar'], fn: fvsModelos_ },
  fvs_modelo_salvar: { obra: true, perm: 'fvs_aprovar', lock: true, fn: fvsModeloSalvar_ },
  fvs_listar: { obra: true, perm: ['fvs_ver', 'fvs_preencher', 'fvs_aprovar'], fn: fvsListar_ },
  fvs_detalhe: { obra: true, perm: ['fvs_ver', 'fvs_preencher', 'fvs_aprovar'], fn: fvsDetalhe_ },
  fvs_criar: { obra: true, perm: ['fvs_preencher', 'exec_planejar'], lock: true, fn: fvsCriar_ },
  fvs_salvar: { obra: true, perm: 'fvs_preencher', lock: true, fn: fvsSalvar_ },
  fvs_nova_vistoria: { obra: true, perm: 'fvs_preencher', lock: true, fn: fvsNovaVistoria_ },
  fvs_anexo: { obra: true, perm: 'fvs_preencher', lock: true, fn: fvsAnexo_ },
  fvs_anexo_remover: { obra: true, perm: 'fvs_preencher', lock: true, fn: fvsAnexoRemover_ },
  medicoes: { obra: true, perm: ['medicao_ver', 'medicao_lancar', 'medicao_aprovar'], fn: medListar_ },
  medicao_prever: { obra: true, perm: ['medicao_lancar', 'medicao_aprovar'], fn: medPrever_ },
  medicao_detalhe: { obra: true, perm: ['medicao_ver', 'medicao_lancar', 'medicao_aprovar'], fn: medDetalhe_ },
  medicao_criar: { obra: true, perm: 'medicao_lancar', lock: true, fn: medCriar_ },
  medicao_salvar: { obra: true, perm: 'medicao_lancar', lock: true, fn: medSalvar_ },
  medicao_enviar: { obra: true, perm: 'medicao_lancar', lock: true, fn: medEnviar_ },
  medicao_aprovar: { obra: true, perm: 'medicao_aprovar', lock: true, fn: medAprovar_ },
  medicao_devolver: { obra: true, perm: 'medicao_aprovar', lock: true, fn: medDevolver_ },
  medicao_cancelar: { obra: true, perm: ['medicao_lancar', 'medicao_aprovar'], lock: true, fn: medCancelar_ },
  medicao_pagar: { obra: true, perm: 'medicao_aprovar', lock: true, fn: medPagar_ },
  medicao_pdf: { obra: true, perm: ['medicao_ver', 'medicao_lancar', 'medicao_aprovar'], fn: medPdfVer_ },
  fvs_pdf: { obra: true, perm: ['fvs_ver', 'fvs_preencher', 'fvs_aprovar'], fn: fvsPdfVer_ },
  fvs_anexo_ver: { obra: true, perm: ['fvs_ver', 'fvs_preencher', 'fvs_aprovar'], fn: fvsAnexoVer_ },
  fvs_enviar: { obra: true, perm: 'fvs_preencher', lock: true, fn: fvsEnviar_ },
  fvs_devolver: { obra: true, perm: 'fvs_aprovar', lock: true, fn: fvsDevolver_ },
  fvs_aprovar: { obra: true, perm: 'fvs_aprovar', lock: true, fn: fvsAprovar_ },
  fvs_reabrir: { obra: true, perm: 'fvs_aprovar', lock: true, fn: fvsReabrir_ },
  fvs_cancelar: { obra: true, perm: 'fvs_aprovar', lock: true, fn: fvsCancelar_ },
  exec_relatorio_email: { obra: true, perm: 'exec_planejar', fn: execRelatorioEmail_ },
  contratos: { obra: true, perm: ['contrato_ver', 'contrato_gerir'], fn: ctrListar_ },
  contrato_detalhe: { obra: true, perm: ['contrato_ver', 'contrato_gerir'], fn: ctrDetalhe_ },
  contrato_salvar: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrSalvar_ },
  contrato_status: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrStatus_ },
  contrato_aditivo: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrAditivo_ },
  contrato_anexo: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrAnexo_ },
  contrato_minuta: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrMinuta_ },
  contrato_rt_salvar: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrRtSalvar_ },
  contrato_rt_arquivo: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrRtArquivo_ },
  contrato_rt_remover: { obra: true, perm: 'contrato_gerir', lock: true, fn: ctrRtRemover_ },
  contrato_rt_ver: { obra: true, perm: ['contrato_ver', 'contrato_gerir'], fn: ctrRtVer_ },
  contrato_anexo_ver: { obra: true, perm: ['contrato_ver', 'contrato_gerir'], fn: ctrAnexoVer_ },
  // contratações (concorrência de empreiteiros) e assinaturas: a permissão é conferida dentro (obra OU setor de empreiteiros)
  ctc_listar: { obra: true, fn: ctcListar_ },
  ctc_detalhe: { obra: true, fn: ctcDetalhe_ },
  ctc_salvar: { obra: true, lock: true, fn: ctcSalvar_ },
  ctc_do_orcamento: { obra: true, fn: ctcDoOrcamento_ },
  ctc_convidar: { obra: true, lock: true, fn: ctcConvidar_ },
  ctc_link: { obra: true, fn: ctcLinkProp_ },
  ctc_lancar: { obra: true, lock: true, fn: ctcLancar_ },
  ctc_desistir: { obra: true, lock: true, fn: ctcDesistir_ },
  ctc_prop_arquivo: { obra: true, fn: ctcPropArquivo_ },
  ctc_enviar_cliente: { obra: true, lock: true, fn: ctcEnviarCliente_ },
  ctc_recolher: { obra: true, lock: true, fn: ctcRecolher_ },
  ctc_aprovar: { obra: true, lock: true, fn: ctcAprovar_ },
  ctc_cancelar: { obra: true, lock: true, fn: ctcCancelar_ },
  ctc_gerar_contrato: { obra: true, lock: true, fn: ctcGerarContrato_ },
  ass_criar: { obra: true, lock: true, fn: assCriar_ },
  ass_detalhe: { obra: true, fn: assDetalhe_ },
  ass_listar: { obra: true, fn: assListar_ },
  ass_doc: { obra: true, fn: assDocApp_ },
  ass_assinar: { obra: true, lock: true, fn: assAssinarApp_ },
  ass_link: { obra: true, fn: assLinkParte_ },
  ass_cancelar: { obra: true, lock: true, fn: assCancelar_ },
  ass_final: { obra: true, lock: true, fn: assFinal_ },
  ass_minhas: { fn: assMinhas_ },
  emp_ligar_obra: { obra: true, lock: true, fn: empLigarObra_ },
  seg_lista: { obra: true, fn: segLista_ },
  seg_func_salvar: { obra: true, lock: true, fn: segFuncSalvar_ },
  seg_doc_salvar: { obra: true, lock: true, fn: segDocSalvar_ },
  seg_doc_ver: { obra: true, fn: segDocVer_ },
  // cadastro único de empreiteiros (sem obra: acesso pelo cadastro do usuário · Ver | Gerir)
  emp_lista: { emp: 'Ver', fn: empLista_ },
  emp_ficha: { emp: 'Ver', fn: empFicha_ },
  emp_relatorio: { emp: 'Ver', fn: empRelatorio_ },
  emp_doc_ver: { emp: 'Ver', fn: empDocVer_ },
  emp_salvar: { emp: 'Gerir', lock: true, fn: empSalvar_ },
  emp_func_salvar: { emp: 'Gerir', lock: true, fn: empFuncSalvar_ },
  emp_doc_salvar: { emp: 'Gerir', lock: true, fn: empDocSalvar_ },
  emp_doc_remover: { emp: 'Gerir', lock: true, fn: empDocRemover_ },
  emp_importar_prever: { emp: 'Gerir', fn: empImportarPrever_ },
  emp_importar: { emp: 'Gerir', lock: true, fn: empImportar_ },
  emp_escolha: { fn: empEscolha_ },
  orc_dados: { obra: true, perm: ['orc_ver', 'orc_gerir'], fn: orcDados_ },
  orc_para_contrato: { obra: true, perm: 'contrato_gerir', fn: orcParaContrato_ },
  base_para_contrato: { obra: true, perm: 'contrato_gerir', fn: baseParaContrato_ },
  obra_relatorio: { obra: true, perm: ['orc_ver', 'orc_gerir', 'exec_planejar'], fn: obraRelatorio_ },
  obra_relatorio_email: { obra: true, perm: ['orc_ver', 'orc_gerir', 'exec_planejar'], fn: execRelatorioEmail_ },
  orc_frente_salvar: { obra: true, perm: 'orc_gerir', lock: true, fn: orcFrenteSalvar_ },
  // contratos com o cliente (principal, aditivos, novos contratos) com o documento e o prazo a mais
  cc_listar: { obra: true, perm: ['orc_ver', 'orc_gerir'], fn: ccListar_ },
  cc_salvar: { obra: true, perm: 'orc_gerir', lock: true, fn: ccSalvar_ },
  cc_excluir: { obra: true, perm: 'orc_gerir', lock: true, fn: ccExcluir_ },
  cc_arquivo: { obra: true, perm: ['orc_ver', 'orc_gerir'], fn: ccArquivo_ },
  crono_obra: { obra: true, perm: ['orc_ver', 'orc_gerir'], fn: cronoObra_ },
  crono_salvar: { obra: true, perm: 'orc_gerir', lock: true, fn: cronoObraSalvar_ },
  // controle da obra (só quantidades): feito, em aberto e refazer
  ctl_dados: { obra: true, perm: ['orc_ver', 'orc_gerir', 'exec_planejar'], fn: ctlDados_ },
  ctl_trechos_salvar: { obra: true, perm: 'orc_gerir', lock: true, fn: ctlTrechosSalvar_ },
  ctl_trecho_remover: { obra: true, perm: 'orc_gerir', lock: true, fn: ctlTrechoRemover_ },
  ctl_marcar: { obra: true, perm: ['orc_gerir', 'exec_planejar'], lock: true, fn: ctlMarcar_ },
  ctl_foto: { obra: true, perm: ['orc_ver', 'orc_gerir', 'exec_planejar'], fn: ctlFoto_ },
  orc_itens_salvar: { obra: true, perm: 'orc_gerir', lock: true, fn: orcItensSalvar_ },
  orc_item_remover: { obra: true, perm: 'orc_gerir', lock: true, fn: orcItemRemover_ },
  orc_material_salvar: { obra: true, perm: 'orc_gerir', lock: true, fn: orcMaterialSalvar_ },
  orc_material_remover: { obra: true, perm: 'orc_gerir', lock: true, fn: orcMaterialRemover_ },

  // módulo Orçamentos · base de preços da empresa (sem obra: acesso pelo cadastro do usuário)
  base_dados: { base: 'Ver', fn: baseDados_ },
  base_insumo_historico: { base: 'Ver', fn: baseInsumoHistorico_ },
  base_insumo_salvar: { base: 'Gerir', lock: true, fn: baseInsumoSalvar_ },
  base_insumo_excluir: { base: 'Gerir', lock: true, fn: baseInsumoExcluir_ },
  base_insumo_foto: { base: 'Gerir', lock: true, fn: baseInsumoFoto_ },
  base_composicao_salvar: { base: 'Gerir', lock: true, fn: baseComposicaoSalvar_ },
  base_composicao_excluir: { base: 'Gerir', lock: true, fn: baseComposicaoExcluir_ },
  base_composicao_duplicar: { base: 'Gerir', lock: true, fn: baseComposicaoDuplicar_ },
  base_precos: { base: 'Gerir', lock: true, fn: basePrecos_ },
  base_importar: { base: 'Gerir', lock: true, fn: baseImportar_ },
  base_importacoes: { base: 'Gerir', fn: baseImportacoes_ },
  base_desfazer: { base: 'Gerir', lock: true, fn: baseDesfazer_ },
  // orçamentos de clientes (fora de obra) e o painel da empresa (tela Início)
  empresa_dados: { fn: empresaDados_ },
  prop_listar: { base: 'Ver', fn: propListar_ },
  prop_detalhe: { base: 'Ver', fn: propDetalhe_ },
  prop_salvar: { base: 'Gerir', lock: true, fn: propSalvar_ },
  prop_status: { base: 'Gerir', lock: true, fn: propStatus_ },
  prop_copiar: { base: 'Gerir', lock: true, fn: propCopiar_ },
  prop_precos: { base: 'Gerir', lock: true, fn: propAtualizarPrecos_ },
  prop_excluir: { base: 'Gerir', lock: true, fn: propExcluir_ },
  prop_gerar_obra: { admin: true, base: 'Gerir', lock: true, fn: propGerarObra_ },
  prop_incluir_obra: { admin: true, base: 'Gerir', lock: true, fn: propIncluirObra_ },
  prop_importar: { base: 'Gerir', lock: true, fn: propImportar_ },
  prop_cronograma: { base: 'Gerir', lock: true, fn: propCronoSalvar_ },
  sinapi_info: { base: 'Ver', fn: sinapiInfo_ },
  sinapi_indice: { base: 'Ver', fn: sinapiIndice_ },
  sinapi_composicao: { base: 'Ver', fn: sinapiComposicao_ },
  sinapi_baixar: { base: 'Gerir', fn: sinapiBaixar_ },
  sinapi_importar: { base: 'Gerir', lock: true, fn: sinapiImportar_ },
  sinapi_para_base: { base: 'Gerir', lock: true, fn: sinapiParaBase_ },
  sinapi_insumo_para_base: { base: 'Gerir', lock: true, fn: sinapiInsumoParaBase_ },

  // topografia (sem obra: acesso pelo cadastro do usuário · Topógrafo = as demandas dele · Gerir = abre e agenda)
  topo_dados: { topo: 'Ver', fn: topoDados_ },
  topo_demanda: { topo: 'Ver', fn: topoDemanda_ },
  topo_sugerir: { topo: 'Gerir', fn: topoSugerir_ },
  topo_salvar: { topo: 'Gerir', lock: true, fn: topoSalvar_ },
  topo_status: { topo: 'Gerir', lock: true, fn: topoStatus_ },
  topo_data: { topo: 'Ver', lock: true, fn: topoData_ },
  topo_lancar: { topo: 'Ver', lock: true, fn: topoLancar_ },
  topo_diarios: { topo: 'Ver', fn: topoDiarios_ },
  topo_producao: { topo: 'Ver', fn: topoProducao_ },
  topo_arquivo: { topo: 'Ver', fn: topoArquivo_ },
  topo_local: { topo: 'Ver', lock: true, fn: topoLocal_ },

  // portal do cliente (só leitura; cli: abre a obra do cliente e confere o módulo liberado)
  cli_inicio: { cli: 'orc', fn: cliInicio_ },
  cli_orcamentos: { cli: 'orc', fn: cliOrcamentos_ },
  cli_orcamento: { cli: 'orc', fn: cliOrcamento_ },
  cli_orc_comentar: { cli: 'orc', lock: true, fn: cliOrcComentar_ },
  cli_orc_aceitar: { cli: 'orc', lock: true, fn: cliOrcAceitar_ },
  cli_orc_arquivo: { cli: 'orc', fn: cliOrcArquivo_ },
  cli_orc_insumos: { cli: 'orc', fn: cliOrcInsumos_ },
  cli_rel_andamento: { cli: 'cronograma', fn: cliRelAndamento_ },
  cli_rdo: { cli: 'diario', fn: cliRdo_ },
  prop_portal: { base: 'Gerir', lock: true, fn: propPortal_ },
  prop_contrato: { base: 'Gerir', lock: true, fn: propContrato_ },
  prop_anexo_salvar: { base: 'Gerir', lock: true, fn: propAnexoSalvar_ },
  prop_anexo_remover: { base: 'Gerir', lock: true, fn: propAnexoRemover_ },
  prop_anexo_ver: { base: 'Ver', fn: propAnexoVer_ },
  cli_orc_anexo: { cli: 'orc', fn: cliOrcAnexo_ },
  cli_envio: { cli: 'envio', lock: true, fn: cliEnvio_ },
  cli_envios: { cli: 'envio', fn: cliEnvios_ },
  env_listar: { admin: true, fn: envListar_ },
  env_arquivo: { admin: true, fn: envArquivo_ },
  env_conferir: { admin: true, lock: true, fn: envConferir_ },
  env_excluir: { admin: true, lock: true, fn: envExcluir_ },
  prop_foto: { base: 'Gerir', lock: true, fn: propFoto_ },
  prop_foto_ver: { base: 'Ver', fn: propFotoVer_ },
  cli_orc_foto: { cli: 'orc', fn: cliOrcFoto_ },
  prop_responder: { base: 'Gerir', lock: true, fn: propResponder_ },
  cli_cronograma: { cli: 'cronograma', fn: cliCronograma_ },
  cli_diarios: { cli: 'diario', fn: cliDiarios_ },
  cli_diario: { cli: 'diario', fn: cliDiario_ },
  cli_foto: { cli: 'diario', fn: cliFoto_ },
  cli_fvs: { cli: 'fvs', fn: cliFvs_ },
  cli_fvs_pdf: { cli: 'fvs', fn: cliFvsPdf_ },
  cli_financeiro: { cli: 'financeiro', fn: cliFinanceiro_ },
  cli_compras: { cli: 'compras', fn: cliCompras_ },
  cli_compra: { cli: 'compras', fn: cliCompra_ },
  cli_compra_arquivo: { cli: 'compras', fn: cliCompraArquivo_ },
  cli_compra_autorizar: { cli: 'compras', lock: true, fn: cliCompraAutorizar_ },
  cli_compra_comprovante: { cli: 'compras', lock: true, fn: cliCompraComprovante_ },
  cli_compra_recusar: { cli: 'compras', lock: true, fn: cliCompraRecusar_ },
  cli_med_pdf: { cli: 'financeiro', fn: cliMedPdf_ },
  cli_contratacoes: { cli: 'contratacoes', fn: cliCtcListar_ },
  cli_contratacao: { cli: 'contratacoes', fn: cliCtc_ },
  cli_ctc_aprovar: { cli: 'contratacoes', lock: true, fn: cliCtcAprovar_ },
  cli_ctc_ajuste: { cli: 'contratacoes', lock: true, fn: cliCtcAjuste_ },
  cli_assinaturas: { cli: 'obra', fn: cliAssListar_ },
  cli_assinatura: { cli: 'obra', fn: cliAss_ },
  cli_ass_pdf: { cli: 'obra', fn: cliAssPdf_ },
  cli_ass_assinar: { cli: 'obra', lock: true, fn: cliAssAssinar_ },
  cli_ass_recusar: { cli: 'obra', lock: true, fn: cliAssRecusar_ },
  cli_documentos: { cli: 'documentos', fn: cliDocumentos_ },
  cli_doc_arquivo: { cli: 'documentos', fn: cliDocArquivo_ },
  cli_emp_foto: { cli: 'obra', fn: cliEmpFoto_ },
  // cadastro dos clientes do portal (administrador)
  cli_admin: { admin: true, fn: cliAdmin_ },
  cli_salvar: { admin: true, lock: true, fn: cliSalvar_ },
  cli_usuario_salvar: { admin: true, lock: true, fn: cliUsuarioSalvar_ },
  cli_emp_foto_salvar: { admin: true, lock: true, fn: cliEmpFotoSalvar_ },
  cli_usuario_excluir: { admin: true, lock: true, fn: cliUsuarioExcluir_ },
  cli_acesso_email: { admin: true, lock: true, fn: cliAcessoEmail_ },
  uso_cotas: { admin: true, fn: usoCotas_ },
  cli_publicar: { admin: true, fn: cliPublicar_ },   // trava só no fim (as idas ao GitHub demoram)
  cli_github: { admin: true, lock: true, fn: cliGithub_ },
  exec_cliente: { obra: true, perm: 'exec_planejar', lock: true, fn: execCliente_ },
  admin_dados: { admin: true, fn: adminDados_ },
  admin_usuario_salvar: { admin: true, lock: true, fn: adminUsuarioSalvar_ },
  admin_senha: { admin: true, lock: true, fn: adminSenha_ },
  admin_obra_criar: { admin: true, lock: true, fn: adminObraCriar_ },
  admin_obra_salvar: { admin: true, lock: true, fn: adminObraSalvar_ },
  admin_obra_excluir: { admin: true, lock: true, fn: adminObraExcluir_ },
  admin_config_salvar: { admin: true, lock: true, fn: adminConfigSalvar_ },
  admin_backup: { admin: true, lock: true, fn: adminBackup_ },
  admin_perfil_salvar: { admin: true, lock: true, fn: adminPerfilSalvar_ },
  admin_padrao_salvar: { admin: true, lock: true, fn: adminPadraoSalvar_ },
  admin_padrao_excluir: { admin: true, lock: true, fn: adminPadraoExcluir_ },
  admin_servico_salvar: { admin: true, lock: true, fn: adminServicoSalvar_ }
};

function rota_(q) {
  const r = ROTAS[q.acao];
  if (!r) throw new Error('Ação desconhecida: ' + q.acao);
  if (r.pub) return r.fn(q);
  const t0 = Date.now();
  const ctx = { u: usuarioDoToken_(q.token) };
  if (sim_(ctx.u.trocar_senha) && typeof TESTE_SEM_TROCA_ === 'undefined' && ['sessao', 'trocarSenha', 'sair'].indexOf(q.acao) < 0) throw new Error('Troque a senha provisória para continuar.');
  ctx.admin = sim_(ctx.u.admin);
  // usuário do portal do cliente: só as rotas do portal (cli) e as da própria conta; nunca é administrador
  if (ctx.u.cliente_id) {
    ctx.admin = false;
    if (!r.cli && CLI_GERAIS_.indexOf(q.acao) < 0) throw new Error('Acesso de cliente: esta área não está disponível.');
  }
  if (r.cli) cliCtx_(q, ctx);
  if (r.admin && !ctx.admin) throw new Error('Apenas administradores.');
  if (r.base) exigirBase_(ctx, r.base);
  if (r.topo) exigirTopo_(ctx, r.topo);
  if (r.emp) exigirEmp_(ctx, r.emp);
  if (r.obra) abrirObra_(ctx, q.obra);
  if (r.perm) exigir_(ctx, r.perm);
  TEMPO_.auth = Date.now() - t0;
  if (!r.lock) return r.fn(q, ctx);
  const L = LockService.getScriptLock();
  L.waitLock(30000);
  try { return r.fn(q, ctx); } finally { L.releaseLock(); }
}

/* ---------- permissões ---------- */
const PERMISSOES = {
  pedido_abrir: 'Abrir pedidos',
  pedido_ver_todos: 'Ver todos os pedidos da obra',
  pedido_receber: 'Receber pedidos (conferência)',
  estoque_ver: 'Ver estoque',
  estoque_movimentar: 'Registrar saídas e ajustes de estoque',
  compras_cotar: 'Pedir cotação e registrar orçamentos',
  compras_definir: 'Definir fornecedor e valor da compra',
  compras_aprovar: 'Aprovar compras',
  compras_liberar: 'Liberar entrega',
  compras_cancelar: 'Cancelar pedidos',
  financeiro: 'Financeiro (pagamentos e notas fiscais)',
  cad_materiais: 'Cadastrar materiais',
  cad_fornecedores: 'Cadastrar fornecedores',
  cad_frentes: 'Cadastrar frentes de trabalho',
  exec_ver: 'Execução: ver etapas, painel e diários',
  exec_lancar: 'Execução: lançar diário de obra (quantidades, equipes, fotos)',
  exec_planejar: 'Execução: planejar etapas, alterar previsto, corrigir lançamentos e avisar a equipe',
  fvs_ver: 'FVS (qualidade): consultar as fichas',
  fvs_preencher: 'FVS (qualidade): abrir, preencher, anexar croquis e enviar para aprovação',
  fvs_aprovar: 'FVS (qualidade): aprovar ou devolver fichas e editar os modelos',
  medicao_ver: 'Medições: consultar',
  medicao_lancar: 'Medições: montar e enviar para aprovação',
  medicao_aprovar: 'Medições: aprovar, devolver e marcar como paga',
  contrato_ver: 'Contratos: consultar (valores, planilha, saldo)',
  contrato_gerir: 'Contratos: cadastrar, editar, aditivos, ativar e arquivar o contrato assinado',
  orc_ver: 'Orçamento da obra: ver frentes gerais, quantidades, valores e o painel da obra (falta comprar, consumido)',
  orc_gerir: 'Orçamento da obra: cadastrar frentes gerais, serviços, valores de material e mão de obra e materiais',
  emp_docs: 'Segurança do trabalho: funcionários e documentos dos empreiteiros desta obra (sem contratos nem valores)'
};
const PERFIS_PADRAO = [
  ['Admin', Object.keys(PERMISSOES).join(','), 'Tudo na obra'],
  ['Aprovador', 'pedido_ver_todos,estoque_ver,compras_aprovar,compras_cancelar', 'Aprova ou reprova as compras definidas pelo setor de Compras'],
  ['Compras', 'pedido_abrir,pedido_ver_todos,estoque_ver,compras_cotar,compras_definir,compras_liberar,compras_cancelar,cad_materiais,cad_fornecedores', 'Cotação, definição da compra e liberação de entrega (não aprova)'],
  ['Estoque', 'pedido_abrir,pedido_ver_todos,pedido_receber,estoque_ver,estoque_movimentar,cad_materiais,cad_frentes', 'Abre pedidos, recebe na obra e controla o estoque'],
  ['Financeiro', 'pedido_ver_todos,financeiro', 'Pagamentos e notas fiscais'],
  ['Solicitante', 'pedido_abrir', 'Só abre e acompanha os próprios pedidos'],
  ['Encarregado', 'exec_ver,exec_lancar,pedido_abrir,fvs_ver', 'Lança o diário de obra (quantidades, equipes, fotos) e abre pedidos de material'],
  ['Engenheiro', 'exec_ver,exec_lancar,exec_planejar,pedido_abrir,pedido_ver_todos,estoque_ver,fvs_ver,fvs_preencher,fvs_aprovar,orc_ver','Planeja as etapas, acompanha a produção, revisa os diários e avisa a equipe']
];

function permsDe_(u, obraId) {
  if (sim_(u.admin)) return Object.keys(PERMISSOES);
  const a = central_('Acessos').all().find(x => String(x.usuario_id) === String(u.id) && String(x.obra_id) === String(obraId));
  return a ? String(a.permissoes || '').split(',').map(s => s.trim()).filter(Boolean) : null;
}
function pode_(ctx, p) {
  return ctx.admin || [].concat(p).some(x => ctx.perms.indexOf(x) >= 0);
}
function exigir_(ctx, p) {
  if (!pode_(ctx, p)) throw new Error('Você não tem permissão para isso nesta obra (' + [].concat(p).map(x => PERMISSOES[x] || x).join(' / ') + ').');
}
function abrirObra_(ctx, obraId) {
  // obra e permissões guardadas na memória do Google (authCache_): sem ler Obras e Acessos a cada chamada
  const k = 'ao|' + ctx.u.id + '|' + obraId;
  let c = authCache_(k);
  if (!c) {
    const o = central_('Obras').all().find(x => String(x.id) === String(obraId));
    if (!o) throw new Error('Escolha uma obra.');
    c = { o: o, perms: permsDe_(ctx.u, o.id) };
    authGuardar_(k, c);
  }
  const o = c.o, perms = c.perms;
  if (!perms) throw new Error('Você não tem acesso à obra ' + o.nome + '.');
  if (!sim_(o.ativa) && !ctx.admin) throw new Error('A obra ' + o.nome + ' está desativada.');
  ctx.obra = o;
  ctx.perms = perms;
  ctx.ss = SpreadsheetApp.openById(o.planilha_id);
}

/* ---------- login e sessão ---------- */
function hash_(senha, salt) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + senha, Utilities.Charset.UTF_8));
}
function segredo_() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('SEGREDO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SEGREDO', s); }
  return s;
}
function assinar_(txt) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(txt, segredo_()));
}
function token_(u) {
  const c = Utilities.base64EncodeWebSafe(JSON.stringify({ u: String(u.id), v: versaoSenha_(u), e: Date.now() + SESSAO_DIAS * 864e5 }), Utilities.Charset.UTF_8);
  return c + '.' + assinar_(c);
}
/* "versão" da senha dentro do token: trocar a senha invalida as sessões abertas em outros aparelhos */
function versaoSenha_(u) { return assinar_('sv|' + u.senha_hash).slice(0, 12); }
function usuarioDoToken_(t) {
  const a = String(t || '').split('.');
  if (a.length !== 2 || assinar_(a[0]) !== a[1]) throw new Error('Sessão inválida. Entre novamente.');
  const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(a[0])).getDataAsString());
  if (d.e < Date.now()) throw new Error('Sessão expirada. Entre novamente.');
  if (CacheService.getScriptCache().get('rv|' + a[1].slice(0, 60))) throw new Error('Sessão encerrada. Entre novamente.');
  const k = 'au|' + d.u;
  let u = authCache_(k);
  if (!u) { u = central_('Usuarios').all().find(x => String(x.id) === d.u); if (u) authGuardar_(k, u); }
  if (!u || !sim_(u.ativo)) throw new Error('Sessão inválida: usuário desativado.');
  // tokens antigos (sem "v") continuam valendo até vencer; os novos acompanham a senha
  if (d.v && d.v !== versaoSenha_(u)) throw new Error('Sessão encerrada: a senha foi alterada. Entre novamente.');
  return u;
}
/* e-mail de segurança para os administradores (nunca derruba o fluxo se falhar) */
function avisarAdmins_(assunto, texto) {
  try {
    const para = central_('Usuarios').all().filter(u => sim_(u.admin) && sim_(u.ativo) && /@/.test(String(u.email || ''))).map(u => String(u.email).trim());
    if (!para.length) para.push(Session.getEffectiveUser().getEmail());
    GmailApp.sendEmail(para.filter(Boolean).join(','), assunto, texto, { name: String(config_().EMPRESA || 'Size Engenharia') + ' · Segurança' });
    usoEmail_(para.filter(Boolean).join(','));
    return true;
  } catch (e) { return false; }
}
function login_(q) {
  const login = norm_(q.login), senha = String(q.senha || '');
  if (!login || !senha) throw new Error('Informe usuário e senha.');
  // bloqueio por tentativas erradas (por usuário digitado, exista ou não — não revela quem tem conta)
  const cache = CacheService.getScriptCache(), kf = 'lf|' + login.slice(0, 80), falhas = Number(cache.get(kf)) || 0;
  if (falhas >= LOGIN_MAX_FALHAS) {
    Utilities.sleep(800);
    throw new Error('Muitas tentativas erradas. Por segurança o acesso ficou bloqueado por ' + LOGIN_BLOQUEIO_MIN + ' minutos. Tente de novo depois (ou peça ao administrador).');
  }
  const T = central_('Usuarios');
  const u = T.all().find(x => norm_(x.login) === login || (x.email && norm_(x.email) === login));
  // contador também por conta: entrar pelo e-mail não fura o bloqueio feito pelo login (e vice-versa)
  const ku = u ? 'lfu|' + u.id : '', falhasU = ku ? Number(cache.get(ku)) || 0 : 0;
  if (falhasU >= LOGIN_MAX_FALHAS) {
    Utilities.sleep(800);
    throw new Error('Muitas tentativas erradas. Por segurança o acesso ficou bloqueado por ' + LOGIN_BLOQUEIO_MIN + ' minutos. Tente de novo depois (ou peça ao administrador).');
  }
  if (!u || !sim_(u.ativo) || hash_(senha, u.salt) !== u.senha_hash) {
    cache.put(kf, String(falhas + 1), LOGIN_BLOQUEIO_MIN * 60);
    if (ku) cache.put(ku, String(falhasU + 1), LOGIN_BLOQUEIO_MIN * 60);
    if (u && falhas + 1 === LOGIN_MAX_FALHAS && !cache.get('la|' + kf)) {
      cache.put('la|' + kf, '1', 3600);
      avisarAdmins_('Alerta de segurança: tentativas de login erradas', 'Houve ' + LOGIN_MAX_FALHAS + ' tentativas de login erradas seguidas para o usuário "' + login + '". O acesso desse usuário ficou bloqueado por ' + LOGIN_BLOQUEIO_MIN + ' minutos. Se não foi a própria pessoa, considere trocar a senha dela.');
    }
    Utilities.sleep(800);
    throw new Error('Usuário ou senha incorretos.');
  }
  // entrou: zera os contadores da conta (pelo que digitou, pelo login, pelo e-mail e o da conta)
  [kf, ku, 'lf|' + norm_(u.login).slice(0, 80), u.email ? 'lf|' + norm_(u.email).slice(0, 80) : ''].filter(Boolean).forEach(k => cache.remove(k));
  try { atualizarPerfisFvs_(); atualizarPerfisMed_(); atualizarPerfisCtr_(); atualizarPerfisOrc_(); atualizarPerfisEmp_(); atualizarPerfisSeg_(); } catch (e) { /* o ajuste de perfis roda de novo no próximo acesso */ }
  u.ultimo_acesso = new Date();
  T.update(u);
  return Object.assign({ token: token_(u) }, sessaoDe_(u));
}
function sessaoDe_(u) {
  if (u.cliente_id) return cliSessao_(u);
  const admin = sim_(u.admin);
  const obras = central_('Obras').all()
    .filter(o => sim_(o.ativa) || admin)
    .map(o => ({ id: String(o.id), sigla: o.sigla, nome: o.nome, ativa: sim_(o.ativa), permissoes: permsDe_(u, o.id) }))
    .filter(o => o.permissoes);
  return {
    usuario: { id: String(u.id), nome: u.nome, login: u.login, email: u.email, admin: admin, trocar_senha: sim_(u.trocar_senha), orcamentos: nivelBase_(u), topografia: nivelTopo_(u), empreiteiros: nivelEmp_(u) },
    obras: obras,
    permissoes: PERMISSOES
  };
}
function trocarSenha_(q, ctx) {
  const T = central_('Usuarios'), u = T.all().find(x => String(x.id) === String(ctx.u.id));
  if (hash_(String(q.atual || ''), u.salt) !== u.senha_hash) throw new Error('Senha atual incorreta.');
  definirSenha_(u, q.nova);
  u.trocar_senha = 'Não';
  T.update(u);
  // as outras sessões deste usuário caem (a versão da senha mudou); esta recebe um token novo
  return { msg: 'Senha alterada.', token: token_(u) };
}
/* ---------- esqueci minha senha ----------
 * A pessoa digita o usuário ou o e-mail; se o cadastro tem e-mail, vai um link que vale 30 minutos e uma vez só.
 * A senha atual continua valendo até ela criar a nova (pedir o link não tranca ninguém para fora).
 * A resposta é sempre a mesma, exista o usuário ou não (não revela quem tem conta). */
const SENHA_LINK_MIN = 30;
function senhaEsqueci_(q) {
  const login = norm_(q.login);
  if (!login) throw new Error('Digite o seu usuário ou e-mail.');
  const resp = { msg: 'Se esse usuário tiver e-mail no cadastro, enviamos um link para criar uma senha nova. Confira a caixa de entrada e o spam. O link vale ' + SENHA_LINK_MIN + ' minutos.' };
  const cache = CacheService.getScriptCache(), kp = 'sp|' + login.slice(0, 80), pedidos = Number(cache.get(kp)) || 0;
  if (pedidos >= 3) { Utilities.sleep(600); return resp; }          // no máximo 3 e-mails por hora para o mesmo usuário
  cache.put(kp, String(pedidos + 1), 3600);
  const u = central_('Usuarios').all().find(x => norm_(x.login) === login || (x.email && norm_(x.email) === login));
  const email = u ? String(u.email || '').trim() : '';
  if (!u || !sim_(u.ativo) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { Utilities.sleep(600); return resp; }
  const ku = 'spu|' + u.id, doUsuario = Number(cache.get(ku)) || 0;   // conta também por pessoa (usuário ou e-mail digitado)
  if (doUsuario >= 3) return resp;
  cache.put(ku, String(doUsuario + 1), 3600);
  const tk = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('sr|' + hash_(tk, 'redef'), String(u.id), SENHA_LINK_MIN * 60);
  cache.put('sru|' + u.id, hash_(tk, 'redef'), SENHA_LINK_MIN * 60);   // só o último link pedido vale
  let base = String(config_().APP_URL || APP_URL_PADRAO).replace(/\/?$/, '/'), marca = empresa_(), cor = '#0E2A6B';
  if (u.cliente_id) {   // pessoa do portal do cliente: o link abre no endereço do portal dela
    const c = central_('Clientes').all().find(x => String(x.id) === String(u.cliente_id));
    if (c && c.slug && c.publicado_em) { base = cliUrl_(c.slug); marca = c.nome; }
    if (c && /^#[0-9a-f]{6}$/i.test(String(c.cor))) cor = c.cor;
  }
  const link = base + '?redef=' + tk, nome = String(u.nome || '').split(' ')[0];
  const texto = 'Olá, ' + nome + '!\n\nRecebemos um pedido para criar uma senha nova para o usuário ' + u.login + '.\n\nAbra o link abaixo (vale ' + SENHA_LINK_MIN + ' minutos e funciona uma vez só):\n' + link
    + '\n\nSe não foi você, ignore este e-mail: a sua senha atual continua valendo.\n\n' + empresa_();
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1d2433;max-width:560px">'
    + '<div style="background:' + cor + ';padding:16px 20px;border-radius:12px 12px 0 0;color:#fff"><b style="font-size:18px">' + h_(marca) + '</b></div>'
    + '<div style="border:1px solid #e3e6ec;border-top:0;border-radius:0 0 12px 12px;padding:20px">'
    + '<p>Olá, ' + h_(nome) + '!</p><p>Recebemos um pedido para criar uma <b>senha nova</b> para o usuário <b>' + h_(u.login) + '</b>.</p>'
    + botaoPortal_(link, 'Criar senha nova')
    + '<p style="color:#6b7280;font-size:13px">O link vale ' + SENHA_LINK_MIN + ' minutos e funciona uma vez só. Se não foi você, ignore este e-mail: a sua senha atual continua valendo.</p>'
    + '<p style="color:#6b7280;font-size:13px">' + h_(empresa_()) + '</p></div></div>';
  try {
    GmailApp.sendEmail(email, 'Criar senha nova · ' + marca, texto, { htmlBody: html, name: empresa_() });
    usoEmail_(email);
    log_({ u: u }, 'senha_link', u.login);
  } catch (e) { /* cota de e-mails do dia: a resposta continua a mesma */ }
  return resp;
}
function senhaRedefinir_(q) {
  const tk = String(q.t || ''), cache = CacheService.getScriptCache();
  const id = tk.length >= 40 ? cache.get('sr|' + hash_(tk, 'redef')) : null;
  if (!id || cache.get('sru|' + id) !== hash_(tk, 'redef')) throw new Error('Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".');
  const T = central_('Usuarios'), u = T.all().find(x => String(x.id) === String(id));
  if (!u || !sim_(u.ativo)) throw new Error('Este acesso não está ativo. Fale com o administrador.');
  definirSenha_(u, q.nova);
  u.trocar_senha = 'Não';
  u.ultimo_acesso = new Date();
  T.update(u);
  cache.remove('sr|' + hash_(tk, 'redef')); cache.remove('sru|' + id);
  ['lf|' + norm_(u.login).slice(0, 80), u.email ? 'lf|' + norm_(u.email).slice(0, 80) : '', 'lfu|' + u.id].filter(Boolean).forEach(k => cache.remove(k));   // libera o bloqueio por tentativas erradas
  log_({ u: u }, 'senha_redefinida', u.login);
  // as sessões antigas caem (a versão da senha mudou); esta já entra
  return Object.assign({ token: token_(u), msg: 'Senha nova criada.' }, sessaoDe_(u));
}
const SENHAS_FRACAS_ = ['1234567890', '0123456789', '12345678910', '1234567890a', 'senha12345', 'senha123456', 'password12', 'password123', 'qwertyuiop', 'abcdefghij', 'admin12345', 'size123456', 'sizeengenharia'];
function definirSenha_(u, senha) {
  senha = String(senha || '');
  if (senha.length < 10) throw new Error('A senha precisa ter pelo menos 10 caracteres.');
  if (SENHAS_FRACAS_.indexOf(senha.toLowerCase()) >= 0 || /^(.)\1+$/.test(senha) || (u.login && norm_(senha) === norm_(u.login)))
    throw new Error('Essa senha é fácil de adivinhar. Escolha outra (misture letras e números).');
  u.salt = Utilities.getUuid();
  u.senha_hash = hash_(senha, u.salt);
  try { CacheService.getScriptCache().remove('sru|' + u.id); } catch (e) { /* sem cache: o link vence sozinho */ }
}
