# Progresso
Leia este arquivo no início de cada sessão e atualize-o ao final de cada etapa.

**Última atualização:** 26/12/2026
**Situação:** primeira versão completa. Trilha do método (etapa 15) pronta. Afinador (etapa 14) implementado e testado com som sintético; falta o violino real. Código publicado em github.com/jadyleal/aprendendo-violino.

## Etapas
| Etapa | Situação |
|---|---|
| 0. Análise e plano | Concluída e aprovada |
| 1. Estrutura, SQLite, testes, acesso pela LAN | Concluída; celular confirmado pelo usuário |
| Teste isolado do Audiveris | Concluído; faltam fotos de câmera |
| 2. Motor musical e editor básico | Concluída |
| 3. Pista, partitura sincronizada e áudio | Concluída e aprovada |
| 4. Importação fotográfica e OMR | Concluída e aprovada |
| 5. Biblioteca completa, histórico e teoria | Concluída e aprovada |
| Mudança de tom (pedido em 22/12/2026) | Concluída e aprovada |
| 6. Refinamento, acessibilidade, backup, instalação; excluir músicas | Implementada; aguardando avaliação do usuário |
| Abrir por ícone, em janela própria (pedido em 22/12/2026) | Implementada; aguardando avaliação do usuário |
| Leitor de fotos mais preciso e conferência por linha (pedido em 22/12/2026) | Implementada; aguardando avaliação do usuário |
| Conferência por setores, com destaque na foto, e menu da nota (pedido do usuário) | Implementada; aguardando avaliação do usuário |
| Notas agudas: escrita acima do Si5 e leitura de partituras como A Primavera (pedido em 25/12/2026) | Implementada; aguardando avaliação do usuário |
| Dedo e posição para notas acima do Si5, com prioridade à primeira posição (pedido em 25/12/2026) | Implementada; aguardando avaliação do usuário |
| 7. Gravação com avaliação, pêndulo, atalhos e fundo de espaço (pedido em 25/12/2026) | Implementada; falta validar com violino real |
| 8. Pista em 3D, treino em tela cheia e recompensas (aprovada em 26/12/2026) | Implementada; aguardando avaliação do usuário |
| 9. Biblioteca em galáxia, menu de nave e saltos entre telas (aprovada em 26/12/2026) | Implementada; aguardando avaliação do usuário |
| 10. Teoria como constelação (aprovada em 26/12/2026) | Implementada; aguardando avaliação do usuário |
| 11. Violino em 3D com o lugar do dedo (aprovada em 26/12/2026) | Implementada; falta conferir as medidas em um violino real |
| 12. Endereço seguro (HTTPS) para o microfone no celular (Android) | Implementada; falta validar em um celular real |
| 13. Redesenho com universo 3D em todas as telas (pedido em 26/12/2026) | Implementada; aguardando avaliação do usuário |
| 14. Afinador (pedido em 26/12/2026) | Implementada; falta testar com violino real |
| 15. Trilha do método Suzuki: níveis e lições (pedido em 26/12/2026) | Implementada; falta usar com violino real |

## Decisões aprovadas pelo usuário (21/12/2026)
- Incluir o "4 baixo" (6 semitons) na digitação.
- Só a primeira posição na primeira versão. **Mudou em 25/12/2026:** a primeira tem prioridade e, quando a nota não cabe nela, o app usa a posição alta possível.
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

- Importação: cada foto é tratada e lida em várias versões, porque nenhum ajuste vence sempre. `backend/app/reconhecimento.py` cuida da imagem e do Audiveris; `importacoes.py`, da fila (uma importação por vez), que sobrevive a reinícios.
- `musica/importar.ts` lê o MusicXML, compara as leituras compasso a compasso e escolhe a mais coerente. Todo conserto (barra perdida, figura sobrando, clave falsa, fórmula deduzida) gera aviso.
- Nada entra na biblioteca antes de o usuário salvar a revisão. O aviso some quando o compasso é corrigido ou marcado como certo.
- Arquivos em `dados/importacoes/<id>/`, com nomes internos fixos. Apagar a partitura apaga também o original.
- Audiveris e dados de texto são baixados por `instalar-reconhecimento.cmd`, com hash conferido, sem instalação no Windows.

