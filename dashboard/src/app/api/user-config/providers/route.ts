import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { requireUserConfigQuery } from '@/app/lib/userSearchConfig';
import { DEFAULT_SEARCH_CONFIG, ProviderMeta } from '@/types/configs';

const PROVIDER_METADATA: Record<string, { name: string; description: string; badgeColor: string }> = {
  linkedin: {
    name: 'LinkedIn',
    description: 'Authenticated and stealth job extraction with company research',
    badgeColor: 'sky',
  },
  indeed: {
    name: 'Indeed',
    description: 'High-density tech job search with Mosaic JSON & GraphQL extraction',
    badgeColor: 'blue',
  },
  hirist: {
    name: 'Hirist',
    description: 'High-precision developer & tech roles with direct recruiter contact',
    badgeColor: 'teal',
  },
  naukri: {
    name: 'Naukri',
    description: 'Unified multi-location tech scraping with salary & experience filters',
    badgeColor: 'amber',
  },
  wellfound: {
    name: 'Wellfound',
    description: 'Startup-focused job search via Wellfound (AngelList) GraphQL API',
    badgeColor: 'rose',
  },
  greenhouse: {
    name: 'MyGreenhouse',
    description: 'Cross-company Greenhouse ATS job search via my.greenhouse.io',
    badgeColor: 'emerald',
  },
};

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    let userConfig: any = DEFAULT_SEARCH_CONFIG;

    if (db) {
      const { query, errorResponse } = await requireUserConfigQuery(request);
      if (errorResponse) return errorResponse;

      const doc = await db.collection('user_search_configs').findOne(query);
      if (doc) {
        userConfig = doc;
      }
    }

    const providers = userConfig.providers || DEFAULT_SEARCH_CONFIG.providers;
    const selectedSources = userConfig.selectedSources || DEFAULT_SEARCH_CONFIG.selectedSources;

    const providerList: ProviderMeta[] = Object.keys(PROVIDER_METADATA).map((id) => {
      const meta = PROVIDER_METADATA[id];
      const providerData = providers[id] || {};
      const isEnabled = typeof providerData.isEnabled === 'boolean' ? providerData.isEnabled : true;
      const isSelected = isEnabled && Boolean(selectedSources[id]);

      return {
        id,
        name: meta.name,
        description: meta.description,
        badgeColor: meta.badgeColor,
        isEnabled,
        isSelected,
      };
    });

    return NextResponse.json({
      providers: providerList,
      enabledProviders: providerList.filter((p) => p.isEnabled),
    });
  } catch (error: any) {
    console.error('Error fetching providers:', error);
    return NextResponse.json({ error: 'Failed to retrieve providers', details: error?.message }, { status: 500 });
  }
}
