/**
 * A trilha: dez níveis, um por volume do método, na ordem do livro. Os textos são do aplicativo;
 * as páginas apontam para o PDF que a própria pessoa adicionou.
 */

import type { Topico } from "../musica/teoria";
import type { IdMusica } from "./repertorio";

/** Parte de uma página do PDF, contada de 1; `de` e `ate` vão de 0 (topo) a 1. */
export interface Recorte { pagina: number; de: number; ate: number }

export interface Licao {
  /** Guardado no banco: não muda depois de publicado. */
  id: string;
  titulo: string;
  autor?: string;
  /** O que se aprende aqui. */
  aprender: string;
  passos: string[];
  paginas: Recorte[];
  /** Já vem escrita no aplicativo. */
  musica?: IdMusica;
  /** Partes do livro com a música, para o leitor de partituras. As pequenas vão coladas na seguinte. */
  ler?: Recorte[];
  teoria?: Topico;
}
export interface Grupo { nome: string; licoes: Licao[] }
export interface Nivel { numero: number; nome: string; resumo: string; grupos: Grupo[] }

const p = (pagina: number, de = 0, ate = 1): Recorte => ({ pagina, de, ate });
const ps = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, k) => p(de + k));

const PECA = [
  "Ouça a melodia inteira no treino, sem tocar, até conseguir cantarolar.",
  "Repita dois compassos por vez, devagar, e só então junte com os seguintes.",
  "Toque inteira a 75% da velocidade. Quando sair sem parar, suba até 100%.",
];
const LONGA = [
  "Ouça a peça inteira acompanhando a página e marque onde ela muda de caráter.",
  "Estude uma seção por dia. Comece pelos compassos difíceis, e não pelo início.",
  "Junte as seções a 75% da velocidade antes de buscar o andamento.",
];
const ESTUDO = [
  "Toque devagar, uma nota por vez, conferindo cada altura no afinador.",
  "Repita até a mão achar o lugar sem você precisar corrigir.",
  "Faça alguns minutos antes das peças, todos os dias, enquanto estiver neste nível.",
];

/** Peça que está no livro: o leitor de partituras a traz para o treino. */
const peca = (id: string, titulo: string, autor: string, paginas: Recorte[], aprender: string, passos = PECA): Licao =>
  ({ id, titulo, autor, paginas, ler: paginas, aprender, passos });
/** Página de estudo, só para consultar e praticar. */
const estudo = (id: string, titulo: string, paginas: Recorte[], aprender: string, passos = ESTUDO): Licao =>
  ({ id, titulo, paginas, aprender, passos });