- Histórico: cada visita ao treino é uma sessão com identificador criado no aparelho e reenviada a cada 15 s, ao pausar e ao fechar a página. Só conta o tempo tocando; no passo a passo, até 15 s entre notas. Menos de 5 s não é gravado. Meia hora parado inicia outra sessão.
- Retomada: vale o compasso em que o último treino da música parou, em qualquer aparelho. Terminar a música volta ao começo.
- O histórico sobrevive à partitura apagada, com o título copiado. Registra prática, nunca acertos ao tocar.
- Teoria: explicações do trecho e respostas dos exercícios são calculadas pelo motor (`musica/teoria.ts`, `musica/exercicios.ts`), não escritas à mão. O placar dos exercícios vale só para a visita.
- Estrelas da teoria: cinco certas seguidas acendem a lição; errar antes disso zera a contagem, e depois de acesa ela não apaga. Fica no banco (`lesson`, migração 006), igual em todos os aparelhos e incluída na cópia de segurança. Nenhuma lição fica trancada. Escalas ganhou exercício próprio, para seguir a mesma regra.
- Escalas geradas entram na biblioteca como partituras comuns; pedir a mesma de novo abre a que já existe.

- Mudança de tom: calculada na interface (`musica/transposicao.ts`) a partir da original; o banco guarda só a escolha. Regras em MUSIC_ENGINE.md.
- Tonalidade provável: só é sugerida quando 10% ou mais da duração está fora da escala escrita. Primeiro a escala precisa comportar as notas; o perfil de Krumhansl-Kessler decide entre as restantes. É estimativa, e o usuário confirma.

- Exclusão: confirmação única em `frontend/src/exclusao.ts`, usada na biblioteca, na página da música e no editor. É definitiva; o histórico de treino fica.
- Cópia de segurança: só pelo computador. Sem PIN nem aparelhos liberados. Ao restaurar, o arquivo é conferido por inteiro (nomes, integridade, estrutura do banco) antes de qualquer mudança; o estado atual é guardado em `dados/copias`; uma falha no meio devolve tudo ao que era.
- `iniciar.cmd` abre o navegador; `iniciar.ps1` sozinho não abre, para testes. Se o aplicativo já estiver aberto, `iniciar.cmd` só abre a página.

- Janela própria: `app.janela`, aberto por `pythonw` (sem console), prepara com `iniciar.ps1 -SoPreparar`, liga o servidor escondido e abre o Chrome ou o Edge em modo aplicativo, com perfil em `dados/janela`. O fim da janela é o fim desse perfil (`lockfile`). O servidor é o mesmo `python.exe`, para a regra do firewall continuar valendo.
- Desligamento por `POST /api/aplicativo/encerrar`, só do computador. Com celular ativo nos últimos 10 minutos ou foto em leitura, o usuário escolhe; se preferir manter, `vida.py` desliga quando tudo parar. Servidor aberto por `iniciar.cmd` nunca é desligado pela janela.
- Um `.exe` completo (sem Python nem Node) foi adiado: só compensa para distribuir a outras pessoas.
- A janela própria tem perfil separado: as preferências de treino do navegador não passam para ela.

