# Aprendendo Violino
Aplicação pessoal para aprender violino, inspirada em jogos musicais. Roda no computador e pode ser aberta no celular pela mesma rede.

**Hoje funciona:** biblioteca no computador e no celular, partitura com corda e dedo de cada nota (primeira posição sempre que possível; as mais altas só para notas acima do Si5), importação por foto ou MusicXML, editor para criar e corrigir músicas, treino com pista em 3D, som, metrônomo com pêndulo e gravação pelo microfone, que mostra as notas certas e erradas, afinador, trilha de lições na ordem do método Suzuki, favoritas, mudança de tom, histórico de treino, teoria com exercícios e cópia de segurança. O andamento está em [PROGRESS.md](PROGRESS.md).

## Requisitos
Windows, [Python](https://www.python.org/downloads/) 3.14 e [Node.js](https://nodejs.org) 26. São gratuitos: baixe, instale com as opções padrão e siga em frente. Se faltar algum, `iniciar.cmd` avisa.

## Iniciar
Uma única vez, dê dois cliques em `criar-atalho.cmd`. Ele baixa o que falta (precisa de internet) e cria o ícone **Aprendendo Violino** na área de trabalho.

Depois, é só abrir por esse ícone. O aplicativo aparece em janela própria e desliga quando você a fecha. Se o celular tiver usado o aplicativo há pouco, ou se uma foto estiver sendo lida, ele pergunta antes de desligar. A janela própria precisa do Chrome ou do Edge, que já vem no Windows.

Se algo der errado, o registro fica em `dados\aplicativo.log`. O modo antigo continua disponível: `iniciar.cmd` mostra o console e abre http://localhost:8000 no navegador. Para encerrar, feche o console.

Opções: `iniciar.cmd -Porta 8001` e `iniciar.cmd -SomenteLocal` (sem acesso pelo celular).

## Abrir no celular
1. Uma única vez, abra o PowerShell **como administrador**. Ele abre em outra pasta, então use o caminho completo do script, trocando `PASTA` pela pasta deste projeto:
   `powershell -ExecutionPolicy Bypass -File "PASTA\liberar-firewall.ps1"`
2. Com o celular na mesma rede, abra o endereço mostrado na biblioteca do computador.
3. Digite o PIN. O aparelho fica liberado por 180 dias.

O celular só funciona enquanto o aplicativo estiver aberto no computador. Se o endereço do computador mudar, reinicie a aplicação. Se ela escolher a rede errada, defina a variável de ambiente `VIOLINO_IP_LAN`. Para desfazer a liberação: `liberar-firewall.ps1 -Remover`.

O endereço comum é HTTP, sem criptografia: use apenas em redes de confiança e não exponha à internet.

### Gravar pelo celular
No celular, abra uma música para treinar e toque em **Gravar**. O aplicativo mostra o passo a passo: abrir o endereço seguro (o mesmo, com `https`), tocar em **Avançado** e em **Ir para… (não seguro)**, e permitir o microfone. O aviso aparece porque o certificado é feito pelo seu computador, sem empresa que o assine. Aceite-o só para este endereço.

Um antivírus pode bloquear o endereço `https`, como o Kaspersky faz nos navegadores do próprio computador. Lá ele não é necessário: use sempre `http://localhost:8000` ou o ícone.

## Importar uma foto
Na primeira vez, dê dois cliques em `instalar-reconhecimento.cmd` (baixa cerca de 125 MB; não instala nada no Windows).

1. Na biblioteca, clique em **Importar foto** e escolha a imagem. No celular, dá para fotografar na hora. Várias páginas formam uma música só, na ordem escolhida.
2. Espere a leitura, que costuma levar menos de um minuto por página.
3. Confira por setores, que são trechos de até quatro compassos. O setor aberto fica marcado em laranja na foto e ampliado acima da pauta; os que têm dúvida ficam em vermelho. Toque em uma nota para mudar a altura ou a duração, adicionar outra ou remover. Depois, clique em **Setor certo** para ir ao próximo com dúvida. Também dá para tocar direto em um trecho da foto. Termine antes de fechar ou recarregar a página: a conferência só é guardada ao salvar.
4. Clique em **Salvar na biblioteca**.

Funciona melhor com partituras impressas de uma melodia só, fotografadas de frente, em foco e sem sombras. A leitura pode errar mesmo onde não há aviso. Não lê manuscritos nem PDF. Arquivos MusicXML (`.musicxml`, `.xml`, `.mxl`) entram pelo mesmo botão e não precisam do reconhecimento.

## Afinar
Abra **Afinar** no menu, clique em **Ligar microfone** e toque uma corda solta por vez. O ponteiro mostra se ela está grave ou aguda, e o violino mostra qual cravelha girar e para que lado. No meio, em dourado, está afinada.
- O aplicativo descobre a corda sozinho. Se ela for nova ou estiver muito frouxa, escolha qual é antes.
- **Ouvir** toca o som certo da corda, para afinar de ouvido.
- O Lá de referência é 440 Hz. Mudá-lo vale também para o treino.

No celular, o microfone precisa do endereço seguro, como em **Gravar pelo celular**.

## Treinar
Abra uma música e clique em **Treinar**. A nota deve ser tocada quando o começo dela chega à linha branca.
- **Contínuo:** a música corre no andamento escolhido, de 25% a 150%. Espaço toca e pausa, ← e → mudam de compasso e Home recomeça.
- **Passo a passo:** você avança nota a nota, com espaço, → ou tocando na pista.
- Dá para repetir um trecho, esconder a partitura e ajustar melodia e metrônomo separadamente. As preferências ficam em cada aparelho.

O som é sintetizado, não uma gravação de violino. O aplicativo não ouve nem avalia o que você toca. O treino pausa se você trocar de aba ou bloquear o celular.

Ao voltar, a música continua do compasso em que você parou, mesmo em outro aparelho. **Progresso** mostra o tempo treinado por dia e por música.

## Mudar o tom
Na página da música ou no treino, escolha em **Tocar no tom**. Notas, dedos, cordas e som mudam juntos, e a escolha fica guardada para aquela música. A partitura original não muda: para voltar, escolha a opção marcada como **(original)**. A edição é sempre no tom original.

Se aparecer o aviso de que as notas parecem estar em outra tonalidade, confira e corrija antes: o tom pedido é calculado a partir dela.

## Violino em 3D
No treino, em tela larga, o violino ao lado da pista acende o lugar do dedo; o anel marca a próxima nota. Dá para esconder em **Ajustes**. Na página da música, abra **Ver no violino**. Em Teoria, **Cordas e dedos** mostra o lugar de cada dedo, com a distância da pestana em um violino inteiro (4/4).

## Teoria
**Teoria** explica notas, cordas e dedos, ritmo, compassos, tonalidade e escalas, com exercícios. Cada lição é uma estrela da constelação: ela acende com 5 respostas certas seguidas e não apaga mais. Em Escalas, escolha a tonalidade e clique em **Salvar e treinar**. Dentro de uma música, abra **Entender este trecho** para a explicação da nota selecionada.

## Editar
Abra uma música e clique em **Editar**, ou crie uma em **Nova partitura**. Escolha a duração, escreva as notas pelos botões ou pelo teclado (A a G) e salve. Os atalhos estão na própria tela. O que sobra do compasso vira pausa. Se a música tiver sido salva em outro aparelho, a aplicação avisa em vez de sobrescrever.

## Excluir uma música
Clique em **Excluir** na biblioteca ou na página da música e confirme. A música e o original importado são apagados para sempre; o tempo treinado continua em **Progresso**.

## Trilha do método
Em **Aprender** há dez níveis, na ordem dos volumes do método Suzuki. As lições com músicas em domínio público já vêm prontas para treinar. Para ver as páginas e trazer as outras peças, adicione o seu PDF (volumes 1 a 10 em um arquivo de 285 páginas) nessa tela, pelo computador. O livro não acompanha o projeto e fica só em `dados\metodo`. A cópia de segurança não o inclui.

## Cópia de segurança
No computador, no fim da biblioteca:
- **Baixar cópia** gera um arquivo `.zip` com músicas, originais e histórico. Guarde-o em outro lugar, como um pen drive.
- **Restaurar cópia** substitui tudo o que está no aplicativo pelo conteúdo do arquivo. Antes, o estado atual é guardado em `dados\copias` (ficam os 5 mais recentes), e pode ser restaurado do mesmo jeito.

O PIN e os celulares liberados não vão na cópia. As preferências de treino ficam em cada aparelho e também não.

## Mudar de computador
Encerre o aplicativo e copie a pasta do projeto, menos `backend\.venv`, que pertence ao computador antigo e é refeita. As músicas vão junto, na pasta `dados`. No outro computador, abra `criar-atalho.cmd`.

## Dados
As músicas ficam em `dados\violino.db` e os originais importados em `dados\importacoes`.

## Desenvolvimento
- Testes: `powershell -ExecutionPolicy Bypass -File .\testar.ps1`
- Interface com recarga automática: inicie a aplicação e, em outra janela, execute `npm run dev` em `frontend`.
- `backend\app\migrations`: migrações numeradas. Não altere uma já aplicada; crie a próxima.
- `experimentos\omr`: avaliação do Audiveris, separada da aplicação.
