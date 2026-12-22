# Progresso
Leia este arquivo no início de cada sessão e atualize-o ao final de cada etapa.

**Última atualização:** 21/12/2026
**Situação:** etapa 4 (importação por foto) implementada e testada; aguardando a avaliação do usuário.

## Etapas
| Etapa | Situação |
|---|---|
| 0. Análise e plano | Concluída e aprovada |
| 1. Estrutura, SQLite, testes, acesso pela LAN | Concluída; celular confirmado pelo usuário |
| Teste isolado do Audiveris | Concluído; faltam fotos de câmera |
| 2. Motor musical e editor básico | Concluída |
| 3. Pista, partitura sincronizada e áudio | Concluída e aprovada |
| 4. Importação fotográfica e OMR | Implementada; aguardando avaliação do usuário |
| 5. Biblioteca completa, histórico e teoria | Próxima, depende de aprovação |
| 6. Refinamento, acessibilidade, backup, instalação | Pendente |

## Decisões aprovadas pelo usuário (21/12/2026)
- Incluir o "4 baixo" (6 semitons) na digitação.
- Só a primeira posição na primeira versão; as demais aparecem como indisponíveis.
- Importar também MusicXML. PDF fica para depois.
- PIN simples para acesso pela rede, sem contas.
- Testar o Audiveris antes da etapa 4, com músicas de Natal.

- Requisito reforçado: ao enviar uma foto, tudo deve ser preenchido automaticamente, restando só conferir. Vale para a etapa 4.

## Decisões técnicas
- Motor musical único em TypeScript puro, em `frontend/src/musica`. O backend armazena e valida.
- Fonte de verdade: eventos no banco. O arquivo original e o MusicXML recebido são imutáveis.
- 10080 ticks por semínima. `event.onset_ticks` é relativo ao compasso; `tempo_change.tick` é absoluto.
- O banco recusa nota cuja grafia não corresponda ao MIDI.
- Migrações em SQL numerado com `PRAGMA user_version`, sem ORM. Tabelas de digitação, revisões, prática e importação entram com suas etapas.
- O servidor escuta só em 127.0.0.1, ::1 e no IP da rede local, nunca em 0.0.0.0, por causa da VPN.
- O computador não pede PIN. Aparelhos liberados recebem um cookie de 180 dias. Cinco erros bloqueiam novas tentativas por 60 s.
- Host e Origin são conferidos, para outros sites não usarem o navegador contra a API local.
- Notação estática entra na etapa 2, para o editor; a sincronização fica na etapa 3.
- Imagens passarão por tratamento antes do Audiveris (ver `experimentos/omr/RESULTADOS.md`).

- Digitação: menor custo na sequência inteira. Prefere corda solta ao 4 normal, evita trocas de corda (mais ainda em notas rápidas) e usa a grafia para decidir entre 3 alto e 4 baixo. Pesos em `musica/digitacao.ts`; ainda não avaliados por um professor.
- Editor: o compasso está sempre completo, e o que sobra vira pausa. Operações puras em `musica/edicao.ts`; seleção, atalhos e desfazer em `editor/estado.ts`.
- Salvar envia a partitura inteira com a revisão de origem; revisão antiga recebe 409, sem sobrescrever.
- OpenSheetMusicDisplay 3.0.0 adotado, carregado só ao abrir uma partitura (386 kB compactados).
- Navegação por `#/rota`, sem biblioteca de rotas.

- Treino: `treino/transporte.ts` é o relógio, baseado no tempo do áudio, e não conhece Web Audio; `treino/som.ts` é a saída. A pista e a partitura só perguntam a posição, já descontada a latência informada pelo navegador.
- O som é agendado 0,3 s à frente. Mudar velocidade, trecho ou posição cancela o agendado e retoma do mesmo ponto.
- Timbre sintetizado (dente de serra filtrado, com vibrato). Amostras reais dependem de licença adequada.
- Pista: na horizontal, Mi em cima; na vertical, Sol à esquerda. Preferências de treino em `localStorage`, por aparelho, e não na tabela `setting`.
- O usuário decidiu fazer a etapa 3 antes da 4.

- Importação: cada foto é tratada e lida em três versões, porque nenhum ajuste vence sempre. `backend/app/reconhecimento.py` cuida da imagem e do Audiveris; `importacoes.py`, da fila (uma importação por vez), que sobrevive a reinícios.
- `musica/importar.ts` lê o MusicXML, compara as leituras compasso a compasso e escolhe a mais coerente. Todo conserto (barra perdida, figura sobrando, clave falsa, fórmula deduzida) gera aviso.
- Nada entra na biblioteca antes de o usuário salvar a revisão. O aviso some quando o compasso é corrigido ou marcado como certo.
- Arquivos em `dados/importacoes/<id>/`, com nomes internos fixos. Apagar a partitura apaga também o original.
- Audiveris e dados de texto são baixados por `instalar-reconhecimento.cmd`, com hash conferido, sem instalação no Windows.

