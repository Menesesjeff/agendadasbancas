import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ehPaginaCandidato, PaginaCandidato } from '../src/components/PaginaCandidato';
import { ClienteAppsScript, type BancaCandidato } from '../src/services/appsScript';

const banca: BancaCandidato = {
  slotId: 'SLOT-006', grupo: 'AL G6', nome: 'Carla Souza', dia: '14/12', semana: 'segunda',
  horario: '10h10-11h10', banca: 'B', nomeEvento: 'BANCA CNCA AL G6', linkTeams: 'https://teams.microsoft.com/l/al6',
};

async function consultarCom(resposta: BancaCandidato[] | Error, email = 'carla@x.com') {
  const consultar = vi.fn(async () => {
    if (resposta instanceof Error) throw resposta;
    return resposta;
  });
  render(<PaginaCandidato consultar={consultar} esperasMs={[1, 1]} aberta />);
  fireEvent.change(screen.getByPlaceholderText('nome@exemplo.com'), { target: { value: email } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Consultar meu horário' }));
    await new Promise((r) => setTimeout(r, 30));
  });
  return consultar;
}

describe('página de consulta do candidato', () => {
  it('abre pelo endereço #/candidato', () => {
    expect(ehPaginaCandidato('#/candidato')).toBe(true);
    expect(ehPaginaCandidato('#candidatos')).toBe(true);
    expect(ehPaginaCandidato('')).toBe(false);
    expect(ehPaginaCandidato('#/outra')).toBe(false);
  });

  it('mostra dia, horário, grupo, banca, nome do evento e o botão do Teams', async () => {
    const consultar = await consultarCom([banca]);
    expect(consultar).toHaveBeenCalledWith('carla@x.com');
    expect(screen.getByText('Olá, Carla!')).toBeTruthy();
    expect(screen.getByText('Segunda-feira, 14/12')).toBeTruthy();
    expect(screen.getByText('10h10 às 11h10')).toBeTruthy();
    expect(screen.getByText('AL G6')).toBeTruthy();
    expect(screen.getByText('BANCA CNCA AL G6')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Entrar na Sala Teams/ }).getAttribute('href')).toBe('https://teams.microsoft.com/l/al6');
  });

  it('sem link ainda: explica que o link chega pelo convite', async () => {
    await consultarCom([{ ...banca, linkTeams: '' }]);
    expect(screen.queryByRole('link', { name: /Entrar na Sala Teams/ })).toBeNull();
    expect(screen.getByText(/será enviado no convite por e-mail/)).toBeTruthy();
  });

  it('e-mail não encontrado, erro de conexão e e-mail inválido', async () => {
    await consultarCom([]);
    expect(screen.getByText('Ainda não encontramos uma banca para este e-mail.')).toBeTruthy();
  });

  it('erro de conexão mostra aviso', async () => {
    await consultarCom(new Error('rede'));
    expect(screen.getByRole('alert').textContent).toMatch(/Não foi possível consultar/);
  });

  it('e-mail inválido não consulta', async () => {
    const consultar = await consultarCom([banca], 'carla');
    expect(consultar).not.toHaveBeenCalled();
    expect(screen.getByText('Digite um e-mail válido.')).toBeTruthy();
  });

  it('cliente: chama action=candidato e ignora links que não são http(s)', async () => {
    const fetcher = vi.fn(async (url: string) => {
      expect(url).toContain('action=candidato&email=carla%40x.com');
      return new Response(JSON.stringify({ ok: true, bancas: [{ ...banca, linkTeams: 'javascript:alert(1)' }] }));
    });
    const r = await new ClienteAppsScript('https://script.google.com/x/exec', fetcher as unknown as typeof fetch).consultarCandidato(' Carla@X.com ');
    expect(r[0]).toMatchObject({ grupo: 'AL G6', linkTeams: '' });
  });
});

describe('nova tentativa automática', () => {
  it('comNovasTentativas: tenta de novo até dar certo, e desiste após as tentativas', async () => {
    const { comNovasTentativas } = await import('../src/lib/tentativas');
    const esperas: number[] = [];
    const esperar = async (ms: number) => void esperas.push(ms);
    let n = 0;
    const ok = await comNovasTentativas(async () => (++n < 3 ? Promise.reject(new Error('cheio')) : 'ok'), { esperar });
    expect(ok).toBe('ok');
    expect(n).toBe(3);
    expect(esperas).toEqual([2000, 4000]);
    await expect(comNovasTentativas(async () => Promise.reject(new Error('fora')), { esperar })).rejects.toThrow('fora');
  });

  it('a página tenta de novo sozinha e mostra o resultado sem erro para o candidato', async () => {
    let chamadas = 0;
    const consultar = vi.fn(async () => {
      chamadas++;
      if (chamadas < 3) throw new Error('Service invoked too many times');
      return [banca];
    });
    render(<PaginaCandidato consultar={consultar} esperasMs={[1, 1]} aberta />);
    fireEvent.change(screen.getByPlaceholderText('nome@exemplo.com'), { target: { value: 'carla@x.com' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Consultar meu horário' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(screen.getByText('Olá, Carla!')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('só mostra o aviso de erro depois das 3 tentativas', async () => {
    const consultar = vi.fn(async () => Promise.reject(new Error('rede')));
    render(<PaginaCandidato consultar={consultar} esperasMs={[1, 1]} aberta />);
    fireEvent.change(screen.getByPlaceholderText('nome@exemplo.com'), { target: { value: 'carla@x.com' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Consultar meu horário' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(consultar).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('alert').textContent).toMatch(/Não foi possível consultar/);
  });
});

describe('consulta encerrada', () => {
  it('mostra só o aviso, sem formulário e sem consultar a planilha', () => {
    const consultar = vi.fn();
    render(<PaginaCandidato consultar={consultar} aberta={false} />);
    expect(screen.getByText('A consulta de bancas está encerrada.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Consultar meu horário' })).toBeNull();
    expect(consultar).not.toHaveBeenCalled();
  });
});
