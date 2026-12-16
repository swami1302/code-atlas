# Evaluation

How well Code Atlas finds the right code, measured on a fixed set of questions. Every number below comes from a saved run in [`results/`](results/).

## Benchmark

[`datasets/workflow_automation.json`](datasets/workflow_automation.json): 30 questions about [swami1302/workflow_automation](https://github.com/swami1302/workflow_automation) at commit `f6c6396` (a NestJS and Next.js app, 561 chunks).

| Type | Questions | What it tests |
|---|---|---|
| Single | 12 | The answer is in one place |
| Multi | 10 | The answer needs two or three places, usually in different files |
| Unanswerable | 8 | The repository has no answer; the agent should say so |

- Each answerable question is labelled with the files and line ranges that hold the answer. Lines, not chunks, so the labels stay valid when the chunking changes.
- The questions and labels were written by Claude from the source code, not from this app's search results. Most questions avoid the names used in the code.

## Metrics

- **Recall@k:** the share of the labelled code that the top k chunks touch, averaged over the questions.
- **MRR:** 1 / the rank of the first correct chunk, averaged (1 = always first).

Search scores use the 22 answerable questions and no chat LLM.

## Run it

```bash
docker compose exec backend python -m eval.run_retrieval workflow_automation "what changed"
```

The repository must be indexed at the dataset's commit. The run saves its settings, scores and every ranked list to `results/`. A number at the end (`"half weight" 0.5`) changes how much keyword ranks count in the fusion, for that run only.

Answers, from all three strategies:

```bash
docker compose exec backend python -m eval.run_answers workflow_automation round1
```

| Strategy | Tools | System prompt |
|---|---|---|
| `single_shot` | One search with the user's question, then one answer (plain RAG) | [`prompts.py`](prompts.py) |
| `grep_only` | `grep` and `read_file`, no embeddings | [`prompts.py`](prompts.py) |
| `full` | `search_code`, `grep` and `read_file` | The app's own |

All three use the same agent code, model and limits, and the same answering rules. The answers go to `results/answers-round1.jsonl`, one line per run after a first line with the settings. The same command continues an interrupted run, and refuses to if the settings changed.

- **Time** is the wall-clock time of one complete run. When the LLM fails temporarily (rate limit, overload, timeout), that run is thrown away and started again after a minute, so the wait is not counted. Slow replies are counted.
- **Tokens** are the chat LLM's input and output over every call of the run. Embedding the search queries is not included.

## Experiment log

### 1. Vector vs keyword vs hybrid (2026-12-14)

Hybrid search fuses the vector and keyword rankings with Reciprocal Rank Fusion (RRF, k = 60). It was expected to win. It lost.

| Search | Recall@5 | Recall@10 | Recall@20 | MRR |
|---|---|---|---|---|
| **Vector** | **0.77** | **0.89** | **0.92** | **0.71** |
| Keyword | 0.26 | 0.39 | 0.52 | 0.28 |
| Hybrid | 0.65 | 0.80 | 0.89 | 0.62 |

Run: `retrieval-20261214-065600.json`

**Why:**

1. A chunk matched on *any* word of the question, including "what", "does" and "the".
2. Postgres's `ts_rank` doesn't know which words are rare, and by default ignores chunk length. Long documents ranked high: `memory.md` was the most frequent file in the keyword top 5.
3. RRF trusts both rankings equally. A noise chunk at vector rank 15 and keyword rank 10 scores 1/75 + 1/70 = 0.028, more than a correct chunk at vector rank 2 that keyword search missed (1/62 = 0.016).

### 2. Keyword search without stop words (2026-12-14)

`keyword_search` now drops the words on Postgres's English stop list from the query. The index is unchanged.

| Search | Recall@5 | Recall@10 | Recall@20 | MRR |
|---|---|---|---|---|
| Vector (unchanged) | 0.77 | 0.89 | 0.92 | 0.71 |
| Keyword | 0.26 → 0.61 | 0.39 → 0.64 | 0.52 → 0.70 | 0.28 → 0.46 |
| Hybrid | 0.65 → **0.77** | 0.80 → **0.89** | 0.89 → **0.94** | 0.62 → **0.70** |

Run: `retrieval-20261214-072020.json`

Hybrid now matches vector search overall, but doesn't beat it. By question type, at Recall@5:

| Search | Single | Multi |
|---|---|---|
| Vector | 0.92 | **0.58** |
| Hybrid | **1.00** | 0.48 |

**Decision:** keep hybrid with the fix. It is no worse overall, and keyword search should help more with exact names, which these questions mostly avoid. The agent comparison will test that, because the agent writes its own queries.

### 3. BM25 instead of `ts_rank`, and half weight for keyword (2026-12-16)

BM25 fixes both weaknesses of `ts_rank` named in experiment 1: it knows which words are rare, and it adjusts for chunk length. It ran inside Postgres, with Neon's `lakebase_text` extension. Each ranking was tested with keyword ranks counting as much as vector ranks in RRF (equal), and half as much (half).

**Rule, set before the BM25 runs:** keep BM25 only if hybrid Recall@5 beats the best `ts_rank` result by at least 0.04 (about one question), with no drop on single or multi questions.

| Hybrid search | Recall@5 | Single | Multi | Recall@10 | Recall@20 | MRR |
|---|---|---|---|---|---|---|
| **`ts_rank`, equal (used by the app)** | 0.77 | 1.00 | 0.48 | 0.89 | 0.94 | 0.70 |
| `ts_rank`, half | 0.75 | 1.00 | 0.45 | 0.89 | 0.92 | 0.74 |
| BM25, equal | 0.75 | 1.00 | 0.45 | 0.88 | 0.94 | 0.70 |
| BM25, half | 0.80 | 1.00 | 0.55 | 0.89 | 0.92 | 0.72 |

Single and Multi are Recall@5. Keyword search on its own got worse:

| Keyword search | Recall@5 | Recall@10 | Recall@20 | MRR |
|---|---|---|---|---|
| `ts_rank` | 0.61 | 0.64 | 0.70 | 0.46 |
| BM25 | 0.44 | 0.59 | 0.69 | 0.41 |

Runs, in the order of the first table: `retrieval-20261214-072020.json`, `retrieval-20261216-082728.json`, `retrieval-20261216-084544.json`, `retrieval-20261216-084713.json`

**Why BM25 ranked lower:** in several questions the rare words were everyday phrasing, not the words the code uses. One asks about deleting "a normal step from the middle of a workflow". "normal" is in 4 of the 561 chunks, so a delete dialog containing it came first. The correct chunk shares only "delete" (35 chunks) and "workflow" (129) with the question, and fell from rank 2 to rank 11.

**Decision:** keep `ts_rank` at equal weight. The best BM25 result gained 0.03, below the rule, and it came from three questions: two improved and one got worse. In one of the two, neither keyword ranking had the right code in its top 20; half weight only disturbed the vector results less. Half weight with `ts_rank` did not raise Recall@5.

**Not shown:** that BM25 is worse in general. These questions mostly avoid the names used in the code, and exact names are where rare words should help.

**Not tried yet:** length normalisation in `ts_rank`, a reranker.

## Limits

- 22 questions is small: one single-file question moves Recall@5 by 0.045. Small gaps are not proof.
- One repository, and the stop-word fix was found and measured on the same questions. A second repository has to confirm it.