## Notas agudas: decisões e verificação
- O editor escreve até o Mi7. Antes, os botões e teclas das notas paravam no Si5, o fim da primeira posição. A letra digitada vira a nota mais próxima da anterior, em toda a extensão: depois de Lá5, Dó é o Dó6.
- Até o Si5, a digitação é sempre na primeira posição. Acima dele, vai à corda Mi em posição alta (`DEDO_UM` em `digitacao.ts`), com a posição escrita na pista e sob a pauta ("3ª"; "1ª" na volta). Notas agudas seguidas ficam na mesma posição quando dá. As regras seguem o molde da primeira posição e foram conferidas por testes, não por um professor.
- Na mudança de tom, a oitava evita primeiro notas impossíveis e depois notas fora da primeira posição.
- Causa principal dos erros de leitura: linhas suplementares e barras de colcheia eram confundidas com linhas da pauta, e o aplicativo entortava uma imagem reta ao tentar aplainá-la. Agora a pauta é seguida pelo conjunto de cinco linhas, sem saltos.
- São quatro versões por linha, duas em cinza e duas em preto e branco, mais a página inteira. O preto e branco separa melhor as barras de semicolcheia; o cinza preserva imagens pequenas. `VERSAO_LEITOR` 4.
- Quando nenhuma leitura fecha um compasso, as durações de várias podem se completar; sempre com aviso. Também ficam marcados: altura divergente em linha suplementar, compasso em que nada foi lido e linha sem armadura reconhecida.
- Medido: 458 de 474 compassos certos nas quatro partituras anteriores (antes, 426), nenhum errado sem marca. A Primavera (35 compassos): 27 na imagem do usuário, contra 18 antes, todos os erros marcados. Detalhes em `experimentos/omr/RESULTADOS.md`.
- 81 testes do backend, 182 da interface e checagem de tipos. No Chrome, em cópia isolada: enviar A Primavera (37 s), corrigir para Ré♯6 e Mi6, salvar e abrir no treino; testes de importação e de setores repetidos.
- Corrigida uma falha antiga: uma tercina mal lida, cortada entre dois compassos, interrompia a importação inteira.
- **Limitações:** trinados, mordentes e outros enfeites não são importados nem editáveis. Nesta imagem, várias cabeças de Si5 estão desenhadas quase sobre a linha do Lá5 e são lidas como Lá5; nas versões simuladas (foto e curva), três desses compassos passaram sem marca em cada uma.

## Conferência por setores: decisões e verificação
- Setor é um grupo de até 4 compassos seguidos da mesma linha da foto (`musica/setores.ts`). O setor aberto fica marcado na foto original e ampliado acima da pauta, que mostra só ele. Tocar em outro trecho da foto abre aquele setor.
- A posição na foto vem da largura de cada compasso na leitura (MusicXML) e do lugar de cada linha (`linhas.json`), levado de volta à foto original mesmo quando ela está torta. É aproximada: a borda pode ficar um pouco fora da barra de compasso.
- `Compasso.setor` existe só na tela e é retirado ao salvar. MusicXML também é conferido por setores, sem foto.
- Menu da nota (`componentes/MenuNota.tsx`), só na conferência; o editor comum segue com a barra de ferramentas: mudar nota e duração, adicionar antes ou depois, trocar por pausa, remover. O compasso continua sempre completo: a nota nova usa a pausa seguinte ou divide o tempo da nota escolhida; ao remover, as seguintes avançam e sobra pausa no fim.
- `VERSAO_LEITOR` 3: fotos lidas antes precisam de **Ler a foto de novo** para ter o destaque.
- 79 testes do backend, 174 da interface e checagem de tipos. A precisão da leitura não mudou (426 de 474). No Chrome, em cópia isolada: percurso completo no Jingle Bells de 88 compassos (11 setores com dúvida de 27), foto torta simulada, MusicXML, salvar e celular de 390 px; acessibilidade sem violações.
- **Limitação:** o que foi conferido e corrigido só é guardado ao salvar; recarregar a página antes disso recomeça a conferência.
- **Não verificado:** foto de câmera de verdade e celular real.

