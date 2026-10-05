"""HR finder: one target recruiter and one email for a job. Contract: docs/hr_finder.md."""
from .finder import find_recruiter
from .tasks import get_task, run_task

__all__ = ["find_recruiter", "get_task", "run_task"]
