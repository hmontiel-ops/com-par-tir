import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "COM-PAR-TIR",
    short_name: "COM-PAR-TIR",
    description:
      "Juego de fiesta en cadena: escribe una palabra, dibújala, adivina y ríe con el resultado.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
    lang: "es-MX",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}

