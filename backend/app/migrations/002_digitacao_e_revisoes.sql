-- Só escolhas manuais. A sugestão automática é recalculada pelo motor musical.
CREATE TABLE fingering (
    event_id INTEGER PRIMARY KEY REFERENCES event(id) ON DELETE CASCADE,
    string TEXT NOT NULL CHECK (string IN ('sol', 're', 'la', 'mi')),
    finger INTEGER NOT NULL CHECK (finger BETWEEN 0 AND 4),
    position INTEGER NOT NULL DEFAULT 1 CHECK (position >= 1),
    variant TEXT CHECK (variant IN ('baixo', 'normal', 'alto')),
    CHECK ((finger = 0) = (variant IS NULL))
);

-- Conteúdo completo de cada revisão substituída, em JSON.
CREATE TABLE score_revision (
    score_id INTEGER NOT NULL REFERENCES score(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    content TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (score_id, revision)
);
