// Teste geral · correções da Execução (falhas 25 a 29): node --test test/tg-execucao.test.js
const test = require('node:test');
const assert = require('node:assert');
const { criarGAS } = require('./gas-mock');

const FOTO = { b64: Buffer.from('jpeg-falso').toString('base64') };
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const CLIMA = mm => ({ manha: { mm: mm / 2, codigo: mm ? 63 : 1, desc: mm ? 'Chuva moderada' : 'Predomínio de sol', tmin: 18, tmax: 24 }, tarde: { mm: mm / 2, codigo: 1, desc: 'Nublado', tmin: 20, tmax: 26 }, mm_trabalho: mm, mm_dia: mm + 2, tmin: 17, tmax: 26, vento: 12 });
const MOTIVO = 'lançamento retroativo do teste';

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const login = call('login', { login: 'admin', senha });
  const adm = (acao, d = {}) => call(acao, { token: login.token, ...d });
  const obra = adm('admin_obra_criar', { contrato: { nome: 'contrato-assinado.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Loteamento Sul', sigla: 'LS', endereco: 'Rua X' }).id;
  adm('admin_obra_salvar', { id: obra, nome: 'Loteamento Sul', endereco: 'Rua X', ativa: true, lat: '-27.6', lng: '-48.5' });
  const usuario = (login, perfil) => {
    const p = adm('admin_dados').perfis.find(x => x.perfil === perfil);
    adm('admin_usuario_salvar', { usuario: { nome: login, login, ativo: true }, senha: 'Obra#Teste26', acessos: [{ obra_id: obra, perfil, permissoes: p.permissoes }] });
    const s = call('login', { login, senha: 'Obra#Teste26' });
    return (acao, d = {}) => call(acao, { token: s.token, obra, ...d });
  };
  return { G, eng: usuario('eng', 'Engenheiro'), joao: usuario('joao', 'Encarregado'), pedro: usuario('pedro', 'Encarregado') };
}
function criarEtapa(t, nome, itens) {
  const cod = t.eng('exec_etapa_salvar', { contrato_id: '-', sem_contrato_motivo: 'Equipe própria da Size (teste)', nome, itens }).codigo;
  return { cod, itens: t.eng('exec_dados').etapas.find(e => e.codigo === cod).itens };
}
const calc = (G, ate) => JSON.parse(G.rodar(`JSON.stringify((() => { const o = central_('Obras').all()[0];
  return calcExec_({ obra: o, ss: SpreadsheetApp.openById(o.planilha_id) }, '${ate}').etapas; })())`));

test('25: alteração recusada (término antes do início) não fica no histórico, no item nem no relatório', () => {
  const t = preparar();
  const { cod, itens: [base] } = criarEtapa(t, 'Pav', [{ servico: 'Base', qtd_prevista: 100, inicio: dia(-20), termino: dia(20) }]);
  const antes = t.eng('exec_etapa', { codigo: cod }).alteracoes.length;
  assert.throws(() => t.eng('exec_item_alterar', { id: base.id, termino: dia(-30), motivo: 'teste de data errada' }), /término ficou antes do início/);
  // início depois do término também é recusado
  assert.throws(() => t.eng('exec_item_alterar', { id: base.id, inicio: dia(25), motivo: 'teste de data errada' }), /término ficou antes do início/);
  const depois = t.eng('exec_etapa', { codigo: cod });
  assert.equal(depois.alteracoes.length - antes, 0);
  assert.equal(depois.etapa.itens[0].termino, dia(20));
  assert.equal(depois.etapa.itens[0].inicio, dia(-20));
  assert.equal(t.eng('exec_relatorio', { de: dia(-7), ate: dia(0) }).reprogramacoes.length, 0);
  // mudando início e término juntos para datas válidas continua funcionando
  assert.match(t.eng('exec_item_alterar', { id: base.id, inicio: dia(25), termino: dia(40), motivo: 'replanejamento' }).msg, /início, término/);
  assert.equal(t.eng('exec_etapa', { codigo: cod }).alteracoes.length - antes, 2);
});

