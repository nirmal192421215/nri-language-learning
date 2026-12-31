import { ScrollViewStyleReset } from 'expo-router/html';
import type { ReactNode } from 'react';

const SITE_URL = 'https://nri-language-learning.vercel.app';

const structuredData = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'EducationalApplication',
  name: 'NRI Kids!',
  url: SITE_URL,
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web, iOS, Android',
  isAccessibleForFree: true,
  inLanguage: ['en', 'ta', 'hi', 'te', 'ml', 'kn'],
  description:
    'Free, kid-friendly language learning platform for Tamil, Hindi, Telugu, Malayalam, and Kannada.',
});

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>NRI Kids! 🐒 Learn Your Roots</title>
        <meta name="description" content="Fun, free language lessons for NRI kids! Learn Tamil, Hindi, Telugu, Malayalam & Kannada with games, stories and more." />
        <meta name="theme-color" content="#22C55E" />
        <link rel="canonical" href={SITE_URL} />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/og-image.png" />

        <meta property="og:title" content="NRI Kids! 🌺 Learn Your Heritage Language" />
        <meta property="og:description" content="Fun lessons. Real fluency. Every day! Learn Tamil, Hindi, Telugu, Malayalam & Kannada for free." />
        <meta property="og:image" content={`${SITE_URL}/og-image.png`} />
        <meta property="og:url" content={SITE_URL} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="NRI Kids!" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="NRI Kids! Learn Your Heritage Language" />
        <meta name="twitter:description" content="Fun, free lessons. Real fluency. Every day!" />
        <meta name="twitter:image" content={`${SITE_URL}/og-image.png`} />

        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />

        <ScrollViewStyleReset />

        <style dangerouslySetInnerHTML={{ __html: responsiveBackground }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

const responsiveBackground = `
body {
  background-color: #fff;
}
:focus-visible {
  outline: 3px solid #22C55E;
  outline-offset: 2px;
}
@media (prefers-color-scheme: dark) {
  body {
    background-color: #111827;
  }
}`;
