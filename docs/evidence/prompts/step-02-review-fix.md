1. Run the checks yourself:

   ```arduino
   npm run lint
   npm run typecheck
   npm test
   ```

2. Save the prompt as `docs/evidence/prompts/step-02-review-fix.md`.
3. Add to the Step 2 row in `docs/evidence/log.md`: "Post-merge review at extra-high reasoning found @api/db was not importable by name; added conditional exports, automatic client generation and an import test."
4. Commit and push:

   ```perl
   git add .
   git commit -m "fix: make @api/db importable by package name"
   git push -u origin fix-db-exports
   ```

5. Open the pull request on GitHub.
6. Run `/review` against `origin/main` while you're still on the `fix-db-exports` branch.
7. Merge only after the review, then `git checkout main` and `git pull`
