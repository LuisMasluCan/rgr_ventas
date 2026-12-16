ALTER TABLE "maquinarias"
ADD COLUMN "descripciones_fotos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "maquinarias" AS machine
SET "descripciones_fotos" = ARRAY(
  SELECT ''::TEXT
  FROM unnest(machine."fotos_detalle")
);
