/**
 * Acesso às planilhas por NOME de coluna (a ordem das colunas pode mudar à vontade;
 * colunas que faltarem são criadas sozinhas no fim da aba).
 */
const SCHEMA_CENTRAL = {
  Config: ['chave', 'valor', 'descricao'],
  // cliente_id preenchido = usuário do portal do cliente (só vê a obra desse cliente, só leitura)
  Usuarios: ['id', 'nome', 'login', 'email', 'telefone', 'admin', 'ativo', 'trocar_senha', 'senha_hash', 'salt', 'criado_em', 'ultimo_acesso', 'orcamentos', 'cliente_id', 'portal_json', 'acesso_enviado_em', 'topografia', 'empreiteiros'],
  // portal do cliente: uma linha por cliente/obra; modulos = o que ele vê; slug = endereço próprio (c/<slug>/) com ícone e nome do empreendimento
  // obra_id vazio = cliente em negociação (só vê os orçamentos enviados a ele)
  Clientes: ['id', 'nome', 'empresa', 'obra_id', 'modelo', 'modulos', 'cor', 'slug', 'publicado_em', 'ativo', 'criado_em', 'criado_por', 'atualizado_em', 'capa', 'logo', 'emps_json',
    'razao_social', 'cnpj', 'cidade', 'contato', 'cargo', 'email', 'telefone', 'obs', 'cor2', 'email_fin'],
  Acessos: ['usuario_id', 'usuario', 'obra_id', 'obra', 'perfil', 'permissoes'],
  Obras: ['id', 'sigla', 'nome', 'endereco', 'ativa', 'planilha_id', 'pasta_id', 'criada_em', 'email_financeiro', 'lat', 'lng', 'feriados', 'quem_paga'],
  Perfis: ['perfil', 'permissoes', 'descricao'],
  MateriaisPadrao: ['codigo', 'descricao', 'unidade', 'categoria'],
  ServicosPadrao: ['codigo', 'grupo', 'servico', 'unidade', 'ativo', 'fvs_modelo'],
  FvsModelos: ['codigo', 'nome', 'categoria', 'tipo', 'revisao', 'data_rev', 'blocos_json', 'ativo', 'revisar', 'nota'],
  Unidades: ['unidade'],
  Aparelhos: ['token', 'usuario_id', 'usuario', 'ua', 'criado_em', 'vistos'],
  Log: ['data', 'usuario', 'obra', 'acao', 'detalhe'],
  // base de preços da empresa (módulo Orçamentos): vale para todos os orçamentos, antes de existir a obra
  Insumos: ['codigo', 'descricao', 'unidade', 'tipo', 'grupo', 'preco', 'data_preco', 'fonte', 'obs', 'ativo', 'criado_em', 'atualizado_em', 'atualizado_por', 'foto_id'],
  InsumoPrecos: ['insumo', 'data', 'de', 'para', 'origem', 'usuario'],
  Composicoes: ['codigo', 'descricao', 'unidade', 'grupo', 'obs', 'fonte', 'ativo', 'criado_em', 'atualizado_em', 'atualizado_por'],
  // item da composição: insumo (I) ou composição auxiliar (C) × coeficiente por unidade; preço próprio vazio = preço do cadastro
  ComposicaoItens: ['composicao', 'ordem', 'ref_tipo', 'ref', 'coef', 'preco', 'obs'],
  // orçamentos de clientes (antes de existir a obra): cada revisão é uma linha; os custos dos itens ficam congelados no orçamento
  Propostas: ['id', 'numero', 'revisao', 'status', 'cliente', 'cliente_doc', 'contato', 'telefone', 'email', 'empreendimento', 'local', 'data_base', 'validade_dias',
    'bdi_pct', 'bdi_base', 'gestao_pct', 'gestao_base', 'prazo_txt', 'pagamento_txt', 'texto_cliente', 'obs', 'motivo', 'obra_id', 'historico_json',
    'criado_em', 'criado_por', 'atualizado_em', 'atualizado_por', 'enviado_em', 'decidido_em', 'cronograma_json', 'sinapi_regime',
    // portal do cliente: cliente que vê este orçamento (quando enviado), modo aberto (preço por item) ou fechado (só total por etapa),
    // contrato anexado pela Size e o aceite do cliente pelo app (nome, data, arquivo assinado)
    'cliente_id', 'portal_modo', 'contrato_id', 'contrato_nome', 'aceite_json', 'portal_tipo', 'foto_id'],
  // considerações do cliente no orçamento (por item ou geral) e a resposta da Size
  PropostaComentarios: ['id', 'proposta', 'numero', 'item', 'item_desc', 'tipo', 'texto', 'autor_tipo', 'autor', 'em', 'status', 'resposta', 'respondido_por', 'respondido_em', 'cliente_id'],
  // anexos do orçamento (cotações de terceiros etc.): valem para todas as revisões do número; cliente_ve = aparece no portal
  // arquivos que o cliente mandou pelo portal (com ou sem obra) e a marcação da Size (Envios.gs)
  ClienteEnvios: ['id', 'cliente_id', 'obra_id', 'lote', 'arquivo_id', 'nome_original', 'pasta', 'descricao', 'mime', 'tamanho', 'enviado_em', 'enviado_por', 'status',
    'nome_final', 'tipo', 'validade', 'cliente_ve', 'cc_id', 'conferido_em', 'conferido_por'],
  PropostaAnexos: ['id', 'numero', 'nome', 'descricao', 'arquivo_id', 'mime', 'tamanho', 'cliente_ve', 'item', 'criado_em', 'criado_por'],
  // tipo E = etapa (título) · I = item (composição da base ou preço direto); unit_* = custo unitário por categoria
  // sem_bdi / sem_gestao: item fora do BDI ou da gestão (ex. AVA: mobilização e canteiro sem BDI)
  // fonte: vazio = base da Size; SINAPI = composição do SINAPI; SINAPI-INSUMO = insumo do SINAPI (custo congelado do mês e do regime do orçamento)
  PropostaItens: ['proposta', 'ordem', 'tipo', 'codigo', 'comp_cod', 'descricao', 'unidade', 'qtd', 'unit_mat', 'unit_mo', 'unit_eq', 'unit_sv', 'obs', 'sem_bdi', 'sem_gestao', 'fonte'],
  // Topografia (Topografia.gs): demandas do topógrafo em obra cadastrada ou "Outra" e o diário dele (um lançamento por dia de trabalho)
  TopoDemandas: ['id', 'obra_id', 'obra_nome', 'obra_outra', 'cidade', 'tipo', 'servico', 'local', 'descricao', 'unidade', 'qtd_prevista', 'qtd_feita', 'dias_previstos',
    'topografo_id', 'topografo', 'data', 'prioridade', 'status', 'anexos_json', 'arquivo_usado', 'criado_em', 'criado_por_id', 'criado_por', 'iniciada_em', 'concluida_em',
    'motivo', 'adiada_em', 'adiada_por', 'historico_json', 'atualizado_em', 'pasta_id'],
  TopoDiarios: ['id', 'demanda', 'data', 'topografo_id', 'topografo', 'obra_id', 'obra_nome', 'tipo', 'servico', 'local', 'unidade', 'qtd', 'terminou', 'obs', 'arquivo_usado',
    'fotos_json', 'croquis_json', 'arquivos_json', 'lat', 'lng', 'criado_em', 'atualizado_em'],
  // onde o topógrafo estava ao abrir o app (celular da empresa): guarda os últimos pontos de cada um
  TopoLocais: ['usuario_id', 'usuario', 'lat', 'lng', 'precisao', 'em', 'visto_em'],
  // aviso só informativo que a pessoa abriu ou dispensou no sino (some em todos os aparelhos dela)
  AvisosVistos: ['usuario_id', 'aviso_id', 'em'],
  // Empreiteiros.gs: cadastro único de empreiteiros (vale para todas as obras), funcionários e documentos com validade
  Empreiteiros: ['codigo', 'nome', 'razao', 'doc', 'responsavel', 'telefone', 'email', 'endereco', 'cidade', 'especialidades', 'pix', 'banco', 'obs', 'nota', 'ativo',
    'criado_em', 'criado_por', 'atualizado_em', 'atualizado_por'],
  EmpFuncionarios: ['id', 'empreiteiro', 'nome', 'cpf', 'funcao', 'telefone', 'admissao', 'ativo', 'criado_em', 'criado_por'],
  // funcionario vazio = documento da empresa; substituido = Sim quando entrou um documento novo do mesmo tipo (o antigo fica no histórico)
  EmpDocumentos: ['id', 'empreiteiro', 'funcionario', 'tipo', 'descricao', 'emissao', 'validade', 'arquivo_id', 'arquivo_nome', 'substituido', 'criado_em', 'criado_por'],
  // em que obras o empreiteiro está (aba Equipes da obra): liga o cadastro único às frentes, contratos e medições
  EmpObras: ['empreiteiro', 'obra_id', 'equipe', 'criado_em'],
  // Assinaturas.gs: assinatura eletrônica de documentos (contratos, aditivos, medições…) com código de verificação
  Assinaturas: ['id', 'codigo', 'tipo', 'obra_id', 'obra_nome', 'ref', 'titulo', 'arquivo_id', 'arquivo_nome', 'hash', 'status', 'partes_json', 'historico_json',
    'criado_em', 'criado_por', 'concluido_em', 'final_id', 'final_hash', 'motivo']
};
const SCHEMA_OBRA = {
  Pedidos: ['numero', 'criado_em', 'solicitante_id', 'solicitante', 'frente', 'prioridade', 'necessidade', 'observacoes',
    'status', 'entrega', 'fin', 'cotado_a', 'fornecedor_cod', 'fornecedor', 'valor_total', 'condicao', 'prazo_fat', 'previsao',
    'excecao_orc', 'aprovado_por', 'aprovado_em', 'liberado_em', 'recebido_em', 'nf_numero', 'nf_em', 'vencimento',
    'forma_pagto', 'pago_em', 'pago_por', 'pasta_url', 'historico', 'atualizado_em', 'nf_chave', 'nf_valor', 'nf_alerta',
    'motivo', 'autorizado_por', 'autorizado_em', 'parcelas', 'cli_enviado_em', 'cli_recomendado', 'cli_nota', 'cli_decisao_json', 'cli_recusa', 'forn_ciente_em', 'devolvido_em', 'devolvido_motivo', 'cotado_cods'],
  Itens: ['pedido', 'item', 'material_cod', 'descricao', 'unidade', 'qtd', 'qtd_recebida', 'valor_unit'],
  Orcamentos: ['id', 'pedido', 'fornecedor_cod', 'fornecedor', 'valor', 'prazo_entrega', 'condicao', 'arquivo_id', 'arquivo_url', 'origem', 'recebido_em', 'registrado_por', 'opcoes_json'],
  Fornecedores: ['codigo', 'nome', 'cnpj', 'contato', 'telefone', 'email', 'cidade', 'materiais', 'condicao', 'obs', 'ativo'],
  Materiais: ['codigo', 'descricao', 'unidade', 'categoria', 'estoque_min', 'ativo'],
  // frente geral; os valores (preço cobrado do cliente e custos orçados) são do orçamento do empreendimento; inicio/fim = cronograma físico-financeiro
  Frentes: ['codigo', 'nome', 'descricao', 'ativa', 'preco', 'custo_direto', 'adm_local', 'indiretas', 'tributos', 'inicio', 'fim', 'contrato'],
  // contratos com o cliente: o principal (Gerar obra), aditivos e contratos novos, com o PDF e os dias úteis de prazo a mais
  ContratosCliente: ['id', 'tipo', 'numero', 'data', 'descricao', 'valor', 'dias_uteis', 'proposta_id', 'proposta', 'arquivo_id', 'arquivo_nome', 'criado_em', 'criado_por', 'cliente', 'ass_id'],
  Recebimentos: ['id', 'pedido', 'item', 'material_cod', 'descricao', 'qtd', 'unidade', 'data', 'usuario', 'nf', 'obs', 'frente'],
  Estoque: ['id', 'data', 'tipo', 'material_cod', 'descricao', 'unidade', 'qtd', 'pedido', 'frente', 'usuario', 'obs'],
  Arquivos: ['id', 'pedido', 'tipo', 'nome', 'url', 'file_id', 'data', 'usuario', 'origem'],
  // módulo Execução / Diário de obra
  Etapas: ['codigo', 'nome', 'local', 'frente', 'responsavel', 'obs', 'ativa', 'criado_em', 'criado_por', 'empreiteiro', 'contrato_tipo', 'contrato_numero', 'contrato_data', 'contrato_id', 'sem_contrato_motivo'],
  EtapaItens: ['id', 'etapa', 'ordem', 'servico_cod', 'servico', 'grupo', 'unidade', 'qtd_prevista', 'inicio', 'termino', 'qtd_original', 'inicio_original', 'termino_original', 'ativo', 'contrato_item', 'orc_item'],
  Equipes: ['codigo', 'nome', 'pessoas', 'encarregado', 'ativa', 'empresa', 'responsavel', 'telefone', 'email', 'documento', 'endereco', 'emp_central'],
  Diarios: ['numero', 'data', 'status', 'condicao', 'aditivo', 'responsavel_id', 'responsavel', 'chuva_manha', 'chuva_tarde', 'chuva_trabalho', 'chuva_dia',
    'tmin', 'tmax', 'vento', 'sugestao', 'ocorrencias', 'obs', 'enviado_por', 'enviado_em', 'revisado_por', 'revisado_em', 'clima_final', 'clima_json', 'criado_em', 'atualizado_em',
    // cliente = Sim: o engenheiro liberou este dia para o portal do cliente (serviços, clima e fotos; nunca ocorrências e observações)
    'cliente', 'cliente_por', 'cliente_em'],
  Producao: ['id', 'diario', 'data', 'etapa', 'item_id', 'servico', 'unidade', 'qtd', 'obs', 'usuario_id', 'usuario', 'lancado_em', 'atualizado_em', 'cliente_id'],
  EquipesDia: ['diario', 'data', 'etapa', 'equipe', 'pessoas', 'usuario'],
  FotosExec: ['id', 'diario', 'data', 'etapa', 'legenda', 'tirada_em', 'lat', 'lng', 'usuario', 'nome', 'file_id', 'mini_id', 'enviada_em', 'cliente_id'],
  AlteracoesExec: ['data', 'usuario', 'tipo', 'ref', 'etapa', 'campo', 'de', 'para', 'motivo'],
  AvisosExec: ['id', 'data', 'etapa', 'etapa_nome', 'tipo', 'texto', 'autor', 'status', 'ciente_por', 'ciente_em'],
  // FVS (ficha de verificação de serviço): uma por serviço da frente de trabalho
  Fvs: ['id', 'numero', 'modelo', 'modelo_nome', 'modelo_rev', 'categoria', 'tipo', 'modelo_json', 'etapa', 'item_id', 'servico', 'status', 'vistoria', 'checklist_json', 'nc_json', 'alteracao_sim', 'alteracao', 'alteracao_aut',
    'anexos_json', 'vistorias_json', 'historico_json', 'preenchido_por', 'enviado_em', 'enviado_por', 'aprovado_por', 'aprovado_em', 'motivo', 'hash', 'pasta_id', 'pdf_id', 'auto_aprovada', 'criado_em', 'criado_por', 'atualizado_em'],
  // Medições de empreiteiros (por frente de trabalho; só serviços concluídos e com FVS aprovada)
  Medicoes: ['id', 'numero', 'empreiteiro', 'empreiteiro_nome', 'de', 'ate', 'status', 'obs', 'criado_em', 'criado_por', 'enviado_em', 'enviado_por', 'aprovado_em', 'aprovado_por', 'motivo', 'hash', 'pasta_id', 'pdf_id', 'pago_em', 'pago_obs', 'auto_aprovada', 'historico_json', 'atualizado_em', 'ass_id'],
  // Contratos de empreiteiros (planilha de serviços contratados; a frente de trabalho se liga a um contrato e a itens dele)
  Contratos: ['id', 'numero', 'empreiteiro', 'empreiteiro_nome', 'status', 'objeto', 'escopo', 'data_assinatura', 'local_assinatura', 'vigencia_ini', 'vigencia_fim', 'prazo_txt',
    'valor_global', 'permuta_valor', 'permuta_desc', 'pag_forma', 'pag_periodicidade', 'pag_obs', 'fat_nf_pct', 'fat_recibo_pct', 'retencoes', 'reajuste',
    'multa1_pct', 'multa2_pct', 'multa_diaria', 'garantia', 'aviso_dias', 'contratante_nome', 'contratante_doc', 'contratante_end', 'administradora', 'foro',
    'clausulas_extra', 'obs', 'pdf_id', 'pdf_nome', 'minuta_id', 'minuta_em', 'pasta_id', 'historico_json', 'criado_em', 'criado_por', 'atualizado_em', 'ass_id', 'contratacao'],
  // comp_cod: composição da base de preços (planilha central) de onde o serviço saiu
  ContratoItens: ['id', 'contrato', 'ordem', 'grupo', 'codigo', 'servico_cod', 'servico', 'unidade', 'qtd', 'unitario', 'ativo', 'orc_item', 'comp_cod'],
  // responsabilidades técnicas do contrato (ART, RRT, TRT…): condição para liberar o contrato para assinatura
  ContratoRT: ['id', 'contrato', 'tipo', 'descricao', 'numero', 'profissional', 'registro', 'emissao', 'arquivo_id', 'arquivo_nome', 'criado_por', 'criado_em', 'anexado_por', 'anexado_em'],
  ContratoAditivos: ['id', 'contrato', 'numero', 'data', 'tipo', 'descricao', 'valor', 'nova_vigencia', 'criado_por', 'criado_em', 'arquivo_id', 'arquivo_nome'],
  MedicaoItens: ['medicao', 'item_id', 'etapa', 'etapa_nome', 'servico', 'unidade', 'qtd', 'concluido_em', 'complemento', 'contrato', 'fvs', 'rdos_json', 'dias_json'],
  // Orçamento da obra: o que cada frente geral (aba Frentes) precisa executar, com preço de referência de material e de mão de obra
  OrcItens: ['id', 'frente', 'ordem', 'codigo', 'servico_cod', 'servico', 'grupo', 'unidade', 'qtd', 'unit_material', 'unit_mo', 'obs', 'ativo', 'criado_em', 'criado_por', 'atualizado_em', 'unit_venda'],
  // Controle.gs: trechos de cada serviço (só quantidades): feito antes do app, feito depois e o que tem que refazer
  Controle: ['id', 'orc_item', 'ordem', 'nome', 'inteiro', 'qtd', 'obs', 'feito_ini', 'feito_app', 'refazer', 'motivo', 'custo', 'foto_id', 'refazer_em', 'refazer_por', 'historico_json', 'ativo', 'criado_em', 'criado_por', 'atualizado_em', 'atualizado_por'],
  // materiais do orçamento: por serviço (coef = quanto gasta por unidade do serviço) ou direto na frente (qtd total)
  OrcMateriais: ['id', 'frente', 'orc_item', 'material_cod', 'descricao', 'unidade', 'coef', 'qtd', 'obs', 'ativo'],
  // Contratacoes.gs: concorrência de empreiteiros (o que executar, com quantidades; cada empreiteiro põe o preço pelo link)
  Contratacoes: ['id', 'numero', 'titulo', 'escopo', 'frente', 'local', 'prazo_txt', 'prazo_resposta', 'status', 'quem_paga', 'obs', 'recomendada', 'cli_nota', 'cli_enviado_em',
    'cli_decisao_json', 'cli_ajuste', 'size_decisao_json', 'contrato_id', 'historico_json', 'criado_em', 'criado_por', 'atualizado_em'],
  ContratacaoItens: ['id', 'contratacao', 'ordem', 'grupo', 'descricao', 'unidade', 'qtd', 'tipo', 'orc_item', 'servico_cod', 'obs', 'ativo'],
  PropostasEmp: ['id', 'contratacao', 'empreiteiro', 'empreiteiro_nome', 'email', 'telefone', 'status', 'convidado_em', 'convidado_por', 'visto_em', 'enviado_em', 'total',
    'prazo_txt', 'pagamento_txt', 'validade_txt', 'obs', 'arquivo_id', 'arquivo_nome', 'precos_json', 'origem', 'historico_json']
};

