import type { CSSProperties, ReactNode } from "react";
import { CodeLines } from "@/components/code-lines";
import { Coordinate, CoordinateTitle } from "@/components/coordinate";
import { highlight } from "@/lib/highlight";
import { cn } from "@/lib/utils";

const PATH = "backend/src/auth/auth.service.ts";
const CODE = `  // Email and password sign-in.

  async login(dto: LoginDto) {
    const user = await this.users
      .findByEmail(dto.email);
    if (!user) throw this.denied();
    const ok = await bcrypt.compare(
      dto.password, user.hash);
    if (!ok) throw this.denied();
    return this.issueTokens(user);
  }`;

/** The landing page's example. It plays once, only with CSS: every part is in the
 * HTML from the start and waits for its own delay. With reduced motion nothing plays,
 * which leaves the last frame. */
export async function HeroDemo() {
  "use cache"; // the same for everyone, so its colours are worked out once, in the build
  // Inside a class, or "async" isn't seen as a keyword; then without its two lines
  const tokens = await highlight(`class A {\n${CODE}\n}`, PATH);

  return (
    <figure
      aria-label="Example: asking swami1302/workflow_automation how login works"
      className="relative flex min-w-0 flex-col lg:col-span-7"
    >
      <p className="font-mono text-[11px] leading-4 text-muted-foreground">
        swami1302/workflow_automation
      </p>
      <p className="mt-3 w-fit max-w-full rounded-xl border bg-card px-4 py-2.5">
        <span
          className="block motion-safe:animate-demo-type"
          style={after(0.3)}
        >
          How does login work?
        </span>
      </p>

      <ol className="mt-12 flex flex-col gap-12 text-sm">
        <Stop
          className="pl-[14%]"
          delay={1.6}
          // From the question's left edge (28px) to this dot's centre
          route="left-[28px] h-[58px] w-[calc(14%-22px)]"
        >
          Searched “login”, 8 snippets
        </Stop>
        <Stop
          className="pl-[24%] sm:pl-[40%]"
          delay={2.2}
          route="left-[calc(14%+6px)] h-[70px] w-[10%] sm:w-[26%]"
        >
          Read <Coordinate path={PATH} lines="42–49" />
        </Stop>
      </ol>

      <div className="relative mt-12 grid items-start gap-3 sm:grid-cols-[1fr_1.05fr]">
        {/* Down to the answer: to the right on a phone, back to the left above that */}
        <Route
          delay={2.4}
          className="-top-[60px] left-[calc(24%+6px)] h-[60px] w-[calc(11%-6px)] sm:left-[17%] sm:w-[calc(23%+6px)] sm:-scale-x-100"
        />
        <div
          className="relative rounded-xl border bg-card p-4 text-[15px] leading-relaxed motion-safe:animate-demo-show"
          style={after(2.9)}
        >
          Login is a <InlineCode>POST /auth/login</InlineCode> request. The
          controller hands the email and password to{" "}
          <InlineCode>AuthService.login</InlineCode>{" "}
          <Coordinate
            path="backend/src/auth/auth.controller.ts"
            lines="21–27"
          />
          , which looks the user up, checks the password with bcrypt and returns
          a token pair <Coordinate path={PATH} lines="42–49" open />.
        </div>
        <div
          className="min-w-0 overflow-hidden rounded-xl border bg-card motion-safe:animate-demo-show"
          style={after(3.2)}
        >
          <div className="flex h-10 items-center border-b px-3">
            <CoordinateTitle path="…/auth/auth.service.ts" lines="42–49" />
          </div>
          <div className="overflow-x-auto py-2 [scrollbar-width:thin]">
            <CodeLines
              demo
              code={CODE}
              tokens={tokens?.slice(1, -1)}
              start={40}
              cited={[42, 49]}
            />
          </div>
        </div>
      </div>
    </figure>
  );
}

const after = (seconds: number): CSSProperties => ({
  animationDelay: `${seconds}s`,
});

function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-sm bg-muted px-1 font-mono text-[0.85em]">
      {children}
    </code>
  );
}

/** One stop: the line from the stop before it, a dot that fills, and what was done. */
function Stop({
  className,
  route,
  delay,
  children,
}: {
  className: string;
  route: string;
  delay: number;
  children: ReactNode;
}) {
  return (
    <li className={cn("relative flex items-center gap-3", className)}>
      <Route className={cn("bottom-1/2", route)} delay={delay - 0.5} />
      <span
        aria-hidden="true"
        className="relative size-3 shrink-0 rounded-full border-2 border-route bg-route motion-safe:animate-demo-fill"
        style={after(delay)}
      />
      <span
        className="rounded-sm bg-background/85 px-1 motion-safe:animate-demo-show"
        style={after(delay)}
      >
        {children}
      </span>
    </li>
  );
}

/** A curve from the top left to the bottom right of its box. The box stretches with the
 * page; non-scaling-stroke keeps the line equally thick everywhere. */
function Route({ className, delay }: { className: string; delay: number }) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute overflow-visible motion-safe:animate-demo-draw",
        className,
      )}
      style={after(delay)}
    >
      <path
        d="M0 0C0 50 100 50 100 100"
        fill="none"
        stroke="var(--route)"
        strokeWidth="1.75"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
