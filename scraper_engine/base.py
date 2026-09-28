import abc
from typing import List, Dict, Any

class BaseScraperProvider(abc.ABC):
    """
    Abstract Base Class for all Job Scraper Providers (e.g. LinkedIn, Indeed, Glassdoor, etc.)
    """
    provider_id: str = "base"
    name: str = "Base Provider"
    description: str = ""

    @abc.abstractmethod
    def scrape(self, config: Dict[str, Any], max_jobs: int = 25) -> List[Dict[str, Any]]:
        """
        Executes scraping using the provided configuration dict.
        Returns a list of raw job dictionaries with standard schema:
        {
            "JobId": str,
            "Title": str,
            "Company": str | None (None when the employer is unknown; never ""),
            "Location": str,
            "ReferenceURL": str,
            "Description": str,
            "DatePosted": str,
            "Source": str,
            "Salary": str (optional),
        }
        """
        pass
