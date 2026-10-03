"""Database access for the automation package, with a read-only wrapper for --dry-run."""
import logging
import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

log = logging.getLogger("automation")

_override = None  # a db object (a fake in tests, a ReadOnlyDB in --dry-run)
_dry_run = False


def set_db(db):
    """Use this db for every automation call (tests, dry-run). Pass None to go back to MongoDB."""
    global _override
    _override = db


def set_dry_run(flag):
    global _dry_run
    _dry_run = bool(flag)


def is_dry_run():
    return _dry_run


def get_db():
    if _override is not None:
        return _override
    import mongo_client
    return mongo_client.get_db()


class _Result:
    inserted_id = None
    upserted_id = None
    matched_count = 0
    modified_count = 0
    deleted_count = 0


class ReadOnlyCollection:
    """Passes reads through; logs and drops every write."""
    _READS = {"find", "find_one", "count_documents", "aggregate", "distinct", "estimated_document_count"}

    def __init__(self, coll, name):
        self._coll = coll
        self._name = name

    def __getattr__(self, attr):
        if attr in self._READS:
            return getattr(self._coll, attr)
        if attr in ("create_index", "create_indexes"):
            return lambda *a, **k: None
        if attr == "find_one_and_update":
            def _faou(flt, *a, **k):
                log.info("[dry-run] would update one in %s where %s", self._name, flt)
                return self._coll.find_one(flt)
            return _faou

        def _write(*args, **kwargs):
            log.info("[dry-run] would %s on %s: %s", attr, self._name, str(args[:1])[:200])
            return _Result()
        return _write


class ReadOnlyDB:
    """Reads pass through; writes are dropped, except to the collections named in `writable`
    (--dry-run keeps its automation_runs document so the run can be followed)."""

    def __init__(self, db, writable=()):
        self._db = db
        self._writable = frozenset(writable)

    def __getitem__(self, name):
        if name in self._writable:
            return self._db[name]
        return ReadOnlyCollection(self._db[name], name)

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return self[name]
