import type { Metadata, Viewport } from "next";
import { Nunito, Geist_Mono } from "next/font/google";
import { I18nProvider } from "@/lib/i18n";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Bilearn — AI Quiz Arena & Study Sheet",
  description:
    "Ubah PDF, DOCX, PPTX, Excel, dan catatan materi menjadi kuis interaktif ala Kahoot dengan KaTeX, grafik matplotlib, SVG, dan Auto-Plan 100% materi.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1b1a2e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`dark ${nunito.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-[#F8F9FE] text-slate-900 dark:bg-[#121121] dark:text-slate-100 transition-colors">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
