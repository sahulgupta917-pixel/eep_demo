"use client";

// One "Export" button for any table: Excel (.xlsx) or CSV.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { downloadCsv, downloadXlsx } from "@/lib/utils";

export default function ExportMenu({
  filename,
  rows,
  sheet,
  label = "Export",
}: {
  /** file name without the extension */
  filename: string;
  /** built only when the person clicks, so big tables cost nothing until then */
  rows: () => Record<string, unknown>[];
  sheet?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const name = filename.replace(/\.(csv|xlsx)$/i, "");
  const go = (kind: "xlsx" | "csv") => {
    setOpen(false);
    const r = rows();
    if (!r.length) return;
    if (kind === "xlsx") void downloadXlsx(name, r, sheet);
    else downloadCsv(name, r);
  };
  return (
    <div ref={box} className="relative inline-block">
      <button
        type="button"
        className="btn-ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Download size={16} /> {label} <ChevronDown size={14} className="-mr-1 opacity-60" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1 w-48 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200"
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
            onClick={() => go("xlsx")}
          >
            <FileSpreadsheet size={16} className="text-emerald-600" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
            onClick={() => go("csv")}
          >
            <FileText size={16} className="text-slate-500" /> CSV (.csv)
          </button>
        </div>
      )}
    </div>
  );
}
