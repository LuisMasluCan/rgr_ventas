import type { VercelRequest, VercelResponse } from "@vercel/node";
import { EstadoMaquinaria, Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma.js";
import { requireAuthenticated } from "../src/serverless/auth.js";
import {
  bodyRecord,
  isRecord,
  type ApiRequest,
  type ApiResponse,
  enumValue,
  HttpError,
  nullableNumber,
  requiredId,
  requiredNumber,
  requiredString,
  requireMethod,
  withErrorHandling,
} from "../src/serverless/handler.js";

const machineStates = ["Disponible", "En Tránsito", "Vendido"] as const;
const machineStateToPrisma: Record<(typeof machineStates)[number], EstadoMaquinaria> = {
  Disponible: EstadoMaquinaria.Disponible,
  "En Tránsito": EstadoMaquinaria.EnTransito,
  Vendido: EstadoMaquinaria.Vendido,
};
const machineStateFromPrisma: Record<EstadoMaquinaria, (typeof machineStates)[number]> = {
  [EstadoMaquinaria.Disponible]: "Disponible",
  [EstadoMaquinaria.EnTransito]: "En Tránsito",
  [EstadoMaquinaria.Vendido]: "Vendido",
};

function serializeMachine<T extends { estado: EstadoMaquinaria }>(machine: T) {
  return { ...machine, estado: machineStateFromPrisma[machine.estado] };
}

function imageArray(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 7 || value.some((image) =>
    typeof image !== "string" || !image.trim() || image.length > 400_000
  )) {
    throw new HttpError(400, 'El campo "fotosDetalle" debe contener hasta 7 imágenes válidas.');
  }
  return value;
}

function photoDescriptionArray(value: unknown, photoCount: number): string[] {
  if (
    !Array.isArray(value)
    || value.length !== photoCount
    || value.some((description) => typeof description !== "string" || description.length > 120)
  ) {
    throw new HttpError(400, 'El campo "descripcionesFotos" debe incluir un texto de hasta 120 caracteres por cada foto.');
  }
  return value.map((description: string) => description.trim());
}

function additionalSpecifications(value: unknown) {
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'El campo "especificacionesAdicionales" debe contener títulos y valores de texto válidos.');
  }
  return value.map((specification) => {
    if (
      !isRecord(specification)
      || typeof specification.titulo !== "string"
      || !specification.titulo.trim()
      || typeof specification.valor !== "string"
      || !specification.valor.trim()
    ) {
      throw new HttpError(400, 'El campo "especificacionesAdicionales" debe contener títulos y valores de texto válidos.');
    }
    return {
      titulo: specification.titulo.trim(),
      valor: specification.valor.trim(),
    };
  });
}

function technicalSheet(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null;
  if (
    !isRecord(value)
    || !Array.isArray(value.rows)
    || value.rows.length === 0
    || value.rows.length > 500
    || (value.title !== undefined && (typeof value.title !== "string" || value.title.length > 200))
    || (value.subtitle !== undefined && (typeof value.subtitle !== "string" || value.subtitle.length > 200))
  ) {
    throw new HttpError(400, 'El campo "fichaTecnicaExcel" no contiene una ficha técnica válida.');
  }

  const rows: Prisma.InputJsonValue[] = value.rows.map((row): Prisma.InputJsonValue => {
    if (!isRecord(row) || typeof row.title !== "string" || !row.title.trim() || row.title.length > 500) {
      throw new HttpError(400, 'El campo "fichaTecnicaExcel" contiene una fila no válida.');
    }
    if (row.type === "section") {
      return { type: "section", title: row.title.trim() };
    }
    if (
      row.type !== "specification"
      || typeof row.value !== "string"
      || !row.value.trim()
      || row.value.length > 500
    ) {
      throw new HttpError(400, 'El campo "fichaTecnicaExcel" contiene una especificación no válida.');
    }
    return { type: "specification", title: row.title.trim(), value: row.value.trim() };
  });

  return {
    ...(typeof value.title === "string" ? { title: value.title.trim() } : {}),
    ...(typeof value.subtitle === "string" ? { subtitle: value.subtitle.trim() } : {}),
    rows,
  };
}

