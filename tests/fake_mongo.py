"""A tiny in-memory stand-in for the pymongo calls the automation package uses (mongomock is not installed)."""
import copy
import re

from bson import ObjectId


class DuplicateKeyError(Exception):
    pass


def _get(doc, key):
    cur = doc
    parts = key.split(".")
    for i, part in enumerate(parts):
        if isinstance(cur, list):  # "emails.email" reaches into a list of sub-documents, as in MongoDB
            rest = ".".join(parts[i:])
            vals = [v for v, ok in (_get(x, rest) for x in cur) if ok]
            return vals, bool(vals)
        if not isinstance(cur, dict) or part not in cur:
            return None, False
        cur = cur[part]
    return cur, True


def _cmp(a, b, op):
    try:
        if type(a) is not type(b) and not (isinstance(a, (int, float)) and isinstance(b, (int, float))):
            return False
        return op(a, b)
    except TypeError:
        return False


def _match_value(val, present, cond):
    if isinstance(cond, dict) and cond and all(k.startswith("$") for k in cond):
        for op, arg in cond.items():
            if op == "$in":
                if not (val in arg or (isinstance(val, list) and any(v in arg for v in val))):
                    return False
            elif op == "$nin":
                if val in arg:
                    return False
            elif op == "$ne":
                if val == arg:
                    return False
            elif op == "$gte":
                if not _cmp(val, arg, lambda a, b: a >= b):
                    return False
            elif op == "$gt":
                if not _cmp(val, arg, lambda a, b: a > b):
                    return False
            elif op == "$lte":
                if not _cmp(val, arg, lambda a, b: a <= b):
                    return False
            elif op == "$lt":
                if not _cmp(val, arg, lambda a, b: a < b):
                    return False
            elif op == "$exists":
                if bool(present) != bool(arg):
                    return False
            elif op == "$regex":
                flags = re.I if "i" in cond.get("$options", "") else 0
                if not isinstance(val, str) or not re.search(arg, val, flags):
                    return False
            elif op == "$options":
                continue
            elif op == "$type":
                types = {"string": str, "date": __import__("datetime").datetime, "objectId": ObjectId, "bool": bool}
                if not present or not isinstance(val, types.get(arg, object)):
                    return False
            else:
                raise NotImplementedError(op)
        return True
    if isinstance(val, list) and not isinstance(cond, list):
        return cond in val
    return val == cond


def matches(doc, flt):
    for key, cond in (flt or {}).items():
        if key == "$or":
            if not any(matches(doc, sub) for sub in cond):
                return False
        elif key == "$and":
            if not all(matches(doc, sub) for sub in cond):
                return False
        else:
            val, present = _get(doc, key)
            if not _match_value(val, present, cond):
                return False
    return True


class Result:
    def __init__(self, **kw):
        self.inserted_id = kw.get("inserted_id")
        self.upserted_id = kw.get("upserted_id")
        self.matched_count = kw.get("matched_count", 0)
        self.modified_count = kw.get("modified_count", 0)


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    def sort(self, key, direction=1):
        if isinstance(key, list):
            for k, d in reversed(key):
                self.sort(k, d)
            return self
        self.docs.sort(key=lambda d: (d.get(key) is None, d.get(key) if d.get(key) is not None else 0),
                       reverse=direction == -1)
        return self

    def limit(self, n):
        if n:
            self.docs = self.docs[:n]
        return self

    def __iter__(self):
        return iter(self.docs)


def _project(doc, projection):
    if not projection:
        return copy.deepcopy(doc)
    include = {k for k, v in projection.items() if v}
    if include:
        out = {k: copy.deepcopy(doc[k]) for k in include if k in doc}
        for k in include:  # dotted include paths ("emailConfig.email") keep only that sub-field
            if "." in k:
                top, rest = k.split(".", 1)
                if isinstance(doc.get(top), dict) and rest in doc[top]:
                    out.setdefault(top, {})[rest] = copy.deepcopy(doc[top][rest])
        if projection.get("_id", 1) and "_id" in doc:
            out["_id"] = doc["_id"]
        return out
    return {k: copy.deepcopy(v) for k, v in doc.items() if k not in projection}