let _central = null;
const _tabs = {};

function centralSS_() {
  if (_central) return _central;
  const id = PropertiesService.getScriptProperties().getProperty('CENTRAL_ID');
  if (!id) throw new Error('Sistema não configurado: rode setup() no editor do Apps Script.');
  return (_central = SpreadsheetApp.openById(id));
}
function central_(nome) {
  const t = tabela_(centralSS_(), nome, SCHEMA_CENTRAL[nome]);
  if (AUTH_TABS_.indexOf(nome) >= 0) t.auth = true;
  Object.keys(MEM_GRUPOS_).forEach(g => { if (MEM_GRUPOS_[g].indexOf(nome) >= 0) t.grupo = g; });
  return t;
}

/* Memória do Google (CacheService) para o login e o acesso à obra: cada chamada do app conferia o usuário e as
 * permissões lendo as abas Usuarios, Obras e Acessos. Qualquer gravação nessas abas pelo sistema troca a "geração"
 * e invalida tudo na hora; mudança feita à mão na planilha vale em até AUTH_TTL_ segundos. */
const AUTH_TABS_ = ['Usuarios', 'Obras', 'Acessos', 'Perfis', 'Clientes'], AUTH_TTL_ = 300;
function authGer_() {
  const c = CacheService.getScriptCache();
  let g = c.get('auth_ger');
  if (!g) { g = Utilities.getUuid().slice(0, 8); c.put('auth_ger', g, 21600); }
  return g;
}
function authCache_(k) {
  try {
    const v = CacheService.getScriptCache().get(authGer_() + '|' + k);
    if (!v) return null;
    TEMPO_.cache += 'a';
    return JSON.parse(v, (key, x) => (x && typeof x === 'object' && x.$d ? new Date(x.$d) : x));
  } catch (e) { return null; }
}
function authGuardar_(k, v) {
  try {
    const s = JSON.stringify(v, function (key, x) { return this[key] instanceof Date ? { $d: this[key].toISOString() } : x; });
    if (s.length < 90000) CacheService.getScriptCache().put(authGer_() + '|' + k, s, AUTH_TTL_);
  } catch (e) { /* sem memória: lê a planilha */ }
}
function authMudou_() { try { CacheService.getScriptCache().put('auth_ger', Utilities.getUuid().slice(0, 8), 21600); } catch (e) { /* vence sozinho */ } }

