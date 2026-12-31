# What Comes After Prompting?

**Status:** rough draft — personal first-person voice (Medium + company blog)
**Working title** — alternates at the end.

---

I was listening to *3001: The Final Odyssey* when the idea for TarasKit started to take shape.

In that world, people are far more advanced than we are. But what stuck with me wasn't the technology. It was that humans still had a real role. They weren't replaced. They worked *with* the machines — a healthy, honest cooperation.

So I started thinking: how would people in that world actually create solutions? Maybe something like TarasKit would be an old, forgotten technology there. Maybe it would be useless. But the *relationship* between people and AI in that story is what I kept coming back to. I wanted to build a small piece of that: an environment where AI is powerful and useful, and the developer is still firmly in the driver's seat.

## The question I've been carrying since 2024

Ever since LLMs started writing code, I've been asking one question:

**What's next for developers?**

Not "which model is better" or "which editor wins." The bigger one. If AI can write the code, what does the developer's job become? What's the next frontier?

For a long time I didn't have an answer. I'm someone who gets lost in the details. I get pulled into "what does this line do, what does this class do, why is this file here" — and before I know it, the bigger picture is gone. So I started reading more about system design. I stopped chasing every new library and framework. I looked at the whole system instead.

And I had a strong feeling: **this is it.** This is where software engineers will spend their attention. Not the syntax. The system.

## The ideas that didn't survive

I've been going back and forth on this since 2024. I had ideas. Most of them were immature, and honestly — I never used any of them. I always went back to building in the terminal with OpenCode, Claude Code, Codex, and friends.

That mattered to me. If I'm not using it myself, it's just another idea. Another piece of AI slop, as they say.

The idea only became clear when two things met: the *3001* thought about cooperation, and the idea of **blocks**.

Blocks aren't new. People have talked about visual programming and components for decades. But for the first time, the idea felt clear and obtainable — not as a replacement for code, but as a way to describe a system before anyone writes it.

## Where the name comes from

**Taras** comes from the Arabic word **ترس** — gear wheels.

I liked that. Gears are small, simple parts. On their own they don't do much. Connected together, they make a machine move. That's the mental model: blocks that connect, and a system that emerges from the connections.

## How TarasKit actually works

The flow is simple on purpose.

1. **You start with a brief.** The intent, the problem, who it's for. Once the project is created, the brief is locked. That's the anchor.
2. **A blueprint is generated.** No code is written at this stage. The blueprint shows the building blocks the app will contain — frontend, backend, API, MCP, services, whatever it needs. It shows how they're connected. And it shows the initial design if the app is user-facing.
3. **You explore the design freely.** You're the developer. You can go in any direction you want — layout, style, structure. You're looking at the app as a system before a single line exists.
4. **When you like it, you tell the AI to build.** Now the AI follows the blueprint. The blueprint is the source of truth.
5. **From there, it's a flow you already know.** You can keep developing from any command-line coding agent you already use, or from **TarasKit Studio** with the Co-Op AI agent — which works in a similar way. The difference is that it uses the **TarasKit MCP server**: a set of tools and prompts that keep the AI following the same flow and keep the blueprint up to date. Or, put another way, keep the *code* up to date with the blueprint.

Because the blueprint is the source of truth, the tool can tell you when the code and the blueprint have drifted apart. You can see which blocks changed, what code belongs to which block, and what needs to be updated. No silent divergence.

> **[EXAMPLE: a real blueprint — show the blocks, the connections, and the initial design for a simple app. Keep it short: one screen of the blueprint, one of the generated code.]**

> **[DIAGRAM: brief → blueprint → code → drift detection. Show "blueprint changed / code not aligned" and "code edited outside the blueprint" as two separate states.]**

> **[EXPERIMENTS: 2–3 things I've tried, simple to medium complexity. For each: what I started with → what we ended up with → how the code is split per block → how drift was detected. I'll let you be the judge.]**

## What "deterministic" means here

I want to be careful with this word, because it can sound like I'm asking us to go backwards.

I'm not. Deterministic here does **not** mean "do things the old way." It does not mean restricting AI. We've all seen how amazing things can be built with it.

It means building a better environment to develop solutions in — one that enhances **ownership, control, and understanding** of what's being built. You should be able to say what your system is, what its parts are, and why they exist. That's the whole bet.

## What it's not

It's not a prompt-to-app generator. It's not Lovable, or any of the platforms that help non-technical people build an app or an MVP from a sentence. That's a different product for a different audience.

TarasKit is simpler, and at the same time different. It's about **simplifying complexity so we can build more complicated things.** It's for developers who want to stay in control, keep learning, and become better engineers while using AI.

It's for my fellow software engineers.

## I built TarasKit with TarasKit

I hadn't heard the word "dogfooding" until recently. But the instinct was there from the start: if I'm going to build this, I should build it *with* it. Otherwise it's just another fluff piece.

So TarasKit develops itself through the same flow. Its blueprint describes its own blocks, its own connections, its own code map. I use it to work on itself.

What I didn't expect: **the app already knows itself.** It has a blueprint of what it is, and I'm using that blueprint to change it. That's a strange, fun feeling.

It's also confusing at times. When I run the app from inside the app, it's a bit like standing between two mirrors — where does one start, where does the other end? It's a little disorienting. But it wasn't a showstopper. And it got me thinking about something bigger.

**What if every app had this ability?** Not just using TarasKit to build apps, but every app carrying its own blueprint and its own development environment. A protocol, or a flow, that lets an app evolve itself with a developer in the loop. That idea has been in my head for a while. I think it makes perfect sense for what's coming.

## Where it is today

The basics work. The foundational idea — brief, blueprint, blocks, connections, source of truth, drift detection — is there and working.

There's a lot I want to improve:

- A simpler UI. It's simple enough already, but I think it can be simpler.
- A pseudocode view of the code for each block, so you can see the logic without the syntax noise.
- More control over the environment — env vars, configuration, and so on.

But the basics are there, and it should be ready for people to use on the things they normally build.

Licensing is still being worked out — `[TBD: check with cofounder; placeholder until then]`.

## What if I'm wrong?

Maybe most people will say this isn't useful. Okay. Then it isn't useful, and we move on to the next thing.

I found it useful. I'm hoping some other people who think like me will too. And if it turns out there's a better way to do this, that would be great — I'd genuinely like to see it.

## Try it

If this sounds like something you'd want to build with:

- **Try it.** `[link — repo / getting started]`
- **Open issues.** Tell me what's broken, what's missing, what confused you.
- **Contribute.** `[link — contributing guide]`
- **Share your thoughts.** Even if it's "this is not for me" — that's useful too.

I built this for developers who want to stay in control while using AI. If that's you, come build with me.

---

## Title options (pick later)

1. **What Comes After Prompting?** *(working title)*
2. The Blueprint Is the Source of Truth
3. Gears for the AI Age
4. I Built an Environment Where AI Follows the Blueprint
5. Simplify the Complexity, Build Bigger Things
6. Building TarasKit With TarasKit

## What I still need before final

1. **Title** — pick one or mix.
2. **Blueprint example** — pull a real one from the workspace and trim it to something readable.
3. **Experiments** — which 2–3 builds to show; pull blueprint + code map for each and sketch the diagram.
4. **Links** — GitHub repo, website, contributing guide.
5. **License line** — confirm with cofounder; currently `[TBD]`.
6. **Fairion Labs mention** — "I" throughout with one line "I'm building this at Fairion Labs," or leave Fairion Labs out.
