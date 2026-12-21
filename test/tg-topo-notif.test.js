// Topografia (teste geral): reabrir não reconclui sozinha, "no prazo" pela data marcada na abertura, aviso de data mudada por outro gestor,
// sem push da própria mudança, aviso ao topógrafo novo e no cancelamento, quem concluiu no aviso e quantidade "1.200".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { criarGAS } = require('./gas-mock');

const FOTO = n => ({ nome: 'f' + n + '.jpg', mime: 'image/jpeg', b64: Buffer.from('jpeg' + n).toString('base64') });
const PDF = { nome: 'croqui.pdf', mime: 'application/pdf', b64: Buffer.from('%PDF croqui').toString('base64') };
const dia = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); };

function preparar() {
  const G = criarGAS();
  G.setup();
  const senha = G._logs.join('\n').match(/SENHA PROVISÓRIA: (\S+)/)[1];
  const call = (acao, d = {}) => { const r = G.chamar({ acao, ...d }); if (!r.ok) throw new Error(r.erro); return r.dados; };
  const tk = call('login', { login: 'admin', senha }).token, adm = (acao, d = {}) => call(acao, { token: tk, ...d });
  const obra = adm('admin_obra_criar', { contrato: { nome: 'contrato-assinado.pdf', mime: 'application/pdf', b64: 'JVBERi0xLjQ=' }, nome: 'Prime Beach', sigla: 'PB' }).id;
  const pessoa = (login, nome, topografia) => {
    const id = adm('admin_usuario_salvar', { usuario: { nome, login, ativo: true, topografia }, senha: 'Obra#Teste26', acessos: [] }).id;
    const t = call('login', { login, senha: 'Obra#Teste26' }).token;
    const f = (acao, d = {}) => call(acao, { token: t, ...d }); f.id = id; return f;
  };
  const eng = pessoa('eng', 'Elisa Eng', 'Gerir'), eng2 = pessoa('eng2', 'Bruno Eng', 'Gerir');
  const t1 = pessoa('topo1', 'Tiago Topo', 'Topógrafo'), t2 = pessoa('topo2', 'Tania Topo', 'Topógrafo');
  const util = n => G.rodar(`topoProxUtil_(addDias_(hojeYmd_(), ${n}))`);
  const N = f => { G.rodar('memMudou_("notif")'); return f('notificacoes').itens; };
  const abrir = (extra = {}) => eng('topo_salvar', { demanda: { obra_id: obra, tipo: 'Marcação', servico: 'Rede', local: 'Rua 1', unidade: 'm', qtd_prevista: 800, topografo_id: t1.id, data: util(1), ...extra } }).id;
  return { G, obra, eng, eng2, t1, t2, util, N, abrir };
}

test('70: reabrir e lançar o que faltava (sem terminar) deixa a demanda em execução', () => {
  const t = preparar();
  const a = t.abrir({ qtd_prevista: 500, data: dia(0) });
  t.t1('topo_lancar', { demanda: a, qtd: 300, terminou: true, fotos: [FOTO(1), FOTO(2)], croquis: [PDF], arquivo_usado: 'proj.dxf' });
  assert.equal(t.eng('topo_demanda', { id: a }).demanda.status, 'Concluída');
  t.eng('topo_status', { id: a, op: 'reabrir', motivo: 'faltam 200 m' });
  t.t1('topo_lancar', { demanda: a, qtd: 100, fotos: [FOTO(3), FOTO(4)] });
  const d = t.eng('topo_demanda', { id: a }).demanda;
  assert.equal(d.status, 'Em execução');
  assert.equal(d.qtd_feita, 400);
  // terminar de novo continua concluindo
  t.t1('topo_lancar', { demanda: a, qtd: 100, terminou: true, fotos: [FOTO(5), FOTO(6)], arquivo_usado: 'proj.dxf' });
  assert.equal(t.eng('topo_demanda', { id: a }).demanda.status, 'Concluída');
});

