import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NimbusLab — Mini IaaS Console | Cloud Hackathon 2026",
  description:
    "Simulated Infrastructure-as-a-Service (IaaS) console for ABES Engineering College lab VM provisioning, placement, live migration, multi-tenancy, and event-log metering.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased min-h-screen">{children}</body>
    </html>
  );
}
