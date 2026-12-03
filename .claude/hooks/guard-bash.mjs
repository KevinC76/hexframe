// PreToolUse guard: blocks destructive or exfiltrating shell commands.
// Exit code 2 = block (stderr is shown to Claude). Exit 0 = allow.
let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let cmd = "";
  try {
    cmd = JSON.parse(raw)?.tool_input?.command ?? "";
  } catch {
    process.exit(0);
  }
  const rules = [
    [/\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\b/, "recursive force delete"],
    [/\bsudo\b/, "sudo"],
    [/\bgit\s+push\b.*(--force|\s-f\b)/, "force push"],
    [/\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f)/, "destructive git"],
    [/\b(curl|wget)\b[^|]*\|\s*(ba|z)?sh\b/, "pipe remote script to shell"],
    [/\bprisma\s+migrate\s+reset\b/, "database reset"],
    [/\bdocker\s+(volume\s+rm|system\s+prune)/, "docker data removal"],
    [/\bDROP\s+(TABLE|DATABASE|SCHEMA)\b/i, "SQL drop"],
    // A .env file passed as an argument to a reader (not text inside a heredoc).
    [/\b(cat|less|more|head|tail|cp|scp|source|grep|bat|strings)\b[^;|&\n]*?(^|\s)([\w.~-]*\/)*\.env(\.(?!example\b)[\w-]+)?(?=\s|$|;|\|)/m, "reading .env secrets"],
  ];
  for (const [re, why] of rules) {
    if (re.test(cmd)) {
      console.error(`Blocked by project guard (${why}). Ask the user for explicit confirmation and have them run it themselves.`);
      process.exit(2);
    }
  }
  process.exit(0);
});
