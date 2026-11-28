"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, "title" | "variant">> {
  id: string;
  description?: string;
}

interface ToastContextValue {
  pushToast: (input: ToastInput) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const NOOP_TOAST: ToastContextValue = {
  pushToast: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
};

const ToastContext = createContext<ToastContextValue>(NOOP_TOAST);

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; iconWrap: string; title: string; icon: typeof CheckCircle2 }
> = {
  success: {
    container: "border-emerald-200 bg-white text-slate-900",
    iconWrap: "bg-emerald-50 text-emerald-700",
    title: "text-slate-900",
    icon: CheckCircle2,
  },
  error: {
    container: "border-red-200 bg-white text-slate-900",
    iconWrap: "bg-red-50 text-red-700",
    title: "text-slate-900",
    icon: AlertCircle,
  },
  warning: {
    container: "border-amber-200 bg-white text-slate-900",
    iconWrap: "bg-amber-50 text-amber-700",
    title: "text-slate-900",
    icon: AlertTriangle,
  },
  info: {
    container: "border-slate-200 bg-white text-slate-900",
    iconWrap: "bg-brand-50 text-brand-600",
    title: "text-slate-900",
    icon: Info,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (input: ToastInput) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const variant = input.variant ?? "info";
      const durationMs = input.durationMs ?? (variant === "error" ? 6000 : 4200);

      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          title: input.title,
          description: input.description,
          variant,
        },
      ]);

      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      pushToast,
      success: (title, description) =>
        pushToast({ title, description, variant: "success" }),
      error: (title, description) =>
        pushToast({ title, description, variant: "error" }),
      warning: (title, description) =>
        pushToast({ title, description, variant: "warning" }),
      info: (title, description) =>
        pushToast({ title, description, variant: "info" }),
    }),
    [pushToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-5 sm:top-5 sm:w-full sm:max-w-sm sm:items-end sm:px-0"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              role={toast.variant === "error" ? "alert" : "status"}
              className={`animate-toast-in pointer-events-auto flex w-full items-start gap-3 rounded-lg border p-3.5 shadow-lg ring-1 ring-black/5 ${style.container}`}
            >
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${style.iconWrap}`}
              >
                <Icon className="h-4 w-4" />
              </div>

              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium leading-snug ${style.title}`}>
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    {toast.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
