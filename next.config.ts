import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // A stray lockfile in ~ makes Next guess the wrong workspace root.
  turbopack: { root: path.resolve(__dirname) },
  // The game loads its files by relative path, so it only works from its full address.
  redirects: async () => [{ source: "/longback", destination: "/longback/index.html", permanent: false }],
};

export default nextConfig;
