---
name: refresh-live-corpora
description: >-
  Check or refresh docs/public/live-corpora.md against corpus CSVs referenced by
  registered prod variants. Use only when the user explicitly asks to refresh,
  check, or update the live corpus list.
disable-model-invocation: true
---

# Refresh live corpora

`docs/public/live-corpora.md` lists the corpus CSVs that registered prod variants load. Prod variants change outside this repo, so the list goes stale without a code change.

Invoke this skill by name. It does not run on its own.

## Check

From the core-tasks repo root:

```bash
node utilities/render-live-corpora.mjs prod --check
```

Auth is Application Default Credentials when the user is already logged in with Google (`gcloud auth application-default login`). A service-account JSON path in `GOOGLE_APPLICATION_CREDENTIALS` or `GOOGLE_APPLICATION_CREDENTIALS_PROD` also works, from the shell or a `.env` in `utilities/`, the repo root, or the current directory. The `prod` or `dev` argument selects the Firebase project and the assets bucket. `GOOGLE_CLOUD_PROJECT`, `GCLOUD_PROJECT`, and `FIREBASE_PROJECT` are not used. Do not invent links or commit `.env`.

- Exit 0: say the live corpus list matches registered prod variants.
- Exit 1: the list is stale. Refresh it, then summarize what changed. Do not commit unless the user asks.

## Refresh

```bash
node utilities/render-live-corpora.mjs prod
```

Compare with `git diff -- docs/public/live-corpora.md` and report added, removed, and missing CSVs.

## Rules

- Do not hand-edit `docs/public/live-corpora.md`. `utilities/render-live-corpora.mjs` is the source of the list.
- Hearts and Flowers and Memory have corpus files. Intro does not; its trials are defined in the task code.
- Some legacy variants omit `params.corpus`. That is not "no corpus". They still load the default from `getDefaultCorpus` in `task-launcher/src/tasks/shared/helpers/config.ts`: the `defaultCorpus` entry for the task, except Hearts and Flowers when `version` is not 2 (a missing version is v1), which loads `hearts-and-flowers-v1-item-bank`. The script already applies that fallback, so those files belong in the prod list.
- Variants that set `params.corpus` for Hearts and Flowers and Memory may be registered on dev before they are copied to prod. The code that loads those files may not be deployed yet. When the prod list only shows the code default because the prod variants omit the param, the dev variant that names a corpus is the one to confirm the filename against. A missing `params.corpus` on a legacy variant is not a reason to treat the task as having no corpus file.
- A task has no corpus only when a registered variant sets none and `getDefaultCorpus` returns nothing. Intro is the current case. The script reports that separately from tasks that load a default.
- Tasks with no registered prod variants are omitted.
- If credentials fail, report the error. Do not invent links.
