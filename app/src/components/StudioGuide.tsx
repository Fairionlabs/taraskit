import { useState, type ReactNode } from 'react';
import { Icon } from './Icons';

interface StudioGuideProps {
  open: boolean;
  onClose: () => void;
}

interface GuideBlock {
  kind: 'p' | 'steps' | 'bullets' | 'callout' | 'code' | 'cards';
  text?: string;
  items?: string[];
  cards?: { title: string; body: string }[];
  code?: string;
  tone?: 'tip' | 'warn';
}

interface GuideSection {
  id: string;
  title: string;
  subtitle: string;
  blocks: GuideBlock[];
}

const SECTIONS: GuideSection[] = [
  {
    id: 'start',
    title: 'Start here',
    subtitle: 'A developer-first flow: you own the blueprint. AI moves fast inside it.',
    blocks: [
      {
        kind: 'p',
        text: 'TarasKit is a programming flow for developers who want AI speed without losing control — senior engineers protecting architecture, and juniors learning system design by building it. You design the blueprint: blocks, system boundaries, model, constraints, design, tests and tuning. It stays visible and editable, so you can change one piece and see what it affects. AI works inside it; the compiler turns it into a plan; /code updates the real app in place.',
      },
      {
        kind: 'steps',
        items: [
          'Open the project switch (top-left) and click New project.',
          'Seed the brief: what it does, the problem, the audience, optional app name. This is only the starting point.',
          'Click Commit brief, then shape the blueprint: graph, system, model, tuning, tests, or direct AI Co-op / your MCP agent.',
          'In AI Co-op type /code to update the real app in place. Then open Preview → Live app → Start app.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        text: 'Not another prompt-to-app generator. The brief is only the seed. Start simple, ask AI to explain or propose, and grow into the system design yourself. You keep architecture, constraints, review and decisions — AI gives you speed.',
      },
      {
        kind: 'code',
        text: 'Prefer the terminal?',
        code: 'cd ~/projects\nnpx taraskit new "Tool Library"\ncd tool-library',
      },
    ],
  },
  {
    id: 'how',
    title: 'How it works',
    subtitle: 'You own the blueprint. AI proposes. Compiler disposes. You review.',
    blocks: [
      {
        kind: 'cards',
        cards: [
          { title: '1 · Seed', body: 'A brief (idea, problem, audience) seeds the blueprint — it does not replace your judgement.' },
          { title: '2 · Blueprint', body: 'Yours to shape: blocks, system, App Model, design, config, tests and tuning.' },
          { title: '3 · Compile', body: 'A deterministic compiler turns the blueprint into the graph, strategy and preview.' },
          { title: '4 · Code', body: '/code updates the whole app in app/ in place — focused on what changed, never per block.' },
          { title: '5 · Align', body: 'The app remembers the blueprint hash it was built from. Any change makes it “not aligned”.' },
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        text: 'The AI proposes changes through validated MCP tools. The compiler decides what they mean. AI cannot invent behaviour the compiler does not understand.',
      },
      {
        kind: 'bullets',
        items: [
          'Use built-in AI Co-op or bring your own MCP agent — the blueprint is the shared contract.',
          'Code is always one whole project. Unrelated files and your edits are kept.',
          'app/code-map.json only maps blocks to files and lines. It is metadata.',
          'When the blueprint changes, the header shows Code not aligned until you run /code again.',
        ],
      },
    ],
  },
  {
    id: 'screen',
    title: 'Your screen',
    subtitle: 'What each part of Studio does.',
    blocks: [
      {
        kind: 'bullets',
        items: [
          'Project switch (top-left) — open, search, create and export projects. Copy MCP snippet lives here too.',
          'Blocks rail (left) — add blocks. Pin the flyout so it sits beside the graph, not on top of it.',
          'Canvas — the program graph. Click a block to inspect it. Test dots show pass / needs run / fail.',
          'Inspector (floating) — block details, ports, runtime, model, View code and View in blueprint.',
          'Tune pill (bottom-left) — 8 sliders that retune blocks, strategy, config and tests.',
          'AI Co-op (bottom) — your developer authoring surface: chat, commands, /code. Type / for autocomplete.',
          'Right deck — Preview, Designs, Tests, Code, Docs, History, Production plan, Project Brief, Config.',
          'Health strip (Preview) — aligned, boot, schema, tests, orphans, git at a glance.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        text: 'Every deck icon toggles the deck. Press ? for all keyboard shortcuts. Press Esc to close the top layer.',
      },
    ],
  },
  {
    id: 'background',
    title: 'Behind the scenes',
    subtitle: 'What actually happens when you click.',
    blocks: [
      {
        kind: 'cards',
        cards: [
          { title: 'Brief seed', body: 'The brief seeds the blueprint. Offline: the scripted engine compiles the first option. With AI: taraskit-coop proposes the AppSpec, blocks, model, designs and tests through MCP — you review and steer.' },
          { title: 'Blueprint sync', body: 'Studio pushes changes to .taraskit/project.json in the workspace. The orchestrator watches that folder, so edits from any external agent appear live.' },
          { title: '/code', body: 'The builder gets the blueprint, the selected design, what changed since last time and your existing files. It updates app/ in place and writes the manifest + code map.' },
          { title: 'Not aligned', body: 'The blueprint hash changed. The Code view shows changed lines, changed areas and clickable impacted blocks. Run /code to align.' },
          { title: 'Live app', body: 'The runner starts the generated Worker + local D1 + frontend on 127.0.0.1 and embeds it in Preview.' },
          { title: 'App tests', body: 'node --test runs app/tests/*.test.mjs against the real generated app. Results show in Tests → App tests.' },
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        text: 'Each workspace is its own git repo. TarasKit commits the initial brief, AI runs, /code updates and deploys automatically.',
      },
    ],
  },
  {
    id: 'runner',
    title: 'Live app & tests',
    subtitle: 'Run the real generated app, not just the blueprint preview.',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Open Preview and switch to Live app.',
          'Click Start app. Studio starts the runner and shows the app in an iframe.',
          'Use Restart, Stop, Reload or Open ↗. Runner logs are under the app.',
          'Open Tests → App tests and click Run to execute the generated tests.',
        ],
      },
      {
        kind: 'p',
        text: 'Runner modes are set in app/run.json (optional):',
      },
      {
        kind: 'code',
        code: '{\n  "mode": "node | command | wrangler",\n  "command": "npm run dev",\n  "env": { "KEY": "value" }\n}',
      },
      {
        kind: 'bullets',
        items: [
          'node (default) — TarasKit harness: real Worker fetch, local D1, static frontend.',
          'command — runs your package.json start/dev script or a command. Good for custom servers.',
          'wrangler — runs wrangler dev with your wrangler.jsonc when wrangler is installed.',
          'Config keys in Studio are app env vars. In wrangler mode they become --var flags.',
        ],
      },
    ],
  },
  {
    id: 'cli',
    title: 'CLI & workspace',
    subtitle: 'The workspace is a portable folder. Studio is just one client.',
    blocks: [
      {
        kind: 'code',
        code: 'npm run taraskit -- new "My App"\nnpm run taraskit -- new "My App" --dir ~/apps/my-app\nnpm run taraskit -- list\nnpm run taraskit -- code [projectId]',
      },
      {
        kind: 'bullets',
        items: [
          'taraskit new creates ./<slug>/ in the current folder by default. Use --library for ~/.taraskit/projects.',
          'Each workspace has .taraskit/project.json (blueprint), app/ (generated app), code-map.json, MCP config, agents link and .git.',
          'Studio discovers new workspaces automatically. Open any folder with Project switch → Open project… → Open workspace folder.',
          'Any MCP-capable agent can work in the same workspace through the taraskit MCP server.',
        ],
      },
    ],
  },
  {
    id: 'deploy',
    title: 'Deploy & share',
    subtitle: 'Put the generated app on Cloudflare Workers.',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Install and sign in to wrangler: npm i -g wrangler && wrangler login.',
          'Make sure the app is aligned (run /code if the header says Code not aligned).',
          'Open Preview → Live app → Share. Wait for the public *.workers.dev link.',
          'Use Copy to share it, or Remove to delete the deployment.',
        ],
      },
      {
        kind: 'callout',
        tone: 'warn',
        text: 'D1 apps need the schema applied to remote D1, and real secrets should be set with wrangler secret put KEY. Studio Config values are not stored secrets.',
      },
      {
        kind: 'p',
        text: 'Studio itself is a local tool: the UI can be served as static files, but the orchestrator, runner and codegen need a local Node process.',
      },
    ],
  },
  {
    id: 'fix',
    title: 'Fix common problems',
    subtitle: 'Fast checks when something does not work.',
    blocks: [
      {
        kind: 'bullets',
        items: [
          'Brief did nothing / AI offline — check http://127.0.0.1:4317/health. Offline uses the scripted engine. Build taraskit-mcp for OpenCode.',
          'Code not aligned — run /code in AI Co-op. Open Code to see what changed and which blocks are impacted.',
          'Live app will not start — read Runner logs in Preview. Check app/run.json and make sure code is aligned.',
          'No app tests found — expected app/tests/*.test.mjs or a package.json test script.',
          'Share says wrangler missing — install wrangler and log in, or set CLOUDFLARE_API_TOKEN.',
          'Workspace is busy (409) — another agent or codegen run is active. Wait or stop it.',
          'Stale connections or constraints — remove them with remove_connection / remove_constraint or ask Co-op.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        text: 'Full docs live in docs/studio-guide.md and spec/README.md in the TarasKit repo.',
      },
    ],
  },
];

