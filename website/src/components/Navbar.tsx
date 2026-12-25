import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight } from 'lucide-react';
import { GraphiteLogo } from './GraphiteLogo';

gsap.registerPlugin(ScrollTrigger);

interface NavbarProps {
  onScrollTo: (selector: string) => void;
}

export function Navbar({ onScrollTo }: NavbarProps) {
  const navRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const inner = innerRef.current;
    if (!nav || !inner) return;

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        start: 'top+=36 top',
        onEnter: () => {
          gsap.to(inner, {
            paddingTop: 10,
            paddingBottom: 10,
            duration: 0.25,
            ease: 'power2.out',
          });
          gsap.to(nav, {
            backgroundColor: 'rgba(20, 20, 22, 0.84)',
            borderBottomColor: '#333333',
            duration: 0.25,
            ease: 'power2.out',
          });
        },
        onLeaveBack: () => {
          gsap.to(inner, {
            paddingTop: 18,
            paddingBottom: 18,
            duration: 0.25,
            ease: 'power2.out',
          });
          gsap.to(nav, {
            backgroundColor: 'rgba(20, 20, 22, 0.25)',
            borderBottomColor: 'rgba(51, 51, 51, 0)',
            duration: 0.25,
            ease: 'power2.out',
          });
        },
      });
    }, navRef);

    return () => ctx.revert();
  }, []);

  return (
    <header
      ref={navRef}
      style={{
        backgroundColor: 'rgba(20, 20, 22, 0.25)',
        borderBottomColor: 'rgba(51, 51, 51, 0)',
      }}
      className="fixed inset-x-0 top-0 z-50 border-b backdrop-blur-md"
    >
      <div
        ref={innerRef}
        className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-[18px]"
      >
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onScrollTo('#top');
          }}
          className="flex shrink-0 items-center gap-2.5 text-[16px] font-semibold tracking-tight text-[#dcddde] whitespace-nowrap"
        >
          <GraphiteLogo size={24} />
          <span>Graphite</span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {[
            { label: 'Features', href: '#features' },
            { label: 'Engine', href: '#engine' },
            { label: 'Themes', href: '#themes' },
            { label: 'Download', href: '#download' },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => {
                e.preventDefault();
                onScrollTo(item.href);
              }}
              className="text-[13.5px] font-medium text-[#999999] transition-colors hover:text-[#dcddde] whitespace-nowrap shrink-0"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <a
          href="https://github.com/graphite-notes/graphite"
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#333333] bg-[#212121] px-4 py-1.5 text-[12.5px] font-medium text-[#dcddde] transition-colors hover:border-[#a882ff]/60 hover:bg-[#262626] whitespace-nowrap"
        >
          <span>GitHub</span>
          <ArrowUpRight size={13} className="text-[#a882ff]" />
        </a>
      </div>
    </header>
  );
}