/* Mesma ideia para os dados que várias telas leem e que mudam pouco: a base de preços (base_dados, o resumo do
 * Início) e a lista de orçamentos. Cada gravação numa aba do grupo troca a geração dele; mudança feita à mão na
 * planilha vale em até MEM_TTL_ segundos. Valor grande vai em pedaços (o Google aceita até 100 KB por chave).
 * "notif": qualquer gravação do sistema (menos Log e Aparelhos) renova os avisos do sino guardados por 1 minuto. */
const MEM_GRUPOS_ = { base: ['Insumos', 'Composicoes', 'ComposicaoItens', 'InsumoPrecos', 'Unidades'], prop: ['Propostas', 'PropostaItens'] }, MEM_TTL_ = 600;
const memJson_ = v => JSON.stringify(v, function (key, x) { return this[key] instanceof Date ? { $d: this[key].toISOString() } : x; });
const memLer_ = s => JSON.parse(s, (key, x) => (x && typeof x === 'object' && x.$d ? new Date(x.$d) : x));
function memGer_(c, g) {
  let v = c.get('ger_' + g);
  if (!v) { v = Utilities.getUuid().slice(0, 8); c.put('ger_' + g, v, 21600); }
  return v;
}
function memMudou_(g) { try { CacheService.getScriptCache().put('ger_' + g, Utilities.getUuid().slice(0, 8), 21600); } catch (e) { /* vence sozinho */ } }
function memoria_(g, k, fn, ttl) {
  let c, chave;
  try { c = CacheService.getScriptCache(); chave = g + '|' + memGer_(c, g) + '|' + k; } catch (e) { return fn(); }
  try {
    const n = num_(c.get(chave));
    if (n) {
      const ks = []; for (let i = 0; i < n; i++) ks.push(chave + '|' + i);
      const m = c.getAll(ks);
      if (ks.every(x => m[x] != null)) { TEMPO_.cache += 'm'; return memLer_(ks.map(x => m[x]).join('')); }
    }
  } catch (e) { /* lê a planilha */ }
  const v = fn();
  try {
    const s = memJson_(v), o = {}, P = 90000, n = Math.ceil(s.length / P);
    if (n && n <= 20) {
      for (let i = 0; i < n; i++) o[chave + '|' + i] = s.slice(i * P, (i + 1) * P);
      o[chave] = String(n);
      c.putAll(o, ttl || MEM_TTL_);
    }
  } catch (e) { /* sem memória: na próxima lê de novo */ }
  return v;
}
function obraTab_(ctx, nome) { return tabela_(ctx.ss, nome, SCHEMA_OBRA[nome]); }