function GuideCode({ text, code }: { text?: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="guide-code-wrap">
      {text && <div className="guide-code-label">{text}</div>}
      <div className="guide-code-box">
        <pre className="guide-code">{code}</pre>
        <button
          type="button"
          className="guide-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          }}
          aria-label="Copy code"
        >
          <Icon name={copied ? 'check' : 'copy'} size={12} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

function BlockView({ block }: { block: GuideBlock }) {
  if (block.kind === 'p') return <p className="guide-p">{block.text}</p>;
  if (block.kind === 'steps') {
    return (
      <ol className="guide-steps">
        {block.items?.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    );
  }
  if (block.kind === 'bullets') {
    return (
      <ul className="guide-bullets">
        {block.items?.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.kind === 'callout') {
    return (
      <div className={`guide-callout guide-callout--${block.tone ?? 'tip'}`}>
        <Icon name={block.tone === 'warn' ? 'warn' : 'info'} size={14} />
        <span>{block.text}</span>
      </div>
    );
  }
  if (block.kind === 'code') return <GuideCode text={block.text} code={block.code ?? ''} />;
  return (
    <div className="guide-cards">
      {block.cards?.map((card) => (
        <div className="guide-card" key={card.title}>
          <strong>{card.title}</strong>
          <span>{card.body}</span>
        </div>
      ))}
    </div>
  );
}

export function StudioGuide({ open, onClose }: StudioGuideProps) {
  const [index, setIndex] = useState(0);
  if (!open) return null;
  const section = SECTIONS[index];
  const go = (next: number) => setIndex(Math.max(0, Math.min(SECTIONS.length - 1, next)));
  const body: ReactNode = (
    <>
      <div className="guide-main-head">
        <div>
          <h3>{section.title}</h3>
          <p>{section.subtitle}</p>
        </div>
        <span className="guide-progress">
          {index + 1} / {SECTIONS.length}
        </span>
      </div>
      <div className="guide-main-body">
        {section.blocks.map((block, blockIndex) => (
          <BlockView key={`${section.id}-${blockIndex}`} block={block} />
        ))}
      </div>
      <div className="guide-footer">
        <button type="button" onClick={() => go(index - 1)} disabled={index === 0}>
          <Icon name="chevron-left" size={14} />
          Back
        </button>
        <div className="guide-dots" aria-hidden="true">
          {SECTIONS.map((entry, dotIndex) => (
            <button
              key={entry.id}
              type="button"
              tabIndex={-1}
              className={dotIndex === index ? 'is-active' : ''}
              onClick={() => setIndex(dotIndex)}
              aria-label={`Go to ${entry.title}`}
            />
          ))}
        </div>
        <button
          type="button"
          className="guide-next"
          onClick={() => (index === SECTIONS.length - 1 ? onClose() : go(index + 1))}
        >
          {index === SECTIONS.length - 1 ? 'Done' : 'Next'}
          <Icon name={index === SECTIONS.length - 1 ? 'check' : 'chevron-right'} size={14} />
        </button>
      </div>
    </>
  );
  return (
    <div
      className="overlay overlay--center guide-overlay"
      data-testid="studio-guide"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="guide" role="dialog" aria-modal="true" aria-label="Studio guide">
        <nav className="guide-nav" aria-label="Guide sections">
          <div className="guide-nav-title">
            <Icon name="book" size={14} />
            Studio guide
          </div>
          {SECTIONS.map((entry, entryIndex) => (
            <button
              key={entry.id}
              type="button"
              className={`guide-nav-btn${entryIndex === index ? ' is-active' : ''}`}
              onClick={() => setIndex(entryIndex)}
            >
              <span>{entryIndex + 1}</span>
              {entry.title}
            </button>
          ))}
        </nav>
        <div className="guide-main">
          <button type="button" className="icon-btn guide-close" onClick={onClose} aria-label="Close Studio guide">
            <Icon name="x" size={15} />
          </button>
          {body}
        </div>
      </div>
    </div>
  );
}