def _apply_update(doc, update, inserting=False):
    for op, fields in update.items():
        if op == "$set" or (op == "$setOnInsert" and inserting):
            for k, v in fields.items():
                target, parts = doc, k.split(".")  # dotted keys are paths, as in MongoDB
                for part in parts[:-1]:
                    target = target.setdefault(part, {})
                target[parts[-1]] = copy.deepcopy(v)
        elif op == "$setOnInsert":
            continue
        elif op == "$push":
            for k, v in fields.items():
                doc.setdefault(k, []).append(copy.deepcopy(v))
        elif op == "$addToSet":
            for k, v in fields.items():
                vals = v["$each"] if isinstance(v, dict) and "$each" in v else [v]
                lst = doc.setdefault(k, [])
                for x in vals:
                    if x not in lst:
                        lst.append(x)
        elif op == "$inc":
            for k, v in fields.items():
                target, parts = doc, k.split(".")
                for part in parts[:-1]:
                    target = target.setdefault(part, {})
                target[parts[-1]] = (target.get(parts[-1]) or 0) + v
        else:
            raise NotImplementedError(op)


class Collection:
    def __init__(self, name, db=None):
        self.name = name
        self.db = db
        self.docs = []
        self.unique = []
        self.partials = []

    def _log(self, op):
        if self.db is not None:
            self.db.calls.append((self.name, op))

    def aggregate(self, pipeline):
        """Supports $match, $limit, $project, $addFields ($literal values) and $unionWith."""
        self._log("aggregate")
        return iter(self._run_pipeline(pipeline))

    def _run_pipeline(self, pipeline):
        docs = [copy.deepcopy(d) for d in self.docs]
        for stage in pipeline:
            (op, arg), = stage.items()
            if op == "$match":
                docs = [d for d in docs if matches(d, arg)]
            elif op == "$limit":
                docs = docs[:arg]
            elif op == "$project":
                docs = [_project(d, arg) for d in docs]
            elif op == "$addFields":
                for d in docs:
                    for k, v in arg.items():
                        d[k] = v["$literal"] if isinstance(v, dict) and "$literal" in v else v
            elif op == "$unionWith":
                docs = docs + self.db[arg["coll"]]._run_pipeline(arg.get("pipeline", []))
            else:
                raise NotImplementedError(op)
        return docs

    def create_index(self, keys, unique=False, **kw):
        self._log("create_index")
        if unique:
            self.unique.append([k for k, _ in keys])
            self.partials.append(kw.get("partialFilterExpression"))  # parallel to self.unique

    def _check_unique(self, doc, ignore=None):
        for keys, partial in zip(self.unique, self.partials):
            if partial and not matches(doc, partial):
                continue
            for other in self.docs:
                if other is ignore or (partial and not matches(other, partial)):
                    continue
                if all(_get(other, k)[0] == _get(doc, k)[0] for k in keys):
                    raise DuplicateKeyError(f"{self.name} {keys}")

    def insert_one(self, doc):
        self._log("insert_one")
        doc = copy.deepcopy(doc)
        doc.setdefault("_id", ObjectId())
        self._check_unique(doc)
        self.docs.append(doc)
        return Result(inserted_id=doc["_id"])

    def find(self, flt=None, projection=None):
        self._log("find")
        return Cursor([_project(d, projection) for d in self.docs if matches(d, flt)])

    def find_one(self, flt=None, projection=None, sort=None):
        cur = self.find(flt, projection)
        if sort:
            cur.sort(sort)
        return next(iter(cur), None)

    def count_documents(self, flt):
        self._log("count_documents")
        return sum(1 for d in self.docs if matches(d, flt))

    def update_one(self, flt, update, upsert=False):
        self._log("update_one")
        for d in self.docs:
            if matches(d, flt):
                _apply_update(d, update)
                self._check_unique(d, ignore=d)
                return Result(matched_count=1, modified_count=1)
        if upsert:
            doc = {k: v for k, v in flt.items() if not k.startswith("$") and not isinstance(v, dict)}
            _apply_update(doc, update, inserting=True)
            doc.setdefault("_id", ObjectId())
            self._check_unique(doc)
            self.docs.append(doc)
            return Result(upserted_id=doc["_id"])
        return Result()

    def update_many(self, flt, update):
        self._log("update_many")
        n = 0
        for d in self.docs:
            if matches(d, flt):
                _apply_update(d, update)
                n += 1
        return Result(matched_count=n, modified_count=n)

    def find_one_and_update(self, flt, update, return_document=False, **kw):
        self._log("find_one_and_update")
        for d in self.docs:
            if matches(d, flt):
                before = copy.deepcopy(d)
                _apply_update(d, update)
                return copy.deepcopy(d) if return_document else before
        return None


class FakeDB:
    def __init__(self):
        self.colls = {}
        self.calls = []  # (collection, operation) for every call, so tests can count round trips and writes

    def __getitem__(self, name):
        if name not in self.colls:
            self.colls[name] = Collection(name, self)
        return self.colls[name]

    WRITE_OPS = ("insert_one", "update_one", "update_many", "find_one_and_update", "create_index")

    def writes(self):
        return [c for c in self.calls if c[1] in self.WRITE_OPS]
