# Teste do Audiveris 5.11.0 (21/12/2026)
**Conclusão:** viável, desde que a foto seja tratada antes e o usuário revise o resultado.

As fotos são **simuladas** (perspectiva leve, sombra, desfoque, ruído e JPEG aplicados à imagem limpa). Falta testar fotos reais, com papel curvado, reflexos e mãos tremendo.

Notas corretas na melodia (primeira página, nota mais aguda da primeira pauta):

| Partitura | Imagem limpa | Foto sem tratamento | Foto tratada: altura | Foto tratada: altura e duração |
|---|---|---|---|---|
| Jingle Bells (refrão) | 51/51 | falhou | 51/51 | 44/51 |
| Noite Feliz | 46/46 | sem resposta em 90 s | 44/46 | 43/46 |
| O Holy Night (canto e piano) | 38/38 | sem resposta em 90 s | 30/38 | 20/38 |

Nas imagens limpas, altura e duração tiveram o mesmo resultado. Cada leitura levou de 10 a 17 s, com quatro em paralelo.

A edição de 1857 de Jingle Bells (página 2, digitalizada e tratada) gerou um arquivo com 10 ataques na primeira pauta. Não há gabarito, então a precisão não foi medida.

## Imagens do usuário (etapa 4)
São três imagens digitais de baixa resolução, não fotos de câmera. Eventos com altura e duração corretas, incluindo pausas:

| Leitura | Brilha Brilha | Jingle Bells | O Holy Night |
|---|---|---|---|
| 20 px, Lanczos com nitidez | 66/66 | 97/100 | 117/117, com 3 notas a mais |
| 20 px, cúbica | 66/66 | 100/100 | 101/117 |
| 24 px, Lanczos com nitidez | 66/66 | 100/100 | 102/117 |
| **As três comparadas pela aplicação** | **66/66** | **100/100** | **117/117** |
| Comparadas, com foto simulada | 66/66 | 97/100 | 101/117 |

Nenhum ajuste vence sempre, e por isso a aplicação lê três versões e compara. O gabarito foi transcrito das imagens à mão, e as regras foram desenvolvidas com estas mesmas imagens: o resultado em outras partituras pode ser pior.

## O que a etapa 4 precisa fazer
- Trocar transparência por branco: o Audiveris não encontrou as pautas em um PNG transparente.
- Reduzir imagens grandes: o limite é 20 milhões de pixels, abaixo do que muitos celulares produzem.
- Corrigir perspectiva e sombra e ajustar a pauta para 20 px entre linhas.
- Impor tempo limite e encerrar também os processos filhos.
- Deixar o usuário escolher a pauta: arranjos com piano trazem várias.
- Destacar durações na revisão, pois erram mais que as alturas.

## Fontes
- Refrão de Jingle Bells: Wikimedia Commons, "Jingle Bells refrain vector.svg", domínio público.
- Jingle Bells, edição de 1857: Wikimedia Commons, "The One Horse Open Sleigh - 2.GIF", domínio público.
- Noite Feliz: Mutopia, GruberFX/stille_nacht, domínio público.
- O Holy Night: Mutopia, AdamA/minuit_chretiens, domínio público.

As amostras ficam em `ferramentas\amostras`, fora do repositório. Os PDFs foram convertidos em PNG a 300 DPI e o SVG foi baixado como PNG.