function proformaDescription(value: unknown): string {
  if (typeof value !== "string" || value.length > 1500) {
    throw new HttpError(400, 'El campo "descripcionProforma" debe ser texto de hasta 1500 caracteres.');
  }
  return value;
}

async function maquinariasHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  requireMethod(req, ["GET", "POST", "PUT", "DELETE"]);
  requireAuthenticated(req);

  if (req.method === "GET") {
    const rows = await prisma.maquinaria.findMany({ orderBy: { createdAt: "asc" } });
    res.status(200).json(rows.map(serializeMachine));
    return;
  }

  if (req.method === "POST") {
    const body = bodyRecord(req);
    const ficha = body.fichaTecnicaUrl;
    if (ficha !== undefined && ficha !== null && typeof ficha !== "string") {
      throw new HttpError(400, 'El campo "fichaTecnicaUrl" debe ser texto o null.');
    }
    const fichaExcel = technicalSheet(body.fichaTecnicaExcel);
    const fichaPdf = body.fichaTecnicaPdf;
    if (fichaPdf !== undefined && fichaPdf !== null && (typeof fichaPdf !== "string" || fichaPdf.length > 20_000_000)) {
      throw new HttpError(400, 'El campo "fichaTecnicaPdf" debe ser una URL o un PDF válido.');
    }
    const quantity = body.cantidad === undefined ? 1 : requiredNumber(body, "cantidad");
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new HttpError(400, 'El campo "cantidad" debe ser un entero no negativo.');
    }
    const photos = body.fotosDetalle === undefined ? [] : imageArray(body.fotosDetalle);
    const photoDescriptions = body.descripcionesFotos === undefined
      ? photos.map(() => "")
      : photoDescriptionArray(body.descripcionesFotos, photos.length);
    const created = await prisma.maquinaria.create({ data: {
      nombre: requiredString(body, "nombre"),
      categoria: body.categoria === undefined ? "Maquinaria" : requiredString(body, "categoria"),
      marca: requiredString(body, "marca"),
      modelo: requiredString(body, "modelo"),
      precio: requiredNumber(body, "precio", true),
      imagenUrl: requiredString(body, "imagenUrl"),
      fichaTecnicaUrl: ficha ?? null,
      fichaTecnicaExcel: fichaExcel === null ? Prisma.DbNull : fichaExcel,
      fichaTecnicaPdf: fichaPdf ?? null,
      fotosDetalle: photos,
      descripcionesFotos: photoDescriptions,
      cantidad: quantity,
      motor: requiredString(body, "motor"),
      potencia: requiredNumber(body, "potencia", true),
      peso: nullableNumber(body, "peso"),
      capacidadCucharonDelantero: nullableNumber(body, "capacidadCucharonDelantero"),
      capacidadCucharonPosterior: nullableNumber(body, "capacidadCucharonPosterior"),
      especificacionesAdicionales: body.especificacionesAdicionales === undefined
        ? []
        : additionalSpecifications(body.especificacionesAdicionales),
      descripcionProforma: body.descripcionProforma === undefined
        ? null
        : proformaDescription(body.descripcionProforma),
      estado: quantity === 0
        ? EstadoMaquinaria.Vendido
        : body.estado === undefined
          ? EstadoMaquinaria.Disponible
        : machineStateToPrisma[enumValue(body.estado, machineStates, "estado")],
    } });
    res.status(201).json(serializeMachine(created));
    return;
  }

  const id = requiredId(req);
  if (req.method === "DELETE") {
    await prisma.maquinaria.delete({ where: { id } });
    res.status(204).end();
    return;
  }

  const body = bodyRecord(req);
  const updates: {
    nombre?: string;
    categoria?: string;
    marca?: string;
    modelo?: string;
    imagenUrl?: string;
    fichaTecnicaUrl?: string | null;
    fichaTecnicaExcel?: Prisma.InputJsonValue | typeof Prisma.DbNull;
    fichaTecnicaPdf?: string | null;
    fotosDetalle?: string[];
    descripcionesFotos?: string[];
    cantidad?: number;
    motor?: string;
    precio?: number;
    potencia?: number;
    peso?: number | null;
    capacidadCucharonDelantero?: number | null;
    capacidadCucharonPosterior?: number | null;
    especificacionesAdicionales?: { titulo: string; valor: string }[];
    descripcionProforma?: string;
    estado?: EstadoMaquinaria;
  } = {};
  for (const field of ["nombre", "categoria", "marca", "modelo", "imagenUrl", "motor"] as const) {
    if (body[field] !== undefined) updates[field] = requiredString(body, field);
  }
  if (body.fichaTecnicaUrl !== undefined) {
    if (body.fichaTecnicaUrl !== null && typeof body.fichaTecnicaUrl !== "string") {
      throw new HttpError(400, 'El campo "fichaTecnicaUrl" debe ser texto o null.');
    }
    updates.fichaTecnicaUrl = body.fichaTecnicaUrl;
  }
  if (body.fichaTecnicaExcel !== undefined) {
    const fichaExcel = technicalSheet(body.fichaTecnicaExcel);
    updates.fichaTecnicaExcel = fichaExcel === null ? Prisma.DbNull : fichaExcel;
  }
  if (body.fichaTecnicaPdf !== undefined) {
    if (body.fichaTecnicaPdf !== null && (typeof body.fichaTecnicaPdf !== "string" || body.fichaTecnicaPdf.length > 20_000_000)) {
      throw new HttpError(400, 'El campo "fichaTecnicaPdf" debe ser una URL o un PDF válido.');
    }
    updates.fichaTecnicaPdf = body.fichaTecnicaPdf;
  }
  if (body.fotosDetalle !== undefined) updates.fotosDetalle = imageArray(body.fotosDetalle);
  if (body.descripcionesFotos !== undefined) {
    const photoCount = updates.fotosDetalle?.length
      ?? (await prisma.maquinaria.findUniqueOrThrow({ where: { id }, select: { fotosDetalle: true } })).fotosDetalle.length;
    updates.descripcionesFotos = photoDescriptionArray(body.descripcionesFotos, photoCount);
  } else if (updates.fotosDetalle !== undefined) {
    updates.descripcionesFotos = updates.fotosDetalle.map(() => "");
  }
  if (body.cantidad !== undefined) updates.cantidad = requiredNumber(body, "cantidad");
  if (body.precio !== undefined) updates.precio = requiredNumber(body, "precio", true);
  if (body.potencia !== undefined) updates.potencia = requiredNumber(body, "potencia", true);
  if (body.peso !== undefined) updates.peso = nullableNumber(body, "peso");
  if (body.capacidadCucharonDelantero !== undefined) {
    updates.capacidadCucharonDelantero = nullableNumber(body, "capacidadCucharonDelantero");
  }
  if (body.capacidadCucharonPosterior !== undefined) {
    updates.capacidadCucharonPosterior = nullableNumber(body, "capacidadCucharonPosterior");
  }
  if (body.especificacionesAdicionales !== undefined) {
    updates.especificacionesAdicionales = additionalSpecifications(body.especificacionesAdicionales);
  }
  if (body.descripcionProforma !== undefined) {
    updates.descripcionProforma = proformaDescription(body.descripcionProforma);
  }
  if (body.estado !== undefined) {
    updates.estado = machineStateToPrisma[enumValue(body.estado, machineStates, "estado")];
  }
  if (updates.cantidad === 0) updates.estado = EstadoMaquinaria.Vendido;
  if (Object.keys(updates).length === 0) throw new HttpError(400, "Incluye al menos un campo para actualizar.");
  if (updates.cantidad !== undefined && (!Number.isInteger(updates.cantidad) || updates.cantidad < 0)) {
    throw new HttpError(400, 'El campo "cantidad" debe ser un entero no negativo.');
  }
  const updated = await prisma.maquinaria.update({ where: { id }, data: updates });
  res.status(200).json(serializeMachine(updated));
}

export const handleMaquinarias = withErrorHandling(maquinariasHandler);

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  await handleMaquinarias(req, res);
}
