---
name: verify-ui
description: Verify the React dashboard end-to-end using the browser subagent across roles, uploads, details editing, and insights.
---

# UI verification workflow
1. Start the local stack (`npm run dev` from the project root).
2. Use the `browser` subagent to open the React app (`http://localhost:5173`), log in as each role (`Admin`, `Reviewer`, `Viewer`).
3. Test: upload a sample invoice, watch status transitions reach `Completed`, open details, edit an extracted field, and open the Insights dashboard.
4. Capture screenshots, list any bugs found, fix them, and re-verify.
