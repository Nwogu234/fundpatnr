import type { MetadataRoute } from "next";

/** Makes FundPatnr installable on a phone. It opens on Talk; ?source=app tells installed visits apart. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FundPatnr",
    short_name: "FundPatnr",
    description: "Your AI funding partner. Say what you need: change your pitch, check a deadline, share your summary.",
    start_url: "/workspace/talk?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F8FAFC",
    theme_color: "#F8FAFC",
    lang: "en-GB",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the icon on Android.
    shortcuts: [
      { name: "Talk", url: "/workspace/talk?source=app" },
      { name: "Apply", url: "/workspace/apply?source=app" },
      { name: "Pitch pack", url: "/workspace/pitch?source=app" },
    ],
  };
}