function tabela_(ss, nome, cols) {
  const k = ss.getId() + '|' + nome;
  if (_tabs[k]) return _tabs[k];
  let sh = ss.getSheetByName(nome);
  if (!sh) { sh = ss.insertSheet(nome); sh.setFrozenRows(1); }
  // cabeçalho e dados numa leitura só (cada ida ao Google Planilhas custa ~0,1–0,3 s)
  const v = sh.getDataRange().getValues();
  const head = (v[0] || []).map(h => String(h).trim());
  while (head.length && !head[head.length - 1]) head.pop();
  const falta = cols.filter(c => head.indexOf(c) < 0);
  if (falta.length) {
    sh.getRange(1, head.length + 1, 1, falta.length).setValues([falta]).setFontWeight('bold');
    falta.forEach(c => head.push(c));
  }
  TEMPO_.abas++;
  const t = new Tabela_(sh, head);
  t._dados = v; t.ssId = ss.getId();
  return (_tabs[k] = t);
}

const NOTIF_IGNORA_ = { PropostaItens: 1, PropostaAnexos: 1, Insumos: 1, Composicoes: 1, ComposicaoItens: 1, InsumoPrecos: 1, Unidades: 1, SinapiInsumos: 1, SinapiComposicoes: 1, SinapiItens: 1, SinapiHist: 1 };
function Tabela_(sh, head) { this.sh = sh; this.head = head; this._rows = null; }
/* gravou: invalida o que estava guardado na memória do Google sobre esta aba */
Tabela_.prototype.mudou_ = function () {
  if (this.auth) authMudou_();
  if (this.grupo) memMudou_(this.grupo);
  const n = this.sh.getName();
  if (n !== 'Log' && n !== 'Aparelhos') {
    TEMPO_.gravou = 1;
    // o sino só recalcula quando muda algo que aparece nele: planilha do orçamento, anexos, base de preços e SINAPI não geram aviso
    if (!NOTIF_IGNORA_[n] && n.indexOf('_novo_') !== 0) memMudou_('notif');
  }
  // planilha da obra: renova o que estiver guardado dela (ex.: lista de pedidos)
  if (this.ssId && n !== 'Log') memMudou_('ss' + this.ssId);
};
Tabela_.prototype.all = function () {
  if (this._rows) return this._rows;
  const h = this.head, rows = [];
  // dados lidos junto com o cabeçalho; depois de removeWhere (linhas mudaram) lê de novo
  const v = this._dados ? this._dados.slice(1) : (n => n > 1 ? this.sh.getRange(2, 1, n - 1, h.length).getValues() : [])(this.sh.getLastRow());
  this._dados = null;
  v.forEach((r, i) => {
    if (h.every((c, j) => j >= r.length || r[j] === '')) return;
    const o = { _l: i + 2 };
    h.forEach((c, j) => { o[c] = j < r.length ? r[j] : ''; });
    rows.push(o);
  });
  TEMPO_.linhas += rows.length;
  return (this._rows = rows);
};
/* texto que o Google Planilhas trocaria por data ou número (código de item "1.1.1" vira 01/01/2001, "2.10" vira 2,1, "015/2026" vira data,
 * código de insumo "008" vira 8): vai com apóstrofo na frente, que força texto e não aparece na célula */
