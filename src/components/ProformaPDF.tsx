import { useCallback, useEffect, useRef, useState } from "react";
import { useReactToPrint } from "react-to-print";
import { ArrowLeft, Download, FileText } from "lucide-react";
import ClientForm from "./ClientForm";
import TechnicalSheetTable from "./TechnicalSheetTable";
import PdfTechnicalPages from "./PdfTechnicalPages";
import { formatCurrency } from "../mockData";
import type { Client, Machine } from "../types";

interface ProformaPDFProps {
  machine: Machine;
  clients: Client[];
  initialClientId: string;
  quotationNumber: string;
  initialDescription: string;
  onBack: () => void;
  onSaveDescription: (description: string) => Promise<boolean>;
  onSaveQuotation: (client: Client) => Promise<boolean>;
  onCreateClient: (client: Client) => Promise<Client>;
}

const issuers = {
  selva: {
    name: "RGR Selva Equipos y Maquinarias",
    ruc: "20600270002",
    address: "AV. CENTENARIO 797, PUCALLPA, UCAYALI",
    phone: "949 200 900",
    city: "Pucallpa",
    tagline: "Equipos para el desarrollo de la Amazonía",
  },
  equipos: {
    name: "RGR Equipos y Maquinarias",
    ruc: "20600270002",
    address: "JR. SANTA ROSA NRO. 376 CERCADO LIMA - LIMA - LIMA",
    phone: "960 177 628",
    city: "Lima",
    tagline: "Equipos para el desarrollo del Perú",
  },
} as const;

type IssuerId = keyof typeof issuers;

