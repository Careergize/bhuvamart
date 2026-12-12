import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Result } from "./model";

export const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function useLoad<T>(request: () => Promise<Result<T>>, key = "", refreshEveryMs = 0) {
  const current = useRef(request);
  useEffect(() => { current.current = request; }, [request]);
  const [attempt, refresh] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; value: Result<T> }>();
  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = () => {
      const version = ++latest;
      current.current().then(value => { if (active && version === latest) setResult({ key, attempt, value }); })
        .catch(() => { if (active && version === latest) setResult({ key, attempt, value: { ok: false, error: { code: "unavailable", message: "The request failed. Try again." } } }); });
    };
    const refreshVisible = () => { if (!document.hidden) load(); };
    load();
    const timer = refreshEveryMs > 0 ? window.setInterval(refreshVisible, refreshEveryMs) : undefined;
    if (refreshEveryMs > 0) window.addEventListener("focus", refreshVisible);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", refreshVisible); };
  }, [key, attempt, refreshEveryMs]);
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

