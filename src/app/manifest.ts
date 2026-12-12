import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Study Buddies",
    short_name: "Study Buddies",
    description: "Study together: focus timer, notes, flashcards, quizzes and group chat.",
    start_url: "/home",
    display: "standalone",
    background_color: "#f4f1fb",
    theme_color: "#7c6bd6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
