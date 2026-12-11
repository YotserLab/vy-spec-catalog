import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://spec-catalog.yotserlab.com",
  output: "static",
  vite: {
    plugins: [tailwindcss()],
  },
});
