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
    title: t('amlKyc'),
    description:
      'JPM Trading Anti-Money Laundering (AML) and Customer Identity Verification (KYC) Policy.',
    alternates: buildAlternates(locale, '/aml-kyc'),
  };
}

export default function AmlKycPage() {
  return (
    <LegalArticle
      docPath="docs/legal/aml-kyc-policy.md"
      meta={{
        title: 'AML and KYC Policy',
        description:
          'JPM Trading — Anti-Money Laundering (AML) and Customer Identity Verification (KYC) Policy',
      }}
    />
  );
}
