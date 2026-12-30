import { Outfit } from "next/font/google";
import { PWA_EARLY_CAPTURE_SCRIPT } from "@ladwan/database/pwa";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata = {
  title: "Ladwan — Fresh Stone-Ground Atta",
  description:
    "Hyper-local chakki delivery network. Fresh stone milling begins only after you order, delivered in 30–45 minutes.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ladwan",
  },
};

export const viewport = {
  themeColor: "#1c1917",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="hi"
      className={`${outfit.variable} h-full antialiased dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PWA_EARLY_CAPTURE_SCRIPT }} />
      </head>
      <body
        className="min-h-full flex flex-col bg-stone-950 text-stone-100 font-sans selection:bg-amber-500 selection:text-stone-950"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