## Leitor de fotos: decisões e verificação
- A foto é recortada em linhas, e cada uma é lida sozinha em quatro versões (eram três até 25/12/2026); outra leitura, da página inteira, traz título e andamento. Antes, um erro no começo contaminava a página, e "Violin"/"Vln." virava duas partes, com perda de uma.
- Pauta só é aceita onde há cinco linhas igualmente espaçadas. Pautas ligadas, como no piano, seguem o método antigo.
- Cada linha é relida na clave de Sol. A armadura é decidida por votação entre leituras e linhas vizinhas. Mudança de fórmula é deduzida pela soma das durações. Tudo o que é consertado fica marcado.
- Um compasso só fica sem marca se duas leituras limpas concordam sem outra leitura limpa contra, ou se três concordam. Vozes ou acordes sobrepostos nunca contam como leitura limpa.
- Fotos lidas pela versão anterior oferecem **Ler a foto de novo** (`VERSAO_LEITOR` em `importacoes.py`).
- Medido em quatro partituras, em imagem limpa, foto simulada e papel curvo simulado: 426 de 474 compassos certos, contra 216 no método anterior. Compassos errados sem marca: 0, contra 42. Detalhes em `experimentos/omr/RESULTADOS.md`.
- 78 testes do backend, 165 da interface e checagem de tipos. No Chrome, em cópia isolada: importação, conferência por linha, ler de novo, salvar e celular de 390 px; acessibilidade sem violações.
- **Não verificado:** fotos de câmera de verdade. As regras foram ajustadas com estas mesmas partituras; em outras, o resultado pode ser pior.

## Verificado na janela própria
- 73 testes do backend, 155 da interface e do motor, e checagem de tipos.
- Ciclo real na cópia isolada, com o Chrome: abrir, segundo clique, fechar uma de duas janelas, desligar ao fechar a última, servidor derrubado por fora, foto em leitura e reabrir durante a espera. Nenhum processo sobrou.
- Com o Edge, abrir e fechar. Abre em cerca de 2,3 s e desliga em 1,3 s neste computador.
- Se o iniciador for encerrado à força, o servidor fica ligado; o próximo clique no ícone o reaproveita e o desliga ao fechar.
- **Não verificado:** a versão nova de `criar-atalho.cmd` e um celular real conectado ao fechar.

## Verificado na etapa 6
- 69 testes do backend, 155 da interface e do motor, e checagem de tipos. Inclui cópias danificadas, alheias, de versão mais nova e com nomes maliciosos.
- axe-core (WCAG 2.2 AA e boas práticas) nas dez telas principais, em 1280 e 390 px: nenhuma violação. Encontrou duas no treino, corrigidas. Não substitui um teste com leitor de tela.
- No Chrome, em cópia isolada: excluir, cancelar, baixar, recusar arquivo ruim, restaurar, navegação por teclado e pauta sempre visível no editor em 390 px. Testes das etapas 2 a 5 e da mudança de tom repetidos.
- Atalho criado em pasta de teste; abertura do navegador testada com um programa substituto.
- **Não verificado:** instalação em outro computador, leitor de tela e celular real.

## Verificado na mudança de tom
- 60 testes do backend, 153 da interface e do motor, e checagem de tipos. Inclui as 30 escalas em todos os tons: intervalos, grafia e digitação.
- No Chrome, em cópia isolada com banco da etapa 5: migração, correção de Jingle Bells para Lá maior, escolha do tom, troca durante o treino sem parar, volta ao original e tela de 390 px. Testes das etapas 2 a 5 repetidos.
- **Não verificado:** celular real e o som ao ouvido.

## Verificado na etapa 5
- 59 testes do backend, 116 da interface e do motor, e checagem de tipos. Inclui as 30 escalas: intervalos, extensão e digitação.
- No Chrome, em cópia isolada: gravação ao pausar e ao fechar a aba, retomada, passo a passo, favorita e histórico depois de reiniciar o servidor, os cinco exercícios e telas de 390 px sem rolagem lateral. Testes das etapas 2, 3 e 4 repetidos.
- **Não verificado:** celular real; textos de teoria ainda não revistos por um professor.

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
- Sem PDF e sem manuscritos. Um erro repetido em duas leituras limpas, em compasso que fecha, pode passar sem aviso.