test('73: "no prazo" compara com a data marcada na abertura (nunca adiada e atrasada não conta)', () => {
  const t = preparar();
  const g1 = t.abrir({ data: dia(-6), qtd_prevista: 300 });
  t.t1('topo_lancar', { demanda: g1, data: dia(0), qtd: 300, terminou: true, fotos: [FOTO(1), FOTO(2)], croquis: [PDF], arquivo_usado: 'x' });
  const g2 = t.abrir({ data: dia(0), qtd_prevista: 40, unidade: 'pt' });
  t.t1('topo_lancar', { demanda: g2, data: dia(0), qtd: 40, terminou: true, fotos: [FOTO(1), FOTO(2)], croquis: [PDF], arquivo_usado: 'x' });
  const P = t.eng('topo_producao', { mes: dia(0).slice(0, 7) }).topografos.find(x => x.nome === 'Tiago Topo');
  assert.equal(P.concluidas, 2);
  assert.equal(P.no_prazo, 1);
  // vários dias previstos: o prazo vai até o último dia útil previsto
  const fim = t.G.rodar(`topoFimPrevisto_({ data: '2026-12-21', dias_previstos: 3, historico_json: JSON.stringify([{ acao: 'Demanda aberta', det: 'Tiago · 21/12/2026' }]) })`);
  assert.equal(fim, '2026-12-23');
  // a data mudada depois não empurra o prazo
  const fim2 = t.G.rodar(`topoFimPrevisto_({ data: '2026-12-28', historico_json: JSON.stringify([{ acao: 'Demanda aberta', det: 'Tiago · 21/12/2026' }]) })`);
  assert.equal(fim2, '2026-12-21');
});

test('74: outro gestor muda a data: quem abriu recebe o aviso; quem abriu mudando não se avisa', () => {
  const t = preparar();
  const b = t.abrir({ data: t.util(2) });
  const r = t.eng2('topo_data', { id: b, data: t.util(6), motivo: 'Frente não liberada' });
  assert.match(r.msg, /Elisa Eng foi avisado/);
  const av = t.N(t.eng).filter(i => i.etapa === 'topo_adiada' && i.numero === b);
  assert.equal(av.length, 1);
  assert.match(av[0].texto, /Bruno Eng mudou a data/);
  const c = t.abrir({ data: t.util(2) });
  const r2 = t.eng('topo_data', { id: c, data: t.util(6), motivo: 'Frente não liberada' });
  assert.doesNotMatch(r2.msg, /avisad/);
  assert.equal(t.N(t.eng).filter(i => i.etapa === 'topo_adiada' && i.numero === c).length, 0);
});

test('79: o topógrafo que muda a própria data não recebe aviso novo; mudança de outra pessoa gera aviso novo', () => {
  const t = preparar();
  const c = t.abrir({ data: t.util(2) });
  const antes = t.N(t.t1).find(i => i.numero === c && i.etapa === 'topo_nova').id;
  t.t1('topo_data', { id: c, data: t.util(5), motivo: 'Chuva forte' });
  t.t1('topo_data', { id: c, data: t.util(8), motivo: 'Chuva de novo' });
  assert.equal(t.N(t.t1).find(i => i.numero === c && i.etapa === 'topo_nova').id, antes);
  assert.ok(t.N(t.eng).some(i => i.etapa === 'topo_adiada' && i.numero === c));
  t.eng('topo_data', { id: c, data: t.util(9), motivo: 'Projeto atrasou' });
  const depois = t.N(t.t1).find(i => i.numero === c && i.etapa === 'topo_nova');
  assert.notEqual(depois.id, antes);
  assert.match(depois.id, new RegExp(t.util(9) + '$'));
});

test('75: demanda em execução passada para outro topógrafo avisa o novo', () => {
  const t = preparar();
  const dd = t.abrir({ data: dia(0) });
  t.t1('topo_lancar', { demanda: dd, qtd: 100, fotos: [FOTO(1), FOTO(2)] });
  const dem = t.eng('topo_demanda', { id: dd }).demanda;
  assert.equal(dem.status, 'Em execução');
  assert.ok(!t.N(t.t2).some(i => i.numero === dd));
  t.eng('topo_salvar', { demanda: { ...dem, obra_id: t.obra, topografo_id: t.t2.id } });
  const av = t.N(t.t2).filter(i => i.numero === dd && i.etapa === 'topo_nova');
  assert.equal(av.length, 1);
  assert.match(av[0].texto, /passada para você por Elisa Eng/);
  assert.ok(!t.N(t.t1).some(i => i.numero === dd));
});