export const NIVEIS: Nivel[] = [
  {
    numero: 1, nome: "Primeiros sons", resumo: "Da postura às primeiras músicas, todas na primeira posição.",
    grupos: [
      {
        nome: "Preparar o corpo e o som",
        licoes: [
          {
            id: "v1-postura", titulo: "Segurar o violino e o arco", paginas: ps(3, 5),
            aprender: "Deixar o violino firme e o corpo solto antes de tocar qualquer nota.",
            passos: [
              "De pé, apoie o violino no ombro esquerdo e pouse o queixo sem apertar. A mão esquerda não segura o peso.",
              "No arco, deixe o polegar dobrado e os outros dedos caídos com naturalidade. Treine primeiro com um lápis.",
              "Compare com as fotos do livro em frente a um espelho.",
              "Se puder, peça a um professor para conferir. O aplicativo não vê a sua postura.",
            ],
          },
          {
            id: "v1-cordas-soltas", titulo: "Cordas soltas: Lá e Mi", paginas: [p(6)], musica: "cordas-soltas", teoria: "violino",
            aprender: "Tirar um som limpo sem usar a mão esquerda e trocar de corda sem esbarrar na outra.",
            passos: [
              "Afine o violino antes de começar.",
              "Use pouco arco, no meio dele, em linha reta e à mesma distância do cavalete.",
              "Nas pausas, pare o arco na corda e prepare o braço para a próxima.",
            ],
          },
          {
            id: "v1-ritmos", titulo: "Ritmos curtos", paginas: [p(6)], musica: "ritmo-em-la", teoria: "ritmo",
            aprender: "Tocar notas longas e curtas mantendo o pulso.",
            passos: [
              "Bata palmas no ritmo antes de pegar o violino.",
              "Toque com arcos curtos e pare entre uma nota e outra.",
              "Deixe o pêndulo à vista e acompanhe com ele.",
            ],
          },
          {
            id: "v1-dedos-la", titulo: "Três dedos na corda Lá", paginas: [p(7)], musica: "tres-dedos", teoria: "violino",
            aprender: "Colocar os dedos 1, 2 e 3 no lugar certo. Em Lá maior, o 2 e o 3 ficam encostados.",
            passos: [
              "Veja no violino 3D do treino onde cai cada dedo.",
              "Coloque o dedo antes de mover o arco.",
              "Deixe os dedos de trás na corda enquanto sobe.",
            ],
          },
          {
            id: "v1-dedos-mi", titulo: "Três dedos na corda Mi", paginas: [p(7)], musica: "tres-dedos-mi",
            aprender: "Repetir o mesmo desenho da mão na corda mais aguda.",
            passos: [
              "O desenho dos dedos é o mesmo da corda Lá.",
              "Leve o cotovelo direito um pouco para baixo para alcançar a corda Mi.",
              "Se a corda apitar, use menos pressão no arco.",
            ],
          },
          {
            id: "v1-escala-la", titulo: "Escala de Lá maior", paginas: [], musica: "escala-la", teoria: "escalas",
            aprender: "Juntar as duas cordas em uma escala completa, a base das primeiras músicas.",
            passos: [
              "Cante a escala antes de tocar.",
              "Confira o Mi: depois do dedo 3 na corda Lá vem a corda Mi solta.",
              "Toque sem parar na troca de corda.",
            ],
          },
        ],
      },
      {
        nome: "Primeiras músicas, em Lá maior",
        licoes: [
          {
            id: "v1-brilha-variacoes", titulo: "Brilha, brilha: variações", paginas: [p(8), p(9, 0, 0.66)], musica: "brilha-dobrada",
            aprender: "Tocar a melodia em ritmos curtos diferentes. É onde o método constrói o som e a firmeza do arco.",
            passos: [
              "Toque só o ritmo de cada variação na corda Mi solta.",
              "No treino, a melodia vem com cada nota dobrada. Quando ficar fácil, troque pelo ritmo de cada variação do livro.",
              "Se a melodia ainda não estiver na memória, comece pela próxima lição e volte aqui.",
            ],
          },
          {
            id: "v1-brilha", titulo: "Brilha, brilha, estrelinha: tema", autor: "Tradicional", paginas: [p(9, 0.66)], musica: "brilha",
            aprender: "Tocar uma música inteira com notas longas e som contínuo.",
            passos: [
              "Repare que o começo e o fim são iguais: são só três frases para aprender.",
              "Divida o arco para as mínimas soarem até o fim.",
              "Toque inteira de memória.",
            ],
          },
          {
            id: "v1-lightly-row", titulo: "Lightly Row", autor: "Tradicional", paginas: [p(10, 0, 0.55)], musica: "lightly-row",
            aprender: "Pular do Mi solto para o dedo 2 sem procurar o lugar.", passos: PECA,
          },
          {
            id: "v1-song-of-the-wind", titulo: "Song of the Wind", autor: "Tradicional", paginas: [p(10, 0.55)], musica: "vento",
            aprender: "Tocar várias colcheias seguidas e levar o dedo 3 de uma corda à outra.",
            passos: ["Isole o salto do Ré para o Lá agudo, no terceiro compasso.", ...PECA.slice(1)],
          },
          {
            id: "v1-aunt-rhody", titulo: "Go Tell Aunt Rhody", autor: "Tradicional", paginas: [p(11, 0, 0.47)], musica: "rhody",
            aprender: "Misturar semínimas e colcheias sem correr nas notas curtas.", passos: PECA,
          },
          {
            id: "v1-little-children", titulo: "O Come, Little Children", autor: "J. A. P. Schulz", paginas: [p(11, 0.47)],
            musica: "criancinhas", teoria: "compasso",
            aprender: "Começar antes do primeiro tempo forte, na anacruse, com o arco para cima.",
            passos: ["Conte “um, dois” e entre na metade do dois.", ...PECA.slice(1)],
          },
        ],
      },
      {
        nome: "Som e novos ritmos",
        licoes: [
          estudo("v1-som", "Estudo de som", [p(12)], "Fazer a corda vibrar cheia, com o arco reto e o peso do braço, sem apertar.", [
            "Toque a corda com o dedo, sem arco, e escute como ela continua soando.",
            "Procure o mesmo som solto com o arco.",
            "Repita alguns minutos no começo de cada treino.",
          ]),
          {
            id: "v1-may-song", titulo: "May Song", autor: "Tradicional", paginas: [p(13, 0, 0.48)], musica: "maio", teoria: "ritmo",
            aprender: "Sentir a semínima pontuada: a nota longa vale um tempo e meio.", passos: PECA,
          },
          {
            id: "v1-long-long-ago", titulo: "Long, Long Ago", autor: "T. H. Bayly", paginas: [p(13, 0.48)], musica: "long-ago",
            aprender: "Conduzir frases mais longas e alcançar o Mi grave, com o dedo 1 na corda Ré.", passos: PECA,
          },
          peca("v1-allegro", "Allegro", "S. Suzuki", [p(14, 0, 0.47)], "Contrastar notas curtas e firmes com um trecho doce, no meio da peça."),
          {
            ...peca("v1-perpetual-la", "Perpetual Motion em Lá maior", "S. Suzuki", [p(14, 0.47), p(15)],
              "Manter colcheias iguais do começo ao fim, com arcos curtos."),
            // Na página 14 há uma pauta só, entre textos.
            ler: [p(14, 0.725, 0.79), p(15, 0.08, 0.52)],
          },
        ],
      },
      {
        nome: "Quarto dedo e novos tons",
        licoes: [
          {
            id: "v1-quarto-dedo", titulo: "O quarto dedo", paginas: [p(16)], musica: "quarto-dedo", teoria: "violino",
            aprender: "Usar o dedo mínimo, que dá a mesma nota da próxima corda solta.",
            passos: [
              "Mantenha os dedos 1, 2 e 3 na corda ao colocar o 4.",
              "Compare a nota do dedo 4 com a corda solta: as duas devem soar iguais.",
              "Pare e descanse a mão se o dedo doer.",
            ],
          },
          {
            id: "v1-escala-re", titulo: "Escala de Ré maior", paginas: [p(16, 0.69)], musica: "escala-re", teoria: "tonalidade",
            aprender: "Levar o mesmo desenho dos dedos para as cordas Ré e Lá.",
            passos: ["Cante a escala antes de tocar.", "Levante um pouco o cotovelo direito para a corda Ré.", "Toque sem parar na troca de corda."],
          },
          {
            id: "v1-perpetual-re", titulo: "Perpetual Motion em Ré maior", autor: "S. Suzuki", paginas: [p(17, 0, 0.515)],
            aprender: "Tocar a peça que você já conhece uma corda abaixo.",
            passos: [
              "O livro mostra só o começo: o resto segue o mesmo desenho dos dedos da versão em Lá.",
              "Se você já trouxe a versão em Lá para o treino, escolha nela o tom Ré maior para ver os dedos.",
              "Depois, faça a variação, com cada nota repetida.",
            ],
          },
          peca("v1-allegretto", "Allegretto", "S. Suzuki", [p(17, 0.515)], "Dar leveza às notas curtas em Ré maior."),
          peca("v1-andantino", "Andantino", "S. Suzuki", [p(18, 0, 0.53)], "Manter o caráter da peça enquanto os ritmos mudam."),
          {
            id: "v1-escala-sol", titulo: "Escala de Sol maior", paginas: [p(19, 0, 0.385)], musica: "escala-sol", teoria: "tonalidade",
            aprender: "Usar as quatro cordas e aproximar o dedo 2 do 1 nas cordas Lá e Mi, para o Dó e o Sol naturais.",
            passos: [
              "Toque só Lá, Si e Dó na corda Lá, com o dedo 2 encostado no 1.",
              "Compare com o Dó sustenido das músicas em Lá maior.",
              "Suba e desça as duas oitavas devagar.",
            ],
          },
          peca("v1-etude", "Etude", "S. Suzuki", [p(19, 0.385, 0.725)], "Firmar a nova posição do dedo 2 em colcheias seguidas."),
        ],
      },
      {
        nome: "Minuetos e final do volume",
        licoes: [
          {
            id: "v1-minuet-1", titulo: "Minuet 1", autor: "J. S. Bach", paginas: [p(20)], musica: "minueto-1", teoria: "compasso",
            aprender: "Dançar em três tempos, com o primeiro mais apoiado, e trocar entre Dó natural e Dó sustenido.", passos: PECA,
          },
          {
            id: "v1-minuet-2", titulo: "Minuet 2", autor: "J. S. Bach", paginas: [p(21)], musica: "minueto-2",
            aprender: "Atravessar as cordas em arpejo e encaixar três notas em um tempo, nas tercinas.",
            passos: ["Toque o primeiro compasso sem arco, só colocando os dedos.", ...PECA.slice(1)],
          },
          {
            id: "v1-minuet-3", titulo: "Minuet 3", autor: "C. Petzold (no livro, J. S. Bach)", paginas: [p(22)], musica: "minueto-3",
            aprender: "Ligar notas no mesmo arco e usar o quarto dedo no Si agudo.",
            passos: ["Treine as notas ligadas duas a duas, sem mudar a direção do arco.", ...PECA.slice(1)],
          },
          {
            id: "v1-happy-farmer", titulo: "The Happy Farmer", autor: "R. Schumann", paginas: [p(23)], musica: "lavrador",
            aprender: "Tocar uma melodia alegre com notas pontuadas e saltos para a corda Ré.", passos: PECA,
          },
          estudo("v1-gavotte-preparo", "Preparação da Gavotte", [p(25)], "Resolver separadamente os trechos difíceis da última peça."),
          peca("v1-gavotte", "Gavotte", "F. J. Gossec", [p(24)],
            "Fechar o volume com notas rápidas, saltos e mudanças de caráter.",
            ["Estude antes os exercícios da lição anterior.", ...PECA.slice(1)]),
        ],
      },
    ],
  },
  {
    numero: 2, nome: "Som e frase", resumo: "Peças mais longas, ainda na primeira posição, com ligaduras e novos golpes de arco.",
    grupos: [
      {
        nome: "Volume 2",
        licoes: [
          estudo("v2-som", "Preparação e estudo de som", [p(30), p(31)], "Retomar a qualidade do som antes das peças novas."),
          {
            id: "v2-judas", titulo: "Chorus from “Judas Maccabaeus”", autor: "G. F. Händel", paginas: [p(32, 0, 0.52)], musica: "judas",
            aprender: "Sustentar notas longas e nobres, com o arco inteiro.", passos: PECA,
          },
          peca("v2-musette", "Musette", "J. S. Bach", [p(32, 0.52)], "Manter o som cheio em frases ligadas, em Ré maior."),
          peca("v2-hunters", "Hunters’ Chorus", "C. M. von Weber", [p(33)], "Alternar notas curtas e marcadas com semicolcheias leves."),
          peca("v2-long-long-ago", "Long, Long Ago com variação", "T. H. Bayly", [p(34)], "Reconhecer a melodia por trás das notas a mais da variação."),
          peca("v2-waltz", "Waltz", "J. Brahms", [p(35)], "Balançar em três tempos com arcos ligados."),
          peca("v2-bourree", "Bourrée", "G. F. Händel", [p(36)], "Começar na anacruse e articular com clareza."),
          peca("v2-grenadiers", "The Two Grenadiers", "R. Schumann", [p(37)], "Tocar ritmos pontuados firmes e mudar de clima na segunda parte."),
          peca("v2-witches", "Theme from “Witches’ Dance”", "N. Paganini", [p(38)], "Deixar as notas curtas leves e os saltos precisos."),
          peca("v2-mignon", "Gavotte from “Mignon”", "A. Thomas", [p(39), p(40, 0, 0.495)], "Dar elegância a notas curtas e a acidentes que aparecem no caminho."),
          peca("v2-lully", "Gavotte", "J.-B. Lully", [p(41), p(42)], "Unir trechos de caráter diferente em uma peça de duas páginas.", LONGA),
          peca("v2-beethoven", "Minuet in G", "L. van Beethoven", [p(43)], "Tocar com delicadeza o ritmo pontuado e, no trio, colcheias iguais."),
          peca("v2-boccherini", "Minuet", "L. Boccherini", [p(44)], "Fechar o volume com síncopes, ornamentos e leveza."),
        ],
      },
    ],
  },
  {
    numero: 3, nome: "Estilo e cor", resumo: "Danças mais longas, com atenção ao som, às cordas vizinhas e ao fraseado.",
    grupos: [
      {
        nome: "Volume 3",
        licoes: [
          estudo("v3-som", "Preparação, som e troca de cordas", ps(48, 50), "Trocar de corda só com o braço, sem quebrar o som."),
          peca("v3-martini", "Gavotte", "P. Martini", [p(51), p(52)], "Contrastar os episódios de uma dança que sempre volta ao tema.", LONGA),
          peca("v3-minuet", "Minuet", "J. S. Bach", [p(53), p(54)], "Conduzir duas partes de cores diferentes.", LONGA),
          peca("v3-gavotte-sol-menor", "Gavotte in G Minor", "J. S. Bach", [p(55), p(56)], "Afinar os dedos baixos de Sol menor.", LONGA),
          peca("v3-humoresque", "Humoresque", "A. Dvořák", [p(57), p(58)], "Tocar o ritmo pontuado com leveza e cantar na parte do meio.", LONGA),
          peca("v3-becker", "Gavotte", "J. Becker", [p(59), p(60)], "Dar brilho e firmeza às notas curtas.", LONGA),
          peca("v3-gavotte-re", "Gavotte in D Major", "J. S. Bach", [p(61), p(62)], "Manter o passo da dança em frases longas.", LONGA),
          peca("v3-bourree", "Bourrée", "J. S. Bach", [p(63), p(64)], "Tocar colcheias corridas com direção.", LONGA),
        ],
      },
    ],
  },
  {
    numero: 4, nome: "A mão se move", resumo: "Os primeiros concertos e as primeiras mudanças de posição.",
    grupos: [
      {
        nome: "Volume 4",
        licoes: [
          estudo("v4-posicoes", "Segunda e terceira posição", ps(68, 70), "Subir a mão pelo braço do violino e voltar sem apertar o polegar."),
          estudo("v4-jogo", "Jogo das posições", [p(87)], "Achar a mesma nota em posições diferentes."),
          peca("v4-seitz-2", "Concerto nº 2, 3º movimento", "F. Seitz", [p(71), p(72)], "Tocar um movimento de concerto com brilho.", LONGA),
          peca("v4-seitz-5-1", "Concerto nº 5, 1º movimento", "F. Seitz", [p(73), p(74)], "Alternar temas firmes e cantados.", LONGA),
          peca("v4-seitz-5-3", "Concerto nº 5, 3º movimento", "F. Seitz", [p(75), p(76)], "Manter a leveza em um final rápido.", LONGA),
          peca("v4-ninar", "Lullabies", "F. Schubert e J. Brahms", [p(77)], "Cantar com o arco lento e o som macio."),
          peca("v4-vivaldi-1", "Concerto em Lá menor, 1º movimento", "A. Vivaldi", ps(78, 80), "Sustentar a energia em sequências que mudam de altura.", LONGA),
          peca("v4-vivaldi-3", "Concerto em Lá menor, 3º movimento", "A. Vivaldi", ps(81, 83), "Coordenar mãos e troca de cordas em andamento rápido.", LONGA),
          peca("v4-bach-duplo-2", "Concerto para dois violinos, Violino II", "J. S. Bach", ps(84, 86), "Manter a sua linha enquanto outro violino toca a dele.", LONGA),
        ],
      },
    ],
  },
  {
    numero: 5, nome: "Barroco em movimento", resumo: "Quarta e quinta posições e mais dois concertos barrocos.",
    grupos: [
      {
        nome: "Volume 5",
        licoes: [
          estudo("v5-quarta", "Som e quarta posição", ps(91, 93), "Conhecer a quarta posição, com a mão já perto do corpo do violino."),
          peca("v5-gavotte", "Gavotte", "J. S. Bach", [p(94), p(95)], "Dar clareza às vozes de uma dança mais densa.", LONGA),
          peca("v5-vivaldi-la-2", "Concerto em Lá menor, 2º movimento", "A. Vivaldi", [p(96)], "Cantar uma melodia lenta com som contínuo.", LONGA),
          estudo("v5-quinta", "Quinta posição", [p(97), p(98)], "Levar a mão à quinta posição mantendo a afinação."),
          peca("v5-vivaldi-sol", "Concerto em Sol menor", "A. Vivaldi", ps(99, 105), "Preparar um concerto completo, um movimento por vez.", LONGA),
          peca("v5-weber", "Country Dance", "C. M. von Weber", [p(106)], "Tocar rápido com arcos curtos e soltos."),
          peca("v5-dittersdorf", "German Dance", "K. D. von Dittersdorf", [p(107)], "Dar leveza de dança às notas rápidas."),
          peca("v5-veracini", "Gigue", "F. M. Veracini", [p(108), p(109)], "Balançar em grupos de três notas.", LONGA),
          peca("v5-bach-duplo-1", "Concerto para dois violinos, Violino I", "J. S. Bach", ps(110, 112), "Aprender a outra voz do concerto do nível 4.", LONGA),
        ],
      },
    ],
  },
  {
    numero: 6, nome: "Sonatas", resumo: "Variações de Corelli e sonatas de Händel, com posições mais altas.",
    grupos: [
      {
        nome: "Volume 6",
        licoes: [
          peca("v6-annie", "Tonalização e Annie Laurie", "Tradicional", [p(115), p(116)], "Aplicar o estudo de som em uma canção lenta."),
          estudo("v6-posicoes", "Sexta e sétima posição", [p(117), p(118)], "Tocar perto do fim do braço sem perder o apoio da mão."),
          peca("v6-folia", "La Folia", "A. Corelli", ps(119, 122), "Dar um caráter a cada variação sobre o mesmo tema.", LONGA),
          peca("v6-handel-3", "Sonata nº 3", "G. F. Händel", ps(123, 126), "Contrastar movimentos lentos e rápidos.", LONGA),
          peca("v6-fiocco", "Allegro", "J.-H. Fiocco", ps(127, 129), "Manter semicolcheias claras e iguais.", LONGA),
          peca("v6-rameau", "Gavotte", "J.-P. Rameau", [p(130), p(131)], "Tocar com delicadeza e arcos bem divididos.", LONGA),
          peca("v6-handel-4", "Sonata nº 4", "G. F. Händel", ps(132, 136), "Preparar uma sonata inteira para tocar para alguém.", LONGA),
        ],
      },
    ],
  },
  {
    numero: 7, nome: "Bach em primeiro plano", resumo: "O concerto em Lá menor de Bach, cercado de danças e uma sonata.",
    grupos: [
      {
        nome: "Volume 7",
        licoes: [
          peca("v7-mozart", "Minuet", "W. A. Mozart", [p(141)], "Tocar com simplicidade e afinação muito limpa."),
          peca("v7-corelli-courante", "Courante", "A. Corelli", [p(142)], "Fazer as notas correrem sem perder o pulso."),
          peca("v7-handel-1", "Sonata nº 1", "G. F. Händel", ps(143, 146), "Unir expressão nos movimentos lentos e clareza nos rápidos.", LONGA),
          estudo("v7-preparo", "Preparação do concerto", ps(147, 150), "Resolver as passagens do concerto antes de tocá-lo."),
          peca("v7-bach-1", "Concerto nº 1", "J. S. Bach", ps(151, 157), "Preparar os três movimentos, um por vez.", LONGA),
          peca("v7-gigue", "Gigue", "J. S. Bach", [p(158)], "Manter o balanço da dança do começo ao fim."),
          peca("v7-bach-courante", "Courante", "J. S. Bach", [p(159)], "Dar direção a frases longas sem pausas."),
          peca("v7-corelli-allegro", "Allegro", "A. Corelli", [p(160)], "Tocar notas rápidas com arcos curtos e iguais."),
        ],
      },
    ],
  },
  {
    numero: 8, nome: "Expressão", resumo: "Sonatas barrocas, trinados e movimentos lentos.",
    grupos: [
      {
        nome: "Volume 8",
        licoes: [
          peca("v8-eccles", "Sonata em Sol menor", "H. Eccles", ps(166, 170), "Sustentar frases longas e mudar de caráter a cada movimento.", LONGA),
          peca("v8-gretry", "Tambourin", "A. Grétry", [p(171), p(172)], "Tocar rápido, com leveza e ritmo de dança.", LONGA),
          peca("v8-largo", "Largo", "J. S. Bach", [p(173)], "Manter o arco lento e o som vivo até o fim da nota."),
          peca("v8-allegro", "Allegro", "J. S. Bach", [p(174)], "Dar clareza a linhas rápidas."),
          estudo("v8-trinados", "Estudos de trinado", ps(175, 178), "Soltar os dedos para trinados iguais e relaxados."),
          peca("v8-pugnani", "Largo Espressivo", "G. Pugnani", [p(179)], "Cantar com liberdade sem perder o pulso."),
          peca("v8-veracini", "Sonata", "F. M. Veracini", ps(180, 185), "Preparar a obra maior do volume, um movimento por vez.", LONGA),
        ],
      },
    ],
  },
  {
    numero: 9, nome: "Mozart em Lá maior", resumo: "Um só concerto, estudado a fundo.",
    grupos: [
      {
        nome: "Volume 9",
        licoes: [
          estudo("v9-pratica", "Pontos de prática", ps(205, 235), "Consultar os exercícios do livro para cada passagem do concerto."),
          peca("v9-allegro", "Concerto em Lá maior: Allegro aperto", "W. A. Mozart", ps(190, 195), "Unir brilho e delicadeza no primeiro movimento.", LONGA),
          peca("v9-adagio", "Concerto em Lá maior: Adagio", "W. A. Mozart", ps(196, 198), "Cantar frases longas com som sustentado.", LONGA),
          peca("v9-rondo", "Concerto em Lá maior: Rondo", "W. A. Mozart", ps(199, 204), "Dar uma cor a cada episódio entre as voltas do tema.", LONGA),
        ],
      },
    ],
  },
  {
    numero: 10, nome: "Mozart em Ré maior", resumo: "O último volume do método, com mais um concerto completo.",
    grupos: [
      {
        nome: "Volume 10",
        licoes: [
          estudo("v10-pratica", "Pontos de prática", ps(256, 284), "Consultar os exercícios do livro para cada passagem do concerto."),
          peca("v10-allegro", "Concerto em Ré maior: Allegro", "W. A. Mozart", ps(241, 247), "Tocar com firmeza no registro agudo.", LONGA),
          peca("v10-andante", "Concerto em Ré maior: Andante cantabile", "W. A. Mozart", ps(248, 250), "Sustentar uma linha cantada do começo ao fim.", LONGA),
          peca("v10-rondeau", "Concerto em Ré maior: Rondeau", "W. A. Mozart", ps(251, 255), "Passar de um andamento a outro sem quebrar a peça.", LONGA),
        ],
      },
    ],
  },
];

export const licoesDe = (n: Nivel) => n.grupos.flatMap((g) => g.licoes);
/** Todas, na ordem sugerida, com o nível de cada uma. */
export const LICOES = NIVEIS.flatMap((nivel) => licoesDe(nivel).map((licao) => ({ nivel, licao })));
export const acharLicao = (id: string) => LICOES.find((x) => x.licao.id === id) ?? null;
