import type { Metadata } from "next";
import Link from "next/link";

const description = "Surf a mile of angry dragon, tail to head, in this 3D browser game.";

export const metadata: Metadata = {
  metadataBase: new URL("https://portfolio-ef1q.vercel.app"),
  title: "Longback · Amodh Nadiger",
  description,
  openGraph: { title: "Longback", description, images: [{ url: "/games/longback/cover.webp", width: 1280, height: 720 }] },
};

export default function LongbackPage() {
  return (
    <main className="game-page">
      <nav className="game-bar">
        <Link href="/#arcade">&larr; Portfolio</Link>
        <h1 className="pixel">Longback</h1>
      </nav>
      <iframe src="/games/longback/index.html" title="Longback, the game" allow="autoplay; fullscreen" />
    </main>
  );
}
