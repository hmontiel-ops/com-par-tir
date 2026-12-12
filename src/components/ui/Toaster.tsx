"use client";

import type { ReactNode } from "react";
import { Toaster as SonnerToaster } from "sonner";

export function Toaster(): ReactNode {
  return (
    <SonnerToaster
      position="top-center"
      richColors
      closeButton
      toastOptions={{
        className: "font-sans text-sm",
      }}
    />
  );
}

