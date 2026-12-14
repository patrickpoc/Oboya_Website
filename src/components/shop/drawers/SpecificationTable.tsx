"use client";

interface SpecificationTableProps {
  specs: { label: string; value: string }[];
  /** First N rows are packaging/logistics specs and get a highlight. */
  highlightCount?: number;
}

export function SpecificationTable({ specs, highlightCount = 0 }: SpecificationTableProps) {
  if (specs.length === 0) return null;

  return (
    <table className="w-full text-sm">
      <tbody>
        {specs.map((spec, i) => (
          <tr
            key={`${i}-${spec.label}`}
            className={`border-b border-border/50 last:border-0${i < highlightCount ? " bg-oboya-soft-white" : ""}`}
          >
            <th className="py-2 pr-4 pl-2 text-left font-medium text-oboya-blue-dark">
              {spec.label}
            </th>
            <td className="py-2 pr-2 break-words text-muted-foreground">{spec.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
