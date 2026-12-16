# Contexto do projeto — Agenda das Bancas (FGV DGPE)

> Resumo para continuar o projeto em outra conversa ou ferramenta de IA (Gemini, ChatGPT, Claude…).
> Copie este arquivo inteiro como primeira mensagem e acrescente, no final, o que quer fazer.
> A IA não acessa o repositório nem a planilha. Para pedir uma mudança de código, cole junto o arquivo que quer alterar.

Faço parte da coordenação de um processo seletivo da FGV DGPE (CNCA). Criei com ajuda de IA um sistema para organizar
as entrevistas: os **avaliadores** reservam as bancas e avaliam os candidatos, os **candidatos** consultam o próprio horário
e a **coordenação** acompanha tudo e gera o ranking.

## 1. Onde está
- **App dos avaliadores:** <https://menesesjeff.github.io/agendadasbancas/>
- **Página dos candidatos:** <https://menesesjeff.github.io/agendadasbancas/candidato> (redireciona para `#/candidato`)
- **Repositório:** <https://github.com/Menesesjeff/agendadasbancas>. O app fica na pasta `agenda-entrevistas-fgv/`.
- **Publicação:** o GitHub Actions (`.github/workflows/agenda-fgv-pages.yml`) publica a cada push na `main`. Quando o disparo automático falha (`startup_failure`), rode o workflow manualmente em *Actions → Run workflow*.
- **Planilha:** Google Sheets "Agenda das Bancas Via APP". O script (Apps Script) fica dentro dela.
- **Instalação no celular (PWA):** no iPhone, *Compartilhar → Adicionar à Tela de Início*. No Android, botão **"Instalar App no Celular"**.

## 2. Stack
React 18 + TypeScript + Tailwind CSS 4 + Vite 6. Testes com Vitest (13 arquivos, **144 testes**). Excel com SheetJS (`xlsx`).
Backend: Google Apps Script (`scripts/Code.gs`) publicado como App da Web.

| Arquivo | Conteúdo |
|---|---|
| `src/data/grade.ts` | grade exata dos 100 slots |
| `src/lib/regras.ts` | regras de reserva |
| `src/lib/avaliacao.ts` | ficha de avaliação, situação das bancas, ranking |
| `src/lib/senha.ts` | hash SHA-256 da senha da coordenação |
| `src/lib/tentativas.ts` | nova tentativa automática (página do candidato) |
| `src/services/sincronizador.ts`, `appsScript.ts` | sincronização com a planilha e fila offline |
| `src/services/exportacao.ts` | exportação XLSX/CSV |
| `src/components/MinhasBancas.tsx` | bancas do avaliador e ficha de avaliação |
| `src/components/PaginaCandidato.tsx` | consulta do candidato |
| `src/components/Coordenacao.tsx`, `ResultadosRanking.tsx` | Área da Coordenação |
| `src/config.ts` | URL do Apps Script e verificação da senha |
| `scripts/Code.gs` | backend (Apps Script) |

## 3. Grade
5 dias (14/12 segunda a 18/12 sexta de 2026) × 5 faixas (`09h00-10h00`, `10h10-11h10`, `14h00-15h00`, `15h10-16h10`, `16h20-17h20`)
× 4 bancas simultâneas (A–D) = **100 bancas** (`SLOT-001` a `SLOT-100`).
- **D1:** Alagoas AL G1–G17 e Acre AC G1–G3
- **D2:** Piauí PI G1–G20
- **D3 a D5:** Sergipe SE G1–G55 e 5 bancas "Livre"

Cada banca tem 2 avaliadores e até 5 candidatos.

## 4. Regras de reserva
- O avaliador pode marcar vários horários.
- No máximo **1 banca por faixa horária no mesmo dia**.
- No máximo **2 avaliadores por banca** (200 vagas no total). O servidor também valida, com `LockService`.
- Nome completo e e-mail válidos são obrigatórios.
- Ao reservar, o avaliador recebe um e-mail de confirmação. Na remoção, nenhum e-mail é enviado.

## 5. App dos avaliadores
- Navegação no topo: **Grade de Bancas | Minhas Bancas**.
- **Grade de Bancas:** visão por dia ou semana inteira, filtros, resumo da seleção e envio.
- **Minhas Bancas:**
  - mostra só as bancas que já têm candidatos; as que ainda não têm ficam recolhidas em "Mostrar N bancas ainda sem candidatos";
  - cada banca mostra o colega de dupla, os candidatos, o botão "Entrar na Sala Teams" e a ficha de avaliação;
  - aviso no topo da ficha: *"Prezado(a) avaliador(a): conversem e cheguem a um consenso com sua dupla antes de registrar. Só um de vocês preenche e salva a ficha, assim ninguém sobrescreve a avaliação do colega."*
- **Ficha de avaliação:** presença, chave do vídeo (1–4), 5 critérios (0–3, total até 15), parecer (apto, apto com ressalva ou não apto) e observações.
  - "Apto com ressalva" obriga o avaliador a explicar a ressalva em Observações (o app e o script validam).
  - Ausente = 0 pontos e não apto.
  - Basta **um** avaliador da dupla salvar. Há uma linha por `Grupo + EmailCandidato`; salvar de novo edita a linha.
