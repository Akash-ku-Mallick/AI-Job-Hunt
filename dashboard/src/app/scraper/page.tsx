import Navigation from '../components/Navigation';
import ScraperRunner from '../components/ScraperRunner';
import CustomSearchBar from '../components/CustomSearchBar';

export default function ScraperPage() {
  return (
    <div className="min-h-screen bg-gray-50/50">
      <main className="p-8 max-w-7xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Scraping Hub</h1>
          <p className="text-gray-500 mt-2 text-lg">
            Manage your authenticated browser sessions to extract jobs safely.
          </p>
        </header>

        <CustomSearchBar />

        <div className="grid grid-cols-1 gap-8">
          <ScraperRunner />
        </div>
      </main>
    </div>
  );
}
