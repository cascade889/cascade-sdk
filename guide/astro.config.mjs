import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { base, description, repository, site, title } from "./site.mjs";
import sidebar from "./src/sidebar.json" with { type: "json" };

export default defineConfig({
  site,
  base,
  integrations: [
    starlight({
      title,
      description,
      logo: { src: "./src/assets/logo.svg" },
      favicon: "/favicon.svg",
      customCss: ["./src/styles/theme.css"],
      social: [{ icon: "github", label: "GitHub", href: repository }],
      lastUpdated: false,
      sidebar,
    }),
  ],
});
