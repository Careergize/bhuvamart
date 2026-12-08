import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Result } from "./model";

export const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function useLoad<T>(request: () => Promise<Result<T>>, key = "") {
  const current = useRef(request);
  useEffect(() => { current.current = request; }, [request]);
  const [attempt, refresh] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; value: Result<T> }>();
  useEffect(() => {
    let active = true;
    current.current().then(value => { if (active) setResult({ key, attempt, value }); })
      .catch(() => { if (active) setResult({ key, attempt, value: { ok: false, error: { code: "unavailable", message: "The request failed. Try again." } } }); });
    return () => { active = false; };
  }, [key, attempt]);
  return { result: result?.key === key && result.attempt === attempt ? result.value : undefined, refresh: () => refresh(count => count + 1) };
}
export function csv(filename: string, rows: (string | number)[][]) {
  const content = rows.map(row => row.map(value => {
    const cell = typeof value === "string" && /^\s*[=+@-]/.test(value) ? "'" + value : String(value);
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

