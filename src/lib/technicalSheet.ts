import { readSheet, type Row } from "read-excel-file/browser";
import type { TechnicalSheet, TechnicalSheetRow } from "../types";

const MAX_FILE_SIZE = 15 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_CELL_LENGTH = 500;

function cellText(value: string | number | boolean | Date | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toLocaleDateString("es-PE");
  return String(value).trim();
}

export async function parseTechnicalWorkbook(file: File): Promise<TechnicalSheet> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    throw new Error("Selecciona un archivo de Excel con formato .xlsx.");
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`"${file.name}" supera el límite de 15 MB.`);
  }

  let spreadsheet: Row[];
  try {
    spreadsheet = await readSheet<number>(file, 1);
  } catch {
    throw new Error(`No se pudo leer "${file.name}". Verifica que sea un archivo .xlsx válido.`);
  }
  if (spreadsheet.length > MAX_ROWS) {
    throw new Error(`La primera hoja supera el máximo de ${MAX_ROWS} filas.`);
  }

  const rows: TechnicalSheetRow[] = [];
  let title: string | undefined;
  let subtitle: string | undefined;
  let hasTechnicalTitle = false;

  spreadsheet.forEach((row) => {
    const titleText = cellText(row[0]);
    const rawValueText = cellText(row[1]);
    const valueText = rawValueText === titleText ? "" : rawValueText;

    if (!titleText && !valueText) return;

    if (!rows.length && !title && /^ficha\s+t[eé]cnica\b/i.test(titleText) && !valueText) {
      title = titleText;
      hasTechnicalTitle = true;
      return;
    }
    if (hasTechnicalTitle && !rows.length && !subtitle && titleText && !valueText) {
      subtitle = titleText;
      return;
    }

    const label = titleText || valueText;
    if (label.length > MAX_CELL_LENGTH || valueText.length > MAX_CELL_LENGTH) {
      throw new Error("Cada celda de la ficha técnica debe tener como máximo 500 caracteres.");
    }

    rows.push(valueText
      ? { type: "specification", title: label, value: valueText }
      : { type: "section", title: label });
  });

  if (!rows.length) {
    throw new Error("La primera hoja no contiene filas de especificaciones para mostrar.");
  }

  return { title, subtitle, rows };
}
