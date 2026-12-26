import type { Metadata } from "next";
import { Hind_Siliguri } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hind-siliguri",
  display: "swap",
});

export const metadata: Metadata = {
  title: "HSC প্রশ্ন বিল্ডার",
  description:
    "HSC শিক্ষক ও কোচিং সেন্টারের জন্য বাংলা, ইংরেজি, ICT (C ও Python) এবং বিজ্ঞান প্রশ্নপত্র জেনারেটর।",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="bn"
      className={`${hindSiliguri.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
