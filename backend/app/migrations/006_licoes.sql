-- Lições de teoria. A estrela acende com acertos seguidos e não apaga mais.
CREATE TABLE lesson (
    topic TEXT PRIMARY KEY,
    streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
    lit_at TEXT
);
