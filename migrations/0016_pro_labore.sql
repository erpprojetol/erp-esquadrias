-- Sócio que recebe pró-labore: o valor vai para a categoria 5.02 (Pró-labore) da DRE.
ALTER TABLE funcionarios ADD COLUMN pro_labore INTEGER NOT NULL DEFAULT 0;
