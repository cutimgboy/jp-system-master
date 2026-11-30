import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import LegalArticle from '@/components/LegalArticle';
import { buildAlternates } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'footer.bottom' });
  return {
    title: t('privacy'),
    description: 'JPM Trading Privacy Policy.',
    alternates: buildAlternates(locale, '/privacy'),
  };
}

export default function PrivacyPage() {
  return (
    <LegalArticle
      docPath="docs/legal/privacy-policy.md"
      meta={{
        title: 'Privacy Policy',
        description: 'JPM Trading — Privacy Policy',
      }}
    />
  );
}
