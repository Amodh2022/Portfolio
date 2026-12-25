import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // A stray lockfile in ~ makes Next guess the wrong workspace root.
  turbopack: { root: path.resolve(__dirname) },
  // The game used to live here; keep links that were already shared working.
  redirects: async () => [{ source: "/longback/index.html", destination: "/longback", permanent: false }],
};

export default nextConfig;
