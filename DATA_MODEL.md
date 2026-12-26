# Dados
SQLite com migrações. Entidades propostas:
- Score: id, título, compositor opcional, arquivo original, MusicXML, revisão, favorito, timestamps.
- Measure: score_id, índice, compasso, tonalidade, referência visual.
- Event: id, measure_id, onset_ticks, duration_ticks, tipo nota/pausa, pitch_midi, step, alter, octave, voz, ligaduras, referência de origem.
- Fingering: event_id, corda, dedo, posição, variante, origem automática/manual.
- TempoChange: score_id, tick, bpm, unidade de pulso.
- PracticeSession: score_id, início, duração ativa, velocidade, trecho, modo, posição final.
- Settings: nível, posições permitidas, volumes, orientação, afinação, preferências.
- ImportJob: arquivo, status, erros, resultado, timestamps.

Já implementadas (`backend/app/migrations`): Score, Measure, Event, TempoChange, Settings (`setting`), AccessSession (aparelhos liberados por PIN), Fingering (só escolhas manuais; a sugestão automática é recalculada, por isso não há campo de origem) e ScoreRevision (conteúdo das últimas 50 revisões, em JSON). Event inclui também figura, pontos e quiáltera; Measure inclui a duração real, para anacruse. Também ImportJob (`import_job`: situação, erro e partitura gerada) e suas páginas (`import_page`: nome, tipo e erro); os arquivos originais, as leituras em MusicXML (com a versão do leitor) e os recortes de cada linha (com o lugar de cada um na foto, em `linhas.json`) ficam em `dados/importacoes/<id>/pagina_<n>/`, e `score.original_file` aponta para essa pasta. Os avisos são recalculados das leituras, sem ocupar o banco. PracticeSession (`practice_session`) guarda título, tempo ativo, velocidade, modo, trecho repetido e o compasso para retomar. Lesson (`lesson`: lição de teoria, acertos seguidos e quando a estrela acendeu). MethodLesson (`method_lesson`: lição da trilha do método, música ou importação ligada a ela, como ficou pronta — medida ou marcada — e a melhor gravação); o conteúdo das lições fica em `frontend/src/metodo`, e o PDF, em `dados/metodo`. `score.play_fifths` é o tom escolhido para tocar, em quintas (nulo = original); as notas gravadas estão sempre no tom original. Ainda faltam: clave e repetições.

Cópia de segurança (`backend/app/copia.py`), formato 1: `.zip` com `manifesto.json` (aplicação, formato, data), `violino.db` e `importacoes/`. O esquema do banco vem de `PRAGMA user_version`; cópias antigas são migradas ao restaurar.

Guardar original imutável e revisões editáveis. Usar transações, integridade referencial e backup/exportação. Histórico registra prática, não precisão musical. Versionar esquema e formato de exportação.
