# Subagent delegation

- Delegate independent tasks to subagents when doing so improves quality or
  reduces completion time. Choose their number and responsibilities to fit the
  task. Handle straightforward work directly.
- Give each subagent a clear scope. Avoid overlapping edits and keep dependent
  changes in sequence. The parent owns requirements, integration, and final
  validation.
- For UI changes, inspect comparable shipped features, follow existing design
  and accessibility conventions, and verify the rendered result when possible.
- Review every completed feature for structure.
- Request an independent review for high-risk changes, including migrations,
  public API changes, and security-sensitive work.
- Never delegate Git publishing. Only the parent may stage, commit, tag, or
  push, after review and an explicit user request for that operation in the
  current task.
