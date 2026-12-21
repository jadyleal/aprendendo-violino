# Progresso
Leia este arquivo no início de cada sessão e atualize-o ao final de cada etapa.

**Última atualização:** 21/12/2026
**Situação:** etapa 1 implementada; falta confirmar o acesso com um celular de verdade.

## Etapas
| Etapa | Situação |
|---|---|
| 0. Análise e plano | Concluída e aprovada |
| 1. Estrutura, SQLite, testes, acesso pela LAN | Implementada; falta o teste no celular |
| Teste isolado do Audiveris | Concluído com fotos simuladas; faltam fotos reais |
| 2. Motor musical e editor básico | Próxima |
| 3. Pista, partitura sincronizada e áudio | Pendente |
| 4. Importação fotográfica e OMR | Pendente |
| 5. Biblioteca completa, histórico e teoria | Pendente |
| 6. Refinamento, acessibilidade, backup, instalação | Pendente |

## Decisões aprovadas pelo usuário (21/12/2026)
- Incluir o "4 baixo" (6 semitons) na digitação.
- Só a primeira posição na primeira versão; as demais aparecem como indisponíveis.
- Importar também MusicXML. PDF fica para depois.
- PIN simples para acesso pela rede, sem contas.
- Testar o Audiveris antes da etapa 4, com músicas de Natal.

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

## Verificado na etapa 1
- 11 testes do backend, 4 da interface e checagem de tipos passando.
- Servidor real: página e biblioteca idênticas pelo endereço local e pelo da rede; 401 sem PIN; endereço da VPN recusado.
- Telas conferidas no Chrome em 1280×720 e 500×800.

## Pendências e problemas conhecidos
- **Acesso pelo celular não testado.** Exige executar `liberar-firewall.ps1` como administrador. Os testes de rede partiram do próprio computador.
- Aviso do Starlette nos testes: `httpx` será substituído por `httpx2`. Sem efeito hoje.
- HTTP no celular: sem AudioWorklet, manter tela ligada nem PWA.
- Fones Bluetooth atrasam o som em relação à pista; avaliar na etapa 3.

## Ambiente
- Windows 11, Node.js 26.15.1, Python 3.14.11, Git.
- Audiveris 5.11.0 extraído em `ferramentas/` (fora do repositório), sem instalação no sistema.
- OpenSheetMusicDisplay 3.0.0 é o candidato para notação; Verovio é a alternativa.

## Próximos passos
1. Usuário: testar no celular e, se possível, tirar de 3 a 5 fotos reais de partituras.
2. Etapa 2: tipos musicais, ticks, compassos, ligaduras, digitação automática e manual, editor e partitura estática.
