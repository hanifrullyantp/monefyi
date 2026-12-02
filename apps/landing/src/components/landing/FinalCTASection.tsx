"use client";
import { motion } from "framer-motion";
import { CheckCircle2, ArrowRight } from "lucide-react";
import { useContentStore } from "@/lib/store/contentStore";
import { Container } from "@/components/shared/Container";

export function FinalCTASection() {
  const { content } = useContentStore();
  const { finalCta } = content;

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: "smooth" });
  };

  return (
    <section
      className="py-14 md:py-28 relative overflow-hidden"
      style={{ background: "linear-gradient(115deg, #064B36 0%, #075D43 56%, #1C7453 100%)" }}
    >
      {/* RAB Architectural Blueprint Grid */}
      <div className="hero-grid absolute inset-0 pointer-events-none opacity-75" />

      <Container className="relative">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="max-w-4xl mx-auto text-center"
        >
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-[-0.03em] text-white leading-tight mb-6">
            {finalCta.title}
          </h2>
          <p className="text-lg md:text-xl text-[#DBECDF] leading-relaxed mb-10 max-w-3xl mx-auto">
            {finalCta.subtitle}
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
            <button
              onClick={() => scrollTo("harga")}
              className="flex items-center justify-center gap-2 bg-white hover:bg-[#EAF7F1] text-[#064E3B] rounded-xl px-8 py-4 font-bold text-lg shadow-lg transition-all"
            >
              {finalCta.ctaPrimary}
              <ArrowRight className="w-5 h-5" />
            </button>
            <button
              onClick={() => scrollTo("harga")}
              className="flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/25 rounded-xl px-8 py-4 font-medium text-base transition-all"
            >
              {finalCta.ctaSecondary}
            </button>
          </div>

          {/* Trust Indicators */}
          <div className="flex flex-wrap justify-center gap-6">
            {finalCta.trustItems.map((item) => (
              <span key={item} className="flex items-center gap-2 text-[#E6F2E7] text-sm">
                <CheckCircle2 className="w-4 h-4 text-[#C5E3CE]" />
                {item}
              </span>
            ))}
          </div>
        </motion.div>
      </Container>
    </section>
  );
}