## Etapa 15: trilha do método
- **Direitos autorais:** o PDF do usuário fica em `dados/metodo/livro.pdf`, fora do Git. O repositório tem só textos e exercícios próprios e melodias tradicionais ou em domínio público, conferidas nota a nota com o livro. As peças de S. Suzuki não são transcritas: o leitor as tira do PDF, no computador da pessoa.
- Dez níveis, um por volume, na ordem do livro e sem travas. O nível 1 é detalhado (30 lições); os demais têm um grupo só, com um texto curto por peça.
- As lições apontam para páginas de uma digitalização específica, de 285 páginas. Outro PDF é recusado, para não mostrar página errada.
- Estrelas medidas pelo microfone na música inteira (90% das notas avaliadas), no tom original: 80% certas a 75% da velocidade, 80% a 100% e 95% a 100%. “Marcar como pronta” é a palavra da pessoa e aparece separada do que foi medido.
- Recorte pequeno (menos de um quarto da página) vai colado na folha seguinte: sozinho, com uma pauta, o leitor errou a clave e o tom. Título e autor vêm da lição, e não da leitura.
- As variações do Brilha e o Perpetual Motion em Ré estão no livro só no começo (“etc.”). A primeira virou exercício de notas dobradas; a segunda usa a mudança de tom.
- No menu, Aprender ocupou o lugar de Teoria, que agora se abre por ali: seis itens é o limite em 360 px.
- **Verificado:** 271 testes da interface e 94 do backend. No Chrome, com som sintético: lição do começo às três estrelas, gravação abaixo da meta sem estrela, Allegro lido do livro e conferido até o treino, celular de 360 px e acessibilidade.
- **Precisão do leitor no livro:** Allegro, Lightly Row, Judas Macabeu e The Happy Farmer sem erro; Minuetos 1 e 3 com erros só em compassos marcados para conferir. Na Gigue do volume 7, todos os 9 setores ficaram com dúvida: peças avançadas pedem conferência atenta.
- **Não verificado:** uso com violino real e a leitura das demais peças dos volumes 2 a 10.
- Limites: ritornelos e “etc.” não são expandidos; a cópia de segurança leva o andamento das lições, mas não o PDF.

## Etapa 14: afinador
Pedido do usuário em 26/12/2026.
- Menu **Afinar** (`telas/Afinador.tsx`). `afinador/afinacao.ts` faz as contas, sem microfone nem tela; `useAfinador.ts` liga o microfone. Nada é gravado, guardado nem enviado.
- Usa o mesmo detector do treino, com janela de 85 ms e a partir de 95 Hz, para ler corda frouxa. O ponteiro é a mediana de nove leituras; afinada é ficar a até 5 centésimos por 0,6 s. A marca cai se a corda sair do lugar.
- **Não aconselha quando não sabe:** entre duas cordas, pergunta qual foi; se a pessoa escolheu Mi e tocou Lá, avisa. Assim não manda apertar a corda errada.
- Duas cordas vizinhas soando juntas parecem uma terceira, mais grave (Lá e Mi viram um Lá3). O medidor reconhece pelos harmônicos que faltam e ignora.
- Cravelha acima de 50 centésimos de distância, microafinador abaixo. Sentido de giro (violino em pé, de frente: para longe aperta; microafinador horário aperta) conferido pela geometria e em duas fontes: violinspiration.com e dummies.com.
- Som de referência sem vibrato por corda. Enquanto ele toca, o microfone não mede, para não dar o próprio aplicativo por afinado. Funciona também no celular sem endereço seguro.
- Cenário `cravelhas`: a cravelha da corda da vez, com a seta do sentido, e a corda vibrando conforme o volume real. No modelo do violino, as cordas agora chegam às cravelhas pela boca da caixa.
- Verificado com som sintético: erro menor que 1 centésimo nas quatro cordas, dentro e fora do lugar; no Chrome, os conselhos, a troca de corda, permissão negada e desligar o microfone ao sair.
- **Não verificado:** violino, microfone e celular reais.

