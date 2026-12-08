// Reporte PDF de gastos y compras de un periodo: lo que la tienda necesita
// para la factura o la declaración. Lleva los gastos que muestra la tabla
// (con sus filtros), sin los anulados, el total por categoría y por "pagado
// con", y la lista con a quién se le compró y el folio de la factura.
import { Text, View } from "@react-pdf/renderer";
import {
  type Column,
  ReportDocument,
  SummaryBoxes,
  TableHeader,
  TableRow,
  currentUserName,
  downloadPdf,
  pdfDate,
  pdfMoney,
  styles,
} from "./report-layout";

export type ExpensesReportData = {
  periodLabel: string;
  from: string; // YYYY-MM-DD, ambos inclusive
  to: string;
  filters: string[];
  expenses: {
    date: string; // YYYY-MM-DD
    vendor: string; // "Sin nombre" si no se anotó
    invoiceFolio: string; // "Sin factura" si no hay
    category: string;
    source: string;
    description: string;
    total: number;
  }[];
};

const COLUMNS: Column[] = [
  { label: "Fecha", flex: 1.3 },
  { label: "Comprado a", flex: 2 },
  { label: "Factura", flex: 1.4 },
  { label: "Qué se compró", flex: 3.6 },
  { label: "Categoría", flex: 1.6 },
  { label: "Pagado con", flex: 1.8 },
  { label: "Total", flex: 1.4, align: "right" },
];

const SUM_COLUMNS: Column[] = [
  { label: "Concepto", flex: 4 },
  { label: "Gastos", flex: 1, align: "center" },
  { label: "Total", flex: 1.5, align: "right" },
];

function groupTotals(rows: ExpensesReportData["expenses"], key: "category" | "source") {
  const map = new Map<string, { count: number; total: number }>();
  for (const r of rows) {
    const t = map.get(r[key]) ?? { count: 0, total: 0 };
    t.count += 1;
    t.total += r.total;
    map.set(r[key], t);
  }
  return [...map.entries()].sort((a, b) => b[1].total - a[1].total);
}

export function ExpensesDocument({
  data,
  generatedBy,
}: {
  data: ExpensesReportData;
  generatedBy: string;
}) {
  const range =
    data.from === data.to ? pdfDate(data.from) : `Del ${pdfDate(data.from)} al ${pdfDate(data.to)}`;
  const total = data.expenses.reduce((sum, e) => sum + e.total, 0);
  const withInvoice = data.expenses.filter((e) => e.invoiceFolio !== "Sin factura");

  return (
    <ReportDocument title="Gastos y compras" subtitle={`${data.periodLabel}\n${range}`} generatedBy={generatedBy}>
      {data.filters.length > 0 && (
        <Text style={[styles.muted, { marginBottom: 10 }]}>Filtros: {data.filters.join(" · ")}.</Text>
      )}

      <SummaryBoxes
        items={[
          { label: "Gastos", value: String(data.expenses.length) },
          { label: "Total gastado", value: pdfMoney(total) },
          {
            label: "Con factura",
            value: pdfMoney(withInvoice.reduce((sum, e) => sum + e.total, 0)),
            hint: `${withInvoice.length} de ${data.expenses.length}`,
          },
        ]}
      />

      {data.expenses.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Por categoría</Text>
          <View>
            <TableHeader columns={SUM_COLUMNS} />
            {groupTotals(data.expenses, "category").map(([name, t]) => (
              <TableRow key={name} columns={SUM_COLUMNS} cells={[name, String(t.count), pdfMoney(t.total)]} />
            ))}
          </View>

          <Text style={styles.sectionTitle}>Por de dónde salió el dinero</Text>
          <View>
            <TableHeader columns={SUM_COLUMNS} />
            {groupTotals(data.expenses, "source").map(([name, t]) => (
              <TableRow key={name} columns={SUM_COLUMNS} cells={[name, String(t.count), pdfMoney(t.total)]} />
            ))}
          </View>
        </>
      )}

      <Text style={styles.sectionTitle}>Detalle</Text>
      {data.expenses.length === 0 ? (
        <Text style={styles.muted}>No hay gastos en este periodo.</Text>
      ) : (
        <View>
          <TableHeader columns={COLUMNS} />
          {data.expenses.map((e, i) => (
            <TableRow
              key={i}
              columns={COLUMNS}
              cells={[
                pdfDate(e.date),
                e.vendor,
                e.invoiceFolio,
                e.description,
                e.category,
                e.source,
                pdfMoney(e.total),
              ]}
            />
          ))}
          <TableRow bold columns={COLUMNS} cells={["Total", "", "", "", "", "", pdfMoney(total)]} />
        </View>
      )}
    </ReportDocument>
  );
}

export async function exportExpensesPdf(data: ExpensesReportData) {
  const generatedBy = await currentUserName();
  const name = data.from === data.to ? `Gastos_${data.from}` : `Gastos_${data.from}_al_${data.to}`;
  await downloadPdf(<ExpensesDocument data={data} generatedBy={generatedBy} />, `${name}.pdf`);
}
