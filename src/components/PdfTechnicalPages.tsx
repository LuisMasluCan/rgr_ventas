import { useEffect, useState } from "react";

interface PdfTechnicalPagesProps {
  source: string;
  title: string;
  logoUrl?: string;
  showHeader?: boolean;
}

export default function PdfTechnicalPages({
  source,
  title,
  logoUrl,
  showHeader = false,
}: PdfTechnicalPagesProps) {
  const [pages, setPages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const renderPages = async () => {
      setLoading(true);
      setError("");
      setPages([]);

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();

        const response = await fetch(source);
        if (!response.ok) throw new Error("No se pudo descargar el PDF.");
        const data = new Uint8Array(await response.arrayBuffer());
        const document = await pdfjs.getDocument({ data }).promise;
        const renderedPages: string[] = [];

        for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = window.document.createElement("canvas");
          const context = canvas.getContext("2d");
          if (!context) throw new Error("No se pudo preparar la vista del PDF.");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);

          await page.render({ canvasContext: context, viewport }).promise;
          renderedPages.push(canvas.toDataURL("image/jpeg", 0.92));
        }

        if (!cancelled) setPages(renderedPages);
      } catch (pageError) {
        if (!cancelled) {
          setError(pageError instanceof Error ? pageError.message : "No se pudo mostrar el PDF.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void renderPages();
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (loading) {
    return <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 print:hidden">Preparando las páginas del PDF…</p>;
  }

  if (error) {
    return <a href={source} target="_blank" rel="noreferrer" className="inline-block rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-corporate-blue">Abrir PDF original</a>;
  }

  return (
    <>
      {pages.map((page, index) => (
        <div
          key={`${index}-${page.slice(0, 40)}`}
          className="technical-pdf-page flex h-[1123px] w-full flex-col bg-white shadow-md print:box-border print:h-[297mm] print:w-[210mm] print:shadow-none"
        >
          {showHeader && logoUrl && (
            <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-slate-200 px-8 print:h-[12mm] print:px-[12mm]">
              <p className="text-xs font-bold uppercase tracking-widest text-corporate-blue">{title}</p>
              <img src={logoUrl} alt="RGR Selva" className="h-auto w-28 object-contain print:w-24" />
            </div>
          )}
          <div className="min-h-0 flex-1 bg-white p-4 print:p-[8mm]">
            <img
              src={page}
              alt={`${title}, página ${index + 1} de ${pages.length}`}
              className="h-full w-full object-contain"
            />
          </div>
        </div>
      ))}
    </>
  );
}