## Etapa 13: universo 3D em todas as telas
Pedido: o app ainda tinha "cara de site", simples, sem 3D nem animações com profundidade.
- **Um só desenho 3D fica atrás de tudo** (`frontend/src/universo/`): nebulosa em três profundidades, estrelas em volume e câmera que segue o mouse. Ao trocar de tela, o objeto antigo passa pela câmera e o novo vem do fundo.
- **Um cenário por tela, com dados reais:** portal com uma folha por arquivo (importar, leitura e PIN); violino com pauta, sinais da armadura e pulsos no andamento (criar); um cristal por dia treinado (progresso); o planeta da música em órbita (página e editor) e o pouso nele (treino, em que o chão só anda enquanto a música toca); a estrela da lição (teoria).
- A tela pede o cenário com `useCenario` e reserva o lugar com `Vitrine`. O objeto acompanha a rolagem e o tamanho.
- Planetas e sol são calculados na placa de vídeo (`astros.ts`): o mesmo planeta aparece nítido na galáxia e no chão do treino.
- Interface: vidro com espessura, painéis que inclinam com o mouse, teclas que afundam, menu de esferas. Letras Unbounded e Figtree (licença OFL), guardadas no projeto. O dourado passou a ser a cor da ação principal; as quatro cores continuam só das cordas.
- Importar também aceita arrastar arquivos para a tela.
- **Leveza:** a qualidade baixa sozinha se os quadros demoram (sem brilho difuso, depois com menos pixels). "Reduzir brilho e animações" congela tudo; sem WebGL, ficam o fundo plano e as barras.
- **Corrigido no caminho:** a nebulosa em um programa só congelava a primeira abertura por 8 s; em duas passadas e com preparo em segundo plano, a tela aparece em cerca de 2 s com o navegador zerado. A redução de qualidade ignorava os quadros mais lentos.
- Verificado: 230 testes da interface e 87 do backend; axe em 10 telas, no computador e em 390 px; 60 quadros/s em todas as telas na RTX 3060; gravação com 26 de 26 certas e 6 de 6 erros achados.
- **Não verificado:** celular real e computador só com placa integrada.
- Commits: autoria com o endereço anônimo do GitHub, a pedido do usuário. O histórico foi reescrito antes do primeiro envio.

## Etapa 12: microfone no celular
- HTTP e HTTPS na mesma porta (`porta_dupla.py`): o primeiro byte da conexão diz qual é. Assim o endereço antigo continua valendo e o firewall não muda. O IP de quem liga é preservado, porque é ele que decide se o PIN é pedido.
- Certificado feito no computador (`certificado.py`, biblioteca `cryptography`, Apache/BSD), um por endereço, válido por 5 anos, em `dados/certificado/`, fora da cópia de segurança. Não é autoridade certificadora: instalar uma no celular daria ao arquivo da chave poder sobre qualquer site. O preço é o aviso do Chrome, que o usuário aceita à mão.
- Sem o certificado (falha ao criar), o aplicativo abre normalmente, só sem o endereço seguro.
- No celular em http, Gravar abre o passo a passo. Durante o treino em https, a tela não apaga (`useTelaLigada`).
- Testado: os dois jeitos na mesma porta, PIN, conexões caladas ou estragadas, certificado recusado para outro endereço; no Chrome em formato de celular, gravação com um Ré contínuo ouvido como Ré4.
- **Não verificado:** celular Android real, inclusive o aviso do Chrome, a qualidade do microfone e o atraso do som. No computador, o Kaspersky bloqueia o endereço https nos navegadores, então a passagem pelo aviso não pôde ser testada aqui.

## Etapa 11: violino em 3D
- Medidas reais de um violino 4/4, em milímetros (`violino/medidas.ts`): corda de 328, tampo ao cavalete 195, espelho de 270. O lugar do dedo é calculado pela física da corda (afinação igual), não desenhado à mão; um teste confere que o som do lugar marcado é o da nota escrita.
- O modelo é feito por contas (`modelo.ts`), sem arquivo de terceiros. Sol à esquerda, como quem toca vê. Sem trastes nem marcas no braço.
- No treino aparece só com pista 3D e tela de 1100 px ou mais, e pode ser escondido. Sem 3D, a lição e a página da música mostram um braço plano nas mesmas medidas.
- No Chrome, em cópia isolada: 61 quadros por segundo com pista e violino juntos, gravação com os mesmos resultados de antes, acessibilidade, 390 px.
- **Não verificado:** medidas em um violino real (variam uns 2 mm; violinos menores, 3/4 ou 1/2, têm outras distâncias) e computador sem placa de vídeo dedicada.

