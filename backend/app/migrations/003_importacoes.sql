-- Os arquivos ficam em dados/importacoes/<id>/; aqui, só o acompanhamento.
CREATE TABLE import_job (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    status TEXT NOT NULL DEFAULT 'recebendo' CHECK (status IN
        ('recebendo', 'na_fila', 'processando', 'pronta', 'falhou', 'concluida')),
    error TEXT,
    score_id INTEGER REFERENCES score(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX import_job_por_partitura ON import_job (score_id);

CREATE TABLE import_page (
    job_id INTEGER NOT NULL REFERENCES import_job(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL CHECK (idx >= 0),
    file_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('imagem', 'musicxml')),
    error TEXT,
    PRIMARY KEY (job_id, idx)
);
