import hashlib
import json
import re
import sys
from pathlib import Path

# Blind grading of the answers saved by run_answers.py. Only reads and compares files,
# so it runs without the app, its database or Docker.
#
#   python3 eval/grade.py show round1 q01 q02   prints answers without their strategy
#   python3 eval/grade.py score round1          matches the grades with the strategies
#
# Grades are written by hand to results/grades-round1.json, by blind id:
#   answerable:   {"correct": 1 | 0.5 | 0, "citations": 1 | 0.5 | 0, "why": "..."}
#   unanswerable: {"not_found": 1 | 0, "why": "..."}

EVAL_DIR = Path(__file__).parent
STRATEGIES = ["single_shot", "grep_only", "full"]
CITATION = re.compile(r"\[(c\d+(?:,\s*c\d+)*)\]")  # as in agent.py


def blind_id(row: dict) -> str:
    """Looks random but is always the same for the same run, so no key file is needed."""
    return hashlib.sha256(f"{row['id']}/{row['strategy']}".encode()).hexdigest()[:6]


def load(run_name: str) -> tuple[dict, list[dict]]:
    """The dataset's questions by id, and the saved runs."""
    lines = (EVAL_DIR / f"results/answers-{run_name}.jsonl").read_text().splitlines()
    config, *rows = map(json.loads, lines)
    path = EVAL_DIR / f"datasets/{config['dataset']}.json"
    questions = json.loads(path.read_text())["questions"]
    return {q["id"]: q for q in questions}, rows


def with_places(row: dict) -> str:
    """The answer with each label replaced by the lines it points to. High label numbers
    are typical of grep (one label per matching line) and would give the strategy away."""

    def place(match: re.Match) -> str:
        places = []
        for label in re.split(r",\s*", match[1]):
            c = row["citations"].get(label)
            places.append(
                f"{c['path']}:{c['start_line']}-{c['end_line']}" if c else "MADE UP"
            )
        return f"[{'; '.join(places)}]"

    return CITATION.sub(place, row["answer"])


def show(run_name: str, *ids: str) -> None:
    questions, rows = load(run_name)
    for id in ids:
        q = questions[id]
        print(f"{'=' * 30} {id} ({q['type']})\nQ: {q['question']}\nREF: {q['answer']}")
        mine = sorted((r for r in rows if r["id"] == id), key=blind_id)
        # The cited code of all three answers together, each line once
        cited: dict[str, dict[int, str]] = {}
        for row in mine:
            for c in row["citations"].values():
                lines = enumerate(c["text"].split("\n"), start=c["start_line"])
                cited.setdefault(c["path"], {}).update(lines)
        for path, lines in sorted(cited.items()):
            print(f"\n--- {path}")
            print("\n".join(f"{n}│ {lines[n]}" for n in sorted(lines)))
        for row in mine:
            print(f"\n### {blind_id(row)}\n{with_places(row)}")


def score(run_name: str) -> None:
    _, rows = load(run_name)
    grades = json.loads((EVAL_DIR / f"results/grades-{run_name}.json").read_text())
    missing = [blind_id(row) for row in rows if blind_id(row) not in grades]
    if missing:
        sys.exit(f"{len(missing)} answers without a grade: {', '.join(missing)}")

    for group, metrics in [
        ("all answerable", ["correct", "citations"]),
        ("single", ["correct", "citations"]),
        ("multi", ["correct", "citations"]),
        ("unanswerable", ["not_found"]),
    ]:
        print(f"\n{group}")
        for strategy in STRATEGIES:
            mine = [
                grades[blind_id(row)]
                for row in rows
                if row["strategy"] == strategy
                and (
                    row["type"] == group
                    or (group == "all answerable" and row["type"] != "unanswerable")
                )
            ]
            cells = []
            for metric in metrics:
                values = [grade[metric] for grade in mine]
                counts = "/".join(str(values.count(v)) for v in (1, 0.5, 0))
                average = sum(values) / len(values)
                cells.append(f"{metric} {average:.2f} (yes/partly/no {counts})")
            print(f"  {strategy:11} {'   '.join(cells)}")


if __name__ == "__main__":
    # Self-check: labels become places, unknown ones are marked
    place = {"path": "a.py", "start_line": 1, "end_line": 5, "text": ""}
    check = {"answer": "Uses x [c7, c285].", "citations": {"c7": place}}
    assert with_places(check) == "Uses x [a.py:1-5; MADE UP]."

    {"show": show, "score": score}[sys.argv[1]](*sys.argv[2:])
