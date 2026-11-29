from typing import Dict, List, Optional
from .base import BaseScraperProvider
from .linkedin_provider import LinkedInProvider
from .indeed_provider import IndeedProvider
from .hirist_provider import HiristProvider
from .naukri_provider import NaukriProvider
from .wellfound_provider import WellfoundProvider
from .greenhouse_provider import GreenhouseProvider

class ProviderRegistry:
    def __init__(self):
        self._providers: Dict[str, BaseScraperProvider] = {}
        # Register default built-in providers
        self.register(LinkedInProvider())
        self.register(IndeedProvider())
        self.register(HiristProvider())
        self.register(NaukriProvider())
        self.register(WellfoundProvider())
        self.register(GreenhouseProvider())

    def register(self, provider: BaseScraperProvider):
        self._providers[provider.provider_id.lower()] = provider

    def get(self, provider_id: str) -> Optional[BaseScraperProvider]:
        return self._providers.get(provider_id.lower())

    def list_providers(self) -> List[Dict[str, str]]:
        return [
            {
                "id": p.provider_id,
                "name": p.name,
                "description": p.description
            }
            for p in self._providers.values()
        ]

registry = ProviderRegistry()
