"""Melodia original de teste, composta para este projeto (Ré maior, 4/4)."""

import sqlite3

TICKS_SEMINIMA = 10080
TITULO = "Primeiros Passos"

_SEMITOM = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
_FIGURA = {1: ("seminima", 0), 2: ("minima", 0), 3: ("minima", 1), 4: ("semibreve", 0)}

# (nota ou None para pausa, tempos). Só cordas Ré e Lá, na primeira posição.
_COMPASSOS = [
    [("D4", 1), ("E4", 1), ("F#4", 2)],
    [("G4", 1), ("F#4", 1), ("E4", 2)],
    [("F#4", 1), ("A4", 1), ("B4", 1), ("A4", 1)],
    [("G4", 1), ("E4", 1), ("A4", 1), (None, 1)],
    [("D5", 2), ("C#5", 1), ("B4", 1)],
    [("A4", 1), ("B4", 1), ("G4", 2)],
    [("F#4", 1), ("G4", 1), ("E4", 1), ("C#5", 1)],
    [("D5", 1), ("A4", 1), ("D4", 2)],
]


def criar_exemplo(con: sqlite3.Connection) -> None:
    """Insere o exemplo uma única vez; se for apagado depois, não volta."""
    if con.execute("SELECT 1 FROM setting WHERE key = 'exemplo_criado'").fetchone():
        return
    score_id = con.execute(
        "INSERT INTO score (title, composer, origin) VALUES (?, ?, 'exemplo')",
        (TITULO, "Aprendendo Violino"),
    ).lastrowid
    con.execute(
        "INSERT INTO tempo_change (score_id, tick, bpm) VALUES (?, 0, 72)", (score_id,)
    )
    for idx, eventos in enumerate(_COMPASSOS):
        measure_id = con.execute(
            """INSERT INTO measure (score_id, idx, time_beats, time_beat_type,
                                    key_fifths, length_ticks)
               VALUES (?, ?, 4, 4, 2, ?)""",
            (score_id, idx, 4 * TICKS_SEMINIMA),
        ).lastrowid
        inicio = 0
        for nota, tempos in eventos:
            figura, pontos = _FIGURA[tempos]
            step = alter = octave = midi = None
            if nota:
                step, octave, alter = nota[0], int(nota[-1]), nota.count("#")
                midi = (octave + 1) * 12 + _SEMITOM[step] + alter
            con.execute(
                """INSERT INTO event (measure_id, onset_ticks, duration_ticks, kind,
                       step, alter_semitones, octave, pitch_midi, note_type, dots)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (measure_id, inicio, tempos * TICKS_SEMINIMA,
                 "nota" if nota else "pausa", step, alter, octave, midi, figura, pontos),
            )
            inicio += tempos * TICKS_SEMINIMA
    con.execute("INSERT INTO setting (key, value) VALUES ('exemplo_criado', '1')")
