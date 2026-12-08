---
name: refresh-corpus-columns
description: >-
  Update docs/public/corpus-columns.md from the columns on live prod corpus CSVs and
  from where the task runner reads them. Use only when the user explicitly asks
  to refresh, check, or update the corpus column guide.
disable-model-invocation: true
---

# Refresh corpus columns

`docs/public/corpus-columns.md` says what each column on a live corpus CSV is for, and which tasks it applies to. Invoke this skill by name. It does not run on its own.

## Update

1. Read `docs/public/live-corpora.md`. Collect the CSV URLs. Skip files marked missing on GCS. If that list still says Hearts and Flowers or Memory have no corpus, refresh it with the refresh-live-corpora skill first. Those tasks have corpus files, and a stale list will drop them.
2. Prod variants of Hearts and Flowers and Memory may be legacy and omit `params.corpus`. The variants that set it can be registered on dev until they are copied to prod, because the code that loads the file may not be deployed yet. Read those dev variants and include the corpus they name, even when the prod list only shows the code default. If the named file and the code default are the same file, it counts once. A legacy variant that omits the param is not a reason to skip the task.
3. Fetch only the header row of each CSV. A task applies to a column when any of its live corpus files has that header. Include Hearts and Flowers and Memory. Intro has no live corpus, so leave it out. A file counts when a variant names it in `params.corpus`, and also when a legacy variant omits that param and the code default loads it.
4. For each column, search `task-launcher/src` for the header name and for the camelCase field the parser stores. Note whether a task reads the column, or only carries it.
5. Rewrite the entries in `docs/public/corpus-columns.md`. Each entry starts with a `Tasks:` line. Use `Tasks: Every live corpus` when every task that has a live corpus file has the column. That set is whatever `docs/public/live-corpora.md` lists, not a fixed count. Otherwise list the task names, in the order used by the headings in `docs/public/live-corpora.md`. Then one or two sentences on what the column is for. Say which task reads it, and say the others carry it when they do not. Update the intro's definition of "Every live corpus", and name any registered task that has no corpus (currently Intro).
6. Keep the closing section on carryover columns as it is unless the header sets have changed in a way that affects it.
7. Do not commit unless the user asks.

## Rules

- Do not invent columns that are absent from the live headers.
- Do not drop a task because some of its variants omit `params.corpus`. Those legacy variants load the code default, and that file's columns belong in the guide.
- Do not describe a column as used because a task stores it. Name the code that reads it.
- Do not put the task list at the end of an entry. It goes on the `Tasks:` line at the top.
- Do not add group labels for sets of tasks. Name the tasks. The only defined term is "Every live corpus", which the intro of the guide defines.
- Do not add a per-column unused table. Carryover columns are covered by the closing section.
- `de`, `en`, and `es` are not column names. Do not add a note about locale codes.