## Etapa 10: constelação da teoria
- `constelacao/pontos.ts` guarda o caminho (o "f" do violino) e a conta do brilho; `cena.ts` desenha; `MapaConstelacao.tsx` põe um link de verdade sobre cada estrela. O desenho mede os painéis e ocupa só a faixa livre.
- No Chrome, em cópia isolada: acender com cinco seguidas, zerar ao errar, estrela acesa ao voltar, arrastar sem abrir lição, acessibilidade, 390 px em pé e 844×390 deitado, lista sem 3D, 60 quadros por segundo.
- **Não verificado:** celular real.

## Etapa 9: galáxia
- `galaxia/orbitas.ts` decide lugar, tamanho, brilho e cor (puro, testado); `cena.ts` desenha; `MapaGalaxia.tsx` põe um botão de verdade sobre cada planeta, para funcionar com teclado e leitor de tela.
- Cor = tom, tamanho = compassos, brilho = tempo de treino (cheio com 1 h), anel = favorita. A ordem escolhida vai do sol para fora; a busca apaga os outros planetas.
- A lista continua a um botão, é lembrada em cada aparelho e é usada sem WebGL. Importações, celular e cópia de segurança ficam na gaveta "Base".
- Salto entre telas em `Salto.tsx`: 0,6 s por cima da tela, sem atrasar a navegação. Desligado com "Reduzir brilho e animações".
- **Verificado:** 60 quadros por segundo com 15 músicas no computador do usuário; teclado, arraste, busca, 390 px, acessibilidade (axe). **Não verificado:** celular real e bibliotecas com centenas de músicas.

## Etapa 8: pista em 3D
- `three` (MIT, gratuita), carregada só ao abrir o treino. `cena.ts` desenha; `Pista3D.tsx` a liga ao React com o mesmo relógio da pista plana.
- Sem WebGL, ou se a placa de vídeo falhar no meio, volta sozinho à pista plana. Em telas de toque, usa menos detalhe e menos partículas.
- `recompensas.ts`: sequência de acertos e estrelas (60%, 80%, 95%, com ao menos 8 notas julgadas). Só vêm da gravação; nota incerta não soma nem quebra a sequência.
- `iniciar.ps1` agora instala bibliotecas novas da interface quando `package-lock.json` muda; antes, só na primeira vez.
- **Verificado:** 60 quadros por segundo no computador do usuário gravando (RTX 3060); telas de 1440, 390 e 844 px. **Não verificado:** fluidez em celular real.

## Etapa 7: gravação e avaliação
- `afinador.ts` acha a altura, `avaliacao.ts` julga e `gravacao.ts` guarda o som: os três são puros e testados sem microfone. `microfone.ts` captura por AudioWorklet no mesmo relógio do treino; `Transporte.passagens` diz que trecho da música soava em cada instante.
- Nada é enviado nem salvo: a gravação vive na tela, com opção de baixar o `.wav`. Limite de 15 minutos; as pausas não são gravadas.
- Atalhos: Espaço, R, < e > (também vírgula e ponto), G. Depois de um clique, o foco sai do botão para Espaço sempre pausar.
- Fundo: estrelas desenhadas uma vez e movidas só por CSS. "Reduzir brilho e animações" para o fundo e o pêndulo (ficam as luzes dos tempos).
- **Verificado:** altura com erro menor que 5 centésimos em som sintético; no Chrome, com a saída do aplicativo ligada à entrada, 26 de 26 notas certas, 6 de 6 erros plantados achados, 0 certas em silêncio; pausa, recomeço e permissão negada.
- **Não verificado:** violino e microfone de verdade. As tolerâncias (30 centésimos, 0,12 s, volume mínimo) podem precisar de ajuste.
- **Limitações:** não separa notas repetidas; não avalia cordas duplas, arco nem timbre; outra voz ou música no ambiente atrapalha.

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
1. Usuário: experimentar a conferência por setores, o leitor novo e a etapa 6; se possível, importar uma foto de papel tirada com o celular e ouvir o som nele.
2. Usuário: gravar com o violino e dizer onde a avaliação discorda do que tocou.
3. Itens do futuro (histórico de acertos, PDF, repetições) dependem de novo pedido.
