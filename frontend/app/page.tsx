import { GitCommitHorizontal } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { ContourMap } from "@/components/contour-map";
import { Coordinate, MadeUpCoordinate } from "@/components/coordinate";
import { HeroDemo } from "@/components/hero-demo";
import { Logo } from "@/components/icons";
import { SmallRoute } from "@/components/route-steps";
import { HeroAction, SignInButton, VisitorActions } from "@/components/sign-in";
import { TopBar } from "@/components/top-bar";
import { buttonVariants } from "@/components/ui/button";
import { SIGN_IN_URL } from "@/lib/api";
import { cn } from "@/lib/utils";

const HEADING =
  "text-[1.75rem] leading-8 font-semibold tracking-tight font-stretch-[90%]";

// The landing page. All of it is built once and served as it is; only the sign-in
// buttons change afterwards, in the browser, for someone who is already signed in.
export default function Page() {
  return (
    <>
      <TopBar className="px-6" account={<SignInButton size="sm" />}>
        <a
          href="#how"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "max-sm:hidden",
          )}
        >
          How it works
        </a>
      </TopBar>

      <main>
        <section className="relative isolate overflow-hidden border-b">
          <ContourMap names />
          <div className="mx-auto grid max-w-6xl gap-14 px-6 pt-12 pb-16 lg:grid-cols-12 lg:gap-8 lg:pt-20 lg:pb-24">
            <div className="lg:col-span-5 lg:pt-4">
              <h1 className="text-[2.5rem] leading-[1.05] font-semibold tracking-tight font-stretch-[85%] sm:text-[3.5rem] sm:leading-none">
                Ask a repository anything. Get the file and the line.
              </h1>
              <p className="mt-6 max-w-md text-lg text-muted-foreground">
                Code Atlas searches a public GitHub repository the way you
                would, reads the files that matter, and cites the exact lines
                behind every claim.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Suspense fallback={<VisitorActions />}>
                  <HeroAction />
                </Suspense>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                Works with any public repository.
              </p>
            </div>
            <HeroDemo />
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-6 py-16 lg:py-24">
          <h2 className={HEADING}>How it works</h2>
          <div className="relative mt-10">
            {/* From the first dot to the last: down on a phone, across above that */}
            <span
              aria-hidden="true"
              className="absolute top-[7px] bottom-[7px] left-[5.5px] w-px bg-foreground md:top-[5.5px] md:bottom-auto md:left-1.5 md:h-px md:w-[calc((100%-3rem)*2/3+3rem)]"
            />
            <ol className="grid gap-10 md:grid-cols-3 md:gap-6">
              <HowStep title="Paste a repository URL">
                Any public GitHub repository. Code Atlas downloads it and reads
                the files.
              </HowStep>
              <HowStep title="It gets indexed">
                Files are split into searchable pieces. A large repository takes
                a few minutes.
              </HowStep>
              <HowStep title="Ask, then check" last>
                The agent searches, reads files and answers. Every claim carries
                a coordinate. Click it to open those lines.
              </HowStep>
            </ol>
          </div>
        </section>

        {/* The same facts as in backend/retrieval.py: change both together */}
        <section className="border-t">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-12 lg:gap-8 lg:py-24">
            <div className="lg:col-span-5">
              <h2 className={HEADING}>How it finds the right lines</h2>
              <p className="mt-4 max-w-md text-lg text-muted-foreground">
                Hybrid search: two searches run side by side, because each one
                finds code that the other misses. Then a reranker reads what
                they found and puts the best first.
              </p>
              <p className="mt-4 max-w-md text-muted-foreground">
                If the reranker doesn’t answer in time, the two lists are merged
                by rank instead (Reciprocal Rank Fusion). You still get your
                answer.
              </p>
            </div>
            <div className="lg:col-span-7">
              <div className="grid grid-cols-2 gap-4">
                <SearchStep title="Search by meaning" by="Gemini embeddings">
                  “Login” also finds code that only says “authenticate”.
                </SearchStep>
                <SearchStep title="Search by word" by="Postgres full-text">
                  Finds exact names, such as a function or a setting.
                </SearchStep>
              </div>
              {/* From the middle of both boxes, joined into one line */}
              <div
                aria-hidden="true"
                className="mx-[calc(25%-0.25rem)] h-4 border-x border-b border-foreground"
              />
              <Connector />
              <SearchStep title="Rerank" by="Voyage AI rerank-3">
                Reads up to 20 pieces of code from each search next to the
                question, and keeps the best 8.
              </SearchStep>
              <Connector />
              <SearchStep title="Answer" by="Gemini">
                The agent reads them, searches again if something is missing,
                and writes the answer with its citations.
              </SearchStep>
            </div>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-12 lg:gap-8 lg:py-24">
            <div className="lg:col-span-5">
              <h2 className={HEADING}>Why you can check every answer</h2>
              <p className="mt-4 max-w-md text-lg text-muted-foreground">
                Every answer is drawn with the same four symbols, like a map.
                Here is the legend.
              </p>
            </div>
            <dl className="divide-y rounded-xl border bg-card lg:col-span-7">
              <LegendRow
                title="Cited lines"
                symbol={<Coordinate path="auth.service.ts" lines="46–48" />}
              >
                Every claim points at a file and a line range. Click it to open
                exactly those lines.
              </LegendRow>
              <LegendRow
                title="The agent’s route"
                symbol={<SmallRoute dots={2} large />}
              >
                Each search and file read, in the order the agent made them,
                ending at the answer.
              </LegendRow>
              <LegendRow
                title="A made-up citation"
                symbol={<MadeUpCoordinate file="jwt.config.ts" lines="3–9" />}
              >
                Lines the agent never read. They are struck through and flagged,
                never hidden.
              </LegendRow>
              <LegendRow
                title="The indexed commit"
                symbol={
                  <span className="mx-0.5 inline-flex items-center gap-1.5 rounded-sm border bg-card px-1.5 py-px font-mono text-xs leading-4 font-medium">
                    <GitCommitHorizontal className="size-3.5 text-muted-foreground" />
                    3f9c2e1
                  </span>
                }
              >
                Links open the commit that was indexed, so the line numbers
                still match after the repository changes.
              </LegendRow>
            </dl>
          </div>
        </section>

        {/* The defaults in backend/config.py and indexing.py: change both together */}
        <section className="border-t">
          <div className="mx-auto max-w-6xl px-6 py-16 lg:py-24">
            <h2 className={HEADING}>Limits</h2>
            <p className="mt-4 max-w-xl text-lg text-muted-foreground">
              All accounts share the same AI quota, so each one gets a part of
              it.
            </p>
            <dl className="mt-10 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              <Limit title="20 questions">
                In any 24 hours, across all your repositories and chats.
              </Limit>
              <Limit title="3 new repositories">
                In any 24 hours. One that is already indexed at its latest
                commit doesn’t count.
              </Limit>
              <Limit title="5,000 pieces of code">
                Per repository. A piece is about one function. Larger
                repositories can’t be indexed.
              </Limit>
              <Limit title="Public code only">
                Signing in shares your public GitHub profile, and gives no
                access to private repositories.
              </Limit>
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Logo className="size-5 text-foreground" />
            <p>
              Code Atlas answers questions about public GitHub repositories,
              with the lines to prove it.
            </p>
          </div>
          <nav aria-label="Footer" className="flex gap-5">
            <a
              href="https://github.com/swami1302/code-atlas"
              className="rounded-sm hover:text-foreground"
            >
              GitHub
            </a>
            <a href={SIGN_IN_URL} className="rounded-sm hover:text-foreground">
              Sign in
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}

