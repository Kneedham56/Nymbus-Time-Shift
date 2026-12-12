# Project Rules

1. **Use npm.cmd and npx.cmd in PowerShell**: Always use `npm.cmd` and `npx.cmd` instead of `npm` or `npx` when running commands in PowerShell on this system. Never change the execution policy.

2. **Never hide errors**: If a command fails, show the error. Do not hide it, suppress it, or redirect it to null. If a seed or migration fails, stop and show the full error message.

3. **Never change an expected value to pass a test**: If a test fails, fix the code, not the expected value.

4. **Never say something works without running it**: Always run the build, tests, or dev server to verify before claiming it works.

5. **Do one task at a time**: Complete each task fully, verify it works, then stop for review before moving to the next task.

6. **Do not push**: Commit changes locally but never push to a remote repository unless explicitly asked.
