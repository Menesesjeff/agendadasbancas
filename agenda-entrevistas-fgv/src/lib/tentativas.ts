/** Espera assíncrona (substituível nos testes). */
export const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Executa `fn`; se falhar, tenta de novo após cada espera de `esperasMs`
 * (ex.: [2000, 4000] = até 3 tentativas). Repassa o último erro se todas falharem.
 */
export async function comNovasTentativas<T>(
  fn: () => Promise<T>,
  {
    esperasMs = [2000, 4000],
    aoTentarDeNovo,
    esperar = dormir,
  }: { esperasMs?: number[]; aoTentarDeNovo?: (tentativa: number) => void; esperar?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  let ultimoErro: unknown;
  for (let i = 0; i <= esperasMs.length; i++) {
    if (i > 0) {
      aoTentarDeNovo?.(i + 1);
      await esperar(esperasMs[i - 1]);
    }
    try {
      return await fn();
    } catch (e) {
      ultimoErro = e;
    }
  }
  throw ultimoErro;
}