test('26: equipe de um encarregado não some quando outro salva equipe na mesma frente e dia', () => {
  const t = preparar();
  const { cod, itens: [base, mf] } = criarEtapa(t, 'Pav', [
    { servico: 'Base', qtd_prevista: 100, inicio: dia(-20), termino: dia(20) }, { servico: 'Meio-fio', qtd_prevista: 80, inicio: dia(-20), termino: dia(20) }]);
  const equipes = () => t.eng('exec_diario', { data: dia(0) }).equipes.map(e => e.equipe + ':' + e.pessoas).sort();
  t.joao('exec_diario_salvar', { data: dia(0), lancamentos: [{ cliente_id: 'j1', item_id: base.id, qtd: 10 }], equipes: [{ etapa: cod, equipe: 'Equipe do João', pessoas: 6 }], etapas: [cod] });
  // Pedro com rascunho antigo (só a equipe dele)
  t.pedro('exec_diario_salvar', { data: dia(0), lancamentos: [{ cliente_id: 'p1', item_id: mf.id, qtd: 8 }], equipes: [{ etapa: cod, equipe: 'Equipe do Pedro', pessoas: 4 }], etapas: [cod] });
  assert.deepStrictEqual(equipes(), ['Equipe do João:6', 'Equipe do Pedro:4']);
  // fluxo normal: a tela do Pedro reenvia também a equipe do João; não duplica e Pedro ajusta a dele
  t.pedro('exec_diario_salvar', { data: dia(0), equipes: [{ etapa: cod, equipe: 'Equipe do João', pessoas: 6 }, { etapa: cod, equipe: 'Equipe do Pedro', pessoas: 5 }], etapas: [cod] });
  assert.deepStrictEqual(equipes(), ['Equipe do João:6', 'Equipe do Pedro:5']);
  // Pedro não muda a equipe do João (mesmo nome com outro número não vira uma segunda equipe)
  t.pedro('exec_diario_salvar', { data: dia(0), equipes: [{ etapa: cod, equipe: 'Equipe do João', pessoas: 9 }, { etapa: cod, equipe: 'Equipe do Pedro', pessoas: 5 }], etapas: [cod] });
  assert.deepStrictEqual(equipes(), ['Equipe do João:6', 'Equipe do Pedro:5']);
  // Pedro tira a equipe dele: só a dele sai
  t.pedro('exec_diario_salvar', { data: dia(0), equipes: [{ etapa: cod, equipe: 'Equipe do João', pessoas: 6 }], etapas: [cod] });
  assert.deepStrictEqual(equipes(), ['Equipe do João:6']);
  // nome genérico "Equipe" dos dois encarregados: cada um tem a sua
  t.joao('exec_diario_salvar', { data: dia(-1), equipes: [{ etapa: cod, equipe: 'Equipe', pessoas: 3 }], etapas: [cod] });
  t.pedro('exec_diario_salvar', { data: dia(-1), equipes: [{ etapa: cod, equipe: 'Equipe', pessoas: 2 }], etapas: [cod] });
  assert.deepStrictEqual(t.eng('exec_diario', { data: dia(-1) }).equipes.map(e => e.equipe + ':' + e.pessoas).sort(), ['Equipe:2', 'Equipe:3']);
  // o engenheiro continua podendo substituir todas as equipes da frente
  t.eng('exec_diario_salvar', { data: dia(0), equipes: [{ etapa: cod, equipe: 'Equipe do João', pessoas: 7 }], etapas: [cod] });
  assert.deepStrictEqual(equipes(), ['Equipe do João:7']);
});

