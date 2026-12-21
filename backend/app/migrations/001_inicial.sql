-- Tempo em ticks inteiros: 10080 por semínima.

CREATE TABLE score (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    composer TEXT,
    origin TEXT NOT NULL CHECK (origin IN ('exemplo', 'criada', 'importada')),
    original_file TEXT,
    musicxml_file TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
    favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- length_ticks pode ser menor que o compasso escrito (anacruse).
CREATE TABLE measure (
    id INTEGER PRIMARY KEY,
    score_id INTEGER NOT NULL REFERENCES score(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL CHECK (idx >= 0),
    time_beats INTEGER NOT NULL CHECK (time_beats > 0),
    time_beat_type INTEGER NOT NULL CHECK (time_beat_type IN (1, 2, 4, 8, 16, 32)),
    key_fifths INTEGER NOT NULL CHECK (key_fifths BETWEEN -7 AND 7),
    key_mode TEXT NOT NULL DEFAULT 'maior' CHECK (key_mode IN ('maior', 'menor')),
    length_ticks INTEGER NOT NULL CHECK (length_ticks > 0),
    source_ref TEXT,
    UNIQUE (score_id, idx)
);

-- onset_ticks é relativo ao início do compasso.
CREATE TABLE event (
    id INTEGER PRIMARY KEY,
    measure_id INTEGER NOT NULL REFERENCES measure(id) ON DELETE CASCADE,
    voice INTEGER NOT NULL DEFAULT 1 CHECK (voice >= 1),
    onset_ticks INTEGER NOT NULL CHECK (onset_ticks >= 0),
    duration_ticks INTEGER NOT NULL CHECK (duration_ticks > 0),
    kind TEXT NOT NULL CHECK (kind IN ('nota', 'pausa')),
    step TEXT CHECK (step IN ('C', 'D', 'E', 'F', 'G', 'A', 'B')),
    alter_semitones INTEGER CHECK (alter_semitones BETWEEN -2 AND 2),
    octave INTEGER CHECK (octave BETWEEN 0 AND 9),
    pitch_midi INTEGER,
    note_type TEXT NOT NULL CHECK (note_type IN
        ('semibreve', 'minima', 'seminima', 'colcheia', 'semicolcheia', 'fusa', 'semifusa')),
    dots INTEGER NOT NULL DEFAULT 0 CHECK (dots BETWEEN 0 AND 3),
    tuplet_actual INTEGER NOT NULL DEFAULT 1 CHECK (tuplet_actual > 0),
    tuplet_normal INTEGER NOT NULL DEFAULT 1 CHECK (tuplet_normal > 0),
    tie_start INTEGER NOT NULL DEFAULT 0 CHECK (tie_start IN (0, 1)),
    tie_stop INTEGER NOT NULL DEFAULT 0 CHECK (tie_stop IN (0, 1)),
    source_ref TEXT,
    -- A grafia e o MIDI precisam concordar; pausas não têm altura.
    CHECK (
        (kind = 'pausa' AND step IS NULL AND alter_semitones IS NULL
            AND octave IS NULL AND pitch_midi IS NULL
            AND tie_start = 0 AND tie_stop = 0)
        OR
        (kind = 'nota' AND step IS NOT NULL AND alter_semitones IS NOT NULL
            AND octave IS NOT NULL AND pitch_midi IS NOT NULL
            AND pitch_midi = (octave + 1) * 12 + alter_semitones + CASE step
                WHEN 'C' THEN 0 WHEN 'D' THEN 2 WHEN 'E' THEN 4 WHEN 'F' THEN 5
                WHEN 'G' THEN 7 WHEN 'A' THEN 9 WHEN 'B' THEN 11 END)
    )
);
CREATE INDEX event_por_compasso ON event (measure_id, onset_ticks);

-- tick é absoluto na partitura; beat_ticks é a duração da unidade de pulso.
CREATE TABLE tempo_change (
    id INTEGER PRIMARY KEY,
    score_id INTEGER NOT NULL REFERENCES score(id) ON DELETE CASCADE,
    tick INTEGER NOT NULL CHECK (tick >= 0),
    bpm REAL NOT NULL CHECK (bpm > 0),
    beat_ticks INTEGER NOT NULL DEFAULT 10080 CHECK (beat_ticks > 0),
    UNIQUE (score_id, tick)
);

CREATE TABLE setting (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- Aparelhos que já informaram o PIN. Guarda só o hash do token.
CREATE TABLE access_session (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
);
