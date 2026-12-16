import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roam — Voice Travel Planner",
  description:
    "Plan your next trip with just your voice. Verified places, deterministic INR budgets, and interactive OpenStreetMap routes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4f7f7] text-slate-900 antialiased selection:bg-teal-500/20">
        {children}
      </body>
    </html>
  );
}