test('27: dia "Parado por chuva" com produção lançada conta como dia trabalhado na média', () => {
  const t = preparar();
  const { itens: [cal] } = criarEtapa(t, 'Chuva', [{ servico: 'Calçada', qtd_prevista: 100, inicio: '2026-06-01', termino: '2026-06-12' }]);
  t.eng('exec_diario_salvar', { data: '2026-06-01', motivo: MOTIVO, lancamentos: [{ item_id: cal.id, qtd: 10 }] });
  t.eng('exec_diario_salvar', { data: '2026-06-02', motivo: MOTIVO, condicao: 'Parado por chuva', lancamentos: [{ item_id: cal.id, qtd: 10 }] });
  const i = calc(t.G, '2026-06-03')[0].itens[0];
  assert.equal(i.executado, 20);
  assert.equal(i.media, 10);
  // dia parado sem produção continua fora da conta
  t.eng('exec_diario_salvar', { data: '2026-06-03', motivo: MOTIVO, condicao: 'Parado por chuva', lancamentos: [] });
  t.eng('exec_diario_salvar', { data: '2026-06-04', motivo: MOTIVO, lancamentos: [{ item_id: cal.id, qtd: 10 }] });
  assert.equal(calc(t.G, '2026-06-05')[0].itens[0].media, 10);
});

test('28: condição do dia acompanha o clima enquanto ninguém escolheu outra', () => {
  const t = preparar();
  const { itens: [base] } = criarEtapa(t, 'Pav', [{ servico: 'Base', qtd_prevista: 100, inicio: dia(-20), termino: dia(20) }]);
  // ontem salvo sem sinal (sem clima); o app completa o clima depois com chuva forte
  t.joao('exec_diario_salvar', { data: dia(-1), lancamentos: [{ cliente_id: 'b1', item_id: base.id, qtd: 3 }] });
  assert.equal(t.joao('exec_diario', { data: dia(-1) }).diario.condicao, 'Trabalhável');
  t.joao('exec_clima_salvar', { data: dia(-1), clima: CLIMA(30) });
  let d = t.joao('exec_diario', { data: dia(-1) }).diario;
  assert.equal(d.sugestao, 'Parado por chuva');
  assert.equal(d.condicao, 'Parado por chuva');
  // hoje: de manhã sem chuva; a tela reenvia a condição gravada e a chuva da tarde atualiza a condição
  t.joao('exec_diario_salvar', { data: dia(0), clima: CLIMA(0), condicao: 'Trabalhável' });
  assert.equal(t.joao('exec_diario', { data: dia(0) }).diario.condicao, 'Trabalhável');
  t.joao('exec_diario_salvar', { data: dia(0), clima: CLIMA(12), condicao: 'Trabalhável' });
  d = t.joao('exec_diario', { data: dia(0) }).diario;
  assert.equal(d.sugestao, 'Parado por chuva');
  assert.equal(d.condicao, 'Parado por chuva');
  // escolha do encarregado diferente da sugestão é respeitada e não volta sozinha
  t.joao('exec_diario_salvar', { data: dia(0), clima: CLIMA(12), condicao: 'Trabalhável' });
  assert.equal(t.joao('exec_diario', { data: dia(0) }).diario.condicao, 'Trabalhável');
  t.joao('exec_diario_salvar', { data: dia(0), clima: CLIMA(15), condicao: 'Trabalhável' });
  assert.equal(t.joao('exec_diario', { data: dia(0) }).diario.condicao, 'Trabalhável');
  // dia marcado à mão como parado (sem clima) não é trocado quando o clima chega depois
  t.eng('exec_diario_salvar', { data: dia(-3), motivo: MOTIVO, condicao: 'Parado por chuva' });
  t.eng('exec_clima_salvar', { data: dia(-3), clima: CLIMA(0) });
  assert.equal(t.eng('exec_diario', { data: dia(-3) }).diario.condicao, 'Parado por chuva');
});

test('29: encarregado não inclui foto em diário já revisado; engenheiro pode', () => {
  const t = preparar();
  t.joao('exec_diario_salvar', { data: dia(0), enviar: true });
  t.eng('exec_revisar', { data: dia(0) });
  assert.throws(() => t.joao('exec_foto', { data: dia(0), cliente_id: 'fx', foto: FOTO }), /revisado pelo engenheiro/);
  assert.equal(t.eng('exec_diario', { data: dia(0) }).fotos.length, 0);
  assert.match(t.eng('exec_foto', { data: dia(0), cliente_id: 'fe', foto: FOTO }).msg, /Foto salva/);
  // diário não revisado continua aceitando foto do encarregado
  assert.match(t.joao('exec_foto', { data: dia(-1), cliente_id: 'fy', foto: FOTO }).msg, /Foto salva/);
});
