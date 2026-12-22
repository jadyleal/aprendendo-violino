-- Registra prática, não precisão: a aplicação não ouve o violino.
-- O título é copiado para o histórico sobreviver à partitura.
CREATE TABLE practice_session (
    id TEXT PRIMARY KEY CHECK (length(id) = 32),
    score_id INTEGER REFERENCES score(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    started_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    active_seconds INTEGER NOT NULL CHECK (active_seconds >= 0),
    speed INTEGER NOT NULL CHECK (speed BETWEEN 25 AND 150),
    mode TEXT NOT NULL CHECK (mode IN ('continuo', 'passo')),
    loop_from INTEGER CHECK (loop_from >= 0),
    loop_to INTEGER CHECK (loop_to >= loop_from),
    -- Compasso (a partir de 0) para retomar; nulo no começo ou depois do fim.
    last_measure INTEGER CHECK (last_measure >= 0),
    CHECK ((loop_from IS NULL) = (loop_to IS NULL))
);
CREATE INDEX practice_session_por_partitura ON practice_session (score_id, updated_at);
CREATE INDEX practice_session_por_inicio ON practice_session (started_at);