test('76: aviso de concluída diz quem concluiu e não avisa a pessoa da própria ação', () => {
  const t = preparar();
  const e = t.abrir({ data: dia(0) });
  t.eng('topo_status', { id: e, op: 'concluir', motivo: 'feito por terceiro' });
  assert.ok(!t.N(t.eng).some(i => i.etapa === 'topo_concluida' && i.numero === e));
  // o administrador vê, com o nome de quem concluiu
  const e2 = t.abrir({ data: dia(0) });
  t.eng2('topo_status', { id: e2, op: 'concluir', motivo: 'feito por terceiro' });
  const av = t.N(t.eng).find(i => i.etapa === 'topo_concluida' && i.numero === e2);
  assert.ok(av);
  assert.match(av.texto, /^Concluída por Bruno Eng/);
  // concluída pelo topógrafo continua com o nome dele
  const e3 = t.abrir({ data: dia(0), qtd_prevista: 10 });
  t.t1('topo_lancar', { demanda: e3, qtd: 10, terminou: true, fotos: [FOTO(1), FOTO(2)], croquis: [PDF], arquivo_usado: 'x' });
  assert.match(t.N(t.eng).find(i => i.etapa === 'topo_concluida' && i.numero === e3).texto, /^Concluída por Tiago Topo/);
});

test('80: o topógrafo recebe o aviso do cancelamento com o motivo (informativo, dá para dispensar)', () => {
  const t = preparar();
  const f = t.abrir({ data: t.util(3) });
  t.eng('topo_status', { id: f, op: 'cancelar', motivo: 'projeto mudou' });
  const av = t.N(t.t1).filter(i => i.numero === f);
  assert.equal(av.length, 1);
  assert.equal(av[0].etapa, 'topo_cancelada');
  assert.match(av[0].texto, /cancelada por Elisa Eng · projeto mudou/);
  assert.ok(!t.N(t.eng).some(i => i.numero === f && i.etapa === 'topo_cancelada'));
  t.t1('notif_dispensar', { ids: [av[0].id] });
  assert.ok(!t.N(t.t1).some(i => i.numero === f));
  assert.equal(t.G.rodar('PUSH_ETAPAS.topo_cancelada'), 'Topografia · cancelada');
});

test('78: quantidade "1.200" é 1200 (servidor e tela)', () => {
  const t = preparar();
  const h = t.eng('topo_salvar', { demanda: { obra_id: t.obra, tipo: 'Marcação', servico: 'Rua', unidade: 'm', qtd_prevista: '1.200', topografo_id: t.t2.id, data: t.util(1) } }).id;
  assert.equal(t.eng('topo_demanda', { id: h }).demanda.qtd_prevista, 1200);
  t.t2('topo_lancar', { demanda: h, qtd: '1.050', fotos: [FOTO(1), FOTO(2)] });
  assert.equal(t.eng('topo_demanda', { id: h }).demanda.qtd_feita, 1050);
  assert.equal(t.G.rodar(`topoNum_('12,5')`), 12.5);
  assert.equal(t.G.rodar(`topoNum_('1.200,5')`), 1200.5);
  assert.equal(t.G.rodar(`topoNum_('1.5')`), 1.5);
  // app/topo.js: tpNum usa o num do app.js
  const app = fs.readFileSync(path.join(__dirname, '..', 'app', 'app.js'), 'utf8'), topo = fs.readFileSync(path.join(__dirname, '..', 'app', 'topo.js'), 'utf8');
  const num = app.match(/^const num = .*$/m)[0], tp = topo.match(/^const tpNum = .*$/m)[0];
  const ctx = vm.createContext({});
  vm.runInContext(num + '\n' + tp + '\nthis.tpNum = tpNum;', ctx);
  assert.equal(ctx.tpNum('1.200'), 1200);
  assert.equal(ctx.tpNum('12.345.678'), 12345678);
  assert.equal(ctx.tpNum('12,5'), 12.5);
  assert.equal(ctx.tpNum('2.5'), 2.5);
  assert.equal(ctx.tpNum(''), 0);
});