## Verificado na etapa 4
- 45 testes do backend, 68 da interface e do motor, e checagem de tipos.
- As três imagens do usuário, pela aplicação: todas as alturas, durações e pausas corretas (66/66, 100/100 e 117/117), com 0, 2 e 5 compassos marcados para conferir. As 11 ligaduras de O Holy Night também.
- As mesmas imagens com foto **simulada** (perspectiva, sombra, desfoque, ruído): 66/66, 97/100 e 101/117. Todos os compassos com erro ficaram marcados; em O Holy Night foram marcados 18 de 27.
- No Chrome, em cópia isolada: envio, espera, revisão, correção, salvar, treinar, celular de 390 px, arquivo inválido, foto sem pauta e MusicXML.
- Instalador do reconhecimento testado do zero.
- **Não verificado:** foto tirada com câmera de verdade e envio a partir de um celular real.

## Limitações da importação
- Só uma melodia: de acordes fica a nota mais aguda; de várias vozes, pautas ou partes, uma só. Tudo é avisado.
- Repetições, arcadas, dinâmicas, articulações, apojaturas e cifras não são importadas. Ritornelos são avisados, mas a música toca uma vez.
- O dedo impresso na partitura não é lido; a digitação vem do motor.
- Sem andamento escrito, usa 72 BPM. Sem modo escrito, maior ou menor é deduzido pela última nota.
- Sem PDF e sem manuscritos. Um erro repetido nas três leituras, em compasso que fecha, passa sem aviso.

## Verificado na etapa 3
- 50 testes da interface e do motor, entre eles: 1000 repetições sem deriva, compassos simples e compostos, anacruse, mudança de andamento, prolongamento, pausa e troca de velocidade.
- No Chrome, música inteira a 150%: notas exatamente na grade do andamento; o texto da nota troca em até 35 ms após o som, sem piorar com o tempo.
- Loop, pausa, passo a passo, celular em pé (390 px) e deitado (844×390).
- **Não verificado:** som e atraso em um celular real, fones Bluetooth e qualidade do timbre ao ouvido.

## Limitações do treino
- Repetições da partitura (ritornelos) não são expandidas porque o modelo ainda não as representa.
- Se o navegador informar mal a latência, a pista pode adiantar em fones Bluetooth. Se acontecer, criar um ajuste manual.

## Verificado na etapa 2
- 28 testes do backend, 37 da interface e do motor (inclui os exemplos do MUSIC_ENGINE.md) e checagem de tipos.
- No Chrome, em cópia isolada: abrir, clicar em nota, criar em 6/8, tercina, salvar e reabrir, digitação manual, conflito entre janelas, confirmação ao sair, apagar e toque em tela de 390 px.
- Corrigido um erro da etapa 1: pedidos simultâneos podiam falhar porque o SQLite prendia a conexão a uma thread.

## Limitações do editor
- A fórmula de compasso só é escolhida ao criar ou na revisão da importação. Sem criar anacruse, repetições, acordes ou outras claves.
- Quiálteras: só tercinas de figuras iguais. Mudanças de andamento no meio da música são preservadas, mas não editáveis.
- Revisões antigas ficam guardadas, mas ainda não há tela para restaurá-las.
- No celular, a pauta sai da tela ao usar as ferramentas mais abaixo; rever na etapa 6.

## Verificado na etapa 1
- 11 testes do backend, 4 da interface e checagem de tipos passando.
- Servidor real: página e biblioteca idênticas pelo endereço local e pelo da rede; 401 sem PIN; endereço da VPN recusado.
- Telas conferidas no Chrome em 1280×720 e 500×800.

## Pendências e problemas conhecidos
- Aviso do Starlette nos testes: `httpx` será substituído por `httpx2`. Sem efeito hoje.
- HTTP no celular: sem AudioWorklet, manter tela ligada nem PWA.
- Mudanças de aba ou bloqueio de tela pausam o treino, de propósito.

## Ambiente
- Windows 11, Node.js 26.15.1, Python 3.14.11, Git.
- Audiveris 5.11.0 extraído em `ferramentas/` (fora do repositório), sem instalação no sistema.
- Seu Python fica em `%LOCALAPPDATA%\Programs\Python\Python314`.

## Próximos passos
1. Usuário: importar as três imagens e, se possível, uma foto de papel tirada com o celular.
2. Etapa 5: favoritos, histórico, retomada e teoria, após aprovação.