const TEXTO_FORCADO_ = /^(\d+(\.\d+)+|\d{1,4}\/\d{4}|0\d+)$/;
Tabela_.prototype.linha_ = function (o) { return this.head.map(c => { const v = o[c] == null ? '' : o[c]; return typeof v === 'string' && (TEXTO_FORCADO_.test(v) || /^[=+\-@]/.test(v)) ? "'" + v : v; }); };
Tabela_.prototype.insert = function (o) { return this.insertMany([o])[0]; };
Tabela_.prototype.insertMany = function (lista) {
  if (!lista.length) return lista;
  const all = this.all(), ini = this.sh.getLastRow() + 1;
  this.sh.getRange(ini, 1, lista.length, this.head.length).setValues(lista.map(o => this.linha_(o)));
  lista.forEach((o, i) => { o._l = ini + i; all.push(o); });
  this.mudou_();
  return lista;
};
Tabela_.prototype.update = function (o) {
  this.sh.getRange(o._l, 1, 1, this.head.length).setValues([this.linha_(o)]);
  this.mudou_();
};
/* regrava a aba inteira de uma vez (uma chamada só, em vez de apagar linha por linha) */
Tabela_.prototype.substituir = function (lista) {
  const w = this.head.length, linhas = lista.map(o => this.linha_(o)), tot = Math.max(this.sh.getLastRow() - 1, linhas.length);
  if (tot > 0) {
    for (let i = linhas.length; i < tot; i++) linhas.push(this.head.map(() => ''));
    this.sh.getRange(2, 1, tot, w).setValues(linhas);
  }
  lista.forEach((o, i) => { o._l = i + 2; });
  this._rows = lista.slice();
  this.mudou_();
};
Tabela_.prototype.removeWhere = function (fn) {
  const linhas = this.all().filter(fn).map(o => o._l).sort((a, b) => b - a);
  linhas.forEach(l => this.sh.deleteRow(l));
  this._rows = null;
  if (linhas.length) this.mudou_();
  return linhas.length;
};
Tabela_.prototype.proxCodigo = function (campo, prefixo, digitos) {
  let max = 0;
  this.all().forEach(o => {
    const s = String(o[campo] || '');
    if (s.indexOf(prefixo) !== 0) return;
    const n = parseInt(s.slice(prefixo.length).replace(/\D/g, ''), 10);
    if (n > max) max = n;
  });
  return prefixo + ('0000000' + (max + 1)).slice(-digitos);
};

