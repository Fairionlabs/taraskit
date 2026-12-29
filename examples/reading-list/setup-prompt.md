The brief is confirmed. Set up this project from the brief in `.taraskit/project.json` using the `taraskit` MCP tools:

1. Replace the draft placeholder app (remove the `draft` tag) with a project-specific `AppSpec` via `update_app` — books as items with title, author, status and a short note/rating.
2. Keep the block graph simple: UI, Messages, Logic and Store (per-app closure). Do not add system blocks unless the brief needs them.
3. Write 4–6 project-specific tests with `set_tests` covering adding a book, validation, marking finished and the finished list.
4. Run the design pass and write four distinct design directions with `set_design_directions`, each with a project-specific prototype blueprint (reading list / book card / stats).
5. Call `validate` and `compile`. Do not scaffold `app/` yet — the builder does that next.
