import { Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata = {
  title: "Chakki — Mill Owner Portal",
  description: "Live Rate Board, Duty Status & Order Management for Local Flour Mills",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Chakki",
  },
  icons: {
    icon: [
      { url: "/icons/icon.svg?v=4", type: "image/svg+xml" },
      { url: "/icons/icon-192x192.png?v=4", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png?v=4", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png?v=4", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#D97706",
};


import { AuthProvider } from "@/lib/authContext";
import { PWA_EARLY_CAPTURE_SCRIPT } from "@ladwan/database/pwa";

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} h-full antialiased font-sans`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PWA_EARLY_CAPTURE_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-stone-900 text-stone-100 selection:bg-amber-500 selection:text-stone-950">
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}

