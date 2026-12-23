import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Quran Sight - Visual Exploration',
  description: 'A visual exploration tool for the Quran using spiral patterns',
  authors: [{ name: 'Bilal Ghalib' }],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic&display=swap"
          rel="stylesheet"
        />
        {/* Visit counts (Umami on our own server, no cookies). Live addresses only. */}
        <script
          defer
          src="https://stats.bilalghalib.com/script.js"
          data-website-id="a6153c9f-aefe-4ecd-b6b7-413f20026b1d"
          data-domains="quran.77-216-175-84.sslip.io,quran.adab.studio"
        />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