/* ---------- utilidades ---------- */
function tz_() { return Session.getScriptTimeZone(); }
function agora_() { return Utilities.formatDate(new Date(), tz_(), 'dd/MM/yyyy HH:mm'); }
function hoje_() { return Utilities.formatDate(new Date(), tz_(), 'dd/MM/yyyy'); }
function stamp_() { return Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd-HHmm'); }
function norm_(s) { return String(s == null ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function sim_(v) { return v === true || /^(sim|s|true|1|x|yes)$/i.test(String(v).trim()); }
function num_(x) {
  if (typeof x === 'number') return isFinite(x) ? x : 0;
  let s = String(x == null ? '' : x).trim().replace(/[R$\s]/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? n : 0;
}
function h_(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function limpa_(t) { return String(t || 'arquivo').replace(/[^\w.\- ]/g, '_').slice(0, 80); }
function dataDe_(s) {
  if (!s) return '';
  if (s instanceof Date) return s;
  const a = String(s).slice(0, 10).split('-');
  return a.length === 3 ? new Date(+a[0], a[1] - 1, +a[2]) : '';
}
function brl_(v) { return 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtVal_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd HH:mm') : v; }
function pub_(o) {
  const r = {};
  Object.keys(o).forEach(k => { if (k !== '_l' && k !== 'senha_hash' && k !== 'salt') r[k] = fmtVal_(o[k]); });
  return r;
}
const APP_URL_PADRAO = 'https://renancod.github.io/size/';

function config_() {
  const c = {};
  const C = central_('Config');
  C.all().forEach(r => { c[String(r.chave).trim()] = r.valor; });
  // o app mudou de endereço (compras-size → size): corrige a configuração uma vez
  if (/\/compras-size\/?$/.test(String(c.APP_URL || ''))) {
    const r = C.all().find(x => String(x.chave).trim() === 'APP_URL');
    r.valor = APP_URL_PADRAO;
    C.update(r);
    c.APP_URL = APP_URL_PADRAO;
  }
  return c;
}
function log_(ctx, acao, detalhe) {
  try {
    central_('Log').insert({ data: new Date(), usuario: ctx.u.nome, obra: ctx.obra ? ctx.obra.nome : '', acao: acao, detalhe: String(detalhe || '').slice(0, 500) });
  } catch (e) { /* log nunca derruba a operação */ }
}
