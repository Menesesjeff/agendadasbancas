/**
 * Executa o scripts/Code.gs de verdade, num sandbox com SpreadsheetApp,
 * LockService, ContentService etc. simulados em memória.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';

type Linha = unknown[];

function criarPlanilha() {
  const abas: Record<string, { linhas: Linha[] }> = {};
  const aba = (nome: string) => {
    const dados = { linhas: [] as Linha[] };
    abas[nome] = dados;
    const sh = {
      getName: () => nome,
      getLastRow: () => dados.linhas.length,
      getLastColumn: () => dados.linhas.reduce((m, l) => Math.max(m, l.length), 0),
      appendRow: (r: Linha) => dados.linhas.push([...r]),
      setFrozenRows() {},
      deleteRow: (i: number) => dados.linhas.splice(i - 1, 1),
      getRange: (r: number, c: number, n = 1, w = 1) => ({
        setFontWeight() { return this; },
        setBackground() { return this; },
        setFontColor() { return this; },
        setNumberFormat() { return this; },
        getValues: () =>
          dados.linhas.slice(r - 1, r - 1 + n).map((l) => Array.from({ length: w }, (_, k) => l[c - 1 + k] ?? '')),
        setValues: (v: Linha[]) =>
          v.forEach((row, i) => {
            const l = (dados.linhas[r - 1 + i] ||= []);
            row.forEach((x, k) => (l[c - 1 + k] = x));
          }),
        setFormulas: (v: Linha[]) =>
          v.forEach((row, i) => {
            const l = (dados.linhas[r - 1 + i] ||= []);
            l[c - 1] = row[0];
          }),
        clearContent: () => {
          for (let i = 0; i < n; i++) if (dados.linhas[r - 1 + i]) dados.linhas[r - 1 + i] = [];
        },
      }),
    };
    return sh;
  };
  const sheets: Record<string, ReturnType<typeof aba>> = {};
  return {
    abas,
    ss: {
      getSheetByName: (n: string) => sheets[n] ?? null,
      insertSheet: (n: string) => (sheets[n] = aba(n)),
    },
  };
}

function carregarCodeGs(props: Record<string, string> = {}, locale?: string) {
  const planilha = criarPlanilha();
  let uuid = 0;
  const cache: Record<string, string> = {};
  const sandbox: Record<string, unknown> = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (locale ? { ...planilha.ss, getSpreadsheetLocale: () => locale } : planilha.ss),
      flush() {},
      getUi: () => ({}),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (t: string) => ({ setMimeType: () => ({ texto: t }) }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null }) },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail() {} },
    Utilities: { getUuid: () => `u${++uuid}` },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache[k] ?? null, put: (k: string, v: string) => { cache[k] = v; } }) },
    Logger: { log() {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(resolve(__dirname, '../scripts/Code.gs'), 'utf8'), sandbox);
  const chamar = (fn: string, arg: unknown) => {
    const r = (sandbox[fn] as (a: unknown) => { texto: string })(arg);
    return JSON.parse(r.texto);
  };
  return {
    abas: planilha.abas,
    sandbox,
    post: (corpo: unknown) => chamar('doPost', { postData: { contents: JSON.stringify(corpo) } }),
    get: (parametros: Record<string, string>) => chamar('doGet', { parameter: parametros }),
  };
}

const ficha = (extra: Record<string, unknown> = {}) => ({
  slotId: 'SLOT-001',
  grupo: 'AL G1',
  emailCandidato: 'cand1@x.com',
  avaliadorEmail: 'ana@fgv.br',
  avaliadorNome: 'Ana Lima',
  presente: 'Sim, presente',
  chaveVideo: 3,
  criterios: [3, 2, 3, 2, 3],
  apto: 'Sim, apto',
  observacoes: 'Muito bem',
  ...extra,
});

describe('scripts/Code.gs — avaliações', () => {
  let gs: ReturnType<typeof carregarCodeGs>;

  beforeEach(() => {
    gs = carregarCodeGs({ ADMIN_TOKEN: 'segredo' });
    (gs.sandbox.configurar as () => void)();
    // Candidatos com espaços/maiúsculas variados: o script normaliza com trim.
    const cand = gs.abas.Candidatos.linhas;
    cand.push(['  al g1 ', 'Cand Um', ' CAND1@x.com '], ['AL G1', 'Cand Dois', 'cand2@x.com'], ['PI G1', 'Outro', 'pi@x.com']);
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    gs.post({ action: 'reserve', nome: 'Bruno Reis', email: 'bruno@fgv.br', slotIds: ['SLOT-001'] });
  });

  it('cria as abas gerenciadas com os cabeçalhos', () => {
    expect(gs.abas.Avaliacoes.linhas[0]).toEqual([
      'Timestamp', 'SlotId', 'Grupo', 'Candidato', 'EmailCandidato', 'AvaliadorEmail', 'AvaliadorNome', 'Presente',
      'ChaveVideo', 'Crit1_AnalisePedagogica', 'Crit2_Argumentacao', 'Crit3_MediacaoEscuta', 'Crit4_CoerenciaCNCA',
      'Crit5_PosturaColaboracao', 'TotalPontos', 'Apto', 'Observacoes',
    ]);
    expect(gs.abas.Candidatos.linhas[0]).toEqual(['Grupo', 'Nome', 'Email']);
    expect(gs.abas.Teams_Links.linhas[0]).toEqual(['SlotId', 'Grupo', 'LinkTeams']);
  });

  it('grava a avaliação com total calculado no servidor', () => {
    const r = gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ criterios: [3, 3, 3, 3, 3], totalPontos: 999 }) });
    expect(r).toMatchObject({ ok: true, editada: false, avaliacao: { totalPontos: 15, grupo: 'AL G1', candidato: 'Cand Um' } });
    const linha = gs.abas.Avaliacoes.linhas[1];
    expect(linha.slice(1, 9)).toEqual(['SLOT-001', 'AL G1', 'Cand Um', 'cand1@x.com', 'ana@fgv.br', 'Ana Lima', 'Sim, presente', 3]);
    expect(linha.slice(9)).toEqual([3, 3, 3, 3, 3, 15, 'Sim, apto', 'Muito bem']);
  });

  it('o 2º avaliador EDITA a mesma linha (chave Grupo + EmailCandidato), sem duplicar', () => {
    gs.post({ action: 'salvarAvaliacao', avaliacao: ficha() });
    const r = gs.post({
      action: 'salvarAvaliacao',
      avaliacao: ficha({ emailCandidato: ' Cand1@X.com ', grupo: 'al g1', avaliadorEmail: 'bruno@fgv.br', avaliadorNome: 'Bruno Reis', criterios: [1, 1, 1, 1, 1], apto: 'Não, não-apto' }),
    });
    expect(r).toMatchObject({ ok: true, editada: true });
    expect(gs.abas.Avaliacoes.linhas).toHaveLength(2); // cabeçalho + 1
    expect(gs.abas.Avaliacoes.linhas[1].slice(5, 7)).toEqual(['bruno@fgv.br', 'Bruno Reis']);
    expect(gs.abas.Avaliacoes.linhas[1][14]).toBe(5);
    // outro candidato do grupo vira outra linha
    gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ emailCandidato: 'cand2@x.com' }) });
    expect(gs.abas.Avaliacoes.linhas).toHaveLength(3);
  });

  it('candidato ausente: TotalPontos = 0 e "Não, não-apto", mesmo com notas enviadas', () => {
    const r = gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ presente: 'Não, ausente', apto: 'Sim, apto' }) });
    expect(r.avaliacao).toMatchObject({ totalPontos: 0, apto: 'Não, não-apto', chaveVideo: null });
    expect(gs.abas.Avaliacoes.linhas[1].slice(8)).toEqual(['', '', '', '', '', '', 0, 'Não, não-apto', 'Muito bem']);
  });

  it('aceita "Sim, apto com ressalva" só com Observações preenchidas', () => {
    const sem = gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ apto: 'Sim, apto com ressalva', observacoes: '  ' }) });
    expect(sem).toMatchObject({ ok: false, error: 'Explique a ressalva no campo Observações.' });
    expect(gs.abas.Avaliacoes.linhas).toHaveLength(1);
    const com = gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ apto: 'Sim, apto com ressalva', observacoes: 'Precisa melhorar a escuta' }) });
    expect(com.avaliacao).toMatchObject({ apto: 'Sim, apto com ressalva', observacoes: 'Precisa melhorar a escuta' });
    expect(gs.abas.Avaliacoes.linhas[1].slice(15)).toEqual(['Sim, apto com ressalva', 'Precisa melhorar a escuta']);
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ apto: 'Talvez' }) }).error).toBe('Informe o parecer final.');
  });

  it('valida notas, banca e permissões', () => {
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ criterios: [3, 3, 3, 3, 4] }) }).ok).toBe(false);
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ chaveVideo: 5 }) }).ok).toBe(false);
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ avaliadorEmail: 'intruso@x.com' }) }).error).toMatch(/Só os avaliadores/);
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ emailCandidato: 'pi@x.com' }) }).error).toMatch(/não encontrado/);
    expect(gs.abas.Avaliacoes.linhas).toHaveLength(1);
  });

  it('GET list devolve só os dados dos grupos do avaliador; Teams_Links por SlotId ou Grupo', () => {
    gs.abas.Teams_Links.linhas.push(['', ' al g1', 'https://teams.microsoft.com/l/abc'], ['SLOT-021', 'PI G1', 'https://teams.microsoft.com/l/pi']);
    gs.post({ action: 'salvarAvaliacao', avaliacao: ficha() });
    const ana = gs.get({ action: 'list', email: 'ANA@fgv.br' });
    expect(ana.reservas).toHaveLength(2);
    expect(Object.keys(ana.candidatos)).toEqual(['AL G1']);
    expect(ana.candidatos['AL G1'].map((c: { email: string }) => c.email)).toEqual(['cand1@x.com', 'cand2@x.com']);
    expect(ana.links.porGrupo).toEqual({ 'AL G1': 'https://teams.microsoft.com/l/abc' });
    expect(ana.links.porSlot).toEqual({});
    expect(ana.avaliacoes).toHaveLength(1);
    const anonimo = gs.get({ action: 'list' });
    expect(anonimo).toMatchObject({ candidatos: {}, avaliacoes: [] });
  });

  it('resultados (ranking) exigem ADMIN_TOKEN', () => {
    gs.post({ action: 'salvarAvaliacao', avaliacao: ficha() });
    expect(gs.post({ action: 'resultados', token: 'errado' })).toMatchObject({ ok: false, error: 'Não autorizado.' });
    const r = gs.post({ action: 'resultados', token: 'segredo' });
    expect(Object.keys(r.candidatos).sort()).toEqual(['AL G1', 'PI G1']);
    expect(r.avaliacoes).toHaveLength(1);
    const semToken = carregarCodeGs({});
    expect(semToken.post({ action: 'resultados', token: 'x' }).error).toMatch(/ADMIN_TOKEN/);
  });

  it('o fluxo de reservas continua intacto (capacidade 2/2)', () => {
    const r = gs.post({ action: 'reserve', nome: 'Caio Souza', email: 'caio@fgv.br', slotIds: ['SLOT-001'] });
    expect(r.rejeitadas).toEqual([{ slotId: 'SLOT-001', motivo: 'lotada' }]);
  });
});

describe('scripts/Code.gs — e-mail da reserva com espaços', () => {
  it('o avaliador recebe os candidatos mesmo se a reserva foi editada à mão com espaço/maiúscula', () => {
    const gs = carregarCodeGs({ ADMIN_TOKEN: 'segredo' });
    (gs.sandbox.configurar as () => void)();
    gs.abas.Candidatos.linhas.push(['AL G1', 'Cand Um', 'cand1@x.com']);
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    gs.abas.Reservas.linhas.push(['R-manual', new Date(), 'SLOT-001', '14/12', 'segunda', '09h00-10h00', 'A', 'AL', 'G1', 'Bruno Reis', ' Bruno@FGV.br ']);
    const bruno = gs.get({ action: 'list', email: 'bruno@fgv.br' });
    expect(bruno.candidatos['AL G1']).toHaveLength(1);
    const ana = gs.get({ action: 'list', email: 'ana@fgv.br' });
    expect(ana.candidatos['AL G1']).toHaveLength(1);
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: { ...ficha(), avaliadorEmail: 'bruno@fgv.br' } }).ok).toBe(true);
  });
});

describe('scripts/Code.gs — aba Grupos_Lote (colar os e-mails do grupo)', () => {
  it('já vem com uma linha por grupo (95 grupos, sem as bancas livres)', () => {
    const gs = carregarCodeGs({ ADMIN_TOKEN: 'segredo' });
    (gs.sandbox.configurar as () => void)();
    const lote = gs.abas.Grupos_Lote.linhas;
    expect(lote[0]).toEqual(['Grupo', 'Dia', 'Horario', 'Banca', 'EmailsCandidatos', 'NomesCandidatos (opcional)', 'NomeEventoTeams', 'LinkTeams']);
    expect(lote).toHaveLength(96);
    expect(lote[1]).toEqual(['AL G1', '14/12 (segunda)', '09h00-10h00', 'A', '', '', '="BANCA CNCA "&A2', '']);
    expect(lote[95][6]).toBe('="BANCA CNCA "&A96');
    expect(lote.some((l) => String(l[0]).includes('Livre'))).toBe(false);
  });

  it('e-mails colados numa célula viram os candidatos do grupo para os 2 avaliadores', () => {
    const gs = carregarCodeGs({ ADMIN_TOKEN: 'segredo' });
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    gs.post({ action: 'reserve', nome: 'Bruno Reis', email: 'bruno@fgv.br', slotIds: ['SLOT-001'] });
    // A aba é criada sozinha na 1ª leitura, mesmo sem rodar "configurar".
    gs.get({ action: 'list', email: 'ana@fgv.br' });
    const linhaAL1 = gs.abas.Grupos_Lote.linhas[1];
    expect(linhaAL1[0]).toBe('AL G1');
    linhaAL1[4] = 'C1@x.com\n c2@x.com; <c3@x.com>, c4@x.com  c5@x.com\nnão-é-email';
    linhaAL1[5] = 'Carla\nDiego; Elisa';
    for (const email of ['ana@fgv.br', 'bruno@fgv.br']) {
      const r = gs.get({ action: 'list', email });
      expect(r.candidatos['AL G1']).toEqual([
        { nome: 'Carla', email: 'c1@x.com' },
        { nome: 'Diego', email: 'c2@x.com' },
        { nome: 'Elisa', email: 'c3@x.com' },
        { nome: '', email: 'c4@x.com' },
        { nome: '', email: 'c5@x.com' },
      ]);
    }
    // avaliação funciona para candidato vindo do lote
    const salvo = gs.post({
      action: 'salvarAvaliacao',
      avaliacao: { ...ficha(), emailCandidato: 'c4@x.com', avaliadorEmail: 'bruno@fgv.br', avaliadorNome: 'Bruno Reis' },
    });
    expect(salvo).toMatchObject({ ok: true, avaliacao: { emailCandidato: 'c4@x.com', grupo: 'AL G1' } });
  });

  it('soma com a aba Candidatos sem duplicar o mesmo e-mail', () => {
    const gs = carregarCodeGs({ ADMIN_TOKEN: 'segredo' });
    (gs.sandbox.configurar as () => void)();
    gs.abas.Candidatos.linhas.push(['AL G1', 'Carla Mendes', 'c1@x.com'], ['AL G1', 'Outro', 'c9@x.com']);
    gs.abas.Grupos_Lote.linhas[1][4] = 'c1@x.com; c2@x.com';
    const r = gs.post({ action: 'resultados', token: 'segredo' });
    expect(r.candidatos['AL G1'].map((c: { email: string }) => c.email)).toEqual(['c1@x.com', 'c9@x.com', 'c2@x.com']);
    expect(r.candidatos['AL G1'][0].nome).toBe('Carla Mendes');
  });
});

describe('scripts/Code.gs — Grupos_Lote sem nenhuma reserva', () => {
  it('a aba é criada na primeira leitura do app mesmo com a aba Reservas vazia', () => {
    const gs = carregarCodeGs({});
    gs.get({ action: 'list' });
    expect(gs.abas.Grupos_Lote.linhas).toHaveLength(96);
  });
});

describe('scripts/Code.gs — link do Teams e localidade da planilha', () => {
  it('link colado na coluna LinkTeams da Grupos_Lote chega aos avaliadores do grupo', () => {
    const gs = carregarCodeGs({});
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    gs.get({ action: 'list' });
    gs.abas.Grupos_Lote.linhas[1][7] = ' https://teams.microsoft.com/l/abc ';
    expect(gs.get({ action: 'list', email: 'ana@fgv.br' }).links.porGrupo).toEqual({ 'AL G1': 'https://teams.microsoft.com/l/abc' });
  });

  it('a fórmula da Agenda_Teams usa ";" em planilhas pt_BR e "," em inglês', () => {
    const br = carregarCodeGs({}, 'pt_BR');
    (br.sandbox.configurar as () => void)();
    expect(br.abas.Agenda_Teams.linhas[1][15]).toBe(
      '=IFERROR(VLOOKUP($A2;Teams_Links!$A:$C;3;FALSE);IFERROR(VLOOKUP($I2;Teams_Links!$B:$C;2;FALSE);""))',
    );
    const en = carregarCodeGs({}, 'en_US');
    (en.sandbox.configurar as () => void)();
    expect(en.abas.Agenda_Teams.linhas[1][15]).toBe(
      '=IFERROR(VLOOKUP($A2,Teams_Links!$A:$C,3,FALSE),IFERROR(VLOOKUP($I2,Teams_Links!$B:$C,2,FALSE),""))',
    );
  });

  it('abas Grupos_Lote antigas (sem a coluna LinkTeams) ganham o cabeçalho', () => {
    const gs = carregarCodeGs({});
    (gs.sandbox.configurar as () => void)();
    // versão anterior: só 6 colunas
    gs.abas.Grupos_Lote.linhas[0].length = 6;
    gs.get({ action: 'list' });
    expect(gs.abas.Grupos_Lote.linhas[0].slice(6)).toEqual(['NomeEventoTeams', 'LinkTeams']);
  });

  it('aceita a coluna de link com o nome antigo "LinkTeams (opcional)" (ou com espaço no fim)', () => {
    const gs = carregarCodeGs({});
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    gs.get({ action: 'list' });
    gs.abas.Grupos_Lote.linhas[0][7] = 'LinkTeams (opcional)';
    gs.abas.Grupos_Lote.linhas[1][7] = 'https://teams.microsoft.com/l/x';
    expect(gs.get({ action: 'list', email: 'ana@fgv.br' }).links.porGrupo['AL G1']).toBe('https://teams.microsoft.com/l/x');
    gs.abas.Grupos_Lote.linhas[0][7] = 'LinkTeams ';
    expect(gs.get({ action: 'list', email: 'ana@fgv.br' }).links.porGrupo['AL G1']).toBe('https://teams.microsoft.com/l/x');
  });

  it('o título na Agenda_Teams é o mesmo nome do evento (BANCA CNCA + grupo)', () => {
    const gs = carregarCodeGs({});
    (gs.sandbox.configurar as () => void)();
    expect(gs.abas.Agenda_Teams.linhas[1][1]).toBe('BANCA CNCA AL G1');
  });
});

describe('scripts/Code.gs — nomes separados por vírgula', () => {
  it('"JOAO LUIS, MARIA SILVA" vira dois nomes, na ordem dos e-mails separados por espaço', () => {
    const gs = carregarCodeGs({});
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-006'] });
    gs.get({ action: 'list' });
    const linhaAL6 = gs.abas.Grupos_Lote.linhas.find((l) => l[0] === 'AL G6')!;
    linhaAL6[4] = 'teste@gmail.com teste2@gmail.com';
    linhaAL6[5] = 'JOAO LUIS, MARIA SILVA';
    expect(gs.get({ action: 'list', email: 'ana@fgv.br' }).candidatos['AL G6']).toEqual([
      { nome: 'JOAO LUIS', email: 'teste@gmail.com' },
      { nome: 'MARIA SILVA', email: 'teste2@gmail.com' },
    ]);
  });
});

describe('scripts/Code.gs — consulta do candidato', () => {
  it('devolve só o horário, a banca e o link do próprio e-mail (sem notas nem avaliadores)', () => {
    const gs = carregarCodeGs({ CONSULTA_CANDIDATOS: 'aberta' });
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-006'] });
    gs.get({ action: 'list' });
    const linha = gs.abas.Grupos_Lote.linhas.find((l) => l[0] === 'AL G6')!;
    linha[4] = 'c1@x.com; c2@x.com';
    linha[5] = 'Carla Souza; Diego Lima';
    linha[7] = 'https://teams.microsoft.com/l/al6';
    gs.post({
      action: 'salvarAvaliacao',
      avaliacao: { ...ficha(), slotId: 'SLOT-006', grupo: 'AL G6', emailCandidato: 'c1@x.com' },
    });
    const r = gs.get({ action: 'candidato', email: ' C1@X.com ' });
    expect(r).toEqual({
      ok: true,
      bancas: [
        {
          slotId: 'SLOT-006', grupo: 'AL G6', nome: 'Carla Souza', dia: '14/12', semana: 'segunda',
          horario: '10h10-11h10', banca: 'B', nomeEvento: 'BANCA CNCA AL G6', linkTeams: 'https://teams.microsoft.com/l/al6',
        },
      ],
    });
    expect(JSON.stringify(r)).not.toMatch(/ana@fgv\.br|Ana Lima|totalPontos|apto/i);
  });

  it('e-mail que não está em nenhum grupo volta sem bancas; e-mail inválido dá erro', () => {
    const gs = carregarCodeGs({ CONSULTA_CANDIDATOS: 'aberta' });
    expect(gs.get({ action: 'candidato', email: 'ninguem@x.com' })).toEqual({ ok: true, bancas: [] });
    expect(gs.get({ action: 'candidato', email: 'xx' }).ok).toBe(false);
  });

  it('sem CONSULTA_CANDIDATOS = aberta, a consulta fica encerrada', () => {
    const gs = carregarCodeGs({});
    expect(gs.get({ action: 'candidato', email: 'c1@x.com' })).toEqual({ ok: false, error: 'Consulta encerrada.' });
  });
});

describe('scripts/Code.gs — segurança', () => {
  let gs: ReturnType<typeof carregarCodeGs>;

  beforeEach(() => {
    gs = carregarCodeGs({ ADMIN_TOKEN: 'segredo' });
    (gs.sandbox.configurar as () => void)();
    gs.abas.Candidatos.linhas.push(['AL G1', 'Cand Um', 'cand1@x.com']);
  });

  it('texto que começa com = + - @ é gravado como texto, não como fórmula', () => {
    gs.post({ action: 'reserve', nome: '=IMPORTXML("http://x.com";"//a")', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    const reserva = gs.abas.Reservas.linhas[1];
    expect(reserva[9]).toBe('\'=IMPORTXML("http://x.com";"//a")');
    gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ observacoes: '+HYPERLINK("http://x.com")', avaliadorNome: '@Ana' }) });
    const linha = gs.abas.Avaliacoes.linhas[1];
    expect(linha[6]).toBe("'@Ana");
    expect(linha[16]).toBe('\'+HYPERLINK("http://x.com")');
    const agenda = gs.abas.Agenda_Teams.linhas.find((l) => l[0] === 'SLOT-001')!;
    expect(String(agenda[9]).startsWith("'=")).toBe(true);
  });

  it('recusa e-mail que começa com caractere de fórmula e textos longos demais', () => {
    expect(gs.post({ action: 'reserve', nome: 'Ana Lima', email: '=a@fgv.br', slotIds: ['SLOT-001'] }).error).toBe('E-mail inválido.');
    expect(gs.post({ action: 'reserve', nome: 'A'.repeat(121), email: 'ana@fgv.br', slotIds: ['SLOT-001'] }).error).toMatch(/Nome muito longo/);
    gs.post({ action: 'reserve', nome: 'Ana Lima', email: 'ana@fgv.br', slotIds: ['SLOT-001'] });
    const longa = gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ observacoes: 'x'.repeat(2001) }) });
    expect(longa.error).toMatch(/Observações muito longas/);
    expect(gs.post({ action: 'salvarAvaliacao', avaliacao: ficha({ observacoes: 'x'.repeat(2000) }) }).ok).toBe(true);
  });

  it('bloqueia a senha da coordenação por 15 minutos após 10 erros', () => {
    for (let i = 0; i < 10; i++) expect(gs.post({ action: 'resultados', token: `chute${i}` }).error).toBe('Não autorizado.');
    expect(gs.post({ action: 'resultados', token: 'segredo' }).error).toMatch(/Muitas tentativas/);
    expect(gs.post({ action: 'delete', id: 'x', token: 'segredo' }).error).toMatch(/Muitas tentativas/);
  });

  it('senha certa continua funcionando depois de poucos erros', () => {
    gs.post({ action: 'resultados', token: 'errada' });
    expect(gs.post({ action: 'resultados', token: 'segredo' }).ok).toBe(true);
  });
});
