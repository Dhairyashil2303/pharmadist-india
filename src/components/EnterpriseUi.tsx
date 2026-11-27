"use client";

import React from "react";
import { Download } from "lucide-react";
import { exportToCsv, exportToExcel, exportToPdf } from "@/lib/exports";

export function KpiCard({
  label,
  value,
  subtext,
}: {
  label: string;
  value: string | number;
  subtext?: string;
}) {
  return (
    <div className="rounded-lg border border-[#E6EBF0] bg-white p-4">
      <div className="text-xs font-medium text-[#69798B]">{label}</div>
      <div className="mt-1 text-2xl font-bold text-[#172B3A]">{value}</div>
      {subtext && <div className="mt-1 text-[11px] text-[#69798B]">{subtext}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-[#172B3A]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-[#69798B]">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ExportBar({
  filename,
  title,
  headers,
  rows,
}: {
  filename: string;
  title: string;
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => exportToCsv(filename, headers, rows)}
        className="inline-flex items-center gap-1 rounded-md border border-[#E6EBF0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#172B3A] hover:bg-[#F6F8FA]"
      >
        <Download className="h-3.5 w-3.5" /> CSV
      </button>
      <button
        type="button"
        onClick={() => exportToExcel(filename, title.slice(0, 30), headers, rows)}
        className="inline-flex items-center gap-1 rounded-md border border-[#E6EBF0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#172B3A] hover:bg-[#F6F8FA]"
      >
        <Download className="h-3.5 w-3.5" /> XLSX
      </button>
      <button
        type="button"
        onClick={() => exportToPdf(filename, title, headers, rows)}
        className="inline-flex items-center gap-1 rounded-md border border-[#E6EBF0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#172B3A] hover:bg-[#F6F8FA]"
      >
        <Download className="h-3.5 w-3.5" /> PDF
      </button>
    </div>
  );
}

export function DataTable({
  headers,
  rows,
  emptyMessage = "No records found. All metrics start at 0 until real transactions are created.",
}: {
  headers: string[];
  rows: React.ReactNode[][];
  emptyMessage?: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#E6EBF0] bg-white">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E6EBF0] bg-[#F6F8FA] text-[11px] font-semibold uppercase tracking-wider text-[#69798B]">
            <tr>
              {headers.map((h) => (
                <th key={h} className="px-4 py-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EBF0]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={headers.length} className="px-4 py-8 text-center text-[#69798B]">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-[#F6F8FA]/60">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-4 py-3 text-[#172B3A]">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
