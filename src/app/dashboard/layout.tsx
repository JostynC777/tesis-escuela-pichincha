"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { ToastProvider } from "@/components/dashboard/ToastContext";
import { getUserCourseScope } from "@/lib/roleScope";
import { Loader2 } from "lucide-react";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roleChecked, setRoleChecked] = useState(false);
  const [isStudent, setIsStudent] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function enforceIsolation() {
      try {
        const scope = await getUserCourseScope();
        if (cancelled) return;
        const studentMode =
          scope.rol === "estudiante" || scope.rol === "familia";
        setIsStudent(studentMode);

        if (studentMode && pathname !== "/dashboard/student") {
          router.replace("/dashboard/student");
          return;
        }
      } catch {
        // fail-closed: keep roleChecked true
      } finally {
        if (!cancelled) setRoleChecked(true);
      }
    }

    enforceIsolation();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  const blockedNonStudentRoute =
    roleChecked && isStudent && pathname !== "/dashboard/student";

  return (
    <ToastProvider>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex">
        {/* Sidebar oculto por completo para estudiantes/familias */}
        {roleChecked && !isStudent && (
          <DashboardSidebar
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Main Content Area */}
        <div
          className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${
            roleChecked && !isStudent ? "md:pl-64" : ""
          }`}
        >
          <DashboardHeader
            onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
          />
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {!roleChecked || blockedNonStudentRoute ? (
              <div className="p-12 bg-white rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
                <span>Verificando acceso institucional...</span>
              </div>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