export default function ProformaPDF({
  machine,
  clients,
  initialClientId,
  quotationNumber,
  initialDescription,
  onBack,
  onSaveDescription,
  onSaveQuotation,
  onCreateClient,
}: ProformaPDFProps) {
  const documentRef = useRef<HTMLDivElement>(null);
  const pdfDocumentRef = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState(initialClientId);
  const [showAddClient, setShowAddClient] = useState(false);
  const [clientNotice, setClientNotice] = useState("");
  const [issuerId, setIssuerId] = useState<IssuerId>("selva");
  const [description, setDescription] = useState(initialDescription);
  const [descriptionDirty, setDescriptionDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState("");
  const client = clients.find((item) => item.id === clientId);
  const issuer = issuers[issuerId];
  const isBackhoe = machine.name.trim().toLowerCase() === "mini retroexcavadora f312";
  const hasTechnicalImage = Boolean(machine.imagenFichaTecnica);
  const allSpecificationRows: { title: string; value: string }[] = [
    { title: "Tipo de unidad", value: machine.name },
    { title: "Marca / Modelo", value: `${machine.brand} / ${machine.model}` },
    { title: "Motor", value: machine.engine },
    { title: "Potencia", value: `${machine.horsepower} HP` },
    {
      title: "Peso operativo",
      value: machine.weight !== undefined ? `${machine.weight.toLocaleString("es-PE")} kg` : "Consultar",
    },
  ];
  if (!isBackhoe && (machine.frontBucketCapacity !== undefined || machine.rearBucketCapacity !== undefined)) {
    allSpecificationRows.push({
      title: "Capacidad del cucharón",
      value: [machine.frontBucketCapacity, machine.rearBucketCapacity]
        .filter((capacity): capacity is number => capacity !== undefined)
        .map((capacity) => `${capacity.toLocaleString("es-PE")} m³`)
        .join(" · "),
    });
  }
  if (isBackhoe && machine.frontBucketCapacity !== undefined) {
    allSpecificationRows.push({
      title: "Capacidad cucharón frontal excavador",
      value: `${machine.frontBucketCapacity.toLocaleString("es-PE")} m³`,
    });
  }
  if (isBackhoe && machine.rearBucketCapacity !== undefined) {
    allSpecificationRows.push({
      title: "Capacidad cucharón posterior excavador",
      value: `${machine.rearBucketCapacity.toLocaleString("es-PE")} m³`,
    });
  }
  for (const specification of machine.especificacionesAdicionales ?? []) {
    allSpecificationRows.push({ title: specification.titulo, value: specification.valor });
  }
  const firstSpecificationRows = allSpecificationRows.slice(0, 5);
  const continuedSpecificationRows = allSpecificationRows.slice(5);
  const latestDescriptionRef = useRef(description);
  const descriptionDirtyRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const queuedSaveRef = useRef<{ value: string; promise: Promise<boolean> } | null>(null);
  const saveDescriptionRef = useRef(onSaveDescription);
  saveDescriptionRef.current = onSaveDescription;

  const persistDescription = useCallback((value: string): Promise<boolean> => {
    if (queuedSaveRef.current?.value === value) return queuedSaveRef.current.promise;
    const save = saveQueueRef.current.then(async () => {
      setSaveStatus("saving");
      if (!await saveDescriptionRef.current(value)) {
        throw new Error("No se pudo guardar la descripción. Revisa la conexión e inténtalo nuevamente.");
      }
      if (latestDescriptionRef.current === value) {
        descriptionDirtyRef.current = false;
        setDescriptionDirty(false);
        setSaveStatus("saved");
      }
      return true;
    });
    const result = save.catch((saveError: unknown) => {
      if (latestDescriptionRef.current === value) {
        setSaveStatus("error");
        setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la descripción.");
      }
      return false;
    });
    saveQueueRef.current = result.then(() => undefined);
    queuedSaveRef.current = { value, promise: result };
    void result.then(() => {
      if (queuedSaveRef.current?.promise === result) queuedSaveRef.current = null;
    });
    return result;
  }, []);

  useEffect(() => {
    if (!descriptionDirty) return;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void persistDescription(description);
    }, 700);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [description, descriptionDirty, persistDescription]);

  const printDocument = useReactToPrint({
    contentRef: documentRef,
    documentTitle: `Proforma-${quotationNumber}`,
    pageStyle: "@page { size: A4; margin: 0; } @media print { html, body { width: 210mm; margin: 0 !important; padding: 0 !important; } }",
    onPrintError: (_location, printError) => {
      console.error("No se pudo imprimir la proforma.", printError);
      setError("No se pudo abrir la ventana de impresión. Revisa los permisos del navegador e inténtalo nuevamente.");
    },
  });

  const printPdfDocument = useReactToPrint({
    contentRef: pdfDocumentRef,
    documentTitle: `Ficha-Tecnica-${machine.brand}-${machine.model}`.replace(/\s+/g, "-"),
    pageStyle: "@page { size: A4; margin: 0; } @media print { html, body { width: 210mm; margin: 0 !important; padding: 0 !important; } }",
    onPrintError: (_location, printError) => {
      console.error("No se pudo imprimir la ficha técnica.", printError);
      setError("No se pudo abrir la impresión del PDF. Revisa los permisos del navegador e inténtalo nuevamente.");
    },
  });

  const handlePrint = async () => {
    setError("");
    if (!client) {
      setError("Agrega un cliente antes de generar la proforma.");
      return;
    }
    try {
      if (!await persistDescription(description)) {
        return;
      }
      if (!await onSaveQuotation(client)) {
        setError("No se pudo guardar la cotización. Revisa la conexión con el servidor e inténtalo nuevamente.");
        return;
      }
    } catch (saveError) {
      console.error("No se pudo guardar la cotización.", saveError);
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la cotización.");
      return;
    }
    printDocument();
  };

  const handleBack = async () => {
    if (descriptionDirtyRef.current) {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (!await persistDescription(latestDescriptionRef.current)) return;
    }
    onBack();
  };

  const handleDescriptionChange = (value: string) => {
    latestDescriptionRef.current = value;
    descriptionDirtyRef.current = true;
    setDescription(value);
    setDescriptionDirty(true);
    setSaveStatus("idle");
    setError("");
  };

  const handleDescriptionBlur = () => {
    if (!descriptionDirtyRef.current) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    void persistDescription(latestDescriptionRef.current);
  };

  const today = new Date().toLocaleDateString("es-PE", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-500">Ventas / Proformas</p>
          <h1 className="text-2xl font-bold tracking-tight text-corporate-blue sm:text-3xl">Generador de proforma</h1>
          <p className="mt-2 text-sm text-slate-500">Previsualiza el documento y guárdalo como PDF desde la impresión del navegador.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void handleBack()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50">
            <ArrowLeft size={16} /> Volver
          </button>
          <button type="button" onClick={handlePrint} disabled={!client} className="inline-flex items-center gap-2 rounded-xl bg-corporate-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-60">
            <Download size={16} /> Descargar Proforma PDF
          </button>
          {machine.fichaTecnicaPdf && <button type="button" onClick={() => printPdfDocument()} className="inline-flex items-center gap-2 rounded-xl border border-corporate-blue bg-white px-4 py-2.5 text-sm font-semibold text-corporate-blue shadow-sm transition hover:bg-blue-50">
            <FileText size={16} /> Imprimir solo ficha técnica
          </button>}
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 bg-white p-4 shadow-soft print:hidden">
        <label htmlFor="client" className="text-sm font-semibold text-slate-600">Cliente de la proforma</label>
        {clients.length > 0
          ? <select id="client" value={clientId} onChange={(event) => setClientId(event.target.value)} className="min-w-60 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100">
            {clients.map((item) => <option key={item.id} value={item.id}>{item.company} — {item.name}</option>)}
          </select>
          : <p className="text-sm text-amber-700">Registra un cliente para generar esta cotización.</p>}
        <button type="button" onClick={() => { setClientNotice(""); setShowAddClient(true); }} className="rounded-lg border border-green-200 px-3 py-2 text-sm font-semibold text-corporate-blue transition hover:bg-green-50">+ Añadir cliente</button>
        {clientNotice && <p role="status" className="w-full text-sm text-green-700">{clientNotice}</p>}
        <label htmlFor="issuer" className="text-sm font-semibold text-slate-600">Empresa emisora</label>
        <select id="issuer" value={issuerId} onChange={(event) => {
          const value = event.target.value;
          if (value === "selva" || value === "equipos") setIssuerId(value);
        }} className="min-w-60 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100">
          <option value="selva">RGR Selva Equipos y Maquinarias</option>
          <option value="equipos">RGR Equipos y Maquinarias</option>
        </select>
        <span className="text-sm text-slate-400">{machine.name} · {formatCurrency(machine.price)}</span>
      </div>
      {showAddClient && <ClientForm
        existingClients={clients}
        onClose={() => setShowAddClient(false)}
        onSave={onCreateClient}
        onSaved={(savedClient) => {
          setClientId(savedClient.id);
          setClientNotice("Cliente guardado y seleccionado para la proforma.");
        }}
        onUseExisting={(existingClient) => {
          setClientId(existingClient.id);
          setClientNotice("Cliente existente: se usará el registro guardado, sin crear otro.");
          setShowAddClient(false);
        }}
      />}

      <label className="mb-5 block rounded-xl border border-slate-100 bg-white p-4 shadow-soft print:hidden">
        <span className="block text-sm font-semibold text-slate-600">Descripción de la oferta</span>
        <textarea
          value={description}
          onChange={(event) => handleDescriptionChange(event.target.value)}
          onBlur={handleDescriptionBlur}
          maxLength={1500}
          rows={3}
          placeholder="Escribe aquí una descripción para esta cotización (opcional)."
          className="mt-2 w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100"
        />
        <span aria-live="polite" className={`mt-1 block text-xs ${saveStatus === "error" ? "text-red-600" : saveStatus === "saved" ? "text-green-600" : "text-slate-400"}`}>
          {saveStatus === "saving" ? "Guardando para esta maquinaria…" : saveStatus === "saved" ? "Guardada para las proformas de esta maquinaria." : saveStatus === "error" ? "No se pudo guardar la descripción de esta maquinaria." : "Se guarda para las proformas de esta maquinaria."} {description.length}/1500
        </span>
      </label>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700 print:hidden">{error}</p>}

      <div className="overflow-x-auto rounded-2xl bg-slate-200/70 p-4 sm:p-8 print:overflow-visible print:rounded-none print:bg-white print:p-0">
        <div ref={documentRef} className="proforma-document mx-auto w-full max-w-[794px] text-slate-800 print:w-[210mm] print:max-w-none" style={{ fontFamily: "Arial, sans-serif" }}>
          <div className="proforma-page relative min-h-[1123px] bg-white px-10 py-12 shadow-md sm:px-16 sm:py-14 print:box-border print:min-h-[297mm] print:w-[210mm] print:px-[16mm] print:py-[10mm] print:shadow-none">
          <div className="flex items-start justify-between gap-4 border-b-2 border-corporate-blue pb-6 print:pb-3">
            <div>
              <img src="/logo-rgr.png" alt="RGR Vehículos y Maquinarias" className="h-auto w-[215px] object-contain print:w-[180px]" />
              <p className="mt-4 text-xs leading-5 text-slate-500 print:mt-2 print:leading-4">{issuer.tagline}<br />{issuer.city}{issuerId === "selva" ? ", Ucayali — Perú" : " — Perú"}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-corporate-green">Documento comercial</p>
              <h2 className="mt-2 text-xl font-bold text-corporate-blue">{quotationNumber}</h2>
              <p className="mt-2 text-xs text-slate-500">{issuer.city}, {today}</p>
            </div>
          </div>

          <div className="mt-9 grid grid-cols-2 gap-6 rounded-xl bg-slate-50 p-5 print:mt-5 print:gap-4 print:bg-slate-50 print:p-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Datos del cliente</p>
              <p className="mt-3 text-sm font-bold text-slate-800 print:mt-1">Señores: {client?.company ?? "Seleccione un cliente"} - RUC/DNI: {client?.documento ?? "No registrado"}</p>
              <p className="mt-1 text-xs text-slate-600">Atención: {client?.name ?? "—"}</p>
              <p className="mt-1 text-xs text-slate-600">Teléfono: {client?.phone ?? "—"}</p>
            </div>
            <div className="border-l border-slate-200 pl-6">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Emitido por</p>
              <p className="mt-3 text-sm font-bold text-slate-800">{issuer.name}</p>
              <p className="mt-1 text-xs text-slate-600">RUC: {issuer.ruc}</p>
              <p className="mt-1 text-xs text-slate-600">Dirección: {issuer.address}</p>
              <p className="mt-1 text-xs text-slate-600">Teléfono: {issuer.phone}</p>
              <p className="mt-1 text-xs text-slate-600">Moneda: Dólares americanos (USD)</p>
              <p className="mt-1 text-xs text-slate-600">Vendedor: Área comercial</p>
            </div>
          </div>

          <div className="mt-9 print:mt-5">
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-corporate-blue print:mb-2">Detalle de la oferta</p>
            <figure className="mb-4 overflow-hidden rounded-lg border border-slate-200 bg-white print:mb-2">
              <img src={machine.image} alt={machine.name} className="mx-auto max-h-[430px] w-full object-contain print:max-h-[80mm]" />
              <figcaption className="py-1 text-center text-[10px] text-slate-500">Fotografía referencial</figcaption>
            </figure>
            <div className="mt-4 flex items-center justify-between rounded-xl bg-blue-50 px-5 py-4 print:mt-3 print:px-4 print:py-3">
              <p className="text-xs font-bold uppercase tracking-wide text-corporate-blue">Precio total de la oferta</p>
              <p className="text-xl font-bold text-corporate-blue">{formatCurrency(machine.price)}</p>
            </div>
            <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-corporate-blue text-white">
                    <th className="rounded-l-lg px-3 py-3 font-semibold print:px-2 print:py-2">Especificación</th>
                    <th className="rounded-r-lg px-3 py-3 font-semibold print:px-2 print:py-2">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {firstSpecificationRows.map((row, index) => (
                    <tr key={`first-${row.title}-${index}`} className="border-b border-slate-200 last:border-0">
                      <td className={`px-3 py-3 font-semibold print:px-2 print:py-2 ${index === 0 ? "text-slate-800" : "text-slate-600"}`}>{row.title}</td>
                      <td className={`px-3 py-3 print:px-2 print:py-2 ${index === 0 ? "font-bold text-slate-800" : "text-slate-700"}`}>{row.value}</td>
                    </tr>
                  ))}
                </tbody>
            </table>
          </div>

          {continuedSpecificationRows.length === 0 && description.trim() && <div className="mt-6 rounded-xl border border-green-100 bg-green-50/60 p-5 print:mt-4 print:bg-green-50 print:p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-corporate-green">Descripción</p>
            <p className="whitespace-pre-line break-words text-xs leading-5 text-slate-600 print:leading-4">{description.trim()}</p>
          </div>}

          {continuedSpecificationRows.length === 0 && <p className="mt-8 text-xs leading-5 text-slate-500 print:mt-4 print:leading-4">Agradecemos su preferencia. Quedamos atentos a cualquier consulta sobre esta propuesta comercial.</p>}

          </div>
          {continuedSpecificationRows.length > 0 && <div className="proforma-continuation bg-white print:box-border print:w-[210mm] print:min-h-[297mm] print:px-[16mm] print:pt-[12mm] print:pb-[20mm] print:shadow-none">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-corporate-blue text-white">
                  <th className="rounded-l-lg px-3 py-3 font-semibold print:px-2 print:py-2">Especificación</th>
                  <th className="rounded-r-lg px-3 py-3 font-semibold print:px-2 print:py-2">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {continuedSpecificationRows.map((row, index) => (
                  <tr key={`continued-${row.title}-${index}`} className="border-b border-slate-200">
                    <td className="px-3 py-3 font-semibold text-slate-600 print:px-2 print:py-2">{row.title}</td>
                    <td className="px-3 py-3 text-slate-700 print:px-2 print:py-2">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {description.trim() && <div className="mt-6 rounded-xl border border-green-100 bg-green-50/60 p-5 print:mt-4 print:bg-green-50 print:p-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-corporate-green">Descripción</p>
              <p className="whitespace-pre-line break-words text-xs leading-5 text-slate-600 print:leading-4">{description.trim()}</p>
            </div>}
            <p className="mt-8 text-xs leading-5 text-slate-500 print:mt-4 print:leading-4">Agradecemos su preferencia. Quedamos atentos a cualquier consulta sobre esta propuesta comercial.</p>
          </div>}
          {hasTechnicalImage && <div className="technical-page flex h-[1123px] w-full flex-col bg-white shadow-md print:box-border print:min-h-[297mm] print:w-[210mm] print:px-[12mm] print:pb-[20mm] print:shadow-none">
            <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-slate-200 px-8 print:h-[12mm] print:px-0">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-corporate-blue">Ficha técnica</p>
                <p className="mt-1 text-xs text-slate-500">{machine.name} · {machine.brand} {machine.model}</p>
              </div>
              <img src="/logo-rgr.png" alt="RGR Selva" className="h-auto w-28 object-contain print:w-24" />
            </div>
            <img src={machine.imagenFichaTecnica} alt={`Ficha técnica detallada de ${machine.name}`} className="technical-sheet h-[980px] w-full object-contain print:h-[230mm] print:max-h-[230mm]" />
          </div>}
          {machine.fichaTecnicaExcel && <div className="technical-table-page w-full bg-white px-8 py-8 shadow-md print:box-border print:w-[210mm] print:px-[16mm] print:pt-[12mm] print:pb-[20mm] print:shadow-none">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4 print:mb-4 print:pb-3">
              <div>
                <p className="text-sm font-bold uppercase tracking-wide text-corporate-blue">{machine.fichaTecnicaExcel.title ?? "Ficha técnica"}</p>
                <p className="mt-1 text-xs text-slate-600">{machine.fichaTecnicaExcel.subtitle ?? `${machine.name} · ${machine.brand} ${machine.model}`}</p>
              </div>
              <img src="/logo-rgr.png" alt="RGR Selva" className="h-auto w-28 shrink-0 object-contain print:w-24" />
            </div>
            <TechnicalSheetTable sheet={machine.fichaTecnicaExcel} />
          </div>}
          {machine.fichaTecnicaPdf && (
            <div ref={pdfDocumentRef}>
              <PdfTechnicalPages
                source={machine.fichaTecnicaPdf}
                title={`Ficha técnica · ${machine.name} · ${machine.brand} ${machine.model}`}
              />
            </div>
          )}
          {machine.photos && machine.photos.length > 0 && <div className="gallery-page relative flex h-[1123px] w-full flex-col bg-white p-8 shadow-md print:box-border print:h-[297mm] print:w-[210mm] print:px-[12mm] print:py-[8mm] print:shadow-none">
            <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-slate-200 pb-3 print:h-[12mm]">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-corporate-blue">Galería de la maquinaria</p>
                <p className="mt-1 text-xs text-slate-500">{machine.name} · {machine.brand} {machine.model}</p>
              </div>
              <img src="/logo-rgr.png" alt="RGR Selva" className="h-auto w-28 object-contain print:w-24" />
            </div>
            <div className="gallery-content flex min-h-0 flex-1 flex-col gap-3 pt-4 print:gap-[3mm] print:pt-[3mm]">
              {machine.photos[6] && <figure className="gallery-store flex h-[270px] shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 print:h-[65mm] print:rounded-md">
                <img src={machine.photos[6]} alt={machine.photoDescriptions?.[6]?.trim() || "Foto del local"} className="h-0 min-h-0 w-full flex-1 bg-white p-3 object-contain" />
                {machine.photoDescriptions?.[6]?.trim() && <figcaption className="shrink-0 px-3 py-1.5 text-center text-xs text-slate-600 print:py-1 print:text-[9px]">{machine.photoDescriptions[6].trim()}</figcaption>}
              </figure>}
              <div className={`gallery-detail-grid grid grid-cols-2 gap-3 print:self-start print:gap-[3mm] gallery-detail-count-${machine.photos.slice(0, 6).length}${machine.photos[6] ? " has-store-photo" : ""}`}>
                {machine.photos.slice(0, 6).map((photo, index) => (
                  <figure key={`${index}-${photo.slice(0, 30)}`} className="detail-photo flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-50 print:rounded-md">
                    <img src={photo} alt={machine.photoDescriptions?.[index]?.trim() || `${machine.name}: ${["Frontal", "Posterior", "Lateral izquierda", "Lateral derecha", "Interior 1", "Interior 2"][index]}`} className="h-0 min-h-0 w-full flex-1 bg-white p-3 object-contain" />
                    {machine.photoDescriptions?.[index]?.trim() && <figcaption className="shrink-0 px-3 py-1.5 text-center text-xs text-slate-600 print:py-1 print:text-[9px]">{machine.photoDescriptions[index].trim()}</figcaption>}
                  </figure>
                ))}
              </div>
            </div>
          </div>}
          <div className="proforma-footer hidden border-t border-slate-200 pt-2 text-center print:block">
            <p className="text-[9px] font-medium tracking-wide text-slate-500">{issuer.name.toUpperCase()} · RUC {issuer.ruc} · {issuer.address} · CEL. {issuer.phone}</p>
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-400 print:hidden"><FileText size={14} /> Se abrirá la impresión del navegador; selecciona «Guardar como PDF».</div>
    </section>
  );
}
