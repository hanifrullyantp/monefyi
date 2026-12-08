import { Manrope } from "next/font/google";
import { FroyekLandingDev } from "./FroyekLandingDev";

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});

export async function FroyekHome() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Froyek",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        offers: [
          {
            "@type": "Offer",
            name: "Standard",
            price: "299000",
            priceCurrency: "IDR",
          },
          {
            "@type": "Offer",
            name: "Pro",
            price: "499000",
            priceCurrency: "IDR",
          },
        ],
      },
      {
        "@type": "Organization",
        name: "Froyek",
        url: "https://froyek.com",
      },
    ],
  };

  return (
    <div className={`froyek-site ${manrope.variable}`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <FroyekLandingDev />
    </div>
  );
}
