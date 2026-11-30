import { basePath } from '@/lib/base-path';
import type { Metadata } from 'next';
import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildAlternates, buildOgMeta } from '@/lib/seo';

/** 关于页 TDK：标题/描述取 about hero 本地化文案 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'about' });
  const title = t('hero.title');
  const description = t('hero.subtitle');
  return {
    title,
    description,
    alternates: buildAlternates(locale, '/about'),
    ...buildOgMeta(locale, '/about', title, description),
  };
}

import {
  Trophy,
  BarChart3,
  Globe,
  Wallet,
  Settings,
  Monitor,
  Heart,
  ShieldCheck,
  Users,
  Scale,
  Sparkles,
  MapPin,
} from 'lucide-react';
import Breadcrumb from '@/components/Breadcrumb';
import SectionHeader from '@/components/SectionHeader';
import ProductCard from '@/components/ProductCard';
import AwardsMarquee from '@/components/AwardsMarquee';

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations();

  const stats = t.raw('about.overview.stats') as { title: string; desc: string }[];
  const features = t.raw('about.advantages.features') as {
    title: string;
    desc: string;
  }[];
  const products = t.raw('about.products.items') as {
    title: string;
    desc: string;
    link: string;
  }[];
  const awards = t.raw('about.awards.items') as {
    title: string;
    organization: string;
    year: string;
  }[];
  const philosophies = t.raw('about.philosophy.items') as {
    title: string;
    desc: string;
  }[];
  const offices = t.raw('about.offices.items') as {
    city: string;
    country: string;
    address: string;
    image: string;
  }[];

  const statIcons = [Trophy, Users, Globe, BarChart3, ShieldCheck, Heart];
  const advantageIcons = [Wallet, Settings, Monitor, Heart];
  // Product cards: icon names map to the lookup table inside ProductCard.
  const productIconNames = ['trending', 'platform', 'education'];
  // First product ("开始交易") triggers the QR/auth flow like the header
  // "模拟交易" button. The other two navigate normally.
  const productHrefs = [
    '',
    `/${locale}/trading`,
    `/${locale}/learn`,
  ];
  const philosophyIcons = [ShieldCheck, Users, Scale, Sparkles];

  return (
    <>
      {/* Hero with title + subtitle + description + right-side image */}
      <section
        className="relative overflow-hidden px-4 py-6 md:py-8"
        style={{
          background:
            'radial-gradient(ellipse 60% 50% at 20% 30%, rgba(45, 127, 249, 0.20), transparent 55%),' +
            'linear-gradient(90deg, #0A1A35 0%, #0D1B2A 30%, #050B18 50%, #000000 60%, #000000 100%)',
        }}
      >
        <div className="relative max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div className="max-w-3xl">
              <h1 className="text-3xl md:text-5xl font-bold text-white leading-tight">
                {t('about.hero.title')}
              </h1>
              <p className="text-base md:text-lg text-white/85 mt-4 leading-relaxed">
                {t('about.hero.subtitle')}
              </p>
              <p className="text-sm md:text-base text-white/65 mt-3 leading-relaxed">
                {t('about.hero.description')}
              </p>
            </div>
            <div className="hidden lg:block relative">
              <div className="relative w-full aspect-square max-w-lg ml-auto">
                <Image
                  src={`${basePath}/images/about-hero.jpg`}
                  alt="JPM Trading platform"
                  width={1600}
                  height={1330}
                  priority
                  className="relative z-10 w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Company overview — narrative + stats grid */}
      <section className="bg-white py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('about.overview.title')} align="center" />
          <p className="mt-4 max-w-4xl mx-auto text-center text-text-secondary text-sm md:text-base leading-relaxed">
            {t('about.overview.description')}
          </p>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6 mt-12">
            {stats.map((stat, i) => {
              const Icon = statIcons[i % statIcons.length];
              return (
                <div
                  key={i}
                  className="group bg-white rounded-2xl border border-gray-100 shadow-card hover:shadow-hover p-6 text-center transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20"
                >
                  <div className="flex justify-center mb-4">
                    <div className="w-12 h-12 rounded-full bg-primary-blue/10 flex items-center justify-center group-hover:bg-primary-blue/15 transition-colors">
                      <Icon className="w-6 h-6 text-primary-blue" />
                    </div>
                  </div>
                  <h3 className="text-2xl font-bold text-primary-dark mb-1">
                    {stat.title}
                  </h3>
                  <p className="text-text-secondary text-sm">{stat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Advantages */}
      <section className="bg-gray-50 py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('about.advantages.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-10">
            {features.map((feature, i) => {
              const Icon = advantageIcons[i % advantageIcons.length];
              return (
                <div
                  key={i}
                  className="group flex items-start gap-4 bg-white rounded-2xl border border-gray-100 p-6 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1"
                >
                  <div className="w-12 h-12 rounded-full bg-primary-blue/10 flex items-center justify-center shrink-0 group-hover:bg-primary-blue/15 transition-colors">
                    <Icon className="w-6 h-6 text-primary-blue" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-primary-dark mb-1">
                      {feature.title}
                    </h3>
                    <p className="text-text-secondary text-sm leading-relaxed">
                      {feature.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Awards — auto-scrolling marquee */}
      <section className="bg-white py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('about.awards.title')} align="center" />
          <p className="mt-3 text-center text-text-secondary text-sm">
            {t('about.awards.subtitle')}
          </p>
          <div className="mt-10">
            <AwardsMarquee awards={awards} />
          </div>
        </div>
      </section>

      {/* Products & services */}
      <section className="bg-gray-50 py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('about.products.title')} align="center" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-10">
            {products.map((product, i) => {
              return (
                <ProductCard
                  key={i}
                  iconName={productIconNames[i]}
                  title={product.title}
                  description={product.desc}
                  linkText={product.link}
                  linkHref={productHrefs[i]}
                  qrAuth={i === 0}
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* Philosophy — new module above offices */}
      <section className="bg-white py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('about.philosophy.title')} align="center" />
          <p className="mt-3 text-center text-text-secondary text-sm max-w-2xl mx-auto">
            {t('about.philosophy.subtitle')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-10">
            {philosophies.map((item, i) => {
              const Icon = philosophyIcons[i];
              return (
                <div
                  key={i}
                  className="group relative overflow-hidden bg-gradient-to-br from-gray-50 to-white rounded-2xl border border-gray-100 p-8 hover:shadow-hover transition-all duration-300 hover:-translate-y-1"
                >
                  {/* Decorative corner glow */}
                  <div className="absolute -top-12 -right-12 w-32 h-32 bg-primary-blue/10 rounded-full blur-3xl group-hover:bg-primary-blue/15 transition-colors" />
                  <div className="relative">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-12 h-12 rounded-xl bg-primary-blue/10 flex items-center justify-center group-hover:bg-primary-blue/15 transition-colors">
                        <Icon className="w-6 h-6 text-primary-blue" />
                      </div>
                      <h3 className="text-xl font-bold text-primary-dark">
                        {item.title}
                      </h3>
                    </div>
                    <p className="text-text-secondary text-sm leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Global offices — with landmark images */}
      <section className="bg-gray-50 py-16 md:py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <SectionHeader title={t('about.offices.title')} align="center" />
          <p className="mt-3 text-center text-text-secondary text-sm">
            {t('about.offices.subtitle')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-10">
            {offices.map((office, i) => (
              <div
                key={i}
                className="group bg-white rounded-2xl overflow-hidden border border-gray-100 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1"
              >
                {/* Image */}
                <div className="relative h-48 overflow-hidden bg-gradient-to-br from-primary-blue/20 to-purple-500/20">
                  <Image
                    src={office.image}
                    alt={`${office.city} landmark`}
                    width={1200}
                    height={800}
                    sizes="(max-width: 1024px) 100vw, 33vw"
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3">
                    <div className="flex items-center gap-1.5 text-white">
                      <MapPin className="w-4 h-4" />
                      <span className="text-xs font-medium uppercase tracking-wider opacity-90">
                        {office.country}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-white mt-0.5">
                      {office.city}
                    </h3>
                  </div>
                </div>
                {/* Address */}
                <div className="p-5">
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {office.address}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="text-center mt-8">
            <a
              href="#"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary-blue hover:gap-2 hover:text-primary-blue/80 transition-all"
            >
              {t('about.offices.link')}
              <span aria-hidden>→</span>
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
