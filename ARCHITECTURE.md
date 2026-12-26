# Arquitetura proposta
Decisões técnicas sugeridas, sujeitas a validação pelo Claude. As já validadas e seus motivos estão em PROGRESS.md.
- Estrutura: `backend/app` (API e banco), `frontend/src` (interface; motor musical em `musica`), `experimentos` (avaliações fora da aplicação).
- Frontend responsivo: React, TypeScript e Vite; Canvas ou SVG para a pista; OpenSheetMusicDisplay como candidato para notação.
- Backend local: Python/FastAPI, SQLite e arquivos locais. Audiveris (Java) como candidato a OMR, via subprocesso isolado, exportando MusicXML. Validar instalação, licenças e compatibilidade antes de integrar.
- Web Audio API para metrônomo e referência sintetizada; timbre de violino se houver amostras com licença adequada.
- API para importar, consultar, editar, salvar partituras e sessões. Processamento OMR assíncrono com status, erros e limites de arquivo.
- Computador ligado e servidor ativo; celular acessa IP local na mesma rede. Restringir firewall à rede confiável; não expor à internet. HTTP local pode limitar instalação PWA e microfone; a mesma porta atende também HTTPS, com certificado próprio, para o microfone no celular.
- Sem APIs pagas, contas ou hospedagem obrigatória. Não prometer sincronização offline: dados centralizados no computador.
- Validar arquivos por conteúdo e tamanho, usar nomes internos, impedir traversal e execução de comandos via entrada. Backup/exportação dos dados.