- Cada avaliador só recebe do servidor os candidatos e as avaliações das próprias bancas.

## 6. Página dos candidatos
- **Status: encerrada.** A página mostra só "A consulta de bancas está encerrada." Para reabrir: `consultaCandidatoAberta: true` em `src/config.ts` e a propriedade `CONSULTA_CANDIDATOS = aberta` no Apps Script.
- Título: **"Consulte sua banca de entrevista"**. O candidato digita o e-mail e vê dia, horário, grupo, banca, nome da reunião e o botão do Teams (ou o aviso de que o link vem no convite).
- Não mostra notas nem dados de outras pessoas.
- Se a planilha demorar, tenta de novo sozinha (3 tentativas, mensagem "Consultando… tentando de novo").
- Os candidatos **não** usam o app dos avaliadores.

## 7. Área da Coordenação (rodapé do app)
- Protegida por senha forte. O código guarda só o **hash SHA-256** (`src/lib/senha.ts`); `VITE_ADMIN_PASSWORD` substitui a senha no deploy. **Nunca coloque a senha neste arquivo, no repositório ou na planilha.**
- A propriedade `ADMIN_TOKEN` do Apps Script tem **a mesma senha**. Ela protege a remoção de reservas e libera os resultados.
- Sub-aba **Reservas & Ocupação:** indicadores, mapa de ocupação, Excel `Agenda_Entrevistas_FGV_DGPE.xlsx` (abas `Reservas` e `Matriz_Vagas`), CSV, filtros e remoção.
- Sub-aba **Resultados & Ranking:** indicadores (avaliados, pendentes, presentes, ausentes, aptos, aptos com ressalva, não aptos), filtros por UF, grupo e status, e ranking (aptos, depois aptos com ressalva, depois não aptos; dentro de cada grupo, pontos e depois chave do vídeo). Exporta `Resultados_Ranking_FGV_DGPE.xlsx` (abas `Ranking_Consolidado` e `Avaliacoes_Detalhadas`).

## 8. Planilha
Abas (o `Code.gs` cria as que faltarem):
- **Instruções:** primeira aba, explica o uso e traz o link da página do candidato.
- **Reservas:** preenchida pelo app. Apagar as linhas a partir da 2 limpa o app.
- **Grupos_Lote:** uma linha por grupo, já listada. É aqui que a coordenação trabalha:
  - A Grupo, B Dia, C Horario, D Banca (preenchidas);
  - E `EmailsCandidatos`: os 5 e-mails na mesma célula (separados por espaço, vírgula, ponto e vírgula ou quebra de linha);
  - F `NomesCandidatos (opcional)`: os nomes na mesma ordem;
  - G `Avaliadores`: fórmula, lê da aba Reservas (pode ocultar);
  - H `NomeEventoTeams`: fórmula `="BANCA CNCA "&A2`;
  - I `Convidados`: fórmula com os e-mails de avaliadores e candidatos, para colar no convite do Teams;
  - J `LinkTeams`: link da reunião criada manualmente no Teams.
- **Avaliacoes:** preenchida pelo app (oculta).
- **Teams_Links** e **Agenda_Teams:** auxiliares, podem ficar ocultas. **Candidatos:** alternativa antiga à Grupos_Lote (oculta).
- A planilha está em português, então as fórmulas usam `;` como separador.

## 9. Fluxo de ponta a ponta
1. Os avaliadores reservam as bancas no app.
2. A coordenação distribui os candidatos (inscritos via Google Forms) e cola e-mails e nomes na aba Grupos_Lote.
3. A coordenação cria as reuniões no Teams com o nome e os convidados da planilha e cola o link na coluna J.
4. Os candidatos consultam o horário na página do candidato.
5. No dia, a dupla avalia em consenso e um dos dois salva a ficha em Minhas Bancas.
6. A coordenação acompanha o ranking e exporta o Excel.

## 10. Decisões tomadas
- Sem Power Automate: as reuniões do Teams são criadas à mão.
- Sem e-mails extras de aviso (só a confirmação de reserva).
- Sem botão de teste de microfone na página do candidato.
- Sem cache no script (só cerca de 100 candidatos).

## 11. Cuidados
- O script grava textos que começam com `=`, `+`, `-` ou `@` como texto puro (não vira fórmula), limita nome a 120 e Observações a 2.000 caracteres, e bloqueia a senha da coordenação por 15 minutos após 10 erros seguidos.
- Para atualizar o script: *Implantar → Gerenciar implantações → Editar → Nova versão* (mantém a URL). **"Nova implantação" muda a URL.**
- **Nunca apague a planilha**: o script está dentro dela.
- O repositório precisa continuar **público** para o GitHub Pages gratuito funcionar.
- Renomear o repositório muda o link, e quem instalou o app precisa instalar de novo.
- O acesso é pelo e-mail digitado, sem login. Ao fim do processo, baixe os Excel e arquive a implantação do script.

---

**Próximo passo que quero fazer:** _[escreva aqui]_
