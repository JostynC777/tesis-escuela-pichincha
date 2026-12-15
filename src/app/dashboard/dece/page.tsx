"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function DeceRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard/dece/students");
  }, [router]);

  return (
    <div className="p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
      <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
      <span>Abriendo Nómina de Estudiantes DECE...</span>
    </div>
  );
}
