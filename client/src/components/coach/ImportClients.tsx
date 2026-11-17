import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  IMPORT_TEMPLATE_HEADER,
  IMPORT_TEMPLATE_ROWS,
  MAX_IMPORT_ROWS,
  readClientImport,
  toCsv,
  type ClientImportRow,
} from "@shared/clientData";
import { AlertTriangle, CheckCircle2, Download, FileUp, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

function downloadTemplate() {
  const blob = new Blob([`﻿${toCsv([[...IMPORT_TEMPLATE_HEADER], ...IMPORT_TEMPLATE_ROWS])}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "coachos-clients-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

const MAX_FILE_BYTES = 1024 * 1024;

/**
 * Import clients from a CSV: pick a file, check the preview (problems
 * highlighted per row), then add the rows that are fine. Nothing is saved
 * until the coach confirms.
 */
export function ImportClients({ existingNames, onClose, onImported }: { existingNames: string[]; onClose: () => void; onImported: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ReturnType<typeof readClientImport> | null>(null);
  const importMany = trpc.clients.importMany.useMutation({
    onSuccess: ({ added }) => {
      toast.success(`Added ${added} client${added === 1 ? "" : "s"}.`);
      onImported();
      onClose();
    },
    onError: error => toast.error(error.message),
  });

  const readFile = async (file: File) => {
    setFileName(file.name);
    if (file.size > MAX_FILE_BYTES) {
      setResult({ fileErrors: ["That file is over 1 MB. Import up to 200 clients at a time."], rows: [], unknownColumns: [] });
      return;
    }
    setResult(readClientImport(await file.text(), existingNames));
  };

  const valid = result?.rows.filter(row => row.values) ?? [];
  const invalid = result?.rows.filter(row => !row.values) ?? [];

  return (
    <div className="border-t border-border bg-white/3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Import clients from a spreadsheet</h3>
          <p className="mt-1 text-xs leading-relaxed text-soft">
            Save your sheet as CSV with the columns <strong className="text-foreground">name, goal, experience level, sessions per week</strong>{" "}
            and, if you like, email, phone, equipment and notes. Up to {MAX_IMPORT_ROWS} clients at a time. You'll see a preview before anything is saved.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close import" className="text-soft hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={downloadTemplate}
          className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground"
        >
          <Download className="h-3.5 w-3.5" /> Download template
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="flex items-center gap-1.5 rounded-xl border border-lime/40 bg-lime-soft px-3 py-2 text-xs font-semibold text-lime"
        >
          <FileUp className="h-3.5 w-3.5" /> {fileName ? "Choose another file" : "Choose CSV file"}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label="CSV file to import"
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) void readFile(file);
            event.target.value = "";
          }}
        />
        {fileName && <span className="self-center text-xs text-soft">{fileName}</span>}
      </div>

      {result && result.fileErrors.length > 0 && (
        <div className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
          {result.fileErrors.map(error => (
            <p key={error}>{error}</p>
          ))}
        </div>
      )}

      {result && result.rows.length > 0 && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="flex items-center gap-1 text-lime">
              <CheckCircle2 className="h-3.5 w-3.5" /> {valid.length} ready
            </span>
            {invalid.length > 0 && (
              <span className="flex items-center gap-1 text-danger">
                <AlertTriangle className="h-3.5 w-3.5" /> {invalid.length} with problems (will be skipped)
              </span>
            )}
            {result.unknownColumns.length > 0 && <span className="text-soft">Ignored columns: {result.unknownColumns.join(", ")}</span>}
          </div>
          <div className="mt-2 max-h-80 overflow-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0E1526] text-soft">
                <tr>
                  {["Row", "Name", "Goal", "Level", "Sessions", "Contact", "Check"].map(head => (
                    <th key={head} className="px-3 py-2 font-semibold">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map(row => (
                  <PreviewRow key={row.line} row={row} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {invalid.length > 0 && <span className="text-xs text-soft">Fix the highlighted rows in your file and import them again later.</span>}
            <button
              type="button"
              disabled={valid.length === 0 || importMany.isPending}
              onClick={() => importMany.mutate({ rows: valid.map(row => row.raw) })}
              className="rounded-xl bg-lime px-3.5 py-2 text-xs font-semibold text-lime-foreground disabled:opacity-50"
            >
              {importMany.isPending ? "Adding…" : `Add ${valid.length} client${valid.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function PreviewRow({ row }: { row: ClientImportRow }) {
  const bad = !row.values;
  const contact = [row.raw.email, row.raw.phone].filter(value => value?.trim()).length;
  return (
    <tr className={cn("border-t border-border align-top", bad && "bg-danger/8")}>
      <td className="tnum px-3 py-2 text-soft">{row.line}</td>
      <td className="px-3 py-2 font-medium">{row.raw.name || <span className="text-soft">—</span>}</td>
      <td className="px-3 py-2">{row.raw.goal}</td>
      <td className="px-3 py-2">{row.values?.experienceLevel ?? row.raw.experienceLevel}</td>
      <td className="tnum px-3 py-2">{row.raw.daysPerWeek}</td>
      <td className="px-3 py-2 text-soft">{contact ? "On file (hidden)" : "—"}</td>
      <td className="px-3 py-2">
        {bad ? (
          <ul className="space-y-0.5 text-danger">
            {row.errors.map(error => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : row.warnings.length > 0 ? (
          <span className="text-warn">{row.warnings.join("; ")}</span>
        ) : (
          <span className="text-lime">OK</span>
        )}
      </td>
    </tr>
  );
}
