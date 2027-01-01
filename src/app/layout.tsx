import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "COM-PAR-TIR",
  description:
    "Juego de fiesta en cadena: escribe una palabra, dibújala, adivina y ríe con el resultado.",
  other: {
    google: "notranslate",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>): ReactNode {
  return (
    <html
      lang="es-MX"
      translate="no"
      className={`${inter.variable} ${jetbrainsMono.variable} notranslate h-full antialiased`}
    >
      <body className="min-h-dvh bg-background font-sans text-slate-900">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
