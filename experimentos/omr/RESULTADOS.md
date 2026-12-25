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

## Leitura linha por linha (22/12/2026)
Compassos com todas as alturas e durações certas. Entre parênteses, compassos errados que ficaram sem marca. "Foto" e "curva" são simuladas.

| Partitura | Imagem | Método anterior | Linha por linha | Marcados para conferir |
|---|---|---|---|---|
| Brilha Brilha (17) | limpa / foto / curva | 17 / 17 / 17 | 17 / 17 / 17 | 0 / 4 / 0 |
| Jingle Bells (27) | limpa / foto / curva | 27 / 27 / 4 | 27 / 27 / 27 | 0 / 2 / 1 |
| O Holy Night (26) | limpa / foto / curva | 26 / 15 / 2 | 26 / 17 / 17 | 0 / 18 / 18 |
| Jingle Bells (88) | limpa / foto / curva | 40 (29) / 9 (13) / 15 | 80 / 82 / 72 | 17 / 20 / 23 |

No método anterior, compassos que sumiam por inteiro não eram marcados e não entram na conta entre parênteses. O Holy Night tem só 564 px de largura; em foto simulada, faltam pixels para ler pontos e colchetes.

As regras foram desenvolvidas com estas mesmas quatro partituras. Não há medida em fotos de câmera nem em partituras novas.

## Notas agudas e preto e branco (25/12/2026)
Mesma medida, com o aplainamento corrigido e quatro versões por linha. Entre parênteses, errados sem marca.

| Partitura | Imagem | Antes | Agora |
|---|---|---|---|
| Brilha Brilha (17) | limpa / foto / curva | 17 / 17 / 17 | 17 / 17 / 17 |
| Jingle Bells (27) | limpa / foto / curva | 27 / 27 / 27 | 27 / 27 / 27 |
| O Holy Night (26) | limpa / foto / curva | 26 / 17 / 17 | 26 / 22 / 18 |
| Jingle Bells (88) | limpa / foto / curva | 80 / 82 / 72 | 87 / 85 / 88 |
| A Primavera (35) | limpa / foto / curva | 18 (5) / não medido | 27 / 21 (3) / 18 (3) |

Compassos com o ritmo certo em uma única leitura, por tratamento da imagem:

| Tratamento | Primavera limpa | Primavera foto | Primavera curva | Jingle 88 foto | Holy Night foto |
|---|---|---|---|---|---|
| 20 px, nitidez leve | 17/35 | 13/35 | não medido | 65/88 | 9/26 |
| 20 px, sem nitidez | 15/35 | 5/35 | não medido | 57/88 | 0/26 |
| 24 px, nitidez forte | 23/35 | 3/35 | não medido | 62/88 | 20/26 |
| 20 px, preto e branco local | 28/35 | 28/35 | 25/35 | 76/88 | 0/26 |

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
