import { useState, type FormEvent } from "react";
import { CONFIG } from "../config";
import { emailValido } from "../lib/regras";
import { comNovasTentativas } from "../lib/tentativas";
import { armazenamentoLocal, CHAVES } from "../services/armazenamento";
import { ClienteAppsScript, type BancaCandidato } from "../services/appsScript";
import { LogoFGV } from "./Cabecalho";

const CHAVE_EMAIL = "fgv-agenda:email-candidato";

/** "#/candidato" abre a página de consulta do candidato; o resto é o app dos avaliadores. */
export function ehPaginaCandidato(hash: string): boolean {
  return /^#\/?candidat/i.test(hash);
}

const DIA_EXTENSO: Record<string, string> = {
  segunda: "Segunda-feira",
  terça: "Terça-feira",
  quarta: "Quarta-feira",
  quinta: "Quinta-feira",
  sexta: "Sexta-feira",
};

/** Consulta padrão: o mesmo Web App do Apps Script usado pelo resto do app. */
export async function consultarCandidatoPadrao(
  email: string,
): Promise<BancaCandidato[]> {
  const endpoint =
    armazenamentoLocal.ler<string | null>(CHAVES.endpoint, null) ??
    CONFIG.appsScriptUrl;
  if (!endpoint) return [];
  return new ClienteAppsScript(endpoint).consultarCandidato(email);
}

type Estado =
  | { tipo: "inicio" }
  | { tipo: "carregando"; tentativa: number }
  | { tipo: "resultado"; bancas: BancaCandidato[] }
  | { tipo: "erro"; mensagem: string };

