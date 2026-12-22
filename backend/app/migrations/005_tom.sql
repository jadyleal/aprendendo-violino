-- Tom escolhido para tocar, em quintas. Nulo = tom original. As notas gravadas não mudam.
ALTER TABLE score ADD COLUMN play_fifths INTEGER CHECK (play_fifths BETWEEN -7 AND 7);