function HowStep({
  title,
  last = false,
  children,
}: {
  title: string;
  last?: boolean; // the end of the line: a diamond, like an answer
  children: ReactNode;
}) {
  return (
    <li className="relative pl-8 md:pl-0">
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1 left-0 size-3 bg-foreground md:static md:block",
          last ? "rotate-45 rounded-[1px]" : "rounded-full",
        )}
      />
      <h3 className="text-lg font-semibold md:mt-6">{title}</h3>
      <p className="mt-2 max-w-xs text-muted-foreground">{children}</p>
    </li>
  );
}

/** One box in the drawing of a search. */
function SearchStep({
  title,
  by,
  children,
}: {
  title: string;
  by: string; // the model or database that does it
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3 sm:px-5 sm:py-4">
      <h3 className="font-medium">{title}</h3>
      <p className="text-sm">{by}</p>
      <p className="mt-1.5 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

/** The line down to the next box. */
function Connector() {
  return <div aria-hidden="true" className="mx-auto h-4 w-px bg-foreground" />;
}

function Limit({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-foreground pt-4">
      <dt className="text-lg font-semibold">{title}</dt>
      <dd className="mt-2 text-muted-foreground">{children}</dd>
    </div>
  );
}

function LegendRow({
  title,
  symbol,
  children,
}: {
  title: string;
  symbol: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-3 px-5 py-4 sm:grid-cols-[12rem_1fr] sm:items-center sm:gap-6">
      <dt>
        {/* The symbol is only an example; a screen reader gets the title */}
        <span aria-hidden="true" className="-mx-0.5 flex items-center">
          {symbol}
        </span>
        <span className="sr-only">{title}</span>
      </dt>
      <dd>
        <p aria-hidden="true" className="font-medium">
          {title}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
      </dd>
    </div>
  );
}
