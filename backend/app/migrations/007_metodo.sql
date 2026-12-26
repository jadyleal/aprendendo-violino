-- Trilha do método. O conteúdo das lições fica na interface; aqui, só o andamento de cada uma.
CREATE TABLE method_lesson (
    id TEXT PRIMARY KEY CHECK (length(id) <= 50),
    score_id INTEGER REFERENCES score(id) ON DELETE SET NULL,
    import_id INTEGER REFERENCES import_job(id) ON DELETE SET NULL,
    -- 'medida': a gravação atingiu a meta; 'marcada': a pessoa disse que está pronta.
    done_at TEXT,
    done_how TEXT CHECK (done_how IN ('medida', 'marcada')),
    -- De 0 a 3, da melhor gravação.
    stars INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 3),
    best_percent INTEGER CHECK (best_percent BETWEEN 0 AND 100),
    best_speed INTEGER,
    CHECK ((done_at IS NULL) = (done_how IS NULL))
);
CREATE INDEX method_lesson_por_partitura ON method_lesson (score_id);
CREATE INDEX method_lesson_por_importacao ON method_lesson (import_id);
