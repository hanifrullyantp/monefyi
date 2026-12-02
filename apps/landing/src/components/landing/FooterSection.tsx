"use client";
import { Link, Share2, Play } from "lucide-react";
import { EstimatorLogo } from "@/components/brand/EstimatorLogo";
import { useContentStore } from "@/lib/store/contentStore";
import { Container } from "@/components/shared/Container";

const socialIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Instagram: Share2,
  Facebook: Link,
  YouTube: Play,
  TikTok: Play,
  LinkedIn: Link,
};

import { EditableText } from "@/components/shared/EditableText";

export function FooterSection() {
  const { content } = useContentStore();
  const { footer } = content;

  return (
    <footer className="bg-[#064B36] text-white pt-16 pb-8 border-t border-[#157F5F]/30">
      <Container>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-white/15">
          {/* About */}
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2 font-extrabold text-lg mb-4">
              <EstimatorLogo variant="lockup-dark" size={28} />
            </div>
            <p className="text-sm text-[#DBECDF] max-w-sm leading-relaxed">
              <EditableText section="footer" field="tagline" value={footer.tagline} multiline />
            </p>
          </div>

          {/* Navigation */}
          <div>
            <h4 className="font-bold text-white mb-4">Navigasi</h4>
            <ul className="space-y-2">
              {footer.navLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="text-sm text-[#C5E3CE] hover:text-white transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="font-bold text-white mb-4">Kontak</h4>
            <ul className="space-y-2 text-sm text-[#C5E3CE]">
              <li><EditableText section="footer" field="email" value={footer.email} /></li>
              <li>WA: <EditableText section="footer" field="whatsapp" value={footer.whatsapp} /></li>
              <li>IG: <EditableText section="footer" field="instagram" value={footer.instagram} /></li>
            </ul>
            <h4 className="font-bold text-white mb-3 mt-6">Ikuti Kami</h4>
            <div className="flex flex-wrap gap-2">
              {footer.socialLinks.map((social) => {
                const Icon = socialIconMap[social.platform];
                return (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 rounded-xl bg-white/10 hover:bg-[#157F5F] flex items-center justify-center transition-colors"
                    aria-label={social.platform}
                  >
                    {Icon ? <Icon className="w-4 h-4" /> : <span className="text-xs">{social.platform[0]}</span>}
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom */}
        <div className="pt-8 text-center space-y-2">
          <p className="text-xs text-[#C5E3CE]/80">{footer.disclaimer}</p>
          <p className="text-xs text-[#C5E3CE]/60">{footer.copyright}</p>
          <p className="text-xs text-[#C5E3CE]/50">{footer.madeWith}</p>
        </div>
      </Container>
    </footer>
  );
}
