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
    title: t('terms'),
    description: 'JPM Trading Terms and Policies (Client Agreement).',
    alternates: buildAlternates(locale, '/terms'),
  };
}

export default function TermsPage() {
  return (
    <LegalArticle
      docPath="docs/legal/terms-and-policies.md"
      meta={{
        title: 'Terms and Policies',
        description: 'JPM Trading — Terms and Policies (Client Agreement)',
      }}
    />
  );
}
