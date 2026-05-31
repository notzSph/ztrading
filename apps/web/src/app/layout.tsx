import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

/* Core Style */
import "@/lib/styles/globals.scss";
/* Width */
import "@/lib/styles/width.scss";
/* Colors */
import "@/lib/styles/colors.scss";
/* Flex */
import "@/lib/styles/flex.scss";
/* Margins & Paddings */
import "@/lib/styles/margin-padding.scss";
/* Display */
import "@/lib/styles/display.scss";
/* Min Width */
import "@/lib/styles/min-width.scss";
import LayoutListener from "./layoutListener";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "zTrading Hub",
  description: "Trading research and analytics platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="night">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <LayoutListener>{children}</LayoutListener>
      </body>
    </html>
  );
}
