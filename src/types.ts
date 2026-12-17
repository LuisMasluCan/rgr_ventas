export type Availability = "Disponible" | "En Tránsito" | "Vendido";
export type LeadStage = "Cotización" | "Asignados" | "Contactados" | "Cierre";
export type QuotationStatus = "En revisión" | "Enviada" | "Aprobada";

export const DEFAULT_QUOTATION_DESCRIPTION = [
  "Forma de Pago: Al Contado",
  "Plazo de Entrega: CONSULTAR",
  "Validez de la Oferta: 02 días calendarios",
  "Garantía: 2 años o 2,000 horas, lo que ocurra primero",
  "Lugar de Entrega: En nuestros almacenes de PUCALLPA",
].join("\n");

export interface MachineSpecification {
  titulo: string;
  valor: string;
}

export type TechnicalSheetRow =
  | { type: "section"; title: string }
  | { type: "specification"; title: string; value: string };

export interface TechnicalSheet {
  title?: string;
  subtitle?: string;
  rows: TechnicalSheetRow[];
}

export interface Machine {
  id: string;
  name: string;
  brand: string;
  model: string;
  price: number;
  engine: string;
  horsepower: number;
  weight?: number;
  frontBucketCapacity?: number;
  rearBucketCapacity?: number;
  availability: Availability;
  quantity: number;
  image: string;
  imagenFichaTecnica?: string;
  fichaTecnicaExcel?: TechnicalSheet;
  fichaTecnicaPdf?: string;
  photos?: string[];
  photoDescriptions?: string[];
  category: string;
  especificacionesAdicionales?: MachineSpecification[];
  proformaDescription?: string;
}

export interface Client {
  id: string;
  name: string;
  company: string;
  phone: string;
  documento: string;
}

export interface Lead {
  id: string;
  clientId: string;
  machineId: string;
  stage: LeadStage;
  date: string;
  value: number;
}

export interface Quotation {
  id: string;
  number: string;
  clientId: string;
  machineId: string;
  amount: number;
  status: QuotationStatus;
  date: string;
  fechaCotizacion: string;
}
