import LinkedInConfigurator from '../components/LinkedInConfigurator';
import IndeedConfigurator from '../components/IndeedConfigurator';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function ConfigsPage() {
  return (
    <main className="min-h-screen bg-gray-50 text-gray-900 font-sans p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex items-center gap-4">
          <Link href="/" className="p-2 hover:bg-gray-200 rounded-lg transition-colors">
            <ArrowLeft className="w-6 h-6 text-gray-600" />
          </Link>
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-gray-900">Search Configurations</h1>
            <p className="text-gray-500 mt-2">Manage your target roles and evaluation criteria for each scraping source.</p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <LinkedInConfigurator />
          <IndeedConfigurator />
        </div>
      </div>
    </main>
  );
}