/** Página pública (#/candidato): o candidato digita o e-mail e vê o horário da sua banca. */
export function PaginaCandidato({
  consultar = consultarCandidatoPadrao,
  esperasMs = [2000, 4000],
  aberta = CONFIG.consultaCandidatoAberta,
}: {
  consultar?: (email: string) => Promise<BancaCandidato[]>;
  /** Esperas entre as novas tentativas automáticas (padrão: 2 s e 4 s, até 3 tentativas). */
  esperasMs?: number[];
  /** false = consulta encerrada: a página mostra só um aviso, sem formulário. */
  aberta?: boolean;
}) {
  const [email, setEmail] = useState(() =>
    armazenamentoLocal.ler<string>(CHAVE_EMAIL, ""),
  );
  const [estado, setEstado] = useState<Estado>({ tipo: "inicio" });
  const [tocou, setTocou] = useState(false);
  const invalido = !emailValido(email);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setTocou(true);
    if (invalido) return;
    armazenamentoLocal.gravar(CHAVE_EMAIL, email.trim());
    setEstado({ tipo: "carregando", tentativa: 1 });
    try {
      // Muitos acessos ao mesmo tempo podem recusar uma consulta: tenta de novo sozinho antes de mostrar erro.
      const bancas = await comNovasTentativas(() => consultar(email), {
        esperasMs,
        aoTentarDeNovo: (tentativa) =>
          setEstado({ tipo: "carregando", tentativa }),
      });
      setEstado({ tipo: "resultado", bancas });
    } catch {
      setEstado({
        tipo: "erro",
        mensagem:
          "Não foi possível consultar agora. Verifique sua conexão e tente de novo.",
      });
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="safe-top">
        <div className="bg-fgv-escuro text-[11px] text-slate-300 sm:text-xs">
          <div className="mx-auto max-w-3xl truncate px-4 py-1.5">
            <strong className="text-white">FGV</strong> | Diretoria de
            Desenvolvimento da Gestão Pública e Políticas Educacionais
          </div>
        </div>
        <div className="bg-fgv-marinho text-white shadow-md">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4">
            <LogoFGV className="h-12 shrink-0 sm:h-14" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-widest text-sky-300 uppercase">
                Processo Seletivo · CNCA
              </p>
              <h1 className="text-xl leading-tight font-bold sm:text-2xl">
                Consulte sua banca de entrevista
              </h1>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        {!aberta ? (
          <div
            className="rounded-2xl bg-white p-5 text-sm text-slate-700 shadow-sm ring-1 ring-slate-200"
            role="status"
          >
            <p className="text-base font-semibold text-fgv-marinho">
              A consulta de bancas está encerrada.
            </p>
            <p className="mt-1">
              Em caso de dúvida, fale com a coordenação do processo seletivo.
            </p>
          </div>
        ) : (
          <>
            <form
              onSubmit={enviar}
              className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
              noValidate
            >
              <label className="block text-sm font-medium text-slate-700">
                Seu e-mail de inscrição
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@exemplo.com"
                  aria-invalid={tocou && invalido}
                  className={`mt-1 block w-full rounded-lg border bg-white px-3 py-3 text-base outline-none focus:ring-2 ${
                    tocou && invalido
                      ? "border-red-400 focus:ring-red-200"
                      : "border-slate-300 focus:border-fgv-azul focus:ring-sky-200"
                  }`}
                />
              </label>
              {tocou && invalido && (
                <p className="text-xs text-red-600">Digite um e-mail válido.</p>
              )}
              <button
                type="submit"
                disabled={estado.tipo === "carregando"}
                className="w-full rounded-lg bg-fgv-marinho px-4 py-3 text-sm font-bold text-white shadow hover:bg-fgv-azul disabled:opacity-60"
              >
                {estado.tipo === "carregando"
                  ? estado.tentativa > 1
                    ? "Consultando… tentando de novo"
                    : "Consultando…"
                  : "Consultar meu horário"}
              </button>
              <p className="text-xs text-slate-500">
                Use o mesmo e-mail informado na inscrição. Horários de Brasília.
              </p>
            </form>

            {estado.tipo === "erro" && (
              <p
                className="rounded-xl bg-red-50 p-4 text-sm text-red-700 ring-1 ring-red-200"
                role="alert"
              >
                {estado.mensagem}
              </p>
            )}

            {estado.tipo === "resultado" && estado.bancas.length === 0 && (
              <div
                className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200"
                role="status"
              >
                <p className="font-semibold">
                  Ainda não encontramos uma banca para este e-mail.
                </p>
                <p className="mt-1">
                  Confira se digitou o mesmo e-mail da inscrição. Se estiver
                  correto, os grupos podem ainda não ter sido divulgados: tente
                  novamente mais tarde ou fale com a coordenação.
                </p>
              </div>
            )}

            {estado.tipo === "resultado" &&
              estado.bancas.map((b) => (
                <article
                  key={b.slotId}
                  className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200"
                  aria-label="Sua banca"
                >
                  <header className={`uf-${b.grupo.split(" ")[0]} px-5 py-4`}>
                    <p className="text-xs font-semibold tracking-wide uppercase opacity-85">
                      Sua entrevista
                    </p>
                    <h2 className="text-xl font-extrabold">
                      {b.nome ? `Olá, ${b.nome.split(" ")[0]}!` : "Olá!"}
                    </h2>
                  </header>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 text-sm">
                    <div className="col-span-2 sm:col-span-1">
                      <dt className="text-xs text-slate-500">Data</dt>
                      <dd className="text-base font-bold text-fgv-marinho">
                        {DIA_EXTENSO[b.semana] ?? b.semana}, {b.dia}
                      </dd>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <dt className="text-xs text-slate-500">
                        Horário (Brasília)
                      </dt>
                      <dd className="text-base font-bold text-fgv-marinho">
                        {b.horario.replace("-", " às ")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Grupo</dt>
                      <dd className="font-semibold text-slate-800">
                        {b.grupo}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Banca</dt>
                      <dd className="font-semibold text-slate-800">
                        {b.banca}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-slate-500">
                        Nome da reunião no Teams
                      </dt>
                      <dd className="font-semibold text-slate-800">
                        {b.nomeEvento}
                      </dd>
                    </div>
                  </dl>
                  <div className="border-t border-slate-100 px-5 py-4">
                    {b.linkTeams ? (
                      <a
                        href={b.linkTeams}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow hover:bg-emerald-700"
                      >
                        <span aria-hidden>▶</span> Entrar na Sala Teams
                      </a>
                    ) : (
                      <p className="text-sm text-slate-600">
                        O link da sala do Teams será enviado no convite por
                        e-mail e também aparecerá aqui assim que for criado.
                      </p>
                    )}
                    <p className="mt-3 text-xs text-slate-500">
                      Entre na sala alguns minutos antes do horário, com câmera
                      e microfone funcionando.
                    </p>
                  </div>
                </article>
              ))}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} FGV DGPE · Processo Seletivo CNCA
      </footer>
    </div>
  );
}
