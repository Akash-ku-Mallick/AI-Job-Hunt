import fs from 'fs';
import path from 'path';
import JobClient, { Job } from './JobClient';
import PipelineRunner from './components/PipelineRunner';
import LinkedInConfigurator from './components/LinkedInConfigurator';
import CustomSearchBar from './components/CustomSearchBar';
export default async function Home() {
  // Read jobs from the root frontend_jobs.json
  const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
  let jobs: any[] = [];
  try {
    const data = fs.readFileSync(jobsPath, 'utf-8');
    if (data.trim()) {
      jobs = JSON.parse(data);
    }
  } catch (err) {
    console.error("Error reading jobs json:", err);
  }

  // Also read the outputs directory to see what's generated
  const outputsPath = path.join(process.cwd(), '..', 'outputs');
  
  // We'll pass the raw jobs down to a Client component where state lives
  const jobList: Job[] = jobs.map((job: any) => {
    // Sanitize folder name exactly like Python logic
    let folderName = `${job.Company}_${job.Title}`;
    folderName = folderName.replace(/[^a-zA-Z0-9\s_-]/g, '');
    folderName = folderName.replace(/[\s-]+/g, '_');
    folderName = folderName.replace(/_+/g, '_').replace(/^_|_$/g, '');
    
    // Check if cover letter exists
    let coverLetterText = '';
    try {
      const clPath = path.join(outputsPath, folderName, 'cover_letter.json');
      if (fs.existsSync(clPath)) {
        const clData = JSON.parse(fs.readFileSync(clPath, 'utf-8'));
        // Join paragraphs
        if (clData.paragraphs && Array.isArray(clData.paragraphs)) {
            coverLetterText = `${clData.salutation}\n\n${clData.paragraphs.join('\n\n')}\n\n${clData.sign_off}`;
        }
      }
    } catch(e) {}

    return {
      title: job.Title,
      company: job.Company,
      location: job.Location,
      contactEmail: job.ContactEmail || '',
      description: job.Description,
      folderName,
      coverLetterText,
      ReferenceURL: job.ReferenceURL || ''
    };
  });

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900 font-sans p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-gray-900">Job Hunt Dashboard</h1>
            <p className="text-gray-500 mt-2">Manage your AI-tailored applications and dispatch them instantly.</p>
          </div>
        </header>
        
        <CustomSearchBar />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <LinkedInConfigurator />
          <PipelineRunner />
        </div>

        <div className="pt-8 border-t border-gray-200 mt-8 overflow-x-hidden">
          <h2 className="text-2xl font-bold mb-6">Generated Applications</h2>
          <JobClient initialJobs={jobList} />
        </div>
      </div>
    </main>
  );
}
