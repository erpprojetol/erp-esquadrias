-- Tutorial de boas-vindas: mostrado uma vez para cada usuário no primeiro acesso.
ALTER TABLE usuarios ADD COLUMN tutorial_visto INTEGER NOT NULL DEFAULT 0;
