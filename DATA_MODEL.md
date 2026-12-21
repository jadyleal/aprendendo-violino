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

Já implementadas (`backend/app/migrations`): Score, Measure, Event, TempoChange, Settings (`setting`), AccessSession (aparelhos liberados por PIN), Fingering (só escolhas manuais; a sugestão automática é recalculada, por isso não há campo de origem) e ScoreRevision (conteúdo das últimas 50 revisões, em JSON). Event inclui também figura, pontos e quiáltera; Measure inclui a duração real, para anacruse. Ainda faltam: páginas da partitura, clave, repetições e avisos de símbolos não suportados.

Guardar original imutável e revisões editáveis. Usar transações, integridade referencial e backup/exportação. Histórico registra prática, não precisão musical. Versionar esquema e formato de exportação.
