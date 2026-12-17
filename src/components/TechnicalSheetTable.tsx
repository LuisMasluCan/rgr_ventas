import type { TechnicalSheet } from "../types";

export default function TechnicalSheetTable({ sheet }: { sheet: TechnicalSheet }) {
  let specificationIndex = 0;

  return (
    <table className="technical-sheet-table w-full text-left text-xs">
      <thead>
        <tr>
          <th scope="col">Especificación</th>
          <th scope="col">Detalle</th>
        </tr>
      </thead>
      <tbody>
        {sheet.rows.map((row, index) => {
          if (row.type === "section") {
            return <tr key={`section-${index}`} className="technical-sheet-section"><th colSpan={2}>{row.title}</th></tr>;
          }

          const rowClass = specificationIndex++ % 2 === 0 ? "technical-sheet-row-even" : "technical-sheet-row-odd";
          return (
            <tr key={`specification-${index}`} className={rowClass}>
              <th scope="row">{row.title}</th>
              <td>{row.value}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
