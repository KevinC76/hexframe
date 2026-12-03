# Asset & third-party register

Every external asset or skill must be listed here **before** use. Allowed licenses: CC0, MIT.

| Asset | Source | License | Author | Added | Notes |
|---|---|---|---|---|---|
| 3D mechs, board, beacons, pickups | Built procedurally in code (`apps/web/components/three`) | Project-owned | HEXFRAME | 2026-12-03 | No external models or textures |
| Fonts | System UI font stack | — | — | 2026-12-03 | No web fonts loaded |

## Reviewed, not installed
| Item | Source | License | Reviewed | Decision |
|---|---|---|---|---|
| claude-animation-skills @ `86f70106c9aeae1334184467da5776c533ada3bc` | github.com/artemnovitckii/claude-animation-skills | MIT | 2026-12-03 | **Not installed.** The skills render offline MP4 social-media reels (headless Chrome + ffmpeg), not real-time game assets. `install.sh` links into the global `~/.claude/skills`, and setup downloads Chromium, HyperFrames, GSAP and optional voice models. Its low-poly style ideas (code-built primitives, flat shading) are applied directly in our R3F code. To make a promo trailer later, copy only the needed skill folders and `kit/` into `.claude/skills/` with `CLAUDE_SKILLS_DIR` pointing there, after re-review. |
